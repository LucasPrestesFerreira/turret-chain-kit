// The two ends of the chain, printed as separate parts and screwed in place:
// - fixed end: a female end at the first pin P0, curved along the outer wall;
// - hub end: a male end at the last pin PN, curved around the hub.
// Each is a short piece of closed channel that continues the chain path, with a
// window that lets the cables out (through the wall / into the hub) and a solid
// block at the far end for two radial screws. The screws go in from the channel
// side, through the block, into the wall or the hub; the head sits in a counterbore
// (cylindrical head) or in a 90° countersink (flat head), below the face.
//
// Built in the frame of its pin (see joint.js): x along the chain, y to the left.

import { levels, maleEnd, joggle, outerPlates, snapCut, frontOfPin, behindPin } from './joint.js';
import { filletEdges, chamferEdges, isVertical, edgePoints } from './cad.js';
import { roundCableSteps, roundSnapMouth } from './link.js';

const HALF_PI = Math.PI / 2;
const DEG = 180 / Math.PI;

/** Frame of the fixed end: pin P0 on radius Ro, x along the counter-clockwise tangent. */
export function fixedFrame(d) {
  return { x: d.Ro * Math.cos(d.phiF), y: d.Ro * Math.sin(d.phiF), ang: d.phiF + HALF_PI };
}

/** Frame of the hub end at turret angle 0: pin PN on radius Ri, x along the clockwise tangent. */
export function hubFrame(d) {
  return { x: d.Ri * Math.cos(d.phiH0), y: d.Ri * Math.sin(d.phiH0), ang: d.phiH0 - HALF_PI };
}

/**
 * A solid built along local +Z from the origin, turned so that local Z runs
 * horizontally at angle a, local Y points up (world Z) and local X along the
 * counter-clockwise tangent of a, then moved to point q.
 */
function alongRay(shape, a, q) {
  return shape
    .rotate(90, [0, 0, 0], [1, 0, 0])
    .rotate((a + HALF_PI) * DEG, [0, 0, 0], [0, 0, 1])
    .translate(q);
}

/**
 * Round hole of radius r and length len along local Z, with a 45° roof whose tip
 * points to local +X (tip 1) or −X (tip −1). The ends print standing up, so their
 * screw holes lie sideways; the roof keeps the top of each hole from sagging.
 */
function teardrop(cad, r, len, tip) {
  const k = r / Math.SQRT2;
  const a = r * Math.SQRT2;
  // counter-clockwise either way
  const roof = tip > 0 ? [[0, 0], [k, -k], [a, 0], [k, k]] : [[0, 0], [-k, k], [-a, 0], [-k, -k]];
  return cad.circle(r).fuse(cad.poly(roof)).prism(0, len);
}

/**
 * One screw hole about centre c at angle a: the head goes on the face at radius
 * rFace (the channel side) and the screw runs through to the face at rFar. Seen
 * standing up to print, "up" is the counter-clockwise tangent (toward the pin).
 */
function screwHole(cad, d, c, a, rFace, rFar) {
  const { seat } = d;
  const sgn = rFar > rFace ? 1 : -1;
  const dir = sgn > 0 ? a : a + Math.PI;
  const start = [c[0] + (rFace - sgn) * Math.cos(a), c[1] + (rFace - sgn) * Math.sin(a), d.H / 2];
  const through = teardrop(cad, seat.clearance / 2, Math.abs(rFar - rFace) + 2, sgn);
  // both seats start 1 mm out in the channel; the countersink is a 45° cone
  const head = seat.head === 'flat' ? cad.cone(seat.D / 2 + 1, seat.clearance / 2, 0, seat.depth + 1) : teardrop(cad, seat.D / 2, seat.depth + 1, sgn);
  return [alongRay(through, dir, start), alongRay(head, dir, start)];
}

/**
 * Fixed end. The turret centre is at (0, Ro) in its frame and the body runs
 * backward (clockwise) from the pin, between the chain's inner face and the wall.
 */
export function buildFixedTerminal(cad, d) {
  const { hw, tw, H, t, Ro, RWall } = d;
  const L = levels(d);
  const lay = d.layF;
  const cy = Ro;
  const ang = (s) => -HALF_PI - s / Ro; // angle about the centre at arc length s behind the pin
  const rIn = Ro - hw;
  const rOut = RWall; // against the wall
  // the miter on the right opens to fixedStopR, so the first link goes in along the
  // turned throat (design.js)
  const miters = { ...d, alphaR: d.fixedStopR };
  // the sector runs 0.5 mm past the pin; the V of the miters is then cut out
  const body = cad.sector(0, cy, rIn, rOut, ang(lay.length), -HALF_PI + 0.5 / Ro).cut(frontOfPin(cad, miters, 0, 2 * hw, hw + 1));

  // Standing on its screw block to print, the keyhole is turned to point straight
  // up: both arms grow from their roots up to their tips, nothing starts in mid-air.
  const plate = body.fuse(cad.circle(d.Rf, 0, 0)).cut(snapCut(cad, d, 0, d.fixedTilt));
  const cavity = cad.sector(0, cy, Ro - hw + tw, Ro + hw - tw, ang(lay.block[0]), -HALF_PI + 0.5);
  const walls = body.cut(cavity);
  const solid = cad.union([...outerPlates(cad, d, plate), walls.prism(L.outerBottom[0], L.outerTop[1])]);

  const win = cad.sector(0, cy, Ro, rOut + 2, ang(lay.window[1]), ang(lay.window[0])).prism(t, H - t);
  const holes = lay.screws.flatMap((s) => screwHole(cad, d, [0, cy], ang(s), rIn, rOut));
  const cut = roundSnapMouth(cad.subtract(solid, [win, ...holes]), d, 0, d.fixedTilt);
  // printed standing on the screw block: the window side nearer the pin is on top
  return roundWindow(cut, [0, cy], { top: ang(lay.window[0]), bottom: ang(lay.window[1]) }, Ro + hw - tw, rOut);
}

