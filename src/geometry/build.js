// Generates every part as an exact solid (OpenCascade through replicad), returns
// preview meshes for the viewer and writes STEP files on request.

import { resolveParams } from '../core/params.js';
import { computeDesign } from '../core/design.js';
import { solvePose } from '../core/path.js';
import { CAD, meshData, isValidShape } from './cad.js';
import { buildLink, linkPrintPose, markDots } from './link.js';
import { CLICK_FITS } from '../core/config.js';
import { t } from '../i18n.js';
import { buildFixedTerminal, buildHubTerminal, fixedFrame, hubFrame, terminalPrintPose } from './terminals.js';

/** The parts: the link (all the same) and the two ends of the chain. */
export const PART_ORDER = ['link', 'fixedTerminal', 'hubTerminal'];

/** Part names, in the language set with setLang (i18n.js). */
const partLabel = (name) => t({ link: 'dl.link.short', fixedTerminal: 'dl.fixed', hubTerminal: 'dl.hub' }[name]);

/** Colours used in the STEP assembly (the viewer has its own). */
export const PART_COLORS = {
  link: '#f0a63a',
  fixedTerminal: '#3aa0a8',
  hubTerminal: '#3aa0a8',
};

/** Above this many links, the STEP with all of them side by side is not offered (too heavy). */
export { MAX_LINKS_PLATE } from '../kit.js';

/** Builds the solids in assembly position (hub at turret angle 0). The link stays in its own frame. */
export function buildShapes(R, design) {
  const cad = new CAD(R);
  const ff = fixedFrame(design);
  const hf = hubFrame(design);
  return {
    link: buildLink(cad, design),
    fixedTerminal: cad.place(buildFixedTerminal(cad, design), ff.x, ff.y, ff.ang),
    hubTerminal: cad.place(buildHubTerminal(cad, design), hf.x, hf.y, hf.ang),
  };
}

/**
 * request: { values }
 * Returns { design, parts (meshes), shapes (solids, kept by the worker for export) }.
 */
export function generateParts(R, request) {
  const params = resolveParams(request.values);
  const design = computeDesign(params);
  if (!design.ok) return { design, parts: null, shapes: null };

  const shapes = buildShapes(R, design);
  const parts = {};
  // finer triangles for small parts, coarser for industrial ones
  const tolerance = Math.max(0.03, 0.002 * design.W);
  for (const name of PART_ORDER) {
    const shape = shapes[name];
    const solids = [...R.iterTopo(shape.wrapped, 'solid')].length;
    if (solids !== 1) throw new Error(t('err.solids', { part: partLabel(name), n: solids }));
    if (!isValidShape(shape)) throw new Error(t('err.broken', { part: partLabel(name) }));
    parts[name] = meshData(R, shape, tolerance, 12);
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
  const hf = hubFrame(design);
  return terminalPrintPose(cad.unplace(shapes.hubTerminal, hf.x, hf.y, hf.ang), design, 'hub');
}

/** All N links side by side, in print orientation. */
export function linksPlate(R, design, shapes) {
  const one = printShape(R, design, shapes, 'link');
  const [min, max] = one.boundingBox.bounds;
  const gap = Math.max(2.5, 0.1 * design.W);
  const dx = max[0] - min[0] + gap;
  const dy = max[1] - min[1] + gap;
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

/** Every part in place, with the turret at 0° (start of its travel). */
export function assemblyItems(R, design, shapes) {
  const pose = solvePose(design.geom, design.phiH0);
  const items = [];
  const cad = new CAD(R);
  if (pose.ok) {
    for (let i = 0; i < design.N; i++) {
      const link = cad.place(shapes.link, pose.pivots[2 * i], pose.pivots[2 * i + 1], pose.dirs[i]);
      items.push({ shape: link, name: t('step.linkN', { i: String(i + 1).padStart(3, '0') }), color: PART_COLORS.link });
    }
  }
  for (const name of ['fixedTerminal', 'hubTerminal']) items.push({ shape: shapes[name], name: stepName(name), color: PART_COLORS[name] });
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
  Object.keys(CLICK_FITS).forEach((key, i) => {
    // the click (throat width and tilt) follows the fit; the pitch does not (sizing.js)
    const d = computeDesign({ ...design.params, clickFit: key });
    const link = cad.subtract(buildLink(cad, d), markDots(cad, d, i + 1));
    const shape = lift(linkPrintPose(link, d));
    const [min, max] = shape.boundingBox.bounds;
    items.push({ shape: shape.translate([x - min[0], 0, 0]), name: t('step.test', { fit: t(`opt.clickFit.${key}`).toLowerCase(), n: i + 1 }), color: PART_COLORS.link, key });
    x += max[0] - min[0] + Math.max(4, 0.2 * design.W);
  });
  return items;
}

/** Name of a part inside a STEP file. */
export const stepName = (which) => t(`step.${which}`);

/** STEP file (bytes) for one download choice; names inside it follow the language set with setLang. */
export async function exportStep(R, design, shapes, which) {
  let items;
  if (which === 'assembly') items = assemblyItems(R, design, shapes);
  else if (which === 'clickTest') items = clickTestItems(R, design);
  else if (which === 'links') items = [{ shape: linksPlate(R, design, shapes), name: stepName('links'), color: PART_COLORS.link }];
  else items = [{ shape: printShape(R, design, shapes, which), name: stepName(which), color: PART_COLORS[which] }];
  const blob = R.exportSTEP(items, { unit: 'MM' });
  return new Uint8Array(await blob.arrayBuffer());
}
