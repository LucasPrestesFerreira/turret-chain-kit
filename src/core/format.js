// Numbers as the page shows them (Brazilian Portuguese: comma for decimals).

export const fmt = (v, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '–';
