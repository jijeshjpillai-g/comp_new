// Pay amounts round half up to the decimals of the employee's currency: 3 for KWD, BHD and OMR, 2 otherwise.
// Expected figures were worked out by hand from salary × percentage, not copied from the code.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../server/engine.js';
import { generate, GRADE_MID, FX } from '../server/seed.js';
import { buildChanges, buildHdlFiles } from '../server/fusion.js';

const ctx = (linked = false) => ({ cycle: { maxMeritPct: 10, allowanceLinked: linked, effectiveDate: '2027-01-01' }, matrix: E.DEFAULT_MATRIX, gradeMid: (g) => GRADE_MID[g] });
const emp = (currency, salary, o = {}) => ({ id: 'x', currency, salary, mid: salary, min: salary * 0.8, max: salary * 1.2, grade: 3, perf: 3, eligible: true, fx: FX[currency], housing: 0, transport: 0, ...o });
const pay = (cur, salary, merit) => { const r = E.computeRow(emp(cur, salary), { merit }, ctx()); return [r.meritAmt, r.newSalary]; };

test('3-decimal currencies keep the third decimal', () => {
  assert.deepEqual(pay('KWD', 8505, 4.3), [365.715, 8870.715]);
  assert.deepEqual(pay('BHD', 7415, 3.7), [274.355, 7689.355]);
  assert.deepEqual(pay('OMR', 10237, 2.9), [296.873, 10533.873]);
});
test('2-decimal currencies stay at 2 decimals', () => {
  assert.deepEqual(pay('AED', 47515, 4.3), [2043.15, 49558.15]);   // 2,043.145
  assert.deepEqual(pay('SAR', 30333, 3.33), [1010.09, 31343.09]);  // 1,010.0889
});
test('exact halves round up, whatever the size of the amount', () => {
  assert.deepEqual(pay('KWD', 1234.5, 4.1), [50.615, 1285.115]);   // 50.6145
  assert.deepEqual(pay('AED', 4305, 4.1), [176.51, 4481.51]);      // 176.505
  assert.equal(E.roundAmt(1.005, 'AED'), 1.01); assert.equal(E.roundAmt(1234567.0005, 'KWD'), 1234567.001); assert.equal(E.roundAmt(-1.005, 'AED'), -1.01);
});
test('lump sums and linked allowances follow the currency too', () => {
  assert.equal(E.computeRow(emp('BHD', 7000), { lump: 100.1234 }, ctx()).lump, 100.123);
  const r = E.computeRow(emp('KWD', 8505, { housing: 2126, transport: 851 }), { merit: 4.3 }, ctx(true));
  assert.equal(r.allowDelta, 128.011);   // 365.715 × 2,977 / 8,505
  assert.equal(r.cost, 493.726);
});
test('all 26,000 employees: amounts fit the currency, and the Fusion export adds up to the approved cost', () => {
  const emps = generate(); for (const e of emps) e.fx = FX[e.currency];
  for (const linked of [false, true]) {
    const rows = emps.filter((e) => e.eligible).map((e, i) => ({ id: e.id, ...E.computeRow(e, { merit: 1 + (i % 77) / 10, ...(i % 9 ? {} : { promoTo: Math.min(9, e.grade + 1), promoPct: 3.7 }) }, ctx(linked)) }));
    const by = new Map(emps.map((e) => [e.id, e])), units = (x, cur) => Math.round(x * 10 ** E.decimals(cur));
    for (const r of rows) { const cur = by.get(r.id).currency; for (const k of ['meritAmt', 'promoAmt', 'newSalary', 'recurring', 'allowDelta', 'cost']) assert.equal(r[k], Number(r[k].toFixed(E.decimals(cur))), `${r.id} ${k} ${r[k]} ${cur}`); }
    const changes = buildChanges(emps, rows, { effectiveDate: '2027-01-01', currency: 'AED' }).filter((c) => c.type === 'SALARY'), cost = new Map(rows.map((r) => [r.id, r.cost]));
    for (const c of changes) { const e = by.get(c.employeeId), k = c.components; assert.equal(units(k.basic + k.housing + k.transport, e.currency) - units(e.salary + e.housing + e.transport, e.currency), units(cost.get(e.id), e.currency), `${e.id} linked=${linked}`); }
    assert.ok(changes.length > 20000);
  }
  const kw = emps.find((e) => e.currency === 'KWD' && e.eligible), r = { id: kw.id, ...E.computeRow({ ...kw, salary: 8505 }, { merit: 4.3 }, ctx()) };
  assert.match(buildHdlFiles(buildChanges(emps, [r], { effectiveDate: '2027-01-01', currency: 'AED' }))['SalaryComponent.dat'], /BASIC\|8870\.715\n/);
});
