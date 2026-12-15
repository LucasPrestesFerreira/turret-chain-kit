import { test, assert, near } from './harness.js';
import { loadCAD } from '../src/deps.js';
import { DEG, computeDesign } from '../src/core/design.js';
import { solvePose } from '../src/core/path.js';
import { CAD, isValidShape, isVertical, edgePoints } from '../src/geometry/cad.js';
import { snapRoundedCorners, buildLink } from '../src/geometry/link.js';
import { resolveParams } from '../src/core/params.js';
import { fixedFrame, hubFrame } from '../src/geometry/terminals.js';
import { generateParts, exportStep, printShape, clickTestItems, PART_ORDER } from '../src/geometry/build.js';
import { setLang, getLang } from '../src/i18n.js';

const TOL = 1e-3; // mm³: what counts as "not touching"

// sizes the geometry is checked at, from small to industrial
const SMALL = { innerWidth: 6, innerHeight: 4, wallThickness: 1.2, innerDiameter: 34, bendRadius: 10, rotationDeg: 200 };
const LARGE = { innerWidth: 30, innerHeight: 20, wallThickness: 2.5, innerDiameter: 300, bendRadius: 50, rotationDeg: 400, screw: 'M5' };
const INDUSTRIAL = { innerWidth: 100, innerHeight: 80, wallThickness: 5, innerDiameter: 1500, bendRadius: 200, rotationDeg: 360, screw: 'M8', screwHead: 'flat' };
// a tall chain with 3 separators, and one screw per end
const LEVELS = { innerWidth: 12, innerHeight: 20, separators: 3, screwCount: 1 };

const cache = new Map();
/** Builds (once per set of values) the solids and meshes. */
async function parts(values = {}) {
  const key = JSON.stringify(values);
  if (!cache.has(key)) {
    const R = await loadCAD();
    const res = generateParts(R, { values });
    assert(res.parts, `não gerou peças: ${res.design.issues.map((i) => i.text).join(' | ')}`);
    cache.set(key, { R, cad: new CAD(R), ...res });
  }
  return cache.get(key);
}

function overlap(R, a, b) {
  const [amin, amax] = a.boundingBox.bounds;
  const [bmin, bmax] = b.boundingBox.bounds;
  for (let k = 0; k < 3; k++) if (amin[k] > bmax[k] + 0.01 || bmin[k] > amax[k] + 0.01) return 0;
  try {
    return R.measureVolume(a.intersect(b));
  } catch {
    return 0; // empty intersection
  }
}

/**
 * Pieces of the part, in print orientation, that start in mid-air, found the way a
 * slicer does: the part is cut at the middle of each layer, and a piece of a layer
 * that rests on nothing of the layer below — allowing the usual 45°, one layer
 * height sideways — is an island. These are what a slicer would want supports for.
 */
function islands(R, shape, layer = 0.2) {
  const [mn, mx] = shape.boundingBox.bounds;
  const thin = 0.02;
  const cut = (z) => {
    try {
      return shape.intersect(R.makeBox([mn[0] - 1, mn[1] - 1, z], [mx[0] + 1, mx[1] + 1, z + thin]));
    } catch {
      return null;
    }
  };
  const sideways = [[0, 0], [layer, 0], [-layer, 0], [0, layer], [0, -layer]];
  const found = [];
  let below = null;
  for (let z = layer / 2; z < mx[2] - 1e-6; z += layer) {
    const cur = cut(z);
    if (cur && below) {
      const under = sideways.map(([dx, dy]) => below.clone().translate([dx, dy, layer]));
      for (const raw of R.iterTopo(cur.wrapped, 'solid')) {
        const piece = R.cast(raw);
        if (R.measureVolume(piece) < 0.03 * thin) continue; // under 0.03 mm²
        if (!under.some((u) => overlap(R, piece, u) > 1e-7)) found.push(`z=${z.toFixed(2)}`);
      }
    }
    below = cur;
  }
  return found;
}

test('peças do padrão: elo e duas pontas, um sólido válido cada', async () => {
  const { parts: p, shapes } = await parts();
  assert(PART_ORDER.length === 3, 'só corrente e pontas');
  for (const name of PART_ORDER) {
    assert(p[name].volume > 10, `${name}: volume ${p[name].volume}`);
    assert(isValidShape(shapes[name]), `${name}: geometria quebrada`);
  }
});

