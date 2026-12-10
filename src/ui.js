// Builds the settings panels from the field definitions in core/config.js.

import { GROUPS, CABLE_TYPES } from './core/config.js';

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

/** Slider + number box. onChange(value, commit). */
export function numberControl({ id, label, min, max, step, value, unit, disabled, onChange }) {
  const num = h('input', {
    type: 'number',
    class: 'num',
    id: `${id}-num`,
    min,
    max,
    step,
    value,
    disabled,
    'aria-label': `${label} (valor${unit ? ` em ${unit}` : ''})`,
    onchange: (e) => onChange(Number(e.target.value), true),
  });
  const range = h('input', {
    type: 'range',
    id,
    min,
    max,
    step,
    value,
    disabled,
    oninput: (e) => {
      num.value = e.target.value;
      onChange(Number(e.target.value), false);
    },
    onchange: (e) => onChange(Number(e.target.value), true),
  });
  return h('div', { class: 'range-row' }, range, h('div', { class: 'num-wrap' }, num, unit ? h('span', { class: 'unit' }, unit) : null));
}

function fieldControl(field, value, onValue) {
  const id = `f-${field.key}`;
  if (field.kind === 'range') {
    return numberControl({
      id,
      label: field.label,
      min: field.min,
      max: field.max,
      step: field.step,
      value,
      unit: field.unit,
      onChange: (v, commit) => onValue(field.key, v, commit),
    });
  }
  return h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': `${id}-label` },
    field.options.map((o) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          id: `${id}-${o.value}`,
          'aria-checked': String(o.value === value),
          onclick: () => onValue(field.key, o.value, true),
        },
        o.label,
      ),
    ),
  );
}

function fieldBlock(field, params, onValue) {
  const id = `f-${field.key}`;
  const labelEl =
    field.kind === 'range'
      ? h('label', { for: id, id: `${id}-label` }, field.label)
      : h('span', { class: 'label', id: `${id}-label` }, field.label);
  return h(
    'div',
    { class: 'field' },
    h('div', { class: 'field-head' }, labelEl),
    fieldControl(field, params[field.key], onValue),
    field.help ? h('p', { class: 'help' }, field.help) : null,
  );
}

/**
 * The wire list: one row per kind of wire (type, how many, diameter for "Outro").
 * onCables(list, commit) gets the whole new list.
 */
function cableList(cables, onCables) {
  const set = (i, patch, commit) => onCables(cables.map((c, k) => (k === i ? { ...c, ...patch } : c)), commit);
  const rows = cables.map((c, i) => {
    const type = h(
      'select',
      {
        class: 'select cable-type',
        id: `cable-${i}-type`,
        'aria-label': `Tipo do fio ${i + 1}`,
        onchange: (e) => set(i, { type: e.target.value }, true),
      },
      Object.entries(CABLE_TYPES).map(([value, t]) => h('option', { value, selected: value === c.type }, t.label)),
    );
    const qty = h('input', {
      type: 'number',
      class: 'num cable-qty',
      id: `cable-${i}-qty`,
      min: 0,
      max: 50,
      step: 1,
      value: c.qty,
      'aria-label': `Quantos (fio ${i + 1})`,
      onchange: (e) => set(i, { qty: Number(e.target.value) }, true),
    });
    const diameter =
      c.type === 'custom'
        ? h(
            'div',
            { class: 'num-wrap cable-d' },
            h('input', {
              type: 'number',
              class: 'num',
              id: `cable-${i}-d`,
              min: 0.5,
              max: 20,
              step: 0.1,
              value: c.d ?? CABLE_TYPES.custom.d,
              'aria-label': `Diâmetro do fio ${i + 1} em mm`,
              onchange: (e) => set(i, { d: Number(e.target.value) }, true),
            }),
            h('span', { class: 'unit' }, 'mm'),
          )
        : null;
    const remove = h(
      'button',
      { type: 'button', class: 'btn ghost cable-remove', 'aria-label': `Tirar o fio ${i + 1}`, onclick: () => onCables(cables.filter((_, k) => k !== i), true) },
      '×',
    );
    return h('div', { class: 'cable-row' }, type, h('span', { class: 'cable-times' }, '×'), qty, diameter, remove);
  });
  const add = h(
    'button',
    { type: 'button', class: 'btn ghost cable-add', id: 'cable-add', onclick: () => onCables([...cables, { type: 'servo', qty: 1 }], true) },
    '+ Adicionar fio',
  );
  return h('div', { class: 'field cables' }, rows.length ? rows : h('p', { class: 'help' }, 'Nenhum fio na lista.'), add);
}

/**
 * One panel per group with its fields. The wire list goes in the group marked
 * `cables`; the group marked `advanced` is a panel that opens on click.
 */
export function renderGroups(container, { params, onValue, cables = [], onCables, advancedOpen = false, onAdvanced }) {
  const panels = GROUPS.map((group) => {
    const body = [
      group.help ? h('p', { class: 'help group-help' }, group.help) : null,
      group.fields.map((field) => fieldBlock(field, params, onValue)),
      group.cables ? cableList(cables, onCables) : null,
    ];
    if (group.advanced) {
      const details = h(
        'details',
        { class: 'panel group advanced', 'data-group': group.id, open: advancedOpen },
        h('summary', {}, h('h2', {}, group.title)),
        ...body,
      );
      details.addEventListener('toggle', () => onAdvanced?.(details.open));
      return details;
    }
    return h('section', { class: 'panel group', 'data-group': group.id }, h('h2', {}, group.title), ...body);
  });
  container.replaceChildren(...panels);
}
