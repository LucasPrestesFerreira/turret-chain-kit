// Pieces shared by the links and the terminals.
//
// Frame of a chain piece: pins on the x axis, y to the left (the inside of the
// U-turn), z up with the channel floor at 0. Every link is a closed tube:
// - male end (back, pin at x = 0): plates one level inside, with a printed pin
//   pointing out of the bottom plate and another out of the top plate;
// - female end (front, pin at x = p): round plates on the outer levels with a
//   keyhole that opens forward. Pushing the next link backward slides its pins
//   through the narrow throat; the ring around the hole is cut free by an arc slot,
//   so its two arms open and snap shut behind the pin (the click).
// The side walls stop short of each pin on planes through the pin axis (the miter
// "V"): at the bend limit the faces meet flat, which is the stop. The left side
// allows the bend of the U-turn (alphaL), the right side the bend around the hub.

export function levels(d) {
  const { t, c, H } = d;
  return {
    outerBottom: [0, t],
    outerTop: [H - t, H],
    innerBottom: [t + c, 2 * t + c],
    innerTop: [H - 2 * t - c, H - t - c],
  };
}

const eL = (d) => Math.tan(d.alphaL / 2);
const eR = (d) => Math.tan(d.alphaR / 2);

/** Region in front of the pin at px (x ≥ px + |y|·e) up to xEnd, between yMin and yMax. */
export function wedgeFront(cad, d, px, xEnd, yMin = -d.hw, yMax = d.hw) {
  return cad.poly([
    [px, 0],
    [px - yMin * eR(d), yMin],
    [xEnd, yMin],
    [xEnd, yMax],
    [px + yMax * eL(d), yMax],
  ]);
}

/** Region behind the pin at px (x ≤ px − |y|·e) down to xStart, between yMin and yMax. */
export function wedgeBack(cad, d, px, xStart, yMin = -d.hw, yMax = d.hw) {
  return cad.poly([
    [px, 0],
    [px - yMax * eL(d), yMax],
    [xStart, yMax],
    [xStart, yMin],
    [px + yMin * eR(d), yMin],
  ]);
}

/** Outline of a link seen from above: pins at x0 and x1, miters at both ends. */
export function hexagon(cad, d, x0, x1) {
  const { hw } = d;
  return cad.poly([
    [x0, 0],
    [x0 + hw * eR(d), -hw],
    [x1 - hw * eR(d), -hw],
    [x1, 0],
    [x1 - hw * eL(d), hw],
    [x0 + hw * eL(d), hw],
  ]);
}

/** The two side-wall strips between x0 and x1 (cut to shape by the caller). */
export function wallStrips(cad, d, x0, x1) {
  const { hw, tw } = d;
  return cad.rect(x0, hw - tw, x1, hw + 1).fuse(cad.rect(x0, -hw - 1, x1, -hw + tw));
}

// ---------- the click (female end) ----------
//
// Seen from the pin of the female end: the throat runs out at angle throatTilt (up,
// toward the left side); the ring of radius reliefR around the hole is joined to the
// plate over ±rootHalf around the opposite direction, and two slots free the rest of
// it as an upper and a lower arm. Shaped to print with the link on its right side.

