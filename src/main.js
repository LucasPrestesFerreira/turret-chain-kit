// App wiring: state, panels, generation worker, viewer, turret animation and downloads.

import { resolveParams } from './core/params.js';
import { solvePose } from './core/path.js';
import { DEG, fmt } from './core/design.js';
import { CLICK_FITS } from './core/config.js';
import { Viewer } from './viewer.js';
import { zipStore } from './zip.js';
import { h, ICONS, renderGroups } from './ui.js';

const STORAGE_KEY = 'turret-chain-kit:v3';
const $ = (id) => document.getElementById(id);

function defaultState() {
  return {
    version: 3,
    values: {},
    cables: [],
    advancedOpen: false,
    theta: 0,
    part: 'link',
    show: { lid: false, base: true, hub: true, chain: true },
  };
}

function loadState() {
  const base = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || saved.version !== 3) return base;
    return {
      ...base,
      ...saved,
      values: { ...saved.values },
      cables: Array.isArray(saved.cables) ? saved.cables : [],
      show: { ...base.show, ...saved.show },
    };
  } catch {
    return base;
  }
}

const state = loadState();
const save = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // private mode or full storage: settings just won't persist
  }
};

// ---------- rendering ----------

const currentParams = () => resolveParams(state.values, state.cables);

function render() {
  const focusId = document.activeElement?.id;
  renderGroups($('groups'), {
    params: currentParams(),
    onValue: setValue,
    cables: state.cables,
    onCables: setCables,
    advancedOpen: state.advancedOpen,
    onAdvanced: (open) => {
      state.advancedOpen = open;
      save();
    },
  });
  for (const key of Object.keys(state.show)) {
    const el = $(`show-${key}`);
    if (el) el.checked = state.show[key];
  }
  if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
}

// ---------- state changes ----------

function setValue(key, value, commit) {
  state.values[key] = value;
  save();
  schedule();
  if (commit) render();
}

function setCables(list, commit) {
  state.cables = list;
  save();
  schedule();
  if (commit) render();
}

function resetAll() {
  state.values = {};
  state.cables = [];
  state.theta = 0;
  refitNext = true;
  save();
  render();
  schedule();
}

// ---------- generation ----------

const viewer = new Viewer($('viewer'));
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let lastResult = null;
let refitNext = true;
let inFlight = false;
let dirty = false;
let timer = null;
let requestId = 0;
let busyExport = false;

function setStatus(text, kind = '') {
  const el = $('status');
  el.textContent = text;
  el.className = `status ${kind}`;
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(generate, 150);
}

function generate() {
  if (inFlight) {
    dirty = true;
    return;
  }
  inFlight = true;
  dirty = false;
  setStatus(lastResult ? 'Gerando…' : 'Carregando o OpenCascade (só na primeira vez, leva alguns segundos)…', 'busy');
  genId = ++requestId;
  worker.postMessage({ id: genId, type: 'build', request: request() });
}

const request = () => ({ values: { ...state.values }, cables: state.cables.map((c) => ({ ...c })) });
const exports = new Map(); // id → { resolve, reject }
let genId = 0;

/** Asks the worker for STEP files of the current design. */
function exportFiles(which) {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    exports.set(id, { resolve, reject });
    worker.postMessage({ id, type: 'export', which, request: request() });
  });
}

worker.onmessage = ({ data }) => {
  const pending = exports.get(data.id);
  if (pending) {
    exports.delete(data.id);
    if (data.error) pending.reject(new Error(data.error));
    else pending.resolve(data.result.files);
    return;
  }
  if (data.id !== genId) return;
  inFlight = false;
  if (dirty) {
    generate();
    return;
  }
  if (data.error) {
    setStatus(`Erro: ${data.error}`, 'error');
    return;
  }
  const res = data.result;
  lastResult = res;
  renderInfo(res);
  if (res.parts) {
    viewer.setScene(res.parts, res.design, { refit: refitNext });
    refitNext = false;
    setupAngle(res.design);
    applyPose();
    setDownloads(true);
    const tris = Object.values(res.parts).reduce((s, p) => s + p.triangles, 0);
    setStatus(`Pronto em ${res.ms} ms · ${tris.toLocaleString('pt-BR')} triângulos`, 'ok');
  } else {
    viewer.clearAll();
    setDownloads(false);
    stopPlaying();
    $('theta').disabled = true;
    $('play').disabled = true;
    setStatus('Não dá para montar com essas medidas', 'error');
  }
};

