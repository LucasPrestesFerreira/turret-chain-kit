// Turns what the user picked (possibly stale or out of range) into the complete,
// valid parameter set the generator uses.

import { FIELDS, SETTINGS, CHAIN_SIZES, DEFAULTS } from './config.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

/** Snaps v to the nearest step of a range that starts at min. */
function snap(v, min, step) {
  return Number((min + Math.round((v - min) / step) * step).toFixed(6));
}

/** Value of one field shown on the page, from the user's value or the default. */
export function resolveField(field, value) {
  if (field.kind === 'options') return field.options.some((o) => o.value === value) ? value : field.default;
  const v = isNum(value) ? value : field.default;
  return clamp(snap(v, field.min, field.step), field.min, field.max);
}

/**
 * Complete parameter set. `values` holds what the page shows; any other key of
 * SETTINGS may be given too (the tests use that) and is kept within its limits.
 */
export function resolveParams(values = {}, cables = []) {
  const params = { ...DEFAULTS };
  for (const f of FIELDS) params[f.key] = resolveField(f, values[f.key]);
  const size = CHAIN_SIZES[params.chainSize];
  params.chainWidth = size.chainWidth;
  params.chainHeight = size.chainHeight;
  params.pitch = size.pitch;
  for (const [key, [, min, max]] of Object.entries(SETTINGS)) {
    if (FIELDS.some((f) => f.key === key)) continue;
    if (isNum(values[key])) params[key] = clamp(values[key], min, max);
  }
  params.baseHoles = Math.round(params.baseHoles);
  params.hubHoles = Math.round(params.hubHoles);
  params.cables = Array.isArray(cables)
    ? cables.map((c) => ({ label: String(c?.label ?? ''), qty: Math.max(0, Math.round(Number(c?.qty) || 0)), d: Math.max(0.5, Number(c?.d) || 0.5) }))
    : [];
  return params;
}
