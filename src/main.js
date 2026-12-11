// App wiring: state, panels, generation worker, viewer, turret animation and downloads.

import { resolveParams } from './core/params.js';
import { solvePose } from './core/path.js';
import { DEG, fmt } from './core/design.js';
import { CLICK_FITS, SCREW_HEADS, SCREW_LENGTHS } from './core/config.js';
import { Viewer } from './viewer.js';
import { zipStore } from './zip.js';
import { h, ICONS, renderGroups } from './ui.js';

const STORAGE_KEY = 'turret-chain-kit:v4';
const MAX_LINKS_PLATE = 100; // same as geometry/build.js (not imported: it pulls in the CAD code)
const $ = (id) => document.getElementById(id);

function defaultState() {
  return {
    version: 4,
    values: {},
    theta: 0,
    part: 'link',
    view: 'assembly',
    show: { chain: true, guides: true },
  };
}

function loadState() {
  const base = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || saved.version !== 4) return base;
    return { ...base, ...saved, values: { ...saved.values }, show: { ...base.show, ...saved.show } };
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

const currentParams = () => resolveParams(state.values);

function render() {
  const focusId = document.activeElement?.id;
  renderGroups($('groups'), { params: currentParams(), onValue: setValue });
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

function resetAll() {
  state.values = {};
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

const request = () => ({ values: { ...state.values } });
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
    applyView();
    setDownloads(true);
    const tris = Object.values(res.parts).reduce((s, p) => s + p.triangles, 0);
    setStatus(`Pronto em ${res.ms} ms · ${tris.toLocaleString('pt-BR')} triângulos`, 'ok');
  } else {
    viewer.clearAll();
    setDownloads(false);
    stopPlaying();
    applyView();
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
  if (!lastResult?.parts || state.view !== 'assembly') return;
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

// ---------- whole chain or one link ----------

function applyView() {
  const link = state.view === 'link';
  viewer.setMode(link ? 'link' : 'assembly');
  const button = $('view-link');
  button.setAttribute('aria-pressed', String(link));
  button.textContent = link ? 'Ver a corrente' : 'Ver um elo';
  const ready = Boolean(lastResult?.parts);
  button.disabled = !ready;
  $('theta').disabled = !ready || link;
  $('play').disabled = !ready || link;
  document.querySelector('.checks').hidden = link;
  if (link) stopPlaying();
}

$('view-link').addEventListener('click', () => {
  state.view = state.view === 'link' ? 'assembly' : 'link';
  save();
  applyView();
});

// ---------- screws ----------

/** Shortest standard screw for each end: through the end, plus 2× its diameter of thread in your part. */
function screwPlan(d) {
  const { seat } = d;
  const under = seat.head === 'socket' ? seat.depth : 0; // a flat head's length counts the head
  const thread = 2 * seat.screw.d;
  const need = (thick) => thick - under + thread;
  const std = (len) => SCREW_LENGTHS.find((l) => l >= len - 0.01) ?? Math.ceil(len);
  const fixed = need(d.W + d.radialClear);
  const hub = need(d.Ri + d.hw - d.rHub);
  return { thread, fixed: std(fixed), hub: std(hub) };
}

const headLabel = (d) => SCREW_HEADS[d.seat.head].long;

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
  const plan = screwPlan(d);
  const fit = (CLICK_FITS[P.clickFit] ?? CLICK_FITS.normal).label.toLowerCase();
  const screws =
    plan.fixed === plan.hub
      ? `4 × ${d.seat.screw.key} × ${plan.fixed} mm`
      : `2 × ${d.seat.screw.key} × ${plan.fixed} mm na parede e 2 × ${d.seat.screw.key} × ${plan.hub} mm no cubo`;
  const rows = [
    ['Elos', `${d.N}, todos iguais, passo de ${fmt(d.p)} mm`],
    ['Giro', `${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)})`],
    ['Cubo', `Ø${fmt(2 * d.rHub)} mm (diâmetro interno)`],
    ['Parede', `Ø${fmt(2 * d.RWall)} mm por dentro`],
    ['Corrente', `${fmt(d.H)} × ${fmt(d.W)} mm por fora (altura × largura)`],
    ['Para os fios', `${fmt(d.cavityH)} × ${fmt(d.cavityW)} mm`],
    ['Encaixe', `pino impresso de Ø${fmt(2 * d.pinR)} mm, clique ${fit}`],
    ['Parafusos', `${screws}, ${headLabel(d)}`],
    ['Plástico', `${fmt(res.massG, 0)} g (100% de preenchimento)`],
  ];
  const list = h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  info.replaceChildren(
    h('summary', {}, h('span', { class: 'title' }, `Corrente de ${d.N} elos`), h('span', { class: 'sub' }, `giro de ${fmt(d.rotationDeg, 0)}°`)),
    h(
      'div',
      { class: 'info-body' },
      list,
      issues.length ? h('ul', { class: 'warnings' }, issues) : null,
      h(
        'p',
        { class: 'legend' },
        'A ponta fixa (azul) vai parafusada na parede; a ponta do cubo, no cubo, que gira com a torre. ' +
          'Cubo e parede aparecem transparentes: são a sua peça. Os parafusos entram por dentro do canal, ' +
          `com ${fmt(plan.thread, 0)} mm de rosca na sua peça.`,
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
  { value: 'links', label: (d) => `Todos os ${d.N} elos lado a lado`, generic: 'Todos os elos lado a lado', fits: (d) => d.N <= MAX_LINKS_PLATE },
  { value: 'fixedTerminal', label: () => 'Ponta fixa (na parede)', generic: 'Ponta fixa (na parede)' },
  { value: 'hubTerminal', label: () => 'Ponta do cubo', generic: 'Ponta do cubo' },
  { value: 'assembly', label: () => 'Conjunto montado (para o CAD)', generic: 'Conjunto montado' },
];

const FILE_NAMES = {
  link: (d) => `elo-x${d.N}`,
  links: (d) => `elos-${d.N}-lado-a-lado`,
  fixedTerminal: () => 'ponta-fixa',
  hubTerminal: () => 'ponta-cubo',
  assembly: () => 'conjunto-montado',
  clickTest: () => 'teste-do-clique',
};

const choicesFor = (d) => PART_CHOICES.filter((c) => !c.fits || !d || c.fits(d));

function setDownloads(on) {
  const sel = $('part');
  const d = on ? lastResult?.design : null;
  const choices = choicesFor(d);
  if (!choices.some((c) => c.value === state.part)) state.part = 'link';
  sel.replaceChildren(...choices.map((c) => h('option', { value: c.value, selected: c.value === state.part }, d ? c.label(d) : c.generic)));
  sel.disabled = !on;
  $('download').disabled = !on || busyExport;
  $('download-zip').disabled = !on || busyExport;
}

const num = (v) => String(v).replace('.', ',');
const tag = (d) => `d${num(d.params.innerDiameter)}-r${num(d.params.bendRadius)}-${num(d.params.innerHeight)}x${num(d.params.innerWidth)}`;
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
  const plan = screwPlan(d);
  const s = d.seat.screw.key;
  const lines = [
    'Turret Chain Kit — corrente porta-cabos giratória para torres',
    '',
    `Cubo Ø${fmt(2 * d.rHub)} mm, parede Ø${fmt(2 * d.RWall)} mm por dentro, raio de curvatura ${fmt(P.bendRadius)} mm.`,
    `Giro de ${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)} a partir do meio).`,
    `Corrente: ${d.N} elos de passo ${fmt(d.p)} mm, ${fmt(d.H)} × ${fmt(d.W)} mm por fora (altura × largura),`,
    `${fmt(d.cavityH)} × ${fmt(d.cavityW)} mm por dentro, paredes de ${fmt(P.wallThickness)} mm.`,
    '',
    'Arquivos STEP (sólidos exatos; abrem no Bambu Studio, Orca, PrusaSlicer, Fusion, Onshape, SolidWorks):',
    `  ${stepName(d, 'clickTest')}: 3 elos para testar o aperto do clique (1, 2 e 3 pontos = suave, normal, firme).`,
    `  ${stepName(d, 'link')}: um elo, já deitado de lado para imprimir. Imprima ${d.N}.`,
    ...(d.N <= MAX_LINKS_PLATE ? [`  ${stepName(d, 'links')}: os ${d.N} elos lado a lado.`] : []),
    '  ponta-fixa, ponta-cubo: as duas pontas da corrente, em pé sobre o bloco dos parafusos.',
    `  ${stepName(d, 'assembly')}: tudo montado com a torre no meio do giro, para colocar no seu CAD.`,
    '',
    'O que você faz na sua peça:',
    `  Cubo de Ø${fmt(2 * d.rHub)} mm, que gira com a torre, e parede de Ø${fmt(2 * d.RWall)} mm por dentro, fixa,`,
    `  com pelo menos ${fmt(Math.ceil(d.H + 1), 0)} mm de altura e um fundo plano onde a corrente desliza.`,
    `  Dois furos para ${s} na parede e dois no cubo (veja o conjunto montado), com ${fmt(plan.thread, 0)} mm de rosca`,
    '  ou porca. A saída dos fios: uma abertura na parede e outra no cubo, em frente às janelas das pontas.',
    '',
    'Impressão: sem suporte, peças já viradas para a mesa.',
    '  Elos: PETG (PLA serve, mas é mais quebradiço), camada de 0,12 a 0,16 mm, 3 perímetros, 20% de preenchimento.',
    '  Pontas: 0,2 mm de camada serve, 4 perímetros.',
    '  Ligue a compensação de "pé de elefante" do fatiador (0,1 a 0,15 mm).',
    '  Deixe os suportes DESLIGADOS: nenhuma peça precisa, e suporte dentro do clique não sai.',
    'Os elos têm o pino impresso: não precisa de pino de metal nem de filamento.',
    '',
    'Antes de tudo, imprima o teste do clique (3 elos com 1, 2 e 3 pontos em cima = suave, normal, firme).',
    '  Empurre o pino de um elo na boca de cada um. Escolha o que entrou com um clique nítido sem forçar e',
    `  que gira solto depois. Ajuste "Aperto do clique" no site para esse valor (agora: ${(CLICK_FITS[P.clickFit] ?? CLICK_FITS.normal).label}) e baixe as peças.`,
    '',
    'Comprar / separar:',
    plan.fixed === plan.hub
      ? `  4 parafusos ${s} × ${plan.fixed} mm, ${headLabel(d)}: 2 na parede, 2 no cubo.`
      : `  2 parafusos ${s} × ${plan.fixed} mm (parede) e 2 × ${plan.hub} mm (cubo), ${headLabel(d)}.`,
    `  O comprimento conta ${fmt(plan.thread, 0)} mm de rosca na sua peça; ajuste à espessura dela.`,
    '',
    'Montagem:',
    '  1. Passe os fios por dentro dos elos, como contas num colar, todos virados para o mesmo lado.',
    '  2. Empurre o pino de um elo na boca do elo da frente (a que tem a fenda) até dar o clique.',
    '     A fenda é inclinada: dobre o elo novo para o lado que dobra mais, até o batente, e',
    '     empurre o pino na direção da fenda. Comece pela ponta fixa ANTES de parafusá-la: o',
    '     primeiro elo entra nela dobrado para o lado da parede, empurrado na direção da fenda.',
    '     Termine na ponta do cubo.',
    '  3. Parafuse as pontas por dentro do canal: a fixa na parede, a do cubo no cubo.',
    '  4. Saia com os fios pelas janelas: na parede e para dentro do cubo.',
    '  5. Limite o giro da torre à faixa acima.',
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
    const got = await exportFiles(choicesFor(d).map((c) => c.value));
    const files = got.map((f) => ({ name: stepName(d, f.which), data: f.bytes }));
    files.push({ name: 'LEIA-ME.txt', data: readme(d, massG) });
    const { limits, notes, ...params } = d.params;
    files.push({ name: 'parametros.json', data: JSON.stringify({ values: state.values, params }, null, 2) });
    saveBlob(new Blob([zipStore(files)], { type: 'application/zip' }), `turret-chain-${tag(d)}.zip`);
  }),
);

// ---------- toolbar ----------

for (const key of ['chain', 'guides']) {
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
applyView();
setDownloads(false);
save();
render();
schedule();
