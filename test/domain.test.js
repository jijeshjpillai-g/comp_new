// Domain invariants on the 26,000-employee GCC retail model (in-process, no server).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.COMPFLOW_DATA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dom-')), 's.json');
const { generate, COUNTRIES, FX, GRADE_MID } = await import('../server/seed.js');
const E = await import('../server/engine.js');
const store = await import('../server/store.js');
const fusion = await import('../server/fusion.js');
const emps = generate();
const tree = E.buildTree(emps);

test('headcount is exactly 26,000 with a single CEO root and unique ids', () => {
  assert.equal(emps.length, 26000); assert.equal(new Set(emps.map((e) => e.id)).size, 26000);
  assert.equal(emps.filter((e) => !e.managerId).length, 1); assert.equal(tree.root, emps[0].id);
});
test('every employee reaches the CEO without cycles; grades strictly increase going up', () => {
  for (const e of emps) { const m = e.managerId && tree.byId.get(e.managerId); if (e.managerId) { assert.ok(m, 'manager exists'); assert.ok(m.grade > e.grade, `${e.id} G${e.grade} under G${m.grade}`); } }
  for (const e of emps.filter((_, i) => i % 97 === 0)) assert.equal(tree.chain(e.id).at(-1) ?? e.id, tree.root);
});
test('structure: UAE brand divisions + country MDs + group functions under the CEO', () => {
  const heads = tree.reports(tree.root).map((id) => tree.byId.get(id).title);
  for (const x of ['Division Head, Max', 'Division Head, Home Centre', 'Division Head, Hospitality & Leisure', 'Managing Director, KSA', 'Managing Director, Qatar', 'Managing Director, Kuwait', 'Managing Director, Bahrain', 'Managing Director, Oman', 'Chief Financial Officer', 'Chief People Officer']) assert.ok(heads.includes(x), x);
  const by = (c) => emps.filter((e) => e.country === c).length;
  assert.deepEqual(Object.fromEntries(Object.keys(COUNTRIES).map((c) => [c, by(c)])), { AE: 10501, SA: 6999, QA: 3000, KW: 2700, BH: 1500, OM: 1300 });
  assert.ok(emps.filter((e) => /^Store Manager/.test(e.title)).length > 1000);
});
test('currency, FX and rounding: each employee is paid in their country currency; base round-trips', () => {
  for (const e of emps) { assert.equal(e.currency, COUNTRIES[e.country].cur); const fx = FX[e.currency]; assert.ok(fx > 0); e.fx = fx; assert.ok(Math.abs(E.salB(e) * fx - e.salary) < 1e-6); assert.ok(e.min < e.mid && e.mid < e.max); }
  const kwd = emps.find((e) => e.currency === 'KWD'); assert.ok(kwd.salary < GRADE_MID[kwd.grade], 'KWD amounts are small numbers');
});
test('nationalisation: flags exist per country and shares are plausible', () => {
  for (const c of Object.keys(COUNTRIES)) { const g = emps.filter((e) => e.country === c), share = g.filter((e) => e.nationality === 'National').length / g.length; assert.ok(share > 0.02 && share < 0.7, `${c} ${share}`); }
  const sa = emps.filter((e) => e.country === 'SA'), ae = emps.filter((e) => e.country === 'AE'), sh = (g) => g.filter((e) => e.nationality === 'National').length / g.length;
  assert.ok(sh(sa) > sh(ae));
  assert.ok(emps.filter((e) => e.nationality === 'National' && e.nameAr).length > 1000);
});
test('allowances: basic + housing + transport; housing provided in kind for frontline expats', () => {
  const fe = emps.filter((e) => e.grade <= 2 && e.nationality === 'Expat'); assert.ok(fe.every((e) => e.housing === 0 && e.accommodationProvided));
  const mgr = emps.find((e) => e.grade === 6); assert.ok(mgr.housing > 0 && mgr.transport > 0);
});
test('merit applies to basic only; linked allowances add cost, fixed allowances do not', () => {
  const e = { ...emps.find((x) => x.grade === 5 && x.eligible), fx: 1 }; const ctx = (linked) => ({ cycle: { allowanceLinked: linked }, matrix: E.DEFAULT_MATRIX, gradeMid: (g) => GRADE_MID[g] });
  const a = E.computeRow(e, { merit: 5 }, ctx(false)), b = E.computeRow(e, { merit: 5 }, ctx(true));
  assert.equal(a.allowDelta, 0); assert.equal(a.cost, a.recurring); assert.equal(a.newSalary, E.round2(e.salary * 1.05));
  assert.ok(b.allowDelta > 0 && b.cost > a.cost); assert.ok(Math.abs(b.allowDelta / b.recurring - (e.housing + e.transport) / e.salary) < 0.01);
});
test('budget cascade ties out: pool = root budget; children never exceed parent; no negatives', () => {
  const s = store.load(); const b = s.budgets, root = tree.root;
  const payroll = s.emps.filter((e) => e.eligible).reduce((a, e) => a + E.salB(e), 0), pool = Math.round((payroll * (s.cycle.meritPoolPct + s.cycle.promoPoolPct)) / 100);
  assert.equal(b[root], pool);
  let n = 0; for (const e of s.emps) { if (!tree.isMgr(e.id)) continue; n++; const kids = tree.childMgrs(e.id).reduce((a, c) => a + (b[c] || 0), 0); assert.ok(kids <= (b[e.id] || 0) + 1, `${e.id}`); assert.ok((b[e.id] || 0) >= 0); }
  assert.ok(n > 1500); assert.equal(s.cycle.currency, 'AED');
});
test('HDL: 3-decimal currencies keep 3 decimals; components sum to the salary amount', () => {
  const ch = [{ type: 'SALARY', assignmentNumber: 'E1', dateFrom: '2027-01-01', actionCode: 'CHANGE_SALARY', salaryBasisName: 'KW Annual Salary', newSalary: 12000.5, currency: 'KWD', legislation: 'KW', components: { basic: 12000.5, housing: 3000.125, transport: 1200 } }];
  const f = fusion.buildHdlFiles(ch); const row = f['Salary.dat'].split('\n')[1].split('|');
  assert.equal(row[6], '16200.625'); assert.match(f['SalaryComponent.dat'], /HOUSING\|3000\.125/);
  assert.deepEqual(fusion.buildHdlFiles(ch, 'AE'), {});
});
