// The product rules: what the user sets, the fixed values behind it, and limits.
// Lengths are in millimetres and angles in degrees.

/**
 * How tight the click is: how much narrower the throat of the keyhole is than the
 * pin, as a fraction of the pin radius. Printers differ by ±0.1–0.2 mm, so the
 * user prints the click test (3 links) and picks the one that snapped best.
 */
export const CLICK_FITS = {
  soft: { label: 'Suave', share: 0.16 },
  normal: { label: 'Normal', share: 0.22 },
  firm: { label: 'Firme', share: 0.28 },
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

export const SCREW_HEADS = {
  socket: { label: 'Cilíndrica', long: 'cabeça cilíndrica (allen, DIN 912)' },
  flat: { label: 'Chata', long: 'cabeça chata (escareada, DIN 7991)' },
};

/** Lengths screws are sold in, for the suggestion in the shopping list. */
export const SCREW_LENGTHS = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200];

/**
 * What the page shows, in this order. Each range field has a fixed outer range here;
 * the range actually offered depends on the other values (core/limits.js), so a
 * combination that cannot be built cannot be picked.
 * - range:   slider (scale 'log' for values from small to industrial) + number box
 * - size:    two numbers, height × width
 * - options: one of a list of { value, label }
 * - screw:   one of SCREWS
 */
export const GROUPS = [
  {
    id: 'turret',
    title: 'Torre',
    fields: [
      {
        key: 'innerDiameter',
        label: 'Diâmetro interno',
        unit: 'mm',
        default: 100,
        help: 'Diâmetro do cubo: a parte do meio, que gira com a torre. A corrente enrola em volta dele.',
        kind: 'range',
        scale: 'log',
        min: 10,
        max: 3000,
        step: 1,
      },
      {
        key: 'bendRadius',
        label: 'Raio de curvatura',
        unit: 'mm',
        default: 18,
        help: 'Raio da curva em U, medido no meio da corrente (no eixo dos pinos). Maior: os fios dobram menos, mas a parede fica mais longe e os elos mais compridos.',
        kind: 'range',
        scale: 'log',
        min: 5,
        max: 1500,
        step: 0.5,
      },
      {
        key: 'rotationDeg',
        label: 'Quanto a torre gira',
        unit: '°',
        default: 400,
        help: 'De uma ponta à outra. 400° = 200° para cada lado.',
        kind: 'range',
        min: 30,
        max: 720,
        step: 5,
      },
    ],
  },
  {
    id: 'chain',
    title: 'Corrente',
    fields: [
      {
        key: 'innerSize',
        label: 'Tamanho interno',
        unit: 'mm',
        kind: 'size',
        help: 'Espaço livre para os fios. Altura: no sentido do eixo da torre. Largura: de dentro para fora.',
        parts: [
          { key: 'innerHeight', label: 'Altura', default: 10, min: 4, max: 150, step: 0.5 },
          { key: 'innerWidth', label: 'Largura', default: 10, min: 6, max: 150, step: 0.5 },
        ],
      },
      {
        key: 'wallThickness',
        label: 'Espessura das paredes',
        unit: 'mm',
        default: 1.6,
        help: 'Das laterais e das chapas de cima e de baixo de cada elo. Corrente maior pede parede mais grossa.',
        kind: 'range',
        min: 1.2,
        max: 10,
        step: 0.1,
      },
      {
        key: 'clickFit',
        label: 'Aperto do clique',
        default: 'normal',
        help: 'Imprima o “teste do clique” (3 elos) e escolha o que encaixou firme sem forçar. Normal serve para a maioria das impressoras com PETG.',
        kind: 'options',
        options: Object.entries(CLICK_FITS).map(([value, s]) => ({ value, label: s.label })),
      },
    ],
  },
  {
    id: 'screws',
    title: 'Parafusos',
    help: 'Quatro parafusos prendem as pontas da corrente: dois na parede e dois no cubo.',
    fields: [
      {
        key: 'screw',
        label: 'Diâmetro',
        default: 'M3',
        help: 'Os tamanhos que não cabem nas pontas desta corrente (ou são finos demais para ela) ficam bloqueados.',
        kind: 'screw',
      },
      {
        key: 'screwHead',
        label: 'Tipo de cabeça',
        default: 'socket',
        help: 'Cilíndrica (allen, DIN 912): fica num rebaixo. Chata (escareada, DIN 7991): fica rente à peça.',
        kind: 'options',
        options: Object.entries(SCREW_HEADS).map(([value, s]) => ({ value, label: s.label })),
      },
    ],
  },
];

/** Every value the user sets, flat: { key, default, min, max, step, kind, options }. */
export const FIELDS = GROUPS.flatMap((g) => g.fields.flatMap((f) => (f.kind === 'size' ? f.parts.map((p) => ({ ...p, kind: 'range', unit: f.unit })) : [f])));

/** Fixed design rules (not on the page). */
export const RULES = {
  stopMarginDeg: 4, // the stops allow this much more bend than the path needs
  stopMaxDeg: 50, // largest bend per joint (at least 4 links in the U-turn)
  coverageMin: 0.4, // part of each side the walls must cover with the chain straight
  maxPitchPerWidth: 4, // links at most 4× longer than wide
  maxLinks: 250, // above this the preview and the STEP files get too heavy
  endArcMaxDeg: 75, // an end of the chain curving more than this does not print standing up
  fixedExitDeg: 180, // where the fixed end sits around the turret (−x)
  nozzle: 0.4,
  density: 1.27, // PETG, g/cm³
};

export const DEFAULTS = Object.fromEntries(FIELDS.map((f) => [f.key, f.default]));
