// Which plan covers a person, and their bonus and grant from the current entries. Every screen, letter and Fusion line reads these figures.
// Used by service.js, so nothing here may import it.
import * as store from './store.js';
import * as M from './rewards-math.js';
import { round2, roundAmt } from './engine.js';

const S = () => store.load();
let v = -1, memo;
function C() {
  if (memo && v === store.version()) return memo;
  const on = [...S().reward_plans.values()].filter((p) => p.active), events = new Map(), ready = (p) => ({ ...p.def, id: p.id, name: p.name, kind: p.kind, ...(p.kind === 'bonus' ? { goals: p.def.goals.map((g) => ({ ...g, result: (g.actual / g.target) * 100 })) } : {}) });
  for (const x of S().job_events.values()) { if (!events.has(x.empId)) events.set(x.empId, []); events.get(x.empId).push(x); }
  const held = new Map(); for (const a of S().lti_awards.values()) { if (!held.has(a.empId)) held.set(a.empId, []); held.get(a.empId).push(a); }
  v = store.version(); return (memo = { held, bonus: on.filter((p) => p.kind === 'bonus').map(ready), lti: on.filter((p) => p.kind === 'lti').map(ready), events, rows: new Map() });
}
export const eventsOf = (id) => C().events.get(id) || [];
export const active = (kind) => C()[kind];
/** Does this plan cover this person? The CEO's rewards are the Board's decision, outside CompFlow. */
export const covers = (p, e) => !!e.managerId && Object.hasOwn(p.grades, e.grade) && (!p.families.length || p.families.includes(e.family)) && (!p.countries.length || p.countries.includes(e.country)) && (p.kind === 'bonus' || (e.eligible && e.perf >= p.minPerf));
export const planFor = (e, kind) => C()[kind].find((p) => covers(p, e));
/** The plan for today's job first, then any that covered an earlier grade this year. Each pays only for the part of the year in its own grades. */
const bonusPlans = (e, ev) => [...new Set([planFor(e, 'bonus'), ...ev.filter((x) => x.kind === 'transfer' && x.fromGrade).map((x) => planFor({ ...e, grade: x.fromGrade }, 'bonus'))])].filter(Boolean);
const inBase = (n, e) => round2(n / (e.fx || 1));
/** { bonus, grant }, each null when no plan covers the person. `base` amounts are in the plan currency. */
export function rewardOf(e) {
  const c = C(); let r = c.rows.get(e.id); if (r) return r;
  const i = S().inputs[e.id] || {}, ev = eventsOf(e.id), bps = c.bonus.length ? bonusPlans(e, ev) : [], lp = c.lti.length ? planFor(e, 'lti') : null; r = { bonus: null, grant: null };
  if (bps.length) {
    const bp = bps[0], all = (score) => { const xs = bps.map((p) => M.bonusFor(e, p, score, ev)), add = (k) => roundAmt(xs.reduce((a, x) => a + x[k], 0), e.currency); return { ...xs[0], target: add('target'), amount: add('amount'), parts: xs.flatMap((x) => x.parts).sort((a, b) => a.from.localeCompare(b.from)) }; };
    const b = all(i.bonus), usual = i.bonus === undefined ? b : all(undefined);
    r.bonus = { plan: bp.name, planId: bp.id, payDate: bp.payDate, ...b, base: inBase(b.amount, e), targetBase: inBase(b.target, e), budget: inBase(usual.amount, e) };
  }
  if (lp) { const g = lp.grades[e.grade], at = (pct) => M.grantFor(e, lp, pct), now = at(i.grant || 0); r.grant = { plan: lp.name, planId: lp.id, type: lp.type, price: lp.price ?? null, date: lp.date, perfShare: lp.perfShare, guide: g, pct: i.grant ?? null, ...now, budget: at(g[1]).base }; }
  c.rows.set(e.id, r); return r;
}
/** Totals for a list of people, or null for a kind of reward nobody here has. */
export function teamRewards(emps) {
  const c = C(); if (!c.bonus.length && !c.lti.length) return null;
  const sum = { bonus: { n: 0, spend: 0, budget: 0, target: 0 }, grant: { n: 0, given: 0, spend: 0, budget: 0 } };
  for (const e of emps) { const { bonus: b, grant: g } = rewardOf(e); if (b) { sum.bonus.n++; sum.bonus.spend += b.base; sum.bonus.budget += b.budget; sum.bonus.target += b.targetBase; } if (g) { sum.grant.n++; if (g.value) sum.grant.given++; sum.grant.spend += g.base; sum.grant.budget += g.budget; } }
  for (const x of Object.values(sum)) for (const k of ['spend', 'budget', 'target']) if (k in x) x[k] = round2(x[k]);
  return { bonus: sum.bonus.n ? sum.bonus : null, grant: sum.grant.n ? sum.grant : null };
}
/** Policy messages for a bonus or grant outside its guideline, in the same shape as engine.checkRow. */
export function checkReward(e, input, cycle) {
  const { bonus: b, grant: g } = rewardOf(e), out = [], noted = !!(input.note && input.note.trim().length >= 5), add = (code, what, lo, hi, severity) => out.push({ code, severity, msg: `${what} outside the guideline (${lo}–${hi}%)${noted ? '' : ' – justification required'}`, p: { min: lo, max: hi }, needsNote: !noted });
  if (b && input.bonus !== undefined && !b.why && (input.bonus < b.guide[0] || input.bonus > b.guide[2])) add('BONUS_RANGE', 'Personal bonus score', b.guide[0], b.guide[2], input.bonus > b.guide[2] ? cycle.guidelineEnforcement : 'warn');
  if (g && input.grant && (input.grant < g.guide[0] || input.grant > g.guide[2])) add('GRANT_RANGE', 'Grant', g.guide[0], g.guide[2], input.grant > g.guide[2] ? cycle.guidelineEnforcement : 'warn');
  return out;
}
/** Awards someone already holds, valued today and after leaving when that applies. */
export function heldBy(e) {
  const left = eventsOf(e.id).find((x) => x.kind === 'left'), price = C().lti.find((p) => p.type !== 'cash')?.price ?? null;
  return (C().held.get(e.id) || []).map((a) => {
    const cash = a.type === 'cash', amt = (n) => roundAmt(n, e.currency), t = left ? M.onLeaving(a.tranches, a.granted, left, cash ? amt : Math.floor) : a.tranches;
    return { id: a.id, name: a.name, type: a.type, granted: a.granted, tranches: t.map((x) => ({ date: x.date, units: cash ? null : x.amount, value: cash ? x.amount : price === null ? null : amt(x.amount * price * (e.fx || 1)) })) };
  });
}
