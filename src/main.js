// App wiring: state, panels, generation worker, viewer, turret animation, downloads
// and the language of the page.

import { resolveParams } from './core/params.js';
import { solvePose } from './core/path.js';
import { DEG, fmt } from './core/design.js';
import { Viewer } from './viewer.js';
import { zipStore } from './zip.js';
import { h, ICONS, renderGroups } from './ui.js';
import { t, setLang, getLang, browserLang, issueText, LANGS } from './i18n.js';
import { MAX_LINKS_PLATE, screwPlan, headLabel, fitLabel, tag, stepName, readme } from './kit.js';

const STORAGE_KEY = 'turret-chain-kit:v4';
const $ = (id) => document.getElementById(id);

function defaultState() {
  return {
    version: 4,
    values: {},
    theta: 0,
    part: 'link',
    view: 'assembly',
    show: { chain: true, guides: true },
    lang: browserLang(),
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
setLang(state.lang);
const save = () => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // private mode or full storage: settings just won't persist
  }
};

// ---------- language ----------

/** Words written in index.html: data-i18n (text), data-i18n-aria-label, -title, -content. */
function applyStatic() {
  document.documentElement.lang = LANGS[getLang()].locale;
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const attr of ['aria-label', 'title', 'content']) {
    const data = `i18n${attr.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())}`;
    for (const el of document.querySelectorAll(`[data-i18n-${attr}]`)) el.setAttribute(attr, t(el.dataset[data]));
  }
  for (const key of Object.keys(LANGS)) $(`lang-${key}`).setAttribute('aria-pressed', String(key === getLang()));
  viewer.setLabel(t('page.viewer'));
}

function setLanguage(lang) {
  if (lang === getLang()) return;
  state.lang = lang;
  setLang(lang);
  save();
  applyStatic();
  render();
  if (lastResult) renderInfo(lastResult);
  setDownloads(Boolean(lastResult?.parts));
  applyView();
  setPlayIcon();
  showAngle();
  setStatus(status.key, status.vars, status.kind);
}

for (const key of Object.keys(LANGS)) $(`lang-${key}`).addEventListener('click', () => setLanguage(key));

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

/** The status line, kept as key + values so it can be worded again in another language. */
const status = { key: 'status.loading', vars: {}, kind: '' };

function setStatus(key, vars = {}, kind = '') {
  Object.assign(status, { key, vars, kind });
  const el = $('status');
  el.textContent = t(key, vars);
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
  setStatus(lastResult ? 'status.generating' : 'status.loadingCad', {}, 'busy');
  genId = ++requestId;
  worker.postMessage({ id: genId, type: 'build', request: request(), lang: getLang() });
}

const request = () => ({ values: { ...state.values } });
const exports = new Map(); // id → { resolve, reject }
let genId = 0;

