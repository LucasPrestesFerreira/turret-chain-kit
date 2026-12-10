// Generates every part as an exact solid (OpenCascade through replicad), returns
// preview meshes for the viewer and writes STEP files on request.

import { resolveParams } from '../core/params.js';
import { computeDesign } from '../core/design.js';
import { solvePose } from '../core/path.js';
import { CAD, meshData, isValidShape } from './cad.js';
import { buildLink, linkPrintPose, markDots } from './link.js';
import { CLICK_FITS } from '../core/config.js';
import { buildFixedTerminal, buildHubTerminal, fixedFrame, hubFrame, terminalPrintPose } from './terminals.js';
import { buildBase } from './base.js';
import { buildHub } from './hub.js';
import { buildLid } from './lid.js';

export const PART_ORDER = ['link', 'fixedTerminal', 'hubTerminal', 'base', 'hub', 'lid'];

/** The parts this design makes: all, or only the chain and its ends ("Peças" in Avançado). */
export function partsFor(design) {
  return design.params.partsSet === 'chain' ? PART_ORDER.slice(0, 3) : PART_ORDER;
}

export const PART_LABELS = {
  link: 'Elo',
  fixedTerminal: 'Ponta fixa',
  hubTerminal: 'Ponta do cubo',
  base: 'Base (fixa)',
  hub: 'Cubo (gira)',
  lid: 'Tampa',
};

/** Colours used in the STEP assembly (the viewer has its own). */
export const PART_COLORS = {
  link: '#f0a63a',
  fixedTerminal: '#3aa0a8',
  hubTerminal: '#3aa0a8',
  base: '#3b3f46',
  hub: '#6b7280',
  lid: '#9fb4c8',
};

/** Problems that leave nothing sensible to draw. */
const BLOCKING = new Set(['walls', 'channel', 'pitch-u', 'angle', 'wall-short', 'cavity', 'solver', 'hub-small', 'joint']);

/** Builds the solids in assembly position (hub at turret angle 0). Links stay in their own frame. */
export function buildShapes(R, design) {
  const cad = new CAD(R);
  const ff = fixedFrame(design);
  const hf = hubFrame(design);
  const build = {
    link: () => buildLink(cad, design),
    fixedTerminal: () => cad.place(buildFixedTerminal(cad, design), ff.x, ff.y, ff.ang),
    hubTerminal: () => cad.place(buildHubTerminal(cad, design), hf.x, hf.y, hf.ang),
    base: () => buildBase(cad, design),
    hub: () => buildHub(cad, design),
    lid: () => buildLid(cad, design),
  };
  return Object.fromEntries(partsFor(design).map((name) => [name, build[name]()]));
}

/**
 * request: { values, cables }
 * Returns { design, parts (meshes), shapes (solids, kept by the worker for export) }.
 */
export function generateParts(R, request) {
  const params = resolveParams(request.values, request.cables);
  const design = computeDesign(params);
  const blocking = design.issues.filter((i) => i.level === 'error' && BLOCKING.has(i.code));
  if (blocking.length) return { design, parts: null, shapes: null };

  const shapes = buildShapes(R, design);
  const parts = {};
  for (const name of partsFor(design)) {
    const shape = shapes[name];
    const solids = [...R.iterTopo(shape.wrapped, 'solid')].length;
    if (solids !== 1) throw new Error(`A peça ${PART_LABELS[name]} saiu com ${solids} corpos.`);
    if (!isValidShape(shape)) throw new Error(`A peça ${PART_LABELS[name]} saiu com a geometria quebrada.`);
    const big = name === 'base' || name === 'hub' || name === 'lid';
    parts[name] = meshData(R, shape, big ? 0.08 : 0.03, big ? 10 : 12);
  }
  const volume = Object.entries(parts).reduce((s, [name, p]) => s + p.volume * (name === 'link' ? design.N : 1), 0);
  return { design, parts, shapes, massG: (volume / 1000) * params.density };
}

// ---------- print orientation ----------

function lift(shape) {
  const [min, max] = shape.boundingBox.bounds;
  return shape.translate([-(min[0] + max[0]) / 2, -(min[1] + max[1]) / 2, -min[2]]);
}

