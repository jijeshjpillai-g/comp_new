// Pay equity: find gaps between comparable people, cost a fix and apply it. Method: docs/PAY_METHODS.md.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as A from './analysis.js';
import * as V from './validate.js';
import { COUNTRIES } from './seed.js';

const { S, T, known, fail, row, reopenForEdit, mayEditState, own, need, conflict, equityOf } = svc.shared;
const DIMS = { gender: { of: (e) => e.gender, a: 'F', b: 'M' }, nationality: { of: (e) => e.nationality, a: 'National', b: 'Expat' } };
const dimOf = (d = 'gender') => (Object.hasOwn(DIMS, d) ? DIMS[d] : fail(400, 'dim must be gender or nationality'));
const scopeOf = (id) => { const t = T(); if (!id) return t.root; known(id); if (id !== t.root && !t.isMgr(id)) fail(400, 'Choose a manager with a team'); return id; };
/** Pay after the merit entered so far and any equity adjustment. Promotions move people out of the group, so they are left out. */
const planned = (e) => { const r = row(e).r; return e.eligible ? e.salary + r.meritAmt + r.equityAmt : e.salary; };
let memoV = -1, memo = new Map();
const once = (key, fn) => { if (memoV !== store.version()) { memoV = store.version(); memo = new Map(); } if (!memo.has(key)) memo.set(key, fn()); return memo.get(key); };
function groupsFor(dim, scope) {
  return once(`g|${dim}|${scope}`, () => {
    const d = dimOf(dim), out = new Map(), t = T();
    for (const id of t.subtree(scope)) { const e = t.byId.get(id), side = d.of(e); if (!e.managerId || !(e.salary > 0) || (side !== d.a && side !== d.b)) continue; const k = svc.jobKey(e); if (!out.has(k)) out.set(k, { key: k, family: e.family, grade: e.grade, country: e.country, currency: e.currency, a: [], b: [] }); out.get(k)[side === d.a ? 'a' : 'b'].push(e); }
    return out;
  });
}
const pool = () => { const s = S(), payroll = once('payroll', () => s.emps.filter((e) => e.eligible).reduce((n, e) => n + E.salB(e), 0)); return { total: Math.round((payroll * (s.cycle.equityPoolPct || 0)) / 100), ...once('used', () => equityOf(Object.keys(s.inputs))) }; };
function overall(dim, scope, rating, pay) {
  const d = dimOf(dim), at = new Date(S().cycle.effectiveDate), rows = [], side = { a: [0, 0], b: [0, 0] };
  for (const g of groupsFor(dim, scope).values()) for (const s of ['a', 'b']) for (const e of g[s]) { const p = pay(e); rows.push({ group: g.key, pay: p, first: s === 'a' ? 1 : 0, x: [(at - new Date(e.hireDate)) / 31557600000, ...(rating ? [e.perf] : [])] }); side[s][0] += p / (e.fx || 1); side[s][1]++; }
  const [ma, mb] = [side.a, side.b].map(([x, n]) => (n ? x / n : 0)), enough = side.a[1] >= A.MIN_SIDE && side.b[1] >= A.MIN_SIDE;
  return { sides: [d.a, d.b], n: [side.a[1], side.b[1]], raw: enough ? E.round2(((ma - mb) / mb) * 100) : null, adjusted: enough ? A.adjustedGap(rows) : null };
}
const RANK = { gap: 0, watch: 1, ok: 2, few: 3 };
export function view({ dim = 'gender', scope, rating }, u) {
  need(u, 'hr', 'exec'); const sc = scopeOf(scope), rt = rating === '1', t = T(); dimOf(dim);
  return once(`v|${dim}|${sc}|${rt}`, () => ({
    dim, rating: rt, scope: sc, scopes: [t.root, ...t.childMgrs(t.root)].map((id) => { const e = t.byId.get(id); return { id, name: e.name, nameAr: e.nameAr, title: e.title }; }), limits: { min: A.MIN_SIDE, tolerance: A.TOLERANCE },
    state: S().cycle.state, canFix: mayEditState(), pool: pool(), today: overall(dim, sc, rt, (e) => e.salary), planned: overall(dim, sc, rt, planned),
    groups: [...groupsFor(dim, sc).values()].map((g) => { const now = A.groupGap(g.a.map((e) => e.salary), g.b.map((e) => e.salary)), next = A.groupGap(g.a.map(planned), g.b.map(planned)); return { key: g.key, family: g.family, grade: g.grade, country: g.country, countryName: COUNTRIES[g.country]?.name || g.country, countryNameAr: COUNTRIES[g.country]?.ar, na: g.a.length, nb: g.b.length, gap: now.gap, status: now.status, after: next.gap, afterStatus: next.status, equity: equityOf([...g.a, ...g.b].map((e) => e.id)).cost }; })
      .sort((x, y) => RANK[x.status] - RANK[y.status] || Math.abs(y.gap ?? 0) - Math.abs(x.gap ?? 0) || x.key.localeCompare(y.key)),
  }));
}
function pick({ dim = 'gender', scope, groups }) {
  const all = groupsFor(dim, scopeOf(scope)); if (!Array.isArray(groups) || !groups.length || groups.length > 1000) fail(400, 'groups must be a list of 1 to 1,000');
  return [...new Set(groups.map(String))].map((k) => all.get(k) || fail(404, 'Unknown group'));
}
/** Worksheets already submitted or approved go back for approval, because the pay in them changes. */
function reopen(ids, u, action) {
  const m = new Set(ids.map((id) => T().byId.get(id).managerId).filter((x) => ['submitted', 'approved'].includes(S().nodes[x]?.status)));
  return { n: m.size, run() { for (const id of m) { reopenForEdit(id, u, { action }); store.putRow('notices', { to: id, kind: 'equity', mgrId: id, by: u.name, at: new Date().toISOString() }); } } };
}
const editing = () => { if (!mayEditState()) fail(409, 'Equity adjustments can be made only during planning and calibration'); };
const without = (id) => { const { equity, ...rest } = S().inputs[id] || {}; return Object.keys(rest).length ? rest : undefined; };
/** Preview or apply. `cost` is the figure the person saw: if it has changed, nothing is applied. */
export function fix({ dim = 'gender', scope, groups, target = A.TOLERANCE, cap = 5, apply = false, cost: seen }, u) {
  need(u, 'hr'); editing(); const list = pick({ dim, scope, groups }), tg = V.num(target, { min: 0, max: 20, name: 'target' }), cp = V.num(cap, { min: 0.1, max: 20, name: 'cap' }), raises = new Map(), out = [], t = T(), ctx = svc.shared.ctx();
  let you = false;
  for (const g of list) {
    const pays = (x) => x.map((e) => e.salary), before = A.groupGap(pays(g.a), pays(g.b)); if (before.gap === null) fail(400, 'A selected group is too small to measure');
    const [low, high] = before.gap < 0 ? [g.a, g.b] : [g.b, g.a], ref = pays(high).reduce((x, y) => x + y, 0) / high.length; if (low.some((e) => own(e.id, u))) you = true;
    const up = A.closeGap(low.map((e) => ({ id: e.id, pay: e.salary, max: e.max, can: e.eligible && !own(e.id, u) })), ref, { target: tg, cap: cp }); for (const [id, pct] of up) raises.set(id, pct);
    const next = (e) => e.salary * (1 + (up.get(e.id) || 0) / 100), after = A.groupGap(g.a.map(next), g.b.map(next)); out.push({ key: g.key, family: g.family, grade: g.grade, country: g.country, before: before.gap, after: after.gap, people: up.size, met: Math.abs(after.gap) <= tg + 0.05 });
  }
  const ids = list.flatMap((g) => [...g.a, ...g.b]).map((e) => e.id).filter((id) => !own(id, u)), oldCost = equityOf(ids).cost, replaced = ids.filter((id) => S().inputs[id]?.equity).length;
  const people = [...raises].map(([id, pct]) => { const e = t.byId.get(id), r = E.computeRow(e, { ...S().inputs[id], equity: pct }, ctx); return { id, name: e.name, nameAr: e.nameAr, title: e.title, manager: t.byId.get(e.managerId)?.name, currency: e.currency, pay: e.salary, pct, amount: r.equityAmt, base: r.equityBase }; });
  const cost = E.round2(people.reduce((a, p) => a + p.base, 0)), p = pool(), left = E.round2(p.total - p.cost + oldCost - cost), over = left < -0.5, touched = ids.filter((id) => (S().inputs[id]?.equity || 0) !== (raises.get(id) || 0)), back = reopen(touched, u, 'equity');
  if (!apply) return { groups: out, people: people.sort((a, b) => b.base - a.base).slice(0, 200), total: people.length, cost, pool: p.total, left, over, reopen: back.n, replaced, you };
  if (seen !== undefined && Math.abs(V.num(seen, { name: 'cost' }) - cost) > 0.01) conflict('Pay changed after you opened this preview. Nothing was applied. Check the new figures.');
  if (over) fail(422, `This costs ${Math.round(-left).toLocaleString('en-US')} ${S().cycle.currency} more than is left in the equity pool`);
  back.run(); for (const id of touched) store.putInput(id, raises.has(id) ? { ...S().inputs[id], equity: raises.get(id) } : without(id));
  store.audit(u, 'EQUITY_APPLY', { dim, groups: list.length, people: people.length, cost, target: tg, cap: cp, reopened: back.n, raises: Object.fromEntries(raises) }); store.save(); return { people: people.length, cost, reopened: back.n };
}
/** Remove adjustments in the chosen groups. */
export function clear(body, u) {
  need(u, 'hr'); editing(); const ids = pick(body).flatMap((g) => [...g.a, ...g.b]).map((e) => e.id).filter((id) => S().inputs[id]?.equity && !own(id, u)), back = reopen(ids, u, 'equity');
  back.run(); for (const id of ids) store.putInput(id, without(id)); store.audit(u, 'EQUITY_CLEAR', { people: ids.length, reopened: back.n }); store.save(); return { people: ids.length, reopened: back.n };
}
