// Worked examples from docs/PAY_METHODS.md, and checks of the regression against data with a known answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../server/analysis.js';
import * as E from '../server/engine.js';
import { GRADE_MID } from '../server/seed.js';

const women = [96, 98, 100, 94, 97].map((x) => x * 1000), men = [100, 102, 104, 98, 101].map((x) => x * 1000);
const low = women.map((pay, i) => ({ id: 'w' + i, pay, max: 200000, can: true }));
test('Example A: gap of -3.96%, t = -2.83, marked as a gap', () => { assert.deepEqual(A.groupGap(women, men), { status: 'gap', gap: -3.96, t: -2.83 }); });
test('a group with fewer than 5 on one side shows no figure', () => { assert.deepEqual(A.groupGap(women.slice(1), men), { status: 'few', gap: null, t: null }); });
test('a difference that could be chance is only watched, and a small one is fine', () => {
  assert.equal(A.groupGap([80, 120, 90, 130, 70], [100, 110, 90, 130, 80]).status, 'watch'); assert.equal(A.groupGap([100, 101, 99, 100, 100], [100, 100, 101, 99, 100]).status, 'ok');
});
test('Example B: raises, with the capped amount shared among the others', () => {
  const r = A.closeGap(low, 101000, { target: 1, cap: 5 }); assert.deepEqual([...r.values()], [4.11, 2.41, 0.79, 5, 3.25]);
  const after = low.map((p) => p.pay * (1 + r.get(p.id) / 100)); assert.equal(A.groupGap(after, men).gap, -1);
});
test('raises never pass the cap, the top of the range or the other side’s average, and skip people who cannot get one', () => {
  const r = A.closeGap(low.map((p, i) => ({ ...p, max: i === 1 ? 98500 : 200000, can: i !== 3 })), 101000, { target: 0, cap: 5 });
  assert.equal(r.has('w3'), false); for (const p of low) { const up = p.pay * (r.get(p.id) || 0) / 100; assert.ok(up <= p.pay * 0.05 + 0.01 && p.pay + up <= 101010, p.id); } assert.ok(98000 * (1 + r.get('w1') / 100) <= 98500);
  assert.equal(A.closeGap(low, 90000).size, 0, 'nothing to do when they are not paid less');
});
test('Example C: ageing and range', () => {
  assert.equal(Math.round(A.aged(100000, 4, '2026-01-01', '2027-01-01')), 104000); assert.equal(Math.round(A.aged(100000, 4, '2026-07-01', '2027-01-01')), 101980);
  assert.deepEqual(A.buildRange(104000, { position: 95, spread: 20, step: 100 }), { min: 79040, mid: 98800, max: 118560 });
  assert.deepEqual(A.buildRange(8514, { step: 10 }), { min: 6808, mid: 8510, max: 10212 });
});
test('regression recovers a known 4% gap, whatever the groups, service and headcount mix', () => {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), rows = [];
  for (let g = 0; g < 20; g++) for (let i = 0; i < 60; i++) { const first = rnd() < 0.2 + g / 30 ? 1 : 0, years = rnd() * 10 - first; rows.push({ group: g, first, x: [years], pay: 20000 * 1.3 ** g * (first ? 0.96 : 1) * 1.01 ** years * Math.exp((rnd() - 0.5) * 0.1) }); }
  const r = A.adjustedGap(rows); assert.ok(Math.abs(r.gap + 4) < 0.5, `gap ${r.gap}`); assert.ok(r.lo < -4 && r.hi > -4 && r.hi - r.lo < 1.5, JSON.stringify(r));
  assert.equal(A.adjustedGap(rows.map((x) => ({ ...x, first: 1 }))), null, 'one side only'); assert.equal(A.adjustedGap([]), null);
});
test('an equity adjustment is added after merit and promotion and is not charged to the manager', () => {
  const e = { currency: 'AED', salary: 50000, mid: 60000, min: 48000, max: 72000, grade: 4, perf: 4, eligible: true, fx: 1, housing: 12500, transport: 5000 }, ctx = (l) => ({ cycle: { allowanceLinked: l }, gradeMid: (g) => GRADE_MID[g] });
  const r = E.computeRow(e, { merit: 4, equity: 2.5 }, ctx(false)); assert.deepEqual([r.meritAmt, r.equityAmt, r.newSalary, r.recurring, r.costBase, r.equityBase, r.budgetBase], [2000, 1250, 53250, 3250, 3250, 1250, 2000]);
  const l = E.computeRow(e, { merit: 4, equity: 2.5 }, ctx(true)); assert.deepEqual([l.allowDelta, l.equityBase, l.budgetBase], [1137.5, 1687.5, 2700]);   // allowances are 35% of basic
  const kw = E.computeRow({ ...e, currency: 'KWD', salary: 8505, fx: 0.0835 }, { equity: 1.1 }, ctx(false)); assert.equal(kw.equityAmt, 93.555);
});
