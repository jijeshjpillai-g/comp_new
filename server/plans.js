// Bonus and long-term incentive plans, leavers and transfers, existing awards. Method: docs/REWARD_METHODS.md.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as V from './validate.js';
import * as M from './rewards-math.js';
import * as R from './rewards.js';
import { leftOutBy } from './rules-math.js';
import { COUNTRIES } from './seed.js';

const { S, T, known, fail, need, own, conflict, statusOf, nodesWithReports, mayEditState, reopenForEdit } = svc.shared, HttpError = svc.HttpError;
const now = () => new Date().toISOString(), GRADES = [1, 2, 3, 4, 5, 6, 7, 8];
const divisions = () => [...new Set(S().emps.filter((e) => e.managerId).map((e) => e.division))].sort(), families = () => [...new Set(S().emps.filter((e) => e.managerId).map((e) => e.family))].sort();
const rowId = (t, id) => S()[t].get(/^\d{1,15}$/.test(id) ? Number(id) : -1);
/** A plan decides many people's pay at once, so it cannot change under a worksheet someone has already submitted. */
function whyLocked() {
  if (!['draft', 'planning', 'calibration'].includes(S().cycle.state)) return 'Plans can be changed only before the approval stage';
  const n = nodesWithReports().filter((id) => ['submitted', 'approved'].includes(statusOf(id))).length; return n ? `${n} worksheet(s) are already submitted. Return them before changing a plan.` : null;
}
const object = (v, name) => (v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400, `${name} must be an object`));
const words = (v, name, max) => (typeof v === 'string' && v.trim() && v.length <= max ? v.trim() : fail(400, `${name} must be 1–${max} characters`));
const subset = (v, all, name) => (Array.isArray(v) && v.every((x) => all.includes(x)) ? [...new Set(v)] : fail(400, `${name} has an unknown value`));
const triple = (v, max, name) => { if (!Array.isArray(v) || v.length !== 3) fail(400, `${name} must be minimum, target and maximum`); const g = v.map((x) => V.num(x, { min: 0, max, name })); if (!(g[0] <= g[1] && g[1] <= g[2])) fail(400, `${name}: minimum, target and maximum must not decrease`); return g; };
const gradesOf = (v, fn) => { const out = {}; for (const [k, x] of Object.entries(object(v, 'grades'))) { if (!GRADES.includes(Number(k))) fail(400, `Unknown grade ${String(k).slice(0, 10)}`); out[k] = fn(x, `Grade ${k}`); } if (!Object.keys(out).length) fail(400, 'Choose at least one grade'); return out; };
const list = (v, name, min, max) => (Array.isArray(v) && v.length >= min && v.length <= max ? v : fail(400, `${name} must have ${min} to ${max} entries`));
const hundred = (nums, name) => { if (Math.abs(nums.reduce((a, b) => a + b, 0) - 100) > 0.001) fail(400, `${name} must add up to 100%`); };

