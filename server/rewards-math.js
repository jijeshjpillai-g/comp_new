// Bonus and long-term incentive calculations. Pure functions: no storage, no access checks. Method and worked examples: docs/REWARD_METHODS.md.
import { roundAmt, round2 } from './engine.js';

const DAY = 864e5, at = (iso) => Date.parse(iso + 'T00:00:00Z'), iso = (ms) => new Date(ms).toISOString().slice(0, 10);
/** Days from a to b, counting both. */
export const daysIn = (a, b) => Math.max(0, Math.round((at(b) - at(a)) / DAY) + 1);
export const dayBefore = (d) => iso(at(d) - DAY);
/** The same day n months later, or the last day of that month when it is shorter. */
export function addMonths(d, n) { const x = new Date(at(d)), day = x.getUTCDate(); x.setUTCDate(1); x.setUTCMonth(x.getUTCMonth() + n); x.setUTCDate(Math.min(day, new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0)).getUTCDate())); return iso(x.getTime()); }

/** Payout % for a result as % of its goal: nothing below the threshold, then straight lines to 100 and to the maximum. */
export function payout(result, c) {
  if (result < c.threshold) return 0;
  if (result <= 100) return c.threshold === 100 ? 100 : c.atThreshold + ((result - c.threshold) / (100 - c.threshold)) * (100 - c.atThreshold);
  return result >= c.max ? c.atMax : 100 + ((result - 100) / (c.max - 100)) * (c.atMax - 100);
}
/** Company score: each goal's payout, by weight. Weights add up to 100. */
export const companyScore = (goals, curve) => goals.reduce((a, g) => a + (g.weight * payout(g.result, curve)) / 100, 0);

/** Parts of the plan year a person worked, with the grade and division they had. Events: { kind: 'left' | 'transfer', date, good, fromGrade, fromDivision }. */
export function segments(e, plan, events = []) {
  const left = events.find((x) => x.kind === 'left'), start = e.hireDate > plan.start ? e.hireDate : plan.start, end = left && left.date < plan.end ? left.date : plan.end, out = [];
  let from = start; for (const m of events.filter((x) => x.kind === 'transfer' && x.date > start && x.date <= end).sort((a, b) => a.date.localeCompare(b.date))) { out.push({ from, to: dayBefore(m.date), grade: m.fromGrade ?? e.grade, division: m.fromDivision ?? e.division }); from = m.date; }
  if (from <= end) out.push({ from, to: end, grade: e.grade, division: e.division });
  return out.map((s) => ({ ...s, days: daysIn(s.from, s.to) }));
}
/**
 * One person's bonus in local currency. `personal` is the personal score %, or undefined to use the target for the rating.
 * Rounded once, at the end.
 */
export function bonusFor(e, plan, personal, events = []) {
  const left = events.find((x) => x.kind === 'left'), segs = segments(e, plan, events), year = daysIn(plan.start, plan.end), days = segs.reduce((a, s) => a + s.days, 0), guide = plan.personal[e.perf];
  const own = personal ?? guide[1], co = companyScore(plan.goals, plan.curve);
  const why = left && left.date < plan.end && !left.good ? 'left' : days < plan.minDays ? 'short' : e.perf <= plan.gate ? 'rating' : null;
  let target = 0, pay = 0; const parts = [];
  for (const s of segs) {
    const g = plan.grades[s.grade]; if (!g) continue;
    const div = payout(plan.divisions[s.division] ?? 100, plan.curve), raw = (g.company * co + g.division * div + g.personal * own) / 100, score = Math.min(plan.cap, raw), full = (e.salary * g.target * s.days) / 100 / year;
    target += full; pay += (full * score) / 100; parts.push({ ...s, target: g.target, weights: [g.company, g.division, g.personal], scores: [round2(co), round2(div), own], score: round2(score), capped: raw > plan.cap });
  }
  return { target: roundAmt(target, e.currency), amount: why ? 0 : roundAmt(pay, e.currency), personal: own, guide, days, year, why, parts };
}

/** Split into tranches; whatever rounding leaves over goes to the last one, so the parts always add up. */
function split(total, vesting, round) { let left = total; return vesting.map((v, i) => { const x = i === vesting.length - 1 ? left : round((total * v.pct) / 100); left = round(left - x); return x; }); }
/** A grant worth pct % of basic pay. Unit plans give whole units, rounded down. */
export function grantFor(e, plan, pct) {
  const want = (e.salary * pct) / 100, fx = e.fx || 1, amt = (n) => roundAmt(n, e.currency);
  if (plan.type === 'cash') { const value = amt(want), parts = split(value, plan.vesting, amt); return { units: null, value, base: round2(value / fx), tranches: plan.vesting.map((v, i) => ({ date: addMonths(plan.date, v.months), units: null, value: parts[i] })) }; }
  const units = Math.floor(want / fx / plan.price + 1e-9), parts = split(units, plan.vesting, Math.floor);
  return { units, value: amt(units * plan.price * fx), base: round2(units * plan.price), tranches: plan.vesting.map((v, i) => ({ date: addMonths(plan.date, v.months), units: parts[i], value: amt(parts[i] * plan.price * fx) })) };
}
/** Share of an award expected to be paid, when part of it depends on performance. */
export const expected = (plan) => 1 - ((plan.perfShare || 0) / 100) * (1 - (plan.perfExpected ?? 100) / 100);
/** What someone keeps after leaving. Vested tranches stay theirs. A good leaver keeps the served share of the rest; anyone else loses it. */
export function onLeaving(tranches, granted, left, round = Math.floor) {
  return tranches.map((x) => (x.date <= left.date ? x : { ...x, amount: left.good ? round((x.amount * (daysIn(granted, left.date) - 1)) / (daysIn(granted, x.date) - 1)) : 0 }));
}
/** Straight-line cost of one tranche by calendar year, from the grant date to the vesting date. The last year takes the rounding. */
export function costByYear(value, granted, vests) {
  const total = daysIn(granted, vests) - 1, out = {}; if (total <= 0) return { [vests.slice(0, 4)]: round2(value) };
  let left = round2(value); const y0 = Number(granted.slice(0, 4)), last = dayBefore(vests), y1 = Number(last.slice(0, 4));
  for (let y = y0; y <= y1; y++) { const a = y === y0 ? granted : `${y}-01-01`, b = y === y1 ? last : `${y}-12-31`, c = y === y1 ? left : round2((value * daysIn(a, b)) / total); out[y] = c; left = round2(left - c); }
  return out;
}
