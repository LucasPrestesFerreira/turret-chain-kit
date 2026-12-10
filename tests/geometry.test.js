import { test, assert, near } from './harness.js';
import { loadCAD } from '../src/deps.js';
import { DEG } from '../src/core/design.js';
import { solvePose } from '../src/core/path.js';
import { CAD, isValidShape, isVertical, edgePoints } from '../src/geometry/cad.js';
import { snapRoundedCorners } from '../src/geometry/link.js';
import { fixedFrame } from '../src/geometry/terminals.js';
import { generateParts, exportStep, printShape, clickTestItems, PART_ORDER } from '../src/geometry/build.js';

const TOL = 1e-3; // mm³: what counts as "not touching"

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
 * slicer does: the part is cut at the middle of each 0.2 mm layer, and a piece of a
 * layer that rests on nothing of the layer below — allowing the usual 45°, one layer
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

test('peças do padrão: um sólido válido cada, com volume', async () => {
  const { parts: p, shapes } = await parts();
  for (const name of PART_ORDER) {
    assert(p[name].volume > 10, `${name}: volume ${p[name].volume}`);
    assert(isValidShape(shapes[name]), `${name}: geometria quebrada`);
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

test('clique: todas as pontas e quinas da boca saem arredondadas (3 tamanhos e ponta fixa)', async () => {
  for (const chainSize of ['small', 'medium', 'large']) {
    const { R, cad, shapes, design: d } = await parts(chainSize === 'medium' ? {} : { chainSize });
    const corners = snapRoundedCorners(d, d.p, d.throatTilt);
    assert(corners.length >= 6, `${chainSize}: quinas não encontradas`);
    const sharp = sharpCorners(R, shapes.link, corners);
    assert(!sharp.length, `${chainSize}, elo: quinas vivas em ${sharp.join(' ; ')}`);
    if (chainSize === 'medium') {
      const f = fixedFrame(d);
      const term = cad.unplace(shapes.fixedTerminal, f.x, f.y, f.ang);
      const left = sharpCorners(R, term, snapRoundedCorners(d, 0, 0));
      assert(!left.length, `ponta fixa: quinas vivas em ${left.join(' ; ')}`);
    }
  }
});

test('impressão: elo e pontas não têm nada começando no ar (sem suporte)', async () => {
  const { R, shapes, design: d } = await parts();
  for (const name of ['link', 'fixedTerminal', 'hubTerminal']) {
    const found = islands(R, printShape(R, d, shapes, name));
    assert(!found.length, `${name}: ${found.length} ilhas (${found.slice(0, 4).join(', ')})`);
  }
});

test('junta entre elos: livre em toda a faixa, batente logo depois', async () => {
  const { R, cad, shapes, design: d } = await parts();
  const link = shapes.link;
  const at = (deg) => overlap(R, link, cad.place(link, d.p, 0, deg * DEG));
  for (const deg of [0, d.alphaL / DEG - 0.5, -(d.alphaR / DEG - 0.5), 15, -8]) {
    assert(at(deg) < TOL, `encostou a ${deg.toFixed(1)}°: ${at(deg)}`);
  }
  assert(at(d.alphaL / DEG + 2) > 0.5, 'sem batente à esquerda');
  assert(at(-(d.alphaR / DEG + 2)) > 0.5, 'sem batente à direita');
});

test('clique: só o pino aperta a fenda ao empurrar o elo na direção dela', async () => {
  const { R, cad, shapes, design: d } = await parts();
  const link = shapes.link;
  // the next link, bent by the throat's tilt, pushed back along its own axis: its pin
  // moves along the throat from outside to the hole
  const a = d.throatTilt;
  const pinsVolume = 2 * Math.PI * d.pinR * d.pinR * d.t;
  let squeezed = 0;
  for (const s of [d.Rf + 1, d.Rf - 0.5, d.reliefR - 0.2, d.holeR + 0.5, d.holeR + 0.2, 0.5]) {
    const v = overlap(R, link, cad.place(link, d.p + s * Math.cos(a), s * Math.sin(a), a));
    assert(v < 0.1 * pinsVolume, `colisão a ${s.toFixed(2)} mm do furo: ${v.toFixed(3)} mm³`);
    if (s > d.holeR && s < d.reliefR) squeezed = Math.max(squeezed, v);
  }
  assert(squeezed > 0.01, 'o pino passou sem apertar: não vai dar clique');
  assert(a > 0 && a < d.alphaL, 'a fenda tem que estar dentro do batente');
});

async function noCollisions(values) {
  const { R, cad, shapes, design: d } = await parts(values);
  const fixed = [shapes.base, shapes.fixedTerminal];
  for (const theta of [d.thetaMin, 0, d.thetaMax]) {
    const pose = solvePose(d.geom, d.phiH0 + theta);
    assert(pose.ok, 'pose');
    const turning = [shapes.hub, shapes.hubTerminal].map((s) => s.clone().rotate(theta / DEG, [0, 0, 0], [0, 0, 1]));
    const links = [];
    for (let i = 0; i < d.N; i++) links.push(cad.place(shapes.link, pose.pivots[2 * i], pose.pivots[2 * i + 1], pose.dirs[i]));
    for (let i = 0; i < d.N; i++) {
      for (const other of [...fixed, ...turning]) {
        const v = overlap(R, links[i], other);
        assert(v < TOL, `elo ${i + 1} a ${(theta / DEG).toFixed(0)}°: ${v.toFixed(4)} mm³`);
      }
      for (let j = i + 1; j < d.N; j++) {
        const v = overlap(R, links[i], links[j]);
        assert(v < TOL, `elos ${i + 1} e ${j + 1} a ${(theta / DEG).toFixed(0)}°: ${v.toFixed(4)} mm³`);
      }
    }
  }
}

test('nenhum elo bate na base, no cubo, nas pontas ou em outro elo durante o giro', async () => {
  await noCollisions({});
});

test('giro deslocado, outra saída e folga folgada: nada bate em todo o giro', async () => {
  const values = { turnCenter: 90, fixedExitDeg: 45, jointFit: 'loose', heightExtra: 4 };
  const { design: d } = await parts(values);
  assert(d.thetaMin < 0 && d.thetaMax > 0 && Math.abs((d.thetaMin + d.thetaMax) / 2 / DEG - 90) < 0.5, 'faixa deslocada');
  await noCollisions(values);
});

test('só corrente e pontas: sem base, cubo e tampa', async () => {
  const { parts: p, shapes } = await parts({ partsSet: 'chain' });
  assert(p.link && p.fixedTerminal && p.hubTerminal, 'corrente e pontas');
  assert(!p.base && !p.hub && !p.lid && !shapes.base, 'base, cubo e tampa ficaram de fora');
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

test('STEP: cabeçalho certo e uma peça por elo no conjunto', async () => {
  const { R, shapes, design: d } = await parts();
  const text = (bytes) => new TextDecoder().decode(bytes);
  const link = text(await exportStep(R, d, shapes, 'link'));
  assert(link.startsWith('ISO-10303-21'), 'não é STEP');
  assert(/MANIFOLD_SOLID_BREP/.test(link), 'sem sólido');
  const all = text(await exportStep(R, d, shapes, 'assembly'));
  const solids = all.match(/MANIFOLD_SOLID_BREP/g)?.length ?? 0;
  assert(solids === d.N + 5, `conjunto com ${solids} sólidos, esperado ${d.N + 5}`);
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

test('variações também geram peças', async () => {
  for (const values of [{ chainSize: 'small' }, { chainSize: 'large', wallDiameter: 220 }, { hubDiameter: 40, wallDiameter: 120 }]) {
    const { parts: p, design: d } = await parts(values);
    assert(d.N >= 3, JSON.stringify(values));
    for (const name of PART_ORDER) assert(p[name].volume > 1, `${JSON.stringify(values)} ${name}`);
  }
});