function bonusDef(d) {
  const start = V.isoDate(d.start, 'Start'), end = V.isoDate(d.end, 'End'), payDate = V.isoDate(d.payDate, 'Payment date'), days = M.daysIn(start, end); if (days < 28 || days > 366) fail(400, 'The bonus period must be between 28 days and one year'); if (payDate < end) fail(400, 'The payment date must not be before the end of the period');
  const c = object(d.curve, 'curve'), curve = { threshold: V.num(c.threshold, { min: 0, max: 100, name: 'Threshold' }), atThreshold: V.num(c.atThreshold, { min: 0, max: 100, name: 'Payout at threshold' }), max: V.num(c.max, { min: 100.01, max: 1000, name: 'Maximum result' }), atMax: V.num(c.atMax, { min: 100, max: 500, name: 'Payout at maximum' }) };
  const goals = list(d.goals, 'Company goals', 1, 6).map((g) => { object(g, 'goal'); return { name: words(g.name, 'Goal name', 60), weight: V.num(g.weight, { min: 0, max: 100, name: 'Goal weight' }), target: V.num(g.target, { min: 0.0001, max: 1e12, name: 'Goal target' }), actual: V.num(g.actual, { min: 0, max: 1e12, name: 'Goal result' }) }; }); hundred(goals.map((g) => g.weight), 'Goal weights');
  const all = divisions(), div = {}; for (const [k, x] of Object.entries(object(d.divisions || {}, 'divisions'))) { if (!all.includes(k)) fail(400, `Unknown division ${String(k).slice(0, 60)}`); div[k] = V.num(x, { min: 0, max: 1000, name: `Result for ${k}` }); }
  const grades = gradesOf(d.grades, (x, name) => { object(x, name); const g = { target: V.num(x.target, { min: 0, max: 300, name: `${name} target` }) }; for (const k of ['company', 'division', 'personal']) g[k] = V.num(x[k], { min: 0, max: 100, name: `${name} weight` }); hundred([g.company, g.division, g.personal], `${name}: weights`); return g; });
  const p = object(d.personal, 'personal'), personal = Object.fromEntries([1, 2, 3, 4, 5].map((r) => [r, triple(p[r], 200, `Rating ${r}`)]));
  return { start, end, payDate, curve, goals, divisions: div, grades, personal, cap: V.num(d.cap, { min: 0, max: 500, name: 'Cap' }), gate: V.num(d.gate, { min: 0, max: 5, int: true, name: 'Lowest rating without a bonus' }), minDays: V.num(d.minDays, { min: 0, max: 366, int: true, name: 'Minimum days' }) };
}
function ltiDef(d) {
  const type = V.oneOf(d.type, ['phantom', 'shares', 'cash'], 'type'), date = V.isoDate(d.date, 'Grant date'), months = new Set();
  const vesting = list(d.vesting, 'Vesting', 1, 10).map((x) => { object(x, 'vesting'); return { months: V.num(x.months, { min: 1, max: 120, int: true, name: 'Vesting months' }), pct: V.num(x.pct, { min: 0.01, max: 100, name: 'Vesting %' }) }; }).sort((a, b) => a.months - b.months); for (const x of vesting) { if (months.has(x.months)) fail(400, 'Two vesting parts have the same date'); months.add(x.months); } hundred(vesting.map((x) => x.pct), 'Vesting parts');
  return { type, date, ...(type === 'cash' ? {} : { price: V.num(d.price, { min: 0.0001, max: 1e6, name: 'Unit price' }) }), vesting, perfShare: V.num(d.perfShare ?? 0, { min: 0, max: 100, name: 'Part that depends on performance' }), perfExpected: V.num(d.perfExpected ?? 100, { min: 0, max: 200, name: 'Expected result' }), minPerf: V.num(d.minPerf ?? 1, { min: 1, max: 5, int: true, name: 'Lowest rating' }), grades: gradesOf(d.grades, (x, name) => triple(x, 300, name)) };
}
/** Two plans of one kind must never cover the same person: they would be paid by only one of them, and nobody would know which. */
function checkOverlap(p) {
  const mine = { ...p.def, kind: p.kind }, rest = [...S().reward_plans.values()].filter((x) => x.active && x.kind === p.kind && x.id !== p.id).map((x) => ({ ...x.def, kind: x.kind, name: x.name })), solo = (q) => ({ ...q, minPerf: 1 }); if (!rest.length) return;
  for (const e of S().emps) if (R.covers(solo(mine), { ...e, eligible: true })) { const other = rest.find((q) => R.covers(solo(q), { ...e, eligible: true })); if (other) fail(409, `“${other.name}” already covers some of the same people, for example ${e.name}. Change the grades, families or countries.`); }
}
const locked = () => { const why = whyLocked(); if (why) fail(409, why); };
export function savePlan({ id, kind, name, active = true, def, was }, u) {
  need(u, 'hr'); const old = id === undefined ? null : rowId('reward_plans', String(id)) || fail(404, 'Unknown plan'); if (typeof active !== 'boolean') fail(400, 'active must be true or false');
  if (old && was !== undefined && was !== old.at) conflict(`${old.by} changed this plan after you opened it. Nothing was saved. Open it again.`); if (old?.active || active) locked();
  const k = old ? old.kind : V.oneOf(kind, ['bonus', 'lti'], 'kind'), d = object(def, 'def'), rest = { families: subset(d.families || [], families(), 'families'), countries: subset(d.countries || [], Object.keys(COUNTRIES), 'countries') };
  if (!old && S().reward_plans.size >= 20) fail(409, 'You can keep up to 20 plans');
  const p = { id: old?.id, kind: k, name: words(name, 'name', 80), active, def: { ...(k === 'bonus' ? bonusDef(d) : ltiDef(d)), ...rest }, by: u.name, at: now() }; if (active) checkOverlap(p);
  store.putRow('reward_plans', p); store.audit(u, 'PLAN_SAVE', { plan: p.name, kind: k, active }); store.save(); return view(u);
}
export function dropPlan(id, u) { need(u, 'hr'); const p = rowId('reward_plans', id) || fail(404, 'Unknown plan'); if (p.active) locked(); store.dropRow('reward_plans', p.id); store.audit(u, 'PLAN_DELETE', { plan: p.name }); store.save(); return view(u); }

