// The product rules: modes, defaults and the fields of each panel.
// Lengths are in millimetres and angles in degrees.

export const MODES = ['iniciante', 'pro'];
export const MODE_LABELS = { iniciante: 'Iniciante', pro: 'Pro' };

const range = (min, max, step) => ({ kind: 'range', min, max, step });
const opts = (...options) => ({ kind: 'options', options });
const o = (value, label) => ({ value, label });

/**
 * Fields. Each field says, per mode, how the user can set it:
 * - range:   slider from min to max in steps of step
 * - options: one of a list of { value, label }
 * A field without a spec for a mode is hidden there and uses its default.
 */
export const GROUPS = [
  {
    id: 'turret',
    title: 'Torre e canal',
    summary: 'O cubo gira com a torre; a parede fica presa no chassi. A corrente mora no canal entre os dois.',
    fields: [
      {
        key: 'hubDiameter',
        label: 'Diâmetro do cubo (gira)',
        unit: 'mm',
        default: 80,
        help: 'Diâmetro externo do cubo preso à torre. A corrente enrola em volta dele.',
        iniciante: range(30, 200, 1),
        pro: range(20, 300, 0.5),
      },
      {
        key: 'wallDiameter',
        label: 'Diâmetro da parede (fixa)',
        unit: 'mm',
        default: 170,
        help: 'Diâmetro interno da parede presa ao chassi. O canal precisa ter pelo menos 3× a largura da corrente.',
        iniciante: range(60, 320, 1),
        pro: range(40, 400, 0.5),
      },
      {
        key: 'rotationDeg',
        label: 'Giro da torre (total)',
        unit: '°',
        default: 400,
        help: 'Giro de um batente ao outro. 400° = ±200° a partir do centro.',
        iniciante: range(90, 540, 10),
        pro: range(30, 720, 5),
      },
      {
        key: 'fixedExitDeg',
        label: 'Posição da saída fixa',
        unit: '°',
        default: 180,
        help: 'Onde os cabos saem da parede fixa (0° = eixo +X da peça).',
        iniciante: range(-180, 180, 15),
        pro: range(-180, 180, 1),
      },
      { key: 'floorThickness', label: 'Espessura do fundo', unit: 'mm', default: 2.4, pro: range(1, 6, 0.1) },
      { key: 'outerWallThickness', label: 'Espessura da parede', unit: 'mm', default: 2.4, pro: range(1, 6, 0.1) },
      { key: 'hubWallThickness', label: 'Espessura do cubo', unit: 'mm', default: 2.4, pro: range(1, 6, 0.1) },
      { key: 'lidThickness', label: 'Espessura da tampa', unit: 'mm', default: 2, pro: range(1, 5, 0.1) },
      {
        key: 'radialGap',
        label: 'Folga entre cubo e peças fixas',
        unit: 'mm',
        default: 0.6,
        help: 'Folga radial entre o cubo, o fundo e a tampa.',
        pro: range(0.2, 3, 0.05),
      },
      {
        key: 'topClearance',
        label: 'Folga acima da corrente',
        unit: 'mm',
        default: 0.8,
        pro: range(0.2, 3, 0.05),
      },
      {
        key: 'hubAbove',
        label: 'Cubo acima da tampa',
        unit: 'mm',
        default: 2,
        help: 'Quanto o cubo sobe acima da tampa, para a placa da torre não raspar nela.',
        pro: range(0.5, 30, 0.5),
      },
    ],
  },
  {
    id: 'chain',
    title: 'Corrente',
    summary: 'Elos A e B alternados, presos por pinos. Os batentes de cada junta são calculados pelo canal.',
    fields: [
      {
        key: 'chainWidth',
        label: 'Largura da corrente',
        unit: 'mm',
        default: 12,
        help: 'Medida no plano do giro (radial). Corrente estreita faz a curva em U com folga.',
        iniciante: range(8, 24, 0.5),
        pro: range(6, 40, 0.1),
      },
      {
        key: 'chainHeight',
        label: 'Altura da corrente',
        unit: 'mm',
        default: 16,
        help: 'Medida ao longo do eixo da torre. Mais altura = mais espaço para os cabos.',
        iniciante: range(10, 40, 0.5),
        pro: range(6, 60, 0.1),
      },
      {
        key: 'pitch',
        label: 'Passo do elo',
        unit: 'mm',
        default: 10,
        help: 'Distância entre os dois pinos de um elo. Passo menor = curva mais suave e mais elos.',
        iniciante: range(6, 20, 0.5),
        pro: range(4, 40, 0.1),
      },
      {
        key: 'pinDiameter',
        label: 'Pino',
        unit: 'mm',
        default: 1.75,
        iniciante: opts(o(1.75, 'Filamento 1,75 mm'), o(2, 'Parafuso M2')),
        pro: range(1, 4, 0.05),
      },
      {
        key: 'lipWidth',
        label: 'Aba que segura os cabos',
        unit: 'mm',
        default: 1.2,
        help: 'Aba no topo das laterais. Os cabos entram por cima com um pouco de pressão.',
        iniciante: opts(o(0, 'Sem aba'), o(1.2, 'Com aba')),
        pro: range(0, 4, 0.1),
      },
      { key: 'plateThickness', label: 'Espessura da base do elo', unit: 'mm', default: 1.6, pro: range(0.8, 4, 0.1) },
      { key: 'chainWallThickness', label: 'Espessura das laterais', unit: 'mm', default: 1.6, pro: range(0.8, 4, 0.1) },
      {
        key: 'jointGap',
        label: 'Folga vertical da junta',
        unit: 'mm',
        default: 0.3,
        help: 'Espaço entre as chapas sobrepostas de dois elos vizinhos.',
        pro: range(0.1, 1, 0.05),
      },
      {
        key: 'pinClearance',
        label: 'Folga do furo do pino',
        unit: 'mm',
        default: 0.2,
        pro: range(0, 0.6, 0.05),
      },
      {
        key: 'stopMarginDeg',
        label: 'Folga dos batentes',
        unit: '°',
        default: 4,
        help: 'Ângulo extra, além do mínimo necessário, em cada junta.',
        pro: range(0, 15, 0.5),
      },
    ],
  },
  {
    id: 'mount',
    title: 'Fixação',
    summary: 'Parafusos longos prendem tampa e base juntas no chassi; o cubo vai parafusado na torre.',
    fields: [
      {
        key: 'baseHoles',
        label: 'Furos da base',
        unit: '',
        default: 4,
        iniciante: opts(o(3, '3'), o(4, '4'), o(6, '6')),
        pro: range(0, 12, 1),
      },
      {
        key: 'baseHoleDiameter',
        label: 'Parafuso da base',
        unit: 'mm',
        default: 4.3,
        iniciante: opts(o(3.4, 'M3'), o(4.3, 'M4')),
        pro: range(2, 8, 0.05),
      },
      { key: 'baseHoleAngle', label: 'Ângulo do 1º furo da base', unit: '°', default: 45, pro: range(-180, 180, 1) },
      {
        key: 'hubHoles',
        label: 'Furos do cubo',
        unit: '',
        default: 4,
        iniciante: opts(o(3, '3'), o(4, '4'), o(6, '6')),
        pro: range(0, 12, 1),
      },
      {
        key: 'hubHoleDiameter',
        label: 'Parafuso do cubo',
        unit: 'mm',
        default: 4.3,
        iniciante: opts(o(3.4, 'M3'), o(4.3, 'M4')),
        pro: range(2, 8, 0.05),
      },
      {
        key: 'hubBoltCircle',
        label: 'Círculo de furos do cubo',
        unit: 'mm',
        default: 0,
        help: 'Diâmetro do círculo de furos. 0 = encostado na parede do cubo.',
        zeroLabel: 'automático',
        pro: range(0, 300, 0.5),
      },
      { key: 'hubHoleAngle', label: 'Ângulo do 1º furo do cubo', unit: '°', default: 0, pro: range(-180, 180, 1) },
    ],
  },
  {
    id: 'print',
    title: 'Impressão',
    summary: 'Usado para avisar paredes finas e estimar o peso.',
    fields: [
      {
        key: 'nozzle',
        label: 'Bico da impressora',
        unit: 'mm',
        default: 0.4,
        iniciante: opts(o(0.4, '0,4 mm'), o(0.6, '0,6 mm')),
        pro: range(0.2, 1, 0.05),
      },
      {
        key: 'density',
        label: 'Densidade do material',
        unit: 'g/cm³',
        default: 1.27,
        help: 'PETG ≈ 1,27; PLA ≈ 1,24; nylon ≈ 1,14.',
        pro: range(0.8, 2, 0.01),
      },
    ],
  },
];

export const FIELDS = GROUPS.flatMap((g) => g.fields);

export const DEFAULTS = Object.fromEntries(FIELDS.map((f) => [f.key, f.default]));

/** Cables that pass through the chain: { label, qty, d } with d the outside diameter. */
export const DEFAULT_CABLES = [
  { label: 'Motor (2 vias)', qty: 2, d: 4 },
  { label: 'Encoder', qty: 2, d: 3 },
  { label: 'Servo', qty: 1, d: 3 },
];

export const CABLE_LIMITS = { rows: 20, qty: [0, 50], d: [0.5, 30] };

/** How a field behaves in a mode: a range, options, or hidden at its default. */
export function fieldMode(field, mode) {
  return field[mode] ?? { kind: 'fixed', hidden: true, value: field.default };
}
