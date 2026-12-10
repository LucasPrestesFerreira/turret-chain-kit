// The product rules: what the user sets, the fixed values behind it, and limits.
// Lengths are in millimetres and angles in degrees.

/** Chain sizes the user picks from; each sets width, height and pitch together. */
export const CHAIN_SIZES = {
  small: { label: 'Pequena', chainWidth: 10, chainHeight: 14, pitch: 9 },
  medium: { label: 'Média', chainWidth: 12, chainHeight: 16, pitch: 10 },
  large: { label: 'Grande', chainWidth: 16, chainHeight: 22, pitch: 12 },
};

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
 * How loose the joints are: the pin's radial clearance in its hole and the gap
 * between the nested plates. Printers that squeeze holes or bulge walls need more.
 */
export const JOINT_FITS = {
  tight: { label: 'Justa', pinClearance: 0.15, jointGap: 0.25 },
  normal: { label: 'Normal', pinClearance: 0.2, jointGap: 0.3 },
  loose: { label: 'Folgada', pinClearance: 0.3, jointGap: 0.4 },
};

/**
 * Wires that usually go up an FTC turret. d is the diameter of a round wire with the
 * same cross-section (for how full the channel gets); size is the widest side (to
 * see if it passes at all). Approximate: measure yours if in doubt.
 */
export const CABLE_TYPES = {
  servo: { label: 'Cabo de servo (3 fios)', d: 2.2, size: 3.3 },
  motor: { label: 'Cabo de motor (18 AWG)', d: 3.2, size: 4.0 },
  encoder: { label: 'Encoder (4 fios)', d: 2.5, size: 4.4 },
  sensor: { label: 'Sensor / I2C', d: 2.5, size: 4.4 },
  usb: { label: 'USB (câmera)', d: 4.0, size: 4.0 },
  wire22: { label: 'Fio solto 22 AWG', d: 1.6, size: 1.6 },
  wire18: { label: 'Fio solto 18 AWG', d: 2.2, size: 2.2 },
  custom: { label: 'Outro (mm)', d: 3, size: 3 },
};

/** What to generate: everything, or only the chain and its two ends. */
export const PART_SETS = {
  all: { label: 'Tudo' },
  chain: { label: 'Só corrente e pontas' },
};

/**
 * What the page shows. Everything else uses the values in SETTINGS below.
 * - range:   slider from min to max in steps of step
 * - options: one of a list of { value, label }
 * A group with `cables` shows the wire list; one with `advanced` starts closed.
 */
