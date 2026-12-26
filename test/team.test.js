// Phase 3: delegation, bulk approval, reminders, comments and files, saved models, spreadsheet upload, calculation steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';
import * as E from '../server/engine.js';
import { generate, GRADE_MID, FX } from '../server/seed.js';

let s, I, hr, call; const SMALL = { COMPFLOW_EMPLOYEES: '3000' };
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const must = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a.slice(1, 3).join(' ')} ${JSON.stringify(r.body).slice(0, 300)}`); return r.body; };
const sheet = (u, id) => must(u, 'GET', '/worksheet/' + id);
const chainOf = async (id) => { const out = []; for (let m = (await sheet(hr, id)).manager; m.managerId; m = (await sheet(hr, m.managerId)).manager) out.push(m.managerId); return out; };
const code = async (n, ...a) => { const r = await call(...a); assert.equal(r.status, n, `${a.slice(1, 3).join(' ')} -> ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; };
test.before(async () => { s = await startServer(3430, SMALL); call = s.call; I = await ids(call); hr = I.chro.id; await must(hr, 'POST', '/cycle/transition', { to: 'planning' }); });
test.after(() => s.stop());
/** Plan and submit a worksheet as its owner. */
const submit = async (m) => { await must(m, 'POST', `/worksheet/${m}/apply-guidelines`, {}); for (const r of (await sheet(m, m)).rows) if (r.flags.some((f) => f.needsNote)) await must(m, 'PUT', `/worksheet/${m}/${r.id}`, { note: 'Reviewed with HR' }); await must(m, 'POST', `/worksheet/${m}/submit`); };

test('delegation: works for the period, gives only that manager’s access, and is recorded under both names', async () => {
  const boss = I.area.id, team = (await sheet(boss, boss)).rows.filter((r) => r.isManager), sub = team[0].id, all = await must(hr, 'GET', '/progress'), up = await chainOf(boss);
  const peer = all.find((p) => p.level === 6 && p.id !== boss && !up.includes(p.id)).id, as = { 'X-Acting-For': boss };
  for (const [u, to, start, end, n] of [[boss, sub, 0, 5, 400], [boss, boss, 0, 5, 400], [boss, peer, 0, 120, 400], [boss, peer, 5, 1, 400], [boss, peer, -5, -1, 400], [boss, 'E999999', 0, 1, 404], [hr, peer, 0, 5, 403], [I.ceo.id, peer, 0, 5, 403]]) await code(n, u, 'POST', '/delegations', { to, start: day(start), end: day(end) });
  await code(403, peer, 'GET', '/me', undefined, as);
  const found = await must(boss, 'GET', '/delegates?q=' + encodeURIComponent(team[0].name)); assert.ok(!found.some((x) => x.id === sub), 'own team is not offered');
  const d = await must(boss, 'POST', '/delegations', { to: peer, start: day(0), end: day(7) }); assert.equal(d.items[0].active, true);
  await code(409, boss, 'POST', '/delegations', { to: peer, start: day(3), end: day(9) });
  assert.deepEqual((await must(peer, 'GET', '/me')).canActFor.map((x) => x.id), [boss]); assert.equal((await must(peer, 'GET', '/notices')).items[0].kind, 'delegation');
  await code(403, peer, 'GET', '/worksheet/' + boss); await code(200, peer, 'GET', '/worksheet/' + boss, undefined, as);
  await code(403, peer, 'GET', '/worksheet/' + peer, undefined, as); await code(403, peer, 'GET', '/audit', undefined, as);
  await code(403, peer, 'POST', '/delegations', { to: peer, start: day(0), end: day(1) }, as); await code(404, peer, 'DELETE', '/delegations/' + d.items[0].id, undefined, as);
  await submit(sub); await code(403, peer, 'POST', `/nodes/${sub}/approve`); await code(200, peer, 'POST', `/nodes/${sub}/approve`, {}, as); await code(403, peer, 'POST', `/nodes/${boss}/approve`, {}, as);
  const a = (await must(hr, 'GET', '/audit')).find((x) => x.action === 'APPROVE'); assert.equal(a.byId, peer); assert.match(a.by, / \(for .+\)$/);
  await must(boss, 'DELETE', '/delegations/' + d.items[0].id); await code(403, peer, 'GET', '/worksheet/' + boss, undefined, as);
  await must(boss, 'POST', '/delegations', { to: peer, start: day(2), end: day(3) }); await code(403, peer, 'GET', '/me', undefined, as);   // not started yet
});

