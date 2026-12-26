// Fusion load against the mock: rejected lines, a load that stops half-way, retry without paying twice, totals and mapping.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids, finalize } from './helpers.js';
import * as fusion from '../server/fusion.js';
import * as mock from '../server/fusion-mock.js';
import { MAP, VALUES, hdlHeader } from '../server/fusion-map.js';
import { generate, FX } from '../server/seed.js';

const emps = generate(42, 2000); for (const e of emps) e.fx = FX[e.currency];
const cyc = { effectiveDate: '2027-01-01', currency: 'AED' };
const result = (e, o = {}) => ({ id: e.id, newGrade: e.grade, newSalary: e.salary + 100, recurring: 100, lump: 0, allowDelta: 0, ...o });

test('partial load: rejected lines are kept with a reason; a stopped load resumes; nothing is sent twice', { timeout: 120000 }, async (t) => {
  const s = await startServer(3425, { COMPFLOW_EMPLOYEES: '2000' }); t.after(s.stop); const I = await ids(s.call), hr = I.chro.id;
  const { mgrs, must, finish } = await finalize(s.call, I);
  // a few promotions and lump sums, so all three kinds of line are present
  let done = 0; for (const m of mgrs.filter((x) => x.level === 5)) for (const r of (await must(m.id, 'GET', '/worksheet/' + m.id)).rows.filter((x) => x.eligible && x.grade <= 3).slice(0, 4)) { await must(m.id, 'PUT', `/worksheet/${m.id}/${r.id}`, { promoTo: r.grade + 1, promoPct: 8, lump: 300, note: 'Ready for the next role' }); done++; }
  assert.ok(done > 100);
  assert.equal((await s.call(hr, 'POST', '/fusion/push', {})).status, 409, 'not finalized yet');
  const p = await must(hr, 'POST', '/fusion/pull'); assert.deepEqual([p.employees, p.differences], [2000, 0]);
  await finish(); const f0 = await must(hr, 'GET', '/fusion'); assert.ok(f0.counts.assignment > 50 && f0.counts.lumpSum > 50); assert.equal(f0.load.waiting, f0.changes);
  for (const u of [I.ceo.id, I.mgr.id, 'BOARD']) assert.equal((await s.call(u, 'POST', '/fusion/push', {})).status, 403);
  assert.equal((await s.call(hr, 'POST', '/fusion/push', { simulate: 'bogus' })).status, 400);

  const [one, two] = await Promise.all([s.call(hr, 'POST', '/fusion/push', { simulate: 'interrupt' }), s.call(I.hrm.id, 'POST', '/fusion/push', {})]);
  assert.deepEqual([one.status, two.status].sort(), [200, 409], 'only one load at a time');
  const r1 = one.status === 200 ? one.body : two.body; assert.equal(r1.status, 'stopped'); assert.equal(r1.published, false);
  const f1 = await must(hr, 'GET', '/fusion'); assert.equal(f1.load.sending, 1, 'one line has no answer'); assert.equal(f1.load.accepted, r1.accepted); assert.equal(f1.load.accepted + f1.load.waiting + 1, f1.changes); assert.equal(f1.state, 'finalized');
  for (const [m, path, body] of [['POST', '/cycle/transition', { to: 'approval' }], ['PUT', '/cycle', { effectiveDate: '2027-02-01' }], ['POST', '/fusion/pull', {}]]) assert.equal((await s.call(hr, m, path, body)).status, 409, path);

  await s.kill(); const s2 = await startServer(3425, { COMPFLOW_DATA: s.data }); t.after(s2.stop); const ok = async (...a) => { const r = await s2.call(...a); assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  assert.deepEqual((await ok(hr, 'GET', '/fusion')).load, f1.load, 'progress survives a crash');
  const r2 = await ok(hr, 'POST', '/fusion/push', { simulate: 'reject' }); assert.equal(r2.status, 'partial'); assert.ok(r2.failed > 0); assert.equal(r2.accepted + r2.failed, f1.load.waiting + 1, 'accepted lines are not sent again');
  const f2 = await ok(hr, 'GET', '/fusion'); assert.equal(f2.load.rejected, r2.failed); assert.ok(f2.rejected.every((x) => x.name && x.error)); assert.equal(f2.load.accepted + f2.load.rejected, f2.changes); assert.equal(f2.published, false);
  const promo = new Set(f2.rejected.filter((x) => x.type === 'ASSIGNMENT').map((x) => x.employeeId)), pay = new Set(f2.rejected.filter((x) => x.type === 'SALARY').map((x) => x.employeeId)); assert.ok([...promo].every((id) => pay.has(id)), 'no promotion pay without the promotion');
  const r3 = await ok(hr, 'POST', '/fusion/push', { simulate: 'accept' }); assert.equal(r3.accepted, r2.failed); assert.equal(r3.published, true);
  const f3 = await ok(hr, 'GET', '/fusion'); assert.equal(f3.load.accepted, f3.changes); assert.deepEqual(f3.log.map((l) => l.status), ['completed', 'partial', 'stopped']);
  assert.equal((await s2.call(hr, 'POST', '/fusion/push', {})).status, 409);
});

test('a line whose answer was lost is looked up before it is sent again', async () => {
  const e = emps.find((x) => x.grade === 1 && x.eligible), [c] = fusion.buildChanges(emps, [result(e)], cyc), body = fusion.payloadOf(c);
  fusion.forget(); fusion.prepare({ emps, simulate: 'interrupt', lines: 1 });
  const lost = await fusion.sendLine('SALARY', body); assert.deepEqual([lost.status, lost.stop], ['sending', true]);
  fusion.prepare({ emps, lines: 1 });
  assert.equal((await fusion.sendLine('SALARY', body)).status, 'rejected', 'sending it blindly would clash');
  assert.equal((await fusion.sendLine('SALARY', body, true)).status, 'accepted'); assert.equal((await fusion.sendLine('SALARY', { ...body, SalaryAmount: body.SalaryAmount + 1 }, true)).status, 'rejected');
  fusion.forget(); assert.equal((await fusion.sendLine('SALARY', body, true)).status, 'accepted', 'never arrived: sent now');
});

test('the mock refuses malformed requests the way a real service would', async () => {
  const e = emps.find((x) => x.currency === 'KWD' && x.eligible), body = fusion.payloadOf(fusion.buildChanges(emps, [result(e)], cyc)[0]); fusion.forget(); fusion.prepare({ emps, lines: 99 });
  const bad = [{ SalaryAmount: 10.12345 }, { SalaryBasisId: undefined }, { CurrencyCode: 'AED' }, { AssignmentId: 1 }, { SalaryAmount: body.SalaryAmount + 5 }, { ActionCode: 'X' }, { DateFrom: '2000-01-01' }];
  for (const x of bad) assert.equal((await mock.request('POST', '/salaries', { ...body, ...x })).status, 400, JSON.stringify(x));
  assert.equal((await mock.request('POST', '/salaries', body)).status, 201);
});

test('the REST call and the file load send the same salary: basic plus allowances', () => {
  const picked = emps.filter((e) => e.eligible && e.managerId).slice(0, 1500), ch = fusion.buildChanges(emps, picked.map((e) => result(e)), cyc), lines = fusion.buildHdlFiles(ch)['Salary.dat'].trim().split('\n'), col = lines[0].split('|').indexOf('SalaryAmount');
  ch.forEach((c, i) => { const p = fusion.payloadOf(c), e = picked[i]; assert.equal(p.SalaryAmount, Number(lines[i + 1].split('|')[col])); assert.equal(p.SalaryAmount, e.salary + 100 + e.housing + e.transport); assert.equal(p.salarySimpleComponents.reduce((a, x) => a + x.Amount, 0), p.SalaryAmount); });
});

test('totals are kept per currency, and only added up in AED', () => {
  const pick = (c) => emps.find((e) => e.currency === c && e.eligible && e.managerId), a = pick('AED'), k = pick('KWD');
  const r = fusion.totals(fusion.buildChanges(emps, [result(a), result(k, { recurring: 8.35, newSalary: k.salary + 8.35, lump: 0.835 })], cyc));
  assert.deepEqual(r.byCurrency, [{ currency: 'AED', recurring: 100, lump: 0, bonus: 0 }, { currency: 'KWD', recurring: 8.35, lump: 0.835, bonus: 0 }]);   // 1 AED = 0.0835 KWD
  assert.deepEqual(r.base, { recurring: 200, lump: 10, bonus: 0 });
});

test('every Fusion field in use is in the mapping file and marked unverified', () => {
  const all = Object.values(MAP).flatMap((s) => s.fields); assert.ok(all.length > 40); for (const x of [...all, ...VALUES]) { assert.equal(x.verified, false); assert.ok(['docs', 'assumed'].includes(x.source)); }
  const e = emps.find((x) => x.eligible && x.managerId && x.housing), ch = fusion.buildChanges(emps, [result(e, { newGrade: e.grade + 1, lump: 5 })], cyc), names = MAP.salaryPost.fields.map((x) => x.fusion);
  assert.ok(Object.keys(fusion.payloadOf(ch.find((c) => c.type === 'SALARY'))).every((k) => names.includes(k)));
  const files = fusion.buildHdlFiles(ch); for (const spec of [MAP.hdlAssignment, MAP.hdlSalary, MAP.hdlComponent, MAP.hdlElement]) assert.equal(files[spec.via].split('\n')[0], hdlHeader(spec));
});