test('separadores: chapas horizontais inteiras no elo, entre as paredes, nos andares certos', async () => {
  const plain = await parts({ innerWidth: 12, innerHeight: 20 });
  const { R, shapes, parts: p, design: d } = await parts(LEVELS);
  assert(d.separators.length === 3 && isValidShape(shapes.link), 'elo com 3 separadores');
  assert(p.link.volume > plain.parts.link.volume + 1, 'separadores somam plástico');
  // in the middle of the link: plastic in each separator, air in each level
  const x = d.p / 2;
  const box = (z0, z1) => R.makeBox([x - 0.2, -0.2, z0], [x + 0.2, 0.2, z1]);
  for (const z of d.separators) {
    const v = overlap(R, shapes.link, box(z + 0.05, z + d.sepT - 0.05));
    assert(v > 0.9 * 0.16 * (d.sepT - 0.1), `sem separador em z=${z.toFixed(2)}`);
  }
  let z = 2 * d.t + d.c;
  for (const top of [...d.separators, z + d.cavityH]) {
    assert(overlap(R, shapes.link, box(z + 0.05, top - 0.05)) < TOL, `andar de z=${z.toFixed(2)} a ${top.toFixed(2)} não está livre`);
    z = top + d.sepT;
  }
});

test('elo: em cima e embaixo fechados entre a língua e a chapa de fora (sem meia-lua aberta)', async () => {
  for (const values of [{}, SMALL, LARGE]) {
    const { R, shapes, design: d } = await parts(values);
    // just behind the edge where the outer plates are cut back for the link behind,
    // across the middle: the inner plates must be there, top and bottom
    const x = d.Rf + d.gap - 0.25;
    const probe = (z0, z1) => R.makeBox([x - 0.1, -0.1, z0], [x + 0.1, 0.1, z1]);
    const full = 0.2 * 0.2 * d.t;
    const top = overlap(R, shapes.link, probe(d.H - 2 * d.t - d.c, d.H));
    const bottom = overlap(R, shapes.link, probe(0, 2 * d.t + d.c));
    assert(top > 0.9 * full && bottom > 0.9 * full, `${JSON.stringify(values)}: vão aberto (${top.toFixed(4)} / ${bottom.toFixed(4)} mm³)`);
  }
});

/** Corners of the click (points in the plate) still sharp on the solid: a vertical edge right there. */
function sharpCorners(R, shape, corners) {
  const sharp = new Set();
  for (const raw of R.iterTopo(shape.wrapped, 'edge')) {
    const e = R.cast(raw);
    if (!isVertical(e)) continue;
    const { m } = edgePoints(e);
    for (const q of corners) if (Math.hypot(m.x - q[0], m.y - q[1]) < 0.05) sharp.add(q.map((v) => v.toFixed(2)).join(','));
  }
  return [...sharp];
}

test('clique: todas as pontas e quinas da boca saem arredondadas (pequena, padrão e grande)', async () => {
  for (const values of [SMALL, {}, LARGE]) {
    const { R, cad, shapes, design: d } = await parts(values);
    const corners = snapRoundedCorners(d, d.p, d.throatTilt);
    assert(corners.length >= 6, `${JSON.stringify(values)}: quinas não encontradas`);
    const sharp = sharpCorners(R, shapes.link, corners);
    assert(!sharp.length, `${JSON.stringify(values)}, elo: quinas vivas em ${sharp.join(' ; ')}`);
    const f = fixedFrame(d);
    const term = cad.unplace(shapes.fixedTerminal, f.x, f.y, f.ang);
    const left = sharpCorners(R, term, snapRoundedCorners(d, 0, d.fixedTilt));
    assert(!left.length, `${JSON.stringify(values)}, ponta fixa: quinas vivas em ${left.join(' ; ')}`);
  }
});

test('elo: todos os arredondamentos saem, de batente pequeno (6°) a grande (30°)', async () => {
  const R = await loadCAD();
  const cad = new CAD(R);
  const warn = console.warn;
  let skipped = 0;
  console.warn = () => skipped++;
  try {
    for (const values of [{ bendRadius: 0 }, { innerDiameter: 600, bendRadius: 300 }, { innerDiameter: 3000, bendRadius: 1500 }, SMALL, LARGE]) {
      skipped = 0;
      buildLink(cad, computeDesign(resolveParams(values)));
      assert(!skipped, `${JSON.stringify(values)}: ${skipped} arredondamento(s) falharam`);
    }
  } finally {
    console.warn = warn;
  }
});