test('bulk approval: lowest level first, own rules still apply, and one refusal does not stop the rest', async () => {
  const P = await must(hr, 'GET', '/progress'); let boss, kids;
  for (const p of P.filter((x) => x.level === 6 && x.id !== I.area.id)) { kids = (await sheet(hr, p.id)).rows.filter((r) => r.isManager).map((r) => r.id); if (kids.length >= 2) { boss = p.id; break; } }
  for (const k of kids) await submit(k); await submit(boss); const items = (await must(hr, 'GET', '/approvals')).items.filter((x) => [boss, ...kids].includes(x.id)).map((x) => ({ id: x.id, submittedAt: x.submittedAt }));
  assert.equal(items[0].id !== undefined && items.length, kids.length + 1);
  const mine = await must(boss, 'POST', '/approvals/approve', { items: [items.find((x) => x.id === boss)] }); assert.equal(mine.approved, 0); assert.match(mine.skipped[0].reason, /own pay/);
  const stale = await must(hr, 'POST', '/approvals/approve', { items: [{ id: boss, submittedAt: items.find((x) => x.id === boss).submittedAt }, { id: kids[0], submittedAt: 'old' }, ...items.filter((x) => kids.slice(1).includes(x.id))] });
  assert.equal(stale.approved, kids.length - 1); assert.equal(stale.skipped.length, 2, 'the changed one, and the one above it');
  const rest = await must(hr, 'POST', '/approvals/approve', { items: items.filter((x) => [boss, kids[0]].includes(x.id)) }); assert.deepEqual([rest.approved, rest.skipped], [2, []]);
  await code(404, hr, 'POST', '/approvals/approve', { items: [{ id: 'nope' }] }); await code(400, hr, 'POST', '/approvals/approve', {});
});

test('reminders: the right person, once a day, only for your own organization', async () => {
  const m = I.mgr.id, sub = (await sheet(m, m)).rows.find((r) => r.isManager).id;
  await code(403, I.store.id, 'POST', '/reminders', { ids: [m] }); await code(403, m, 'POST', '/reminders', { all: true });
  assert.deepEqual(await must(m, 'POST', '/reminders', { ids: [sub] }), { sent: 1, skipped: 0 }); assert.deepEqual(await must(hr, 'POST', '/reminders', { ids: [sub] }), { sent: 0, skipped: 1 });
  const n = await must(sub, 'GET', '/notices'); assert.equal(n.items[0].kind, 'submit'); await code(404, m, 'POST', `/notices/${n.items[0].id}/read`); await must(sub, 'POST', `/notices/${n.items[0].id}/read`); assert.equal((await must(sub, 'GET', '/notices')).total, 0);
  await submit(sub); await must(hr, 'POST', '/reminders', { ids: [sub] }); assert.equal((await must(m, 'GET', '/notices')).items[0].kind, 'approve', 'after submitting, the approver is reminded');
  const all = await must(hr, 'POST', '/reminders', { all: true }); assert.ok(all.sent > 50); assert.equal((await must(hr, 'POST', '/reminders', { all: true })).sent, 0);
});

