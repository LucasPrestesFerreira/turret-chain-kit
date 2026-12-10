// Small helpers over replicad (OpenCascade solids in WebAssembly). Shapes are exact
// B-rep solids, so they export to STEP; they are only turned into triangles for the
// on-screen preview.
//
// Outlines are built as flat faces in the XY plane and combined with OpenCascade's
// own boolean operations (replicad's 2D drawing booleans are fragile with arcs),
// then extruded between two heights.
//
// replicad notes: 3D booleans (fuse, cut, intersect) keep their inputs; translate
// and rotate consume the shape they are called on, so clone first when it is reused.

/** A flat region in the XY plane (one or more faces). */
export class Flat {
  constructor(cad, shape) {
    this.cad = cad;
    this.shape = shape;
  }

  _op(kind, other) {
    const { R, oc } = this.cad;
    const b = new oc[kind](this.shape.wrapped, other.shape.wrapped);
    try {
      b.Build();
      b.SimplifyResult(true, true, 1e-4);
      return new Flat(this.cad, R.castAndDelete(b.Shape()));
    } finally {
      b.delete();
    }
  }

  fuse(other) {
    return this._op('BRepAlgoAPI_Fuse', other);
  }

  cut(other) {
    return this._op('BRepAlgoAPI_Cut', other);
  }

  intersect(other) {
    return this._op('BRepAlgoAPI_Common', other);
  }

  /** Extrudes the region between heights z0 and z1. */
  prism(z0, z1) {
    const { R, oc } = this.cad;
    const v = new R.Vector([0, 0, z1 - z0]);
    const mk = new oc.BRepPrimAPI_MakePrism(this.shape.wrapped, v.wrapped, false, true);
    try {
      const solid = R.castAndDelete(mk.Shape());
      return z0 ? solid.translate([0, 0, z0]) : solid;
    } finally {
      mk.delete();
      v.delete();
    }
  }
}

export class CAD {
  constructor(R) {
    this.R = R;
    this.oc = R.getOC();
    OC = this.oc;
  }

  // ---------- flat regions (XY plane) ----------

  poly(points) {
    return new Flat(this, this.R.makePolygon(points.map(([x, y]) => [x, y, 0])));
  }

  rect(x0, y0, x1, y1) {
    return this.poly([
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ]);
  }

  circle(r, cx = 0, cy = 0) {
    const wire = this.R.assembleWire([this.R.makeCircle(r, [cx, cy, 0], [0, 0, 1])]);
    return new Flat(this, this.R.makeFace(wire));
  }

  annulus(r0, r1, cx = 0, cy = 0) {
    const outer = this.circle(r1, cx, cy);
    return r0 > 0 ? outer.cut(this.circle(r0, cx, cy)) : outer;
  }

  /** Ring sector around (cx, cy) between radii r0 and r1 and angles a0 < a1 (rad). */
  sector(cx, cy, r0, r1, a0, a1) {
    const n = Math.max(2, Math.ceil((a1 - a0) / 0.3));
    const fan = [[cx, cy]];
    for (let i = 0; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      fan.push([cx + 2 * r1 * Math.cos(a), cy + 2 * r1 * Math.sin(a)]);
    }
    return this.annulus(r0, r1, cx, cy).intersect(this.poly(fan));
  }

  /** Union of regions. */
  join(list) {
    return list.filter(Boolean).reduce((a, b) => a.fuse(b));
  }

  /** Extrudes a region between z0 and z1. */
  prism(flat, z0, z1) {
    return flat.prism(z0, z1);
  }

  // ---------- 3D ----------

  /** Cylinder of radius r from point `base` along unit vector `dir`, length h. */
  cylinder(r, h, base, dir = [0, 0, 1]) {
    return this.R.makeCylinder(r, h, base, dir);
  }

  /** Truncated cone about a vertical axis at (cx, cy): radius r0 at z0, r1 at z1. */
  cone(r0, r1, z0, z1, cx = 0, cy = 0) {
    const profile = this.R.makePolygon([
      [cx, cy, z0],
      [cx + r0, cy, z0],
      [cx + r1, cy, z1],
      [cx, cy, z1],
    ]);
    return this.R.revolution(profile, [cx, cy, 0], [0, 0, 1]);
  }

