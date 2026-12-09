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

/**
 * What the snap removes from a female plate at pin px: the round hole, the narrow
 * throat, the tapered entrance and the arc slot that frees the two arms.
 */
export function snapCut(cad, d, px) {
  const half = d.throat / 2;
  const entrance = d.pinR + 0.4;
  const neck = d.holeR + 0.8;
  const out = d.Rf + 0.6;
  const keyhole = cad.circle(d.holeR, px, 0).fuse(
    cad.poly([
      [px, -half],
      [px + neck, -half],
      [px + out, -entrance],
      [px + out, entrance],
      [px + neck, half],
      [px, half],
    ]),
  );
  // arc slot from the front edge round to ±140°: the arms are joined to the plate
  // only behind the pin
  const end = (140 * Math.PI) / 180;
  const r0 = d.reliefR;
  const r1 = d.reliefR + d.reliefW;
  const fan = [[px, 0]];
  for (let i = 0; i <= 14; i++) {
    const a = -end + (2 * end * i) / 14;
    fan.push([px + 2 * r1 * Math.cos(a), 2 * r1 * Math.sin(a)]);
  }
  const rm = 0.5 * (r0 + r1);
  const slot = cad
    .circle(r1, px, 0)
    .cut(cad.circle(r0, px, 0))
    .intersect(cad.poly(fan))
    .fuse(cad.circle(d.reliefW / 2, px + rm * Math.cos(end), rm * Math.sin(end)))
    .fuse(cad.circle(d.reliefW / 2, px + rm * Math.cos(end), -rm * Math.sin(end)));
  return keyhole.fuse(slot);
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
  const outline = wedgeFront(cad, d, px, xEnd).fuse(cad.circle(d.tongueR, px, 0));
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