test('comments and files: only people with access, checked types, downloads byte for byte, not about yourself', async () => {
  const m = I.store.id, up = (await sheet(hr, m)).manager.managerId, row = (await sheet(m, m)).rows[0], b64 = (b) => Buffer.from(b).toString('base64'), pdf = Buffer.concat([Buffer.from('%PDF-1.7\n'), Buffer.from([0, 255, 128, 10])]);
  const c = await must(m, 'POST', `/worksheet/${m}/comments`, { text: ' <b>Please look</b> ', emp: row.id, file: { name: '..\\..\\offer‮.pdf', data: b64(pdf) } });
  assert.equal(c[0].text, '<b>Please look</b>'); assert.equal(c[0].file.name, 'offer.pdf'); assert.equal((await must(up, 'GET', '/notices')).items[0].kind, 'comment');
  const get = (u) => fetch(`${s.base}/api/files/${c[0].id}`, { headers: { 'X-User': u } }), r = await get(up); assert.equal(r.status, 200); assert.match(r.headers.get('content-disposition'), /^attachment/); assert.equal(r.headers.get('content-type'), 'application/octet-stream'); assert.ok(Buffer.from(await r.arrayBuffer()).equals(pdf));
  const other = (await must(hr, 'GET', '/progress')).find((p) => p.level === 5 && p.id !== m).id; assert.equal((await get(other)).status, 404); await code(403, other, 'GET', `/worksheet/${m}/comments`); await code(403, other, 'POST', `/worksheet/${m}/comments`, { text: 'x' });
  for (const [name, data] of [['a.exe', 'MZ'], ['a.html', '<script>'], ['a.svg', '<svg>'], ['a.pdf', 'not a pdf'], ['a', 'x'], ['a.txt', '']]) await code(400, m, 'POST', `/worksheet/${m}/comments`, { file: { name, data: b64(data) } });
  await code(413, m, 'POST', `/worksheet/${m}/comments`, { file: { name: 'a.txt', data: b64('x'.repeat(2.1 * 1024 * 1024)) } }); await code(400, m, 'POST', `/worksheet/${m}/comments`, { text: ' ' }); await code(404, m, 'POST', `/worksheet/${m}/comments`, { text: 'x', emp: I.ceo.id });
  // HR's own row is in the CEO's worksheet
  await must(I.ceo.id, 'POST', `/worksheet/${I.ceo.id}/comments`, { text: 'About the CPO', emp: hr }); assert.equal((await must(hr, 'GET', `/worksheet/${I.ceo.id}/comments`)).length, 0); await code(403, hr, 'POST', `/worksheet/${I.ceo.id}/comments`, { text: 'x', emp: hr });
  assert.equal((await sheet(hr, I.ceo.id)).comments, 0); assert.equal((await sheet(m, m)).rows[0].comments, 1); assert.deepEqual((await must(hr, 'GET', `/worksheet/${I.ceo.id}/person/${hr}`)).comments, []);
});

