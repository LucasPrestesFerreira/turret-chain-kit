// Fixed base: floor + outer wall + mounting lugs + the fixed anchor with the cable
// notch. Floor top at z = 0; the turret axis is Z.

import { buildAnchor, anchorWindow } from './anchor.js';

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

/** Fixed anchor frame: pin P0 on radius Ro, local x along the counter-clockwise tangent. */
export function fixedAnchorFrame(d) {
  return { x: d.Ro * Math.cos(d.phiF), y: d.Ro * Math.sin(d.phiF), ang: d.phiF + Math.PI / 2 };
}

export function buildBase(k, d) {
  const P = d.params;
  const tf = P.floorThickness;
  const tWall = P.outerWallThickness;
  const outerR = d.RWall + tWall;
  const holes = baseHoleCenters(d);
  const lugs = holes.map(([x, y]) => k.circle(d.baseLugR, x, y, 32));
  const floor = k.prism(k.union2([k.annulus(d.rHub + P.radialGap, outerR), ...lugs]), -tf, 0);
  const wall = k.prism(k.union2([k.annulus(d.RWall, outerR), ...lugs]), 0, d.wallTop);

  const f = fixedAnchorFrame(d);
  // the cable notch also cuts the outer wall, from the plate level to the top
  const win = anchorWindow(d, 'fixed');
  const notch = k.prism(
    k.rect(win.center - win.width / 2, -d.W / 2 - tWall - 8, win.center + win.width / 2, -d.W / 2 + d.tw),
    d.t,
    d.wallTop + 5,
  );
  let body = k.subtract(k.union([floor, wall]), [k.place(notch, f.x, f.y, f.ang)]);

  const anchorLocal = buildAnchor(k, d, { type: 'fixed', ext: tWall, floorBelow: tf, windowDepth: tWall + 8 });
  // keep the anchor inside the outer face of the wall
  const clip = k.prism(k.circle(outerR, 0, 0, 160), -tf - 5, d.wallTop + 5);
  body = k.union([body, k.intersect(k.place(anchorLocal, f.x, f.y, f.ang), clip)]);

  const cuts = [
    k.cylinder(f.x, f.y, -tf - 1, tf + d.t + 2, d.holeD / 2, d.holeD / 2, 24),
    k.cylinder(f.x, f.y, -tf - 0.01, d.csinkDepth + 0.01, d.csinkD / 2 + 0.01, d.holeD / 2, 24),
    ...holes.map(([x, y]) => k.cylinder(x, y, -tf - 1, tf + d.wallTop + 2, P.baseHoleDiameter / 2, P.baseHoleDiameter / 2, 32)),
  ];
  return k.subtract(body, cuts);
}