const PERSONAL = { 1: [0, 0, 0], 2: [25, 50, 75], 3: [80, 100, 110], 4: [100, 120, 140], 5: [130, 150, 160] }, w = (target, company, division, personal) => ({ target, company, division, personal });
/** Starting points for a retail group. Figures are examples, not market practice. */
export function samples() {
  const eff = S().cycle.effectiveDate, end = M.dayBefore(eff), start = M.addMonths(eff, -12), base = { start, end, payDate: M.addMonths(eff, 2), curve: { threshold: 80, atThreshold: 50, max: 120, atMax: 150 }, divisions: Object.fromEntries(divisions().map((d) => [d, 100])), personal: PERSONAL, cap: 150, gate: 1, minDays: 90, countries: [] };
  return [
    { kind: 'bonus', name: 'Annual bonus', active: true, def: { ...base, families: [], goals: [{ name: 'Revenue (AED million)', weight: 50, target: 100, actual: 100 }, { name: 'Operating profit (AED million)', weight: 50, target: 100, actual: 100 }], grades: { 4: w(8, 20, 30, 50), 5: w(12, 20, 40, 40), 6: w(16, 30, 40, 30), 7: w(25, 40, 35, 25), 8: w(40, 50, 30, 20) } } },
    { kind: 'bonus', name: 'Store and warehouse incentive', active: true, def: { ...base, families: families().filter((f) => ['Store Operations', 'Hospitality', 'Supply Chain'].includes(f)), goals: [{ name: 'Same-store sales (index)', weight: 100, target: 100, actual: 100 }], grades: { 1: w(4, 0, 60, 40), 2: w(5, 0, 60, 40), 3: w(6, 10, 50, 40) } } },
    { kind: 'lti', name: 'Long-term plan', active: true, def: { type: 'phantom', price: 36, date: eff, vesting: [{ months: 12, pct: 25 }, { months: 24, pct: 25 }, { months: 36, pct: 50 }], perfShare: 50, perfExpected: 100, minPerf: 3, families: [], countries: [], grades: { 6: [10, 15, 20], 7: [20, 25, 35], 8: [35, 50, 70] } } },
  ];
}
export function starters(u) { need(u, 'hr'); locked(); if (S().reward_plans.size) fail(409, 'There are plans already'); for (const p of samples()) store.putRow('reward_plans', { ...p, by: u.name, at: now() }); store.audit(u, 'PLAN_SAMPLES', { plans: 3 }); store.save(); return view(u); }

