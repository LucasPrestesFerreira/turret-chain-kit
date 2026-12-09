// Design calculations: radii, joint angles, number of links, turret range and checks.
// Everything in mm and radians (the interface shows degrees).
//
// Channel layout (top view): the hub (radius rHub) turns with the turret, the wall
// (inner radius RWall) is fixed. The chain's centre line wraps the hub at Ri, runs
// along the wall at Ro and turns back through a U of radius RU in between.

import { solvePose } from './path.js';

export const DEG = Math.PI / 180;

export const fmt = (v, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '–';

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

/** All derived values and checks for a resolved parameter set. */
export function computeDesign(P) {
  const issues = [];
  const issue = (level, code, text) => issues.push({ level, code, text });

  const rHub = P.hubDiameter / 2;
  const RWall = P.wallDiameter / 2;
  const W = P.chainWidth;
  const H = P.chainHeight;
  const p = P.pitch;
  const t = P.plateThickness;
  const tw = P.chainWallThickness;
  const c = P.jointGap;
  const lip = P.lipWidth > 0.05 ? P.lipWidth : 0;
  const lipT = lip > 0 ? Math.max(0.9, 2 * P.nozzle) : 0;

  // Pin circles. A straight link between two pins on the hub circle cuts the chord, so
  // the inner pin circle is pushed out until the middle of each link clears the hub.
  const radialClear = 0.3;
  const Ri = Math.sqrt((rHub + W / 2 + radialClear) ** 2 + (p / 2) ** 2);
  const Ro = RWall - W / 2 - radialClear;
  const RU = (Ro - Ri) / 2;
  const Rm = (Ro + Ri) / 2;

  const channelOk = RWall > rHub + 2 && RU > W / 2 + 0.5;
  if (RWall <= rHub + 2) issue('error', 'walls', 'O diâmetro da parede precisa ser maior que o do cubo.');
  else if (RU <= W / 2 + 0.5) {
    issue(
      'error',
      'channel',
      `O canal (${fmt(RWall - rHub)} mm entre cubo e parede) é estreito demais para uma corrente de ${fmt(W)} mm. ` +
        'Aumente o diâmetro da parede, diminua o do cubo ou use uma corrente mais estreita: o canal precisa ter pelo menos 3× a largura da corrente.',
    );
  } else if (RU < W) {
    issue('warn', 'channel-tight', `A curva em U (raio ${fmt(RU)} mm) ficou apertada. O ideal é o canal ter pelo menos 3× a largura da corrente.`);
  }

  // Bend per joint needed in the U, around the hub and along the wall.
  const margin = P.stopMarginDeg * DEG;
  const alphaU = RU > 0 && p < 2 * RU ? 2 * Math.asin(p / (2 * RU)) : NaN;
  const alphaHub = 2 * Math.asin(Math.min(1, p / (2 * Ri)));
  const alphaWall = 2 * Math.asin(Math.min(1, p / (2 * Ro)));
  // With a channel that is too narrow, the messages below are only consequences of it.
  if (channelOk && (!Number.isFinite(alphaU) || p > 1.9 * RU)) {
    issue('error', 'pitch-u', `O passo (${fmt(p)} mm) é grande demais para a curva em U (raio ${fmt(RU)} mm). Diminua o passo ou aumente o canal.`);
  }
  const alphaL = (Number.isFinite(alphaU) ? alphaU : Math.PI / 2) + margin;
  const alphaR = alphaHub + margin;
  const bendOk = channelOk && !issues.some((i) => i.code === 'pitch-u');
  if (bendOk && alphaL > 80 * DEG) issue('error', 'angle', `Cada junta precisaria dobrar ${fmt(alphaL / DEG, 0)}°. Diminua o passo ou aumente o canal.`);

  // The side walls stop short of each pin by the miter that makes the stop.
  const eL = Math.tan(alphaL / 2);
  const eR = Math.tan(alphaR / 2);
  const wallLenL = p - W * eL;
  const wallLenR = p - W * eR;
  const sideGapL = W * eL;
  const sideGapR = W * eR;
  const coverageL = Math.max(0, wallLenL / p);
  const coverageR = Math.max(0, wallLenR / p);
  if (!bendOk || alphaL > 80 * DEG) {
    // already reported
  } else if (wallLenL < 1.2) {
    issue(
      'error',
      'wall-short',
      `A lateral de dentro da curva ficaria com ${fmt(Math.max(0, wallLenL))} mm. Aumente o passo, diminua a largura da corrente ou aumente o canal.`,
    );
  } else if (coverageL < 0.4) {
    issue(
      'warn',
      'coverage',
      `Nas retas, a lateral tem vãos de ${fmt(sideGapL)} mm entre os elos. Cabo solto e fino pode escapar: use capa trançada nos cabos ou aumente o canal.`,
    );
  }

  const holeD = P.pinDiameter + P.pinClearance;
  const tongueR = Math.max(holeD / 2 + 0.4, Math.min(W / 2 - tw - 0.6, (p - 1) / 2));
  if (tongueR - holeD / 2 < 0.9) {
    issue('warn', 'tongue', 'Sobra pouco material em volta do pino. Aumente o passo ou a largura da corrente, ou use um pino mais fino.');
  }
  const csinkDepth = Math.min(0.6, t / 2.5);
  const csinkD = holeD + 2 * csinkDepth;

  const cavityW = W - 2 * tw;
  const cavityH = H - (2 * t + c) - lipT;
  const active = P.cables.filter((cb) => cb.qty > 0);
  const cableArea = active.reduce((s, cb) => s + (cb.qty * Math.PI * cb.d * cb.d) / 4, 0);
  const maxCable = active.reduce((m, cb) => Math.max(m, cb.d), 0);
  const fill = cavityW > 0 && cavityH > 0 ? cableArea / (cavityW * cavityH) : Infinity;
  if (cavityW <= 1 || cavityH <= 1) {
    issue('error', 'cavity', 'Não sobra vão para os cabos. Aumente a largura ou a altura da corrente.');
  } else if (maxCable > Math.min(cavityW, cavityH) - 0.3) {
    issue('error', 'cable-fit', `O cabo de ${fmt(maxCable)} mm não passa no vão de ${fmt(cavityW)} × ${fmt(cavityH)} mm.`);
  } else if (fill > 0.6) {
    issue('warn', 'fill', `Os cabos ocupam ${fmt(fill * 100, 0)}% do vão (o recomendado é até 60%). Aumente a altura da corrente.`);
  }
  if (lip > 0 && cavityW - 2 * lip < maxCable) {
    issue('info', 'lip', 'A abertura entre as abas é menor que o cabo mais grosso: os cabos entram por cima, com um pouco de pressão.');
  }
  const minWall = 2 * P.nozzle - 1e-6;
  if (tw < minWall || P.outerWallThickness < minWall || P.hubWallThickness < minWall) {
    issue('warn', 'thin', `Alguma parede tem menos que 2× o bico (${fmt(2 * P.nozzle, 2)} mm) e pode sair fraca.`);
  }

  const windowWidth = Math.min(Math.max(cavityW + 4, 6), Math.max(6, 2.2 * p));
  const anchorLen = Math.max(1.4 * p, windowWidth + 2 * tw + 4);

  const wallTop = H + P.topClearance;
  const lidZ = wallTop;
  const hubTop = wallTop + P.lidThickness + P.hubAbove;

  const baseLugR = P.baseHoleDiameter / 2 + 2.4;
  const baseBoltR = RWall + P.outerWallThickness + P.baseHoleDiameter / 2 + 1;
  const hubBossR = P.hubHoleDiameter / 2 + 2.2;
  const hubInnerR = rHub - P.hubWallThickness;
  const hubBoltMax = hubInnerR - hubBossR + 0.6;
  const hubBoltMin = hubBossR + 1;
  let hubBoltR = P.hubBoltCircle > 0 ? P.hubBoltCircle / 2 : hubBoltMax;
  if (P.hubHoles > 0 && hubBoltMax < hubBoltMin) {
    issue('error', 'hub-small', 'O cubo é pequeno demais para os parafusos de fixação.');
  } else if (P.hubHoles > 0 && (hubBoltR > hubBoltMax + 1e-6 || hubBoltR < hubBoltMin)) {
    const clamped = Math.min(hubBoltMax, Math.max(hubBoltMin, hubBoltR));
    issue('warn', 'hub-bolt', `O círculo de furos do cubo (${fmt(hubBoltR * 2)} mm) não cabe; usei ${fmt(clamped * 2)} mm.`);
    hubBoltR = clamped;
  }
  const hubFreeD = P.hubHoles > 0 ? 2 * (hubBoltR - hubBossR) : 2 * hubInnerR;

  const phiF = P.fixedExitDeg * DEG;
  const aMin = 0.5 * p;
  const bMin = 0.5 * p;
  const clrAng = 3 / Math.max(Rm, 1);
  // Furthest each run may wrap before the U-turn reaches the anchor at its other end.
  const Awrap = 2 * Math.PI - anchorLen / Ro - RU / Rm - clrAng;
  const Bwrap = 2 * Math.PI - anchorLen / Ri - RU / Rm - clrAng;

  const d = {
    params: P,
    rHub, RWall, W, H, p, t, tw, c, lip, lipT,
    Ri, Ro, RU, Rm,
    alphaU, alphaHub, alphaWall, alphaL, alphaR,
    wallLenL, wallLenR, sideGapL, sideGapR, coverageL, coverageR,
    tongueR, holeD, csinkD, csinkDepth,
    anchorLen, windowWidth,
    cavityW, cavityH, cableArea, fill, maxCable,
    wallTop, lidZ, hubTop,
    baseBoltR, baseLugR, hubBoltR, hubBossR, hubFreeD,
    phiF, aMin, bMin, Awrap, Bwrap,
  };

  // Number of links: start from the arc-length estimate, then check with the solver.
  const geomOk = !issues.some((i) => i.level === 'error' && ['walls', 'channel', 'pitch-u', 'angle'].includes(i.code));
  let N = 1;
  let range = { ok: false };
  let rotationMaxDeg = NaN;
  if (geomOk) {
    const invSum = 1 / Ri + 1 / Ro;
    const desired = P.rotationDeg * DEG;
    const LpMax = Ri * Bwrap + aMin;
    rotationMaxDeg = ((LpMax - aMin - bMin) * invSum) / DEG;
    const LpNeeded = Math.min(desired / invSum + aMin + bMin, LpMax);
    const mkGeom = (n) => ({ Ri, Ro, RU, Rm, pitch: p, N: n, phiF });
    let n = Math.ceil((LpNeeded + Math.PI * RU) / p);
    if (n % 2 === 0) n += 1;
    n = Math.max(3, n);
    let best = null;
    for (let tries = 0; tries < 8; tries++) {
      const r = findRange(d, mkGeom(n));
      const rot = r.ok ? r.hi - r.lo : -1;
      if (rot >= desired - 0.25 * DEG) {
        best = { n, r, rot };
        break;
      }
      if (best && rot < best.rot - 1e-9) break; // more links stopped helping
      if (!best || rot > best.rot + 1e-9) best = { n, r, rot };
      n += 2;
    }
    if (best) {
      N = best.n;
      range = best.r;
    }
    if (range.ok) rotationMaxDeg = Math.max(rotationMaxDeg, (range.hi - range.lo) / DEG);
  }

  const geom = { Ri, Ro, RU, Rm, pitch: p, N, phiF };
  let phiH0 = phiF;
  let thetaMin = 0;
  let thetaMax = 0;
  let rotationDeg = 0;
  let maxJointL = 0;
  let maxJointR = 0;
  if (range.ok) {
    phiH0 = 0.5 * (range.lo + range.hi);
    thetaMin = range.lo - phiH0;
    thetaMax = range.hi - phiH0;
    rotationDeg = (range.hi - range.lo) / DEG;
    for (let i = 0; i <= 24; i++) {
      const pose = solvePose(geom, range.lo + ((range.hi - range.lo) * i) / 24);
      if (!pose.ok) continue;
      for (const j of pose.joints) {
        if (j > maxJointL) maxJointL = j;
        if (-j > maxJointR) maxJointR = -j;
      }
    }
    if (rotationDeg < P.rotationDeg - 0.5) {
      issue(
        'warn',
        'rotation',
        `Com essas medidas o giro máximo é ${fmt(rotationDeg, 0)}° (você pediu ${fmt(P.rotationDeg, 0)}°). ` +
          'Para girar mais, aumente o cubo mantendo o canal.',
      );
    }
    if (maxJointL > alphaL + 0.5 * DEG || maxJointR > alphaR + 0.5 * DEG) {
      issue('warn', 'joint', 'Em algum ponto do giro uma junta passa do batente. Aumente a folga dos batentes.');
    }
  } else if (geomOk) {
    issue('error', 'solver', 'Não consegui encaixar a corrente no canal com essas medidas.');
  }

  if (P.baseHoles > 0) {
    const notchAng = phiF - anchorLen / 2 / Ro;
    const halfSpan = (windowWidth / 2 + baseLugR + 1) / RWall;
    for (let k = 0; k < P.baseHoles; k++) {
      const a = (P.baseHoleAngle + (360 * k) / P.baseHoles) * DEG;
      if (Math.abs(Math.atan2(Math.sin(a - notchAng), Math.cos(a - notchAng))) < halfSpan) {
        issue('warn', 'hole-notch', 'Um furo da base cai em cima da saída de cabos. Gire o padrão de furos da base.');
        break;
      }
    }
  }

  return {
    ...d,
    ok: !issues.some((i) => i.level === 'error'),
    issues,
    N,
    nA: (N + 1) / 2,
    nB: (N - 1) / 2,
    geom,
    phiH0,
    thetaMin,
    thetaMax,
    rotationDeg,
    rotationMaxDeg,
    maxJointL,
    maxJointR,
    pins: {
      count: N + 1,
      linkLength: 2 * t + c,
      fixedLength: P.floorThickness + 2 * t + c,
    },
  };
}
