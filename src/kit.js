// What goes with the parts: the screws to buy, the file names and the LEIA-ME /
// README in the ZIP. No page and no CAD here, so the tests can check them.

import { SCREW_LENGTHS } from './core/config.js';
import { DEG } from './core/sizing.js';
import { t, getLang, issueText } from './i18n.js';

/** Above this many links, the STEP with all of them side by side is not offered (same as geometry/build.js). */
export const MAX_LINKS_PLATE = 100;

/** Shortest standard screw for each end: through the end, plus 2× its diameter of thread in your part. */
export function screwPlan(d) {
  const { seat } = d;
  const under = seat.head === 'socket' ? seat.depth : 0; // a flat head's length counts the head
  const thread = 2 * seat.screw.d;
  const need = (thick) => thick - under + thread;
  const std = (len) => SCREW_LENGTHS.find((l) => l >= len - 0.01) ?? Math.ceil(len);
  const fixed = need(d.W + d.radialClear);
  const hub = need(d.Ri + d.hw - d.rHub);
  return { thread, fixed: std(fixed), hub: std(hub), count: seat.count ?? 2 };
}

export const headLabel = (d) => t(`head.${d.seat.head}`);
export const fitLabel = (d) => t(`opt.clickFit.${d.params.clickFit}`);

/** d100-r30-10x10 (decimal comma in Portuguese). */
const num = (v) => (getLang() === 'pt' ? String(v).replace('.', ',') : String(v));
export const tag = (d) => `d${num(d.params.innerDiameter)}-r${num(d.params.bendRadius)}-${num(d.params.innerHeight)}x${num(d.params.innerWidth)}`;
export const stepName = (d, which) => `turret-chain-${tag(d)}-${t(`file.${which}`, { n: d.N })}.step`;

/** LEIA-ME.txt / README.txt in the ZIP, in the current language. */
export function readme(d, massG) {
  const P = d.params;
  const plan = screwPlan(d);
  const files = Object.fromEntries(['clickTest', 'link', 'fixedTerminal', 'hubTerminal', 'assembly'].map((w) => [w, stepName(d, w)]));
  if (d.N <= MAX_LINKS_PLATE) files.links = stepName(d, 'links');
  const lines = t('readme', {
    hubD: 2 * d.rHub,
    wallD: 2 * d.RWall,
    kr: P.bendRadius,
    rot: d.thetaMax / DEG,
    reach: d.reachDeg,
    n: d.N,
    p: d.p,
    H: d.H,
    W: d.W,
    cavH: d.cavityH,
    cavW: d.cavityW,
    seps: d.separators.length,
    level: d.levelH,
    wall: P.wallThickness,
    files,
    count: plan.count,
    screw: d.seat.screw.key,
    thread: plan.thread,
    fit: fitLabel(d),
    fixedLen: plan.fixed,
    hubLen: plan.hub,
    head: headLabel(d),
    mass: massG,
  });
  if (d.issues.length) lines.push('', t('readme.warnings'), ...d.issues.map((i) => `  - ${issueText(i)}`));
  return lines.join('\r\n');
}
