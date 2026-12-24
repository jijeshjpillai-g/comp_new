import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';

test('full cycle at 26k: plan every manager → submit → approve bottom-up → board + CEO sign-off → finalize → publish', { timeout: 600000 }, async (t) => {
  const s = await startServer(3411); t.after(s.stop);
  const { call } = s; const I = await ids(call); const hr = I.chro.id;
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'planning' })).status, 200);
  const mgrs = (await call(hr, 'GET', '/progress')).body.slice().reverse();   // lowest level first
  assert.ok(mgrs.length > 1500, 'about 2,000 managers expected, got ' + mgrs.length);
  let submitted = 0;
  for (const m of mgrs) {
    const g = await call(m.id, 'POST', `/worksheet/${m.id}/apply-guidelines`, {});
    assert.equal(g.status, 200, `${m.id}: ${JSON.stringify(g.body)}`);
    for (const r of g.body.rows) if (r.flags.some((f) => f.needsNote)) assert.equal((await call(m.id, 'PUT', `/worksheet/${m.id}/${r.id}`, { note: 'Documented business justification' })).status, 200);
    const sub = await call(m.id, 'POST', `/worksheet/${m.id}/submit`);
    assert.equal(sub.status, 200, `${m.id}: ${JSON.stringify(sub.body)}`); submitted++;
  }
  assert.equal(submitted, mgrs.length);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'calibration' })).status, 200);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'approval' })).status, 200);
  for (const m of mgrs) {
    const tryers = m.id === I.ceo.id ? ['BOARD'] : [hr, I.ceo.id, I.hrm.id];
    let ok = false, last;
    for (const u of tryers) { last = await call(u, 'POST', `/nodes/${m.id}/approve`); if (last.status === 200) { ok = true; break; } }
    assert.ok(ok, `${m.id}: ${JSON.stringify(last.body)}`);
  }
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'finalized' })).status, 422, 'needs two sign-offs');
  assert.equal((await call('BOARD', 'POST', '/cycle/signoff')).status, 200);
  assert.equal((await call('BOARD', 'POST', '/cycle/signoff')).status, 409, 'same signer twice');
  assert.equal((await call(I.ceo.id, 'POST', '/cycle/signoff')).status, 200);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'finalized' })).status, 200);
  const f = (await call(hr, 'GET', '/fusion')).body;
  assert.ok(f.changes > 1000); for (const n of ['Salary.dat', 'SalaryComponent.dat']) assert.ok(f.files.some((x) => x.name === n), n);
  const sal = (await call(hr, 'GET', '/fusion/hdl?file=Salary.dat')).body.split('\n');
  assert.match(sal[0], /^METADATA\|Salary\|/); assert.ok(sal.length > 1000);
  const kw = (await call(hr, 'GET', '/fusion/hdl?file=Salary.dat&legislation=KW')).body.split('\n').filter((l) => l.startsWith('MERGE'));
  assert.ok(kw.length > 100 && kw.every((l) => l.endsWith('|KWD')) && kw.every((l) => /\|\d+\.\d{3}\|/.test(l)), 'KWD amounts carry 3 decimals');
  const pub = await call(hr, 'POST', '/fusion/push'); assert.equal(pub.status, 200); assert.equal(pub.body.failed, 0);
  assert.equal((await call(hr, 'GET', '/cycle')).body.state, 'published');
});
