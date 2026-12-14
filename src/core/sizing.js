// How big everything is: the link's cross-section and joint, the pitch, the screw
// seats, the two ends of the chain and how far the turret can turn. Plain arithmetic,
// shared by the limits (what the page lets you pick), the design and the tests.
// Lengths in mm, angles in radians.

import { CLICK_FITS, SCREWS, RULES } from './config.js';

export const DEG = Math.PI / 180;

export const STOP_MARGIN = RULES.stopMarginDeg * DEG;
const STOP_MAX = RULES.stopMaxDeg * DEG;
// with the chain straight, each side wall leaves a gap of W·tan(stop/2) at every pin;
// keeping tan(stop/2) ≤ COVER·p/W keeps the walls covering coverageMin of the side
const COVER = 1 - RULES.coverageMin;

/** The click of one fit: how much narrower the throat is than the pin and where it meets the hole. */
export function clickOf(cs, fitKey) {
  const fit = CLICK_FITS[fitKey] ?? CLICK_FITS.normal;
  const interference = fit.share * cs.pinR;
  const throat = 2 * cs.pinR - interference;
  const cornerAngle = Math.asin(Math.min(1, throat / 2 / cs.holeR));
  // turning the keyhole up by this much puts the corner of the throat at the top of
  // the hole, so the click prints without anything starting in mid-air (link.js)
  return { interference, throat, cornerAngle, tiltFull: Math.PI / 2 - cornerAngle };
}

/**
 * Cross-section and joint proportions from the inner size and the wall thickness
 * (see geometry/joint.js for what each piece is). Clearances grow slowly with the
 * size, since big prints shrink and warp more; the click grows with the pin, and the
 * pin with the inner width (it sits on a tongue between the side walls).
 */
export function section({ innerWidth: bi, innerHeight: hi, wallThickness: T }) {
  const W = bi + 2 * T;
  const hw = W / 2;
  const cl = 1 + Math.max(0, W - 30) / 100;
  const t = T; // top and bottom plates
  const tw = T; // side walls
  const c = 0.3 * cl; // gap between the nested plates of two links
  const H = hi + 2 * (2 * t + c);
  const Rf = hw; // round front end
  const gap = 0.3 * cl; // round end of the link behind ↔ joggle
  const radialClear = 0.3 * cl; // chain ↔ hub and wall
  const tongueInset = 0.6 * cl; // tongue ↔ side walls of the link in front
  const tjc = 0.4 * cl; // tongue of the link in front ↔ joggle
  const jl = Math.max(1, 0.6 * T); // the joggle runs this far past xJoggle…
  const js = Math.max(1.5, 0.9 * T); // …and starts this far before it
  const xJoggle = Math.sqrt((Rf + gap) ** 2 - (bi / 2) ** 2) + 0.2 * cl;
  const tongueR = bi / 2 - tongueInset;
  const pinR = Math.max(1.3, 0.42 * tongueR);
  const pinClearance = Math.max(0.2, 0.015 * pinR);
  const holeR = pinR + pinClearance;
  const s = Math.max(1, pinR / 1.6); // scale of the small features of the click
  const armW = Math.max(0.9, 0.64 * pinR);
  const reliefW = Math.max(0.8, 0.4 + 0.18 * pinR);
  const reliefR = holeR + armW;
  const ringMin = Math.max(0.9, 0.12 * Rf);
  const cs = {
    bi, hi, T, W, hw, H, t, tw, c, cl, Rf, gap, radialClear, tongueInset, tjc, jl, js, xJoggle,
    tongueR, pinR, pinClearance, holeR, s, armW, reliefW, reliefR, ringMin,
  };
  // The shortest link the joint fits in, and long enough for the walls to cover the
  // sides at the largest stop. The pitch depends on nothing else (not on the click
  // fit: the click test needs three links that differ only in the click).
  // behind the hole the arc slot reaches round to the back (140° past the turned
  // throat), where the plate is cut back to clear the round end of the link behind:
  // keep a ring of plastic between the two, which is also where the arms are rooted
  // and the inner plates of the male end reach forward under the outer plates (cut
  // back to clear the round end of the link behind) by 0.8 mm at least before the
  // tongue of the link in front: the top and bottom stay closed, with no gap between
  // the two levels
  const overlap = 0.8 * cl;
  cs.pJoint = Math.max(tongueR / 0.42, xJoggle + jl + tjc + tongueR, Rf + gap + reliefR + reliefW + ringMin, Rf + gap + overlap + tjc + tongueR);
  cs.pBase = Math.max(cs.pJoint, (W * Math.tan(STOP_MAX / 2)) / COVER);
  // the inner plates of a male end run forward as far as the tongue in front allows
  cs.xMale = cs.pBase - tongueR - tjc;
  cs.ok = tongueR - pinR >= 1 - 1e-9 && reliefR + reliefW <= Rf - ringMin + 1e-9;
  // separators: horizontal plates splitting the inner height into levels
  cs.sepT = Math.max(1, 0.6 * T);
  return cs;
}

