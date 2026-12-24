import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { STLExporter } from "three/addons/exporters/STLExporter.js";

export type Style = "Original" | "Clay" | "Terracotta" | "Graphite" | "Wireframe";
export type View = { style: Style; pan: boolean; spin: boolean };
export type Info = { vertices: number; triangles: number };
export type Studio = ReturnType<typeof createStudio>;

const axes = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];

function release(root: THREE.Object3D) {
  const assets = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  root.traverse((item) => {
    if (!(item instanceof THREE.Mesh)) return;
    assets.add(item.geometry);
    for (const material of [item.material].flat()) {
      assets.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) assets.add(value);
      }
    }
  });
  assets.forEach((asset) => asset.dispose());
}

// A soft, translucent contact shadow stays attached to the lowest part of the mesh.
function shadow(root: THREE.Object3D, height: number) {
  const base = new THREE.Box3();
  const p = new THREE.Vector3();
  root.traverse((item) => {
    if (!(item instanceof THREE.Mesh)) return;
    const position = item.geometry.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(item.matrixWorld);
      if (p.y < -height / 2 + 0.03) base.expandByPoint(p);
    }
  });
  const size = base.getSize(new THREE.Vector3());
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [offset, alpha] of [
    [0, 0.48],
    [0.19, 0.38],
    [0.36, 0.2],
    [0.62, 0.055],
    [1, 0],
  ]) {
    gradient.addColorStop(offset, "rgba(56,43,35," + alpha + ")");
  }
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 256, 256);
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(Math.max(1.35, size.x * 2.8), Math.max(1.6, size.z * 3)),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  );
  plane.rotation.x = -Math.PI / 2;
  base.getCenter(plane.position);
  plane.position.y = -height / 2;
  return plane;
}

