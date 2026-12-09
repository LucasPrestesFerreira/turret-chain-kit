// One chain link, the same for the whole chain: male end (pin) at x = 0, female end
// (keyhole) at x = p. See joint.js for the frame and how the snap works.

import { hexagon, maleEnd, joggle, outerPlates, snapCut, wallStrips, levels } from './joint.js';

export function buildLink(cad, d) {
  const { p, Rf, xJoggle } = d;
  const L = levels(d);
  const hex = hexagon(cad, d, 0, p);

  const plate = hex
    .intersect(cad.rect(xJoggle - 1.5, -d.hw - 1, p + 1, d.hw + 1))
    .fuse(cad.circle(Rf, p, 0))
    .cut(cad.circle(Rf + 0.3, 0, 0))
    .cut(snapCut(cad, d, p));
  const walls = hex.intersect(wallStrips(cad, d, xJoggle, p + 1));

  return cad.union([
    ...maleEnd(cad, d, 0, d.xMale),
    ...joggle(cad, d, 0),
    ...outerPlates(cad, d, plate),
    cad.prism(walls, L.outerBottom[0], L.outerTop[1]),
  ]);
}

/** Link turned to print on its right side (y = −hw on the bed). */
export function linkPrintPose(shape, d) {
  return shape.clone().rotate(90, [0, 0, 0], [1, 0, 0]).translate([0, 0, d.hw]);
}
