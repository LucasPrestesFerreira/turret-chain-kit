// Thin wrapper over manifold-3d. Everything it creates is tracked and freed together,
// because WASM memory is not garbage collected.

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

export class Kernel {
  constructor(wasm) {
    this.M = wasm.Manifold;
    this.CS = wasm.CrossSection;
    this.live = [];
  }

  track(x) {
    this.live.push(x);
    return x;
  }

  free() {
    for (const x of this.live) {
      try {
        x.delete();
      } catch {
        // already freed
      }
    }
    this.live = [];
  }

  // ---------- 2D (XY plane) ----------

  /** Simple polygon; the winding is fixed so it is never read as a hole. */
  polygon(points) {
    const pts = signedArea(points) < 0 ? [...points].reverse() : points;
    return this.track(new this.CS([pts]));
  }

  rect(x0, y0, x1, y1) {
    return this.polygon([
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ]);
  }

  circle(r, cx = 0, cy = 0, segments = 48) {
    const c = this.track(this.CS.circle(r, segments));
    return cx || cy ? this.track(c.translate([cx, cy])) : c;
  }

  annulus(r0, r1, segments = 160) {
    const outer = this.circle(r1, 0, 0, segments);
    return r0 > 0 ? this.track(outer.subtract(this.circle(r0, 0, 0, segments))) : outer;
  }

  union2(list) {
    return this.track(this.CS.union(list));
  }

  hull2(list) {
    return this.track(this.CS.hull(list));
  }

  intersect2(a, b) {
    return this.track(a.intersect(b));
  }

  // ---------- 3D ----------

  /** Extrudes a cross-section between z0 and z1. */
  prism(cs, z0, z1) {
    const m = this.track(cs.extrude(z1 - z0));
    return z0 ? this.track(m.translate([0, 0, z0])) : m;
  }

  /** Vertical cylinder (or cone) with its base centred at (x, y, z0). */
  cylinder(x, y, z0, h, rLow, rHigh = rLow, segments = 32) {
    const c = this.track(this.M.cylinder(h, rLow, rHigh, segments));
    return this.track(c.translate([x, y, z0]));
  }

  box(x0, y0, z0, x1, y1, z1) {
    return this.track(this.M.cube([x1 - x0, y1 - y0, z1 - z0]).translate([x0, y0, z0]));
  }

  hull(list) {
    return this.track(this.M.hull(list));
  }

  union(list) {
    const items = list.filter(Boolean);
    if (!items.length) return null;
    if (items.length === 1) return items[0];
    return this.track(this.M.union(items));
  }

  subtract(body, cutters) {
    const cut = this.union(cutters);
    return cut ? this.track(body.subtract(cut)) : body;
  }

  intersect(a, b) {
    return this.track(a.intersect(b));
  }

  translate(m, v) {
    return this.track(m.translate(v));
  }

  /** Rotates about Z by `ang` (rad), then moves to (x, y). */
  place(m, x, y, ang) {
    const r = this.track(m.rotate([0, 0, (ang * 180) / Math.PI]));
    return this.track(r.translate([x, y, 0]));
  }
}

const asVec = (v) => (Array.isArray(v) ? v : [v.x, v.y, v.z]);

/** Plain arrays the viewer and the STL writer can use. */
export function toMeshData(m) {
  const mesh = m.getMesh();
  const np = mesh.numProp;
  const vp = mesh.vertProperties;
  const count = vp.length / np;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = vp[i * np];
    positions[i * 3 + 1] = vp[i * np + 1];
    positions[i * 3 + 2] = vp[i * np + 2];
  }
  const box = m.boundingBox();
  const min = asVec(box.min);
  const max = asVec(box.max);
  return {
    positions,
    indices: new Uint32Array(mesh.triVerts),
    volume: m.volume(),
    min,
    max,
    triangles: mesh.triVerts.length / 3,
  };
}
