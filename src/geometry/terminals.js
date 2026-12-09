// The two ends of the chain, printed as separate parts and screwed in place:
// - fixed terminal: a female end at the first pin P0, curved along the outer wall;
// - hub terminal: a male end at the last pin PN, curved around the hub.
// Each is a short piece of closed channel that continues the chain path, with a
// window that lets the cables out (through the wall / into the hub) and a solid
// block at the far end for two radial M3 screws.
//
// Built in the frame of its pin (see joint.js): x along the chain, y to the left.

import { levels, maleEnd, joggle, outerPlates, snapCut, wedgeBack, wedgeFront } from './joint.js';
import { filletEdges, isVertical, edgePoints } from './cad.js';
import { roundCableSteps } from './link.js';

const HALF_PI = Math.PI / 2;

/** Frame of the fixed terminal: pin P0 on radius Ro, x along the counter-clockwise tangent. */
export function fixedFrame(d) {
  return { x: d.Ro * Math.cos(d.phiF), y: d.Ro * Math.sin(d.phiF), ang: d.phiF + HALF_PI };
}

/** Frame of the hub terminal at turret angle 0: pin PN on radius Ri, x along the clockwise tangent. */
export function hubFrame(d) {
  return { x: d.Ri * Math.cos(d.phiH0), y: d.Ri * Math.sin(d.phiH0), ang: d.phiH0 - HALF_PI };
}

/**
 * Where things are along a terminal, as arc lengths from its pin along the chain
 * path: the cable window and the screw block.
 */
export function terminalLayout(d) {
  const w0 = d.Rf + 1.5;
  const w1 = w0 + d.windowWidth;
  const b0 = d.anchorLen - d.screwBlock;
  const b1 = d.anchorLen;
  return { window: [w0, w1], block: [b0, b1], screws: [b1 - 3.5, b0 + 3.5] };
}

/**
 * Fixed terminal. The turret centre is at (0, Ro) in its frame and the body runs
 * backward (clockwise) from the pin, between the chain's inner face and the wall.
 */
export function buildFixedTerminal(cad, d) {
  const { hw, tw, H, t, Ro, RWall } = d;
  const L = levels(d);
  const lay = terminalLayout(d);
  const cy = Ro;
  const ang = (s) => -HALF_PI - s / Ro; // angle about the centre at arc length s behind the pin
  const rIn = Ro - hw;
  const rOut = RWall - 0.2;
  const behind = wedgeBack(cad, d, 0, -2 * d.anchorLen, -2 * hw, 2 * hw);
  const body = cad.sector(0, cy, rIn, rOut, ang(d.anchorLen), -HALF_PI + 0.01).intersect(behind);

  const plate = body.fuse(cad.circle(d.Rf, 0, 0)).cut(snapCut(cad, d, 0));
  const cavity = cad.sector(0, cy, Ro - hw + tw, Ro + hw - tw, ang(lay.block[0]), -HALF_PI + 0.5);
  const walls = body.cut(cavity);
  let solid = cad.union([...outerPlates(cad, d, plate), walls.prism(L.outerBottom[0], L.outerTop[1])]);

  const win = cad.sector(0, cy, Ro, rOut + 2, ang(lay.window[1]), ang(lay.window[0])).prism(t, H - t);
  const pilots = lay.screws.map((s) => radialHole(cad, [0, cy], ang(s), rOut + 1, -9, d.params.terminalScrewPilot / 2, H / 2));
  const cut = cad.subtract(solid, [win, ...pilots]);
  return roundWindow(cut, [0, cy], [ang(lay.window[1]), ang(lay.window[0])], Ro + hw - tw, rOut);
}

/**
 * Hub terminal. The turret centre is at (0, −Ri) in its frame and the body runs
 * forward (clockwise) from the pin, between the hub and the chain's outer face.
 */
