// Turns what the user picked (possibly stale or out of range) into the complete,
// valid parameter set the generator uses.

import { FIELDS, SETTINGS, CHAIN_SIZES, DEFAULTS, JOINT_FITS, CABLE_TYPES } from './config.js';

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
  params.chainHeight = size.chainHeight + params.heightExtra;
  params.pitch = size.pitch;
  const fit = JOINT_FITS[params.jointFit] ?? JOINT_FITS.normal;
  params.pinClearance = fit.pinClearance;
  params.jointGap = fit.jointGap;
  // any other setting may be given directly (the tests do), within its limits
  for (const [key, [, min, max]] of Object.entries(SETTINGS)) {
    if (FIELDS.some((f) => f.key === key)) continue;
    if (isNum(values[key])) params[key] = clamp(values[key], min, max);
  }
  params.chainHeight = clamp(params.chainHeight, SETTINGS.chainHeight[1], SETTINGS.chainHeight[2]);
  params.baseHoles = Math.round(params.baseHoles);
  params.hubHoles = Math.round(params.hubHoles);
  params.cables = Array.isArray(cables) ? cables.map(resolveCable).filter(Boolean) : [];
  return params;
}

/**
 * One row of the wire list: { type, qty, d }. A known type brings its own sizes;
 * "custom" (or no type) uses d as given.
 */
export function resolveCable(c) {
  if (!c || typeof c !== 'object') return null;
  const type = CABLE_TYPES[c.type] && c.type !== 'custom' ? CABLE_TYPES[c.type] : null;
  const qty = Math.max(0, Math.min(50, Math.round(Number(c.qty) || 0)));
  const given = Math.max(0.5, Math.min(20, Number(c.d) || (CABLE_TYPES[c.type]?.d ?? 0.5)));
  const d = type ? type.d : given;
  const size = type ? type.size : given;
  const label = type ? type.label : String(c.label ?? `fio de ${given} mm`);
  return { type: type ? c.type : 'custom', label, qty, d, size };
}
