// Pay equity and pay range mathematics: no I/O, no access rules. Method and worked examples: docs/PAY_METHODS.md.
export const MIN_SIDE = 5, TOLERANCE = 1, T_LIMIT = 2;
const sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => sum(a) / a.length;
const variance = (a, m = mean(a)) => (a.length > 1 ? sum(a.map((x) => (x - m) ** 2)) / (a.length - 1) : 0);
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/** Pay of side `a` against side `b` in one comparable group. */
export function groupGap(a, b) {
  if (a.length < MIN_SIDE || b.length < MIN_SIDE) return { status: 'few', gap: null, t: null };
  const ma = mean(a), mb = mean(b), se = Math.sqrt(variance(a, ma) / a.length + variance(b, mb) / b.length), gap = ((ma - mb) / mb) * 100, t = se ? (ma - mb) / se : ma === mb ? 0 : Infinity * Math.sign(ma - mb);
  return { status: Math.abs(gap) < TOLERANCE ? 'ok' : Math.abs(t) >= T_LIMIT ? 'gap' : 'watch', gap: r2(gap), t: Number.isFinite(t) ? r2(t) : null };
}

/** Invert a small symmetric matrix; null when it cannot be done. */
function invert(m) {
  const n = m.length, a = m.map((r, i) => [...r, ...r.map((_, j) => (i === j ? 1 : 0))]);
  for (let i = 0; i < n; i++) {
    let p = i; for (let k = i + 1; k < n; k++) if (Math.abs(a[k][i]) > Math.abs(a[p][i])) p = k;
    if (Math.abs(a[p][i]) < 1e-9) return null; [a[i], a[p]] = [a[p], a[i]];
    const d = a[i][i]; for (let j = 0; j < 2 * n; j++) a[i][j] /= d;
    for (let k = 0; k < n; k++) if (k !== i) { const f = a[k][i]; if (f) for (let j = 0; j < 2 * n; j++) a[k][j] -= f * a[i][j]; }
  }
  return a.map((r) => r.slice(n));
}
/**
 * Regression of ln(pay) on side (1 = first side) and the other factors, comparing people only within their group.
 * rows: [{ group, pay, first: 0|1, x: [numbers] }]. Returns the gap in % with its 95% range, or null when it cannot be measured.
 */
export function adjustedGap(rows) {
  const groups = new Map(); for (const r of rows) { const g = groups.get(r.group); if (g) g.push(r); else groups.set(r.group, [r]); }
  const k = 1 + (rows[0]?.x.length || 0), XX = Array.from({ length: k }, () => Array(k).fill(0)), Xy = Array(k).fill(0), all = []; let used = 0;
  for (const g of groups.values()) {
    if (g.length < 2) continue; used++;
    const v = g.map((r) => [Math.log(r.pay), r.first, ...r.x]), m = v[0].map((_, j) => mean(v.map((x) => x[j])));
    for (const x of v) { const c = x.map((y, j) => y - m[j]); all.push(c); for (let i = 0; i < k; i++) { Xy[i] += c[i + 1] * c[0]; for (let j = 0; j < k; j++) XX[i][j] += c[i + 1] * c[j + 1]; } }
  }
  const keep = XX.map((r, i) => i).filter((i) => XX[i][i] > 1e-9), df = all.length - used - keep.length; if (keep[0] !== 0 || df < 10) return null;
  const inv = invert(keep.map((i) => keep.map((j) => XX[i][j]))); if (!inv) return null;
  const b = inv.map((r) => sum(r.map((x, j) => x * Xy[keep[j]]))), rss = sum(all.map((c) => (c[0] - sum(b.map((x, j) => x * c[keep[j] + 1]))) ** 2)), se = Math.sqrt((rss / df) * inv[0][0]), pct = (x) => r2((Math.exp(x) - 1) * 100);
  return { gap: pct(b[0]), lo: pct(b[0] - 1.96 * se), hi: pct(b[0] + 1.96 * se), n: all.length };
}

/**
 * Raises that bring the average of the lower-paid side to within `target` % of `ref`, the other side's average.
 * low: [{ id, pay, max, can }]. Returns Map id -> raise in % of pay (2 decimals); people without a raise are left out.
 */
export function closeGap(low, ref, { target = TOLERANCE, cap = 5 } = {}) {
  const need = ref * (1 - target / 100) * low.length - sum(low.map((p) => p.pay)), out = new Map(); if (need <= 0) return out;
  const who = low.filter((p) => p.can && p.pay < ref).map((p) => ({ ...p, short: ref - p.pay, room: Math.max(0, Math.min((p.pay * cap) / 100, p.max - p.pay)) }));
  const given = (k) => sum(who.map((p) => Math.min(p.room, p.short * k)));
  let lo = 0, hi = 1; while (given(hi) < need && hi < 1e6) hi *= 2;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (given(m) < need) lo = m; else hi = m; }
  for (const p of who) { const up = Math.min(p.room, p.short * Math.min(hi, 1)), pct = up >= p.room - 1e-9 ? Math.floor((up / p.pay) * 10000 + 1e-6) / 100 : r2((up / p.pay) * 100); if (pct > 0) out.set(p.id, pct); }
  return out;
}

/** Survey value moved from the survey date to the effective date. */
export function aged(value, yearlyPct, from, to) {
  const a = new Date(from), b = new Date(to), months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
  return value * (1 + yearlyPct / 100) ** (Math.max(0, months) / 12);
}
/** Range around a midpoint. `step` is the rounding of the midpoint: 100, or 10 for the 3-decimal currencies. */
export function buildRange(p50, { position = 100, spread = 20, step = 100 } = {}) {
  const mid = Math.max(step, Math.round((p50 * position) / 100 / step) * step);
  return { min: Math.round(mid * (1 - spread / 100)), mid, max: Math.round(mid * (1 + spread / 100)) };
}