worker.onerror = (e) => {
  inFlight = false;
  for (const p of exports.values()) p.reject(new Error('O gerador parou.'));
  exports.clear();
  setStatus(`Erro ao carregar o gerador: ${e.message || 'verifique a conexão'}`, 'error');
};

// ---------- turret angle ----------

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const signed = (deg) => (deg > 0.5 ? `+${fmt(deg, 0)}°` : deg < -0.5 ? `−${fmt(-deg, 0)}°` : '0°');

function setupAngle(d) {
  const slider = $('theta');
  slider.min = String(Math.ceil(d.thetaMin / DEG));
  slider.max = String(Math.floor(d.thetaMax / DEG));
  slider.disabled = false;
  $('play').disabled = false;
  state.theta = clamp(state.theta, Number(slider.min), Number(slider.max));
  slider.value = String(state.theta);
}

function applyPose() {
  if (!lastResult?.parts) return;
  const d = lastResult.design;
  const th = clamp(state.theta * DEG, d.thetaMin, d.thetaMax);
  viewer.setPose(solvePose(d.geom, d.phiH0 + th), th);
  $('theta-out').textContent = signed(state.theta);
}

$('theta').addEventListener('input', (e) => {
  stopPlaying();
  state.theta = Number(e.target.value);
  applyPose();
});
$('theta').addEventListener('change', save);

let playing = false;
let direction = 1;
let lastTime = 0;
const SPEED = 90; // degrees per second

function frame(t) {
  if (!playing) return;
  const dt = lastTime ? Math.min(0.1, (t - lastTime) / 1000) : 0;
  lastTime = t;
  const slider = $('theta');
  const lo = Number(slider.min);
  const hi = Number(slider.max);
  state.theta += direction * SPEED * dt;
  if (state.theta >= hi) {
    state.theta = hi;
    direction = -1;
  } else if (state.theta <= lo) {
    state.theta = lo;
    direction = 1;
  }
  slider.value = String(Math.round(state.theta));
  applyPose();
  requestAnimationFrame(frame);
}

function setPlayIcon() {
  const b = $('play');
  b.innerHTML = playing ? ICONS.pause : ICONS.play;
  b.setAttribute('aria-label', playing ? 'Pausar giro' : 'Animar giro');
  b.setAttribute('aria-pressed', String(playing));
}

function startPlaying() {
  if (!lastResult?.parts) return;
  playing = true;
  lastTime = 0;
  setPlayIcon();
  requestAnimationFrame(frame);
}

function stopPlaying() {
  if (!playing) return;
  playing = false;
  state.theta = Math.round(state.theta);
  setPlayIcon();
  save();
}

$('play').addEventListener('click', () => (playing ? stopPlaying() : startPlaying()));

// ---------- info panel ----------

