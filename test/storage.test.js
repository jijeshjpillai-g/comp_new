// Storage: what was confirmed stays saved, what failed leaves no trace, and nobody silently overwrites anybody.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer, ids, refused } from './helpers.js';
import { openDb } from '../server/db.js';

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'st-')), SMALL = { COMPFLOW_EMPLOYEES: '3000' };
const plain = (x) => JSON.parse(JSON.stringify(x));
const sheet = async (s, u, id) => (await s.call(u, 'GET', '/worksheet/' + id)).body;

test('a forced stop right after 60 confirmed edits by two people loses none of them', { timeout: 60000 }, async (t) => {
  const s = await startServer(3420, SMALL); t.after(s.stop); const I = await ids(s.call), hr = I.chro.id, m = I.store.id;
  await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' });
  const rows = (await sheet(s, m, m)).rows.filter((r) => r.eligible), want = {}; let ok = 0;
  await Promise.all([[m, 'merit', 0], [hr, 'lump', 1]].map(async ([who, k, off]) => { for (let i = 0; i < 30; i++) { const r = rows[i % rows.length], v = 1 + ((i + off) % 5); const x = await s.call(who, 'PUT', `/worksheet/${m}/${r.id}`, { [k]: v }); assert.equal(x.status, 200); (want[r.id] ||= {})[k] = v; ok++; } }));
  assert.equal(ok, 60); const audit = (await s.call(hr, 'GET', '/audit')).body, budget = (await s.call(hr, 'GET', '/budget/' + I.ceo.id)).body;
  await s.kill();
  const s2 = await startServer(3420, { ...SMALL, COMPFLOW_DATA: s.data }); t.after(s2.stop);
  const now = Object.fromEntries((await sheet(s2, m, m)).rows.map((r) => [r.id, r.input]));
  for (const [id, w] of Object.entries(want)) for (const [k, v] of Object.entries(w)) assert.equal(now[id][k], v, `${id} ${k}`);
  assert.deepEqual((await s2.call(hr, 'GET', '/audit')).body, audit); assert.deepEqual((await s2.call(hr, 'GET', '/budget/' + I.ceo.id)).body, budget);
  await s2.stop(); const db = new DatabaseSync(s.data); assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check, 'ok'); db.close();
});

