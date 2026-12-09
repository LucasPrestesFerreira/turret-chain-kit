// Builds the settings panels from the field definitions in core/config.js.

import { GROUPS } from './core/config.js';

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

/** One panel per group with its fields. */
export function renderGroups(container, { params, onValue }) {
  const panels = GROUPS.map((group) =>
    h(
      'section',
      { class: 'panel group', 'data-group': group.id },
      h('h2', {}, group.title),
      group.fields.map((field) => {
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
      }),
    ),
  );
  container.replaceChildren(...panels);
}