/* ---------------- figures for HR and Finance ---------------- */
export function view(u) {
  need(u, 'hr', 'exec'); const t = T(), all = S().emps.filter((e) => e.managerId), by = (key) => { const m = new Map(); return { add(k, b) { const x = m.get(k) || { [key]: k, n: 0, target: 0, forecast: 0 }; x.n++; x.target += b.targetBase; x.forecast += b.base; m.set(k, x); }, out: () => [...m.values()].map((x) => ({ ...x, target: E.round2(x.target), forecast: E.round2(x.forecast) })) }; };
  const grade = by('grade'), div = by('division'), per = new Map(), cost = {}, put = (o) => { for (const [y, c] of Object.entries(o)) cost[y] = E.round2((cost[y] || 0) + c); }, none = { short: 0, rating: 0, left: 0 };
  for (const e of all) {
    const { bonus: b, grant: g } = R.rewardOf(e), tally = (id, base, target) => { const x = per.get(id) || { people: 0, amount: 0, target: 0, given: 0 }; x.people++; x.amount += base; x.target += target; if (base) x.given++; per.set(id, x); };
    if (b) { grade.add(e.grade, b); div.add(e.division, b); tally(b.planId, b.base, b.targetBase); if (b.why) none[b.why]++; }
    if (g) { tally(g.planId, g.base, g.budget); if (g.value) { const p = R.planFor(e, 'lti'), f = M.expected(p); for (const x of g.tranches) put(M.costByYear(x.value / (e.fx || 1) * f, p.date, x.date)); } }
  }
  const held = { people: new Set(), awards: S().lti_awards.size, value: 0 }; for (const a of S().lti_awards.values()) held.people.add(a.empId);
  for (const id of held.people) { const e = t.byId.get(id); if (!e) continue; for (const a of R.heldBy(e)) for (const x of a.tranches) if (x.value && x.date > svc.today()) { held.value += x.value / (e.fx || 1); put(M.costByYear(x.value / (e.fx || 1), a.granted, x.date)); } }
  return {
    locked: whyLocked(), canEdit: u.role === 'hr', currency: S().cycle.currency, effectiveDate: S().cycle.effectiveDate, samples: u.role === 'hr' ? samples() : [], divisions: divisions(), families: families(), countries: Object.entries(COUNTRIES).map(([id, c]) => ({ id, name: c.name, nameAr: c.ar })),
    plans: [...S().reward_plans.values()].map((p) => { const x = per.get(p.id) || { people: 0, amount: 0, target: 0, given: 0 }; return { ...p, people: x.people, given: x.given, amount: E.round2(x.amount), target: E.round2(x.target) }; }),
    grades: grade.out().sort((a, b) => a.grade - b.grade), byDivision: div.out().sort((a, b) => b.forecast - a.forecast), noBonus: none, cost, held: { people: held.people.size, awards: held.awards, value: E.round2(held.value) },
    events: [...S().job_events.values()].filter((x) => !own(x.empId, u)).reverse().slice(0, 100).map((x) => { const e = t.byId.get(x.empId) || {}; return { id: x.id, name: e.name, nameAr: e.nameAr, title: e.title, grade: e.grade, division: e.division, kind: x.kind, date: x.date, good: x.good, fromGrade: x.fromGrade, fromDivision: x.fromDivision }; }),
  };
}
/** People by name, number or title, for HR's forms. */
export function find(q, u) {
  need(u, 'hr'); const s = String(q || '').trim().toLowerCase(); if (s.length < 2) return [];
  const out = []; for (const e of S().emps) if (e.managerId && !own(e.id, u) && `${e.id} ${e.name} ${e.nameAr || ''} ${e.title}`.toLowerCase().includes(s)) { out.push({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, grade: e.grade, division: e.division }); if (out.length === 20) break; } return out;
}

/* ---------------- leavers and transfers ---------------- */
export function addEvent({ emp, kind, date, good = false, fromGrade, fromDivision }, u) {
  need(u, 'hr'); const e = known(emp); if (own(emp, u)) fail(403, 'Conflict of interest: this decides your own pay'); if (!e.managerId) fail(400, 'The Group CEO is not part of these plans'); if (!mayEditState()) fail(409, 'This can be changed only during planning and calibration');
  const k = V.oneOf(kind, ['left', 'transfer'], 'kind'), d = V.isoDate(date, 'date'), mine = R.eventsOf(emp); if (d <= e.hireDate) fail(400, 'The date must be after the hire date');
  if (k === 'left' ? mine.some((x) => x.kind === 'left') : mine.some((x) => x.kind === 'transfer' && x.date === d)) fail(409, 'This is already recorded for this person'); const row = { empId: emp, kind: k, date: d, by: u.name, at: now() };
  if (k === 'left') { if (typeof good !== 'boolean') fail(400, 'good must be true or false'); row.good = good; }
  else { row.fromGrade = V.num(fromGrade, { min: 1, max: 8, int: true, name: 'Earlier grade' }); if (!divisions().includes(fromDivision)) fail(400, 'Unknown division'); row.fromDivision = fromDivision; if (row.fromGrade === e.grade && fromDivision === e.division) fail(400, 'The earlier grade or division must be different'); }
  reopenForEdit(e.managerId, u, { emp: e.name, action: k });
  if (k === 'left' && d <= S().cycle.effectiveDate && e.eligible) { row.wasEligible = true; store.putEmp(e, { eligible: false, ineligibleReason: 'Leaving the company' }); if (S().inputs[emp]) store.putInput(emp); }
  store.putRow('job_events', row); store.audit(u, 'JOB_EVENT', { emp: e.name, empId: emp, kind: k, date: d, good: row.good, fromGrade: row.fromGrade, fromDivision: row.fromDivision }); store.save(); return view(u);
}
export function dropEvent(id, u) {
  need(u, 'hr'); const x = rowId('job_events', id) || fail(404, 'Unknown entry'), e = known(x.empId); if (own(x.empId, u)) fail(403, 'Conflict of interest: this decides your own pay'); if (!mayEditState()) fail(409, 'This can be changed only during planning and calibration');
  reopenForEdit(e.managerId, u, { emp: e.name, action: 'undo-' + x.kind }); const rules = S().cycle.eligibilityRules, out = rules && x.wasEligible ? leftOutBy(rules, e, S().cycle.effectiveDate) : null;   // the rules may have changed since they left
  if (x.wasEligible) store.putEmp(e, { eligible: !out, ineligibleReason: out?.reason });
  store.dropRow('job_events', x.id); store.audit(u, 'JOB_EVENT_UNDO', { emp: e.name, empId: x.empId, kind: x.kind }); store.save(); return view(u);
}

