import * as store from './store.js';
import * as E from './engine.js';
import * as fusion from './fusion.js';
import { GRADE_MID, NATIONALISATION_TARGET, COUNTRIES } from './seed.js';
import { HttpError } from './errors.js';
import { mappingCount } from './fusion-map.js';
import * as V from './validate.js';
import * as R from './rewards.js';
import * as M from './rules-math.js';

const S = () => store.load();
const gradeMid = (g) => GRADE_MID[g];
/* Per-version memo: every mutation ends in store.save(), which bumps store.version(), so reads between writes are cheap. */
let calcV = -1, calc = null;
let treeFor = null, treeVal = null;
const treeOf = () => { const e = S().emps; if (treeFor !== e || treeVal.n !== e.length) { treeVal = Object.assign(E.buildTree(e), { n: e.length }); treeFor = e; } return treeVal; };
function C() {
  const v = store.version();
  if (calc && calcV === v) return calc;
  calcV = v; calc = { tree: treeOf(), rows: new Map(), org: new Map(), proj: new Map(), factor: null, ctx: null, users: null };
  return calc;
}
const T = () => C().tree;
const ctx = () => (C().ctx ||= { cycle: S().cycle, matrix: S().cycle.matrix, gradeMid, rangeFor: (e, grade) => S().pay_ranges.get(jobKey(e, grade)) });
/** Job group: people doing comparable work under one pay range. */
export const jobKey = (e, grade = e.grade) => `${e.family}|${e.country}|${grade}`;
const PAY = ['merit', 'promoTo', 'promoPct', 'lump', 'note'], has = (id, keys) => { const i = S().inputs[id]; return !!i && keys.some((k) => i[k] !== undefined); };
/** Has the manager planned this person's pay? An equity adjustment set by HR does not count. */
const entered = (id) => has(id, PAY);
/** The same, counting a bonus score or a grant as planning too. */
const planning = (id) => has(id, [...PAY, 'bonus', 'grant']);
export { HttpError };
const fail = (c, m) => { throw new HttpError(c, m); };
/** 404 for ids that are not in the org – otherwise unknown ids crash (500) or pollute state. */
const known = (id) => T().byId.get(id) || fail(404, 'Unknown organization or employee');
/** `was` is what the person saw when they made the change. If it no longer matches, someone else got there first and their work must not be overwritten. */
const same = (now, was) => (now ?? '') === was || (typeof now === 'object' || typeof was === 'object' ? JSON.stringify(now ?? '') === JSON.stringify(was) : String(now ?? '') === String(was ?? ''));
const asMap = (o, name) => (o === undefined ? {} : o && typeof o === 'object' && !Array.isArray(o) ? o : fail(400, `${name} must be an object`));
const conflict = (m, details) => { throw new HttpError(409, m, { conflict: true, ...details }); };

/* ---------------- identity & access ---------------- */
export const BOARD_ID = 'BOARD';
/** Today on this server's calendar, as YYYY-MM-DD. */
export const today = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
/** People offered in the demo picker: senior managers, one area and one store manager, and whoever stands in for someone today. */
export function users() {
  const base = listed(), day = today(), have = new Set(base.map((u) => u.id));
  const standIns = new Set([...S().delegations.values()].filter((d) => !d.endedAt && d.start <= day && day <= d.end && !have.has(d.to)).map((d) => d.to));
  return standIns.size ? [...base, ...[...standIns].map(userOf).filter(Boolean)] : base;
}
function listed() {
  const c = C(); if (c.users) return c.users;
  const t = c.tree, emps = S().emps, keep = new Map();
  for (const e of emps) if (t.isMgr(e.id) && (e.grade >= 7 || /Total Rewards/.test(e.title))) keep.set(e.id, e);
  const area = emps.find((e) => e.grade === 6 && /^Area Manager/.test(e.title) && t.reports(e.id).length >= 3), store1 = emps.find((e) => e.grade === 5 && t.reports(e.id).length >= 8);
  for (const e of [area, store1]) if (e) keep.set(e.id, e);
  const list = [...keep.keys()].map((id) => userOf(id)).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name));
  return (c.users = [userOf(BOARD_ID), ...list]);
}
export function userOf(id) {
  const t = T();
  if (id === BOARD_ID) return { id: BOARD_ID, name: 'Compensation Committee', nameAr: 'لجنة التعويضات', title: 'Board of Directors', role: 'board', level: 10, reports: 0, scope: t.root };
  const e = t.byId.get(id); if (!e) return null;
  const hr = /Chief People|Total Rewards/.test(e.title);
  const exec = /Chief Executive|Chief Financial/.test(e.title);
  const role = hr ? 'hr' : exec ? 'exec' : 'manager';
  return { id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, role, level: e.grade, reports: t.reports(e.id).length, scope: role === 'manager' ? e.id : t.root };
}
/** What team.js needs. Every function there checks access itself, with the same helpers as here. */
export const shared = { S, T, ctx: () => ctx(), known: (id) => known(id), fail, canView: (u, id) => canView(u, id), statusOf: (id) => statusOf(id), sheetFor: (id, u) => sheetFor(id, u), row: (e) => row(e), approverError: (id, u) => approverError(id, u), reopenForEdit: (...a) => reopenForEdit(...a), nodeRec: (id) => nodeRec(id), own: (id, u) => id === u.id || id === u.actor, need: (...a) => need(...a), conflict: (...a) => conflict(...a), equityOf: (ids) => equityOf(ids), nodesWithReports: () => nodesWithReports(), mayEditState: () => mayEditState(), fit: (id) => fitForNode(id), stake: (h, id) => stake(h, id), overBudget: (id) => blockers(id).late, routeFacts: (...a) => routeFacts(...a), waitingFor: (id) => waitingFor(id), divisions: () => divisions(), globalFit: () => globalFactor() };
const canView = (u, mgrId) => u.role !== 'manager' || mgrId === u.id || T().chain(mgrId).includes(u.id);
const mayEditState = () => ['planning', 'calibration'].includes(S().cycle.state);
const need = (u, ...roles) => { if (!roles.includes(u.role)) fail(403, `Requires role: ${roles.join('/')}`); };

/* ---------------- calculations ---------------- */
const nodeRec = (id) => S().nodes[id] || (S().nodes[id] = { status: 'not_started' });
function statusOf(id) {
  const n = S().nodes[id]; if (n?.status && n.status !== 'not_started') return n.status;
  const t = T(); return t.reports(id).some(planning) ? 'in_progress' : 'not_started';
}
function row(e) {
  const cache = C().rows; let v = cache.get(e.id);
  if (!v) {
    const input = S().inputs[e.id] || {};
    const r = E.computeRow(e, input, ctx());
    v = { e, input, r, flags: [...(entered(e.id) ? E.checkRow(e, input, r, ctx()) : []), ...(planning(e.id) ? R.checkReward(e, input, S().cycle) : [])] };
    cache.set(e.id, v);
  }
  return v;
}
const costOf = (id) => { const e = T().byId.get(id); return e.eligible ? row(e).r.budgetBase : 0; };
/** Equity adjustments are paid from the central pool, so they never use up a manager's budget. */
const equityOf = (ids) => { let cost = 0, n = 0; for (const id of ids) if (S().inputs[id]?.equity) { cost += row(T().byId.get(id)).r.equityBase; n++; } return { cost: E.round2(cost), n }; };
/** Bonus and grants for a manager's direct reports, against what the target scores and grants would cost. */
const rewardsOf = (mgrId) => R.teamRewards(T().reports(mgrId).map((id) => T().byId.get(id)));
const spendOf = (ids) => E.round2(ids.reduce((s, id) => s + costOf(id), 0));
const directSpend = (id) => spendOf(T().reports(id));
/** org spend = own direct reports + each sub-manager's org (memoised post-order, O(n) overall). */
function orgSpend(id) {
  const m = C().org; if (m.has(id)) return m.get(id);
  const t = T(); let sum = t.reports(id).reduce((a, r) => a + costOf(r), 0);
  for (const c of t.childMgrs(id)) sum += orgSpend(c);
  const v = E.round2(sum); m.set(id, v); return v;
}
function globalFactor() {
  const c = C(); if (c.factor !== null) return c.factor;
  const s = S(), share = s.cycle.meritPoolPct / (s.cycle.meritPoolPct + s.cycle.promoPoolPct || 1);
  return (c.factor = E.fitFactor(s.emps.filter((e) => e.managerId), s.cycle.matrix, s.budgets[T().root] * share));
}
/** Projected cost: manager entries where made, else guideline-at-target. */
function projectedCost(id) {
  const m = C().proj; if (m.has(id)) return m.get(id);
  const t = T(), f = globalFactor(), s = S(); let sum = 0;
  const touchedNode = ['submitted', 'approved'].includes(statusOf(id));
  for (const rid of t.reports(id)) {
    const e = t.byId.get(rid); if (!e.eligible) continue;
    sum += entered(rid) || touchedNode ? row(e).r.budgetBase : (E.salB(e) * E.guidelineFor(s.cycle.matrix, e, f)[1] / 100) * allowLoad(e);
  }
  for (const c of t.childMgrs(id)) sum += projectedCost(c);
  const v = E.round2(sum); m.set(id, v); return v;
}