/** Height of each level of the inner height with n separators. */
export function levelHeight(cs, n) {
  return (cs.hi - n * cs.sepT) / (n + 1);
}

/** Heights (z, bottom of each plate) of n separators, equally spaced in the inner height. */
export function separatorLevels(cs, n) {
  const z0 = 2 * cs.t + cs.c; // floor of the inner height (top of the male end's lower plate)
  const level = levelHeight(cs, n);
  return Array.from({ length: n }, (_, i) => z0 + (i + 1) * level + i * cs.sepT);
}

/** Largest bend per joint a link of pitch p may have (each side). */
export function stopMaxFor(cs, p) {
  return Math.min(STOP_MAX, 2 * Math.atan((COVER * p) / cs.W));
}

/**
 * Pitch for a bend radius: always the shortest that fits, so the U-turn has as many
 * links as possible. (The click's tilt does not depend on the stops: design.js.)
 */
export function pitchFor(cs) {
  return cs.pBase;
}

/** Smallest bend radius the links take: the left stop at its largest. */
export function minBendRadius(cs) {
  return cs.pBase / (2 * Math.sin((stopMaxFor(cs, cs.pBase) - STOP_MARGIN) / 2));
}

/**
 * Pin circles of the chain (top view). The hub of diameter Di turns with the turret;
 * the chain's centre line wraps it at Ri, runs along the wall at Ro and turns back
 * through the U of radius KR in between. Ri is pushed out until the middle of each
 * straight link clears the hub.
 */
export function radii(cs, Di, KR) {
  const p = pitchFor(cs);
  const rHub = Di / 2;
  const Ri = Math.hypot(rHub + cs.hw + cs.radialClear, p / 2);
  const RU = KR;
  const Ro = Ri + 2 * RU;
  const asin = (x) => 2 * Math.asin(Math.min(1, x));
  const alphaU = asin(p / (2 * RU));
  const alphaHub = asin(p / (2 * Ri));
  return {
    p, rHub, Ri, Ro, RU,
    Rm: Ri + RU,
    RWall: Ro + cs.hw + cs.radialClear,
    alphaU,
    alphaHub,
    alphaWall: asin(p / (2 * Ro)),
    alphaL: alphaU + STOP_MARGIN, // left stop: the U-turn
    alphaR: alphaHub + STOP_MARGIN, // right stop: around the hub
  };
}

export const screwByKey = (key) => SCREWS.find((s) => s.key === key) ?? SCREWS.find((s) => s.key === 'M3');

/** Hole for one screw: through hole, and the seat for its head (counterbore or 90° countersink). */
export function screwSeat(key, head) {
  const screw = screwByKey(key);
  if (head === 'flat') {
    const D = screw.flat.d + 0.4;
    return { screw, head: 'flat', D, depth: (D - screw.clearance) / 2, clearance: screw.clearance };
  }
  return { screw, head: 'socket', D: screw.socket.d + 0.6, depth: screw.socket.k + 0.4, clearance: screw.clearance };
}

/**
 * Which screws suit this chain: not thinner than about H/16, not thicker than H/3,
 * and the head seat fits the end's block (height H, depth about W).
 */
