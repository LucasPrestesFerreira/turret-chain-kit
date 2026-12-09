import { test, assert, near } from './harness.js';
import { loadManifold } from '../src/deps.js';
import { DEFAULT_CABLES } from '../src/core/config.js';
import { DEG } from '../src/core/design.js';
import { solvePose } from '../src/core/path.js';
import { generateParts, PART_ORDER, printOffsetZ } from '../src/geometry/build.js';

const TOL = 1e-3; // mm³: what counts as "not touching"

/** Builds the parts and runs `check(solids, design, kernel)` while they are alive. */
async function withParts(values, check) {
  const wasm = await loadManifold();
  let ran = false;
  const res = generateParts(
    wasm,
    { mode: 'pro', values, cables: DEFAULT_CABLES },
    {
      inspect(solids, design, k) {
        ran = true;
        check(solids, design, k);
      },
    },
  );
  assert(res.parts, `não gerou peças: ${res.design.issues.map((i) => i.text).join(' | ')}`);
  assert(ran);
  return res;
}

function overlap(a, b) {
  const x = a.intersect(b);
  const v = x.volume();
  x.delete();
  return v;
}

/** Worst downward slope (degrees from vertical) of faces not on the bed. */
function worstOverhang(part, dz) {
  const p = part.positions;
  const t = part.indices;
  let minZ = Infinity;
  for (let i = 2; i < p.length; i += 3) minZ = Math.min(minZ, p[i] + dz);
  let worst = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i] * 3, t[i + 1] * 3, t[i + 2] * 3];
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
    const w = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n);
    if (len / 2 < 0.05) continue;
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) + dz < minZ + 1e-4) continue;
    const nz = n[2] / len;
    if (nz < 0) worst = Math.max(worst, (Math.asin(Math.min(1, -nz)) * 180) / Math.PI);
  }
  return worst;
}

test('peças do padrão: sólidos únicos, válidos e apoiados na mesa', async () => {
  const res = await withParts({}, (solids) => {
    for (const name of PART_ORDER) {
      const parts = solids[name].decompose();
      const count = parts.length;
      for (const p of parts) p.delete();
      assert(count === 1, `${name}: ${count} pedaços`);
      assert(solids[name].volume() > 1, `${name}: volume`);
    }
  });
  for (const name of PART_ORDER) {
    near(res.parts[name].min[2] + printOffsetZ(res.design, name), 0, 1e-5, `${name} na mesa`);
  }
});

test('batentes: as juntas encostam só depois do ângulo calculado', async () => {
  for (const values of SIZES) await withParts(values, (solids, d, k) => {
    const A = solids.linkA;
    const B = solids.linkB;
    const at = (deg) => k.place(B, d.p, 0, deg * DEG);
    for (const deg of [0, 0.5 * (d.alphaL / DEG), d.alphaL / DEG - 0.5, -(d.alphaR / DEG - 0.5)]) {
      assert(overlap(A, at(deg)) < TOL, `encostou em ${deg.toFixed(1)}°`);
    }
    assert(overlap(A, at(d.alphaL / DEG + 2)) > 0.5, 'não travou na curva em U');
    assert(overlap(A, at(-(d.alphaR / DEG + 2))) > 0.5, 'não travou no cubo');
  });
});

const SIZES = [
  {},
  { hubDiameter: 60, wallDiameter: 130, chainWidth: 10, pitch: 8 },
  { hubDiameter: 120, wallDiameter: 230, chainWidth: 14, chainHeight: 20, rotationDeg: 300 },
];

test('nenhum elo bate na base, no cubo ou em outro elo durante o giro', async () => {
  for (const values of SIZES) await withParts(values, (solids, d, k) => {
    for (const theta of [d.thetaMin, 0.5 * d.thetaMin, 0, 0.5 * d.thetaMax, d.thetaMax]) {
      const pose = solvePose(d.geom, d.phiH0 + theta);
      assert(pose.ok);
      const P = pose.pivots;
      const links = [];
      for (let i = 0; i < d.N; i++) links.push(k.place(i % 2 === 0 ? solids.linkA : solids.linkB, P[2 * i], P[2 * i + 1], pose.dirs[i]));
      const hub = k.track(solids.hub.rotate([0, 0, theta / DEG]));
      const label = `${JSON.stringify(values)} θ=${(theta / DEG).toFixed(0)}°`;
      for (let i = 0; i < d.N; i++) {
        assert(overlap(links[i], solids.base) < TOL, `${label}: elo ${i + 1} × base`);
        assert(overlap(links[i], hub) < TOL, `${label}: elo ${i + 1} × cubo`);
        for (let j = i + 1; j < d.N; j++) assert(overlap(links[i], links[j]) < TOL, `${label}: elo ${i + 1} × elo ${j + 1}`);
      }
      assert(overlap(solids.base, hub) < TOL, `${label}: base × cubo`);
      assert(overlap(solids.lid, hub) < TOL, `${label}: tampa × cubo`);
    }
  });
});

test('elos imprimem sem balanço além de 45°', async () => {
  for (const values of SIZES) {
    const res = await withParts(values, () => {});
    for (const name of ['linkA', 'linkB']) {
      const worst = worstOverhang(res.parts[name], printOffsetZ(res.design, name));
      assert(worst <= 45.5, `${JSON.stringify(values)} ${name}: ${worst.toFixed(1)}°`);
    }
  }
});

test('variações também geram peças válidas', async () => {
  const cases = [
    { lipWidth: 0 },
    { hubDiameter: 60, wallDiameter: 130, chainWidth: 10, pitch: 8, hubHoles: 3, baseHoles: 6 },
    { hubDiameter: 120, wallDiameter: 230, chainWidth: 14, chainHeight: 20, rotationDeg: 300, hubBoltCircle: 80 },
  ];
  for (const values of cases) {
    await withParts(values, (solids) => {
      for (const name of PART_ORDER) assert(solids[name].status() === 'NoError', `${JSON.stringify(values)}: ${name}`);
    });
  }
});
