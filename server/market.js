// Market survey upload and the pay range builder. Method: docs/PAY_METHODS.md.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as A from './analysis.js';
import * as V from './validate.js';
import { COUNTRIES } from './seed.js';

const { S, T, fail, need, statusOf, nodesWithReports, conflict } = svc.shared;
const HttpError = svc.HttpError, now = () => new Date().toISOString(), step = (cur) => (E.decimals(cur) === 3 ? 10 : 100);
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const active = () => [...S().market_surveys.values()].find((s) => s.active);
let memoV = -1, memo;
/** One entry per family, country and grade that has people. */
function groups() {
  if (memoV === store.version()) return memo; const out = new Map(), sv = active(), rate = new Map((sv?.rows || []).map((r) => [r.key, r])), old = (v) => A.aged(v, sv.ageing, sv.asOf, S().cycle.effectiveDate);
  for (const e of S().emps) { if (!e.managerId || !(e.mid > 0)) continue; const k = svc.jobKey(e); if (!out.has(k)) out.set(k, { key: k, family: e.family, country: e.country, grade: e.grade, currency: e.currency, list: [] }); out.get(k).list.push(e); }
  for (const g of out.values()) { const r = rate.get(g.key), mid = g.list[0]; Object.assign(g, { min: mid.min, mid: mid.mid, max: mid.max, avg: g.list.reduce((a, e) => a + e.salary, 0) / g.list.length, surveyed: !!r, p25: r ? Math.round(old(r.p25)) : null, p50: r ? Math.round(old(r.p50)) : Math.round(median(g.list.map((e) => e.marketP50 || e.mid))), p75: r ? Math.round(old(r.p75)) : null }); }
  memoV = store.version(); return (memo = out);
}
const order = (a, b) => a.country.localeCompare(b.country) || a.family.localeCompare(b.family) || a.grade - b.grade;
/** Ranges move every guideline, so they cannot change under a worksheet someone has already submitted. */
function whyLocked() {
  if (!['draft', 'planning'].includes(S().cycle.state)) return 'Ranges can be changed only during setup and planning';
  const n = nodesWithReports().filter((id) => ['submitted', 'approved'].includes(statusOf(id))).length; return n ? `${n} worksheet(s) are already submitted. Return them before changing ranges.` : null;
}
export function view(u) {
  need(u, 'hr'); const s = active();
  return { survey: s ? { name: s.name, asOf: s.asOf, ageing: s.ageing, by: s.by, at: s.at, rows: s.rows.length } : null, effectiveDate: S().cycle.effectiveDate, locked: whyLocked(), countries: Object.entries(COUNTRIES).map(([id, c]) => ({ id, name: c.name, nameAr: c.ar, currency: c.cur })),
    groups: [...groups().values()].sort(order).map(({ list, avg, ...g }) => ({ ...g, people: list.length, avg: Math.round(avg), vsMarket: g.p50 ? E.round2((avg / g.p50) * 100) : null, custom: S().pay_ranges.has(g.key) })) };
}
/** Preview or apply. Rows for jobs nobody holds are kept, because a promotion may need their range. */
export function importSurvey({ name, asOf, ageing = 0, rows, apply = false }, u) {
  need(u, 'hr'); if (typeof name !== 'string' || !name.trim() || name.length > 80) fail(400, 'name must be 1–80 characters'); const date = V.isoDate(asOf, 'asOf'), move = V.num(ageing, { min: 0, max: 30, name: 'ageing' });
  if (date > S().cycle.effectiveDate) fail(400, 'The survey date must not be after the effective date'); if (['finalized', 'published'].includes(S().cycle.state)) fail(409, 'The cycle is finalized');
  if (!Array.isArray(rows) || !rows.length || rows.length > 2000) fail(400, 'rows must be a list of 1 to 2,000');
  const fams = new Map(S().emps.map((e) => [e.family.toLowerCase(), e.family])), mine = groups(), seen = new Set(), good = [], errors = [], warnings = [], places = new Map(Object.entries(COUNTRIES).flatMap(([id, c]) => [[id.toLowerCase(), id], [c.name.toLowerCase(), id]]));
  rows.forEach((x, i) => {
    if (!x || typeof x !== 'object') fail(400, 'row must be an object'); const line = Number.isInteger(x.line) ? x.line : i + 2, label = `${x.family ?? ''} ${x.country ?? ''} G${x.grade ?? ''}`.slice(0, 80), bad = (error) => errors.push({ line, label, error });
    const family = fams.get(String(x.family ?? '').trim().toLowerCase()), country = places.get(String(x.country ?? '').trim().toLowerCase()); if (!family) return bad('Unknown job family'); if (!country) return bad('Unknown country');
    let grade, p; try { grade = V.num(String(x.grade ?? '').replace(/^g/i, ''), { min: 1, max: 9, int: true, name: 'Grade' }); p = ['p25', 'p50', 'p75'].map((k) => V.num(x[k], { min: 1, max: 1e8, name: k.toUpperCase() })); } catch (e) { if (!(e instanceof HttpError)) throw e; return bad(e.message); }
    if (!(p[0] <= p[1] && p[1] <= p[2])) return bad('P25, P50 and P75 must not decrease'); const key = svc.jobKey({ family, country }, grade); if (seen.has(key)) return bad('This job appears twice'); seen.add(key);
    const g = mine.get(key); if (g && (p[1] > g.mid * 2 || p[1] < g.mid / 2)) warnings.push({ line, label, error: `P50 is ${E.round2(p[1] / g.mid)} times today’s midpoint. Check the currency and that pay is yearly.` });
    good.push({ key, p25: p[0], p50: p[1], p75: p[2] });
  });
  const hit = good.filter((r) => mine.has(r.key)), sum = { jobs: good.length, matched: hit.length, people: hit.reduce((a, r) => a + mine.get(r.key).list.length, 0), missing: mine.size - hit.length, errors, warnings };
  if (!apply) return sum; if (errors.length) throw new HttpError(422, 'Nothing was saved. Fix these rows and try again.', errors.slice(0, 20).map((x) => ({ emp: x.label, msg: x.error })));
  for (const s of S().market_surveys.values()) if (s.active) store.putRow('market_surveys', { ...s, active: false });
  store.putRow('market_surveys', { name: name.trim(), asOf: date, ageing: move, active: true, rows: good, by: u.name, at: now() });
  for (const r of hit) { const p50 = Math.round(A.aged(r.p50, move, date, S().cycle.effectiveDate)); for (const e of mine.get(r.key).list) store.putEmp(e, { marketP50: p50 }); }
  store.audit(u, 'MARKET_IMPORT', { survey: name.trim(), jobs: good.length, people: sum.people }); store.save(); return sum;
}
/** Build ranges for the chosen country and family, or all. `mids` holds midpoints typed by hand. */
export function ranges({ country, family, position = 100, spread = 20, mids = {}, apply = false, cost: seen }, u) {
  need(u, 'hr'); const pos = V.num(position, { min: 50, max: 150, name: 'position' }), sp = V.num(spread, { min: 5, max: 60, name: 'spread' }); if (!mids || typeof mids !== 'object' || Array.isArray(mids)) fail(400, 'mids must be an object');
  const list = [...groups().values()].filter((g) => (!country || g.country === country) && (!family || g.family === family)).sort(order); if (!list.length) fail(404, 'No jobs match this selection');
  const built = new Map(); for (const g of list) { const own = Object.hasOwn(mids, g.key) ? V.num(mids[g.key], { min: 1, max: 1e8, name: 'midpoint' }) : null, r = own ? A.buildRange(own, { spread: sp, step: 1 }) : A.buildRange(g.p50, { position: pos, spread: sp, step: step(g.currency) }); built.set(g.key, r); }
  let cost = 0, below = 0, above = 0, people = 0; const out = [], problems = [];
  for (const g of list) {
    const r = built.get(g.key), fx = g.list[0].fx || 1; let lo = 0, hi = 0, c = 0; for (const e of g.list) { people++; if (e.salary < r.min) { lo++; c += (r.min - e.salary) / fx; } if (e.salary > r.max) hi++; } cost += c; below += lo; above += hi;
    const lower = built.get(svc.jobKey(g, g.grade - 1)) || groups().get(svc.jobKey(g, g.grade - 1)); if (lower && lower.mid >= r.mid) problems.push({ key: g.key, family: g.family, country: g.country, grade: g.grade });
    out.push({ key: g.key, ...r, change: E.round2((r.mid / g.mid - 1) * 100), below: lo, above: hi, cost: Math.round(c) });
  }
  cost = Math.round(cost); const locked = whyLocked(); if (!apply) return { rows: out, people, below, above, cost, problems, locked };
  if (locked) fail(409, locked); if (seen !== undefined && Math.round(V.num(seen, { name: 'cost' })) !== cost) conflict('Pay data changed after you opened this preview. Nothing was applied. Check the new figures.');
  if (problems.length) fail(422, 'Each grade needs a higher midpoint than the grade below it. Fix the marked rows first.');
  for (const g of list) { const r = built.get(g.key); store.putRow('pay_ranges', { id: g.key, ...r, by: u.name, at: now() }); for (const e of g.list) store.putEmp(e, r); }
  store.audit(u, 'RANGES_SET', { country: country || 'all', family: family || 'all', jobs: list.length, people, position: pos, spread: sp }); store.save(); return { jobs: list.length, people };
}
