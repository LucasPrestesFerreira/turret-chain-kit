// Hub: the ring that turns with the turret, with screw bosses inside and the hub
// anchor outside. Shown at turret angle 0; the viewer rotates it about Z.

import { buildAnchor, anchorWindow } from './anchor.js';

/** Hub anchor frame at turret angle 0: pin PN on radius Ri, local x along the clockwise tangent. */
export function hubAnchorFrame(d) {
  return { x: d.Ri * Math.cos(d.phiH0), y: d.Ri * Math.sin(d.phiH0), ang: d.phiH0 - Math.PI / 2 };
}

export function hubHoleCenters(d) {
  const P = d.params;
  const out = [];
  for (let i = 0; i < P.hubHoles; i++) {
    const a = ((P.hubHoleAngle + (360 * i) / P.hubHoles) * Math.PI) / 180;
    out.push({ x: d.hubBoltR * Math.cos(a), y: d.hubBoltR * Math.sin(a), a });
  }
  return out;
}

export function buildHub(k, d) {
  const P = d.params;
  const tHub = P.hubWallThickness;
  const rIn = d.rHub - tHub;
  const parts = [k.prism(k.annulus(rIn, d.rHub), 0, d.hubTop)];
  const holes = [];
  for (const { x, y, a } of hubHoleCenters(d)) {
    // boss joined to the hub wall by a rib
    const tx = -Math.sin(a);
    const ty = Math.cos(a);
    const rw = rIn + 0.6;
    const wx = rw * Math.cos(a);
    const wy = rw * Math.sin(a);
    const b = d.hubBossR;
    const n = 0.3;
    const pad = k.polygon([
      [wx + tx * b, wy + ty * b],
      [wx - tx * b, wy - ty * b],
      [wx - tx * b + n * Math.cos(a), wy - ty * b + n * Math.sin(a)],
      [wx + tx * b + n * Math.cos(a), wy + ty * b + n * Math.sin(a)],
    ]);
    parts.push(k.prism(k.hull2([k.circle(b, x, y, 32), pad]), 0, d.hubTop));
    holes.push(k.cylinder(x, y, -1, d.hubTop + 2, P.hubHoleDiameter / 2, P.hubHoleDiameter / 2, 32));
  }
  let body = k.union(parts);

  const f = hubAnchorFrame(d);
  const win = anchorWindow(d, 'hub');
  const window = k.prism(k.rect(win.center - win.width / 2, -d.W / 2 - tHub - 3, win.center + win.width / 2, -d.W / 2 + d.tw), d.t, d.H);
  body = k.subtract(body, [k.place(window, f.x, f.y, f.ang)]);
  const anchorLocal = buildAnchor(k, d, { type: 'hub', ext: tHub, floorBelow: 0, windowDepth: tHub + 3 });
  body = k.union([body, k.place(anchorLocal, f.x, f.y, f.ang)]);
  return k.subtract(body, holes);
}
