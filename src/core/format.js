// Numbers as the page shows them, in the language picked (i18n.js sets the locale).

let locale = 'pt-BR';

export function setLocale(l) {
  locale = l;
}

export const fmt = (v, d = 1) =>
  Number.isFinite(v) ? v.toLocaleString(locale, { maximumFractionDigits: d, minimumFractionDigits: 0 }) : '–';
