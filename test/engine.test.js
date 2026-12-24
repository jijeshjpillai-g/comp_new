import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../server/engine.js';
import { generate, GRADE_MID } from '../server/seed.js';
import { matrixError, num, isoDate } from '../server/validate.js';

const ctx = { cycle: { maxMeritPct: 10, guidelineEnforcement: 'warn', effectiveDate: '2026-12-01', minMonthsSinceIncrease: 9 }, matrix: E.DEFAULT_MATRIX, gradeMid: (g) => GRADE_MID[g] };
const emp = (o = {}) => ({ id: 'x', salary: 65000, mid: 65000, min: 52000, max: 78000, grade: 3, perf: 3, eligible: true, fx: 1, lastIncreaseDate: '2025-01-01', ...o });

test('compa-ratio band selection', () => { assert.equal(E.bandOf(0.85).id, 0); assert.equal(E.bandOf(0.95).id, 1); assert.equal(E.bandOf(1.0).id, 2); assert.equal(E.bandOf(1.2).id, 3); });
test('guideline lookup is defensive against a bad matrix', () => { assert.deepEqual(E.guidelineFor({}, emp()), [0, 0, 0]); });
test('computeRow merit math', () => { const r = E.computeRow(emp(), { merit: 4 }, ctx); assert.equal(r.newSalary, 67600); assert.equal(r.recurring, 2600); });
test('promotion to a non-existent grade does not produce NaN', () => { const r = E.computeRow(emp(), { merit: 3, promoTo: 99, promoPct: 8 }, ctx); assert.ok(Number.isFinite(r.newSalary)); assert.equal(r.promoAmt, 0); });
test('promotion lifts salary to at least new range minimum', () => { const r = E.computeRow(emp({ salary: 52000 }), { promoTo: 4, promoPct: 0 }, ctx); assert.ok(r.newSalary >= r.newMin); });
test('FX: cost in base currency', () => { const r = E.computeRow(emp({ salary: 8300000, fx: 83 }), { merit: 5 }, ctx); assert.equal(Math.round(r.costBase), 5000); });
test('policy flags: above guideline max needs a note', () => { const e = emp(); const r = E.computeRow(e, { merit: 6 }, ctx); const f = E.checkRow(e, { merit: 6 }, r, ctx); assert.ok(f.some((x) => x.code === 'ABOVE_MAX' && x.needsNote)); });
test('auto-allocation distributes the whole pool with top-level holdback only', () => {
  const emps = generate(); for (const e of emps) e.fx = e.fx || 1;
  const tree = E.buildTree(emps); const b = E.autoAllocate(emps, tree, 1_000_000, { holdbackPct: 10, holdbackLevels: 1 });
  assert.equal(b[tree.root], 1_000_000);
  const kids = tree.childMgrs(tree.root).reduce((s, c) => s + b[c], 0); assert.ok(kids <= 900_000 + 5 && kids > 0);
});
test('seed is deterministic across calls', () => { assert.deepEqual(generate(), generate()); });
test('validators', () => {
  assert.equal(matrixError(E.DEFAULT_MATRIX), null); assert.ok(matrixError({ 1: [] })); assert.throws(() => num('abc')); assert.throws(() => isoDate('2026-02-30'));
});
