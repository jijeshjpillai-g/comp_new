import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';

test('full cycle: plan → submit → approve → sign-off → finalize → publish', async (t) => {
  const s = await startServer(3411); t.after(s.stop);
  const { call } = s; const I = await ids(call); const hr = I.chro.id;
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'planning' })).status, 200);
  const tree = (await call(hr, 'GET', '/tree/' + I.ceo.id)).body;
  // walk the org bottom-up
  const order = []; const walk = (n) => { n.children.forEach(walk); order.push(n.id); }; walk(tree);
  const full = async (id) => { const ng = await call(id, 'GET', '/worksheet/' + id); return ng.body; };
  for (const id of order) {
    if (id === I.ceo.id) continue; // CEO's worksheet is deferred to the Board
    const sh = (await call(id, 'GET', '/worksheet/' + id)).body;
    if (!sh.rows.length) continue;
    assert.equal((await call(id, 'POST', `/worksheet/${id}/apply-guidelines`, {})).status, 200);
    // fill justification notes where needed
    for (const r of (await call(id, 'GET', '/worksheet/' + id)).body.rows) if (r.flags.some((f) => f.needsNote)) await call(id, 'PUT', `/worksheet/${id}/${r.id}`, { note: 'Documented business justification' });
    const sub = await call(id, 'POST', `/worksheet/${id}/submit`);
    assert.equal(sub.status, 200, JSON.stringify(sub.body));
  }
  // CEO's worksheet
  const ceoSheet = (await call(I.ceo.id, 'GET', '/worksheet/' + I.ceo.id)).body;
  assert.equal((await call(hr, 'POST', `/worksheet/${I.ceo.id}/apply-guidelines`, {})).status, 200);
  for (const r of (await call(hr, 'GET', '/worksheet/' + I.ceo.id)).body.rows) if (r.flags.some((f) => f.needsNote)) await call(hr, 'PUT', `/worksheet/${I.ceo.id}/${r.id}`, { note: 'Documented business justification' });
  assert.equal((await call(hr, 'POST', `/worksheet/${I.ceo.id}/submit`)).status, 200);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'calibration' })).status, 200);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'approval' })).status, 200);
  // approve bottom-up
  for (const id of order) {
    const tryers = id === I.ceo.id ? ['BOARD'] : [hr, I.ceo.id, I.hrm.id];
    let ok = false, last;
    for (const u of tryers) { last = await call(u, 'POST', `/nodes/${id}/approve`); if (last.status === 200) { ok = true; break; } }
    assert.ok(ok, `${id}: ${JSON.stringify(last.body)}`);
  }
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'finalized' })).status, 422, 'needs sign-offs');
  assert.equal((await call('BOARD', 'POST', '/cycle/signoff')).status, 200);
  assert.equal((await call(I.ceo.id, 'POST', '/cycle/signoff')).status, 200);
  assert.equal((await call(hr, 'POST', '/cycle/transition', { to: 'finalized' })).status, 200);
  const f = (await call(hr, 'GET', '/fusion')).body; assert.ok(f.changes > 0); assert.ok(f.files.some((x) => x.name === 'Salary.dat'));
  const pub = await call(hr, 'POST', '/fusion/push'); assert.equal(pub.status, 200); assert.equal(pub.body.failed, 0);
  assert.equal((await call(hr, 'GET', '/cycle')).body.state, 'published');
});
