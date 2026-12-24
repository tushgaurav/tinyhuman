"""Run in a clean background Blender process. All coordinates are millimeters."""

import os
import sys

import bmesh
import bpy
import numpy as np


def coordinates(mesh):
    points = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("co", points)
    return points.reshape(-1, 3)


def set_coordinates(mesh, points):
    mesh.vertices.foreach_set("co", points.ravel())
    mesh.update()


def connected_body(mesh, clean=False):
    """Keep the largest surface, rejecting splits that would lose substantial detail."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    try:
        if not bm.faces:
            raise ValueError("Empty mesh")
        largest = []
        for root in bm.verts:
            if root.tag:
                continue
            component = [root]
            root.tag = True
            for vertex in component:
                for edge in vertex.link_edges:
                    neighbor = edge.other_vert(vertex)
                    if not neighbor.tag:
                        neighbor.tag = True
                        component.append(neighbor)
            if len(component) > len(largest):
                largest = component

        if len(largest) < len(bm.verts):
            if not clean or len(largest) < 0.98 * len(bm.verts):
                raise ValueError("Multiple large components")
            for vertex in largest:
                vertex.tag = False
            bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.tag], context="VERTS")
            bm.to_mesh(mesh)
        if any(not e.is_contiguous for e in bm.edges) or any(not v.is_manifold for v in bm.verts):
            raise ValueError("Open or non-manifold mesh")
        if bm.calc_volume(signed=True) <= 0:
            raise ValueError("Invalid volume")
    finally:
        bm.free()


def remesh(obj, nozzle):
    mesh = obj.data
    bm = bmesh.new()
    bm.from_mesh(mesh)
    boundary = [edge for edge in bm.edges if edge.is_boundary]
    if boundary:
        bmesh.ops.holes_fill(bm, edges=boundary, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    span = max(obj.dimensions)
    # Bound grid resolution even on large prints. Slightly grow fine relief on both sides
    # before voxelizing so nearby surfaces can fuse and fine strands gain material.
    mesh.remesh_voxel_size = min(span / 210, max(span / 320, nozzle / 2))
    mesh.use_remesh_preserve_volume = True
    normals = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get("normal", normals)
    set_coordinates(mesh, coordinates(mesh) + normals.reshape(-1, 3) * (0.55 * nozzle))
    bpy.ops.object.voxel_remesh()
    if not mesh.polygons or len(mesh.polygons) > 2000000:
        raise ValueError("Unable to rebuild surface")
    smooth = obj.modifiers.new("Soften voxel edges", "SMOOTH")
    smooth.factor = 0.5
    smooth.iterations = 2
    bpy.ops.object.modifier_apply(modifier=smooth.name)
    if len(mesh.polygons) > 110000:
        reduce = obj.modifiers.new("Reduce flat areas", "DECIMATE")
        reduce.ratio = 110000 / len(mesh.polygons)
        bpy.ops.object.modifier_apply(modifier=reduce.name)
    triangulate = obj.modifiers.new("Triangulate", "TRIANGULATE")
    bpy.ops.object.modifier_apply(modifier=triangulate.name)
    connected_body(obj.data, clean=True)


def add_base(obj, height, nozzle):
    points = coordinates(obj.data)
    thickness = max(nozzle * 4, min(4, height * 0.025))
    overlap = min(thickness * 0.7, max(nozzle * 2, height * 0.012))
    points[:, 2] -= points[:, 2].min()
    points *= (height - thickness + overlap) / points[:, 2].max()
    points[:, 2] += thickness - overlap
    set_coordinates(obj.data, points)

    # Cover the entire contact patch and the projected center, even on leaning busts.
    center = (points[:, :2].max(axis=0) + points[:, :2].min(axis=0)) / 2
    contact = points[points[:, 2] < thickness + nozzle, :2]
    radius = max(height * 0.22, np.linalg.norm(contact - center, axis=1).max() + 3 * nozzle)
    bpy.ops.mesh.primitive_cone_add(
        vertices=128, end_fill_type="TRIFAN", radius1=radius + nozzle, radius2=radius,
        depth=thickness, location=(*center, thickness / 2)
    )
    base = bpy.context.object
    bpy.context.view_layer.objects.active = obj
    union = obj.modifiers.new("Fuse plinth", "BOOLEAN")
    union.operation = "UNION"
    union.solver = "MANIFOLD"
    union.object = base
    bpy.ops.object.modifier_apply(modifier=union.name)
    bpy.data.objects.remove(base, do_unlink=True)


def prepare(source, destination, height, nozzle):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.stl_import(filepath=source)
    model = bpy.context.object
    remesh(model, nozzle)
    add_base(model, height, nozzle)
    bpy.ops.wm.stl_export(filepath=destination, ascii_format=False)

    # Check the serialized triangles with coincident STL vertices welded by the importer.
    bpy.data.objects.remove(model, do_unlink=True)
    bpy.ops.wm.stl_import(filepath=destination)
    result = bpy.context.object.data
    if 84 + len(result.polygons) * 50 != os.stat(destination).st_size:
        raise ValueError("Duplicate or invalid triangles")
    connected_body(result)
    z = coordinates(result)[:, 2]
    if abs(z.max() - height) > 0.001 or abs(z.min()) > 0.001 or np.count_nonzero(z == 0) < 100:
        raise ValueError("Incorrect height or missing flat base")


source, destination, height, nozzle = sys.argv[sys.argv.index("--") + 1:]
prepare(os.path.abspath(source), os.path.abspath(destination), float(height), float(nozzle))
