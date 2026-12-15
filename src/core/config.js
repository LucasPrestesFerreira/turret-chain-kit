// The product rules: what the user sets, the fixed values behind it, and limits.
// Lengths are in millimetres and angles in degrees.

/**
 * How tight the click is: how much narrower the throat of the keyhole is than the
 * pin, as a fraction of the pin radius. Printers differ by ±0.1–0.2 mm, so the
 * user prints the click test (3 links) and picks the one that snapped best.
 * (All the words on the page are in i18n.js.)
 */
export const CLICK_FITS = {
  soft: { share: 0.16 },
  normal: { share: 0.22 },
  firm: { share: 0.28 },
};

/**
 * Metric screws that hold the two ends of the chain. clearance: through hole
 * (ISO 273, medium); socket: cylindrical head with hex socket (ISO 4762 / DIN 912),
 * head diameter and height; flat: countersunk head, 90° (ISO 10642 / DIN 7991),
 * largest head diameter.
 */
export const SCREWS = [
  { key: 'M2', d: 2, clearance: 2.4, socket: { d: 3.8, k: 2 }, flat: { d: 4.4 } },
  { key: 'M2.5', d: 2.5, clearance: 2.9, socket: { d: 4.5, k: 2.5 }, flat: { d: 5.5 } },
  { key: 'M3', d: 3, clearance: 3.4, socket: { d: 5.5, k: 3 }, flat: { d: 6.72 } },
  { key: 'M4', d: 4, clearance: 4.5, socket: { d: 7, k: 4 }, flat: { d: 8.96 } },
  { key: 'M5', d: 5, clearance: 5.5, socket: { d: 8.5, k: 5 }, flat: { d: 11.2 } },
  { key: 'M6', d: 6, clearance: 6.6, socket: { d: 10, k: 6 }, flat: { d: 13.44 } },
  { key: 'M8', d: 8, clearance: 9, socket: { d: 13, k: 8 }, flat: { d: 17.92 } },
  { key: 'M10', d: 10, clearance: 11, socket: { d: 16, k: 10 }, flat: { d: 22.4 } },
  { key: 'M12', d: 12, clearance: 13.5, socket: { d: 18, k: 12 }, flat: { d: 26.88 } },
];

export const SCREW_HEADS = ['socket', 'flat'];

/** Lengths screws are sold in, for the suggestion in the shopping list. */
export const SCREW_LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200];

/**
 * What the page shows, in this order (labels and help in i18n.js). Each range field
 * has a fixed outer range here; the range actually offered depends on the other
 * values (core/limits.js), so a combination that cannot be built cannot be picked.
 * - range:   slider (scale 'log' for values from small to industrial) + number box
 * - size:    two numbers, height × width
 * - options: one of a list of values (some may be unavailable: limits.js)
 * - screw:   one of SCREWS
 */
export const GROUPS = [
  {
    id: 'turret',
    fields: [
      { key: 'innerDiameter', unit: 'mm', default: 100, kind: 'range', scale: 'log', min: 10, max: 3000, step: 1 },
      { key: 'bendRadius', unit: 'mm', default: 30, kind: 'range', scale: 'log', min: 5, max: 1500, step: 0.5 },
      { key: 'rotationDeg', unit: '°', default: 400, kind: 'range', min: 30, max: 720, step: 5 },
    ],
  },
  {
    id: 'chain',
    fields: [
      {
        key: 'innerSize',
        unit: 'mm',
        kind: 'size',
        parts: [
          { key: 'innerHeight', default: 10, min: 4, max: 150, step: 0.5 },
          { key: 'innerWidth', default: 10, min: 6, max: 150, step: 0.5 },
        ],
      },
      { key: 'separators', default: 0, kind: 'options', options: [0, 1, 2, 3] },
      { key: 'wallThickness', unit: 'mm', default: 1.6, kind: 'range', min: 1.2, max: 10, step: 0.1 },
      { key: 'clickFit', default: 'normal', kind: 'options', options: Object.keys(CLICK_FITS) },
    ],
  },
  {
    id: 'screws',
    fields: [
      { key: 'screw', default: 'M3', kind: 'screw' },
      { key: 'screwHead', default: 'socket', kind: 'options', options: SCREW_HEADS },
      { key: 'screwCount', default: 2, kind: 'options', options: [2, 1] },
    ],
  },
];

/** Every value the user sets, flat: { key, default, min, max, step, kind, options }. */
export const FIELDS = GROUPS.flatMap((g) => g.fields.flatMap((f) => (f.kind === 'size' ? f.parts.map((p) => ({ ...p, kind: 'range', unit: f.unit })) : [f])));

/** Fixed design rules (not on the page). */
export const RULES = {
  stopMarginDeg: 4, // the stops allow this much more bend than the path needs
  stopMaxDeg: 30, // largest bend per joint: a round U (7 links or more) with the sides closed
  coverageMin: 0.4, // part of each side the walls must cover with the chain straight
  maxLinks: 250, // above this the preview and the STEP files get too heavy
  endArcMaxDeg: 75, // an end of the chain may not wrap more than this around the hub or along the wall
  levelMin: 3, // separators: each level of the inner height at least this tall (mm)
  fixedExitDeg: 180, // where the fixed end sits around the turret (−x)
  nozzle: 0.4,
  density: 1.27, // PETG, g/cm³
};

export const DEFAULTS = Object.fromEntries(FIELDS.map((f) => [f.key, f.default]));
