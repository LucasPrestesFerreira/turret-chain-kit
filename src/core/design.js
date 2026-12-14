// Design calculations: link, joint and click sizes, pin circles, stops, number of
// links, turret range and checks. Everything in mm and radians (the page shows
// degrees). The sizes come from sizing.js; the page's limits (limits.js) keep the
// inputs where every check below passes, and the tests make sure of it.
//
// Channel layout (top view): the hub (radius rHub) turns with the turret, the wall
// (inner radius RWall) is fixed. The chain's centre line wraps the hub at Ri, runs
// along the wall at Ro and turns back through a U of radius RU in between.

import { solvePose } from './path.js';
import { RULES } from './config.js';
import { DEG, section, clickOf, screwSeat, turnLimits, stopMaxFor, separatorLevels, levelHeight } from './sizing.js';
import { fmt } from './format.js';

export { DEG, fmt };

function constraintsOk(d, g, pose) {
  if (!pose.ok) return false;
  const outer = pose.phiU - g.phiF;
  const inner = pose.phiU - pose.phiM;
  return (
    outer >= d.aMin / d.Ro - 1e-9 &&
    inner >= d.bMin / d.Ri - 1e-9 &&
    outer <= d.Awrap + 1e-9 &&
    inner <= d.Bwrap + 1e-9
  );
}

/** Range of hub-anchor angles (phiM) that N links can reach. */
function findRange(d, g) {
  const inside = (phiM) => constraintsOk(d, g, solvePose(g, phiM));
  // A model with arc lengths gives a starting point; the exact solver refines it.
  const sumR = d.Ro + d.Ri;
  let Lp = g.N * g.pitch - Math.PI * d.RU;
  const bMid = Math.min(Lp - d.aMin, d.Ri * d.Bwrap);
  const target = 0.5 * (d.bMin + Math.max(d.bMin, bMid));
  let mid = g.phiF + (Lp - (target / d.Ri) * sumR) / d.Ro;
  const calib = solvePose(g, mid);
  if (calib.ok) Lp = sumR * calib.phiU - d.Ro * g.phiF - d.Ri * mid;
  const hiEst = Math.min(g.phiF + (Lp - (d.bMin / d.Ri) * sumR) / d.Ro, g.phiF + (d.Awrap * sumR - Lp) / d.Ri);
  const loEst = Math.max(g.phiF + (Lp - d.Bwrap * sumR) / d.Ro, g.phiF + ((d.aMin / d.Ro) * sumR - Lp) / d.Ri);
  if (!(hiEst > loEst)) return { ok: false };
  mid = 0.5 * (loEst + hiEst);
  if (!inside(mid)) {
    let found = false;
    const span = hiEst - loEst;
    for (let i = 1; i <= 40 && !found; i++) {
      for (const sgn of [1, -1]) {
        const cand = mid + (sgn * i * span) / 80;
        if (inside(cand)) {
          mid = cand;
          found = true;
          break;
        }
      }
    }
    if (!found) return { ok: false };
  }
  const edge = (dir, guess) => {
    let a = mid;
    let b = guess + dir * 0.35;
    for (let guard = 0; inside(b) && guard < 40; guard++) b += dir * 0.35;
    for (let i = 0; i < 60 && Math.abs(b - a) > 1e-9; i++) {
      const m = 0.5 * (a + b);
      if (inside(m)) a = m;
      else b = m;
    }
    return a;
  };
  const hi = edge(1, Math.max(hiEst, mid));
  const lo = edge(-1, Math.min(loEst, mid));
  return { ok: hi > lo, lo, hi };
}