export const GROUPS = [
  {
    id: 'turret',
    title: 'Torre',
    fields: [
      {
        key: 'hubDiameter',
        label: 'Diâmetro do cubo',
        unit: 'mm',
        default: 80,
        help: 'Peça que gira junto com a torre. A corrente enrola nela.',
        kind: 'range',
        min: 30,
        max: 200,
        step: 1,
      },
      {
        key: 'wallDiameter',
        label: 'Diâmetro da parede',
        unit: 'mm',
        default: 170,
        help: 'Parede fixa no chassi, em volta do cubo.',
        kind: 'range',
        min: 60,
        max: 320,
        step: 1,
      },
      {
        key: 'rotationDeg',
        label: 'Quanto a torre gira',
        unit: '°',
        default: 400,
        help: 'De uma ponta à outra. 400° = 200° para cada lado.',
        kind: 'range',
        min: 90,
        max: 540,
        step: 10,
      },
      {
        key: 'fixedExitDeg',
        label: 'Saída dos fios',
        unit: '°',
        default: 180,
        help: 'Gira a ponta fixa na parede. Vire a saída (a peça azul-clara) para o lado em que os fios seguem no robô.',
        kind: 'range',
        min: 0,
        max: 355,
        step: 5,
      },
    ],
  },
  {
    id: 'chain',
    title: 'Corrente',
    fields: [
      {
        key: 'chainSize',
        label: 'Tamanho',
        default: 'medium',
        help: 'Maior = cabe mais fio, mas precisa de mais espaço entre o cubo e a parede.',
        kind: 'options',
        options: Object.entries(CHAIN_SIZES).map(([value, s]) => ({ value, label: s.label })),
      },
      {
        key: 'clickFit',
        label: 'Aperto do clique',
        default: 'normal',
        help: 'Imprima o “teste do clique” (3 elos) e escolha o que encaixou firme sem forçar. Normal serve para a maioria das impressoras com PETG.',
        kind: 'options',
        options: Object.entries(CLICK_FITS).map(([value, s]) => ({ value, label: s.label })),
      },
      {
        key: 'jointFit',
        label: 'Folga das juntas',
        default: 'normal',
        help: 'Se no teste do clique a junta girou dura, use Folgada; se ficou bamba, Justa.',
        kind: 'options',
        options: Object.entries(JOINT_FITS).map(([value, s]) => ({ value, label: s.label })),
      },
    ],
  },
  {
    id: 'cables',
    title: 'Fios',
    cables: true,
    help: 'Os fios que sobem pela torre. O site confere se cabem no vão da corrente. Passe os fios pelos elos antes de crimpar os conectores, ou use conectores pequenos.',
    fields: [],
  },
  {
    id: 'advanced',
    title: 'Avançado',
    advanced: true,
    fields: [
      {
        key: 'partsSet',
        label: 'Peças',
        default: 'all',
        help: 'Só corrente e pontas: sem base, cubo e tampa, para quem faz o suporte no CAD do robô (o conjunto montado em STEP mostra onde vão as pontas).',
        kind: 'options',
        options: Object.entries(PART_SETS).map(([value, s]) => ({ value, label: s.label })),
      },
      {
        key: 'turnCenter',
        label: 'Meio do giro',
        unit: '°',
        default: 0,
        help: 'Desloca a faixa de giro. Com 400° e o meio em +90°, a torre vai de −110° a +290°. O 0° (torre para a frente) sempre fica dentro da faixa.',
        kind: 'range',
        min: -180,
        max: 180,
        step: 5,
      },
      {
        key: 'heightExtra',
        label: 'Altura da corrente',
        unit: 'mm',
        default: 0,
        help: 'A mais (ou a menos) que a altura do tamanho escolhido. Mais alta = cabe mais fio, mas a torre fica mais alta.',
        kind: 'range',
        min: -4,
        max: 12,
        step: 1,
      },
    ],
  },
];

export const FIELDS = GROUPS.flatMap((g) => g.fields);

/** Every parameter of the generator: [default, min, max]. Not shown on the page. */
export const SETTINGS = {
  hubDiameter: [80, 20, 300],
  wallDiameter: [170, 40, 400],
  rotationDeg: [400, 30, 720],
  fixedExitDeg: [180, -180, 360],
  chainWidth: [12, 6, 40],
  chainHeight: [16, 6, 60],
  pitch: [10, 4, 40],
  floorThickness: [2.4, 1, 6],
  outerWallThickness: [2.4, 1, 6],
  hubWallThickness: [2.4, 1, 6],
  lidThickness: [2, 1, 5],
  radialGap: [0.6, 0.2, 3],
  topClearance: [0.8, 0.2, 3],
  hubAbove: [2, 0.5, 30],
  plateThickness: [1.8, 1, 4],
  chainWallThickness: [1.6, 0.8, 4],
  jointGap: [0.3, 0.1, 1],
  pinClearance: [0.2, 0, 0.6],
  pinInterference: [0, 0, 0.8], // 0 = from the click fit above
  terminalScrewPilot: [2.5, 1.5, 5],
  terminalScrewHole: [3.4, 2, 6],
  stopMarginDeg: [4, 0, 15],
  turnCenter: [0, -360, 360],
  heightExtra: [0, -10, 30],
  baseHoles: [4, 0, 12],
  baseHoleDiameter: [4.3, 2, 8],
  baseHoleAngle: [45, -180, 360],
  hubHoles: [4, 0, 12],
  hubHoleDiameter: [4.3, 2, 8],
  hubBoltCircle: [0, 0, 300],
  hubHoleAngle: [0, -180, 360],
  nozzle: [0.4, 0.2, 1],
  density: [1.27, 0.8, 2],
};

export const DEFAULTS = {
  ...Object.fromEntries(Object.entries(SETTINGS).map(([k, [v]]) => [k, v])),
  chainSize: 'medium',
  clickFit: 'normal',
  jointFit: 'normal',
  partsSet: 'all',
};