test('impressão: nada começa no ar (elo deitado de lado, pontas deitadas como na prévia)', async () => {
  for (const [values, names] of [[{}, PART_ORDER], [SMALL, PART_ORDER], [{ screwHead: 'flat' }, ['fixedTerminal', 'hubTerminal']], [LARGE, ['link']], [LEVELS, PART_ORDER]]) {
    const { R, shapes, design: d } = await parts(values);
    for (const name of names) {
      const shape = printShape(R, d, shapes, name);
      const found = islands(R, shape, values === LARGE ? 0.3 : 0.2);
      assert(!found.length, `${JSON.stringify(values)} ${name}: ${found.length} ilhas (${found.slice(0, 4).join(', ')})`);
      // the ends lie as in the preview: the turret axis up, as tall as the chain
      if (name !== 'link') near(shape.boundingBox.bounds[1][2], d.H, 1e-6, `${name} deitada`);
    }
  }
});

test('junta entre elos: livre em toda a faixa, batente logo depois', async () => {
  for (const values of [{}, SMALL, LEVELS]) {
    const { R, cad, shapes, design: d } = await parts(values);
    const link = shapes.link;
    const at = (deg) => overlap(R, link, cad.place(link, d.p, 0, deg * DEG));
    for (const deg of [0, d.alphaL / DEG - 0.5, -(d.alphaR / DEG - 0.5), 15, -8]) {
      assert(at(deg) < TOL, `${JSON.stringify(values)}: encostou a ${deg.toFixed(1)}°: ${at(deg)}`);
    }
    assert(at(d.alphaL / DEG + 2) > 0.1, `${JSON.stringify(values)}: sem batente à esquerda`);
    assert(at(-(d.alphaR / DEG + 2)) > 0.1, `${JSON.stringify(values)}: sem batente à direita`);
  }
});

test('clique: só o pino aperta a fenda ao empurrar o elo na direção dela', async () => {
  for (const values of [{}, LARGE, { innerDiameter: 600, bendRadius: 300 }, LEVELS]) {
    const { R, cad, shapes, design: d } = await parts(values);
    const link = shapes.link;
    // the next link, bent as far as its stop lets it toward the throat, pushed along
    // the throat: its pin moves from outside to the hole
    const a = d.throatTilt;
    const b = d.insertAngle;
    const pinsVolume = 2 * Math.PI * d.pinR * d.pinR * d.t;
    let squeezed = 0;
    for (const s of [d.Rf + 1, d.Rf - 0.5, d.reliefR + d.reliefW, d.reliefR - 0.2, d.holeR + 0.5, d.holeR + 0.2, 0.5, 0]) {
      const v = overlap(R, link, cad.place(link, d.p + s * Math.cos(a), s * Math.sin(a), b));
      assert(v < 0.1 * pinsVolume, `${JSON.stringify(values)}: colisão a ${s.toFixed(2)} mm do furo: ${v.toFixed(3)} mm³`);
      if (s > d.holeR && s < d.reliefR) squeezed = Math.max(squeezed, v);
    }
    assert(squeezed > 0.001 * pinsVolume, `${JSON.stringify(values)}: o pino passou sem apertar: não vai dar clique`);
    assert(b > 0 && b <= d.alphaL - 2 * DEG + 1e-9, 'o elo entra dobrado dentro do batente');
  }
});

test('ponta fixa: a fenda é reta e o primeiro elo entra reto por ela, com clique', async () => {
  for (const values of [{}, SMALL]) {
    const { R, cad, shapes, design: d } = await parts(values);
    const f = fixedFrame(d);
    const term = cad.unplace(shapes.fixedTerminal, f.x, f.y, f.ang);
    assert(d.fixedTilt === 0 && d.fixedInsert === 0, 'fenda reta');
    // the first link, straight, pushed in along the throat
    const a = d.fixedTilt;
    const b = d.fixedInsert;
    const pins = 2 * Math.PI * d.pinR * d.pinR * d.t;
    let squeezed = 0;
    for (const s of [d.Rf + 1, d.Rf - 0.5, d.reliefR - 0.2, d.holeR + 0.5, d.holeR + 0.2, 0]) {
      const v = overlap(R, term, cad.place(shapes.link, s * Math.cos(a), s * Math.sin(a), b));
      assert(v < 0.1 * pins, `${JSON.stringify(values)}: colisão a ${s.toFixed(2)} mm do furo: ${v.toFixed(3)} mm³`);
      if (s > d.holeR && s < d.reliefR) squeezed = Math.max(squeezed, v);
    }
    assert(squeezed > 0.001 * pins, `${JSON.stringify(values)}: o primeiro elo entra sem clique`);
  }
});

