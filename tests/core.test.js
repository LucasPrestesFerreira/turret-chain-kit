import { test, assert, near } from './harness.js';
import { FIELDS, DEFAULTS, SCREWS, RULES, CLICK_FITS } from '../src/core/config.js';
import { resolveParams } from '../src/core/params.js';
import { computeDesign, DEG } from '../src/core/design.js';
import { section, clickOf, screwFits, minBendRadius, screwSeat, turnLimits, levelHeight } from '../src/core/sizing.js';
import { solvePose } from '../src/core/path.js';
import { crc32, zipStore } from '../src/zip.js';
import { t, setLang, getLang, textKeys, hasText, issueText } from '../src/i18n.js';
import { readme, stepName, screwPlan } from '../src/kit.js';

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
  assert(d.reachDeg >= P.rotationDeg - 0.5, `${where}: gira ${d.reachDeg.toFixed(1)}° de ${P.rotationDeg}°`);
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
  // the turret turns from 0° to what was asked, in the middle of what the links reach
  assert(d.thetaMin === 0 && Math.abs(d.thetaMax / DEG - Math.min(P.rotationDeg, d.reachDeg)) < 1e-9, `${where}: giro de 0° a ${d.thetaMax / DEG}°`);
  const margin = (d.reachDeg - d.rotationDeg) / 2;
  assert(margin >= -1e-9 && margin < 30, `${where}: folga de ${margin}° em cada ponta`);
  const levels = d.separators.length;
  assert(levels === P.separators && (!levels || d.levelH >= RULES.levelMin - 1e-9), `${where}: andares de ${d.levelH}`);
  return d;
}

test('padrão: valores da tela, limites e uma corrente que funciona', () => {
  const P = resolveParams({});
  for (const key of KEYS) assert(P[key] === DEFAULTS[key], key);
  for (const key of NUMBERS) assert(P.limits[key].min <= P[key] && P[key] <= P.limits[key].max, `${key} fora do limite`);
  assert(!Object.keys(P.notes).length, `notas no padrão: ${JSON.stringify(P.notes)}`);
  const d = checkBuildable(P, 'padrão');
  // 0° is the start of the travel, with the chain wrapped round the hub; it ends at what was asked
  const start = solvePose(d.geom, d.phiH0);
  const end = solvePose(d.geom, d.phiH0 + d.thetaMax);
  assert(start.phiU - d.phiH0 > end.phiU - (d.phiH0 + d.thetaMax), 'em 0° a corrente está enrolada no cubo');
  near(d.thetaMax / DEG, P.rotationDeg, 1e-9, 'o giro vai até o pedido');
  assert(d.reachDeg > d.rotationDeg, 'os elos alcançam um pouco mais');
});

