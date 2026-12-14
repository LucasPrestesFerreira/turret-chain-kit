// Runs the geometry off the main thread so the page stays responsive. Keeps the
// solids of the last generation so downloads don't rebuild them.

import { loadCAD } from './deps.js';
import { generateParts, exportStep } from './geometry/build.js';
import { setLang, t } from './i18n.js';

let last = null; // { key, design, shapes }

async function handle(msg) {
  const R = await loadCAD();
  setLang(msg.lang); // error messages and the names inside STEP files
  const key = JSON.stringify(msg.request);
  if (msg.type === 'export') {
    if (!last || last.key !== key) {
      const res = generateParts(R, msg.request);
      if (!res.shapes) throw new Error(t('status.cantBuild'));
      last = { key, design: res.design, shapes: res.shapes };
    }
    const files = [];
    for (const which of msg.which) files.push({ which, bytes: await exportStep(R, last.design, last.shapes, which) });
    return { result: { files }, transfer: files.map((f) => f.bytes.buffer) };
  }
  const t0 = performance.now();
  const res = generateParts(R, msg.request);
  last = res.shapes ? { key, design: res.design, shapes: res.shapes } : null;
  const result = { design: res.design, parts: res.parts, massG: res.massG, ms: Math.round(performance.now() - t0) };
  const transfer = res.parts
    ? Object.values(res.parts).flatMap((p) => [p.positions.buffer, p.normals.buffer, p.indices.buffer, p.edges.buffer])
    : [];
  return { result, transfer };
}

self.onmessage = async (event) => {
  const { id } = event.data;
  try {
    const { result, transfer } = await handle(event.data);
    self.postMessage({ id, result }, transfer);
  } catch (err) {
    self.postMessage({ id, error: err && err.message ? err.message : String(err) });
  }
};