/** Cost multiplier for allowances linked to basic (1 when allowances are fixed). */
const allowLoad = (e) => (S().cycle.allowanceLinked && e.salary ? 1 + ((e.housing || 0) + (e.transport || 0)) / e.salary : 1);

function sheetFor(mgrId, u) {
  const t = T(), m = t.byId.get(mgrId); if (!m) fail(404, 'Unknown manager');
  if (!canView(u, mgrId)) fail(403, 'Outside your organization');
  const s = S(), f = fitForNode(mgrId), talk = s.worksheet_comments.size ? [...s.worksheet_comments.values()].filter((c) => c.mgrId === mgrId) : [];
  const rows = t.reports(mgrId).map((id) => {
    const { e, input, r, flags } = row(t.byId.get(id));
    const g = E.guidelineFor(s.cycle.matrix, e);
    return {
      comments: s.worksheet_comments.size ? talk.filter((c) => c.empId === e.id && c.empId !== u.id).length : 0, id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, family: e.family, grade: e.grade, country: e.country, gender: e.gender, nationality: e.nationality, housing: e.housing || 0, transport: e.transport || 0, totalCash: E.roundAmt(e.salary + (e.housing || 0) + (e.transport || 0), e.currency), totalCashAfter: E.roundAmt(r.newSalary + (e.housing || 0) + (e.transport || 0) + (r.allowDelta || 0), e.currency), site: e.site, perf: e.perf, potential: e.potential,
      isManager: t.isMgr(e.id), eligible: e.eligible, ineligibleReason: e.ineligibleReason, hireDate: e.hireDate, lastIncreaseDate: e.lastIncreaseDate,
      ...R.rewardOf(e), currency: e.currency || s.cycle.currency, fx: e.fx || 1, salaryBase: E.round2(E.salB(e)), salary: e.salary, min: e.min, mid: e.mid, max: e.max, marketP50: e.marketP50,
      compa: E.round2(E.compaRatio(e)), penetration: E.round2(E.rangePenetration(e) * 100), marketRatio: E.round2(e.salary / e.marketP50),
      guideline: { min: g[0], target: E.round2(g[1] * f), max: g[2], rawTarget: g[1] }, input, result: r, flags,
    };
  });
  const bud = s.budgets[mgrId] || 0, direct = E.directBudget(s.budgets, t, mgrId), ds = directSpend(mgrId);
  const st = statusOf(mgrId), rec = s.nodes[mgrId] || {};
  const isAncestor = t.chain(mgrId).includes(u.id);
  const calibOverride = s.cycle.state === 'calibration' && (isAncestor || u.role === 'hr') && !t.reports(mgrId).includes(u.id);
  const locked = !mayEditState() || (['submitted', 'approved'].includes(st) && !calibOverride);
  return {
    manager: { id: m.id, name: m.name, nameAr: m.nameAr, title: m.title, site: m.site, country: m.country, currency: m.currency, managerId: m.managerId, managerName: m.managerId ? t.byId.get(m.managerId).name : null },
    cycle: { state: s.cycle.state, name: s.cycle.name, effectiveDate: s.cycle.effectiveDate, budgetEnforcement: s.cycle.budgetEnforcement, maxMeritPct: s.cycle.maxMeritPct, currency: s.cycle.currency, fx: s.cycle.fx },
    comments: talk.filter((c) => c.empId !== u.id).length,
    equity: equityOf(t.reports(mgrId)), rewards: rewardsOf(mgrId),
    budget: { org: bud, direct, passedDown: E.round2(bud - direct), directSpend: ds, orgSpend: orgSpend(mgrId), remaining: E.round2(direct - ds), payroll: E.round2(rows.filter((r) => r.eligible).reduce((a, r) => a + r.salaryBase, 0)) },
    status: st, comment: rec.comment, route: ['submitted', 'approved'].includes(st) ? viewRoute(mgrId) : null, locked, calibrationOverride: calibOverride && ['submitted', 'approved'].includes(st), canEdit: !locked && (u.id === mgrId || isAncestor || u.role === 'hr'),
    matrix: { bands: E.COMPA_BANDS.map((b) => b.label), factor: E.round2(f) }, rows,
  };
}
function fitForNode(mgrId) {
  const s = S(), t = T();
  const share = s.cycle.meritPoolPct / (s.cycle.meritPoolPct + s.cycle.promoPoolPct);
  const emps = t.reports(mgrId).map((id) => t.byId.get(id));
  const f = E.fitFactor(emps, s.cycle.matrix, E.directBudget(s.budgets, t, mgrId) * share);
  return Math.min(1.5, Math.max(0, f));
}

export const getSheet = sheetFor;

/** Edit on a submitted/approved node (calibration override): reopen it and invalidate ancestor approvals. */
function reopenForEdit(mgrId, u, what) {
  const n = nodeRec(mgrId);
  if (!['submitted', 'approved'].includes(n.status)) return;
  const prev = n.status; n.status = 'in_progress'; n.comment = `Reopened by ${u.name} (calibration edit) – resubmit required`;
  for (const a of T().chain(mgrId)) if (['submitted', 'approved'].includes(S().nodes[a]?.status)) S().nodes[a].status = 'in_progress';
  store.audit(u, 'CALIBRATION_EDIT', { mgrId, from: prev, what });
}