function renderInfo(res) {
  const d = res.design;
  const P = d.params;
  const issues = d.issues.map((i) => h('li', { class: i.level }, i.text));
  const info = $('info');
  if (!res.parts) {
    info.replaceChildren(
      h('summary', {}, h('span', { class: 'title' }, 'Ajuste as medidas'), h('span', { class: 'sub' }, '')),
      h('div', { class: 'info-body' }, h('ul', { class: 'warnings' }, issues)),
    );
    info.open = true;
    info.hidden = false;
    updateInsets();
    return;
  }
  const parts = res.parts;
  const outerD = parts.base ? parts.base.max[0] - parts.base.min[0] : 2 * (d.RWall + P.outerWallThickness);
  const height = parts.base && parts.hub ? parts.hub.max[2] - parts.base.min[2] : d.H;
  const wires = P.cables.filter((c) => c.qty > 0);
  const wireCount = wires.reduce((s, c) => s + c.qty, 0);
  const screwBase = P.floorThickness + d.wallTop + P.lidThickness;
  const screwName = (dia) => (Math.abs(dia - 3.4) < 0.3 ? 'M3' : Math.abs(dia - 4.3) < 0.3 ? 'M4' : `Ø${fmt(dia)} mm`);
  const rows = [
    ['Elos', `${d.N}, todos iguais`],
    ['Giro', `${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)})`],
    ['Giro máximo', `${fmt(d.rotationMaxDeg, 0)}° com este canal`],
    ['Espaço para os fios', `${fmt(d.cavityW)} × ${fmt(d.cavityH)} mm`],
    wireCount ? ['Fios', `${wireCount} ocupando ${fmt(d.fill * 100, 0)}% do vão (até 60% é bom)`] : null,
    ['Encaixe', `pino impresso, clique ${(CLICK_FITS[P.clickFit] ?? CLICK_FITS.normal).label.toLowerCase()} (fenda ${fmt(d.interference, 2)} mm mais estreita que o pino)`],
    parts.base
      ? ['Parafusos', `4 × ${screwName(P.terminalScrewHole)} × 8 mm nas pontas; ${P.baseHoles} × ${screwName(P.baseHoleDiameter)} ≥ ${fmt(Math.ceil(screwBase + 4), 0)} mm na base; ${P.hubHoles} × ${screwName(P.hubHoleDiameter)} no cubo`]
      : ['Parafusos', `4 × ${screwName(P.terminalScrewHole)} nas pontas (furo de ${fmt(P.terminalScrewPilot, 1)} mm para rosca no plástico)`],
    ['Tamanho', `Ø${fmt(outerD, 0)} × ${fmt(height, 1)} mm`],
    ['Plástico', `${fmt(res.massG, 0)} g (100% de preenchimento)`],
  ].filter(Boolean);
  const list = h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  info.replaceChildren(
    h(
      'summary',
      {},
      h('span', { class: 'title' }, `Corrente de ${d.N} elos`),
      h('span', { class: 'sub' }, `giro de ${fmt(d.rotationDeg, 0)}°`),
    ),
    h(
      'div',
      { class: 'info-body' },
      list,
      issues.length ? h('ul', { class: 'warnings' }, issues) : null,
      h(
        'p',
        { class: 'legend' },
        'Montagem: passe os fios por dentro dos elos como contas num colar. Dobre cada elo novo para o lado que dobra mais, quase até o batente, ' +
          'e empurre no anterior até dar o clique. A corrente começa na ponta fixa (azul-claro, presa na parede) e termina na ponta do cubo.',
      ),
    ),
  );
  info.open = state.infoOpen ?? window.innerWidth >= 1200;
  info.hidden = false;
  updateInsets();
}

function updateInsets() {
  const info = $('info');
  const stage = document.querySelector('.stage');
  const toolbar = document.querySelector('.toolbar');
  const wide = stage.clientWidth >= 820;
  // on small screens the toolbar sits under the preview, not over it
  const overlaid = getComputedStyle(toolbar).position === 'absolute';
  viewer.setInsets({
    left: wide && !info.hidden ? info.offsetWidth + 14 : 0,
    bottom: overlaid ? toolbar.offsetHeight + 14 : 0,
  });
}

$('info').addEventListener('toggle', () => {
  if (lastResult?.parts) {
    state.infoOpen = $('info').open;
    save();
  }
  updateInsets();
});
window.addEventListener('resize', updateInsets);

// ---------- downloads ----------

const PART_CHOICES = [
  { value: 'clickTest', label: () => 'Teste do clique (3 elos, imprima primeiro)', generic: 'Teste do clique' },
  { value: 'link', label: (d) => `Elo (imprima ${d.N})`, generic: 'Elo' },
  { value: 'links', label: (d) => `Todos os ${d.N} elos numa mesa`, generic: 'Todos os elos numa mesa' },
  { value: 'fixedTerminal', label: () => 'Ponta fixa (na parede)', generic: 'Ponta fixa (na parede)' },
  { value: 'hubTerminal', label: () => 'Ponta do cubo', generic: 'Ponta do cubo' },
  { value: 'base', label: () => 'Base (fixa)', generic: 'Base (fixa)' },
  { value: 'hub', label: () => 'Cubo (gira)', generic: 'Cubo (gira)' },
  { value: 'lid', label: () => 'Tampa', generic: 'Tampa' },
  { value: 'assembly', label: () => 'Conjunto montado (para o CAD do robô)', generic: 'Conjunto montado' },
];

const FILE_NAMES = {
  link: (d) => `elo-x${d.N}`,
  links: (d) => `elos-${d.N}-mesa`,
  fixedTerminal: () => 'ponta-fixa',
  hubTerminal: () => 'ponta-cubo',
  base: () => 'base',
  hub: () => 'cubo',
  lid: () => 'tampa',
  assembly: () => 'conjunto-montado',
  clickTest: () => 'teste-do-clique',
};

