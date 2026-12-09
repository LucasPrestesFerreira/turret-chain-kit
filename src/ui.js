// Builds the settings panels from the field definitions in core/config.js.

import { GROUPS, CABLE_LIMITS, fieldMode } from './core/config.js';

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
  remove: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};

const fmt = (v, digits = 2) =>
  typeof v === 'number' ? v.toLocaleString('pt-BR', { maximumFractionDigits: digits }) : String(v);

/** Text for a resolved value, using option labels and units. */
export function displayValue(field, mode, value) {
  const m = fieldMode(field, mode);
  if (m.kind === 'options') {
    const o = m.options.find((x) => x.value === value);
    if (o) return o.label;
  }
  if (value === 0 && field.zeroLabel) return field.zeroLabel;
  return `${fmt(value)}${field.unit ? (field.unit === '°' ? '°' : ` ${field.unit}`) : ''}`;
}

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

function fieldControl(field, m, value, onValue) {
  const id = `f-${field.key}`;
  if (m.kind === 'range') {
    return numberControl({
      id,
      label: field.label,
      min: m.min,
      max: m.max,
      step: m.step,
      value,
      unit: field.unit,
      onChange: (v, commit) => onValue(field.key, v, commit),
    });
  }
  return h(
    'div',
    { class: 'segmented', role: 'radiogroup', 'aria-labelledby': `${id}-label` },
    m.options.map((o) =>
      h(
        'button',
        {
          type: 'button',
          role: 'radio',
          id: `${id}-${String(o.value).replace('.', '_')}`,
          'aria-checked': String(o.value === value),
          onclick: () => onValue(field.key, o.value, true),
        },
        o.label,
      ),
    ),
  );
}

/** One panel per group, with the fields the mode shows. */
export function renderGroups(container, { mode, params, open, onValue, onToggle }) {
  const panels = [];
  for (const group of GROUPS) {
    const rows = [];
    for (const field of group.fields) {
      const m = fieldMode(field, mode);
      if (m.kind === 'fixed') continue;
      const id = `f-${field.key}`;
      const labelEl =
        m.kind === 'range'
          ? h('label', { for: id, id: `${id}-label` }, field.label)
          : h('span', { class: 'label', id: `${id}-label` }, field.label);
      const auto = field.zeroLabel && params[field.key] === 0 ? h('span', { class: 'fixed' }, field.zeroLabel) : null;
      rows.push(
        h(
          'div',
          { class: 'field' },
          h('div', { class: 'field-head' }, labelEl, auto),
          fieldControl(field, m, params[field.key], onValue),
          field.help ? h('p', { class: 'help' }, field.help) : null,
        ),
      );
    }
    if (!rows.length) continue;
    const details = h(
      'details',
      { class: 'panel group', open: open[group.id] !== false, 'data-group': group.id },
      h('summary', {}, group.title),
      h('p', { class: 'summary' }, group.summary),
      h('div', { class: 'fields' }, rows),
    );
    details.addEventListener('toggle', () => onToggle(group.id, details.open));
    panels.push(details);
  }
  container.replaceChildren(...panels);
}

/** Editable list of the cables that go through the chain. */
export function renderCables(container, { cables, onCables }) {
  const update = (i, key, value, commit) => {
    const next = cables.map((c) => ({ ...c }));
    next[i][key] = value;
    onCables(next, commit);
  };
  const rows = cables.map((c, i) =>
    h(
      'div',
      { class: 'cable-row' },
      h('input', {
        type: 'text',
        class: 'text',
        id: `c-${i}-label`,
        value: c.label,
        maxlength: 40,
        placeholder: 'Cabo',
        'aria-label': `Nome do cabo ${i + 1}`,
        onchange: (e) => update(i, 'label', e.target.value, true),
      }),
      h('input', {
        type: 'number',
        class: 'num',
        id: `c-${i}-qty`,
        min: CABLE_LIMITS.qty[0],
        max: CABLE_LIMITS.qty[1],
        step: 1,
        value: c.qty,
        'aria-label': `Quantidade do cabo ${i + 1}`,
        onchange: (e) => update(i, 'qty', Number(e.target.value), true),
      }),
      h('span', { class: 'unit' }, '×'),
      h('input', {
        type: 'number',
        class: 'num',
        id: `c-${i}-d`,
        min: CABLE_LIMITS.d[0],
        max: CABLE_LIMITS.d[1],
        step: 0.1,
        value: c.d,
        'aria-label': `Diâmetro do cabo ${i + 1} em mm`,
        onchange: (e) => update(i, 'd', Number(e.target.value), true),
      }),
      h('span', { class: 'unit' }, 'mm'),
      h('button', {
        type: 'button',
        class: 'icon-btn',
        'aria-label': `Remover cabo ${i + 1}`,
        title: 'Remover',
        html: ICONS.remove,
        onclick: () => onCables(cables.filter((_, j) => j !== i), true),
      }),
    ),
  );
  const add = h(
    'button',
    {
      type: 'button',
      class: 'link',
      id: 'add-cable',
      disabled: cables.length >= CABLE_LIMITS.rows,
      onclick: () => onCables([...cables, { label: '', qty: 1, d: 3 }], true),
    },
    '+ Adicionar cabo',
  );
  container.replaceChildren(
    h('div', { class: 'cable-head' }, h('span', {}, 'Cabo'), h('span', {}, 'Qtd.'), h('span', {}, 'Ø externo')),
    ...rows,
    add,
    h('p', { class: 'note' }, 'Meça o diâmetro externo de cada cabo (ou do par de fios). O vão da corrente é conferido com esta lista.'),
  );
}