const FIELD = { merit: 'Merit %', promoTo: 'Promotion grade', promoPct: 'Promotion %', lump: 'Lump sum', note: 'Note', bonus: 'Bonus score %', grant: 'Grant %' };
export const FIELDS = Object.keys(FIELD);
/** Pay entry after a change, with every value checked. With `blank`, an empty value removes the entry (spreadsheet upload). */
export function applyPatch(e, old, patch, { blank = false } = {}) {
  const cur = { ...old }, LIM = { merit: [0, 100], promoPct: [0, 50], lump: [0, 10_000_000] }, empty = (k) => blank && (patch[k] === '' || patch[k] === null);
  for (const k of ['merit', 'promoPct', 'lump']) if (k in patch) { if (empty(k)) delete cur[k]; else cur[k] = V.num(patch[k], { min: LIM[k][0], max: LIM[k][1], name: k }); }
  for (const [k, kind, max] of [['bonus', 'bonus', 200], ['grant', 'lti', 300]]) if (k in patch) {   // an empty score means the usual one for the rating, so it is never stored as 0
    if (patch[k] === '' || patch[k] === null) { delete cur[k]; continue; }
    if (!R.planFor(e, kind)) fail(400, `${e.name} is not in a ${k === 'bonus' ? 'bonus' : 'long-term incentive'} plan`); cur[k] = V.num(patch[k], { min: 0, max, name: FIELD[k] });
  }
  if ('promoTo' in patch) {
    if (!patch.promoTo) cur.promoTo = null;
    else {
      const g = V.num(patch.promoTo, { int: true, name: 'promoTo' });
      if (!(g in GRADE_MID)) fail(400, `promoTo must be an existing grade (${Object.keys(GRADE_MID)[0]}–${Object.keys(GRADE_MID).at(-1)})`);
      if (g <= e.grade) fail(400, `Promotion grade must be above current grade G${e.grade}`);
      cur.promoTo = g;
    }
  }
  if ('note' in patch) { if (typeof (patch.note ?? '') !== 'string') fail(400, 'note must be text'); cur.note = (patch.note ?? '').slice(0, 500); }
  return cur;
}
export function setInput(mgrId, empId, { was, ...patch }, u) {
  const s = S(), t = T();
  if (!t.reports(mgrId).includes(empId)) fail(404, 'Employee does not report to this manager');
  const sh = sheetFor(mgrId, u); if (!sh.canEdit) fail(409, sh.locked ? 'Worksheet is locked (cycle state or submitted)' : 'You cannot edit this worksheet');
  if (empId === u.id || empId === u.actor) fail(403, 'Conflict of interest: you cannot set your own pay');
  const e = t.byId.get(empId); if (!e.eligible) fail(400, `Not eligible: ${e.ineligibleReason}`);
  const old = s.inputs[empId] || {}, cur = applyPatch(e, old, patch);
  const stale = Object.keys(asMap(was, 'was')).filter((k) => Object.hasOwn(FIELD, k) && k in patch && !same(old[k], was[k]) && !same(old[k], cur[k] ?? ''));
  if (stale.length) {
    const k = stale[0], who = s.audit.find((a) => a.action === 'EDIT' && a.detail.empId === empId && k in a.detail.patch)?.by;
    conflict(`${who || 'Someone else'} changed ${FIELD[k]} for ${e.name} to ${old[k] || 'blank'} after you opened this page. Your change was not saved. Enter it again if you want to replace theirs.`, { field: k, current: old[k] ?? '' });
  }
  reopenForEdit(mgrId, u, { emp: e.name, before: s.inputs[empId] || null, after: cur });
  store.putInput(empId, cur);
  nodeRec(mgrId); if (s.nodes[mgrId].status === 'returned') s.nodes[mgrId].status = 'in_progress';
  store.audit(u, 'EDIT', { emp: e.name, empId, patch });
  store.save();
  return sheetFor(mgrId, u);
}

export function applyGuidelines(mgrId, { overwrite = false } = {}, u) {
  const s = S(); const sh = sheetFor(mgrId, u); if (!sh.canEdit) fail(409, 'Worksheet is locked');
  let n = 0; reopenForEdit(mgrId, u, { action: 'apply-guidelines' });
  for (const r of sh.rows) {
    if (!r.eligible || r.id === u.id) continue; const old = s.inputs[r.id] || {}, grant = r.grant && (old.grant === undefined || overwrite) ? { grant: r.grant.guide[1] } : null;
    if (old.merit !== undefined && !overwrite) { if (grant) { store.putInput(r.id, { ...old, ...grant }); n++; } continue; }
    // budget-scaled target, capped at the guideline max; the minimum is a warning guardrail, not forced (forcing it can overshoot the budget)
    const merit = Math.max(0, Math.min(r.guideline.max, Math.round(r.guideline.target * 10) / 10));
    store.putInput(r.id, { ...old, merit, ...grant }); n++;
  }
  store.audit(u, 'APPLY_GUIDELINES', { mgrId, count: n, overwrite }); store.save();
  return sheetFor(mgrId, u);
}

export function clearInputs(mgrId, u) {
  const sh = sheetFor(mgrId, u); if (!sh.canEdit) fail(409, 'Worksheet is locked');
  reopenForEdit(mgrId, u, { action: 'clear' });
  for (const r of sh.rows) if (r.id !== u.id) store.putInput(r.id, r.input.equity ? { equity: r.input.equity } : undefined);   // HR's equity adjustment stays
  store.audit(u, 'CLEAR', { mgrId }); store.save(); return sheetFor(mgrId, u);
}

/* ---------------- workflow ---------------- */
export function blockers(mgrId) {
  known(mgrId);
  const sh = sheetFor(mgrId, { role: 'hr', id: 'sys' }); const out = [], warns = [];
  for (const r of sh.rows) for (const f of r.flags) {
    if (f.severity === 'error') out.push({ emp: r.name, msg: f.msg, code: f.code, p: f.p });
    else if (f.needsNote) out.push({ emp: r.name, msg: `${f.msg.split(' – ')[0]} – add a justification note`, code: f.code, p: f.p, needsNote: true });
    else warns.push({ emp: r.name, msg: f.msg, code: f.code, p: f.p });
  }
  const over = sh.budget.directSpend > sh.budget.direct + 0.5;
  if (over && S().cycle.budgetEnforcement === 'hard') out.push({ emp: '(budget)', code: 'OVER_BUDGET', p: { over: Math.round(sh.budget.directSpend - sh.budget.direct) }, msg: `Over budget by ${Math.round(sh.budget.directSpend - sh.budget.direct).toLocaleString()}` });
  let late = over; for (const [k, code, what] of [['bonus', 'OVER_BONUS', 'Bonuses'], ['grant', 'OVER_GRANT', 'Grants']]) { const x = sh.rewards?.[k], by = x ? Math.round(x.spend - x.budget) : 0; if (by < 1) continue; late = true; (S().cycle.budgetEnforcement === 'hard' ? out : warns).push({ emp: '(budget)', code, msg: `${what} are over budget by ${by.toLocaleString('en-US')}`, p: { over: by } }); }
  return { blockers: out, warnings: warns, over, late };
}
export function checkSheet(mgrId, u) { known(mgrId); if (!canView(u, mgrId)) fail(403, 'Outside your organization'); return blockers(mgrId); }
export function submit(mgrId, u) {
  known(mgrId);
  const t = T(); const sh = sheetFor(mgrId, u);
  if (!sh.canEdit || u.id !== mgrId && u.role !== 'hr' && !t.chain(mgrId).includes(u.id)) fail(403, 'Cannot submit this worksheet');
  if (!mayEditState()) fail(409, 'Cycle is not accepting submissions');
  const b = blockers(mgrId); if (b.blockers.length) throw new HttpError(422, 'Fix blocking issues before submitting', b.blockers);
  const n = nodeRec(mgrId); n.status = 'submitted'; n.submittedAt = new Date().toISOString(); n.submittedBy = u.name; n.overBudget = b.late; n.comment = undefined;
  n.route = { steps: mgrId === t.root ? [] : M.extraSteps(S().cycle.approvalRules, routeFacts(mgrId, b.late)), done: [] };
  store.audit(u, 'SUBMIT', { mgrId, spend: sh.budget.directSpend, overBudget: b.late }); store.save();
  return sheetFor(mgrId, u);
}
/** Who may approve/return a node. Nobody may act on a worksheet that decides their own pay. */
function approverError(mgrId, u, { returning = false } = {}) {
  const t = T();
  if (u.id === mgrId || t.reports(mgrId).includes(u.id)) return 'Conflict of interest: your own pay is decided in this worksheet';
  if (t.chain(u.id).includes(mgrId)) return 'Conflict of interest: you work for this person';
  if (mgrId === t.root) return u.role === 'board' || (S().cycle.rootApprovers || []).includes(u.id) ? null : 'The top-level worksheet must be approved by the Compensation Committee';
  if (t.chain(mgrId).includes(u.id) || u.role === 'hr' || (returning && u.role === 'board')) return null;
  return 'You are not an approver for this organization';
}
/* ---------------- approval steps ----------------
 * The usual approval comes first. HR's rules can add a second manager, HR or an executive; each step needs a different person.
 */