export function createStudio(
  host: HTMLElement,
  source: string | Blob,
  sample: boolean,
  view: View,
  onReady: (info: Info) => void,
  onZoom: (zoom: number) => void,
  onAxes: (points: THREE.Vector3[]) => void,
  onInteraction: () => void,
  onError: () => void,
) {
  const renderer = new THREE.WebGLRenderer({
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  const canvas = renderer.domElement;
  canvas.addEventListener("webglcontextlost", onError);
  canvas.setAttribute(
    "aria-label",
    "3D model. Drag to orbit, right-drag to pan, scroll or pinch to zoom.",
  );
  host.appendChild(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.01, 50);
  camera.position.set(0, 0.64, 7);
  const controls = new OrbitControls(camera, canvas);
  controls.minZoom = 0.25;
  controls.maxZoom = 5;
  controls.zoomSpeed = 0.78;
  controls.autoRotateSpeed = 2.7;
  controls.addEventListener("start", onInteraction);
  const initialPosition = camera.position.clone();

  scene.add(new THREE.HemisphereLight(0xfffaf5, 0xe1d6ce, 1.12));
  function light(position: [number, number, number], color: number, intensity: number) {
    const lamp = new THREE.DirectionalLight(color, intensity);
    lamp.position.set(...position);
    scene.add(lamp);
  }
  light([-4, 6, 4], 0xfff7ed, 2.45);
  light([4, 3, -3], 0xf7faff, 2.1);
  light([4, 1, 4], 0xf4f7ff, 0.44);

  let disposed = false;
  let frame = 0;
  let lastTime = 0;
  let lastZoom = 0;
  let current = view;
  let root: THREE.Group | undefined;
  let height = 2;
  let model: THREE.Group | undefined;
  let bytes: ArrayBuffer;
  const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  const clay = new THREE.MeshStandardMaterial({ roughness: 0.87, side: THREE.DoubleSide });
  const wire = new THREE.MeshBasicMaterial({ wireframe: true, color: 0x454345 });
  function draw() {
    if (disposed) return;
    renderer.render(scene, camera);
    const pct = Math.round(camera.zoom * 100);
    if (lastZoom !== pct) onZoom((lastZoom = pct));
    const inverse = camera.quaternion.clone().invert();
    onAxes(axes.map((axis) => axis.clone().applyQuaternion(inverse)));
  }
  function animate(time: number) {
    if (!current.spin || disposed) return;
    controls.update(Math.min(0.06, (time - lastTime) / 1000));
    lastTime = time;
    frame = requestAnimationFrame(animate);
  }
  function update(settings: View) {
    current = settings;
    controls.mouseButtons.LEFT = settings.pan ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    controls.touches.ONE = settings.pan ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    controls.autoRotate = settings.spin && !!root;
    cancelAnimationFrame(frame);
    if (controls.autoRotate) {
      lastTime = performance.now();
      frame = requestAnimationFrame(animate);
    }
    const colors = { Clay: 0xdcd9d4, Terracotta: 0xc27250, Graphite: 0x505155 };
    const style = settings.style;
    if (style in colors) clay.color.setHex(colors[style as keyof typeof colors]);
    for (const [mesh, material] of originals) {
      mesh.material = style === "Original" ? material : style === "Wireframe" ? wire : clay;
    }
    draw();
  }
  function resize() {
    const w = Math.max(1, host.clientWidth),
      h = Math.max(1, host.clientHeight);
    renderer.setSize(w, h);
    const half = Math.max(h < 500 ? 1.55 : 1.435, (h / w) * (sample ? 1 : 1.3));
    camera.top = half;
    camera.bottom = -half;
    camera.left = (-half * w) / h;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    draw();
  }
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  const controller = new AbortController();
  async function load() {
    if (typeof source === "string") {
      const response = await fetch(source, { signal: controller.signal });
      if (!response.ok) throw Error("Model unavailable");
      bytes = await response.arrayBuffer();
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
      model = (await loader.parseAsync(bytes.slice(0), "")).scene;
    } else {
      // Show the exact Z-up STL bytes that the user will download.
      const { STLLoader } = await import("three/addons/loaders/STLLoader.js");
      bytes = await source.arrayBuffer();
      if (disposed) return;
      const geometry = new STLLoader().parse(bytes);
      model = new THREE.Group();
      model.add(new THREE.Mesh(geometry.rotateX(-Math.PI / 2), clay));
    }
    if (disposed) return release(model);
    root = new THREE.Group();
    root.add(model);
    scene.add(root);
    const box = new THREE.Box3().setFromObject(model, true);
    const size = box.getSize(new THREE.Vector3());
    if (box.isEmpty() || !size.y) throw Error("No geometry");
    const scale = 2 / Math.max(size.x, size.y, size.z);
    height = scale * size.y;
    root.scale.setScalar(scale);
    root.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale);
    root.updateMatrixWorld(true);
    let vertices = 0,
      triangles = 0;
    model.traverse((item) => {
      if (!(item instanceof THREE.Mesh)) return;
      const geometry = item.geometry;
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      vertices += geometry.attributes.position.count;
      triangles += (geometry.index?.count ?? geometry.attributes.position.count) / 3;
      originals.set(item, item.material);
      if (sample && geometry.attributes.color) clay.vertexColors = true;
    });
    scene.add(shadow(root, height));
    update(current);
    onReady({ vertices, triangles });
  }
  load().catch(() => {
    if (!disposed) onError();
  });
  function zoom(factor: number) {
    camera.zoom = THREE.MathUtils.clamp(factor, controls.minZoom, controls.maxZoom);
    camera.updateProjectionMatrix();
    draw();
  }
  return {
    update,
    zoom,
    look(axis?: number) {
      controls.target.set(0, 0, 0);
      if (axis === undefined) {
        camera.position.copy(initialPosition);
        zoom(1);
      } else {
        const reverse = camera.position.clone().normalize().dot(axes[axis]) > 0.999;
        camera.position.copy(axes[axis]).multiplyScalar(reverse ? -7 : 7);
      }
      controls.update(0);
      draw();
    },
    exportFile(format: "glb" | "stl", mm: number) {
      if (!root) throw Error("No model loaded");
      if (typeof source !== "string") return source;
      if (format === "glb") return new Blob([bytes], { type: "model/gltf-binary" });
      const print = new THREE.Group();
      print.add(root.clone());
      print.rotation.x = Math.PI / 2;
      print.scale.setScalar(mm / height);
      print.position.z = mm / 2;
      print.updateMatrixWorld(true);
      const file = new STLExporter().parse(print, { binary: true });
      return new Blob([file], { type: "model/stl" });
    },
    dispose() {
      disposed = true;
      controller.abort();
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.removeEventListener("start", onInteraction);
      controls.dispose();
      for (const [mesh, material] of originals) mesh.material = material;
      release(scene);
      clay.dispose();
      wire.dispose();
      renderer.dispose();
      canvas.removeEventListener("webglcontextlost", onError);
      canvas.remove();
    },
  };
}
