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

/**
 * What lies in front of the miter lines of the pin at px (x ≥ px − |y|·e), within
 * |y| ≤ Y and up to x = px + X: cut from a piece whose body runs backward from the
 * pin, it leaves the V that makes the stops. Only the part near the pin is cut, so a
 * long curved body is not clipped.
 */
export function frontOfPin(cad, d, px, Y, X) {
  return cad.poly([
    [px, 0],
    [px - Y * eR(d), -Y],
    [px + X, -Y],
    [px + X, Y],
    [px - Y * eL(d), Y],
  ]);
}

/** What lies behind the miter lines of the pin at px (x ≤ px + |y|·e), within |y| ≤ Y and back to px − X. */
export function behindPin(cad, d, px, Y, X) {
  return cad.poly([
    [px, 0],
    [px + Y * eL(d), Y],
    [px - X, Y],
    [px - X, -Y],
    [px + Y * eR(d), -Y],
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
 * The throat's two sides as polylines from the hole outward, in the link frame,
 * for a female end at pin px with the keyhole turned by tilt: the narrow part up to
 * the neck, then the tapered entrance.
 */
function throatSides(d, px, tilt) {
  const half = d.throat / 2;
  const entrance = d.entrance;
  // narrow all along the arms, widening from the middle of the arc slot outward: the
  // kink never falls next to an arm tip (a kink a hair away from a corner leaves a
  // sliver no fillet can take)
  const neck = Math.sqrt(Math.max(0, (d.reliefR + d.reliefW / 2) ** 2 - half ** 2));
  const out = d.Rf + 2 * d.s;
  const slope = (entrance - half) / (d.Rf + 0.6 * d.s - neck);
  const turn = ([x, y]) => [px + x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
  const side = (s) => [[0, s * half], [neck, s * half], [out, s * (half + slope * (out - neck))]].map(turn);
  return { upper: side(1), lower: side(-1) };
}

/** First point where a polyline crosses the circle of radius r around (cx, 0). */
function crossCircle(line, cx, r) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const fx = a[0] - cx;
    const A = dx * dx + dy * dy;
    const B = 2 * (fx * dx + a[1] * dy);
    const C = fx * fx + a[1] * a[1] - r * r;
    const disc = B * B - 4 * A * C;
    if (disc < 0) continue;
    const s = (-B + Math.sqrt(disc)) / (2 * A);
    if (s >= 0 && s <= 1) return [a[0] + s * dx, a[1] + s * dy];
  }
  return null;
}

/** Where a polyline (rising) reaches height y. */
function atHeight(line, y) {
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]];
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) return [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y];
  }
  return null;
}

/**
 * The little corner of plate between the top of the arc slot and the throat, in
 * front of the slot's mouth. Printed with the link on its side it would start in
 * mid-air (a dip between the slot and the throat): it is cut off flush with the top
 * of the slot, so that edge prints as a short ledge from the plate behind it.
 */
function mouthCorner(d, px, tilt) {
  const r1 = d.reliefR + d.reliefW;
  const { upper } = throatSides(d, px, tilt);
  const corner = crossCircle(upper, px, r1);
  const level = atHeight(upper, r1);
  if (!corner || !level || corner[1] >= r1 - 1e-3) return null;
  return [[px, r1], level, corner];
}

/**
 * The outside corners of the click that get rounded (see link.js): the tips of the
 * two arms, the two outer corners of the entrance (where the throat meets the round
 * edge, above and below) and, when the little corner in front of the slot is cut
 * off, the end of that cut at the throat.
 */
export function snapCorners(d, px, tilt = 0) {
  const { upper, lower } = throatSides(d, px, tilt);
  const ledge = mouthCorner(d, px, tilt);
  const r1 = d.reliefR + d.reliefW;
  return {
    armTips: [crossCircle(upper, px, d.reliefR), crossCircle(lower, px, d.reliefR)].filter(Boolean),
    entrance: [crossCircle(upper, px, d.Rf), crossCircle(lower, px, d.Rf), ledge && ledge[1]].filter(Boolean),
    // the plate's tips across the slot from the arm tips (above, cut off by the ledge)
    slotMouth: [ledge ? null : crossCircle(upper, px, r1), crossCircle(lower, px, r1)].filter(Boolean),
  };
}

/**
 * What the snap removes from a female plate at pin px: the round hole, the narrow
 * throat, the tapered entrance and the arc slot that frees the two arms. The whole
 * set is turned by `tilt` about the pin (see throatTilt in design.js).
 * flatLow: the plate prints with +y up (the link). Where the slot runs past straight
 * down, the bottom of the lower arm stays level with its lowest point instead of
 * following the circle back up, so the arm never hangs below its root, at any layer
 * height (it gains at most ~0.1 mm there, at the root: the click does not change).
 */