export const divisions = () => [...new Set(S().emps.filter((e) => e.managerId).map((e) => e.division))].sort();
/** What the approval rules look at. */
function routeFacts(id, over) {
  const t = T(), rs = t.reports(id).map((x) => t.byId.get(x)).filter((e) => e.eligible).map(row), sum = (f) => rs.reduce((a, x) => a + f(x), 0);
  return { over, division: t.byId.get(id).division, spend: directSpend(id), promotions: sum((x) => Number(x.r.promoAmt > 0)), flags: sum((x) => x.flags.length), raise: rs.reduce((a, x) => Math.max(a, x.r.totalPct), 0) };
}
const routeOf = (id) => S().nodes[id]?.route || { steps: [], done: [] };
/** The step waiting now. Worksheets submitted before there were steps need the usual approval only. */
const nextStep = (id) => { const r = routeOf(id); return r.done.length ? r.steps.find((s) => !r.done.some((d) => d.step === s)) || null : 'line'; };
/** Their own pay is in this worksheet, or they work under the person whose worksheet it is. */
const stake = (h, id) => h === id || T().reports(id).includes(h) || (T().byId.has(h) && T().chain(h).includes(id));
/** Who can give an extra step. When nobody can, an executive does; failing that the committee, which may act more than once, so a route can always finish. */
function stepPeople(need, id) {
  const used = new Set(routeOf(id).done.flatMap((d) => [d.byId, d.actor])), free = (x) => !used.has(x) && !stake(x, id), staff = (role) => users().filter((u) => u.role === role).map((u) => u.id).filter(free);
  const first = need === 'above' ? T().chain(id).filter(free) : staff(need); if (first.length) return first;
  const exec = staff('exec'); return exec.length ? exec : [BOARD_ID];
}
const waitingFor = (id) => { const s = nextStep(id); return !s ? [] : s === 'line' ? [T().byId.get(id).managerId || BOARD_ID] : stepPeople(s, id); };
const viewRoute = (id) => { const r = routeOf(id); return r.steps.length ? ['line', ...r.steps].map((k) => { const d = r.done.find((x) => x.step === k); return { k, by: d?.by || null, at: d?.at || null }; }) : null; };
const STEP_NAME = { above: 'a second manager', hr: 'HR', exec: 'an executive' };
/** approverError, allowing for the steps already given. */
function stepError(id, u, { returning = false } = {}) {
  const base = approverError(id, u, { returning }), step = nextStep(id); if (!step || step === 'line') return base;
  const mine = (d) => [d.byId, d.actor].some((x) => x && (x === u.id || x === u.actor)), did = routeOf(id).done.some(mine);
  if (stepPeople(step, id).includes(u.id) && (u.id === BOARD_ID || !did)) return null;
  if (returning || (base && stake(u.id, id))) return base; return did ? 'You have already approved this worksheet. The next approval has to come from someone else.' : `This worksheet now needs approval from ${STEP_NAME[step]}`;
}
export function approve(mgrId, u, { submittedAt, step: seen } = {}) {
  known(mgrId);
  const t = T(); const n = nodeRec(mgrId);
  const err = stepError(mgrId, u); if (err) fail(403, err);
  if (n.status !== 'submitted') fail(409, 'Node is not submitted');
  if (submittedAt !== undefined && submittedAt !== n.submittedAt) conflict('This worksheet was changed and submitted again after you opened this page. Review the new figures before approving.');
  const pend = t.childMgrs(mgrId).filter((c) => statusOf(c) !== 'approved');
  if (pend.length) fail(409, `Waiting on approval of: ${pend.map((c) => t.byId.get(c).name).join(', ')}`);
  const step = nextStep(mgrId) || 'line', at = new Date().toISOString();
  if (seen !== undefined && seen !== step) conflict('Someone else approved this worksheet after you opened this page, so it is now at a different step. Reload the page before approving.');
  n.route = { steps: routeOf(mgrId).steps, done: [...routeOf(mgrId).done, { step, byId: u.id, actor: u.actor, by: u.name, at }] };
  const next = nextStep(mgrId); if (!next) { n.status = 'approved'; n.approvedBy = u.name; n.approvedAt = at; }
  store.audit(u, next ? 'APPROVE_STEP' : 'APPROVE', { mgrId, name: t.byId.get(mgrId).name, ...(next || step !== 'line' ? { step, next: next || undefined } : {}) }); store.save();
  return { ok: true, approved: !next, next };
}
const cascadeUp = (id) => { for (const a of T().chain(id)) if (['submitted', 'approved'].includes(S().nodes[a]?.status)) S().nodes[a].status = 'in_progress'; };
export function sendBack(mgrId, comment, u) {
  known(mgrId);
  const n = nodeRec(mgrId);
  const err = stepError(mgrId, u, { returning: true }); if (err) fail(403, err);
  if (typeof comment !== 'string' || comment.trim().length < 3) fail(400, 'A comment is required when returning');
  n.status = 'returned'; n.comment = `${u.name}: ${comment}`; cascadeUp(mgrId);
  store.putRow('notices', { to: mgrId, kind: 'returned', mgrId, by: u.name, at: new Date().toISOString() });
  store.audit(u, 'RETURN', { mgrId, comment }); store.save(); return { ok: true };
}
/** Bulk return: reopen a node and every sub-manager node that is submitted/approved. */
export function reopenSubtree(mgrId, comment, u) {
  known(mgrId);
  const t = T(); if (!t.byId.get(mgrId)) fail(404, 'Unknown node');
  if (!(u.role === 'hr' || u.role === 'board' || t.chain(mgrId).includes(u.id) || u.id === mgrId)) fail(403, 'Not allowed to reopen this organization');
  if (typeof comment !== 'string' || comment.trim().length < 3) fail(400, 'A comment is required');
  if (['finalized', 'published'].includes(S().cycle.state)) fail(409, 'Cycle is finalized');
  let n = 0;
  for (const id of [mgrId, ...t.subtree(mgrId).filter((x) => t.isMgr(x))]) {
    const rec = nodeRec(id);
    if (['submitted', 'approved'].includes(rec.status)) { rec.status = 'returned'; rec.comment = `${u.name}: ${comment}`; n++; }
  }
  cascadeUp(mgrId); S().cycle.signoffs = []; S().cycle.execSignedOff = null;
  store.audit(u, 'REOPEN_SUBTREE', { mgrId, count: n, comment }); store.save(); return { reopened: n };
}