  box(x0, y0, z0, x1, y1, z1) {
    return this.R.makeBox([x0, y0, z0], [x1, y1, z1]);
  }

  union(list) {
    const items = list.filter(Boolean);
    let acc = items[0];
    for (const s of items.slice(1)) acc = acc.fuse(s);
    return acc;
  }

  subtract(body, cutters) {
    let acc = body;
    for (const c of cutters.filter(Boolean)) acc = acc.cut(c);
    return acc;
  }

  /** Copy turned about Z by `ang` (rad) and moved to (x, y). */
  place(shape, x, y, ang) {
    return shape
      .clone()
      .rotate((ang * 180) / Math.PI, [0, 0, 0], [0, 0, 1])
      .translate([x, y, 0]);
  }

  /** Inverse of place: brings a placed copy back to its own frame. */
  unplace(shape, x, y, ang) {
    return shape
      .clone()
      .translate([-x, -y, 0])
      .rotate((-ang * 180) / Math.PI, [0, 0, 0], [0, 0, 1]);
  }
}

// ---------- fillets and chamfers ----------
//
// Edges are picked by geometry: pick(edge) returns a radius, or 0 to leave the edge
// sharp. If OpenCascade cannot build the rounding, the part keeps its sharp edges
// rather than failing: the rounding is a refinement, never required for the fit.

const EPS = 1e-6;

/** Ends and middle of an edge, for picking. */
export function edgePoints(e) {
  const a = e.startPoint;
  const b = e.endPoint;
  const m = e.pointAt(0.5);
  return { a, b, m };
}

/** Straight edge along Z (a vertical edge of a prism). */
export function isVertical(e) {
  const { a, b } = edgePoints(e);
  return Math.abs(a.x - b.x) < EPS && Math.abs(a.y - b.y) < EPS && Math.abs(a.z - b.z) > 1e-3;
}

/** Edge lying in the horizontal plane z. */
export function inPlaneZ(e, z) {
  const { a, b, m } = edgePoints(e);
  return Math.abs(a.z - z) < EPS && Math.abs(b.z - z) < EPS && Math.abs(m.z - z) < EPS;
}

let OC = null; // set by the first CAD, for the validity check

/**
 * True if OpenCascade's checker finds nothing wrong with the shape. A fillet can
 * return a broken solid without raising an error; booleans on it then silently go
 * wrong (an intersection comes out empty), so every rounding is checked.
 */
export function isValidShape(shape) {
  if (!OC) return true;
  const check = new OC.BRepCheck_Analyzer(shape.wrapped, true, false);
  try {
    return check.IsValid();
  } finally {
    check.delete();
  }
}

function roundEdges(shape, kind, pick) {
  // full size first, then smaller: tight spots sometimes only take a smaller radius
  for (const scale of [1, 0.6]) {
    try {
      const out = shape[kind]((e) => (pick(e) || 0) * scale);
      if (isValidShape(out)) return out;
    } catch {
      // try the next size
    }
  }
  console.warn(`turret-chain-kit: ${kind} skipped`);
  return shape;
}

export const filletEdges = (shape, pick) => roundEdges(shape, 'fillet', pick);
export const chamferEdges = (shape, pick) => roundEdges(shape, 'chamfer', pick);

/** Triangles, normals and edge lines for the preview, plus size and volume. */
export function meshData(R, shape, tolerance = 0.05, angularTolerance = 12) {
  const m = shape.mesh({ tolerance, angularTolerance });
  const e = shape.meshEdges({ tolerance, angularTolerance });
  // edges come as one polyline per B-rep edge; the viewer wants segment pairs
  const segs = [];
  for (const g of e.edgeGroups) {
    for (let i = 0; i < g.count - 1; i++) {
      const a = (g.start + i) * 3;
      const b = (g.start + i + 1) * 3;
      segs.push(e.lines[a], e.lines[a + 1], e.lines[a + 2], e.lines[b], e.lines[b + 1], e.lines[b + 2]);
    }
  }
  const [min, max] = shape.boundingBox.bounds;
  return {
    positions: Float32Array.from(m.vertices),
    normals: Float32Array.from(m.normals),
    indices: Uint32Array.from(m.triangles),
    edges: Float32Array.from(segs),
    volume: R.measureVolume(shape),
    min,
    max,
    triangles: m.triangles.length / 3,
  };
}
