// Lid: closes the channel from above and keeps the chain flat. It shares the base's
// mounting holes, so the same long screws clamp lid, base and chassis together.

import { baseHoleCenters } from './base.js';

export function buildLid(k, d) {
  const P = d.params;
  const outerR = d.RWall + P.outerWallThickness;
  const holes = baseHoleCenters(d);
  const outline = k.union2([k.annulus(d.rHub + P.radialGap, outerR), ...holes.map(([x, y]) => k.circle(d.baseLugR, x, y, 32))]);
  const lid = k.prism(outline, d.lidZ, d.lidZ + P.lidThickness);
  return k.subtract(
    lid,
    holes.map(([x, y]) => k.cylinder(x, y, d.lidZ - 1, P.lidThickness + 2, P.baseHoleDiameter / 2, P.baseHoleDiameter / 2, 32)),
  );
}
