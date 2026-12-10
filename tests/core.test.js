import { test, assert, near } from './harness.js';
import { FIELDS, DEFAULTS, CHAIN_SIZES } from '../src/core/config.js';
import { resolveParams } from '../src/core/params.js';
import { computeDesign, DEG } from '../src/core/design.js';
import { solvePose } from '../src/core/path.js';
import { crc32, zipStore } from '../src/zip.js';

const design = (values = {}, cables) => computeDesign(resolveParams(values, cables));
const errors = (d) => d.issues.filter((i) => i.level === 'error').map((i) => i.code);

test('parâmetros: padrão completo', () => {
  const p = resolveParams({});
  for (const key of Object.keys(DEFAULTS)) assert(p[key] === DEFAULTS[key], key);
  assert(Array.isArray(p.cables) && p.cables.length === 0);
});

test('parâmetros: o que aparece na tela é limitado e arredondado ao passo', () => {
  const p = resolveParams({ hubDiameter: 1000, wallDiameter: 123.4, rotationDeg: -5, chainSize: 'enorme' });
  assert(p.hubDiameter === 200, `cubo ${p.hubDiameter}`);
  assert(p.wallDiameter === 123, `parede ${p.wallDiameter}`);
  assert(p.rotationDeg === 90, `giro ${p.rotationDeg}`);
  assert(p.chainSize === 'medium', 'tamanho inválido volta ao padrão');
  for (const f of FIELDS) assert(p[f.key] !== undefined, f.key);
});

test('parâmetros: o tamanho da corrente define largura, altura e passo', () => {
  for (const [key, size] of Object.entries(CHAIN_SIZES)) {
    const p = resolveParams({ chainSize: key });
    assert(p.chainWidth === size.chainWidth && p.chainHeight === size.chainHeight && p.pitch === size.pitch, key);
  }
});

test('parâmetros: lista de cabos é limpa', () => {
  const p = resolveParams({}, [{ label: 'x', qty: 2.6, d: 99 }, { qty: -1 }, null]);
  assert(p.cables[0].qty === 3);
  assert(p.cables[1].qty === 0 && p.cables[1].d === 0.5);
});

test('projeto padrão: sem erros e giro pedido', () => {
  const d = design();
  assert(!errors(d).length, `erros: ${errors(d)}`);
  assert(d.N >= 3);
  assert(d.rotationDeg >= DEFAULTS.rotationDeg - 0.5, `giro ${d.rotationDeg}`);
  assert(d.rotationMaxDeg >= d.rotationDeg - 1e-6);
  near(d.thetaMin, -d.thetaMax, 1e-9, 'faixa centrada');
});

test('encaixe: pino folgado no furo, apertado na garganta, cabe na língua', () => {
  for (const chainSize of ['small', 'medium', 'large']) {
    const soft = design({ chainSize, clickFit: 'soft' });
    const firm = design({ chainSize, clickFit: 'firm' });
    assert(soft.interference < firm.interference && soft.interference >= 0.18, `${chainSize}: apertos`);
    // the throat tilts up but stays inside the left stop; its upper corner sits at the
    // top of the hole, so nothing hangs over the throat when printed on its side
    assert(soft.throatTilt > 15 * DEG && soft.throatTilt < soft.alphaL, `${chainSize}: inclinação da fenda`);
    assert(soft.throatTilt + soft.cornerAngle <= 105 * DEG + 1e-9, `${chainSize}: canto da fenda`);
    const d = design({ chainSize });
    assert(!errors(d).length, `${chainSize}: ${errors(d)}`);
    assert(d.holeR > d.pinR && d.throat < 2 * d.pinR, chainSize);
    assert(d.tongueR - d.pinR >= 1, `${chainSize}: língua fina`);
    assert(d.reliefR + d.reliefW <= d.Rf - 1, `${chainSize}: braço sem apoio`);
    assert(d.xMale > d.xJoggle, chainSize);
  }
});

test('batentes cobrem a curva em U e o cubo, e nenhuma junta passa deles', () => {
  const d = design();
  assert(d.alphaL > d.alphaU && d.alphaR > d.alphaHub);
  assert(d.maxJointL <= d.alphaL + 0.5 * DEG, `esquerda ${d.maxJointL / DEG}`);
  assert(d.maxJointR <= d.alphaR + 0.5 * DEG, `direita ${d.maxJointR / DEG}`);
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
    for (const j of pose.joints) assert(j <= d.alphaL + 0.5 * DEG && -j <= d.alphaR + 0.5 * DEG, `junta ${j / DEG}`);
  }
});

test('giro maior que o possível avisa e usa o máximo', () => {
  const d = design({ rotationDeg: 720 });
  assert(!errors(d).length);
  assert(d.issues.some((i) => i.code === 'rotation'));
  near(d.rotationDeg, d.rotationMaxDeg, 1, 'usa o máximo');
});

test('canal estreito e cabo grosso dão erro', () => {
  assert(errors(design({ hubDiameter: 120, wallDiameter: 150 })).includes('channel'));
  assert(errors(design({}, [{ label: 'grosso', qty: 1, d: 12 }])).includes('cable-fit'));
});

test('outras medidas também fecham', () => {
  const cases = [
    { hubDiameter: 60, wallDiameter: 130, chainWidth: 10, pitch: 8 },
    { hubDiameter: 120, wallDiameter: 230, chainWidth: 14, chainHeight: 20, rotationDeg: 300 },
    { rotationDeg: 120, fixedExitDeg: -90 },
  ];
  for (const values of cases) {
    const d = design(values);
    assert(!errors(d).length, `${JSON.stringify(values)}: ${errors(d)}`);
    assert(d.rotationDeg >= Math.min(values.rotationDeg ?? 400, d.rotationMaxDeg) - 0.5, `${JSON.stringify(values)}: giro ${d.rotationDeg}`);
  }
});

test('os três tamanhos de corrente funcionam com as medidas padrão', () => {
  for (const chainSize of Object.keys(CHAIN_SIZES)) {
    const d = design({ chainSize });
    assert(!errors(d).length, `${chainSize}: ${errors(d)}`);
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
