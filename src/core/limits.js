// What the page lets you pick. The range of each value depends on the values it
// builds on, worked out in this order:
//   inner size → wall thickness → click → screw → inner diameter → bend radius → rotation
// A value outside its range is moved to the nearest end and a note says why, so a
// combination that cannot be built cannot be picked. The design (design.js) checks
// again; the tests make sure every combination allowed here builds.

import { FIELDS, SCREWS, SCREW_HEADS, CLICK_FITS, RULES } from './config.js';
import { DEG, section, screwFits, screwSeat, minBendRadius, radii, stopMaxFor, turnLimits } from './sizing.js';
import { fmt } from './format.js';

const FIELD = Object.fromEntries(FIELDS.map((f) => [f.key, f]));
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const clean = (v) => Number(v.toFixed(6));
const up = (v, step) => clean(Math.ceil(v / step - 1e-7) * step);
const down = (v, step) => clean(Math.floor(v / step + 1e-7) * step);
const nearest = (v, step) => clean(Math.round(v / step) * step);

/**
 * Every allowed inner diameter and bend radius must let the turret turn at least half
 * a turn: a chain that cannot is not worth making (and its rotation slider would have
 * almost nothing left). 0.985 and 1° are the margin of the rotation limit below.
 */
const TURN_FLOOR = ((180 + 1) / 0.985) * DEG;

/** Largest x in [lo, hi] where ok(x) holds, for ok true up to some point and false after. */
function lastTrue(ok, lo, hi, tol) {
  if (ok(hi)) return hi;
  let a = lo;
  let b = hi;
  while (b - a > tol) {
    const m = 0.5 * (a + b);
    if (ok(m)) a = m;
    else b = m;
  }
  return a;
}

/** First x in [lo, hi] where ok(x) holds, for ok false up to some point and true after. */
function firstTrue(ok, lo, hi, tol) {
  if (ok(lo)) return lo;
  let a = lo;
  let b = hi;
  while (b - a > tol) {
    const m = 0.5 * (a + b);
    if (ok(m)) b = m;
    else a = m;
  }
  return b;
}

/**
 * Where ok holds on [lo, hi], for ok true on a single stretch: found on a log grid,
 * then both ends refined. null if nowhere.
 */
function stretch(ok, lo, hi) {
  const n = 60;
  const xs = Array.from({ length: n + 1 }, (_, i) => lo * (hi / lo) ** (i / n));
  let first = -1;
  let last = -1;
  xs.forEach((x, i) => {
    if (!ok(x)) return;
    if (first < 0) first = i;
    last = i;
  });
  if (first < 0) return null;
  const a = first === 0 ? lo : firstTrue(ok, xs[first - 1], xs[first], 0.01);
  const b = last === n ? hi : lastTrue(ok, xs[last], xs[last + 1], 0.01);
  return [a, b];
}

/**
 * The bisections stop within 0.01 of a limit, on the safe side: a limit that falls
 * on a step (a bend radius of exactly half the diameter) is taken when it holds.
 */
function onStep(x, step, ok, dir) {
  const near = dir < 0 ? up(x - 0.02, step) : down(x + 0.02, step);
  return ok(near) ? near : dir < 0 ? up(x, step) : down(x, step);
}

/**
 * Bend radius works with this inner diameter: stops, the ends, at least half a turn,
 * and a U no bigger than the hub (a bend radius up to half the inner diameter: past
 * that the wall gets out of all proportion to the hub).
 */
function bendOk(cs, seat, Di, KR) {
  if (KR > Di / 2 + 1e-9) return false;
  const r = radii(cs, Di, KR);
  const stopMax = stopMaxFor(cs, r.p) + 1e-9;
  if (r.alphaL > stopMax || r.alphaR > stopMax) return false;
  const turn = turnLimits(cs, seat, Di, KR);
  // each end prints standing up: it may not curve too much around the hub or the wall
  const arcMax = RULES.endArcMaxDeg * DEG;
  if (turn.layH.length / turn.Ri > arcMax || turn.layF.length / turn.Ro > arcMax) return false;
  return turn.max >= TURN_FLOOR;
}

/**
 * Effective values and the range of each, from what the user typed (possibly stale,
 * out of range or missing). Returns { values, limits: { key: { min, max } },
 * screws: [{ key, ok }], notes: { key: text } }.
 */
