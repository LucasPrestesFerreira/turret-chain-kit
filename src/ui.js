// Builds the settings panels from the field definitions in core/config.js. The range
// of each value comes with the parameters (core/limits.js): sliders and number boxes
// only offer what can be built, and a note says when a value had to be moved. Words
// come from i18n.js, in the language of the page.

import { GROUPS, SCREWS } from './core/config.js';
import { fmt } from './core/format.js';
import { t, hasText, getLang } from './i18n.js';

const label = (key) => t(`field.${key}`);
const help = (key) => (hasText(getLang(), `field.${key}.help`) ? t(`field.${key}.help`) : null);

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v === null || v === undefined) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children.flat()) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export const ICONS = {
  play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><rect x="6.5" y="5.5" width="4" height="13" rx="1"/><rect x="13.5" y="5.5" width="4" height="13" rx="1"/></svg>',
};

// ---------- sliders: linear, or logarithmic for values from small to industrial ----------

const SLIDER_STEPS = 1000;

function toSlider(v, min, max, log) {
  if (!(max > min)) return 0;
  const f = log ? Math.log(v / min) / Math.log(max / min) : (v - min) / (max - min);
  return Math.round(Math.min(1, Math.max(0, f)) * SLIDER_STEPS);
}

function fromSlider(s, min, max, log, step) {
  const f = s / SLIDER_STEPS;
  const v = log ? min * (max / min) ** f : min + f * (max - min);
  return Math.min(max, Math.max(min, Number((Math.round(v / step) * step).toFixed(6))));
}

/** Slider + number box. onChange(value, commit): commit is false while dragging. */
export function numberControl({ id, label, min, max, step, value, unit, log = false, onChange }) {
  const num = h('input', {
    type: 'number',
    class: 'num',
    id: `${id}-num`,
    min,
    max,
    step,
    value,
    'aria-label': t('ui.value', { label, unit }),
    onchange: (e) => onChange(Number(e.target.value), true),
  });
  const range = h('input', {
    type: 'range',
    id,
    min: 0,
    max: SLIDER_STEPS,
    step: 1,
    value: toSlider(value, min, max, log),
    'aria-valuetext': `${fmt(value, 2)}${unit ? ` ${unit}` : ''}`,
    oninput: (e) => {
      const v = fromSlider(Number(e.target.value), min, max, log, step);
      num.value = v;
      e.target.setAttribute('aria-valuetext', `${fmt(v, 2)}${unit ? ` ${unit}` : ''}`);
      onChange(v, false);
    },
    onchange: (e) => onChange(fromSlider(Number(e.target.value), min, max, log, step), true),
  });
  return h('div', { class: 'range-row' }, range, h('div', { class: 'num-wrap' }, num, unit ? h('span', { class: 'unit' }, unit) : null));
}

const rangeText = (lim, unit, d = 1) => t('ui.range', { min: lim.min, max: lim.max, unit, d });

/** A note from limits.js ({ code, vars }) on why a value was moved. */
function note(n) {
  return n ? h('p', { class: 'note', role: 'status' }, t(`note.${n.code}`, n.vars)) : null;
}

function rangeField(field, params, onValue) {
  const id = `f-${field.key}`;
  const lim = params.limits[field.key];
  return h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { for: id, id: `${id}-label` }, label(field.key))),
    numberControl({
      id,
      label: label(field.key),
      min: lim.min,
      max: lim.max,
      step: field.step,
      value: params[field.key],
      unit: field.unit,
      log: field.scale === 'log',
      onChange: (v, commit) => onValue(field.key, v, commit),
    }),
    h('p', { class: 'range-hint', id: `${id}-range` }, rangeText(lim, field.unit, field.step < 1 ? 1 : 0)),
    note(params.notes[field.key]),
    help(field.key) ? h('p', { class: 'help' }, help(field.key)) : null,
  );
}

