// Approval routes, eligibility rules and unusual entries: no I/O, no access rules. Method and worked examples: docs/ASSISTANT_METHODS.md.
import { HttpError } from './errors.js';
import * as V from './validate.js';
import { bandOf, compaRatio, salB } from './engine.js';

const bad = (m) => { throw new HttpError(400, m); };
const rulesList = (v) => (Array.isArray(v) && v.length <= 10 && v.every((r) => r && typeof r === 'object' && !Array.isArray(r)) ? v : bad('rules must be a list of up to 10'));

/* ---------------- approval routes ---------------- */
export const STEPS = ['above', 'hr', 'exec'];
/** Condition -> what its number may be; null when it has none. */
const WHEN = { always: null, over: null, promotions: { min: 1, max: 1000, int: true }, flags: { min: 1, max: 1000, int: true }, spend: { min: 0, max: 1e9 }, raise: { min: 0, max: 100 } };
export function approvalRules(list, divisions) {
  return rulesList(list).map((r) => {
    const when = V.oneOf(r.when, Object.keys(WHEN), 'when'), out = { when, need: V.oneOf(r.need, STEPS, 'need') };
    if (WHEN[when]) out.value = V.num(r.value, { ...WHEN[when], name: 'The number in the rule' });
    if (r.division) out.division = V.oneOf(r.division, divisions, 'division'); return out;
  });
}
const matches = (r, f) => (!r.division || r.division === f.division) && (r.when === 'always' || (r.when === 'over' ? f.over : r.when === 'promotions' || r.when === 'flags' ? f[r.when] >= r.value : f[r.when] > r.value));
export const ruleMatches = matches;
/** Extra steps for a worksheet, each once and in a fixed order. facts: { over, promotions, flags, spend, raise, division } */
export const extraSteps = (rules, facts) => STEPS.filter((s) => (rules || []).some((r) => r.need === s && matches(r, facts)));

/* ---------------- eligibility ---------------- */
/** Whole months from one ISO date to another. */
export function fullMonths(from, to) { const [y, m, d] = from.split('-').map(Number), [Y, M, D] = to.split('-').map(Number); return (Y - y) * 12 + M - m - (D < d ? 1 : 0); }
const LISTS = { grade: 'grades', country: 'countries', family: 'families', division: 'divisions' };
export const REASONS = { hired: 'Hired too recently', increase: 'Had a raise too recently', rating: 'Rating too low', grade: 'Grade not included', country: 'Country not included', family: 'Job family not included', division: 'Division not included' };
export const LEAVING = 'Leaving the company', CEO = 'Executive – Board comp committee';
export function eligibilityRules(list, options) {
  return rulesList(list).map((r) => {
    const kind = V.oneOf(r.kind, Object.keys(REASONS), 'kind'), out = { kind };
    if (LISTS[kind]) { const all = options[LISTS[kind]]; if (!Array.isArray(r.list) || !r.list.length || r.list.length > all.length) bad(`Choose at least one ${kind === 'family' ? 'job family' : kind}`); out.list = [...new Set(r.list.map((x) => V.oneOf(kind === 'grade' ? Number(x) : x, all, kind)))]; }
    else out.value = V.num(r.value, { min: 1, max: kind === 'rating' ? 4 : 60, int: true, name: kind === 'rating' ? 'Rating' : 'Months' });
    if (r.reason !== undefined && r.reason !== null && typeof r.reason !== 'string') bad('reason must be text'); const why = (r.reason || '').trim(); if (why.length > 80) bad('A reason can have at most 80 characters');
    if ([LEAVING, CEO].includes(why)) bad('Use a different reason'); out.reason = why || REASONS[kind]; return out;
  });
}
const hits = (r, e, on) => (r.kind === 'hired' ? fullMonths(e.hireDate, on) < r.value : r.kind === 'increase' ? !!e.lastIncreaseDate && fullMonths(e.lastIncreaseDate, on) < r.value : r.kind === 'rating' ? e.perf <= r.value : r.list.includes(r.kind === 'grade' ? e.grade : e[r.kind]));
/** The first rule that leaves this person out, or null when they are eligible. */
export const leftOutBy = (rules, e, effectiveDate) => rules.find((r) => hits(r, e, effectiveDate)) || null;

