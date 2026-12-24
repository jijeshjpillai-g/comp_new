// Input validation helpers. Every function throws HttpError(400) with a precise message.
import { HttpError } from './errors.js';
const bad = (m) => { throw new HttpError(400, m); };

export function num(v, { min = -Infinity, max = Infinity, name = 'value', int = false } = {}) {
  if (v === '' || v === null || v === undefined || typeof v === 'boolean') bad(`${name} must be a number`);
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) bad(`${name} must be a finite number`);
  if (int && !Number.isInteger(n)) bad(`${name} must be a whole number`);
  if (n < min || n > max) bad(`${name} must be between ${min} and ${max}`);
  return n;
}
export function isoDate(v, name = 'date') {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) bad(`${name} must be YYYY-MM-DD`);
  const d = new Date(v + 'T00:00:00Z');
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) bad(`${name} is not a real date`);
  if (d.getUTCFullYear() < 2000 || d.getUTCFullYear() > 2100) bad(`${name} out of range (2000–2100)`);
  return v;
}
export function oneOf(v, allowed, name) { if (!allowed.includes(v)) bad(`${name} must be one of: ${allowed.join(', ')}`); return v; }

/** Returns an error string, or null when the matrix is complete and ordered. */
export function matrixError(m, cap = 100, bands = 4) {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return 'matrix must be an object keyed by rating 1–5';
  for (const p of [1, 2, 3, 4, 5]) {
    const row = m[p];
    if (!Array.isArray(row) || row.length !== bands) return `matrix[${p}] must have exactly ${bands} compa-ratio bands`;
    for (let j = 0; j < bands; j++) {
      const g = row[j];
      if (!Array.isArray(g) || g.length !== 3 || g.some((x) => typeof x !== 'number' || !Number.isFinite(x))) return `matrix[${p}][${j}] must be [min, target, max] numbers`;
      if (g[0] < 0 || g[2] > cap) return `matrix[${p}][${j}] must be within 0–${cap}`;
      if (!(g[0] <= g[1] && g[1] <= g[2])) return `matrix[${p}][${j}] needs min ≤ target ≤ max`;
    }
  }
  const extra = Object.keys(m).filter((k) => !['1', '2', '3', '4', '5'].includes(k));
  return extra.length ? `matrix has unknown ratings: ${extra.join(', ')}` : null;
}