/** Height × width: two number boxes, each with its own range. */
function sizeField(field, params, onValue) {
  const box = (part) => {
    const lim = params.limits[part.key];
    return h(
      'label',
      { class: 'size-box', for: `f-${part.key}` },
      h('span', { class: 'size-label' }, label(part.key)),
      h('input', {
        type: 'number',
        class: 'num',
        id: `f-${part.key}`,
        min: lim.min,
        max: lim.max,
        step: part.step,
        value: params[part.key],
        onchange: (e) => onValue(part.key, Number(e.target.value), true),
      }),
    );
  };
  const [height, width] = field.parts;
  const lh = params.limits[height.key];
  const lw = params.limits[width.key];
  return h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'label', id: `f-${field.key}-label` }, label(field.key))),
    h('div', { class: 'size-row', role: 'group', 'aria-labelledby': `f-${field.key}-label` }, box(height), h('span', { class: 'size-times', 'aria-hidden': 'true' }, '×'), box(width), h('span', { class: 'unit' }, field.unit)),
    h('p', { class: 'range-hint' }, t('ui.size', { hmin: lh.min, hmax: lh.max, wmin: lw.min, wmax: lw.max })),
    note(params.notes[height.key]),
    note(params.notes[width.key]),
    help(field.key) ? h('p', { class: 'help' }, help(field.key)) : null,
  );
}

/** One of a few values; those limits.js marks as not ok are greyed out. */
function optionsField(field, params, onValue) {
  const id = `f-${field.key}`;
  const value = params[field.key];
  const lim = params.limits[field.key];
  const ok = (v) => !lim?.options || lim.options.some((o) => o.value === v && o.ok);
  const levels = field.key === 'separators' && value > 0 ? t('ui.levels', { n: value, h: lim.level }) : '';
  return h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('span', { class: 'label', id: `${id}-label` }, label(field.key))),
    h(
      'div',
      { class: 'segmented', role: 'radiogroup', 'aria-labelledby': `${id}-label` },
      field.options.map((v) =>
        h(
          'button',
          { type: 'button', role: 'radio', id: `${id}-${v}`, 'aria-checked': String(v === value), disabled: !ok(v), onclick: () => onValue(field.key, v, true) },
          t(`opt.${field.key}.${v}`),
        ),
      ),
    ),
    levels ? h('p', { class: 'range-hint' }, levels) : null,
    note(params.notes[field.key]),
    help(field.key) ? h('p', { class: 'help' }, help(field.key)) : null,
  );
}

/** Screw size: a list where the sizes that do not suit this chain are greyed out. */
function screwField(field, params, onValue) {
  const id = `f-${field.key}`;
  const status = Object.fromEntries(params.limits.screw.options.map((o) => [o.key, o]));
  return h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, h('label', { for: id, id: `${id}-label` }, label(field.key))),
    h(
      'select',
      { class: 'select', id, onchange: (e) => onValue(field.key, e.target.value, true) },
      SCREWS.map((s) => {
        const st = status[s.key];
        return h('option', { value: s.key, selected: s.key === params.screw, disabled: !st.ok }, st.ok ? s.key : `${s.key} (${t(`screw.${st.why}`)})`);
      }),
    ),
    note(params.notes.screw),
    help(field.key) ? h('p', { class: 'help' }, help(field.key)) : null,
  );
}

const FIELD_KINDS = { range: rangeField, size: sizeField, options: optionsField, screw: screwField };

/** One panel per group with its fields. */
export function renderGroups(container, { params, onValue }) {
  const panels = GROUPS.map((group) =>
    h(
      'section',
      { class: 'panel group', 'data-group': group.id },
      h('h2', {}, t(`group.${group.id}`)),
      hasText(getLang(), `group.${group.id}.help`) ? h('p', { class: 'help group-help' }, t(`group.${group.id}.help`)) : null,
      group.fields.map((field) => FIELD_KINDS[field.kind](field, params, onValue)),
    ),
  );
  container.replaceChildren(...panels);
}