/** All derived values and checks for a resolved parameter set (core/params.js). */
export function computeDesign(P) {
  const issues = [];
  // text: Portuguese, for the tests and as a fallback; the page words code + vars (i18n.js)
  const issue = (level, code, text, vars = {}) => issues.push({ level, code, text, vars });

  const cs = section(P);
  const click = clickOf(cs, P.clickFit);
  const count = P.screwCount === 1 ? 1 : 2;
  const seat = { ...screwSeat(P.screw, P.screwHead), count };
  const turn = turnLimits(cs, seat, P.innerDiameter, P.bendRadius, count);
  const { p, Ri, Ro, RU, alphaL, alphaR } = turn;
  const { W } = cs;

  // The page never offers values that fail these; they guard the generator.
  const stopMax = stopMaxFor(cs, p);
  if (!cs.ok) issue('error', 'joint', 'A corrente é pequena demais para o encaixe: aumente a largura interna.');
  if (alphaL > stopMax + 0.01 * DEG) {
    issue('error', 'bend', `Raio de curvatura pequeno demais: cada junta precisaria dobrar ${fmt(alphaL / DEG, 0)}° (no máximo ${fmt(stopMax / DEG, 0)}°).`, { a: alphaL / DEG, max: stopMax / DEG });
  }
  if (alphaR > stopMax + 0.01 * DEG) {
    issue('error', 'hub', `Diâmetro interno pequeno demais: cada junta precisaria dobrar ${fmt(alphaR / DEG, 0)}° em volta do cubo (no máximo ${fmt(stopMax / DEG, 0)}°).`, { a: alphaR / DEG, max: stopMax / DEG });
  }
  if (!(turn.Awrap > 0 && turn.Bwrap > 0 && turn.geomMax > 0)) issue('error', 'channel', 'Não sobra espaço para a corrente girar: aumente o diâmetro interno.');
  const arcMax = RULES.endArcMaxDeg * DEG + 1e-9;
  if (turn.layH.length / Ri > arcMax || turn.layF.length / Ro > arcMax) {
    issue('error', 'end-arc', 'Diâmetro interno pequeno demais: a ponta do cubo daria quase a volta nele e não imprime em pé.');
  }

  // The side walls stop short of each pin by the miter that makes the stop.
  const eL = Math.tan(alphaL / 2);
  const eR = Math.tan(alphaR / 2);
  const wallLenL = p - W * eL;
  const wallLenR = p - W * eR;
  const coverageL = wallLenL / p;
  const coverageR = wallLenR / p;
  if (Math.min(coverageL, coverageR) < RULES.coverageMin - 1e-6) {
    issue('warn', 'coverage', `Ficam vãos de ${fmt(W * Math.max(eL, eR))} mm entre as laterais dos elos.`, { v: W * Math.max(eL, eR) });
  }

  // Joint and click at this pitch (see geometry/joint.js).
  const tongueR = Math.min(cs.tongueR, 0.42 * p, p - cs.xJoggle - cs.jl - cs.tjc);
  // the inner plates run forward as far as the tongue of the next link allows
  const { xMale } = cs;
  // The link prints lying on its right side (y up). The whole keyhole and its arc
  // slot are turned up by throatTilt so the corner where the throat meets the hole
  // sits at the top of the hole: the lip above the throat then grows out of the arch
  // over the hole instead of starting in mid-air. The next link goes in bent toward
  // that side as far as its stop lets it (insertAngle) and pushed along the throat;
  // nothing but its pin touches on the way (tested), so the throat may be turned more
  // than the stop allows the link to bend.
  const throatTilt = click.tiltFull;
  const insertAngle = Math.min(throatTilt, alphaL - 2 * DEG);
  // The lower arm, below the hole in print, runs from its root round to the throat.
  // If its slot ran far past straight down, the bottom of the arm would sag below
  // its root, in mid-air; on big links that is more than a layer, so the slot stops
  // where the sag would be at most 0.1 mm (small links keep the full 140°); past
  // straight down the arm's bottom is kept level (snapCut, flatLow), so it does not
  // sag at all.
  const sag = Math.acos(Math.max(-1, 1 - 0.1 / cs.reliefR));
  const slotLow = Math.min((140 * Math.PI) / 180, Math.PI / 2 + throatTilt + sag);
  if (xMale < cs.xJoggle + 0.3 * cs.cl || tongueR - cs.pinR < 1 - 1e-9) {
    issue('error', 'joint', 'Os elos ficariam curtos demais para o encaixe.');
  }

  // The fixed end prints standing on its screw block; it curves along the wall, so
  // "up" is turned right by the arc it spans. Its keyhole is turned the same way, to
  // point straight up in print. The first link goes in bent right as far as its stop
  // lets it and pushed along that throat, like the others.
  const fixedArc = turn.layF.length / Ro;
  const fixedTilt = -fixedArc;
  const fixedInsert = -Math.min(fixedArc, alphaR - 2 * DEG);
  const fixedStopR = alphaR;

  const phiF = RULES.fixedExitDeg * DEG;
  const d = {
    params: P,
    ...cs,
    ...turn,
    stopMax,
    eL, eR, wallLenL, wallLenR, coverageL, coverageR,
    tongueR, xMale,
    interference: click.interference,
    throat: click.throat,
    cornerAngle: click.cornerAngle,
    throatTilt,
    insertAngle,
    slotLow,
    entrance: cs.pinR + 0.4 * cs.s, // half width of the keyhole's mouth at the round edge
    // horizontal separators: bottom of each plate, and the height of each level
    separators: separatorLevels(cs, P.separators ?? 0),
    levelH: levelHeight(cs, P.separators ?? 0),
    cavityW: cs.bi,
    cavityH: cs.hi,
    seat,
    fixedTilt,
    fixedInsert,
    fixedStopR,
    phiF,
  };

  // Number of links: start from the arc-length estimate, then check with the solver.
  const geomOk = !issues.some((i) => i.level === 'error');
  let N = 1;
  let range = { ok: false };
  if (geomOk) {
    const desired = P.rotationDeg * DEG;
    const LpMax = Ri * turn.Bwrap + turn.aMin;
    const LpNeeded = Math.min(desired / turn.invSum + turn.aMin + turn.bMin, LpMax);
    const mkGeom = (n) => ({ Ri, Ro, RU, Rm: turn.Rm, pitch: p, N: n, phiF });
    let n = Math.min(RULES.maxLinks, Math.max(3, Math.ceil((LpNeeded + Math.PI * RU) / p)));
    let best = null;
    for (let tries = 0; tries < 8 && n <= RULES.maxLinks; tries++) {
      const r = findRange(d, mkGeom(n));
      const rot = r.ok ? r.hi - r.lo : -1;
      if (rot >= desired - 0.25 * DEG) {
        best = { n, r, rot };
        break;
      }
      if (best && rot < best.rot - 1e-9) break; // more links stopped helping
      if (!best || rot > best.rot + 1e-9) best = { n, r, rot };
      n += 1;
    }
    if (best) {
      N = best.n;
      range = best.r;
    }
  }

  const geom = { Ri, Ro, RU, Rm: turn.Rm, pitch: p, N, phiF };
  // The turret turns from 0° to rotationDeg. N links reach a little more than asked
  // (reachDeg, whole links); the travel sits in the middle of it, so neither end of
  // it is the chain's limit. phiH0: where the hub end of the chain is with the turret
  // at 0°, the start of its travel, with the chain wrapped round the hub.
  let phiH0 = phiF;
  let thetaMin = 0;
  let thetaMax = 0;
  let rotationDeg = 0;
  let reachDeg = 0;
  let maxJointL = 0;
  let maxJointR = 0;
  if (range.ok) {
    const reach = range.hi - range.lo;
    thetaMax = Math.min(reach, P.rotationDeg * DEG);
    phiH0 = range.lo + (reach - thetaMax) / 2;
    rotationDeg = thetaMax / DEG;
    reachDeg = reach / DEG;
    for (let i = 0; i <= 24; i++) {
      const pose = solvePose(geom, range.lo + ((range.hi - range.lo) * i) / 24);
      if (!pose.ok) continue;
      for (const j of pose.joints) {
        if (j > maxJointL) maxJointL = j;
        if (-j > maxJointR) maxJointR = -j;
      }
    }
    if (reachDeg < P.rotationDeg - 0.5) {
      issue('warn', 'rotation', `Com essas medidas a corrente gira ${fmt(reachDeg, 0)}° (você pediu ${fmt(P.rotationDeg, 0)}°).`, { v: reachDeg, asked: P.rotationDeg });
    }
    if (maxJointL > alphaL + 0.5 * DEG || maxJointR > alphaR + 0.5 * DEG) {
      issue('warn', 'joint-limit', 'Em algum ponto do giro uma junta passa do batente.');
    }
  } else if (geomOk) {
    issue('error', 'solver', 'Não consegui encaixar a corrente no canal com essas medidas.');
  }

  return {
    ...d,
    ok: !issues.some((i) => i.level === 'error'),
    issues,
    N,
    geom,
    phiH0,
    thetaMin,
    thetaMax,
    rotationDeg,
    reachDeg,
    rotationMaxDeg: turn.max / DEG,
    maxJointL,
    maxJointR,
  };
}
