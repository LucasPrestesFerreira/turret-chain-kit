// Chain anchors: the short fixed ends that hold the first and last pins and turn the
// cables out through a window. They are built in a link-like frame (pin at the
// origin, x along the chain, y to the left) and then placed on the base or the hub.
//
// type 'fixed': the anchor comes before link 1, so its body lies at x ≤ 0.
// type 'hub':   the anchor comes after link N, so its body lies at x ≥ 0.
// The right side (−y) faces the part it is attached to; `ext` pushes that wall into
// it so the two solids join. The anchor's plate is at the level of a B link, because
// the chain starts and ends with A links (N is odd).

export function anchorWindow(d, type) {
  const s = type === 'fixed' ? -1 : 1;
  const xIn = s * (d.W / 2 - d.tw) * Math.tan(d.alphaR / 2);
  const xOut = s * (d.anchorLen - d.tw);
  const width = Math.min(d.windowWidth, Math.abs(xOut - xIn) - 1);
  return { center: 0.5 * (xIn + xOut), width };
}

export function buildAnchor(k, d, { type, ext, floorBelow, windowDepth }) {
  const { W, H, t, tw } = d;
  const hw = W / 2;
  const eL = Math.tan(d.alphaL / 2);
  const eR = Math.tan(d.alphaR / 2);
  const La = d.anchorLen;
  const s = type === 'fixed' ? -1 : 1;
  const foot = k.polygon([
    [0, 0],
    [s * hw * eR, -hw],
    [s * hw * eR, -hw - ext],
    [s * La, -hw - ext],
    [s * La, hw],
    [s * hw * eL, hw],
  ]);
  const plate = k.prism(k.union2([foot, k.circle(d.tongueR, 0, 0, 40)]), 0, t);
  const x0 = Math.min(0, s * La) - 1;
  const x1 = Math.max(0, s * La) + 1;
  const strips = k.union2([
    k.rect(x0, hw - tw, x1, hw + 1),
    k.rect(x0, -hw - ext - 1, x1, -hw + tw),
    k.rect(Math.min(s * La, s * (La - tw)), -hw - ext - 1, Math.max(s * La, s * (La - tw)), hw + 1),
  ]);
  const walls = k.prism(k.intersect2(foot, strips), 0, H);
  let body = k.union([plate, walls]);

  // window for the cables to leave into the wall or the hub
  const win = anchorWindow(d, type);
  body = k.subtract(body, [
    k.prism(k.rect(win.center - win.width / 2, -hw - ext - windowDepth, win.center + win.width / 2, -hw + tw + 0.01), t, H + 50),
  ]);

  // pin hole (through the base floor, if any) with a countersink underneath
  const zb = -floorBelow;
  return k.subtract(body, [
    k.cylinder(0, 0, zb - 1, floorBelow + t + 2, d.holeD / 2, d.holeD / 2, 24),
    k.cylinder(0, 0, zb - 0.01, d.csinkDepth + 0.01, d.csinkD / 2 + 0.01, d.holeD / 2, 24),
  ]);
}
