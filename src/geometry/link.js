// One chain link, the same for the whole chain: male end (pin) at x = 0, female end
// (keyhole) at x = p. See joint.js for the frame and how the snap works.

import { hexagon, maleEnd, joggle, outerPlates, snapRegion, snapCut, snapCorners, wallStrips, levels } from './joint.js';
import { filletEdges, inPlaneZ, isVertical, edgePoints } from './cad.js';

/**
 * Rounds the two outside corners of the throat mouth on both plates: the tip of the
 * upper arm, where the pin starts pushing it (a lead-in instead of a sharp corner
 * that the pin would shave), and the front corner of the lower lip. The corners where
 * the throat meets the hole stay sharp: they are what holds the pin in.
 */
function snapMouthPick(d, px) {
  const { armTip, lipFront } = snapCorners(d, px);
  const near = (m, q) => Math.hypot(m.x - q[0], m.y - q[1]) < 0.02;
  const armR = Math.min(0.5, 0.45 * d.armW);
  return (e) => {
    if (!isVertical(e)) return 0;
    const { m } = edgePoints(e);
    if (near(m, armTip)) return armR;
    if (near(m, lipFront)) return 0.6;
    return 0;
  };
}

export function roundSnapMouth(shape, d, px) {
  return filletEdges(shape, snapMouthPick(d, px));
}

/** Radius of the rounded steps the cables slide over at each joint. */
export const CABLE_EDGE_R = 0.6;

function cableStepPick(d, { front = true } = {}) {
  const zs = [2 * d.t + d.c, d.H - 2 * d.t - d.c];
  return (e) => {
    if (!zs.some((z) => inPlaneZ(e, z))) return 0;
    const { m } = edgePoints(e);
    if (!front && m.x > d.xMale - 0.1) return 0;
    return Math.abs(m.y) < d.hw - d.tw - 0.05 ? CABLE_EDGE_R : 0;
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

export function buildLink(cad, d) {
  const { p, Rf, xJoggle } = d;
  const L = levels(d);
  const hex = hexagon(cad, d, 0, p);

  const plate = hex
    .intersect(cad.rect(xJoggle - 1.5, -d.hw - 1, p + 1, d.hw + 1))
    .fuse(snapRegion(cad, d, p))
    .cut(cad.circle(Rf + 0.3, 0, 0))
    .cut(snapCut(cad, d, p));
  const walls = hex.intersect(wallStrips(cad, d, xJoggle, p + 1));

  const body = cad.union([
    ...maleEnd(cad, d, 0, d.xMale),
    ...joggle(cad, d, 0),
    ...outerPlates(cad, d, plate),
    cad.prism(walls, L.outerBottom[0], L.outerTop[1]),
  ]);
  // both roundings in one pass (faster); one at a time if that fails
  const cable = cableStepPick(d);
  const mouth = snapMouthPick(d, p);
  const once = filletEdges(body, (e) => cable(e) || mouth(e));
  return once !== body ? once : roundSnapMouth(roundCableSteps(body, d), d, p);
}

/**
 * n small dots on the left wall (the face on top when printing), to tell the links
 * of the click test apart.
 */
export function markDots(cad, d, n) {
  const x = 0.5 * (d.xJoggle + d.p - d.hw * Math.tan(d.alphaL / 2));
  const dots = [];
  for (let i = 0; i < n; i++) {
    const z = d.H / 2 + (i - (n - 1) / 2) * 2.6;
    dots.push(cad.cylinder(0.6, 0.6, [x, d.hw + 0.1, z], [0, -1, 0]));
  }
  return dots;
}

/** Link turned to print on its right side (y = −hw on the bed). */
export function linkPrintPose(shape, d) {
  return shape.clone().rotate(90, [0, 0, 0], [1, 0, 0]).translate([0, 0, d.hw]);
}
