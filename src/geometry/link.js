// One chain link, in its own frame: back pin at (0,0), front pin at (p,0), x along the
// chain, y to the left (the inside of the U-turn), z up with the channel floor at 0.
//
// Each link is a U-shaped channel: a bottom plate with the pin "tongues" and two side
// walls. Links A and B alternate: the plate of A sits one level above the plate of B,
// so the plates overlap at the joint and one pin goes through both.
// The wall ends are cut on planes that contain the pin axis: when the joint reaches its
// limit the faces meet flat, which is the stop. The left side allows the bend of the
// U-turn (alphaL), the right side the bend around the hub (alphaR).

/** Outline of the link body (the hexagon between the two miter "V"s). */
export function linkOutline(d) {
  const { p, W } = d;
  const hw = W / 2;
  const eL = Math.tan(d.alphaL / 2);
  const eR = Math.tan(d.alphaR / 2);
  return [
    [0, 0],
    [hw * eR, -hw],
    [p - hw * eR, -hw],
    [p, 0],
    [p - hw * eL, hw],
    [hw * eL, hw],
  ];
}

/** Lowest z of a link of kind 'A' or 'B' (its plate bottom). */
export const linkBase = (d, kind) => (kind === 'A' ? d.t + d.c : 0);

export function buildLink(k, d, kind) {
  const { p, W, H, t, tw, lip, lipT } = d;
  const hw = W / 2;
  const z0 = linkBase(d, kind);
  const hex = k.polygon(linkOutline(d));

  const plate = k.prism(k.union2([hex, k.circle(d.tongueR, 0, 0, 40), k.circle(d.tongueR, p, 0, 40)]), z0, z0 + t);
  const strips = k.union2([k.rect(-1, hw - tw, p + 1, hw + 1), k.rect(-1, -hw - 1, p + 1, -hw + tw)]);
  const walls = k.prism(k.intersect2(hex, strips), z0, H);
  const parts = [plate, walls];

  if (lip > 0 && H - lipT - lip > z0 + t + 0.5) {
    const clip = k.prism(hex, z0, H + 1);
    for (const side of [1, -1]) {
      const yWall = side * (hw - tw);
      const yTip = side * (hw - tw - lip);
      const y0 = Math.min(yWall, yTip);
      const y1 = Math.max(yWall, yTip);
      parts.push(k.intersect(k.box(-1, y0, H - lipT, p + 1, y1, H), clip));
      // 45° chamfer under the lip, so it prints without support
      const top = k.box(-1, y0, H - lipT - 0.01, p + 1, y1, H - lipT);
      const yEdge = side > 0 ? yWall - 0.01 : yWall;
      const corner = k.box(-1, yEdge, H - lipT - lip, p + 1, yEdge + 0.01, H - lipT - lip + 0.01);
      parts.push(k.intersect(k.hull([top, corner]), clip));
    }
  }
  const body = k.union(parts);

  // Pin holes, with a countersink on the outer face so a melted pin head sits flush.
  const cuts = [];
  for (const x of [0, p]) {
    cuts.push(k.cylinder(x, 0, z0 - 1, t + 2, d.holeD / 2, d.holeD / 2, 24));
    if (kind === 'B') {
      cuts.push(k.cylinder(x, 0, -0.01, d.csinkDepth + 0.01, d.csinkD / 2 + 0.01, d.holeD / 2, 24));
    } else {
      cuts.push(k.cylinder(x, 0, z0 + t - d.csinkDepth, d.csinkDepth + 0.01, d.holeD / 2, d.csinkD / 2 + 0.01, 24));
    }
  }
  return k.subtract(body, cuts);
}
