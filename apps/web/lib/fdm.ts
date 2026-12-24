export const nozzles = [0.2, 0.25, 0.4, 0.6, 0.8];
export const minHeight = 20;
export const maxHeight = 300;
export const maxStlBytes = 84 + 600000 * 50;

// Binary STL has an 80-byte header, a facet count and fixed-size triangle records.
// Check the entire file before passing it to Blender, including the scale and Z-up bounds.
export function measureSTL(file: ArrayBuffer, height: number) {
  const data = new DataView(file);
  if (
    file.byteLength < 284 ||
    file.byteLength > maxStlBytes ||
    data.getUint32(80, true) * 50 + 84 !== file.byteLength
  )
    return;
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (let face = 84; face < file.byteLength; face += 50) {
    for (let i = 0; i < 12; i++) {
      const value = data.getFloat32(face + 4 * i, true);
      if (!Number.isFinite(value) || Math.abs(value) > 2000) return;
      if (i < 3) continue;
      const axis = i % 3;
      min[axis] = Math.min(min[axis], value);
      max[axis] = Math.max(max[axis], value);
    }
  }
  const size = max.map((value, i) => value - min[i]);
  if (
    Math.abs(min[2]) > 0.001 ||
    Math.abs(max[2] - height) > 0.001 ||
    size.some((n) => n <= 0 || n > height * 6)
  )
    return;
  return size;
}