test('spreadsheet upload: preview changes nothing, errors save nothing, conflicts are caught, blanks clear', async () => {
  const m = (await must(hr, 'GET', '/progress')).find((p) => p.level === 5 && p.status === 'not_started' && p.id !== I.store.id).id, rows = (await sheet(m, m)).rows, [a, b] = rows.filter((r) => r.eligible), imp = (body, u = m) => call(u, 'POST', `/worksheet/${m}/import`, body);
  const file = [{ id: a.id, merit: '3.5', note: 'Strong year' }, { id: b.id, merit: '2', promoTo: '', lump: '100' }], p = (await imp({ rows: file })).body;
  assert.equal(p.people, 2); assert.deepEqual(p.changes[0], { id: a.id, name: a.name, field: 'merit', from: '', to: 3.5 }); assert.equal((await sheet(m, m)).status, 'not_started');
  const bad = await imp({ apply: true, rows: [...file, { id: I.ceo.id, merit: 5 }] }); assert.equal(bad.status, 422); assert.equal((await sheet(m, m)).rows.filter((r) => r.input.merit !== undefined).length, 0);
  const e = (await imp({ rows: [{ id: a.id, merit: '4,5' }, { id: a.id, merit: 1 }, { id: b.id, promoTo: 1 }] })).body.errors; assert.deepEqual(e.map((x) => x.line), [2, 3, 4]);
  await must(hr, 'PUT', `/worksheet/${m}/${a.id}`, { merit: 1 }); assert.equal((await imp({ apply: true, rows: [{ ...file[0], was: { merit: '' } }] })).status, 422, 'changed since the preview');
  const done = (await imp({ apply: true, rows: [{ ...file[0], was: { merit: 1 } }, file[1]] })).body.rows, of = (id) => done.find((r) => r.id === id).input; assert.equal(of(a.id).merit, 3.5); assert.equal(of(a.id).note, 'Strong year'); assert.equal(of(b.id).lump, 100);
  const clear = (await imp({ apply: true, rows: [{ id: a.id, merit: '' }] })).body.rows.find((r) => r.id === a.id).input; assert.equal(clear.merit, undefined); assert.equal(clear.note, 'Strong year', 'a missing column changes nothing');
  assert.equal((await imp({ rows: file }, I.store.id)).status, 403); const un = rows.find((r) => !r.eligible); if (un) assert.equal((await imp({ rows: [{ id: un.id, merit: '' }] })).body.errors.length, 0);
});

test('models: fit stays inside the budget and never raises a rate; shared by HR only; preview equals result', async () => {
  const m = (await must(hr, 'GET', '/progress')).filter((p) => p.level === 5 && p.status === 'not_started')[1].id, model = { rates: { 1: 0, 2: 4, 3: 12, 4: 14, 5: 16 }, cap: false, fit: true }, run = (b) => must(m, 'POST', `/worksheet/${m}/model`, { model, ...b });
  const keep = (await sheet(m, m)).rows.find((r) => r.eligible); await must(m, 'PUT', `/worksheet/${m}/${keep.id}`, { merit: 1.5 });
  const p = await run({}); assert.equal(p.skipped, 1); assert.ok(p.scale < 100 && !p.over && p.spend <= p.budget); assert.ok(p.budget - p.spend < p.budget * 0.05, `uses the budget: ${p.spend} of ${p.budget}`);
  const r = await run({ apply: true }); assert.equal(r.budget.directSpend, p.spend); assert.equal(r.rows.find((x) => x.id === keep.id).input.merit, 1.5, 'existing entries are kept'); for (const x of r.rows.filter((y) => y.eligible && y.id !== keep.id)) assert.ok(x.input.merit <= Math.min(10, model.rates[x.perf]));
  const big = await run({ model: { ...model, fit: false }, overwrite: true }); assert.equal(big.over, true); assert.equal(big.scale, 100);
  const cap = await run({ model: { ...model, fit: false, cap: true }, overwrite: true, apply: true }); assert.ok(cap.rows.filter((x) => x.eligible).every((x) => x.input.merit <= x.guideline.max + 1e-9));
  await code(403, m, 'POST', '/models', { name: 'x', model, shared: true }); await must(m, 'POST', '/models', { name: 'Mine', model }); const l = await must(hr, 'POST', '/models', { name: 'Group standard', model, shared: true });
  const mine = await must(m, 'GET', '/models'); assert.deepEqual(mine.map((x) => [x.name, x.mine]), [['Group standard', false], ['Mine', true]]); assert.deepEqual((await must(I.store.id, 'GET', '/models')).map((x) => x.name), ['Group standard']);
  await must(m, 'POST', '/models', { name: 'mine', model: { ...model, fit: false } }); assert.equal((await must(m, 'GET', '/models')).length, 2, 'same name replaces'); await code(404, m, 'DELETE', '/models/' + l[0].id); await code(400, m, 'POST', '/models', { name: 'y', model: { rates: { 1: 1 } } });
});