const turn = ([x, y], a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** Ring sector with rounded ends (a slot), around (cx, 0). */
function arcSlot(cad, cx, r0, width, a0, a1) {
  const rm = r0 + width / 2;
  const end = (a) => cad.circle(width / 2, cx + rm * Math.cos(a), rm * Math.sin(a));
  return cad.sector(cx, 0, r0, r0 + width, a0, a1).fuse(end(a0)).fuse(end(a1));
}

/**
 * What the female end has around its pin px: the ring (the two arms) and the lower
 * lip under the throat. The lip's bottom is cut at 45° from where the round end
 * touches the bed, so it does not start in mid-air.
 */
export function snapRegion(cad, d, px) {
  const big = 4 * d.Rf;
  const lowerSide = cad.poly([[-big, 0], [big, 0], [big, -big], [-big, -big]].map((q) => turn(q, d.throatTilt)).map(([x, y]) => [px + x, y]));
  const belowBed = cad.poly([
    [px - big, -d.hw - big],
    [px + big, big - d.hw],
    [px + big, -3 * big],
    [px - big, -3 * big],
  ]);
  let lip = cad.circle(d.Rf, px, 0).intersect(lowerSide);
  if (d.lipBedCut !== false) lip = lip.cut(belowBed);
  return cad.circle(d.reliefR, px, 0).fuse(lip);
}

/**
 * The click of a female end printed with "up" at angle `up` in its own frame (the
 * links print with up = +y; the fixed terminal stands on its screw block). The
 * throat is turned as close to up as the joint's stops allow, and the ring is joined
 * to the plate on the opposite side, so the same island-free rules hold.
 */
export function snapForUp(d, up) {
  const tilt = Math.max(-d.alphaR + 2 * (Math.PI / 180), Math.min(up, d.throatTilt));
  // the round end only needs its 45° cut where it would touch the bed (links)
  const lowest = up + Math.PI;
  const lipBedCut = Math.sin(lowest) < -0.7;
  return { ...d, throatTilt: tilt, lipBedCut };
}

/**
 * What the click removes: the hole, the tilted throat and the two slots. The throat
 * is narrower than the pin only between the two arms; past them it widens, so the
 * rigid lip under it guides the pin in without squeezing it.
 */
export function snapCut(cad, d, px) {
  const h = d.throat / 2;
  const out = d.Rf + 1;
  const neck = d.reliefR + 0.2;
  const wide = d.pinR + 0.3;
  const shape = [[0, -h], [neck, -h], [neck + 1, -wide], [out, -wide], [out, wide], [neck + 1, wide], [neck, h], [0, h]];
  const throat = cad.poly(shape.map((q) => turn(q, d.throatTilt)).map(([x, y]) => [px + x, y]));
  const back = Math.PI + d.throatTilt;
  const upper = arcSlot(cad, px, d.reliefR, d.reliefW, d.upperSlotStart, back - d.rootHalf);
  const lower = arcSlot(cad, px, d.reliefR, d.lowerReliefW, back + d.rootHalf, 2 * Math.PI + d.throatTilt);
  return cad.circle(d.holeR, px, 0).fuse(throat).fuse(upper).fuse(lower);
}

/**
 * The two outside corners of the throat mouth, which get rounded: the tip of the
 * upper arm (the pin's lead-in) and the front corner of the lower lip.
 */
export function snapCorners(d, px) {
  const h = d.throat / 2;
  const at = (r, a) => [px + r * Math.cos(a), r * Math.sin(a)];
  return {
    armTip: at(d.reliefR, d.throatTilt + Math.asin(h / d.reliefR)),
    lipFront: at(d.Rf, d.throatTilt - Math.asin((d.pinR + 0.3) / d.Rf)),
  };
}

/** Bottom and top outer plates from a 2D outline. */
export function outerPlates(cad, d, outline) {
  const L = levels(d);
  return [cad.prism(outline, ...L.outerBottom), cad.prism(outline, ...L.outerTop)];
}

/**
 * Male end at pin px: inner plates (wedge in front of the pin up to xEnd plus the
 * round tongue), the two printed pins and the side walls on the inner levels up to
 * xJoggle. Each pin has a 45° fillet-like cone at its root, inside the gap between
 * the plates, so it does not break off where it meets the plate.
 */
export function maleEnd(cad, d, px, xEnd) {
  const L = levels(d);
  const { H } = d;
  // Printed on its side, the lower back of the round tongue would hang in the air:
  // cut it at 45° from where it meets the lower edge of the wedge.
  const w = [px + d.tongueR * Math.sin(d.alphaR / 2), -d.tongueR * Math.cos(d.alphaR / 2)];
  const big = 4 * d.tongueR;
  const hanging = cad.poly([w, [w[0] - big, w[1] + big], [w[0] - big, -big], [w[0], -big]]);
  const tongue = cad.circle(d.tongueR, px, 0).cut(hanging);
  const outline = wedgeFront(cad, d, px, xEnd).fuse(tongue);
  const walls = wedgeFront(cad, d, px, px + d.xJoggle).intersect(wallStrips(cad, d, px - 1, px + d.xJoggle));
  const ch = d.c - 0.05; // root cone stays 0.05 mm clear of the other link's plate
  const zb = L.innerBottom[0];
  const zt = L.innerTop[1];
  return [
    cad.prism(outline, ...L.innerBottom),
    cad.prism(outline, ...L.innerTop),
    cad.prism(walls, L.innerBottom[0], L.innerTop[1]),
    cad.cylinder(d.pinR, zb + 0.3, [px, 0, 0]),
    cad.cylinder(d.pinR, H - zt + 0.3, [px, 0, zt - 0.3]),
    cad.cone(d.pinR, d.pinR + ch, zb - ch, zb + 0.01, px, 0),
    cad.cone(d.pinR + ch, d.pinR, zt - 0.01, zt + ch, px, 0),
  ];
}

/**
 * Step between the inner plates of the male end and the outer plates of the rest
 * (x from xJoggle − 1.5 to xMale), kept clear of the round end of the piece behind.
 */
export function joggle(cad, d, px) {
  const { t, c, H, hw } = d;
  const outline = wedgeFront(cad, d, px, px + d.xMale)
    .intersect(cad.rect(px + d.xJoggle - 1.5, -hw, px + d.xMale, hw))
    .cut(cad.circle(d.Rf + 0.3, px, 0));
  return [cad.prism(outline, t - 0.2, t + c + 0.2), cad.prism(outline, H - t - c - 0.2, H - t + 0.2)];
}