test('two people editing one worksheet: different cells both stay, the same cell is a clear conflict', async (t) => {
  const s = await startServer(3421, SMALL); t.after(s.stop); const I = await ids(s.call), hr = I.chro.id, m = I.store.id;
  await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' });
  const [a, b] = (await sheet(s, m, m)).rows.filter((r) => r.eligible), put = (u, r, body) => s.call(u, 'PUT', `/worksheet/${m}/${r.id}`, body);
  assert.equal((await put(m, a, { merit: 3, was: { merit: '' } })).status, 200);
  assert.equal((await put(hr, a, { lump: 500, was: { lump: '' } })).status, 200);
  assert.equal((await put(hr, b, { merit: 2, was: { merit: '' } })).status, 200);
  const c = await put(hr, a, { merit: 4, was: { merit: '' } });
  assert.equal(c.status, 409); assert.equal(c.body.details.conflict, true); assert.equal(c.body.details.current, 3); assert.ok(c.body.error.includes(I.store.name) && c.body.error.includes('not saved'), c.body.error);
  const got = (await sheet(s, m, m)).rows.find((r) => r.id === a.id).input; assert.equal(got.merit, 3); assert.equal(got.lump, 500);
  assert.equal((await put(hr, a, { merit: 3, was: { merit: '' } })).status, 200, 'the same value is not a conflict');
  assert.equal((await put(hr, a, { merit: 4, was: { merit: '3' } })).status, 200, 'having seen it, they may change it');
  assert.equal((await put(hr, a, { merit: 4, was: 5 })).status, 400);
  // budgets and settings
  const B = (await s.call(hr, 'GET', '/budget/' + I.ceo.id)).body.children, [k1, k2] = B, bud = (id, v, was) => s.call(hr, 'PUT', '/budget/' + I.ceo.id, { children: { [id]: v }, was: { [id]: was } });
  const lower = (k) => Math.max(k.floor, k.budget - 10) + 1;
  assert.equal((await bud(k1.id, lower(k1), k1.budget)).status, 200); assert.equal((await bud(k2.id, lower(k2), k2.budget)).status, 200);
  assert.equal((await bud(k1.id, k1.budget - 1, k1.budget)).status, 409);
  assert.equal((await s.call(hr, 'PUT', '/cycle', { maxMeritPct: 12, was: { maxMeritPct: 10 } })).status, 200);
  assert.equal((await s.call(I.hrm.id, 'PUT', '/cycle', { maxMeritPct: 11, was: { maxMeritPct: 10 } })).status, 409);
  assert.equal((await s.call(I.hrm.id, 'PUT', '/cycle', { fx: { SAR: 1.05 }, was: { fx: { SAR: 1.0208 } } })).status, 200);
  assert.equal((await s.call(hr, 'PUT', '/cycle', { fx: { SAR: 1.06 }, was: { fx: { SAR: 1.0208 } } })).status, 409);
  // approving figures that were replaced after the page was opened
  await s.call(m, 'POST', `/worksheet/${m}/apply-guidelines`, {}); for (const r of (await sheet(s, m, m)).rows.filter((x) => x.eligible)) await put(m, r, { note: 'Reviewed with HR' });
  assert.equal((await s.call(m, 'POST', `/worksheet/${m}/submit`)).status, 200);
  assert.equal((await s.call(hr, 'POST', `/nodes/${m}/approve`, { submittedAt: '2020-01-01T00:00:00.000Z' })).status, 409);
  const seen = (await s.call(hr, 'GET', '/approvals')).body.items.find((x) => x.id === m).submittedAt; assert.equal((await s.call(hr, 'POST', `/nodes/${m}/approve`, { submittedAt: seen })).status, 200);
});

test('a second server on the same data refuses to start, and the first keeps working', { timeout: 30000 }, async (t) => {
  const s = await startServer(3422, SMALL); t.after(s.stop);
  const r = await refused({ COMPFLOW_DATA: s.data }); assert.equal(r.code, 1); assert.match(r.text, /already in use/); assert.doesNotMatch(r.text, /\n\s+at /, 'no stack trace');
  assert.equal((await s.call('x', 'GET', '/users')).status, 200);
});

test('data from the old JSON file is copied in once, and the file is left untouched', { timeout: 60000 }, async (t) => {
  const d = dir(), json = path.join(d, 'state.json');
  const { generate, FX } = await import('../server/seed.js'), { DEFAULT_MATRIX } = await import('../server/engine.js');
  const emps = generate(42, 2000); for (const e of emps) { e.fx = FX[e.currency]; delete e.fusion.salaryBasisId; } const who = emps.find((e) => e.grade === 1 && e.eligible);
  const old = { cycle: { id: 'OLD', name: 'Old cycle', state: 'planning', effectiveDate: '2027-01-01', currency: 'AED', fx: { ...FX, KWD: 0.09 }, matrix: DEFAULT_MATRIX, meritPoolPct: 3.5, promoPoolPct: 0.8, signoffs: [], timeline: {} }, emps, inputs: { [who.id]: { merit: 4.25, promoTo: null, note: 'ملاحظة' } }, budgets: { [emps[0].id]: 1234.56 }, nodes: { [who.managerId]: { status: 'returned', comment: 'Fix' }, [emps[0].id]: { status: 'not_started' } }, audit: [{ id: 2, at: '2026-12-02T00:00:00.000Z', by: 'B', byId: 'b', action: 'EDIT', detail: { x: 1 } }, { id: 1, at: '2026-12-01T00:00:00.000Z', by: 'A', action: 'STATE' }], fusionLog: [], seq: 3 };
  fs.writeFileSync(json, JSON.stringify(old)); const before = fs.readFileSync(json);
  const s = await startServer(3423, { COMPFLOW_DATA: json }); t.after(s.stop); const I = await ids(s.call), hr = I.chro.id;
  const chk = async (srv) => { const row = (await sheet(srv, hr, who.managerId)); assert.equal(row.status, 'returned'); assert.equal(row.comment, 'Fix'); const i = row.rows.find((r) => r.id === who.id).input; assert.equal(i.merit, 4.25); assert.equal(i.note, 'ملاحظة'); assert.equal((await srv.call(hr, 'GET', '/cycle')).body.fx.KWD, 0.09); };
  await chk(s); assert.equal((await s.call(hr, 'GET', '/audit')).body.length, 2);
  assert.equal((await s.call(hr, 'PUT', '/cycle', { maxMeritPct: 9 })).status, 200); await s.stop();
  const s2 = await startServer(3423, { COMPFLOW_DATA: json }); t.after(s2.stop); await chk(s2);
  assert.equal((await s2.call(hr, 'GET', '/cycle')).body.maxMeritPct, 9, 'not imported a second time'); assert.deepEqual((await s2.call(hr, 'GET', '/audit')).body.map((a) => a.id), [3, 2, 1]);
  assert.ok(fs.readFileSync(json).equals(before));
});