export function buildHubTerminal(cad, d) {
  const { hw, tw, H, t, Ri, rHub, xJoggle } = d;
  const L = levels(d);
  const lay = terminalLayout(d);
  const cy = -Ri;
  const ang = (s) => HALF_PI - s / Ri;
  const rIn = rHub + 0.2;
  const rOut = Ri + hw;
  const ahead = wedgeFront(cad, d, 0, 2 * d.anchorLen, -2 * hw, 2 * hw);
  const sector = cad.sector(0, cy, rIn, rOut, ang(d.anchorLen), HALF_PI - 0.01).intersect(ahead);

  const plate = sector.intersect(cad.rect(xJoggle - 1.5, -2 * hw, 2 * d.anchorLen, 2 * hw)).cut(cad.circle(d.Rf + 0.3, 0, 0));
  const cavity = cad.sector(0, cy, Ri - hw + tw, Ri + hw - tw, ang(lay.block[0]), HALF_PI + 0.5);
  const walls = sector.intersect(cad.rect(xJoggle, -2 * hw, 2 * d.anchorLen, 2 * hw)).cut(cavity);
  const solid = cad.union([
    ...maleEnd(cad, d, 0, d.xMale),
    ...joggle(cad, d, 0),
    ...outerPlates(cad, d, plate),
    walls.prism(L.outerBottom[0], L.outerTop[1]),
  ]);

  const win = cad.sector(0, cy, rIn - 2, Ri, ang(lay.window[1]), ang(lay.window[0])).prism(t, H - t);
  const pilots = lay.screws.map((s) => radialHole(cad, [0, cy], ang(s), rIn - 1, 9, d.params.terminalScrewPilot / 2, H / 2));
  // the front edge of the inner plates runs into the curved body here: only the tongue side
  const cut = roundCableSteps(cad.subtract(solid, [win, ...pilots]), d, { front: false });
  return roundWindow(cut, [0, cy], [ang(lay.window[1]), ang(lay.window[0])], Ri - hw + tw, rIn);
}

/**
 * Rounds the upright edges of a cable window cut through a curved wall: the wires
 * turn around them on their way out. rCable is the radius of the wall face inside
 * the channel (bigger rounding), rFar the face on the other side.
 */
export function roundWindow(shape, c, angles, rCable, rFar) {
  const wall = Math.abs(rCable - rFar);
  const rNear = Math.min(1, 0.5 * wall);
  const rOther = Math.min(0.6, Math.max(0, wall - rNear - 0.2));
  const at = (e, radius) => {
    if (!isVertical(e)) return false;
    const { m } = edgePoints(e);
    const a = Math.atan2(m.y - c[1], m.x - c[0]);
    const onSide = angles.some((w) => Math.abs(Math.atan2(Math.sin(a - w), Math.cos(a - w))) < 1e-3);
    return onSide && Math.abs(Math.hypot(m.x - c[0], m.y - c[1]) - radius) < 0.01;
  };
  // channel side first (the wires bend there), then the other face
  const near = filletEdges(shape, (e) => (at(e, rCable) ? rNear : 0));
  return rOther > 0 ? filletEdges(near, (e) => (at(e, rFar) ? rOther : 0)) : near;
}

/**
 * Radial hole about centre c at angle a: starts at radius r and runs `len` outward
 * (negative = inward), at height z.
 */
export function radialHole(cad, c, a, r, len, radius, z) {
  const u = [Math.cos(a), Math.sin(a), 0];
  const dir = len >= 0 ? u : u.map((v) => -v);
  return cad.cylinder(radius, Math.abs(len), [c[0] + r * u[0], c[1] + r * u[1], z], dir);
}

/**
 * Terminal turned to print standing on the flat face of its screw block, so the
 * plates with the snap stand upright like the links do.
 */
export function terminalPrintPose(shape, d, kind) {
  const a = kind === 'fixed' ? -HALF_PI - d.anchorLen / d.Ro : HALF_PI - d.anchorLen / d.Ri;
  // outward normal of the end face, in the terminal frame
  const nAng = Math.atan2(-Math.cos(a), Math.sin(a));
  const turned = shape
    .clone()
    .rotate((-nAng * 180) / Math.PI, [0, 0, 0], [0, 0, 1])
    .rotate(90, [0, 0, 0], [0, 1, 0]);
  const [min, max] = turned.boundingBox.bounds;
  return turned.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]]);
}