/* ---------------- budgets ---------------- */
export function budgetView(mgrId, u) {
  known(mgrId);
  if (!canView(u, mgrId)) fail(403, 'Outside your organization');
  const s = S(), t = T(), f = globalFactor();
  const kids = t.childMgrs(mgrId).map((c) => {
    const subs = t.subtree(c).map((x) => t.byId.get(x)).filter((e) => e.eligible);
    const sal = subs.reduce((a, e) => a + E.salB(e), 0);
    const need = subs.reduce((a, e) => a + (E.salB(e) * E.guidelineFor(s.cycle.matrix, e, f)[1]) / 100, 0);
    const own = t.byId.get(c);
    return { id: c, name: own.name, nameAr: own.nameAr, title: own.title, headcount: subs.length, payroll: Math.round(sal), budget: s.budgets[c] || 0, spend: orgSpend(c), projected: projectedCost(c), guidelineNeed: Math.round(need), floor: t.childMgrs(c).reduce((a, g) => a + (s.budgets[g] || 0), 0), status: statusOf(c) };
  });
  const org = s.budgets[mgrId] || 0, passed = kids.reduce((a, k) => a + k.budget, 0);
  return { id: mgrId, name: t.byId.get(mgrId).name, nameAr: t.byId.get(mgrId).nameAr, org, passed: E.round2(passed), direct: E.round2(org - passed), directPayroll: Math.round(t.reports(mgrId).map((x) => t.byId.get(x)).filter((e) => e.eligible && !t.isMgr(e.id)).reduce((a, e) => a + E.salB(e), 0)), children: kids, editable: ['draft', 'planning', 'calibration'].includes(s.cycle.state) };
}
export function setBudget(mgrId, children, u, was) {
  known(mgrId);
  const s = S(), t = T();
  if (!(u.id === mgrId || t.chain(mgrId).includes(u.id) || u.role === 'hr')) fail(403, 'Cannot reallocate this budget');
  if (!['draft', 'planning', 'calibration'].includes(s.cycle.state)) fail(409, 'Budgets are locked in this cycle state');
  const valid = new Set(t.childMgrs(mgrId));
  if (!children || typeof children !== 'object' || Array.isArray(children)) fail(400, 'children must be an object of {managerId: amount}');
  for (const id of Object.keys(children)) if (!valid.has(id)) fail(400, `${id} is not a direct sub-manager`);
  const merged = Object.fromEntries([...valid].map((c) => [c, children[c] !== undefined ? V.num(children[c], { min: 0, max: 1e10, name: `budget for ${c}` }) : s.budgets[c] || 0]));
  for (const [c, v] of Object.entries(asMap(was, 'was'))) if (valid.has(c) && c in children && !(Math.abs((s.budgets[c] || 0) - Number(v)) < 0.005)) conflict(`Someone else changed ${t.byId.get(c).name}'s budget to ${Math.round(s.budgets[c] || 0).toLocaleString('en-US')} after you opened this page. Nothing was saved. Review it and save again.`, { id: c });
  const err = E.validatePassDown(s.budgets, t, mgrId, merged); if (err) fail(422, err);
  for (const [c, v] of Object.entries(merged)) {
    const floor = t.childMgrs(c).reduce((a, g) => a + (s.budgets[g] || 0), 0);
    if (v + 0.5 < floor) fail(422, `${t.byId.get(c).name}'s budget cannot go below ${Math.round(floor).toLocaleString()} already passed down`);
  }
  Object.assign(s.budgets, Object.fromEntries(Object.entries(merged).map(([k, v]) => [k, E.round2(v)])));
  store.audit(u, 'BUDGET_ALLOC', { mgrId, children: merged }); store.save();
  return budgetView(mgrId, u);
}
export function setPool({ was, ...p }, u) {
  need(u, 'hr'); const s = S(), t = T(); unchanged(was, p);
  if (!['draft', 'planning', 'calibration'].includes(s.cycle.state)) fail(409, 'Budgets are locked in this cycle state');
  const staged = {};
  for (const k of ['meritPoolPct', 'promoPoolPct', 'holdbackPct']) if (k in p) staged[k] = V.num(p[k], { min: 0, max: 50, name: k });
  Object.assign(s.cycle, staged);
  if (p.allocMethod) s.cycle.allocMethod = p.allocMethod === 'payroll' ? 'payroll' : 'matrix';
  const payroll = s.emps.filter((e) => e.eligible).reduce((a, e) => a + E.salB(e), 0);
  const total = Math.round((payroll * (s.cycle.meritPoolPct + s.cycle.promoPoolPct)) / 100);
  s.budgets = E.autoAllocate(s.emps, t, total, s.cycle);
  store.audit(u, 'POOL_SET', { ...p, total }); store.save(); return { total };
}
/** Settings someone else changed since the page was opened. Exchange rates are compared one by one. */
function unchanged(was, p) {
  const c = S().cycle; asMap(was, 'was');
  for (const k of Object.keys(was || {})) { if (!(k in p) || !Object.hasOwn(c, k)) continue;
    if (k === 'fx' ? Object.entries(asMap(was.fx, 'was.fx')).some(([cur, v]) => !same(c.fx[cur], v)) : !same(c[k], was[k])) conflict('Someone else changed these settings after you opened this page. Nothing was saved. Reload the page to see the current settings.', { field: k }); }
}
export function updateCycle({ was, ...p }, u) {
  need(u, 'hr'); const c = S().cycle; unchanged(was, p);
  if (loadStarted()) fail(409, LOADED);
  const KNOWN = ['name', 'effectiveDate', 'maxMeritPct', 'minMonthsSinceIncrease', 'budgetEnforcement', 'guidelineEnforcement', 'matrix', 'rootApprovers', 'requiredSignoffs', 'fx', 'allowanceLinked', 'equityPoolPct', 'approvalRules'];
  const unknown = Object.keys(p || {}).filter((k) => !KNOWN.includes(k));
  if (unknown.length) fail(400, `Unknown setting(s): ${unknown.join(', ')}`);
  const next = {};   // validate everything first, apply atomically
  if ('name' in p) { if (typeof p.name !== 'string' || !p.name.trim() || p.name.length > 120) fail(400, 'name must be 1–120 characters'); next.name = p.name.trim(); }
  if ('effectiveDate' in p) next.effectiveDate = V.isoDate(p.effectiveDate, 'effectiveDate');
  if ('maxMeritPct' in p) next.maxMeritPct = V.num(p.maxMeritPct, { min: 0, max: 100, name: 'maxMeritPct' });
  if ('equityPoolPct' in p) next.equityPoolPct = V.num(p.equityPoolPct, { min: 0, max: 5, name: 'equityPoolPct' });
  if ('minMonthsSinceIncrease' in p) next.minMonthsSinceIncrease = V.num(p.minMonthsSinceIncrease, { min: 0, max: 60, int: true, name: 'minMonthsSinceIncrease' });
  if ('budgetEnforcement' in p) next.budgetEnforcement = V.oneOf(p.budgetEnforcement, ['soft', 'hard'], 'budgetEnforcement');
  if ('guidelineEnforcement' in p) next.guidelineEnforcement = V.oneOf(p.guidelineEnforcement, ['warn', 'error'], 'guidelineEnforcement');
  if ('allowanceLinked' in p) { if (typeof p.allowanceLinked !== 'boolean') fail(400, 'allowanceLinked must be true or false'); next.allowanceLinked = p.allowanceLinked; }
  if ('requiredSignoffs' in p) next.requiredSignoffs = V.num(p.requiredSignoffs, { min: 1, max: 3, int: true, name: 'requiredSignoffs' });
  if ('approvalRules' in p) next.approvalRules = M.approvalRules(p.approvalRules, divisions());
  if ('matrix' in p) { const err = V.matrixError(p.matrix, next.maxMeritPct ?? c.maxMeritPct); if (err) fail(400, err); next.matrix = p.matrix; }
  if ('fx' in p) {
    if (!p.fx || typeof p.fx !== 'object') fail(400, 'fx must be an object {CUR: rate}');
    next.fx = Object.create(null); for (const [k, v] of Object.entries(p.fx)) { if (!/^[A-Z]{3}$/.test(k)) fail(400, `fx key ${k.slice(0, 20)} must be a 3-letter currency code`); next.fx[k] = V.num(v, { min: 0.0001, max: 100000, name: `fx.${k}` }); }
    next.fx = { ...c.fx, ...next.fx };   // partial updates keep the other currencies
    if (next.fx[c.currency] !== undefined && next.fx[c.currency] !== 1) fail(400, `fx.${c.currency} (base currency) must be 1`);
    next.fx[c.currency] = 1;
  }
  Object.assign(c, next); if (next.fx) store.stampFx();
  store.audit(u, 'CYCLE_CONFIG', { ...next, matrix: next.matrix ? '(updated)' : undefined }); store.save(); return c;
}