/** Every part turned and moved to sit on the printer bed. */
export function printShape(R, design, shapes, name) {
  const cad = new CAD(R);
  if (name === 'link') return lift(linkPrintPose(shapes.link, design));
  if (name === 'fixedTerminal') {
    const ff = fixedFrame(design);
    return terminalPrintPose(cad.unplace(shapes.fixedTerminal, ff.x, ff.y, ff.ang), design, 'fixed');
  }
  if (name === 'hubTerminal') {
    const hf = hubFrame(design);
    return terminalPrintPose(cad.unplace(shapes.hubTerminal, hf.x, hf.y, hf.ang), design, 'hub');
  }
  return lift(shapes[name].clone());
}

/** All N links side by side on one bed, in print orientation. */
export function linksPlate(R, design, shapes) {
  const one = printShape(R, design, shapes, 'link');
  const [min, max] = one.boundingBox.bounds;
  const dx = max[0] - min[0] + 2.5;
  const dy = max[1] - min[1] + 2.5;
  const cols = Math.max(1, Math.ceil(Math.sqrt((design.N * dy) / dx)));
  const rows = Math.ceil(design.N / cols);
  const copies = [];
  for (let i = 0; i < design.N; i++) {
    const c = i % cols;
    const r = Math.floor(i / cols);
    copies.push(one.clone().translate([(c - (cols - 1) / 2) * dx, (r - (rows - 1) / 2) * dy, 0]));
  }
  return R.makeCompound(copies);
}

/** Every part in place, links in the middle of the turn (turret angle 0). */
export function assemblyItems(R, design, shapes) {
  const pose = solvePose(design.geom, design.phiH0);
  const items = [];
  const cad = new CAD(R);
  if (pose.ok) {
    for (let i = 0; i < design.N; i++) {
      const link = cad.place(shapes.link, pose.pivots[2 * i], pose.pivots[2 * i + 1], pose.dirs[i]);
      items.push({ shape: link, name: `elo-${String(i + 1).padStart(2, '0')}`, color: PART_COLORS.link });
    }
  }
  for (const name of partsFor(design).filter((n) => n !== 'link')) {
    items.push({ shape: shapes[name], name: STEP_NAMES[name], color: PART_COLORS[name] });
  }
  return items;
}

/**
 * Click test: three links whose keyholes are soft, normal and firm (1, 2 and 3 dots
 * on top), side by side in print orientation. Push the pin of one into the mouth
 * of each and pick the fit that snapped best.
 */
export function clickTestItems(R, design) {
  const cad = new CAD(R);
  const items = [];
  let x = 0;
  Object.entries(CLICK_FITS).forEach(([key, fit], i) => {
    // the whole click (throat width and tilt) follows the fit, so redo the design
    const d = computeDesign({ ...design.params, clickFit: key, pinInterference: 0 });
    const link = cad.subtract(buildLink(cad, d), markDots(cad, d, i + 1));
    const shape = lift(linkPrintPose(link, d));
    const [min, max] = shape.boundingBox.bounds;
    items.push({ shape: shape.translate([x - min[0], 0, 0]), name: `teste-${fit.label.toLowerCase()}-${i + 1}-ponto${i ? 's' : ''}`, color: PART_COLORS.link, key });
    x += max[0] - min[0] + 4;
  });
  return items;
}

export const STEP_NAMES = {
  link: 'elo',
  links: 'elos-mesa',
  fixedTerminal: 'ponta-fixa',
  hubTerminal: 'ponta-cubo',
  base: 'base',
  hub: 'cubo',
  lid: 'tampa',
  assembly: 'montagem',
  clickTest: 'teste-do-clique',
};

/** STEP file (bytes) for one download choice. */
export async function exportStep(R, design, shapes, which) {
  let items;
  if (which === 'assembly') items = assemblyItems(R, design, shapes);
  else if (which === 'clickTest') items = clickTestItems(R, design);
  else if (which === 'links') items = [{ shape: linksPlate(R, design, shapes), name: STEP_NAMES.links, color: PART_COLORS.link }];
  else items = [{ shape: printShape(R, design, shapes, which), name: STEP_NAMES[which], color: PART_COLORS[which] }];
  const blob = R.exportSTEP(items, { unit: 'MM' });
  return new Uint8Array(await blob.arrayBuffer());
}
