// Turns what the user picked (possibly stale or out of range) into the complete,
// valid parameter set for a mode.

import { FIELDS, CABLE_LIMITS, DEFAULT_CABLES, fieldMode } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

/** Snaps v to the nearest step of a range that starts at min. */
function snap(v, min, step) {
  const n = Math.round((v - min) / step);
  return Number((min + n * step).toFixed(6));
}

/** Value of one field in a mode, from the user's value or the default. */
export function resolveField(field, mode, value) {
  const m = fieldMode(field, mode);
  if (m.kind === 'fixed') return m.value;
  const v = typeof value === 'number' && Number.isFinite(value) ? value : field.default;
  if (m.kind === 'options') {
    if (m.options.some((x) => x.value === v)) return v;
    // nearest option, so switching mode keeps the closest choice
    return m.options.reduce((best, x) => (Math.abs(x.value - v) < Math.abs(best.value - v) ? x : best)).value;
  }
  return clamp(snap(v, m.min, m.step), m.min, m.max);
}

export function resolveCables(cables) {
  const list = Array.isArray(cables) ? cables : DEFAULT_CABLES;
  return list.slice(0, CABLE_LIMITS.rows).map((c) => ({
    label: String(c?.label ?? '').slice(0, 40),
    qty: clamp(Math.round(Number(c?.qty) || 0), ...CABLE_LIMITS.qty),
    d: clamp(Number(c?.d) || CABLE_LIMITS.d[0], ...CABLE_LIMITS.d),
  }));
}

/** Complete parameter set: every field key plus `cables`. */
export function resolveParams(mode, values = {}, cables) {
  const params = {};
  for (const f of FIELDS) params[f.key] = resolveField(f, mode, values[f.key]);
  params.baseHoles = Math.round(params.baseHoles);
  params.hubHoles = Math.round(params.hubHoles);
  params.cables = resolveCables(cables);
  return params;
}