export function resolveValues(raw = {}) {
  const values = {};
  const limits = {};
  const notes = {};

  /** Picks the value of a number field within [min, max]; note(lo|hi, limit) explains a move. */
  const number = (key, min, max, note) => {
    const f = FIELD[key];
    const lo = up(min, f.step);
    const hi = Math.max(lo, down(max, f.step));
    limits[key] = { min: lo, max: hi };
    let v = isNum(raw[key]) ? nearest(raw[key], f.step) : f.default;
    if (v < lo) {
      notes[key] = note('lo', lo);
      v = lo;
    } else if (v > hi) {
      notes[key] = note('hi', hi);
      v = hi;
    }
    values[key] = v;
    return v;
  };
  const choice = (key, allowed) => {
    const v = raw[key];
    values[key] = allowed.includes(v) ? v : FIELD[key].default;
    return values[key];
  };
  const mm = (v) => `${fmt(v)} mm`;

  // 1. inner size: width first; the height stays between a tenth and 4× the width
  const bi = number('innerWidth', FIELD.innerWidth.min, FIELD.innerWidth.max, (end, v) =>
    end === 'lo' ? `A largura mínima é ${mm(v)}: menos que isso não cabe o pino do encaixe.` : `A largura máxima é ${mm(v)}.`,
  );
  const hiMin = Math.max(FIELD.innerHeight.min, bi / 10);
  const hiMax = Math.min(FIELD.innerHeight.max, 4 * bi);
  const hi = number('innerHeight', hiMin, hiMax, (end, v) => {
    if (end === 'lo') return hiMin > FIELD.innerHeight.min ? `Com ${mm(bi)} de largura, a altura mínima é ${mm(v)} (um décimo da largura).` : `A altura mínima é ${mm(v)}.`;
    return hiMax < FIELD.innerHeight.max
      ? `Com ${mm(bi)} de largura, a altura máxima é ${mm(v)} (4× a largura): mais alta, o pino fica fraco para o tamanho do elo.`
      : `A altura máxima é ${mm(v)}.`;
  });

  // 2. wall: thicker for bigger chains, never more than half the inner size
  const biggest = Math.max(bi, hi);
  const smallest = Math.min(bi, hi);
  const tMin = Math.max(FIELD.wallThickness.min, 0.04 * biggest);
  const tMax = Math.max(tMin, Math.min(FIELD.wallThickness.max, Math.max(3, 0.5 * smallest)));
  number('wallThickness', tMin, tMax, (end, v) =>
    end === 'lo' ? `Para uma corrente desse tamanho, a parede mínima é ${mm(v)}.` : `Com esse tamanho interno, a parede máxima é ${mm(v)}.`,
  );
  const cs = section(values);

  // 3. click and screw head: any
  choice('clickFit', Object.keys(CLICK_FITS));
  const head = choice('screwHead', Object.keys(SCREW_HEADS));

  // 4. screw: fits the ends and suits the size of the chain
  const fits = SCREWS.map((s) => ({ key: s.key, d: s.d, ...screwFits(cs, s.key, head) }));
  const allowed = fits.filter((f) => f.ok);
  const wanted = SCREWS.some((s) => s.key === raw.screw) ? raw.screw : FIELD.screw.default;
  const wantedFit = fits.find((f) => f.key === wanted);
  if (wantedFit.ok) values.screw = wanted;
  else {
    const d = wantedFit.d;
    const pick = allowed.reduce((best, f) => (Math.abs(f.d - d) < Math.abs(best.d - d) ? f : best), allowed[0]);
    values.screw = pick.key;
    notes.screw =
      wantedFit.why === 'thin'
        ? `${wanted} é fino demais para uma corrente desse tamanho; usei ${pick.key}.`
        : `${wanted} não cabe nas pontas desta corrente; usei ${pick.key}.`;
  }
  limits.screw = { options: fits.map(({ key, ok, why }) => ({ key, ok, why })) };
  const seat = screwSeat(values.screw, head);

  // 5. inner diameter: the joints wrap it, the end of the chain sits on it, the
  //    tightest bend radius fits it, and half a turn takes at most RULES.maxLinks links
  const krMin = up(minBendRadius(cs), FIELD.bendRadius.step);
  const diOk = (Di) => Di >= 4 * seat.screw.d && bendOk(cs, seat, Di, krMin);
  const range = stretch(diOk, FIELD.innerDiameter.min, FIELD.innerDiameter.max) ?? [2 * krMin, FIELD.innerDiameter.max];
  const diMin = onStep(range[0], FIELD.innerDiameter.step, diOk, -1);
  const diMax = onStep(range[1], FIELD.innerDiameter.step, diOk, 1);
  const Di = number('innerDiameter', diMin, diMax, (end, v) => {
    if (end === 'lo') {
      return diMin <= 2 * krMin + 0.5
        ? `Com essa corrente, o diâmetro mínimo é ${mm(v)}: o dobro do menor raio de curvatura que ela faz (${mm(krMin)}).`
        : `Com essa corrente e esse parafuso, o diâmetro mínimo é ${mm(v)}: menor que isso, a ponta do cubo dá a volta nele e não imprime em pé.`;
    }
    return diMax < FIELD.innerDiameter.max - 0.5
      ? `Com essa corrente, o diâmetro máximo é ${mm(v)}: maior que isso, meia volta já passaria de ${RULES.maxLinks} elos.`
      : `O diâmetro máximo é ${mm(v)}.`;
  });

  // 6. bend radius: from what the links bend to what this hub still takes
  const krOk = (KR) => bendOk(cs, seat, Di, KR);
  const krMax = onStep(lastTrue(krOk, krMin, FIELD.bendRadius.max, 0.01), FIELD.bendRadius.step, krOk, 1);
  const KR = number('bendRadius', krMin, krMax, (end, v) => {
    if (end === 'lo') return `Com essa corrente, o raio mínimo é ${mm(v)}: cada junta dobra no máximo ${RULES.stopMaxDeg}°.`;
    return krMax >= Di / 2 - 0.5
      ? `O raio máximo é metade do diâmetro interno (${mm(v)}): maior que isso, a parede fica grande demais para o cubo.`
      : `Com esse diâmetro interno e essa corrente, o raio máximo é ${mm(v)}.`;
  });

  // 7. rotation: what this channel gives, with at most RULES.maxLinks links
  const turn = turnLimits(cs, seat, Di, KR);
  const byLinks = turn.linksMax < turn.geomMax;
  // the estimate is up to ~0.7% above what the links really reach (when the joints
  // around the hub are near their stop), hence the margin
  number('rotationDeg', FIELD.rotationDeg.min, Math.min(FIELD.rotationDeg.max, (0.985 * turn.max) / DEG - 1), (end, v) =>
    end === 'lo'
      ? `O giro mínimo é ${fmt(v, 0)}°.`
      : byLinks
        ? `Com no máximo ${RULES.maxLinks} elos, o giro máximo é ${fmt(v, 0)}°.`
        : `Com esse diâmetro interno e esse raio, o giro máximo é ${fmt(v, 0)}°. Para girar mais, aumente o diâmetro interno ou diminua o raio.`,
  );

  return { values, limits, notes };
}
