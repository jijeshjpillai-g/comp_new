// The worked examples in docs/REWARD_METHODS.md. Change the examples first, then the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../server/rewards-math.js';

const curve = { threshold: 80, atThreshold: 50, max: 120, atMax: 150 }, w = (target, company = 20, division = 30, personal = 50) => ({ target, company, division, personal });
const plan = (o = {}) => ({ start: '2026-01-01', end: '2026-12-31', curve, goals: [{ weight: 60, result: 100 }, { weight: 40, result: 100 }], divisions: {}, grades: { 4: w(10), 5: w(12), 6: w(15) }, personal: { 1: [0, 0, 0], 2: [25, 50, 75], 3: [80, 100, 110], 4: [100, 120, 140], 5: [130, 150, 160] }, cap: 150, gate: 1, minDays: 90, ...o });
const who = (o) => ({ salary: 120000, currency: 'AED', fx: 1, grade: 6, division: 'Max', perf: 3, hireDate: '2020-01-01', ...o });

test('payout curve: nothing below the threshold, straight lines, flat above the maximum', () => {
  for (const [x, y] of [[79.99, 0], [80, 50], [90, 75], [100, 100], [110, 125], [120, 150], [300, 150]]) assert.equal(R.payout(x, curve), y);
  assert.equal(R.payout(100, { threshold: 100, atThreshold: 50, max: 101, atMax: 110 }), 100); assert.equal(R.companyScore([{ weight: 60, result: 110 }, { weight: 40, result: 70 }], curve), 75);
});
test('example D: full year', () => { const b = R.bonusFor(who({ perf: 4 }), plan({ divisions: { Max: 110 } })); assert.equal(b.parts[0].score, 117.5); assert.equal(b.amount, 21150); assert.equal(b.target, 18000); });
test('example E: joiner, in Kuwaiti dinar', () => { const b = R.bonusFor(who({ salary: 6250, currency: 'KWD', fx: 0.0837, grade: 4, hireDate: '2026-04-01' }), plan()); assert.deepEqual([b.days, b.year, b.amount], [275, 365, 470.89]); });
test('example F: transfer part-way', () => { const b = R.bonusFor(who({ salary: 100000, grade: 5 }), plan(), undefined, [{ kind: 'transfer', date: '2026-07-01', fromGrade: 4 }]); assert.deepEqual(b.parts.map((s) => s.days), [181, 184]); assert.equal(b.amount, 11008.22); });
test('bonus: leavers, short service, lowest rating, cap', () => {
  const left = (good) => [{ kind: 'left', date: '2026-06-30', good }]; assert.equal(R.bonusFor(who(), plan(), undefined, left(true)).amount, 8926.03);   // 18,000 × 181 ÷ 365
  assert.deepEqual([R.bonusFor(who(), plan(), undefined, left(false))].map((b) => [b.amount, b.why])[0], [0, 'left']); assert.equal(R.bonusFor(who(), plan(), undefined, [{ kind: 'left', date: '2026-12-31', good: false }]).amount, 18000, 'worked the whole year');
  assert.equal(R.bonusFor(who({ hireDate: '2026-10-03' }), plan()).amount, 4438.36); assert.equal(R.bonusFor(who({ hireDate: '2026-10-04' }), plan()).why, 'short'); assert.equal(R.bonusFor(who({ hireDate: '2027-02-01' }), plan()).amount, 0);
  assert.equal(R.bonusFor(who({ perf: 1 }), plan(), 150).why, 'rating'); const c = R.bonusFor(who({ perf: 5 }), plan({ divisions: { Max: 120 }, goals: [{ weight: 100, result: 130 }], cap: 140 })); assert.equal(c.amount, 25200); assert.equal(c.parts[0].capped, true);
});
const lti = { type: 'phantom', price: 36, date: '2027-01-01', vesting: [{ months: 12, pct: 25 }, { months: 24, pct: 25 }, { months: 36, pct: 50 }] };
test('example G: whole units, and tranches that add up', () => {
  const g = R.grantFor(who({ salary: 480000 }), lti, 20); assert.deepEqual([g.units, g.value, g.base], [2666, 95976, 95976]); assert.deepEqual(g.tranches.map((x) => x.units), [666, 666, 1334]); assert.deepEqual(g.tranches.map((x) => x.date), ['2028-01-01', '2029-01-01', '2030-01-01']); assert.equal(g.tranches.reduce((a, x) => a + x.value, 0), g.value);
  const c = R.grantFor(who({ salary: 10001, currency: 'KWD', fx: 0.0837 }), { ...lti, type: 'cash' }, 33.33); assert.equal(c.value, 3333.333); assert.equal(Number(c.tranches.reduce((a, x) => a + x.value, 0).toFixed(3)), c.value);
});
test('example H: leaving', () => { const a = [{ date: '2030-01-01', amount: 1000 }, { date: '2028-01-01', amount: 400 }], left = { date: '2029-01-01', good: true }; assert.deepEqual(R.onLeaving(a, '2027-01-01', left).map((x) => x.amount), [666, 400]); assert.deepEqual(R.onLeaving(a, '2027-01-01', { ...left, good: false }).map((x) => x.amount), [0, 400]); });
test('example I: cost by year adds up', () => {
  assert.deepEqual(R.costByYear(36000, '2027-01-01', '2030-01-01'), { 2027: 11989.05, 2028: 12021.9, 2029: 11989.05 }); const c = R.costByYear(1000, '2026-07-15', '2029-07-15'); assert.equal(Number(Object.values(c).reduce((a, x) => a + x, 0).toFixed(2)), 1000); assert.deepEqual(Object.keys(c), ['2026', '2027', '2028', '2029']);
  assert.equal(R.expected({ perfShare: 50, perfExpected: 80 }), 0.9); assert.equal(R.addMonths('2027-01-31', 1), '2027-02-28');
});
