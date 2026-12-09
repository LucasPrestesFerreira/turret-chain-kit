// App wiring: state, panels, generation worker, viewer, turret animation and downloads.

import { MODES, MODE_LABELS, DEFAULT_CABLES } from './core/config.js';
import { resolveParams } from './core/params.js';
import { solvePose } from './core/path.js';
import { DEG, fmt } from './core/design.js';
import { printOffsetZ, solidMass } from './geometry/build.js';
import { Viewer } from './viewer.js';
import { meshesToBinarySTL } from './stl.js';
import { zipStore } from './zip.js';
import { h, ICONS, renderGroups, renderCables } from './ui.js';

const STORAGE_KEY = 'turret-chain-kit:v1';
const $ = (id) => document.getElementById(id);

function defaultState() {
  return {
    version: 1,
    mode: 'iniciante',
    values: {},
    cables: structuredClone(DEFAULT_CABLES),
    theta: 0,
    part: 'linkA',
    open: {},
    show: { lid: false, base: true, hub: true, chain: true },
  };
}

function loadState() {
  const base = defaultState();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!saved || saved.version !== 1) return base;
    return {
      ...base,
      ...saved,
      values: { ...saved.values },
      cables: Array.isArray(saved.cables) ? saved.cables : base.cables,
      open: { ...saved.open },
      show: { ...base.show, ...saved.show },
      mode: MODES.includes(saved.mode) ? saved.mode : base.mode,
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

function renderModeSwitch() {
  $('mode-switch').replaceChildren(
    ...MODES.map((m) =>
      h(
        'button',
        { type: 'button', role: 'radio', 'aria-checked': String(state.mode === m), onclick: () => setMode(m) },
        MODE_LABELS[m],
      ),
    ),
  );
}

const currentParams = () => resolveParams(state.mode, state.values, state.cables);

function render() {
  const focusId = document.activeElement?.id;
  renderModeSwitch();
  renderGroups($('groups'), {
    mode: state.mode,
    params: currentParams(),
    open: state.open,
    onValue: setValue,
    onToggle: (id, open) => {
      state.open[id] = open;
      save();
    },
  });
  renderCables($('cables'), { cables: state.cables, onCables: setCables });
  for (const key of Object.keys(state.show)) {
    const el = $(`show-${key}`);
    if (el) el.checked = state.show[key];
  }
  if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
}

// ---------- state changes ----------

function setMode(mode) {
  state.mode = mode;
  save();
  render();
  schedule();
}

function setValue(key, value, commit) {
  state.values[key] = value;
  save();
  schedule();
  if (commit) render();
}

function setCables(cables, commit) {
  state.cables = cables;
  save();
  schedule();
  if (commit) render();
}

function resetAll() {
  state.values = {};
  state.cables = structuredClone(DEFAULT_CABLES);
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
  setStatus('Gerando…', 'busy');
  worker.postMessage({ id: ++requestId, request: { mode: state.mode, values: state.values, cables: state.cables } });
}

worker.onmessage = ({ data }) => {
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
  const outerD = parts.base.max[0] - parts.base.min[0];
  const height = parts.hub.max[2] - parts.base.min[2];
  const screwBase = P.floorThickness + d.wallTop + P.lidThickness;
  const screwName = (dia) => (Math.abs(dia - 3.4) < 0.3 ? 'M3' : Math.abs(dia - 4.3) < 0.3 ? 'M4' : `Ø${fmt(dia)} mm`);
  const pinName = Math.abs(P.pinDiameter - 1.75) < 0.01 ? 'filamento 1,75 mm' : `Ø${fmt(P.pinDiameter, 2)} mm`;
  const rows = [
    ['Elos', `${d.N} (${d.nA} A + ${d.nB} B)`],
    ['Giro', `${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)})`],
    ['Giro máximo', `${fmt(d.rotationMaxDeg, 0)}° com este canal`],
    ['Curva em U', `raio ${fmt(d.RU)} mm`],
    ['Batentes', `${fmt(d.alphaL / DEG, 1)}° (curva em U) e ${fmt(d.alphaR / DEG, 1)}° (cubo)`],
    ['Vão para cabos', `${fmt(d.cavityW)} × ${fmt(d.cavityH)} mm (${fmt(d.fill * 100, 0)}% ocupado)`],
    ['Pinos', `${d.pins.count} × ${pinName}: ${d.pins.count - 1} com ${fmt(d.pins.linkLength)} mm e 1 com ${fmt(d.pins.fixedLength)} mm`],
    ['Parafusos', `${P.baseHoles} × ${screwName(P.baseHoleDiameter)} ≥ ${fmt(Math.ceil(screwBase + 4), 0)} mm na base; ${P.hubHoles} × ${screwName(P.hubHoleDiameter)} no cubo`],
    ['Furo livre do cubo', `Ø${fmt(d.hubFreeD, 0)} mm`],
    ['Tamanho', `Ø${fmt(outerD, 0)} × ${fmt(height, 1)} mm`],
    ['Plástico', `${fmt(solidMass(d, parts), 0)} g (100% de preenchimento)`],
  ];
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
        'Montagem: A, B, A, B… começando e terminando num elo A (laranja). O pino atravessa as duas chapas; derreta as pontas com o ferro de solda.',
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
  { value: 'linkA', label: (d) => `Elo A (imprima ${d.nA})` },
  { value: 'linkB', label: (d) => `Elo B (imprima ${d.nB})` },
  { value: 'links', label: (d) => `Todos os ${d.N} elos numa mesa` },
  { value: 'base', label: () => 'Base (fixa)' },
  { value: 'hub', label: () => 'Cubo (gira)' },
  { value: 'lid', label: () => 'Tampa' },
];

function setDownloads(on) {
  const sel = $('part');
  const d = lastResult?.design;
  const generic = { linkA: 'Elo A', linkB: 'Elo B', links: 'Todos os elos numa mesa', base: 'Base (fixa)', hub: 'Cubo (gira)', lid: 'Tampa' };
  sel.replaceChildren(
    ...PART_CHOICES.map((c) => h('option', { value: c.value, selected: c.value === state.part }, on && d ? c.label(d) : generic[c.value])),
  );
  sel.disabled = !on;
  $('download').disabled = !on;
  $('download-zip').disabled = !on;
}

function tag(d) {
  return `${fmt(d.params.hubDiameter, 0)}x${fmt(d.params.wallDiameter, 0)}`;
}

/** Every link laid out on one bed, in print orientation. */
function linksLayout(d, parts) {
  const dx = d.p + 2 * d.tongueR + 3;
  const dy = d.W + 3;
  const cols = Math.max(1, Math.ceil(Math.sqrt((d.N * dy) / dx)));
  const rows = Math.ceil(d.N / cols);
  const items = [];
  for (let i = 0; i < d.N; i++) {
    const kind = i % 2 === 0 ? 'linkA' : 'linkB';
    const c = i % cols;
    const r = Math.floor(i / cols);
    items.push({
      positions: parts[kind].positions,
      indices: parts[kind].indices,
      offset: [c * dx - (cols * dx) / 2 + d.tongueR, r * dy - (rows * dy) / 2 + d.W / 2, printOffsetZ(d, kind)],
    });
  }
  return items;
}

function stlFor(choice) {
  const { design: d, parts } = lastResult;
  const t = tag(d);
  if (choice === 'links') {
    return { name: `turret-chain-${t}-elos-${d.N}-mesa.stl`, buffer: meshesToBinarySTL(linksLayout(d, parts), `Turret Chain Kit ${d.N} elos`) };
  }
  const names = {
    linkA: `elo-A-x${d.nA}`,
    linkB: `elo-B-x${d.nB}`,
    base: 'base',
    hub: 'cubo',
    lid: 'tampa',
  };
  const part = parts[choice];
  const name = `turret-chain-${t}-${names[choice]}.stl`;
  const buffer = meshesToBinarySTL([{ positions: part.positions, indices: part.indices, offset: [0, 0, printOffsetZ(d, choice)] }], `Turret Chain Kit ${name}`);
  return { name, buffer };
}

function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function readme(d, parts) {
  const P = d.params;
  const lines = [
    'Turret Chain Kit — corrente porta-cabos giratória para torre',
    '',
    `Cubo Ø${fmt(P.hubDiameter)} mm, parede Ø${fmt(P.wallDiameter)} mm, giro de ${fmt(d.rotationDeg, 0)}° (${signed(d.thetaMin / DEG)} a ${signed(d.thetaMax / DEG)}).`,
    `Corrente: ${d.N} elos de passo ${fmt(d.p)} mm, ${fmt(d.W)} × ${fmt(d.H)} mm. Vão para cabos ${fmt(d.cavityW)} × ${fmt(d.cavityH)} mm.`,
    '',
    'Imprimir (já orientados para a mesa, sem suporte):',
    `  ${d.nA} × elo A`,
    `  ${d.nB} × elo B`,
    '  1 × base, 1 × cubo, 1 × tampa',
    '',
    'Comprar / separar:',
    `  ${d.pins.count} pinos Ø${fmt(P.pinDiameter, 2)} mm: ${d.pins.count - 1} com ${fmt(d.pins.linkLength)} mm e 1 com ${fmt(d.pins.fixedLength)} mm (corte com ~1 mm a mais e derreta as pontas)`,
    `  ${P.baseHoles} parafusos para base + tampa (furo Ø${fmt(P.baseHoleDiameter)} mm), comprimento ≥ ${fmt(Math.ceil(P.floorThickness + d.wallTop + P.lidThickness + 4), 0)} mm + chassi`,
    `  ${P.hubHoles} parafusos para o cubo (furo Ø${fmt(P.hubHoleDiameter)} mm)`,
    '',
    'Montagem:',
    '  1. Ligue os elos na ordem A, B, A, B… A chapa do A fica por cima da do B na junta.',
    '  2. Prenda o primeiro elo (A) na âncora da base e o último (A) na âncora do cubo.',
    '  3. Passe os cabos por cima, entre as abas, e saia pelas janelas das âncoras.',
    '  4. Gire o cubo até o meio do curso (θ = 0) antes de fechar a tampa.',
    '',
    `Plástico estimado: ${fmt(solidMass(d, parts), 0)} g com 100% de preenchimento.`,
  ];
  if (d.issues.length) lines.push('', 'Avisos:', ...d.issues.map((i) => `  - ${i.text}`));
  return lines.join('\r\n');
}

$('part').addEventListener('change', (e) => {
  state.part = e.target.value;
  save();
});

$('download').addEventListener('click', () => {
  if (!lastResult?.parts) return;
  const { name, buffer } = stlFor(state.part);
  saveBlob(new Blob([buffer], { type: 'model/stl' }), name);
});

$('download-zip').addEventListener('click', () => {
  if (!lastResult?.parts) return;
  const files = PART_CHOICES.map((c) => {
    const { name, buffer } = stlFor(c.value);
    return { name, data: new Uint8Array(buffer) };
  });
  const d = lastResult.design;
  files.push({ name: 'LEIA-ME.txt', data: readme(d, lastResult.parts) });
  files.push({ name: 'parametros.json', data: JSON.stringify({ mode: state.mode, params: d.params }, null, 2) });
  saveBlob(new Blob([zipStore(files)], { type: 'application/zip' }), `turret-chain-${tag(d)}.zip`);
});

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
