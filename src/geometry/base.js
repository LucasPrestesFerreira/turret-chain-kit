// Fixed base: floor + outer wall + mounting lugs, with the cable notch and the two
// screw holes for the fixed terminal. Floor top at z = 0; the turret axis is Z.

import { terminalLayout, radialHole, roundWindow } from './terminals.js';
import { filletEdges, chamferEdges, isVertical, inPlaneZ, edgePoints } from './cad.js';

/**
 * Rounds the inside corners where the mounting lugs meet the outer wall (the bolts
 * clamp there) and chamfers the bottom outer edge against elephant's foot.
 */
export function roundLugs(shape, d, zBottom) {
  const outerR = d.RWall + d.params.outerWallThickness;
  const lugsDone = filletEdges(shape, (e) => {
    if (!isVertical(e)) return 0;
    const { m } = edgePoints(e);
    return Math.abs(Math.hypot(m.x, m.y) - outerR) < 0.01 && edgePoints(e).a.z < zBottom + 0.01 ? 1.5 : 0;
  });
  return chamferEdges(lugsDone, (e) => {
    if (!inPlaneZ(e, zBottom)) return 0;
    const { m } = edgePoints(e);
    return Math.hypot(m.x, m.y) > outerR - 0.01 ? 0.4 : 0;
  });
}

/** Centres of the mounting holes shared by the base and the lid. */
export function baseHoleCenters(d) {
  const P = d.params;
  const out = [];
  for (let i = 0; i < P.baseHoles; i++) {
    const a = ((P.baseHoleAngle + (360 * i) / P.baseHoles) * Math.PI) / 180;
    out.push([d.baseBoltR * Math.cos(a), d.baseBoltR * Math.sin(a)]);
  }
  return out;
}

/** Angle about the turret axis of a point on the outer run, s behind the fixed pin. */
export function fixedAngle(d, s) {
  return d.phiF - s / d.Ro;
}

export function buildBase(cad, d) {
  const P = d.params;
  const tf = P.floorThickness;
  const outerR = d.RWall + P.outerWallThickness;
  const holes = baseHoleCenters(d);
  const lugs = holes.map(([x, y]) => cad.circle(d.baseLugR, x, y));
  const floor = cad.join([cad.annulus(d.rHub + P.radialGap, outerR), ...lugs]).prism(-tf, 0);
  const wall = cad.join([cad.annulus(d.RWall, outerR), ...lugs]).prism(0, d.wallTop);
  const body = floor.fuse(wall);

  // cable notch through the wall, open at the top, in line with the terminal window
  const lay = terminalLayout(d);
  const notch = cad
    .sector(0, 0, d.RWall - 1, outerR + 1, fixedAngle(d, lay.window[1]), fixedAngle(d, lay.window[0]))
    .prism(d.t, d.wallTop + 1);
  const screwR = P.terminalScrewHole / 2;
  const screws = lay.screws.map((s) => radialHole(cad, [0, 0], fixedAngle(d, s), d.RWall - 1, P.outerWallThickness + 2, screwR, d.H / 2));
  const mounts = holes.map(([x, y]) => cad.cylinder(P.baseHoleDiameter / 2, tf + d.wallTop + 2, [x, y, -tf - 1]));
  let base = cad.subtract(body, [notch, ...screws, ...mounts]);
  base = roundWindow(base, [0, 0], [fixedAngle(d, lay.window[1]), fixedAngle(d, lay.window[0])], d.RWall, outerR);
  return roundLugs(base, d, -tf);
}

