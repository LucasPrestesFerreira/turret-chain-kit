// Where the chain sits in the channel for a given turret angle.
//
// The chain's centre line runs along three circular arcs:
//  1. outer run: against the fixed wall (radius Ro), from the fixed anchor to the U-turn;
//  2. U-turn: a half circle of radius RU between the two runs;
//  3. inner run: wrapped on the hub (radius Ri), back from the U-turn to the hub anchor.
// Where the U-turn sits (phiU) is unknown: it is adjusted until N rigid links (each
// `pitch` long between pins) start at the fixed anchor and end exactly on the hub anchor.
//
// geom: { Ri, Ro, RU, Rm, pitch, N, phiF }  (mm, rad; phiF = angle of the fixed anchor)

const TWO_PI = Math.PI * 2;

class PathEval {
  constructor(g, phiU, phiM) {
    this.g = g;
    this.phiU = phiU;
    this.phiM = phiM;
    this.a = g.Ro * (phiU - g.phiF);
    this.u = Math.PI * g.RU;
    this.b = g.Ri * (phiU - phiM);
    this.S = this.a + this.u + this.b;
    this.cU = Math.cos(phiU);
    this.sU = Math.sin(phiU);
  }

  point(s, out) {
    const g = this.g;
    if (s <= this.a) {
      const phi = g.phiF + s / g.Ro;
      out[0] = g.Ro * Math.cos(phi);
      out[1] = g.Ro * Math.sin(phi);
    } else if (s <= this.a + this.u) {
      const psi = (s - this.a) / g.RU;
      const c = Math.cos(psi);
      const sn = Math.sin(psi);
      out[0] = g.Rm * this.cU + g.RU * (c * this.cU - sn * this.sU);
      out[1] = g.Rm * this.sU + g.RU * (c * this.sU + sn * this.cU);
    } else {
      const phi = this.phiU - (s - this.a - this.u) / g.Ri;
      out[0] = g.Ri * Math.cos(phi);
      out[1] = g.Ri * Math.sin(phi);
    }
  }

  /** Arc that holds s; a point exactly on a boundary belongs to the next arc. */
  segment(s) {
    if (s < this.a) return { end: this.a, R: this.g.Ro };
    if (s < this.a + this.u) return { end: this.a + this.u, R: this.g.RU };
    return { end: this.S, R: this.g.Ri };
  }
}

const tmp = [0, 0];

/** Smallest s > s0 on the path whose straight distance to (qx, qy) equals the pitch. */
function nextPivotS(pe, s0, qx, qy, p) {
  const seg = pe.segment(s0);
  if (p <= 2 * seg.R) {
    const ds = 2 * seg.R * Math.asin(p / (2 * seg.R));
    if (s0 + ds <= seg.end + 1e-12) return Math.min(s0 + ds, pe.S);
  }
  // The next pin lies on a later arc: walk in small steps, then refine.
  const step = Math.min(0.25, p / 8);
  let s1 = Math.max(s0, Math.min(seg.end, pe.S));
  for (;;) {
    const s2 = Math.min(s1 + step, pe.S);
    pe.point(s2, tmp);
    if (Math.hypot(tmp[0] - qx, tmp[1] - qy) >= p) {
      let lo = s1;
      let hi = s2;
      for (let i = 0; i < 60 && hi - lo > 1e-11; i++) {
        const mid = 0.5 * (lo + hi);
        pe.point(mid, tmp);
        if (Math.hypot(tmp[0] - qx, tmp[1] - qy) >= p) hi = mid;
        else lo = mid;
      }
      return hi;
    }
    if (s2 >= pe.S) return null;
    s1 = s2;
  }
}

function march(pe, g, pivots) {
  const pt = [0, 0];
  pe.point(0, pt);
  let qx = pt[0];
  let qy = pt[1];
  if (pivots) {
    pivots[0] = qx;
    pivots[1] = qy;
  }
  let s = 0;
  for (let k = 1; k <= g.N; k++) {
    const ns = nextPivotS(pe, s, qx, qy, g.pitch);
    if (ns === null) return { placed: k - 1, sLast: s, qx, qy };
    pe.point(ns, pt);
    qx = pt[0];
    qy = pt[1];
    if (pivots) {
      pivots[2 * k] = qx;
      pivots[2 * k + 1] = qy;
    }
    s = ns;
  }
  return { placed: g.N, sLast: s, qx, qy };
}

/**
 * > 0: the path is longer than the chain; < 0: the chain does not fit.
 * When links are missing it uses the straight distance to the end of the path, so
 * the function stays continuous where the last link starts to fit.
 */
function residual(g, phiU, phiM) {
  const pe = new PathEval(g, phiU, phiM);
  const r = march(pe, g, null);
  if (r.placed === g.N) return pe.S - r.sLast;
  const end = [0, 0];
  pe.point(pe.S, end);
  return Math.hypot(end[0] - r.qx, end[1] - r.qy) - (g.N - r.placed) * g.pitch;
}

export function wrapAngle(a) {
  let x = a % TWO_PI;
  if (x > Math.PI) x -= TWO_PI;
  if (x < -Math.PI) x += TWO_PI;
  return x;
}

/**
 * Chain pose with the hub anchor at angle phiM (rad).
 * Returns { ok, phiU, phiM, pivots (x,y pairs P0..PN), dirs (per link), joints }.
 * joints[k] is the bend at pin k, positive to the left: fixed anchor → link 1, …,
 * link N → hub anchor.
 */
export function solvePose(g, phiM) {
  const fail = {
    ok: false,
    phiU: NaN,
    phiM,
    pivots: new Float64Array(2 * (g.N + 1)),
    dirs: new Float64Array(g.N),
    joints: new Float64Array(g.N + 1),
  };
  let lo = Math.max(g.phiF, phiM) + 1e-9;
  let hi = Math.min(g.phiF, phiM) + TWO_PI - 1e-9;
  if (!(hi > lo)) return fail;
  if (residual(g, lo, phiM) > 0 || residual(g, hi, phiM) < 0) return fail;
  for (let i = 0; i < 80 && hi - lo > 1e-12; i++) {
    const mid = 0.5 * (lo + hi);
    if (residual(g, mid, phiM) >= 0) hi = mid;
    else lo = mid;
  }
  const phiU = hi;
  const pe = new PathEval(g, phiU, phiM);
  const pose = {
    ok: true,
    phiU,
    phiM,
    pivots: new Float64Array(2 * (g.N + 1)),
    dirs: new Float64Array(g.N),
    joints: new Float64Array(g.N + 1),
  };
  if (march(pe, g, pose.pivots).placed !== g.N) return fail;
  const P = pose.pivots;
  for (let k = 0; k < g.N; k++) {
    pose.dirs[k] = Math.atan2(P[2 * k + 3] - P[2 * k + 1], P[2 * k + 2] - P[2 * k]);
  }
  pose.joints[0] = wrapAngle(pose.dirs[0] - (g.phiF + Math.PI / 2));
  for (let k = 1; k < g.N; k++) pose.joints[k] = wrapAngle(pose.dirs[k] - pose.dirs[k - 1]);
  pose.joints[g.N] = wrapAngle(phiM - Math.PI / 2 - pose.dirs[g.N - 1]);
  return pose;
}