test('salary history ends at today’s salary, goes back to the hire date, and is the same every time', async () => {
  const m = I.store.id; for (const r of (await sheet(m, m)).rows) {
    const h = (await must(m, 'GET', `/worksheet/${m}/person/${r.id}`)).history; assert.equal(h[0].basic, r.salary); assert.equal(h[0].from, r.lastIncreaseDate); assert.equal(h.at(-1).action, 'HIRE'); if (h.length > 1) assert.equal(h.at(-1).from, r.hireDate); assert.equal(h.at(-1).pct, null);
    for (let i = 1; i < h.length; i++) assert.ok(h[i].from < h[i - 1].from && h[i].basic < h[i - 1].basic);
  }
  await code(403, I.store.id, 'GET', `/worksheet/${I.mgr.id}/person/${I.store.id}`);
});

test('everything here survives a forced stop, and reset clears it', { timeout: 60000 }, async (t) => {
  const a = await startServer(3431, SMALL); t.after(a.stop); const J = await ids(a.call), h = J.chro.id, m = J.store.id; await a.call(h, 'POST', '/cycle/transition', { to: 'planning' });
  const model = { rates: { 1: 0, 2: 1, 3: 2, 4: 3, 5: 4 } }; await a.call(m, 'POST', '/models', { name: 'A', model }); await a.call(m, 'POST', `/worksheet/${m}/comments`, { text: 'مرحبا', file: { name: 'n.txt', data: Buffer.from('سلام').toString('base64') } }); await a.call(h, 'POST', '/reminders', { ids: [m] });
  assert.equal((await a.call(m, 'POST', '/models', { name: 'B', model: {} })).status, 400); await a.kill();
  const b = await startServer(3431, { ...SMALL, COMPFLOW_DATA: a.data }); t.after(b.stop); assert.equal((await b.call(m, 'GET', '/models')).body.length, 1); const c = (await b.call(m, 'GET', `/worksheet/${m}/comments`)).body; assert.equal(c[0].text, 'مرحبا'); assert.equal((await b.call(m, 'GET', '/files/' + c[0].id)).body, 'سلام'); assert.equal((await b.call(m, 'GET', '/notices')).body.total, 1);
  await b.call(h, 'POST', '/reset'); assert.equal((await b.call(m, 'GET', `/worksheet/${m}/comments`)).body.length, 0); assert.equal((await b.call(m, 'GET', '/files/' + c[0].id)).status, 404);
});

test('calculation steps always end at the figures the worksheet uses', () => {
  const emps = generate(42, 2000).filter((e) => e.eligible), by = (x, k) => x.find((y) => y.k === k)?.r;
  for (const linked of [false, true]) emps.forEach((e, i) => {
    e.fx = FX[e.currency]; const input = { merit: (i % 90) / 10, ...(i % 4 ? {} : { promoTo: Math.min(9, e.grade + 1 + (i % 3)), promoPct: i % 12 }), ...(i % 5 ? {} : { lump: 123.4567 }) }, c = { cycle: { allowanceLinked: linked }, matrix: E.DEFAULT_MATRIX, gradeMid: (g) => GRADE_MID[g] };
    const r = E.computeRow(e, input, c), x = E.explainRow(e, input, c); assert.equal(by(x, 'merit') ?? 0, r.meritAmt); assert.equal(by(x, 'promo') ?? by(x, 'promoMin') ?? 0, r.promoAmt); assert.equal(by(x, 'basic') ?? e.salary, r.newSalary); assert.equal(by(x, 'allow') ?? 0, r.allowDelta); assert.equal(by(x, 'cost') ?? 0, r.cost); assert.equal(by(x, 'base') ?? r.costBase, r.costBase);
    const p = x.find((y) => y.k === 'promo'); if (p) assert.ok(Math.abs(E.roundAmt((p.after * p.pct) / 100, e.currency) - p.r) < 0.0101, 'the shown sum is right');
  });
});