/** Download choices for the parts this design makes (no base, hub or lid with "só corrente"). */
function choicesFor(parts) {
  return PART_CHOICES.filter((c) => !['base', 'hub', 'lid'].includes(c.value) || !parts || parts[c.value]);
}

function setDownloads(on) {
  const sel = $('part');
  const d = lastResult?.design;
  const choices = choicesFor(lastResult?.parts);
  if (!choices.some((c) => c.value === state.part)) state.part = 'link';
  sel.replaceChildren(
    ...choices.map((c) => h('option', { value: c.value, selected: c.value === state.part }, on && d ? c.label(d) : c.generic)),
  );
  // the visibility boxes of parts that are not made
  for (const key of ['base', 'hub', 'lid']) {
    const box = $(`show-${key}`);
    if (box) box.closest('label').hidden = Boolean(lastResult?.parts && !lastResult.parts[key]);
  }
  sel.disabled = !on;
  $('download').disabled = !on || busyExport;
  $('download-zip').disabled = !on || busyExport;
}

function tag(d) {
  return `${fmt(d.params.hubDiameter, 0)}x${fmt(d.params.wallDiameter, 0)}`;
}

const stepName = (d, which) => `turret-chain-${tag(d)}-${FILE_NAMES[which](d)}.step`;

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function readme(d, massG) {
  const P = d.params;
  const lines = [
    'Turret Chain Kit — corrente porta-cabos giratória para torre',
    '',
    `Cubo Ø${fmt(P.hubDiameter)} mm, parede Ø${fmt(P.wallDiameter)} mm, giro de ${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)}).`,
    `Corrente: ${d.N} elos de passo ${fmt(d.p)} mm, ${fmt(d.W)} × ${fmt(d.H)} mm. Vão para cabos ${fmt(d.cavityW)} × ${fmt(d.cavityH)} mm.`,
    '',
    'Arquivos STEP (sólidos exatos; abrem no Bambu Studio, Orca, PrusaSlicer, Fusion, Onshape, SolidWorks):',
    `  ${stepName(d, 'clickTest')}: 3 elos para testar o aperto do clique (1, 2 e 3 pontos = suave, normal, firme).`,
    `  ${stepName(d, 'link')}: um elo, já deitado de lado para imprimir. Imprima ${d.N}.`,
    `  ${stepName(d, 'links')}: os ${d.N} elos numa mesa só.`,
    '  ponta-fixa, ponta-cubo: as duas pontas da corrente, em pé sobre o bloco dos parafusos.',
    ...(d.params.partsSet === 'chain' ? [] : ['  base, cubo, tampa: em pé, como montam.']),
    `  ${stepName(d, 'assembly')}: tudo montado com a torre em 0°, para colocar no CAD do robô.`,
    '',
    'Impressão: sem suporte, peças já viradas para a mesa.',
    '  Elos: PETG (PLA serve, mas é mais quebradiço), camada de 0,12 a 0,16 mm, 3 perímetros, 20% de preenchimento.',
    '  A fenda do clique fica na vertical na mesa: com camada grossa (0,2 mm ou mais) ela sai com erro de até 0,2 mm.',
    '  Base, cubo, tampa e pontas: 0,2 mm de camada serve.',
    '  Ligue a compensação de "pé de elefante" do fatiador (0,1 a 0,15 mm): as juntas têm só 0,3 mm de folga.',
    '  Deixe os suportes DESLIGADOS: nenhuma peça precisa, e suporte dentro do clique não sai.',
    'Os elos têm o pino impresso: não precisa de pino de metal nem de filamento.',
    '',
    'Antes de tudo, imprima o teste do clique (3 elos com 1, 2 e 3 pontos em cima = suave, normal, firme).',
    `  Empurre o pino de um elo na boca de cada um. Escolha o que entrou com um clique nítido sem forçar e`,
    `  que gira solto depois. Ajuste "Aperto do clique" no site para esse valor (agora: ${(CLICK_FITS[P.clickFit] ?? CLICK_FITS.normal).label}) e baixe as peças.`,
    '',
    'Comprar / separar:',
    `  4 parafusos M3 × 8 mm para as pontas (2 na parede, 2 por dentro do cubo)`,
    ...(d.params.partsSet === 'chain'
      ? ['  Base, cubo e tampa não foram gerados: as pontas vão parafusadas no suporte que você fizer.']
      : [
          `  ${P.baseHoles} parafusos para base + tampa (furo Ø${fmt(P.baseHoleDiameter)} mm), comprimento ≥ ${fmt(Math.ceil(P.floorThickness + d.wallTop + P.lidThickness + 4), 0)} mm + chassi`,
          `  ${P.hubHoles} parafusos para o cubo (furo Ø${fmt(P.hubHoleDiameter)} mm)`,
        ]),
    ...(P.cables.some((c) => c.qty > 0)
      ? ['', 'Fios da lista:', ...P.cables.filter((c) => c.qty > 0).map((c) => `  ${c.qty} × ${c.label} (Ø${fmt(c.d, 1)} mm)`), `  Ocupam ${fmt(d.fill * 100, 0)}% do vão da corrente.`]
      : []),
    '',
    'Montagem:',
    '  1. Passe os fios por dentro dos elos, como contas num colar, todos virados para o mesmo lado.',
    '  2. Empurre o pino de um elo na boca do elo da frente (a que tem a fenda) até dar o clique.',
    '     A fenda é inclinada: dobre o elo novo para o lado que dobra mais, quase até o batente,',
    '     e empurre no sentido dele. Na ponta fixa a fenda é reta: empurre o primeiro elo reto.',
    '     Comece pela ponta fixa e termine na ponta do cubo.',
    '  3. Parafuse a ponta fixa na parede da base e a ponta do cubo no cubo (parafusos por dentro).',
    '  4. Saia com os fios pelas janelas: na parede da base e para dentro do cubo.',
    '  5. Gire o cubo até o meio do curso antes de fechar a tampa.',
    '',
    'Para soltar um elo: dobre a junta até o batente maior e puxe no sentido da fenda, ou abra os braços com uma chave de fenda pequena.',
    '',
    `Plástico estimado: ${fmt(massG, 0)} g com 100% de preenchimento.`,
  ];
  if (d.issues.length) lines.push('', 'Avisos:', ...d.issues.map((i) => `  - ${i.text}`));
  return lines.join('\r\n');
}

