// Binary STL writer. Several meshes can go in one file, each with its own offset
// (used to lay every link out on one print bed).

/** items: [{ positions, indices, offset: [x, y, z] }] */
export function meshesToBinarySTL(items, title = 'turret-chain-kit') {
  const triangles = items.reduce((n, it) => n + it.indices.length / 3, 0);
  const buffer = new ArrayBuffer(84 + 50 * triangles);
  const view = new DataView(buffer);
  const header = `${title}`.slice(0, 79);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, triangles, true);

  let o = 84;
  for (const { positions, indices, offset = [0, 0, 0] } of items) {
    const [ox, oy, oz] = offset;
    for (let t = 0; t < indices.length / 3; t++) {
      const a = indices[t * 3] * 3;
      const b = indices[t * 3 + 1] * 3;
      const c = indices[t * 3 + 2] * 3;
      const ux = positions[b] - positions[a];
      const uy = positions[b + 1] - positions[a + 1];
      const uz = positions[b + 2] - positions[a + 2];
      const vx = positions[c] - positions[a];
      const vy = positions[c + 1] - positions[a + 1];
      const vz = positions[c + 2] - positions[a + 2];
      let nx = uy * vz - uz * vy;
      let ny = uz * vx - ux * vz;
      let nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      for (const v of [nx, ny, nz]) {
        view.setFloat32(o, v, true);
        o += 4;
      }
      for (const idx of [a, b, c]) {
        view.setFloat32(o, positions[idx] + ox, true);
        view.setFloat32(o + 4, positions[idx + 1] + oy, true);
        view.setFloat32(o + 8, positions[idx + 2] + oz, true);
        o += 12;
      }
      view.setUint16(o, 0, true);
      o += 2;
    }
  }
  return buffer;
}

export function meshToBinarySTL(positions, indices, title, offset = [0, 0, 0]) {
  return meshesToBinarySTL([{ positions, indices, offset }], title);
}