async function noCollisions(values) {
  const { R, cad, shapes, design: d } = await parts(values);
  // the hub and the wall the chain runs between (the user's parts)
  const hubSolid = R.makeCylinder(d.rHub, d.H, [0, 0, 0]);
  const wallSolid = R.makeCylinder(d.RWall + 5, d.H, [0, 0, 0]).cut(R.makeCylinder(d.RWall, d.H + 2, [0, 0, -1]));
  // the turret turns from 0° to thetaMax; the links reach a little past both ends
  const slack = ((d.reachDeg - d.rotationDeg) / 2) * DEG;
  for (const theta of [-slack, d.thetaMax / 2, d.thetaMax + slack]) {
    const pose = solvePose(d.geom, d.phiH0 + theta);
    assert(pose.ok, 'pose');
    const hubEnd = shapes.hubTerminal.clone().rotate(theta / DEG, [0, 0, 0], [0, 0, 1]);
    const links = [];
    for (let i = 0; i < d.N; i++) links.push(cad.place(shapes.link, pose.pivots[2 * i], pose.pivots[2 * i + 1], pose.dirs[i]));
    const where = (i) => `${JSON.stringify(values)}: elo ${i + 1} a ${(theta / DEG).toFixed(0)}°`;
    for (let i = 0; i < d.N; i++) {
      for (const [other, name] of [[shapes.fixedTerminal, 'ponta fixa'], [hubEnd, 'ponta do cubo'], [hubSolid, 'cubo'], [wallSolid, 'parede']]) {
        const v = overlap(R, links[i], other);
        assert(v < TOL, `${where(i)} bate em ${name}: ${v.toFixed(4)} mm³`);
      }
      for (let j = i + 1; j < d.N; j++) {
        const v = overlap(R, links[i], links[j]);
        assert(v < TOL, `${where(i)} bate no elo ${j + 1}: ${v.toFixed(4)} mm³`);
      }
    }
    // the ends sit against the wall and the hub, not in them
    assert(overlap(R, shapes.fixedTerminal, wallSolid) < TOL && overlap(R, hubEnd, hubSolid.clone().rotate(theta / DEG, [0, 0, 0], [0, 0, 1])) < TOL, 'ponta dentro do cubo ou da parede');
  }
}

test('nenhum elo bate nas pontas ou em outro elo durante o giro', async () => {
  await noCollisions({});
});

test('cubo pequeno com raio grande, e cabeça chata: nada bate em todo o giro', async () => {
  await noCollisions({ innerDiameter: 40, bendRadius: 40, screwHead: 'flat', rotationDeg: 300 });
  await noCollisions(SMALL);
});

test('separadores e 1 parafuso: nada bate em todo o giro', async () => {
  await noCollisions(LEVELS);
});

/** Volume of the end that a probe (a solid where the hole should be empty) still hits. */
function hits(R, shape, probe) {
  return overlap(R, shape, probe);
}

test('parafusos: furo passante e cabeça abaixo da face, nas duas pontas', async () => {
  for (const values of [{}, { screwHead: 'flat' }, LARGE, LEVELS]) {
    const { R, cad, shapes, design: d } = await parts(values);
    const { seat } = d;
    assert(d.layF.screws.length === seat.count && d.layH.screws.length === seat.count, `${JSON.stringify(values)}: ${seat.count} parafuso(s) por ponta`);
    const ends = [
      { name: 'ponta fixa', frame: fixedFrame(d), shape: shapes.fixedTerminal, c: [0, d.Ro], ang: (s) => -Math.PI / 2 - s / d.Ro, face: d.Ro - d.hw, far: d.RWall, lay: d.layF },
      { name: 'ponta do cubo', frame: hubFrame(d), shape: shapes.hubTerminal, c: [0, -d.Ri], ang: (s) => Math.PI / 2 - s / d.Ri, face: d.Ri + d.hw, far: d.rHub, lay: d.layH },
    ];
    for (const e of ends) {
      const own = cad.unplace(e.shape, e.frame.x, e.frame.y, e.frame.ang);
      const sgn = e.far > e.face ? 1 : -1;
      for (const s of e.lay.screws) {
        const a = e.ang(s);
        const u = [sgn * Math.cos(a), sgn * Math.sin(a), 0];
        const at = (r) => [e.c[0] + r * Math.cos(a), e.c[1] + r * Math.sin(a), d.H / 2];
        const len = Math.abs(e.far - e.face);
        // the screw passes through
        const shank = R.makeCylinder(seat.clearance / 2 - 0.05, len + 1, at(e.face - 0.5 * sgn), u);
        assert(hits(R, own, shank) < TOL, `${JSON.stringify(values)} ${e.name}: parafuso não passa`);
        // the head fits below the face
        const probes =
          seat.head === 'socket'
            ? [R.makeCylinder(seat.D / 2 - 0.05, seat.depth + 0.4, at(e.face - 0.5 * sgn), u)]
            : [0.25, 0.5, 0.75].map((f) => R.makeCylinder(seat.D / 2 - f * seat.depth - 0.1, 0.25 * seat.depth, at(e.face + sgn * (f - 0.25) * seat.depth), u));
        for (const probe of probes) assert(hits(R, own, probe) < TOL, `${JSON.stringify(values)} ${e.name}: cabeça não entra`);
        // lying flat to print, the hole's 45° roof points up (its tip at r·√2), not sideways
        const rc = seat.clearance / 2;
        const along = (dz, side) => {
          const p = at(e.face + sgn * (seat.depth + 0.5));
          const tang = [-Math.sin(a) * side, Math.cos(a) * side, 0];
          return R.makeCylinder(0.06, len - seat.depth - 1, [p[0] + tang[0], p[1] + tang[1], p[2] + dz], u);
        };
        assert(hits(R, own, along(1.2 * rc, 0)) < TOL, `${JSON.stringify(values)} ${e.name}: furo sem teto em ponta para cima`);
        assert(hits(R, own, along(0, 1.2 * rc)) > 0.005, `${JSON.stringify(values)} ${e.name}: furo com ponta de lado`);
        // and there is plastic around it
        const ring = R.makeCylinder(seat.D / 2 + 0.6, 1, at(e.face + sgn * 0.2), u);
        assert(hits(R, own, ring) > 0.1, `${JSON.stringify(values)} ${e.name}: furo fora do bloco`);
      }
    }
  }
});

