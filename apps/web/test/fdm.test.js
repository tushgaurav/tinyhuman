import { expect, test } from "bun:test";
import { BoxGeometry, Group, Mesh } from "three";
import { STLExporter } from "three/addons/exporters/STLExporter.js";
import { measureSTL } from "../lib/fdm";
import { POST } from "../app/api/fdm/route";

function cubes(centers) {
  const group = new Group();
  for (const x of centers) {
    const mesh = new Mesh(new BoxGeometry(36, 36, 60));
    mesh.position.set(x, 0, 30);
    group.add(mesh);
  }
  group.updateMatrixWorld(true);
  return new STLExporter().parse(group, { binary: true }).buffer;
}

function prepare(input, nozzle = 0.4, origin = "http://localhost") {
  return POST(
    new Request("http://localhost/api/fdm?height=60&nozzle=" + nozzle, {
      method: "POST",
      headers: { origin, host: "localhost", "content-length": String(input.byteLength) },
      body: input,
    }),
  );
}

test("FDM input must be a finite, complete, correctly sized binary STL", async () => {
  const cube = cubes([0]);
  expect(measureSTL(cube, 60)).toEqual([36, 36, 60]);
  expect(measureSTL(cube, 30)).toBeUndefined();
  expect(measureSTL(cube.slice(0, -1), 60)).toBeUndefined();
  expect((await prepare(cube, 0.3)).status).toBe(400);
  expect((await prepare(cube, 0.4, "https://elsewhere.example")).status).toBe(403);
  new DataView(cube).setFloat32(96, NaN, true);
  expect((await prepare(cube)).status).toBe(400);
});

// Integration tests invoke local Blender. No fal account or network needed.
if (process.env.TEST_BLENDER) {
  test("repair an open box and verify the exported base, height and paired edges", async () => {
    const cube = cubes([0]);
    const open = cube.slice(0, -100);
    new DataView(open).setUint32(80, 10, true);
    const res = await prepare(open);
    expect(res.status).toBe(200);
    const stl = await res.arrayBuffer();
    const [width, depth, height] = measureSTL(stl, 60);
    expect(height).toBeCloseTo(60);
    expect(Math.min(width, depth)).toBeGreaterThan(36);
    const data = new DataView(stl);
    const edges = new Set();
    let flat = 0;
    for (let face = 84; face < stl.byteLength; face += 50) {
      const vertices = [0, 1, 2].map((i) =>
        [0, 1, 2].map((axis) => data.getFloat32(face + 12 + i * 12 + axis * 4, true)),
      );
      if (vertices.every((v) => v[2] === 0)) flat++;
      for (let i = 0; i < 3; i++) {
        const a = vertices[i],
          b = vertices[(i + 1) % 3];
        if (!edges.delete(b + "|" + a)) edges.add(a + "|" + b);
      }
    }
    expect(flat).toBeGreaterThan(100);
    expect(edges.size).toBe(0);
  }, 90000);

  test("reject two disconnected bodies instead of silently losing one", async () => {
    expect((await prepare(cubes([-30, 30]), 0.6)).status).toBe(422);
  }, 90000);
}