/* ---------------- cycle state machine ---------------- */
export function transition(to, u, opts = {}) {
  need(u, 'hr'); const s = S(), t = T(); const from = s.cycle.state;
  const i = store.STATES.indexOf(from), j = store.STATES.indexOf(to);
  if (typeof to !== 'string' || j < 0) fail(400, 'Unknown state');
  if (from === 'published') fail(409, 'Cycle already published to Fusion');
  if (loadStarted()) fail(409, LOADED);
  if (to === 'published') fail(409, 'Publish from the Fusion page to finish the cycle');
  if (j > i + 1 || j < i - 1) fail(409, `Cannot move ${from} → ${to}`);
  if (to === 'finalized') {
    if (statusOf(t.root) !== 'approved') fail(422, 'Every organization, including the top node, must be approved first');
    const have = (s.cycle.signoffs || []).length, want = s.cycle.requiredSignoffs || 2;
    if (have < want) fail(422, `Sign-off required: ${have} of ${want} distinct signers`);
  }
  if (to === 'approval') { const open = nodesWithReports().filter((id) => !['submitted', 'approved'].includes(statusOf(id))); if (open.length) fail(422, `${open.length} manager worksheet(s) still not submitted`); }
  if (j < i) {
    s.cycle.signoffs = []; s.cycle.execSignedOff = null;
    if (opts.reopen === 'all' && from !== 'finalized') reopenSubtree(t.root, `Cycle moved back to ${STATE_NAME(to)}`, u);
  }
  if (j < i && s.cycle.letters) s.cycle.letters = null;   // figures may change again, so released letters are withdrawn
  s.cycle.state = to; store.audit(u, 'STATE', { from, to, reopen: opts.reopen || 'keep' }); store.save(); return s.cycle;
}
const STATE_NAME = (x) => ({ draft: 'Setup', planning: 'Manager Planning', calibration: 'Calibration', approval: 'Approvals', finalized: 'Finalized' }[x] || x);
const nodesWithReports = () => S().emps.filter((e) => T().reports(e.id).length).map((e) => e.id);
const signedRewards = () => { const x = R.teamRewards(S().emps); return x ? { bonus: x.bonus?.spend, grants: x.grant?.spend } : {}; };
export function signOff(u) {
  need(u, 'exec', 'hr', 'board'); const s = S(), t = T();
  if (statusOf(t.root) !== 'approved') fail(422, 'Top-level organization must be approved before sign-off');
  if (t.reports(t.root).includes(u.id)) fail(403, 'Conflict of interest: your own pay is in the top-level worksheet');
  s.cycle.signoffs ||= [];
  if (s.cycle.signoffs.some((x) => x.id === u.id)) fail(409, 'You have already signed off');
  s.cycle.signoffs.push({ id: u.id, by: u.name, title: u.title, at: new Date().toISOString(), cost: E.round2(orgSpend(t.root) + equityOf(Object.keys(s.inputs)).cost), ...signedRewards() });
  const want = s.cycle.requiredSignoffs || 2;
  s.cycle.execSignedOff = s.cycle.signoffs.length >= want ? s.cycle.signoffs.at(-1) : null;
  store.audit(u, 'SIGNOFF', { n: s.cycle.signoffs.length, of: want }); store.save(); return s.cycle;
}

/* ---------------- analytics ---------------- */
export function orgTree(scopeId, u, depth = 3) {
  known(scopeId);
  if (!canView(u, scopeId)) fail(403, 'Outside your organization');
  const t = T(), s = S();
  const node = (id, d) => {
    const e = t.byId.get(id), subs = t.subtree(id).map((x) => t.byId.get(x)).filter((x) => x.eligible);
    return { id, name: e.name, nameAr: e.nameAr, title: e.title, headcount: subs.length, budget: s.budgets[id] || 0, spend: orgSpend(id), projected: projectedCost(id), status: statusOf(id), payroll: Math.round(subs.reduce((a, x) => a + E.salB(x), 0)), children: d > 0 ? t.childMgrs(id).map((c) => node(c, d - 1)) : [] };
  };
  return node(scopeId, depth);
}

function equityFor(ids, eff = (e) => row(e).r) {
  const t = T(); const pre = [], post = [];
  for (const id of ids) {
    const e = t.byId.get(id); if (!e.eligible || !['F', 'M'].includes(e.gender)) continue;
    const r = eff(e);
    pre.push({ gender: e.gender, family: e.family, grade: e.grade, compa: e.salary / e.mid });
    post.push({ gender: e.gender, family: e.family, grade: r.newGrade || e.grade, compa: r.newSalary / (r.newMid || e.mid) });
  }
  return { before: E.equityGap(pre), after: E.equityGap(post) };
}

export function dashboard(scopeId, u) {
  known(scopeId);
  if (!canView(u, scopeId)) fail(403, 'Outside your organization');
  const t = T(), s = S(); const ids = t.subtree(scopeId); const emps = ids.map((i) => t.byId.get(i)).filter((e) => e.eligible);
  const touchedNode = (e) => entered(e.id) || ['submitted', 'approved'].includes(statusOf(e.managerId));
  const f = globalFactor();
  const eff = (e) => { if (touchedNode(e) || S().inputs[e.id]?.equity) return row(e).r; const inc = (e.salary * E.guidelineFor(s.cycle.matrix, e, f)[1]) / 100, incB = (inc * allowLoad(e)) / (e.fx || 1); return { ...row(e).r, newSalary: e.salary + inc, recurring: E.roundAmt(inc, e.currency), cost: E.roundAmt(inc, e.currency), recurringBase: E.round2(incB), costBase: E.round2(incB) }; };
  const payroll = emps.reduce((a, e) => a + E.salB(e), 0);
  const planned = spendOf(ids), projected = projectedCost(scopeId);
  const perf = [1, 2, 3, 4, 5].map((p) => {
    const g = emps.filter((e) => e.perf === p); const pay = g.reduce((a, e) => a + E.salB(e), 0), rec = g.reduce((a, e) => a + eff(e).recurringBase, 0);
    return { perf: p, label: E.PERF_LABELS[p], n: g.length, avgPct: pay ? E.round2((rec / pay) * 100) : 0, avgCompa: g.length ? E.round2(g.reduce((a, e) => a + e.salary / e.mid, 0) / g.length) : 0 };
  });
  const bins = ['<0.85', '0.85-0.95', '0.95-1.05', '1.05-1.15', '>1.15'], idx = (c) => c < 0.85 ? 0 : c < 0.95 ? 1 : c < 1.05 ? 2 : c < 1.15 ? 3 : 4;
  const before = [0, 0, 0, 0, 0], after = [0, 0, 0, 0, 0];
  for (const e of emps) { before[idx(e.salary / e.mid)]++; const r = eff(e); after[idx((e.salary + r.recurring) / (r.newMid || e.mid))]++; }
  const mgrs = ids.filter((i) => t.isMgr(i)).concat(t.isMgr(scopeId) ? [scopeId] : []);
  const status = {}; for (const m of mgrs) { const st = statusOf(m); status[st] = (status[st] || 0) + 1; }
  const budget = s.budgets[scopeId] || 0;
  const flagged = emps.filter((e) => row(e).flags.length).length;
  const receiving = emps.filter((e) => eff(e).cost > 0).length;
  return {
    scope: { id: scopeId, name: t.byId.get(scopeId).name, nameAr: t.byId.get(scopeId).nameAr, title: t.byId.get(scopeId).title },
    cycle: { signoffs: s.cycle.signoffs || [], requiredSignoffs: s.cycle.requiredSignoffs || 2, name: s.cycle.name, promoPoolPct: s.cycle.promoPoolPct, meritPoolPct: s.cycle.meritPoolPct, state: s.cycle.state, effectiveDate: s.cycle.effectiveDate, signedOff: s.cycle.execSignedOff, timeline: s.cycle.timeline },
    kpi: { headcount: emps.length, payroll: Math.round(payroll), budget, planned, projected, projectedPct: payroll ? E.round2((projected / payroll) * 100) : 0, budgetPct: payroll ? E.round2((budget / payroll) * 100) : 0, utilization: budget ? E.round2((projected / budget) * 100) : 0, receiving, flagged, completed: status.approved || 0, nodes: mgrs.length },
    perf, compa: { bins, before, after }, status,
    equity: equityFor(ids, (e) => { const x = eff(e); return { ...x, newSalary: x.newSalary ?? e.salary + x.recurring, newMid: x.newMid || e.mid, newGrade: x.newGrade || e.grade }; }),
    nationalisation: nationalisation(emps, eff),
    orgs: t.childMgrs(scopeId).map((c) => orgTree(c, u, 0)),
    equityAdj: equityOf(ids), rewards: R.teamRewards(ids.map((i) => t.byId.get(i))),
    pending: mgrs.filter((m) => statusOf(m) === 'submitted' && (u.role !== 'manager' || !stepError(m, u))).map((m) => ({ id: m, name: t.byId.get(m).name })),
  };
}