async function withExport(label, job) {
  if (busyExport || !lastResult?.parts) return;
  busyExport = true;
  setDownloads(true);
  const before = $('status').textContent;
  setStatus(label, 'busy');
  try {
    await job();
    setStatus(before, 'ok');
  } catch (err) {
    setStatus(`Erro ao gerar o STEP: ${err.message}`, 'error');
  } finally {
    busyExport = false;
    setDownloads(Boolean(lastResult?.parts));
  }
}

$('part').addEventListener('change', (e) => {
  state.part = e.target.value;
  save();
});

$('download').addEventListener('click', () =>
  withExport('Gerando o STEP…', async () => {
    const d = lastResult.design;
    const which = state.part;
    const [file] = await exportFiles([which]);
    saveBlob(new Blob([file.bytes], { type: 'model/step' }), stepName(d, which));
  }),
);

$('download-zip').addEventListener('click', () =>
  withExport('Gerando os STEP de todas as peças…', async () => {
    const d = lastResult.design;
    const massG = lastResult.massG;
    const got = await exportFiles(choicesFor(lastResult.parts).map((c) => c.value));
    const files = got.map((f) => ({ name: stepName(d, f.which), data: f.bytes }));
    files.push({ name: 'LEIA-ME.txt', data: readme(d, massG) });
    files.push({ name: 'parametros.json', data: JSON.stringify({ values: state.values, cables: state.cables, params: d.params }, null, 2) });
    saveBlob(new Blob([zipStore(files)], { type: 'application/zip' }), `turret-chain-${tag(d)}.zip`);
  }),
);

// ---------- toolbar ----------

for (const key of ['lid', 'base', 'hub', 'chain']) {
  $(`show-${key}`).addEventListener('change', (e) => {
    state.show[key] = e.target.checked;
    viewer.setVisible(state.show);
    applyPose();
    save();
  });
}
$('fit').addEventListener('click', () => viewer.fit());
$('reset').addEventListener('click', resetAll);

setPlayIcon();
viewer.setVisible(state.show);
setDownloads(false);
save();
render();
schedule();
