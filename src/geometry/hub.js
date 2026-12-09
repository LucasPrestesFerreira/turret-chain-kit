// Hub: the ring that turns with the turret, with screw bosses inside, the cable
// window and the two screw holes for the hub terminal. Shown at turret angle 0; the
// viewer turns it about Z.

import { terminalLayout, radialHole } from './terminals.js';

export function hubHoleCenters(d) {
  const P = d.params;
  const out = [];
  for (let i = 0; i < P.hubHoles; i++) {
    const a = ((P.hubHoleAngle + (360 * i) / P.hubHoles) * Math.PI) / 180;
    out.push({ x: d.hubBoltR * Math.cos(a), y: d.hubBoltR * Math.sin(a), a });
  }
  return out;
}

/** Angle about the turret axis (turret at 0) of a point on the inner run, s past the hub pin. */
export function hubAngle(d, s) {
  return d.phiH0 - s / d.Ri;
}

export function buildHub(cad, d) {
  const P = d.params;
  const rIn = d.rHub - P.hubWallThickness;
  const regions = [cad.annulus(rIn, d.rHub)];
  const holes = [];
  for (const { x, y, a } of hubHoleCenters(d)) {
    // boss joined to the hub wall by a rib
    const tx = -Math.sin(a);
    const ty = Math.cos(a);
    const b = d.hubBossR;
    const rw = rIn + 0.6;
    const rib = cad.poly([
      [x + tx * b, y + ty * b],
      [x - tx * b, y - ty * b],
      [rw * Math.cos(a) - tx * b, rw * Math.sin(a) - ty * b],
      [rw * Math.cos(a) + tx * b, rw * Math.sin(a) + ty * b],
    ]);
    regions.push(cad.circle(b, x, y), rib.intersect(cad.circle(d.rHub - 0.5)));
    holes.push(cad.cylinder(P.hubHoleDiameter / 2, d.hubTop + 2, [x, y, -1]));
  }
  const body = cad.join(regions).prism(0, d.hubTop);

  const lay = terminalLayout(d);
  const window = cad.sector(0, 0, rIn - 1, d.rHub + 1, hubAngle(d, lay.window[1]), hubAngle(d, lay.window[0])).prism(d.t, d.H - d.t);
  const screwR = P.terminalScrewHole / 2;
  const screws = lay.screws.map((s) => radialHole(cad, [0, 0], hubAngle(d, s), rIn - 1, P.hubWallThickness + 2, screwR, d.H / 2));
  return cad.subtract(body, [window, ...screws, ...holes]);
}

