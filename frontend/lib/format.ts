// Display formatting only. No metric is ever computed in the browser.
export const fmt = (value: number | null | undefined, digits = 3): string =>
  value === null || value === undefined || Number.isNaN(value) ? "-" : value.toFixed(digits);

export const fmtWeight = (value: number): string => (Number.isInteger(value) ? String(value) : value.toFixed(2));

export const cx = (...parts: (string | false | null | undefined)[]): string => parts.filter(Boolean).join(" ");
