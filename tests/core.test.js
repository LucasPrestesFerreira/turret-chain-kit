import { test, assert, near } from './harness.js';
import { FIELDS, DEFAULTS, SCREWS, RULES, CLICK_FITS } from '../src/core/config.js';
import { resolveParams } from '../src/core/params.js';
import { computeDesign, DEG } from '../src/core/design.js';
import { section, clickOf, screwFits, minBendRadius } from '../src/core/sizing.js';
import { solvePose } from '../src/core/path.js';
import { crc32, zipStore } from '../src/zip.js';

const design = (values = {}) => computeDesign(resolveParams(values));
const errors = (d) => d.issues.filter((i) => i.level === 'error').map((i) => i.code);
const KEYS = FIELDS.map((f) => f.key);
const NUMBERS = FIELDS.filter((f) => f.kind === 'range').map((f) => f.key);
const effective = (P) => Object.fromEntries(KEYS.map((k) => [k, P[k]]));

/** Pseudo-random numbers that repeat from run to run. */
function random(seed) {
  let s = seed;
  const next = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
  return {
    next,
    log: (a, b) => Math.exp(Math.log(a) + next() * (Math.log(b) - Math.log(a))),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

/**
 * Everything a chain the page allows must satisfy: it designs without errors, turns
 * as far as asked, every joint stays inside its stops all along the turn, no joint
 * bends more than 30° (a round U of 7 links or more), the click is tilted all the way
 * (so it prints without support) and the next link still goes in bent at most to its
 * stop, the walls cover the sides, the U is no bigger than the hub and the chain can
 * turn at least half a turn.
 */
function checkBuildable(P, label) {
  const d = computeDesign(P);
  const where = `${label} ${JSON.stringify(effective(P))}`;
  assert(!d.issues.length, `${where}: ${d.issues.map((i) => i.code)}`);
  assert(d.rotationDeg >= P.rotationDeg - 0.5, `${where}: gira ${d.rotationDeg.toFixed(1)}° de ${P.rotationDeg}°`);
  assert(d.N >= 3 && d.N <= RULES.maxLinks, `${where}: ${d.N} elos`);
  assert(d.alphaL <= d.stopMax + 1e-9 && d.alphaR <= d.stopMax + 1e-9, `${where}: batente`);
  assert(d.stopMax <= RULES.stopMaxDeg * DEG + 1e-9 && Math.PI / d.alphaU >= 6.9, `${where}: curva em U com poucos elos`);
  assert(d.maxJointL <= d.alphaL + 0.5 * DEG && d.maxJointR <= d.alphaR + 0.5 * DEG, `${where}: junta passa do batente`);
  const full = clickOf(section(P), P.clickFit).tiltFull;
  assert(Math.abs(d.throatTilt - full) < 1e-9, `${where}: fenda inclinada só ${(d.throatTilt / DEG).toFixed(1)}° de ${(full / DEG).toFixed(1)}°`);
  assert(d.insertAngle > 0 && d.insertAngle <= d.alphaL - 2 * DEG + 1e-9, `${where}: elo entra dobrado além do batente`);
  assert(Math.min(d.coverageL, d.coverageR) >= RULES.coverageMin - 1e-9, `${where}: laterais cobrem pouco`);
  assert(d.xMale >= d.Rf + d.gap + 0.8 * d.cl - 1e-9, `${where}: vão entre a língua e a chapa de fora`);
  assert(d.RU <= P.innerDiameter / 2 + 1e-9, `${where}: U grande demais para o cubo`);
  assert(P.limits.rotationDeg.max >= 180, `${where}: não chega a meia volta`);
  return d;
}

test('padrão: valores da tela, limites e uma corrente que funciona', () => {
  const P = resolveParams({});
  for (const key of KEYS) assert(P[key] === DEFAULTS[key], key);
  for (const key of NUMBERS) assert(P.limits[key].min <= P[key] && P[key] <= P.limits[key].max, `${key} fora do limite`);
  assert(!Object.keys(P.notes).length, `notas no padrão: ${JSON.stringify(P.notes)}`);
  const d = checkBuildable(P, 'padrão');
  near(d.thetaMin, -d.thetaMax, 1e-9, 'giro centrado no meio');
});

test('impossível não passa: cubo de 100 mm, 10×10 por dentro e raio de 10 mm', () => {
  const P = resolveParams({ innerDiameter: 100, innerHeight: 10, innerWidth: 10, bendRadius: 10 });
  assert(P.limits.bendRadius.min > 10, `raio mínimo ${P.limits.bendRadius.min}`);
  assert(P.bendRadius === P.limits.bendRadius.min, `usou ${P.bendRadius}`);
  assert(/raio mínimo/.test(P.notes.bendRadius ?? ''), 'a tela explica por que mudou');
  checkBuildable(P, 'raio mínimo');
  // the raw design rules say no to the original combination
  const forced = computeDesign({ ...P, bendRadius: 10 });
  assert(errors(forced).includes('bend'), `raio 10 passou: ${errors(forced)}`);
});

test('lixo na entrada vira valores válidos, cada um dentro do seu limite', () => {
  const junk = [
    { innerWidth: 'a', innerHeight: -5, wallThickness: NaN, innerDiameter: 1e9, bendRadius: -1, rotationDeg: 99999, screw: 'M99', screwHead: 'x', clickFit: null },
    { innerWidth: 0, innerHeight: 0, wallThickness: 0, innerDiameter: 0, bendRadius: 0, rotationDeg: 0 },
    { innerWidth: 1e6, innerHeight: 1e6, wallThickness: 1e6, innerDiameter: 1e6, bendRadius: 1e6, rotationDeg: 1e6, screw: 'M2' },
    { innerWidth: Infinity, innerHeight: -Infinity, bendRadius: '20' },
  ];
  for (const raw of junk) {
    const P = resolveParams(raw);
    for (const key of NUMBERS) assert(Number.isFinite(P[key]) && P.limits[key].min <= P[key] && P[key] <= P.limits[key].max, `${key}: ${P[key]}`);
    assert(SCREWS.some((s) => s.key === P.screw) && P.limits.screw.options.find((o) => o.key === P.screw).ok, `parafuso ${P.screw}`);
    assert(['socket', 'flat'].includes(P.screwHead) && Object.keys(CLICK_FITS).includes(P.clickFit), 'opções');
    checkBuildable(P, 'lixo');
  }
});

test('os limites seguem as outras medidas', () => {
  const kr = (v) => resolveParams(v).limits.bendRadius;
  // wider chain: tighter bends are impossible
  assert(kr({ innerWidth: 30, innerHeight: 30 }).min > kr({ innerWidth: 10, innerHeight: 10 }).min, 'raio mínimo cresce com a corrente');
  // bigger hub: bigger bends possible, and more turn
  assert(kr({ innerDiameter: 300 }).max > kr({ innerDiameter: 40 }).max, 'raio máximo cresce com o cubo');
  const rot = (v) => resolveParams(v).limits.rotationDeg.max;
  assert(rot({ innerDiameter: 300 }) > rot({ innerDiameter: 40 }), 'giro máximo cresce com o cubo');
  assert(rot({ bendRadius: 25 }) > rot({ bendRadius: 80 }), 'giro máximo cai com o raio');
  // the inner diameter needs room for the end of the chain
  const di = (v) => resolveParams(v).limits.innerDiameter.min;
  assert(di({ innerWidth: 40, innerHeight: 40 }) > di({ innerWidth: 10, innerHeight: 10 }), 'diâmetro mínimo cresce com a corrente');
  // height follows width; wall follows size
  const L = resolveParams({ innerWidth: 6 }).limits;
  assert(L.innerHeight.max === 24, `altura máxima ${L.innerHeight.max}`);
  assert(resolveParams({ innerWidth: 100, innerHeight: 100 }).limits.wallThickness.min >= 4, 'parede mínima de corrente grande');
});

test('mudar uma medida de cima move as de baixo e diz por quê; voltar devolve o valor', () => {
  const wanted = { bendRadius: 30 };
  const big = resolveParams({ ...wanted, innerWidth: 40, innerHeight: 20 });
  assert(big.bendRadius > 30 && big.notes.bendRadius, `raio ${big.bendRadius}`);
  const back = resolveParams({ ...wanted, innerWidth: 10, innerHeight: 10 });
  assert(back.bendRadius === 30 && !back.notes.bendRadius, `raio voltou ${back.bendRadius}`);
});

test('qualquer combinação que a tela deixa escolher monta (200 sorteadas)', () => {
  const r = random(20261211);
  for (let i = 0; i < 200; i++) {
    const raw = {
      innerWidth: r.log(3, 200),
      innerHeight: r.log(2, 200),
      wallThickness: r.log(0.5, 15),
      innerDiameter: r.log(3, 5000),
      bendRadius: r.log(2, 3000),
      rotationDeg: r.next() < 0.3 ? 99999 : r.log(10, 1000),
      clickFit: r.pick(Object.keys(CLICK_FITS)),
      screw: r.pick(SCREWS.map((s) => s.key)),
      screwHead: r.pick(['socket', 'flat']),
    };
    const P = resolveParams(raw);
    // resolving what is shown moves nothing
    const again = resolveParams(effective(P));
    for (const key of KEYS) assert(again[key] === P[key], `${i}: ${key} ${P[key]} → ${again[key]}`);
    assert(!Object.keys(again.notes).length, `${i}: notas sobre valores válidos`);
    checkBuildable(P, `#${i}`);
  }
});

test('nas pontas dos limites também monta (150 combinações de mínimos e máximos)', () => {
  const r = random(7);
  const order = ['innerWidth', 'innerHeight', 'wallThickness', 'innerDiameter', 'bendRadius', 'rotationDeg'];
  const step = Object.fromEntries(FIELDS.map((f) => [f.key, f.step]));
  for (let i = 0; i < 150; i++) {
    const raw = { clickFit: r.pick(Object.keys(CLICK_FITS)), screwHead: r.pick(['socket', 'flat']) };
    for (const key of order) {
      const L = resolveParams(raw).limits[key];
      const end = r.pick(['min', 'max', 'mid']);
      raw[key] = end === 'mid' ? Number((Math.round((L.min + L.max) / 2 / step[key]) * step[key]).toFixed(6)) : L[end];
      if (key === 'wallThickness') {
        const ok = resolveParams(raw).limits.screw.options.filter((o) => o.ok);
        raw.screw = r.pick([ok[0].key, ok[ok.length - 1].key]);
      }
    }
    const P = resolveParams(raw);
    for (const key of order) assert(P[key] === raw[key], `${i}: ${key} saiu de ${raw[key]} para ${P[key]}`);
    checkBuildable(P, `canto ${i}`);
  }
});

test('de pequena a industrial: encaixe proporcional ao tamanho', () => {
  const sizes = [
    { innerWidth: 6, innerHeight: 4, wallThickness: 1.2 },
    {},
    { innerWidth: 30, innerHeight: 20, wallThickness: 2.5 },
    { innerWidth: 120, innerHeight: 100, wallThickness: 6 },
  ];
  let lastPin = 0;
  for (const v of sizes) {
    const soft = design({ ...v, clickFit: 'soft' });
    const firm = design({ ...v, clickFit: 'firm' });
    assert(soft.interference < firm.interference, 'apertos');
    assert(soft.p === firm.p, 'o passo não muda com o aperto (teste do clique)');
    const d = design(v);
    const label = JSON.stringify(v);
    assert(!errors(d).length, `${label}: ${errors(d)}`);
    assert(d.holeR > d.pinR && d.throat < 2 * d.pinR, `${label}: pino e fenda`);
    assert(d.tongueR - d.pinR >= 1 - 1e-9, `${label}: língua fina`);
    assert(d.reliefR + d.reliefW <= d.Rf - d.ringMin + 1e-9, `${label}: braço sem apoio`);
    assert(d.xMale > d.xJoggle, `${label}: degrau`);
    assert(d.reliefW > firm.interference / 2, `${label}: rasgo estreito para o braço abrir`);
    assert(d.pinR > lastPin, `${label}: pino não cresce`);
    lastPin = d.pinR;
  }
});

test('batentes cobrem a curva em U e o cubo, e nenhuma junta passa deles', () => {
  for (const v of [{}, { bendRadius: 60 }, { innerDiameter: 30 }]) {
    const d = design(v);
    assert(d.alphaL >= d.alphaU + RULES.stopMarginDeg * DEG - 1e-9 && d.alphaR >= d.alphaHub + RULES.stopMarginDeg * DEG - 1e-9, JSON.stringify(v));
    assert(d.maxJointL <= d.alphaL + 0.5 * DEG, `esquerda ${d.maxJointL / DEG}`);
    assert(d.maxJointR <= d.alphaR + 0.5 * DEG, `direita ${d.maxJointR / DEG}`);
  }
});

test('raio mínimo: curva em U redonda, cada junta dobra no máximo 30° (cubo de 100 mm, 10 × 10)', () => {
  const P = resolveParams({ innerDiameter: 100, innerHeight: 10, innerWidth: 10, bendRadius: 0 });
  const d = checkBuildable(P, 'raio mínimo');
  assert(P.bendRadius >= 20, `raio mínimo ${P.bendRadius}`);
  assert(d.alphaL <= 30 * DEG + 1e-9, `dobra ${(d.alphaL / DEG).toFixed(1)}°`);
  assert(Math.PI / d.alphaU >= 6.9, `só ${(Math.PI / d.alphaU).toFixed(1)} elos na curva`);
  assert(minBendRadius(section(P)) <= d.RU + 1e-9, 'o raio mínimo da tela é o dos elos');
});

test('o raio não muda o elo: a fenda sempre inclina inteira e o elo entra empurrado por ela', () => {
  const L = resolveParams({}).limits.bendRadius;
  const tight = design({ bendRadius: L.min });
  const wide = design({ bendRadius: L.max });
  assert(wide.p === tight.p, 'passo igual');
  assert(wide.throatTilt === tight.throatTilt, 'mesma fenda');
  assert(wide.alphaL < tight.alphaL && wide.insertAngle < wide.throatTilt, 'batente menor que a fenda no raio grande');
});

test('raio no máximo metade do diâmetro interno, e o diâmetro tem máximo pelo número de elos', () => {
  const P = resolveParams({ innerDiameter: 60, bendRadius: 1000 });
  assert(P.bendRadius <= 30 && /metade do diâmetro interno/.test(P.notes.bendRadius ?? ''), `raio ${P.bendRadius}: ${P.notes.bendRadius}`);
  const tiny = resolveParams({ innerWidth: 6, innerHeight: 6, innerDiameter: 3000 });
  assert(tiny.innerDiameter < 3000 && /elos/.test(tiny.notes.innerDiameter ?? ''), `diâmetro ${tiny.innerDiameter}`);
  checkBuildable(tiny, 'diâmetro máximo');
});

test('posição da corrente fecha em todo o giro', () => {
  const d = design();
  const g = d.geom;
  for (let i = 0; i <= 12; i++) {
    const theta = d.thetaMin + ((d.thetaMax - d.thetaMin) * i) / 12;
    const phiM = d.phiH0 + theta;
    const pose = solvePose(g, phiM);
    assert(pose.ok, `θ=${theta / DEG}`);
    const P = pose.pivots;
    near(P[0], g.Ro * Math.cos(g.phiF), 1e-6, 'início x');
    near(P[1], g.Ro * Math.sin(g.phiF), 1e-6, 'início y');
    near(P[2 * g.N], g.Ri * Math.cos(phiM), 1e-4, 'fim x');
    near(P[2 * g.N + 1], g.Ri * Math.sin(phiM), 1e-4, 'fim y');
    for (let k = 0; k < g.N; k++) {
      near(Math.hypot(P[2 * k + 2] - P[2 * k], P[2 * k + 3] - P[2 * k + 1]), g.pitch, 1e-6, `passo ${k}`);
    }
    for (let k = 0; k <= g.N; k++) {
      const r = Math.hypot(P[2 * k], P[2 * k + 1]);
      assert(r > g.Ri - 0.01 && r < g.Ro + 0.01, `pino ${k} fora do canal: r=${r}`);
    }
  }
});

test('giro: pedir mais que o possível fica no máximo, e o máximo é alcançado', () => {
  const P = resolveParams({ rotationDeg: 720 });
  assert(P.rotationDeg === P.limits.rotationDeg.max && P.rotationDeg < 720, `giro ${P.rotationDeg}`);
  assert(/giro máximo/.test(P.notes.rotationDeg ?? ''), 'explica');
  checkBuildable(P, 'giro máximo');
  // a huge hub with a small chain is held back by the number of links
  const many = resolveParams({ innerDiameter: 3000, innerWidth: 6, innerHeight: 6, rotationDeg: 720 });
  assert(/elos/.test(many.notes.rotationDeg ?? ''), `nota: ${many.notes.rotationDeg}`);
  checkBuildable(many, 'muitos elos');
});

test('parafusos: só os que cabem nas pontas e combinam com a corrente', () => {
  const small = resolveParams({ innerWidth: 6, innerHeight: 4, wallThickness: 1.2 });
  const ok = (P) => P.limits.screw.options.filter((o) => o.ok).map((o) => o.key);
  assert(!ok(small).includes('M5') && ok(small).includes('M2'), `pequena: ${ok(small)}`);
  const big = resolveParams({ innerWidth: 120, innerHeight: 100, wallThickness: 6, screw: 'M2' });
  assert(!ok(big).includes('M2') && ok(big).includes('M10'), `grande: ${ok(big)}`);
  assert(big.screw !== 'M2' && /fino demais/.test(big.notes.screw ?? ''), `trocou M2: ${big.screw}`);
  // every screw offered fits its seat in the end's block
  for (const P of [small, resolveParams({}), big]) {
    const cs = section(P);
    for (const key of ok(P)) {
      for (const head of ['socket', 'flat']) {
        const fit = screwFits(cs, key, head);
        if (head === P.screwHead) assert(fit.ok, `${key} ${head}`);
        assert(fit.seat.D > fit.seat.clearance && fit.seat.depth > 0, 'assento');
      }
    }
  }
});

test('ZIP: CRC conhecido e estrutura', () => {
  assert(crc32(new TextEncoder().encode('123456789')) === 0xcbf43926);
  const z = zipStore([
    { name: 'a.txt', data: 'olá' },
    { name: 'b.bin', data: new Uint8Array([1, 2, 3]) },
  ]);
  const v = new DataView(z.buffer);
  assert(v.getUint32(0, true) === 0x04034b50, 'cabeçalho local');
  const end = z.length - 22;
  assert(v.getUint32(end, true) === 0x06054b50, 'fim do diretório');
  assert(v.getUint16(end + 10, true) === 2, 'dois arquivos');
});