/* ---------------- awards from earlier years ---------------- */
/** One line per vesting date: { id, award, type, granted, vests, amount }. Applying replaces every earlier upload. */
export function importAwards({ rows, apply = false }, u) {
  need(u, 'hr'); if (['finalized', 'published'].includes(S().cycle.state)) fail(409, 'The cycle is finalized'); if (!Array.isArray(rows) || !rows.length || rows.length > 20000) fail(400, 'rows must be a list of 1 to 20,000');
  const out = new Map(), errors = [];
  rows.forEach((x, i) => {
    if (!x || typeof x !== 'object') fail(400, 'row must be an object'); const id = String(x.id ?? '').trim(), line = Number.isInteger(x.line) ? x.line : i + 2, bad = (error) => errors.push({ line, label: id.slice(0, 40), error }), e = T().byId.get(id); if (!e) return bad('Unknown employee');
    try {
      const name = words(x.award, 'Award', 80), type = V.oneOf(String(x.type ?? '').trim().toLowerCase(), ['phantom', 'shares', 'cash'], 'Type'), granted = V.isoDate(String(x.granted ?? '').trim(), 'Granted'), date = V.isoDate(String(x.vests ?? '').trim(), 'Vests'), amount = V.num(x.amount, { min: 0.001, max: 1e9, int: type !== 'cash', name: 'Amount' }); if (date <= granted) return bad('The vesting date must be after the grant date');
      const key = `${id}|${name}|${granted}`, a = out.get(key) || { empId: id, name, type, granted, tranches: [] }; if (a.type !== type) return bad('This award has two types'); if (a.tranches.some((y) => y.date === date)) return bad('This vesting date appears twice'); a.tranches.push({ date, amount }); out.set(key, a);
    } catch (err) { if (!(err instanceof HttpError)) throw err; bad(err.message); }
  });
  const list = [...out.values()], sum = { awards: list.length, people: new Set(list.map((a) => a.empId)).size, units: list.filter((a) => a.type !== 'cash').reduce((n, a) => n + a.tranches.reduce((m, y) => m + y.amount, 0), 0), replaces: S().lti_awards.size };
  if (!apply) return { ...sum, errors: errors.slice(0, 50), failed: errors.length }; if (errors.length) throw new HttpError(422, 'Nothing was saved. Fix these rows and try again.', errors.slice(0, 20).map((x) => ({ emp: x.label, msg: x.error })));
  for (const id of [...S().lti_awards.keys()]) store.dropRow('lti_awards', id); let id = 0; for (const a of list) store.putRow('lti_awards', { id: ++id, ...a, tranches: a.tranches.sort((x, y) => x.date.localeCompare(y.date)), by: u.name, at: now() });
  store.audit(u, 'AWARDS_IMPORT', { awards: list.length, people: sum.people }); store.save(); return sum;
}
const csv = (rows) => '\ufeff' + rows.map((r) => r.map((c) => { const s = String(c ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\r\n') + '\r\n';
/** This year's grants, one line per vesting date, in the layout importAwards() reads. For whoever administers the plan. */
export function awardsFile(u) {
  need(u, 'hr'); const out = [['Employee ID', 'Award', 'Type', 'Granted', 'Vests', 'Amount', 'Value', 'Currency']];
  for (const e of S().emps) { const g = e.managerId && R.rewardOf(e).grant; if (g?.value) for (const x of g.tranches) out.push([e.id, g.plan, g.type, g.date, x.date, x.units ?? x.value, x.value, e.currency]); }
  return { download: 'long-term-awards.csv', content: Buffer.from(csv(out)) };
}
