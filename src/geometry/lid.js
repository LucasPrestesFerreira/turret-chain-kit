// Lid: closes the channel from above and keeps the chain flat. It shares the base's
// mounting holes, so the same long screws clamp lid, base and chassis together.

import { baseHoleCenters, roundLugs } from './base.js';
import { filletEdges, inPlaneZ, edgePoints } from './cad.js';

export function buildLid(cad, d) {
  const P = d.params;
  const outerR = d.RWall + P.outerWallThickness;
  const holes = baseHoleCenters(d);
  const outline = cad.join([cad.annulus(d.rHub + P.radialGap, outerR), ...holes.map(([x, y]) => cad.circle(d.baseLugR, x, y))]);
  const top = d.lidZ + P.lidThickness;
  let lid = outline.prism(d.lidZ, top);
  lid = cad.subtract(
    lid,
    holes.map(([x, y]) => cad.cylinder(P.baseHoleDiameter / 2, P.lidThickness + 2, [x, y, d.lidZ - 1])),
  );
  lid = roundLugs(lid, d, d.lidZ);
  // rounded outer top edge: the part you see and handle
  return filletEdges(lid, (e) => (inPlaneZ(e, top) && Math.hypot(edgePoints(e).m.x, edgePoints(e).m.y) > outerR - 0.01 ? 0.8 : 0));
}