/**
 * Hub end. The turret centre is at (0, −Ri) in its frame and the body runs
 * forward (clockwise) from the pin, between the hub and the chain's outer face.
 */
export function buildHubTerminal(cad, d) {
  const { hw, tw, H, t, Ri, rHub, xJoggle } = d;
  const L = levels(d);
  const lay = d.layH;
  const cy = -Ri;
  const ang = (s) => HALF_PI - s / Ri;
  const rIn = rHub; // against the hub
  const rOut = Ri + hw;
  const sector = cad.sector(0, cy, rIn, rOut, ang(lay.length), HALF_PI + 0.5 / Ri).cut(behindPin(cad, d, 0, 2 * hw, hw + 1));

  // near the pin the male end's inner plates take the place of the outer plates and walls
  const near = (x) => cad.rect(-hw, -3 * hw, x, 3 * hw);
  const plate = sector.cut(near(xJoggle - d.js)).cut(cad.circle(d.Rf + d.gap, 0, 0));
  const cavity = cad.sector(0, cy, Ri - hw + tw, Ri + hw - tw, ang(lay.block[0]), HALF_PI + 0.5);
  const walls = sector.cut(near(xJoggle)).cut(cavity);
  const band = cad.annulus(rIn, rOut, 0, cy);
  const solid = cad.union([
    ...maleEnd(cad, d, 0, d.xMale, band),
    ...joggle(cad, d, 0, band),
    ...outerPlates(cad, d, plate),
    walls.prism(L.outerBottom[0], L.outerTop[1]),
  ]);

  const win = cad.sector(0, cy, rIn - 2, Ri, ang(lay.window[1]), ang(lay.window[0])).prism(t, H - t);
  const holes = lay.screws.flatMap((s) => screwHole(cad, d, [0, cy], ang(s), rOut, rIn));
  // the front edge of the inner plates runs into the curved body here: only the tongue side
  const cut = roundCableSteps(cad.subtract(solid, [win, ...holes]), d, { front: false });
  // printed standing on the screw block: the window side nearer the pin is on top
  return roundWindow(cut, [0, cy], { top: ang(lay.window[0]), bottom: ang(lay.window[1]) }, Ri - hw + tw, rIn);
}

/**
 * Softens the upright edges of a cable window cut through a curved wall: the wires
 * turn around them on their way out. rCable is the radius of the wall face inside
 * the channel (bigger rounding), rFar the face on the other side.
 * sides: the window's two sides by angle about c, { top, bottom } as the part is
 * printed standing up: the side that is the window's ceiling in print gets a 45°
 * chamfer instead, which prints without support.
 */
export function roundWindow(shape, c, sides, rCable, rFar) {
  const wall = Math.abs(rCable - rFar);
  const rNear = Math.min(1, 0.5 * wall);
  const rOther = Math.min(0.6, Math.max(0, wall - rNear - 0.2));
  // In an end the far side of the window is where the cavity ends at the screw
  // block, a three-face corner that does not take a rounding: only its outer edge.
  const list = [[sides.top, 'chamfer', true], [sides.bottom, 'fillet', false]];
  const at = (e, side, radius) => {
    if (!isVertical(e)) return false;
    const { m } = edgePoints(e);
    const a = Math.atan2(m.y - c[1], m.x - c[0]);
    return Math.abs(Math.atan2(Math.sin(a - side), Math.cos(a - side))) < 1e-3 && Math.abs(Math.hypot(m.x - c[0], m.y - c[1]) - radius) < 0.01;
  };
  let out = shape;
  for (const [side, kind, cableFace] of list) {
    const round = kind === 'chamfer' ? chamferEdges : filletEdges;
    // channel side first (the wires bend there), then the other face
    if (cableFace) out = round(out, (e) => (at(e, side, rCable) ? rNear : 0));
    if (rOther > 0) out = round(out, (e) => (at(e, side, rFar) ? rOther : 0));
  }
  return out;
}

/** Outward normal of the screw block's end face, as an angle in the end's frame. */
function endFaceAngle(d, kind) {
  const a = kind === 'fixed' ? -HALF_PI - d.layF.length / d.Ro : HALF_PI - d.layH.length / d.Ri;
  return Math.atan2(-Math.cos(a), Math.sin(a));
}

/** Which way is up, in the end's frame, when it prints standing on its screw block. */
export function printUpAngle(d, kind) {
  const a = endFaceAngle(d, kind) + Math.PI;
  return Math.atan2(Math.sin(a), Math.cos(a)); // within ±180°
}

/**
 * End turned to print standing on the flat face of its screw block, so the plates
 * with the snap stand upright like the links do.
 */
export function terminalPrintPose(shape, d, kind) {
  const nAng = endFaceAngle(d, kind);
  const turned = shape
    .clone()
    .rotate((-nAng * 180) / Math.PI, [0, 0, 0], [0, 0, 1])
    .rotate(90, [0, 0, 0], [0, 1, 0]);
  const [min, max] = turned.boundingBox.bounds;
  return turned.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]]);
}