/** Asks the worker for STEP files of the current design. */
function exportFiles(which) {
  const id = ++requestId;
  return new Promise((resolve, reject) => {
    exports.set(id, { resolve, reject });
    worker.postMessage({ id, type: 'export', which, request: request(), lang: getLang() });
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
    setStatus('status.error', { msg: data.error }, 'error');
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
    setStatus('status.ready', { ms: res.ms, tris }, 'ok');
  } else {
    viewer.clearAll();
    setDownloads(false);
    stopPlaying();
    applyView();
    setStatus('status.cantBuild', {}, 'error');
  }
};

worker.onerror = (e) => {
  inFlight = false;
  for (const p of exports.values()) p.reject(new Error(t('status.workerStopped')));
  exports.clear();
  setStatus('status.workerError', { msg: e.message }, 'error');
};

// ---------- turret angle: 0° (chain wrapped round the hub) to the rotation ----------

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function setupAngle(d) {
  const slider = $('theta');
  slider.min = '0';
  slider.max = String(Math.floor(d.thetaMax / DEG));
  state.theta = clamp(state.theta, 0, Number(slider.max));
  slider.value = String(Math.round(state.theta));
}

const showAngle = () => ($('theta-out').textContent = `${fmt(state.theta, 0)}°`);

function applyPose() {
  if (!lastResult?.parts) return;
  const d = lastResult.design;
  const th = clamp(state.theta * DEG, d.thetaMin, d.thetaMax);
  viewer.setPose(solvePose(d.geom, d.phiH0 + th), th);
  showAngle();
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
  b.setAttribute('aria-label', t(playing ? 'bar.pause' : 'bar.play'));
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
  button.textContent = t(link ? 'bar.viewChain' : 'bar.viewLink');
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

// ---------- info panel ----------

function renderInfo(res) {
  const d = res.design;
  const issues = d.issues.map((i) => h('li', { class: i.level }, issueText(i)));
  const info = $('info');
  if (!res.parts) {
    info.replaceChildren(
      h('summary', {}, h('span', { class: 'title' }, t('info.adjust')), h('span', { class: 'sub' }, '')),
      h('div', { class: 'info-body' }, h('ul', { class: 'warnings' }, issues)),
    );
    info.open = true;
    info.hidden = false;
    updateInsets();
    return;
  }
  const plan = screwPlan(d);
  const key = d.seat.screw.key;
  const head = headLabel(d);
  const screws =
    plan.fixed === plan.hub
      ? t('info.screws.same', { total: 2 * plan.count, count: plan.count, key, len: plan.fixed, head })
      : t('info.screws.diff', { count: plan.count, key, fixed: plan.fixed, hub: plan.hub, head });
  const rows = [
    [t('info.links'), t('info.links.v', { n: d.N, p: d.p })],
    [t('info.turn'), t('info.turn.v', { rot: d.thetaMax / DEG })],
    [t('info.hub'), t('info.hub.v', { d: 2 * d.rHub })],
    [t('info.wall'), t('info.wall.v', { d: 2 * d.RWall })],
    [t('info.chain'), t('info.chain.v', { h: d.H, w: d.W })],
    [t('info.space'), t('info.space.v', { h: d.cavityH, w: d.cavityW, n: d.separators.length, level: d.levelH })],
    [t('info.click'), t('info.click.v', { pin: 2 * d.pinR, fit: fitLabel(d) })],
    [t('info.screws'), screws],
    [t('info.plastic'), t('info.plastic.v', { g: res.massG })],
  ];
  const list = h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
  info.replaceChildren(
    h('summary', {}, h('span', { class: 'title' }, t('info.title', { n: d.N })), h('span', { class: 'sub' }, t('info.sub', { rot: d.thetaMax / DEG }))),
    h(
      'div',
      { class: 'info-body' },
      list,
      issues.length ? h('ul', { class: 'warnings' }, issues) : null,
      h('p', { class: 'legend' }, t('info.legend', { thread: plan.thread })),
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

/** Download choices: label with the design (d) or without it (generic), in the page's language. */
const PART_CHOICES = [
  { value: 'clickTest', label: () => t('dl.clickTest'), generic: () => t('dl.clickTest.short') },
  { value: 'link', label: (d) => t('dl.link', { n: d.N }), generic: () => t('dl.link.short') },
  { value: 'links', label: (d) => t('dl.links', { n: d.N }), generic: () => t('dl.links.short'), fits: (d) => d.N <= MAX_LINKS_PLATE },
  { value: 'fixedTerminal', label: () => t('dl.fixed'), generic: () => t('dl.fixed') },
  { value: 'hubTerminal', label: () => t('dl.hub'), generic: () => t('dl.hub') },
  { value: 'assembly', label: () => t('dl.assembly'), generic: () => t('dl.assembly.short') },
];

const choicesFor = (d) => PART_CHOICES.filter((c) => !c.fits || !d || c.fits(d));

function setDownloads(on) {
  const sel = $('part');
  const d = on ? lastResult?.design : null;
  const choices = choicesFor(d);
  if (!choices.some((c) => c.value === state.part)) state.part = 'link';
  sel.replaceChildren(...choices.map((c) => h('option', { value: c.value, selected: c.value === state.part }, d ? c.label(d) : c.generic())));
  sel.disabled = !on;
  $('download').disabled = !on || busyExport;
  $('download-zip').disabled = !on || busyExport;
}


function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function withExport(label, job) {
  if (busyExport || !lastResult?.parts) return;
  busyExport = true;
  setDownloads(true);
  const before = { ...status };
  setStatus(label, {}, 'busy');
  try {
    await job();
    setStatus(before.key, before.vars, 'ok');
  } catch (err) {
    setStatus('status.stepError', { msg: err.message }, 'error');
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
  withExport('status.stepOne', async () => {
    const d = lastResult.design;
    const which = state.part;
    const [file] = await exportFiles([which]);
    saveBlob(new Blob([file.bytes], { type: 'model/step' }), stepName(d, which));
  }),
);

$('download-zip').addEventListener('click', () =>
  withExport('status.stepAll', async () => {
    const d = lastResult.design;
    const massG = lastResult.massG;
    const got = await exportFiles(choicesFor(d).map((c) => c.value));
    const files = got.map((f) => ({ name: stepName(d, f.which), data: f.bytes }));
    files.push({ name: t('file.readme'), data: readme(d, massG) });
    const { limits, notes, ...params } = d.params;
    files.push({ name: t('file.params'), data: JSON.stringify({ values: state.values, params }, null, 2) });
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

applyStatic();
setStatus('status.loading');
setPlayIcon();
viewer.setVisible(state.show);
applyView();
setDownloads(false);
save();
render();
schedule();
