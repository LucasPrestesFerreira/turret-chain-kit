// Third-party code is loaded from a CDN at pinned versions, so the site needs no
// build step. three.js is mapped in index.html; workers cannot use import maps, so
// the CAD kernel is loaded by URL:
// - replicad: a friendly layer over OpenCascade (exact solids, STEP export);
// - replicad-opencascadejs: OpenCascade compiled to WebAssembly. The .wasm file is
//   about 23 MB, over jsDelivr's 20 MB file limit, so it comes from unpkg.
export const REPLICAD_URL = 'https://cdn.jsdelivr.net/npm/replicad@1.2.2/dist/replicad.js';
export const OCCT_URL = 'https://unpkg.com/replicad-opencascadejs@1.2.1/dist/replicad_single.js';
export const OCCT_WASM_URL = 'https://unpkg.com/replicad-opencascadejs@1.2.1/dist/replicad_single.wasm';

let cadPromise = null;

/** Loads and initialises OpenCascade + replicad once; resolves to the replicad module. */
export function loadCAD() {
  if (!cadPromise) {
    cadPromise = Promise.all([import(REPLICAD_URL), import(OCCT_URL)]).then(async ([R, occt]) => {
      const OC = await occt.default({ locateFile: () => OCCT_WASM_URL, print: () => {}, printErr: () => {} });
      R.setOC(OC);
      return R;
    });
    cadPromise.catch(() => {
      cadPromise = null;
    });
  }
  return cadPromise;
}