test('unreadable data stops the server with an explanation and is never replaced by sample data', async () => {
  const d = dir(), db = path.join(d, 'a.db'), json = path.join(d, 'b.json');
  fs.writeFileSync(db, 'this is not a database, but it is somebody\'s file '.repeat(100)); fs.writeFileSync(json, '{"cycle": {"id"');
  const before = fs.readFileSync(db), [a, b] = await Promise.all([refused({ COMPFLOW_DATA: db }, 3496), refused({ COMPFLOW_DATA: json }, 3497)]);
  assert.equal(a.code, 1); assert.match(a.text, /damaged/); assert.ok(fs.readFileSync(db).equals(before)); assert.equal(b.code, 1); assert.match(b.text, /cannot be read/); assert.equal(fs.readFileSync(json, 'utf8'), '{"cycle": {"id"');
});

test('in process: round trip, all-or-nothing requests, append-only audit, newer database refused', async () => {
  const file = path.join(dir(), 'x.db'); process.env.COMPFLOW_DATA = file; process.env.COMPFLOW_EMPLOYEES = '3000';
  const store = await import('../server/store.js'), svc = await import('../server/service.js'); const s = store.load(), root = s.emps[0].id, hr = svc.users().find((u) => u.role === 'hr');
  svc.transition('planning', hr); const mgr = svc.users().find((u) => u.level === 5).id, row = svc.getSheet(mgr, hr).rows.find((r) => r.eligible);
  store.tx(() => svc.setInput(mgr, row.id, { merit: 4.3, promoTo: null, note: "O'Brien; DROP TABLE" }, hr)); store.tx(() => svc.sendBack(mgr, 'سبب', hr));
  // a request that fails after changing things leaves nothing behind, in memory or on disk
  const was = plain({ i: s.inputs, b: s.budgets, n: s.nodes, c: s.cycle, a: s.audit, seq: s.seq }), v = store.version();
  assert.throws(() => store.tx(() => { svc.setInput(mgr, row.id, { merit: 1 }, hr); s.budgets[root] = 1; s.cycle.name = 'x'; svc.transition('calibration', hr); throw new Error('late failure'); }), /late failure/);
  assert.deepEqual(plain({ i: s.inputs, b: s.budgets, n: s.nodes, c: s.cycle, a: s.audit, seq: s.seq }), was); assert.ok(store.version() > v);
  const v2 = store.version(); assert.throws(() => store.tx(() => svc.setInput(mgr, row.id, { merit: 'abc' }, hr))); assert.equal(store.version(), v2, 'a refused request keeps the caches');
  // a write the database refuses: the person is told, and memory goes back
  assert.throws(() => store.tx(() => { s.budgets[root] = Symbol('unsaveable'); store.save(); }), (e) => e.code === 503); assert.equal(s.budgets[root], was.b[root]);
  // every kind of edit: guidelines, clear, submit, approve, budgets, settings, refused halves
  const all = svc.progress(hr).map((p) => p.id), other = all.filter((id) => id !== root && id !== mgr).slice(-60);
  for (const id of other) store.tx(() => svc.applyGuidelines(id, {}, hr)); store.tx(() => svc.clearInputs(other[0], hr)); store.tx(() => svc.reopenSubtree(root, 'again', hr));
  assert.throws(() => store.tx(() => { svc.clearInputs(other[1], hr); throw new Error('undo'); }), /undo/); assert.throws(() => store.tx(() => { svc.updateCycle({ fx: { SAR: 9 } }, hr); throw new Error('undo'); }), /undo/); assert.equal(s.emps.find((e) => e.currency === 'SAR').fx, s.cycle.fx.SAR);
  const kid = svc.budgetView(root, hr).children[0]; store.tx(() => svc.setBudget(root, { [kid.id]: kid.budget - 1 }, hr)); store.tx(() => svc.updateCycle({ maxMeritPct: 8 }, hr));
  // everything in memory is on disk
  const seqBefore = s.seq, n = s.audit.length; store.close(); const db = await openDb(file);
  assert.deepEqual(db.all('employees', 'sort_order').map(({ order, ...e }) => e), plain(s.emps).map(({ fx, ...e }) => e));
  assert.deepEqual(Object.fromEntries(db.all('budgets').map((b) => [b.id, b.amount])), plain(s.budgets)); assert.ok(Object.keys(s.inputs).length > 100); assert.deepEqual(Object.fromEntries(db.all('pay_inputs').map(({ id, ...i }) => [id, i])), Object.fromEntries(Object.entries(plain(s.inputs)).map(([id, i]) => [id, Object.fromEntries(Object.entries(i).filter(([, v]) => v !== null && v !== ''))])));
  assert.deepEqual(Object.fromEntries(db.all('review_nodes').map(({ id, ...n }) => [id, n])), Object.fromEntries(Object.entries(plain(s.nodes)).filter(([, n]) => n.status !== 'not_started')));
  assert.deepEqual(db.all('pay_inputs').find((i) => i.id === row.id), { id: row.id, merit: 4.3, note: "O'Brien; DROP TABLE" });
  const { settings, ...own } = db.all('cycles')[0]; assert.deepEqual({ ...settings, ...own }, plain(s.cycle)); assert.deepEqual(plain(db.recentAudit(2000).rows), plain(s.audit)); assert.equal(db.recentAudit(1).top, seqBefore - 1); assert.equal(n, s.audit.length); db.close();
  const raw = new DatabaseSync(file); assert.throws(() => raw.exec("UPDATE audit_log SET user_name = 'x'"), /append-only/); assert.throws(() => raw.exec('DELETE FROM audit_log'), /append-only/);
  raw.exec("INSERT INTO schema_migrations VALUES (999, 'future', 'x')"); raw.close(); await assert.rejects(openDb(file), /newer version/);
});

test('reset starts again with sample data but keeps the audit trail', async (t) => {
  const s = await startServer(3424, SMALL); t.after(s.stop); const I = await ids(s.call), hr = I.chro.id; await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' });
  assert.equal((await s.call(I.ceo.id, 'POST', '/reset')).status, 403); assert.equal((await s.call(hr, 'POST', '/reset')).status, 200);
  await s.kill(); const s2 = await startServer(3424, { COMPFLOW_DATA: s.data }); t.after(s2.stop);
  assert.equal((await s2.call(hr, 'GET', '/cycle')).body.state, 'draft'); assert.deepEqual((await s2.call(hr, 'GET', '/audit')).body.map((a) => a.action), ['RESET', 'STATE']);
});
