// One chain link, the same for the whole chain: male end (pin) at x = 0, female end
// (keyhole) at x = p. See joint.js for the frame and how the snap works.

import { hexagon, maleEnd, joggle, outerPlates, snapCut, snapCorners, wallStrips, levels } from './joint.js';
import { filletEdges, inPlaneZ, isVertical, edgePoints } from './cad.js';

/** Radius of the rounded steps the cables slide over at each joint. */
export const cableEdgeR = (d) => Math.min(0.6 * d.s, 0.4 * d.t);

function cableStepPick(d, { front = true } = {}) {
  const zs = [2 * d.t + d.c, d.H - 2 * d.t - d.c];
  const r = cableEdgeR(d);
  return (e) => {
    if (!zs.some((z) => inPlaneZ(e, z))) return 0;
    const { a, b, m } = edgePoints(e);
    if (!front && m.x > d.xMale - 0.1) return 0;
    // bits shorter than the rounding (where the tongue meets the wall) are left sharp
    if (Math.hypot(a.x - b.x, a.y - b.y) < 2 * r) return 0;
    return Math.abs(m.y) < d.hw - d.tw - 0.05 ? r : 0;
  };
}

/**
 * Rounds the edges of the inner plates on the cable side: at every joint the floor
 * of the channel steps up onto the next link's plate, and the wires slide over that
 * edge each time the turret turns.
 */
export function roundCableSteps(shape, d, options) {
  return filletEdges(shape, cableStepPick(d, options));
}

/**
 * The click's rounded corners, on both plates: the tips of the two arms and the outer
 * corners of the entrance, which the pin rides over on its way in (a smooth lead-in
 * instead of corners it would shave). The two corners where the throat meets the hole
 * stay sharp: they are what holds the pin in.
 */
function snapMouthPick(d, px, tilt, only = null) {
  const { armTips, entrance, slotMouth } = snapCorners(d, px, tilt);
  const near = (m, list) => list.some((q) => Math.hypot(m.x - q[0], m.y - q[1]) < 0.02);
  const tipR = Math.min(0.35 * d.s, 0.3 * d.armW);
  const slotR = Math.min(0.3 * d.s, 0.4 * d.reliefW);
  const entranceR = 0.5 * d.s;
  return (e) => {
    if (!isVertical(e)) return 0;
    const { m } = edgePoints(e);
    if (only && !near(m, [only])) return 0;
    if (near(m, armTips)) return tipR;
    if (near(m, slotMouth)) return slotR;
    if (near(m, entrance)) return entranceR;
    return 0;
  };
}

/** Every corner of the click that gets rounded, as points in the plate. */
export function snapRoundedCorners(d, px, tilt = 0) {
  const { armTips, entrance, slotMouth } = snapCorners(d, px, tilt);
  return [...armTips, ...slotMouth, ...entrance];
}

export function roundSnapMouth(shape, d, px, tilt = 0) {
  const all = filletEdges(shape, snapMouthPick(d, px, tilt));
  if (all !== shape) return all;
  // OpenCascade sometimes refuses the set but takes the corners one at a time
  let out = shape;
  for (const q of snapRoundedCorners(d, px, tilt)) out = filletEdges(out, snapMouthPick(d, px, tilt, q));
  return out;
}

/**
 * Horizontal separators: plates across the inner height, joined to both side walls.
 * Their ends are cut on the miter planes like the walls (so the joints turn just as
 * freely) and kept a little clear of the pin axes, where the plates of two links meet.
 * Printed with the link on its side they stand upright: no overhang.
 */
function separators(cad, d, hex) {
  if (!d.separators.length) return [];
  const { p, hw, tw } = d;
  const r = Math.max(1, 0.2 * hw);
  const outline = hex
    .intersect(cad.rect(-1, -(hw - tw / 2), p + 1, hw - tw / 2))
    .cut(cad.circle(r, 0, 0))
    .cut(cad.circle(r, p, 0));
  return d.separators.map((z) => cad.prism(outline, z, z + d.sepT));
}

export function buildLink(cad, d) {
  const { p, Rf, xJoggle } = d;
  const L = levels(d);
  const hex = hexagon(cad, d, 0, p);

  const plate = hex
    .intersect(cad.rect(xJoggle - d.js, -d.hw - 1, p + 1, d.hw + 1))
    .fuse(cad.circle(Rf, p, 0))
    .cut(cad.circle(Rf + d.gap, 0, 0))
    .cut(snapCut(cad, d, p, d.throatTilt, d.slotLow, true));
  const walls = hex.intersect(wallStrips(cad, d, xJoggle, p + 1));

  const body = cad.union([
    ...maleEnd(cad, d, 0, d.xMale),
    ...joggle(cad, d, 0),
    ...outerPlates(cad, d, plate),
    cad.prism(walls, L.outerBottom[0], L.outerTop[1]),
    ...separators(cad, d, hex),
  ]);
  // both roundings in one pass (faster); one at a time if that fails
  const cable = cableStepPick(d);
  const mouth = snapMouthPick(d, p, d.throatTilt);
  const once = filletEdges(body, (e) => cable(e) || mouth(e));
  return once !== body ? once : roundSnapMouth(roundCableSteps(body, d), d, p, d.throatTilt);
}

/**
 * n small dots on the left wall (the face on top when printing), to tell the links
 * of the click test apart.
 */
export function markDots(cad, d, n) {
  const x = 0.5 * (d.xJoggle + d.p - d.hw * Math.tan(d.alphaL / 2));
  const r = 0.6 * d.s;
  const dots = [];
  for (let i = 0; i < n; i++) {
    const z = d.H / 2 + (i - (n - 1) / 2) * 4.3 * r;
    dots.push(cad.cylinder(r, r, [x, d.hw + 0.1, z], [0, -1, 0]));
  }
  return dots;
}

/** Link turned to print on its right side (y = −hw on the bed). */
export function linkPrintPose(shape, d) {
  return shape.clone().rotate(90, [0, 0, 0], [1, 0, 0]).translate([0, 0, d.hw]);
}
