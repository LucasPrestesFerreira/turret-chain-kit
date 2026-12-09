// Lid: closes the channel from above and keeps the chain flat. It shares the base's
// mounting holes, so the same long screws clamp lid, base and chassis together.

import { baseHoleCenters } from './base.js';

export function buildLid(cad, d) {
  const P = d.params;
  const outerR = d.RWall + P.outerWallThickness;
  const holes = baseHoleCenters(d);
  const outline = cad.join([cad.annulus(d.rHub + P.radialGap, outerR), ...holes.map(([x, y]) => cad.circle(d.baseLugR, x, y))]);
  const lid = outline.prism(d.lidZ, d.lidZ + P.lidThickness);
  return cad.subtract(
    lid,
    holes.map(([x, y]) => cad.cylinder(P.baseHoleDiameter / 2, P.lidThickness + 2, [x, y, d.lidZ - 1])),
  );
}