export function screwFits(cs, key, head) {
  const seat = screwSeat(key, head);
  const d = seat.screw.d;
  const thinnest = SCREWS.filter((s) => s.d <= cs.H / 16).pop() ?? SCREWS[0];
  if (d < thinnest.d) return { ok: false, why: 'thin', seat };
  if (d > cs.H / 3) return { ok: false, why: 'thick', seat };
  const fitsHeight = seat.D + 2 * Math.max(1, 0.08 * cs.H) <= cs.H;
  const fitsDepth = seat.depth + Math.max(2, 0.6 * d) <= cs.W + cs.radialClear;
  return fitsHeight && fitsDepth ? { ok: true, seat } : { ok: false, why: 'thick', seat };
}

/**
 * Where things are along one end of the chain, as arc lengths from its pin along
 * the chain's path (radius pathR): the cable window and the block with the two
 * screws, whose heads sit on the face at radius faceR.
 */
export function terminalLayout(cs, seat, pathR, faceR, count = 2) {
  const ratio = Math.max(1, pathR / faceR); // arcs on the face are shorter by this
  const m = Math.max(1.5, 0.25 * seat.D); // plastic around each head
  // past the round end (female) or the inner plates (male), with plastic between
  const w0 = Math.max(cs.Rf, cs.xMale) + Math.max(1.5, cs.T);
  const w1 = w0 + Math.max(6, cs.bi);
  const b1 = w1 + (count * seat.D + (count + 1) * m) * ratio;
  const e = (seat.D / 2 + m) * ratio;
  const screws = count === 1 ? [0.5 * (w1 + b1)] : [b1 - e, w1 + e];
  return { window: [w0, w1], block: [w1, b1], screws, length: b1, margin: m };
}

/**
 * How far, as an angle about the turret axis, the links of the U reach past the
 * U's centre line within the band of radii [r0, r1] where an end of the chain sits.
 * The links stay inside the circle of radius RU + hw about the U's centre (at Rm);
 * seen from the axis, that circle spans asin(ρ/Rm) where its tangent touches, or
 * less if the tangent point is outside the band.
 */
function uReach(Rm, rho, r0, r1) {
  const tangent = Math.sqrt(Math.max(0, Rm * Rm - rho * rho));
  const r = Math.min(r1, Math.max(r0, tangent));
  const c = (r * r + Rm * Rm - rho * rho) / (2 * r * Rm);
  return c >= 1 ? 0 : Math.acos(Math.max(-1, c));
}

/**
 * How far the turret can turn with this chain in this channel. The U-turn moves
 * between the two ends; each run (along the wall, around the hub) can wrap almost
 * a full turn, minus the end at its far side, the reach of the U and a clearance.
 * The run around the hub fills up first, which gives (Ri·Bwrap − bMin)(1/Ri + 1/Ro).
 */
export function turnLimits(cs, seat, Di, KR, count = 2) {
  const r = radii(cs, Di, KR);
  const layF = terminalLayout(cs, seat, r.Ro, r.Ro - cs.hw, count);
  const layH = terminalLayout(cs, seat, r.Ri, r.Ri + cs.hw, count);
  const clrAng = (3 * cs.cl) / r.Rm;
  const rho = r.RU + cs.hw;
  const reachF = uReach(r.Rm, rho, r.Ro - cs.hw, r.RWall);
  const reachH = uReach(r.Rm, rho, r.rHub, r.Ri + cs.hw);
  const Awrap = 2 * Math.PI - layF.length / r.Ro - reachF - clrAng;
  const Bwrap = 2 * Math.PI - layH.length / r.Ri - reachH - clrAng;
  const aMin = 0.5 * r.p;
  const bMin = 0.5 * r.p;
  const invSum = 1 / r.Ri + 1 / r.Ro;
  const geomMax = (r.Ri * Bwrap - bMin) * invSum;
  const linksMax = (RULES.maxLinks * r.p - Math.PI * r.RU - aMin - bMin) * invSum;
  return { ...r, layF, layH, clrAng, reachF, reachH, Awrap, Bwrap, aMin, bMin, invSum, geomMax, linksMax, max: Math.min(geomMax, linksMax) };
}
