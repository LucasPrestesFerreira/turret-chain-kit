// Third-party code is loaded from a CDN at pinned versions, so the site needs no
// build step. three.js is mapped in index.html; workers cannot use import maps, so
// manifold-3d (geometry kernel, WebAssembly) is loaded by URL.
export const MANIFOLD_URL = 'https://cdn.jsdelivr.net/npm/manifold-3d@3.5.5/manifold.js';

let wasmPromise = null;

/** Loads and initialises manifold-3d once. */
export function loadManifold() {
  if (!wasmPromise) {
    wasmPromise = import(MANIFOLD_URL).then(async (mod) => {
      const wasm = await mod.default();
      wasm.setup();
      return wasm;
    });
  }
  return wasmPromise;
}