test('peças apoiadas na mesa para imprimir', async () => {
  const { R, shapes, design: d } = await parts();
  for (const name of PART_ORDER) {
    const s = printShape(R, d, shapes, name);
    const [min] = s.boundingBox.bounds;
    near(min[2], 0, 1e-6, `${name} fora da mesa`);
  }
  // the link lies on its right side: the wall face touches the bed
  const link = printShape(R, d, shapes, 'link');
  const [min, max] = link.boundingBox.bounds;
  near(max[2] - min[2], d.W, 1e-3, 'elo deitado');
});

test('STEP: cabeçalho certo, uma peça por elo no conjunto, nomes no idioma da página', async () => {
  const { R, shapes, design: d } = await parts();
  const text = (bytes) => new TextDecoder().decode(bytes);
  const link = text(await exportStep(R, d, shapes, 'link'));
  assert(link.startsWith('ISO-10303-21'), 'não é STEP');
  assert(/MANIFOLD_SOLID_BREP/.test(link), 'sem sólido');
  const before = getLang();
  try {
    for (const [lang, first, end] of [['pt', 'elo-001', 'ponta-cubo'], ['en', 'link-001', 'hub-end']]) {
      setLang(lang);
      const all = text(await exportStep(R, d, shapes, 'assembly'));
      const solids = all.match(/MANIFOLD_SOLID_BREP/g)?.length ?? 0;
      assert(solids === d.N + 2, `conjunto com ${solids} sólidos, esperado ${d.N + 2}`);
      assert(all.includes(`'${first}'`) && all.includes(`'${end}'`), `${lang}: nomes das peças`);
    }
  } finally {
    setLang(before);
  }
});

test('teste do clique: 3 elos na mesa, sem encostar, cada um com seu aperto', async () => {
  const { R, design: d } = await parts();
  const items = clickTestItems(R, d);
  assert(items.length === 3, 'três elos');
  for (let i = 0; i < 3; i++) {
    near(items[i].shape.boundingBox.bounds[0][2], 0, 1e-6, 'na mesa');
    if (i) assert(overlap(R, items[i - 1].shape, items[i].shape) < TOL, 'elos encostando');
  }
  const text = new TextDecoder().decode(await exportStep(R, d, null, 'clickTest'));
  assert((text.match(/MANIFOLD_SOLID_BREP/g)?.length ?? 0) === 3, 'STEP com 3 sólidos');
});

test('de pequena a industrial: as peças saem inteiras e válidas', async () => {
  for (const values of [SMALL, LARGE, INDUSTRIAL]) {
    const { parts: p, shapes, design: d } = await parts(values);
    assert(d.N >= 3, JSON.stringify(values));
    for (const name of PART_ORDER) {
      assert(p[name].volume > 1, `${JSON.stringify(values)} ${name}`);
      assert(isValidShape(shapes[name]), `${JSON.stringify(values)} ${name}: geometria quebrada`);
    }
  }
});
