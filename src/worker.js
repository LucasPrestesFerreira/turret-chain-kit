// Runs the geometry off the main thread so the page stays responsive.

import { loadManifold } from './deps.js';
import { generateParts } from './geometry/build.js';

self.onmessage = async (event) => {
  const { id, request } = event.data;
  try {
    const wasm = await loadManifold();
    const t0 = performance.now();
    const result = generateParts(wasm, request);
    result.ms = Math.round(performance.now() - t0);
    const transfer = result.parts ? Object.values(result.parts).flatMap((p) => [p.positions.buffer, p.indices.buffer]) : [];
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: err && err.message ? err.message : String(err) });
  }
};