export function snapCut(cad, d, px, tilt = 0, lowEnd = SLOT_END, flatLow = false) {
  const at = (r, a) => [px + r * Math.cos(a), r * Math.sin(a)];
  const { upper, lower } = throatSides(d, px, tilt);
  let keyhole = cad.circle(d.holeR, px, 0).fuse(cad.poly([...lower, ...upper.slice().reverse()]));
  const corner = mouthCorner(d, px, tilt);
  if (corner) keyhole = keyhole.fuse(cad.poly(corner));
  // arc slot from the front edge round to 140° about the throat on each side (on the
  // lower side lowEnd, see slotLow in design.js): the arms are joined to the plate
  // only on the side opposite the throat
  const r0 = d.reliefR;
  const r1 = d.reliefR + d.reliefW;
  const fan = [[px, 0]];
  for (let i = 0; i <= 14; i++) fan.push(at(2 * r1, tilt - lowEnd + ((SLOT_END + lowEnd) * i) / 14));
  const rm = 0.5 * (r0 + r1);
  let slot = cad
    .circle(r1, px, 0)
    .cut(cad.circle(r0, px, 0))
    .intersect(cad.poly(fan))
    .fuse(cad.circle(d.reliefW / 2, ...at(rm, tilt + SLOT_END)))
    .fuse(cad.circle(d.reliefW / 2, ...at(rm, tilt - lowEnd)));
  // behind straight down, the slot only below the arm's lowest point (y = −r0); the
  // slot past straight down stays within ~40° of it, well below y = −r0/2
  if (flatLow) slot = slot.cut(cad.rect(px - 2 * r1, -r0, px, -0.5 * r0));
  return keyhole.fuse(slot);
}

/** How far the arc slot runs round from the throat, each side. */
export const SLOT_END = (140 * Math.PI) / 180;

/** Bottom and top outer plates from a 2D outline. */
export function outerPlates(cad, d, outline) {
  const L = levels(d);
  return [cad.prism(outline, ...L.outerBottom), cad.prism(outline, ...L.outerTop)];
}

/**
 * The tongue: a disc about the pin. The link prints lying on its right side, and
 * below the pin the disc sticks out past the miter line, where it would start in
 * mid-air; that part is cut off along a line rising from where the disc meets the
 * miter, at 45° or as steep as it can go while leaving plastic round the pin.
 */
function tongue(cad, d, px) {
  const r = d.tongueR;
  const phi = d.alphaR / 2; // the miter line below the pin, from the vertical
  const m = [px + r * Math.sin(phi), -r * Math.cos(phi)];
  const keep = Math.min(0.95 * r, d.pinR + Math.max(0.6, 0.3 * (r - d.pinR)));
  const steepest = Math.PI / 2 - phi - Math.asin(keep / r); // from the horizontal
  const g = Math.max(0, Math.min(Math.PI / 4, steepest));
  const L = 3 * r;
  const tip = [m[0] - L * Math.cos(g), m[1] + L * Math.sin(g)];
  const cut = cad.poly([m, tip, [tip[0], m[1] - L], [m[0], m[1] - L]]);
  return cad.circle(r, px, 0).cut(cut);
}

/**
 * Male end at pin px: inner plates (wedge in front of the pin up to xEnd plus the
 * round tongue), the two printed pins and the side walls on the inner levels up to
 * xJoggle. Each pin has a 45° fillet-like cone at its root, inside the gap between
 * the plates, so it does not break off where it meets the plate.
 */
export function maleEnd(cad, d, px, xEnd, clip = null) {
  const L = levels(d);
  const { H } = d;
  // a curved piece (the hub end) passes its own outline as clip: the straight plates
  // must not stick out of its curved faces
  const keep = (flat) => (clip ? flat.intersect(clip) : flat);
  const outline = keep(wedgeFront(cad, d, px, xEnd).fuse(tongue(cad, d, px)));
  const walls = keep(wedgeFront(cad, d, px, px + d.xJoggle).intersect(wallStrips(cad, d, px - 1, px + d.xJoggle)));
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
 * (x from xJoggle − js to xMale), kept clear of the round end of the piece behind.
 */
export function joggle(cad, d, px, clip = null) {
  const { t, c, H, hw } = d;
  const raw = wedgeFront(cad, d, px, px + d.xMale)
    .intersect(cad.rect(px + d.xJoggle - d.js, -hw, px + d.xMale, hw))
    .cut(cad.circle(d.Rf + d.gap, px, 0));
  const outline = clip ? raw.intersect(clip) : raw;
  return [cad.prism(outline, t - 0.2, t + c + 0.2), cad.prism(outline, H - t - c - 0.2, H - t + 0.2)];
}