test('impossível não passa: cubo de 100 mm, 10×10 por dentro e raio de 10 mm', () => {
  const P = resolveParams({ innerDiameter: 100, innerHeight: 10, innerWidth: 10, bendRadius: 10 });
  assert(P.limits.bendRadius.min > 10, `raio mínimo ${P.limits.bendRadius.min}`);
  assert(P.bendRadius === P.limits.bendRadius.min, `usou ${P.bendRadius}`);
  assert(P.notes.bendRadius?.code === 'krMin', 'a tela explica por que mudou');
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
      screwCount: r.pick([1, 2]),
      separators: r.pick([0, 0, 1, 2, 3]),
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
    const raw = { clickFit: r.pick(Object.keys(CLICK_FITS)), screwHead: r.pick(['socket', 'flat']), screwCount: r.pick([1, 2]) };
    for (const key of order) {
      const L = resolveParams(raw).limits[key];
      const end = r.pick(['min', 'max', 'mid']);
      raw[key] = end === 'mid' ? Number((Math.round((L.min + L.max) / 2 / step[key]) * step[key]).toFixed(6)) : L[end];
      if (key === 'wallThickness') {
        const L2 = resolveParams(raw).limits;
        const ok = L2.screw.options.filter((o) => o.ok);
        raw.screw = r.pick([ok[0].key, ok[ok.length - 1].key]);
        raw.separators = r.pick(L2.separators.options.filter((o) => o.ok).map((o) => o.value));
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
  assert(P.bendRadius <= 30 && P.notes.bendRadius?.code === 'krMaxHalf', `raio ${P.bendRadius}: ${JSON.stringify(P.notes.bendRadius)}`);
  const tiny = resolveParams({ innerWidth: 6, innerHeight: 6, innerDiameter: 3000 });
  assert(tiny.innerDiameter < 3000 && tiny.notes.innerDiameter?.code === 'diMaxLinks', `diâmetro ${tiny.innerDiameter}`);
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
  assert(P.notes.rotationDeg?.code === 'rotMax', 'explica');
  checkBuildable(P, 'giro máximo');
  // a huge hub with a small chain is held back by the number of links
  const many = resolveParams({ innerDiameter: 3000, innerWidth: 6, innerHeight: 6, rotationDeg: 720 });
  assert(many.notes.rotationDeg?.code === 'rotMaxLinks', `nota: ${JSON.stringify(many.notes.rotationDeg)}`);
  checkBuildable(many, 'muitos elos');
});

test('parafusos: só os que cabem nas pontas e combinam com a corrente', () => {
  const small = resolveParams({ innerWidth: 6, innerHeight: 4, wallThickness: 1.2 });
  const ok = (P) => P.limits.screw.options.filter((o) => o.ok).map((o) => o.key);
  assert(!ok(small).includes('M5') && ok(small).includes('M2'), `pequena: ${ok(small)}`);
  const big = resolveParams({ innerWidth: 120, innerHeight: 100, wallThickness: 6, screw: 'M2' });
  assert(!ok(big).includes('M2') && ok(big).includes('M10'), `grande: ${ok(big)}`);
  assert(big.screw !== 'M2' && big.notes.screw?.code === 'screwThin', `trocou M2: ${big.screw}`);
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

test('separadores: só os que deixam andares de 3 mm ou mais, e os andares dividem a altura por igual', () => {
  const options = (v) => resolveParams(v).limits.separators.options.filter((o) => o.ok).map((o) => o.value);
  assert(JSON.stringify(options({ innerHeight: 4 })) === '[0]', `4 mm: ${options({ innerHeight: 4 })}`);
  assert(JSON.stringify(options({})) === '[0,1]', `10 mm: ${options({})}`);
  assert(JSON.stringify(options({ innerHeight: 30, innerWidth: 20 })) === '[0,1,2,3]', '30 mm: todos');
  // asking for more than fits: the most that fit, and a note
  const P = resolveParams({ separators: 3 });
  assert(P.separators === 1 && P.notes.separators?.code === 'separatorsFit', `pediu 3, usou ${P.separators}`);
  for (const v of [{ separators: 1 }, { innerHeight: 30, innerWidth: 20, separators: 3 }, { innerHeight: 100, innerWidth: 120, wallThickness: 6, separators: 2 }]) {
    const d = checkBuildable(resolveParams(v), JSON.stringify(v));
    const cs = section(d.params);
    const bottom = 2 * cs.t + cs.c; // floor of the cavity
    const top = bottom + cs.hi;
    let z = bottom;
    for (const s of d.separators) {
      near(s - z, d.levelH, 1e-9, 'andar');
      z = s + cs.sepT;
    }
    near(top - z, d.levelH, 1e-9, 'último andar');
    near(d.levelH, levelHeight(cs, d.separators.length), 1e-12, 'altura do andar');
    assert(cs.sepT >= 1 && cs.sepT >= 0.6 * cs.t - 1e-9, 'chapa fina demais');
  }
});

test('1 parafuso por ponta: pontas mais curtas, a torre gira um pouco mais', () => {
  const one = resolveParams({ screwCount: 1 });
  const two = resolveParams({ screwCount: 2 });
  const cs = section(one);
  const t1 = turnLimits(cs, { ...screwSeat(one.screw, one.screwHead), count: 1 }, one.innerDiameter, one.bendRadius, 1);
  const t2 = turnLimits(cs, { ...screwSeat(two.screw, two.screwHead), count: 2 }, two.innerDiameter, two.bendRadius, 2);
  assert(t1.layH.length < t2.layH.length && t1.layF.length < t2.layF.length, 'pontas mais curtas');
  assert(one.limits.rotationDeg.max > two.limits.rotationDeg.max, `giro ${one.limits.rotationDeg.max} ≤ ${two.limits.rotationDeg.max}`);
  assert(one.limits.innerDiameter.min <= two.limits.innerDiameter.min, 'diâmetro mínimo');
  const d = checkBuildable(one, '1 parafuso');
  assert(d.seat.count === 1 && screwPlan(d).count === 1, 'conta 1');
  // the hub end that is too long to stand up with 2 screws may fit with 1
  checkBuildable(resolveParams({ screwCount: 1, innerDiameter: one.limits.innerDiameter.min }), '1 parafuso no menor cubo');
});

test('português e inglês: os mesmos textos, e cada nota, aviso e opção tem texto nos dois', () => {
  const pt = textKeys('pt').sort();
  const en = textKeys('en').sort();
  assert(JSON.stringify(pt) === JSON.stringify(en), `faltam: ${pt.filter((k) => !en.includes(k))} / ${en.filter((k) => !pt.includes(k))}`);
  for (const f of FIELDS) {
    for (const l of ['pt', 'en']) assert(hasText(l, `field.${f.key}`), `${l}: rótulo de ${f.key}`);
    for (const o of f.options ?? []) for (const l of ['pt', 'en']) assert(hasText(l, `opt.${f.key}.${o}`), `${l}: opção ${f.key}=${o}`);
  }
  // every note limits.js can write and every check design.js can make
  const cases = [
    { innerWidth: 1 }, { innerWidth: 999 }, { innerWidth: 50, innerHeight: 1 }, { innerHeight: 1 }, { innerHeight: 999 }, { innerWidth: 10, innerHeight: 999 },
    { wallThickness: 0 }, { wallThickness: 99 }, { separators: 3 }, { screw: 'M12' }, { innerWidth: 120, innerHeight: 100, screw: 'M2' },
    { innerDiameter: 1 }, { innerDiameter: 1, screw: 'M5', innerWidth: 20, innerHeight: 20 }, { innerWidth: 6, innerHeight: 6, innerDiameter: 3000 }, { innerWidth: 150, innerHeight: 150, innerDiameter: 99999 },
    { bendRadius: 0 }, { bendRadius: 9999 }, { innerDiameter: 3000, bendRadius: 9999 }, { rotationDeg: 0 }, { rotationDeg: 9999 }, { innerDiameter: 3000, innerWidth: 6, innerHeight: 6, rotationDeg: 9999 },
  ];
  const codes = new Set();
  const before = getLang();
  for (const lang of ['pt', 'en']) {
    setLang(lang);
    for (const raw of cases) {
      const P = resolveParams(raw);
      for (const n of Object.values(P.notes)) {
        codes.add(n.code);
        assert(hasText(lang, `note.${n.code}`), `${lang}: nota ${n.code}`);
        const text = t(`note.${n.code}`, n.vars);
        assert(!/undefined|NaN/.test(text), `${lang} ${n.code}: ${text}`);
      }
    }
    // the design checks, forced past the limits
    const P = resolveParams({});
    for (const forced of [{ bendRadius: 5 }, { innerDiameter: 12 }, { innerWidth: 2, innerHeight: 2 }, { rotationDeg: 5000 }]) {
      const d = computeDesign({ ...P, ...forced });
      for (const i of d.issues) {
        assert(hasText(lang, `issue.${i.code}`), `${lang}: aviso ${i.code}`);
        assert(!/undefined|NaN/.test(issueText(i)), `${lang} ${i.code}: ${issueText(i)}`);
      }
    }
  }
  setLang(before);
  for (const code of ['widthMin', 'heightMaxWidth', 'wallMin', 'separatorsFit', 'screwThin', 'screwThick', 'diMinRadius', 'diMaxLinks', 'krMin', 'krMaxHalf', 'rotMin', 'rotMax', 'rotMaxLinks']) {
    assert(codes.has(code), `nenhum caso gerou a nota ${code}`);
  }
});

test('LEIA-ME e README: completos, com 1 ou 2 parafusos e com separadores', () => {
  const before = getLang();
  for (const v of [{}, { screwCount: 1, separators: 1 }, { innerWidth: 6, innerHeight: 4, wallThickness: 1.2, innerDiameter: 2000, rotationDeg: 9999 }]) {
    const d = design(v);
    for (const lang of ['pt', 'en']) {
      setLang(lang);
      const text = readme(d, 12.5);
      assert(!/undefined|NaN|\[object/.test(text), `${lang} ${JSON.stringify(v)}: ${text.match(/.*(undefined|NaN|\[object).*/)?.[0]}`);
      assert(text.includes(stepName(d, 'link')) && text.includes(`${d.N}`), `${lang}: arquivos`);
      const plan = screwPlan(d);
      assert(text.includes(`${d.seat.screw.key} × ${plan.fixed} mm`), `${lang}: parafusos`);
      assert(text.includes(`0°`) && text.includes(`${Math.round(d.thetaMax / DEG)}°`), `${lang}: giro de 0 ao máximo`);
      if (d.separators.length) assert(text.includes(lang === 'pt' ? 'andares' : 'levels'), `${lang}: andares`);
    }
    setLang('pt');
    assert(/LEIA|Comprar/.test(readme(d, 1)) && stepName(d, 'link').includes('elo'), 'nomes em português');
    setLang('en');
    assert(/Shopping/.test(readme(d, 1)) && stepName(d, 'link').includes('link'), 'nomes em inglês');
  }
  setLang(before);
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
