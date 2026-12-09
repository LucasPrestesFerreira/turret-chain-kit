// Generates every part: resolves the parameters, computes the design, builds the
// solids and returns plain arrays the viewer and the STL writer can use.

import { resolveParams } from '../core/params.js';
import { computeDesign } from '../core/design.js';
import { Kernel, toMeshData } from './kernel.js';
import { buildLink } from './link.js';
import { buildBase } from './base.js';
import { buildHub } from './hub.js';
import { buildLid } from './lid.js';

export const PART_ORDER = ['linkA', 'linkB', 'base', 'hub', 'lid'];

export const PART_LABELS = {
  linkA: 'Elo A',
  linkB: 'Elo B',
  base: 'Base (fixa)',
  hub: 'Cubo (gira)',
  lid: 'Tampa',
};

export const BUILDERS = {
  linkA: (k, d) => buildLink(k, d, 'A'),
  linkB: (k, d) => buildLink(k, d, 'B'),
  base: buildBase,
  hub: buildHub,
  lid: buildLid,
};

/** Problems that leave nothing sensible to draw. */
const BLOCKING = new Set(['walls', 'channel', 'pitch-u', 'angle', 'wall-short', 'cavity', 'solver', 'hub-small']);

/** Shift in Z that puts each part flat on the printer bed. */
export function printOffsetZ(d, part) {
  if (part === 'linkA') return -(d.t + d.c);
  if (part === 'base') return d.params.floorThickness;
  if (part === 'lid') return -d.lidZ;
  return 0;
}

/**
 * Drops zero-volume shells. Faces that coincide exactly inside a union can be left
 * behind as a flat, empty shell next to the real solid.
 */
function dropEmptyShells(k, m) {
  const parts = m.decompose();
  if (parts.length <= 1) {
    for (const p of parts) p.delete();
    return m;
  }
  const keep = [];
  for (const p of parts) {
    if (Math.abs(p.volume()) > 1e-3) keep.push(k.track(p));
    else p.delete();
  }
  if (keep.length === parts.length) return m;
  return keep.length === 1 ? keep[0] : k.track(k.M.compose(keep));
}

/**
 * request: { mode, values, cables }
 * options.inspect(solids, design) runs before the WASM memory is freed (used by tests).
 */
export function generateParts(wasm, request, options = {}) {
  const params = resolveParams(request.mode, request.values, request.cables);
  const design = computeDesign(params);
  const blocking = design.issues.filter((i) => i.level === 'error' && BLOCKING.has(i.code));
  if (blocking.length) return { design, parts: null };

  const k = new Kernel(wasm);
  try {
    const solids = {};
    const parts = {};
    for (const name of PART_ORDER) {
      const solid = dropEmptyShells(k, BUILDERS[name](k, design));
      const status = solid.status();
      if (status !== 'NoError') throw new Error(`A peça ${PART_LABELS[name]} saiu inválida (${status}).`);
      solids[name] = solid;
      parts[name] = toMeshData(solid);
    }
    if (options.inspect) options.inspect(solids, design, k);
    return { design, parts };
  } finally {
    k.free();
  }
}

/** Solid plastic mass in grams (100% infill): every link plus base, hub and lid. */
export function solidMass(design, parts) {
  const v = parts.linkA.volume * design.nA + parts.linkB.volume * design.nB + parts.base.volume + parts.hub.volume + parts.lid.volume;
  return (v / 1000) * design.params.density;
}