function nationalisation(emps, eff) {
  const by = {}; const tot = { n: { pay: 0, inc: 0, c: 0, compa: 0 }, x: { pay: 0, inc: 0, c: 0, compa: 0 } };
  for (const e of emps) {
    const k = e.country, nat = e.nationality === 'National', g = (by[k] ||= { country: k, name: COUNTRIES[k]?.name || k, nameAr: COUNTRIES[k]?.ar, headcount: 0, nationals: 0, target: NATIONALISATION_TARGET[k] ?? 0 });
    g.headcount++; if (nat) g.nationals++;
    const t = nat ? tot.n : tot.x, r = eff(e); t.pay += E.salB(e); t.inc += r.recurringBase; t.c++; t.compa += e.salary / e.mid;
  }
  const fin = (t) => ({ n: t.c, avgPct: t.pay ? E.round2((t.inc / t.pay) * 100) : 0, avgCompa: t.c ? E.round2(t.compa / t.c) : 0 });
  return { countries: Object.values(by).map((g) => ({ ...g, share: g.headcount ? E.round2((g.nationals / g.headcount) * 100) : 0, target: Math.round(g.target * 100) })).sort((a, b) => b.headcount - a.headcount), nationals: fin(tot.n), expats: fin(tot.x) };
}

export function scenario(q, u) {
  const s = S(), t = T(); const scope = u.scope; const emps = t.subtree(scope).map((x) => t.byId.get(x)).filter((e) => e.eligible);
  const payroll = emps.reduce((a, e) => a + E.salB(e), 0);
  const merit = V.num(q.merit ?? s.cycle.meritPoolPct, { min: 0, max: 20, name: 'merit' }), promo = V.num(q.promo ?? s.cycle.promoPoolPct, { min: 0, max: 10, name: 'promo' });
  const budget = (payroll * merit) / 100;
  const matrix = q.flat === '1' ? Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, E.COMPA_BANDS.map(() => [0, p === 1 ? 0 : 3, 99])])) : s.cycle.matrix;
  const f = E.fitFactor(emps, matrix, budget);
  const perf = [1, 2, 3, 4, 5].map((p) => { const g = emps.filter((e) => e.perf === p); const pay = g.reduce((a, e) => a + E.salB(e), 0); const inc = g.reduce((a, e) => a + (E.salB(e) * E.guidelineFor(matrix, e)[1] * f) / 100, 0); return { perf: p, n: g.length, avgPct: pay ? E.round2((inc / pay) * 100) : 0 }; });
  const p5 = perf[4].avgPct, p3 = perf[2].avgPct;
  return { merit, promo, payroll: Math.round(payroll), meritCost: Math.round(budget), promoCost: Math.round((payroll * promo) / 100), totalCost: Math.round((payroll * (merit + promo)) / 100), scale: E.round2(f), perf, differentiation: p3 ? E.round2(p5 / p3) : 0 };
}

export function exceptions(u) {
  need(u, 'hr', 'exec', 'board'); const t = T(); const out = [];
  for (const e of S().emps) {
    if (!e.eligible || !t.byId.get(e.managerId)) continue;
    const { r, flags } = row(e);
    for (const f of flags) out.push({ empId: e.id, name: e.name, mgrId: e.managerId, mgr: t.byId.get(e.managerId).name, severity: f.severity, code: f.code, p: f.p, msg: f.msg, pct: r.totalPct, note: S().inputs[e.id]?.note || '' });
  }
  // org-level budget overruns
  for (const id of nodesWithReports()) { const b = S().budgets[id]; if (b && orgSpend(id) > b + 0.5) out.unshift({ empId: '', name: t.byId.get(id).name, mgrId: id, mgr: t.byId.get(id).name, severity: 'warn', code: 'ORG_OVER_BUDGET', msg: `Org spend ${Math.round(orgSpend(id)).toLocaleString()} exceeds budget ${Math.round(b).toLocaleString()}`, p: { spend: Math.round(orgSpend(id)), budget: Math.round(b) }, pct: 0, note: '' }); }
  return out.slice(0, 300);
}
export function progress(u, q = {}) {
  need(u, 'hr', 'exec', 'board'); const t = T();
  const minLevel = q.minLevel ? V.num(q.minLevel, { min: 1, max: 9, int: true, name: 'minLevel' }) : 0, limit = q.limit ? V.num(q.limit, { min: 1, max: 5000, int: true, name: 'limit' }) : 5000;
  return nodesWithReports().map((id) => { const e = t.byId.get(id); return { id, name: e.name, nameAr: e.nameAr, title: e.title, status: statusOf(id), headcount: t.reports(id).length, budget: E.directBudget(S().budgets, t, id), spend: directSpend(id), submittedAt: S().nodes[id]?.submittedAt, level: e.grade }; })
    .filter((p) => p.level >= minLevel && (!q.status || p.status === q.status)).sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).slice(0, limit);
}
/** Worksheets this user can act on, with the context needed to decide without opening each one. */
export function approvals(u, limit = 200) {
  const t = T(), out = [];
  for (const id of nodesWithReports()) {
    if (statusOf(id) !== 'submitted') continue;
    const canApprove = !stepError(id, u), canReturn = !stepError(id, u, { returning: true });
    if (!canApprove && !canReturn) continue;
    const e = t.byId.get(id), n = S().nodes[id] || {};
    out.push({ id, name: e.name, nameAr: e.nameAr, title: e.title, level: e.grade, headcount: t.reports(id).length, budget: E.directBudget(S().budgets, t, id), spend: directSpend(id), flags: t.reports(id).reduce((a, r) => a + row(t.byId.get(r)).flags.length, 0),
      equity: equityOf(t.reports(id)).cost, rewards: rewardsOf(id), waitingOn: t.childMgrs(id).filter((c) => statusOf(c) !== 'approved').length, submittedAt: n.submittedAt, submittedBy: n.submittedBy, step: nextStep(id), route: viewRoute(id), canApprove, canReturn });
  }
  out.sort((a, b) => Number(b.canApprove) - Number(a.canApprove) || a.waitingOn - b.waitingOn || a.level - b.level || a.name.localeCompare(b.name));
  return { total: out.length, items: out.slice(0, limit) };
}
export const auditLog = (u) => { need(u, 'hr', 'exec', 'board'); return S().audit.slice(0, 200); };