/* ---------------- unusual entries ---------------- */
export const UNUSUAL = { peers: 8, times: 3, floor: 0.5, order: 1, flat: 5, flatRatings: 3, lump: 10, notes: 5 };
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };
/**
 * teams: [{ mgr: row|null, id, rows: [{ e, input, r }] }] where mgr is the manager's own row, or null when the viewer may not see it.
 * Returns [{ code, empId?, mgrId, p }], where p holds the values for the sentence on screen.
 */
export function findUnusual(teams) {
  const out = [], groups = new Map(), U = UNUSUAL, r1 = (n) => Math.round((n + Number.EPSILON) * 100) / 100, planned = (x) => x.input.merit !== undefined;
  for (const t of teams) {
    const rows = t.rows.filter((x) => x.e.eligible), merit = rows.filter(planned).map((x) => ({ x, m: x.r.merit, band: bandOf(compaRatio(x.e)).label })), plain = merit.filter(({ x }) => !x.r.promoAmt);
    for (const y of merit) { const k = `${y.x.e.perf}|${y.band}`; if (!groups.has(k)) groups.set(k, []); groups.get(k).push({ ...y, mgrId: t.id }); }
    for (const a of plain) { let best = null; for (const b of plain) if (b.x.e.perf < a.x.e.perf && b.band === a.band && b.m - a.m >= U.order - 1e-9 && (!best || b.m > best.m)) best = b; if (best) out.push({ code: 'ORDER', empId: a.x.e.id, mgrId: t.id, otherId: best.x.e.id, p: { m: a.m, perf: a.x.e.perf, other: best.x.e.name, m2: best.m, perf2: best.x.e.perf } }); }
    if (merit.length >= U.flat && merit[0].m > 0 && merit.every((y) => y.m === merit[0].m) && new Set(merit.map((y) => y.x.e.perf)).size >= U.flatRatings) out.push({ code: 'FLAT', mgrId: t.id, p: { n: merit.length, m: merit[0].m } });
    const notes = new Map();
    for (const x of rows) {
      if (x.r.lump > (x.e.salary * U.lump) / 100) out.push({ code: 'LUMP', empId: x.e.id, mgrId: t.id, p: { pct: r1((x.r.lump / x.e.salary) * 100), limit: U.lump } });
      if (t.mgr && x.e.country === t.mgr.e.country && x.r.newSalary / (x.e.fx || 1) > t.mgr.r.newSalary / (t.mgr.e.fx || 1) && salB(x.e) <= salB(t.mgr.e)) out.push({ code: 'ABOVE_MANAGER', empId: x.e.id, mgrId: t.id, otherId: t.id, p: {} });
      const n = (x.input.note || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (n) notes.set(n, (notes.get(n) || 0) + 1);
    }
    for (const [, n] of notes) if (n >= U.notes) out.push({ code: 'SAME_NOTE', mgrId: t.id, p: { n } });
  }
  for (const g of groups.values()) {
    if (g.length < U.peers) continue; const mid = median(g.map((y) => y.m)), limit = U.times * Math.max(U.floor, 1.4826 * median(g.map((y) => Math.abs(y.m - mid))));
    for (const y of g) if (Math.abs(y.m - mid) > limit + 1e-9) out.push({ code: 'FAR', empId: y.x.e.id, mgrId: y.mgrId, size: Math.abs(y.m - mid), p: { m: y.m, mid: r1(mid), n: g.length, perf: y.x.e.perf } });
  }
  const RANK = ['FAR', 'ORDER', 'ABOVE_MANAGER', 'LUMP', 'FLAT', 'SAME_NOTE'];
  return out.sort((a, b) => RANK.indexOf(a.code) - RANK.indexOf(b.code) || (b.size || 0) - (a.size || 0));
}
