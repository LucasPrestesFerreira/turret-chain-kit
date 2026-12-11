// Turns what the user picked (possibly stale or out of range) into the complete,
// valid parameter set the generator uses: the values moved into their ranges
// (core/limits.js) plus the fixed design rules.

import { RULES } from './config.js';
import { resolveValues } from './limits.js';

/**
 * Complete parameter set. `values` holds what the page shows. The result also
 * carries the range of each value and the notes on values that were moved.
 */
export function resolveParams(values = {}) {
  const res = resolveValues(values ?? {});
  return { ...RULES, ...res.values, limits: res.limits, notes: res.notes };
}
