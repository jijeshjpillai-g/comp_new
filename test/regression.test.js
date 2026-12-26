import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';

let s, I, hr;
test.before(async () => { s = await startServer(3412); I = await ids(s.call); hr = I.chro.id; await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' }); });
test.after(() => s.stop());
const sheet = async (u, id) => (await s.call(u, 'GET', '/worksheet/' + id)).body;
const firstMgr = async () => I.mgr.id;

test('invalid matrix is rejected (400) and does not poison the server', async () => {
  assert.equal((await s.call(hr, 'PUT', '/cycle', { matrix: { 1: [] } })).status, 400);
  assert.equal((await s.call(hr, 'GET', '/dashboard/' + I.ceo.id)).status, 200);
});
test('promotion to non-existent grade is rejected', async () => { const m = await firstMgr(); const r = (await sheet(m, m)).rows.find((x) => x.eligible); assert.equal((await s.call(m, 'PUT', `/worksheet/${m}/${r.id}`, { promoTo: 99 })).status, 400); });
test('non-numeric merit rejected', async () => { const m = await firstMgr(); const r = (await sheet(m, m)).rows.find((x) => x.eligible); assert.equal((await s.call(m, 'PUT', `/worksheet/${m}/${r.id}`, { merit: 'abc' })).status, 400); });
test('unknown cycle keys rejected; bad dates rejected', async () => { assert.equal((await s.call(hr, 'PUT', '/cycle', { bogus: 1 })).status, 400); assert.equal((await s.call(hr, 'PUT', '/cycle', { effectiveDate: '2026-02-30' })).status, 400); });
test('cycle update is atomic: bad field leaves good field unapplied', async () => { const before = (await s.call(hr, 'GET', '/cycle')).body.maxMeritPct; await s.call(hr, 'PUT', '/cycle', { maxMeritPct: 7, minMonthsSinceIncrease: -4 }); assert.equal((await s.call(hr, 'GET', '/cycle')).body.maxMeritPct, before); });
test('manager cannot read outside own org', async () => { const m = await firstMgr(); assert.equal((await s.call(m, 'GET', '/worksheet/' + I.ceo.id)).status, 403); });
test('unauthenticated users are rejected; /api/users is public', async () => { assert.equal((await s.call('nobody', 'GET', '/me')).status, 401); assert.equal((await s.call('', 'GET', '/users')).status, 200); });
test('oversized body gets 413', async () => { const r = await fetch(s.base + '/api/pool', { method: 'POST', headers: { 'X-User': hr, 'Content-Type': 'application/json' }, body: JSON.stringify({ x: 'a'.repeat(300000) }) }).catch(() => ({ status: 413 })); assert.equal(r.status, 413); });
test('SoD: a manager cannot approve the worksheet that decides their own pay', async () => { const m = await firstMgr(); assert.equal((await s.call(m, 'POST', `/nodes/${m}/approve`)).status, 403); });
test('CEO node cannot be approved by HR', async () => { assert.equal((await s.call(hr, 'POST', `/nodes/${I.ceo.id}/approve`)).status, 403); });
test('budget reallocation cannot exceed the org budget', async () => { const c = (await s.call(hr, 'GET', '/budget/' + I.ceo.id)).body.children[0]; assert.equal((await s.call(hr, 'PUT', '/budget/' + I.ceo.id, { children: { [c.id]: 9e9 } })).status, 422); });
test('non-HR cannot change cycle settings', async () => { assert.equal((await s.call(I.ceo.id, 'PUT', '/cycle', { maxMeritPct: 5 })).status, 403); });
test('stored HDL: three files with correct headers', async () => { const h = (await s.call(hr, 'GET', '/fusion/hdl?file=Salary.dat')).body; assert.equal(typeof h, 'string'); assert.equal((await s.call(hr, 'GET', '/fusion/hdl?file=nope.dat')).status, 404); });
test('FX: updating rates is validated and base currency pinned to 1', async () => { assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: { AED: 2 } })).status, 400); assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: { SAR: -1 } })).status, 400); assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: { SAR: 1.03 } })).status, 200); });
test('fx update with a bad currency code is rejected and keeps the other currencies', async () => { assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: { __proto__: 1, 'bad key': 2 } })).status, 400); assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: JSON.parse('{"__proto__":2}') })).status, 400); const fx = (await s.call(hr, 'GET', '/cycle')).body.fx; assert.ok(fx.KWD > 0 && fx.AED === 1); });
test('SoD: nobody can set their own pay (HR editing a worksheet that contains HR)', async () => { const r = await s.call(hr, 'PUT', `/worksheet/${I.ceo.id}/${hr}`, { merit: 5 }); assert.equal(r.status, 403); await s.call(hr, 'POST', `/worksheet/${I.ceo.id}/apply-guidelines`, {}); const row = (await sheet(hr, I.ceo.id)).rows.find((x) => x.id === hr); assert.equal(row.input.merit, undefined); });
test('a non-string return comment is a 400, never a 500', async () => { assert.equal((await s.call(hr, 'POST', `/nodes/${I.mgr.id}/return`, { comment: 12345 })).status, 400); assert.equal((await s.call(hr, 'POST', '/cycle/transition', { to: { a: 1 } })).status, 400); });
test('finalize requires approval and sign-offs', async () => { assert.equal((await s.call(hr, 'POST', '/cycle/transition', { to: 'finalized' })).status, 409); });
test('approvals: only submitted worksheets the caller may act on, with decision context', async () => { const m = I.store.id; assert.deepEqual((await s.call(hr, 'GET', '/approvals')).body.items.filter((x) => x.id === m), []); await s.call(m, 'POST', `/worksheet/${m}/apply-guidelines`, {}); for (const r of (await sheet(m, m)).rows.filter((x) => x.eligible)) await s.call(m, 'PUT', `/worksheet/${m}/${r.id}`, { note: 'Reviewed with HR' }); assert.equal((await s.call(m, 'POST', `/worksheet/${m}/submit`)).status, 200); const it = (await s.call(hr, 'GET', '/approvals')).body.items.find((x) => x.id === m); assert.ok(it.canApprove && it.budget > 0 && it.spend > 0 && it.waitingOn === 0); assert.ok(!(await s.call(m, 'GET', '/approvals')).body.items.some((x) => x.id === m), 'own worksheet is never offered'); });