/* ---------------- Fusion ---------------- */
export function results() {
  return S().emps.filter((e) => e.managerId).map((e) => { const b = R.rewardOf(e).bonus; return { id: e.id, ...row(e).r, ...(e.eligible ? {} : { cost: 0, recurring: 0, lump: 0, newGrade: e.grade }), bonus: b?.amount || 0, bonusDate: b?.payDate }; }).filter((r) => r.cost > 0 || r.bonus > 0);
}
/** Once Fusion has accepted anything, going back would leave its records and ours disagreeing about someone's pay. */
let publishing = false;
const LOADED = 'Some changes are already in Fusion, so the cycle can no longer change. Finish the load from the Fusion page.';
const loadStarted = () => { if (publishing) return true; for (const l of S().lines.values()) if (['accepted', 'sending', 'needs_hdl'].includes(l.status)) return true; return false; };
const planned = () => fusion.buildChanges(S().emps, results(), S().cycle);
export function resetAll(u) { need(u, 'hr'); if (publishing) fail(409, 'Changes are being sent to Fusion. Try again when that has finished.'); fusion.forget(); store.reset(u); return { ok: true }; }

export function fusionStatus(u) {
  need(u, 'hr');
  const s = S(), changes = planned(), n = { SALARY: 0, ASSIGNMENT: 0, LUMP_SUM: 0, BONUS: 0 }, load = { accepted: 0, rejected: 0, needs_hdl: 0, sending: 0, waiting: 0 }, rejected = [];
  for (const c of changes) {
    n[c.type]++; const l = s.lines.get(fusion.lineKey(c)); load[l?.status || 'waiting']++;
    if (l?.status === 'rejected' && rejected.length < 200) rejected.push({ employeeId: c.employeeId, name: c.name, type: c.type, error: l.error, attempts: l.attempts });
  }
  if (s.cycle.state === 'published') load.waiting = 0;   // published before line-by-line results were kept
  return {
    mode: fusion.mode(), state: s.cycle.state, publishing, changes: changes.length, counts: { salary: n.SALARY, assignment: n.ASSIGNMENT, lumpSum: n.LUMP_SUM, bonus: n.BONUS }, totals: fusion.totals(changes), baseCurrency: s.cycle.currency,
    load, started: s.lines.size > 0, rejected, simulations: fusion.mode() === 'live' ? [] : fusion.SIMULATIONS, mapping: mappingCount(),
    files: Object.entries(fusion.buildHdlFiles(changes)).map(([name, text]) => ({ name, rows: text.split('\n').length - 2 })),
    log: s.fusionLog.slice(0, 20), published: s.cycle.state === 'published',
  };
}
export function hdl(u, file = 'Salary.dat', legislation) {
  need(u, 'hr');
  if (legislation && !COUNTRIES[legislation]) fail(400, 'Unknown legislation code');
  const files = fusion.buildHdlFiles(planned(), legislation);
  if (!Object.hasOwn(files, file)) { if (['Salary.dat', 'Assignment.dat', 'ElementEntry.dat', 'SalaryComponent.dat'].includes(file)) return ''; fail(404, 'Unknown HDL file'); }
  return files[file];
}
const BATCH = 500;
/**
 * Send every change Fusion has not accepted yet. Each batch is recorded as "sending" before it goes out and with its result afterwards,
 * so after a crash we know which lines to check first instead of paying someone twice.
 */
export async function publish(u, { simulate } = {}) {
  need(u, 'hr'); const s = S();
  if (simulate !== undefined) { if (fusion.mode() === 'live') fail(400, 'simulate is only available with the Fusion mock'); V.oneOf(simulate, fusion.SIMULATIONS, 'simulate'); }
  if (publishing) fail(409, 'Changes are already being sent to Fusion');
  if (s.cycle.state !== 'finalized') fail(409, 'Cycle must be finalized before publishing to Fusion');
  publishing = true;
  try {
    const all = planned(), statusNow = (key) => s.lines.get(key)?.status, todo = all.filter((c) => !['accepted', 'needs_hdl'].includes(statusNow(fusion.lineKey(c))));
    const load = { id: 1 + Math.max(0, ...s.fusionLog.map((l) => l.id)), at: new Date().toISOString(), by: u.name, mode: fusion.mode(), status: 'running', sent: 0, accepted: 0, failed: 0, needsHdl: 0 };
    fusion.prepare({ emps: s.emps, simulate, lines: todo.length }); store.saveLoad(load);
    let stopped = null; const errors = [];
    for (let i = 0; i < todo.length && !stopped; i += BATCH) {
      const batch = todo.slice(i, i + BATCH).map((c) => { const key = fusion.lineKey(c), old = s.lines.get(key); return { c, old, unanswered: old?.status === 'sending', line: { key, employeeId: c.employeeId, type: c.type, status: 'sending', payload: fusion.payloadOf(c), attempts: old?.attempts || 0, sentAt: new Date().toISOString() } }; });
      store.saveLoad(load, batch.map((b) => b.line));
      const done = [], here = new Map();
      for (const b of batch) {
        const promo = `${b.c.employeeId}|ASSIGNMENT`, held = b.c.type === 'SALARY' && b.c.actionCode === 'PROMOTION' && (here.get(promo) ?? statusNow(promo)) === 'rejected';
        let r;
        if (stopped) r = { status: b.unanswered ? 'sending' : 'waiting', error: b.old?.error };
        else if (held) r = { status: 'rejected', error: 'Not sent, because the promotion for this person was rejected.' };
        else { r = await fusion.sendLine(b.c.type, b.line.payload, b.unanswered); b.line.attempts++; if (r.stop) stopped = r.error; if (r.status !== 'needs_hdl') load.sent++; }
        here.set(b.line.key, r.status);
        if (r.status === 'accepted') load.accepted++; else if (r.status === 'needs_hdl') load.needsHdl++; else if (r.status === 'rejected') { load.failed++; if (errors.length < 5) errors.push({ employeeId: b.c.employeeId, name: b.c.name, type: b.c.type, error: r.error }); }
        done.push({ ...b.line, status: r.status, error: r.error, ref: r.ref });
      }
      store.saveLoad(load, done); await new Promise(setImmediate);   // let other people's requests through between batches
    }
    const left = all.filter((c) => !['accepted', 'needs_hdl', 'rejected'].includes(statusNow(fusion.lineKey(c)))).length, rejected = all.filter((c) => statusNow(fusion.lineKey(c)) === 'rejected').length;
    load.status = stopped ? 'stopped' : rejected ? 'partial' : 'completed'; store.saveLoad(load);
    if (!left && !rejected) s.cycle.state = 'published';
    const sum = { sent: load.sent, accepted: load.accepted, failed: load.failed, waiting: left, needsHdl: load.needsHdl, mode: load.mode };
    store.audit(u, 'FUSION_PUSH', { ...sum, status: load.status, simulate }); store.save();
    return { ...sum, status: load.status, stopped, published: s.cycle.state === 'published', errors };
  } finally { publishing = false; }
}
/** Mock: read every worker and salary back through the real mapping and compare with what is loaded. Live: replace the workforce. */
export async function pull(u) {
  need(u, 'hr'); if (loadStarted()) fail(409, LOADED);
  const live = fusion.mode() === 'live', s = S(); if (!live) fusion.prepare({ emps: s.emps, lines: 0 });
  const got = await fusion.pullWorkers();
  if (live) { if (loadStarted()) fail(409, LOADED); store.replaceEmployees(got); store.audit(u, 'FUSION_PULL', { mode: 'live', count: got.length }); store.save(); return { mode: 'live', employees: got.length }; }
  const by = new Map(got.map((e) => [e.fusion.personNumber, e])), person = (id) => (id ? T().byId.get(id).fusion.personNumber : null);
  const differ = s.emps.filter((e) => { const g = by.get(e.fusion.personNumber); return !g || ['name', 'title', 'grade', 'country', 'gender', 'salary', 'currency', 'hireDate', 'lastIncreaseDate'].some((k) => g[k] !== e[k]) || g.housing !== (e.housing || 0) || g.transport !== (e.transport || 0) || g.managerId !== person(e.managerId); });
  store.audit(u, 'FUSION_PULL', { mode: 'mock', count: got.length, differences: differ.length }); store.save();
  return { mode: 'mock', employees: got.length, differences: differ.length, note: 'Read from the Fusion mock and compared. Nothing was replaced.' };
}
