// Security pass: authN/Z matrix, IDOR, SoD, injection, fuzzing, traversal, headers, CSRF, rate limits, DoS limits.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { startServer, ids } from './helpers.js';

let s, I, hr;
test.before(async () => { s = await startServer(3413); I = await ids(s.call); hr = I.chro.id; await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' }); });
test.after(() => s.stop());
const raw = (path, headers = {}) => new Promise((res, rej) => { const r = http.request({ host: '127.0.0.1', port: 3413, path, method: 'GET', headers }, (x) => { let b = ''; x.on('data', (d) => (b += d)); x.on('end', () => res({ status: x.statusCode, body: b, headers: x.headers })); }); r.on('error', rej); r.end(); });

const ROUTES = [['GET', '/me'], ['GET', '/worksheet/E1001'], ['PUT', '/worksheet/E1001/E1002'], ['POST', '/worksheet/E1001/submit'], ['POST', '/nodes/E1001/approve'], ['GET', '/budget/E1001'], ['PUT', '/budget/E1001'], ['POST', '/pool'], ['GET', '/tree/E1001'], ['GET', '/dashboard/E1001'], ['GET', '/scenario'], ['PUT', '/cycle'], ['POST', '/cycle/transition'], ['POST', '/cycle/signoff'], ['GET', '/exceptions'], ['GET', '/progress'], ['GET', '/approvals'], ['GET', '/audit'], ['GET', '/fusion'], ['POST', '/fusion/push'], ['GET', '/fusion/hdl'], ['POST', '/reset'],
  ['GET', '/calibration'], ['GET', '/calibration/orgs'], ['POST', '/calibration'], ['GET', '/calibration/1'], ['POST', '/calibration/1/move'], ['POST', '/calibration/1/close'], ['GET', '/equity'], ['POST', '/equity/fix'], ['POST', '/equity/clear'], ['GET', '/market'], ['POST', '/market/import'], ['POST', '/ranges'],
  ['GET', '/rewards'], ['GET', '/rewards/people'], ['POST', '/rewards/plans'], ['DELETE', '/rewards/plans/1'], ['POST', '/rewards/samples'], ['POST', '/rewards/events'], ['DELETE', '/rewards/events/1'], ['POST', '/rewards/awards'], ['GET', '/rewards/awards'], ['GET', '/offcycle'], ['GET', '/offcycle/people'], ['GET', '/offcycle/file'], ['POST', '/offcycle'], ['POST', '/offcycle/1/decide'], ['DELETE', '/offcycle/1'], ['GET', '/statement/me'], ['GET', '/letters/E1001'], ['POST', '/letters/release'], ['GET', '/approval-rules'], ['POST', '/approval-rules/preview'], ['GET', '/eligibility'], ['POST', '/eligibility'], ['GET', '/unusual'], ['GET', '/worksheet/E1001/draft/E1002'], ['GET', '/ask'], ['POST', '/ask'],
  ['GET', '/worksheet/E1001/person/E1002'], ['POST', '/worksheet/E1001/import'], ['POST', '/worksheet/E1001/model'], ['GET', '/worksheet/E1001/comments'], ['POST', '/worksheet/E1001/comments'], ['GET', '/files/1'], ['GET', '/models'], ['POST', '/models'], ['DELETE', '/models/1'], ['POST', '/approvals/approve'], ['GET', '/delegations'], ['GET', '/delegates'], ['POST', '/delegations'], ['DELETE', '/delegations/1'], ['GET', '/notices'], ['POST', '/notices/all/read'], ['POST', '/reminders']];

test('every API route (except the demo user picker) rejects unauthenticated requests', async () => {
  for (const [m, p] of ROUTES) assert.equal((await s.call('', m, p, m === 'GET' ? undefined : {})).status, 401, `${m} ${p}`);
  assert.equal((await s.call('nobody', 'GET', '/me')).status, 401);
});
test('identity is accepted from the X-User header only, never the URL', async () => { assert.equal((await raw(`/api/me?as=${hr}`)).status, 401); });
test('role matrix: a store manager is refused every HR/exec/board-only endpoint', async () => {
  const m = I.store.id;
  for (const [mt, p] of [['PUT', '/cycle'], ['POST', '/pool'], ['POST', '/cycle/transition'], ['POST', '/cycle/signoff'], ['GET', '/exceptions'], ['GET', '/progress'], ['GET', '/audit'], ['GET', '/fusion'], ['POST', '/fusion/push'], ['GET', '/fusion/hdl'], ['POST', '/fusion/pull'], ['POST', '/reset'], ['POST', '/calibration'], ['GET', '/calibration/orgs'], ['GET', '/equity'], ['POST', '/equity/fix'], ['POST', '/equity/clear'], ['GET', '/market'], ['POST', '/market/import'], ['POST', '/ranges'], ['GET', '/rewards'], ['GET', '/rewards/people'], ['POST', '/rewards/plans'], ['DELETE', '/rewards/plans/1'], ['POST', '/rewards/samples'], ['POST', '/rewards/events'], ['DELETE', '/rewards/events/1'], ['POST', '/rewards/awards'], ['GET', '/rewards/awards'], ['GET', '/offcycle/file'], ['POST', '/letters/release'], ['GET', '/approval-rules'], ['POST', '/approval-rules/preview'], ['GET', '/eligibility'], ['POST', '/eligibility']])
    assert.equal((await s.call(m, mt, p, mt === 'GET' ? undefined : {})).status, 403, `${mt} ${p}`);
});
test('IDOR: a store manager cannot read or write outside their own team', async () => {
  const m = I.store.id;
  for (const p of [`/worksheet/${I.ceo.id}`, `/worksheet/${I.ceo.id}/check`, `/worksheet/${I.mgr.id}/check`, `/worksheet/${I.mgr.id}`, `/budget/${I.ceo.id}`, `/dashboard/${I.ceo.id}`, `/tree/${I.mgr.id}`, `/letters/${I.mgr.id}`, `/statement/${I.mgr.id}`, `/unusual?scope=${I.ceo.id}`, `/worksheet/${I.ceo.id}/draft/${I.mgr.id}`]) assert.equal((await s.call(m, 'GET', p)).status, 403, p);
  const other = (await s.call(I.mgr.id, 'GET', '/worksheet/' + I.mgr.id)).body.rows.find((r) => r.eligible);
  assert.equal((await s.call(m, 'PUT', `/worksheet/${I.mgr.id}/${other.id}`, { merit: 9 })).status, 403);
  assert.equal((await s.call(m, 'POST', `/nodes/${I.mgr.id}/approve`)).status, 403);
  assert.equal((await s.call(m, 'PUT', `/budget/${I.mgr.id}`, { children: {} })).status, 403);
});
test('a manager cannot edit a worksheet they do not own even by guessing an employee id in their own', async () => {
  const mine = (await s.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body.rows[0];
  assert.equal((await s.call(I.store.id, 'PUT', `/worksheet/${I.store.id}/${I.ceo.id}`, { merit: 1 })).status, 404);
  assert.equal((await s.call(I.store.id, 'PUT', `/worksheet/${I.store.id}/${mine.id}`, { merit: 1 })).status < 500, true);
});
test('prototype-pollution and unknown-key payloads are rejected, never merged', async () => {
  for (const body of ['{"__proto__":{"polluted":1}}', '{"constructor":{"prototype":{"x":1}}}', '{"matrix":{"__proto__":{"a":1}}}']) assert.equal((await s.call(hr, 'PUT', '/cycle', body)).status, 400, body);
  assert.equal((await s.call(hr, 'PUT', `/budget/${I.ceo.id}`, '{"children":{"__proto__":5}}')).status, 400);
  assert.equal((await s.call(hr, 'GET', '/cycle')).status, 200);
});
test('fuzz: hostile bodies and parameters never produce a 5xx', async () => {
  const bodies = ['null', '[]', '1', '"x"', 'true', '{"a":', '{"merit":1e999}', '{"merit":"1e999"}', '{"merit":{"$gt":0}}', '{"merit":[1]}', '{"promoTo":"9; DROP"}', '{"lump":-1}', '{"note":{"x":1}}', '{"comment":[]}', '{"to":null}', '{"children":[]}', '{"children":{"E1":"x"}}', JSON.stringify({ a: 'x'.repeat(20000) }), '{"merit":"\\u0000"}', '{"merit":NaN}'];
  const targets = [['PUT', `/worksheet/${I.mgr.id}/E1002`], ['POST', `/worksheet/${I.mgr.id}/apply-guidelines`], ['POST', `/nodes/${I.mgr.id}/return`], ['POST', `/nodes/${I.mgr.id}/reopen-subtree`], ['PUT', `/budget/${I.ceo.id}`], ['POST', '/pool'], ['PUT', '/cycle'], ['POST', '/cycle/transition'],
    ['POST', `/worksheet/${I.mgr.id}/import`], ['POST', `/worksheet/${I.mgr.id}/model`], ['POST', `/worksheet/${I.mgr.id}/comments`], ['POST', '/models'], ['POST', '/approvals/approve'], ['POST', '/delegations'], ['POST', '/reminders'], ['POST', '/notices/%00/read'], ['DELETE', '/models/x'], ['POST', '/calibration'], ['POST', '/calibration/x/move'], ['POST', '/calibration/1/close'], ['POST', '/equity/fix'], ['POST', '/equity/clear'], ['POST', '/market/import'], ['POST', '/ranges'], ['POST', '/rewards/plans'], ['DELETE', '/rewards/plans/x'], ['POST', '/rewards/events'], ['DELETE', '/rewards/events/x'], ['POST', '/rewards/awards'], ['POST', '/offcycle'], ['POST', '/offcycle/x/decide'], ['DELETE', '/offcycle/%00'], ['POST', '/letters/release'], ['POST', '/approval-rules/preview'], ['POST', '/eligibility'], ['POST', '/ask']];
  bodies.push('{"rules":[{"when":"__proto__","need":[]}]}', '{"rules":[{"kind":"grade","list":[{}]}],"apply":true}', '{"approvalRules":[{"when":{}}]}', '{"q":{}}', '{"q":"((((\\\\ E1 __proto__ constructor"}', JSON.stringify({ q: 'a '.repeat(150) }));
  bodies.push('{"kind":"bonus","name":"x","def":{"goals":[null],"curve":[],"grades":{"__proto__":{}}}}', '{"kind":"lti","name":"x","def":{"vesting":[null]}}', '{"emp":"__proto__","kind":"raise","pct":5}', '{"emp":{},"kind":[]}', '{"rows":[{"id":"E1002","award":{},"amount":"x"}]}');
  bodies.push('{"groups":[{}]}', '{"groups":["__proto__"],"dim":"__proto__"}', '{"name":"x","asOf":"2026-01-01","rows":[{"family":{},"grade":[]}]}', '{"mids":{"__proto__":1}}', '{"mids":[1]}', '{"name":"x","scope":{},"target":[]}');
  bodies.push('{"rows":[null]}', '{"rows":[{"id":{}}]}', '{"rows":[{"id":"__proto__","merit":1}]}', '{"items":[{"id":"__proto__"}]}', '{"items":[1]}', '{"model":{"rates":[]}}', '{"file":{"name":"..\\\\x.pdf","data":"%%"}}', '{"ids":[{}]}', '{"to":{},"start":1}');
  for (const [m, p] of targets) for (const b of bodies) { const r = await s.call(hr, m, p, b); assert.ok(r.status < 500, `${m} ${p} ${b.slice(0, 40)} -> ${r.status}`); }
  for (const q of ['merit=abc', 'merit=-5', 'merit=1e9', 'promo=NaN', 'flat=%00']) assert.ok((await s.call(hr, 'GET', '/scenario?' + q)).status < 500, q);
  for (const q of ['minLevel=x', 'limit=-1', 'limit=99999999', 'status[]=x']) assert.ok((await s.call(hr, 'GET', '/progress?' + q)).status < 500, q);
  for (const id of ['../../etc/passwd', '%00', 'E1001%27%20OR%201=1', 'x'.repeat(5000)]) for (const p of ['/worksheet/', '/budget/', '/tree/', '/dashboard/']) assert.ok((await s.call(hr, 'GET', p + id)).status < 500, p + id.slice(0, 20));
});
test('static files: path traversal cannot escape the web root', async () => {
  for (const p of ['/../package.json', '/%2e%2e/package.json', '/..%2fpackage.json', '/web/../package.json', '/../../etc/passwd', '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/server/store.js', '/\\..\\package.json']) { const r = await raw(p); assert.ok(!/"name": ?"compflow"|root:x:|export function load/.test(r.body), p); assert.ok([400, 404].includes(r.status), `${p} -> ${r.status}`); }
});
test('security headers on API and static responses', async () => {
  for (const r of [await raw('/'), await raw('/app.js'), await raw('/api/users'), await raw('/nope')]) {
    assert.equal(r.headers['x-content-type-options'], 'nosniff'); assert.equal(r.headers['x-frame-options'], 'DENY');
    assert.match(r.headers['content-security-policy'], /default-src 'self'/); assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/); assert.equal(r.headers['referrer-policy'], 'no-referrer');
  }
  assert.doesNotMatch((await raw('/')).headers['content-security-policy'], /unsafe-eval|script-src[^;]*unsafe-inline/);
});
test('CSRF/CORS: no CORS grants; a cross-site form POST cannot carry the identity header', async () => {
  const pre = await fetch(s.base + '/api/cycle', { method: 'OPTIONS', headers: { Origin: 'https://evil.example', 'Access-Control-Request-Method': 'PUT', 'Access-Control-Request-Headers': 'x-user' } });
  assert.equal(pre.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(s.base + '/api/cycle/signoff', { method: 'POST', headers: { Origin: 'https://evil.example', 'Content-Type': 'text/plain' }, body: '{}' })).status, 401);
});
test('errors do not leak stack traces or internals', async () => {
  for (const r of [await s.call(hr, 'GET', '/nope'), await s.call(hr, 'PUT', '/cycle', '{bad'), await s.call(hr, 'GET', '/worksheet/NOPE')]) assert.doesNotMatch(JSON.stringify(r.body), /\bat \w|node_modules|\/home\/|server\/service/);
});
test('request-size and malformed-JSON limits', async () => {
  assert.equal((await s.call(hr, 'POST', '/pool', JSON.stringify({ x: 'a'.repeat(300000) }))).status, 413);
  assert.equal((await s.call(hr, 'POST', '/pool', '{broken')).status, 400);
  assert.equal((await s.call(hr, 'POST', '/pool', '[1,2]')).status, 400);
  assert.equal((await s.call('E'.repeat(10000), 'GET', '/me')).status, 401);
  assert.equal((await s.call(hr, 'DELETE', '/me')).status, 404);
});
test('stored XSS payloads are stored inert (JSON) and echoed back unchanged', async () => {
  const row = (await s.call(I.mgr.id, 'GET', '/worksheet/' + I.mgr.id)).body.rows.find((r) => r.eligible && r.id !== I.mgr.id);
  const x = '<img src=x onerror=alert(1)>"\'';
  const r = await s.call(I.mgr.id, 'PUT', `/worksheet/${I.mgr.id}/${row.id}`, { note: x });
  assert.equal(r.status, 200); assert.equal(r.body.rows.find((q) => q.id === row.id).input.note, x);
  assert.match(r.headers.get('content-type'), /application\/json/);
});
test('demo-mode caveat is real: the user picker is public (documented; disabled when AUTH_MODE=oidc)', async () => {
  const o = await startServer(3414, { AUTH_MODE: 'oidc' }); try { assert.equal((await o.call('E1001', 'GET', '/me')).status, 501); assert.equal((await o.call('', 'GET', '/users')).status, 501); } finally { await o.stop(); }
});
test('rate limiting: per-identity and per-address (rotating X-User does not evade it)', async () => {
  const r = await startServer(3415, { RATE_LIMIT_PER_MIN: '30' });
  try {
    let a = 0; for (let i = 0; i < 60; i++) if ((await r.call('E1001', 'GET', '/me')).status === 429) a++; assert.ok(a > 0, 'per-identity limit');
    let b = 0; for (let i = 0; i < 400; i++) if ((await r.call('fake' + i, 'GET', '/me')).status === 429) b++; assert.ok(b > 0, 'per-address limit');
  } finally { await r.stop(); }
});
