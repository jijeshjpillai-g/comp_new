// Worked examples from docs/ASSISTANT_METHODS.md, then the same rules through the API with access checks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';
import { QUESTIONS, TASKS, may } from '../web/guide.js';
import { AR } from '../web/i18n.js';
import { findUnusual, extraSteps, approvalRules, leftOutBy, eligibilityRules, fullMonths } from '../server/rules-math.js';

let seq = 0;
const person = (o = {}) => { const { merit, lump = 0, note, promo = 0, ...e } = o, x = { id: 'P' + ++seq, name: 'Person ' + seq, eligible: true, perf: 3, salary: 100000, mid: 102000, fx: 1, country: 'AE', ...e }; return { e: x, input: { merit, note }, r: { merit: merit || 0, lump, promoAmt: promo, newSalary: x.salary * (1 + (merit || 0) / 100) + promo } }; };
const codes = (rows, mgr = null) => findUnusual([{ id: 'M', mgr, rows }]).map((x) => x.code);

test('example A: only the raise far from similar people stands out', () => {
  const rows = [2.8, 2.9, 3, 3, 3, 3.1, 3.1, 3.2, 6].map((merit) => person({ merit })), out = findUnusual([{ id: 'M', mgr: null, rows }]);
  assert.deepEqual(out.map((x) => [x.code, x.empId, x.p.m, x.p.mid, x.p.n]), [['FAR', rows[8].e.id, 6, 3, 9]]);
  assert.deepEqual(codes([2.8, 2.9, 3, 3, 3, 3.1, 3.1, 3.2, 4.5].map((merit) => person({ merit }))), [], 'exactly at the limit is fine'); assert.deepEqual(codes([3, 3, 3, 3, 3.1, 3.1, 9].map((merit) => person({ merit }))), [], 'fewer than 8 people are not compared');
});
test('example B: a higher rating with a lower raise is shown once, against the largest difference', () => {
  const rows = [person({ perf: 5, merit: 2 }), person({ perf: 4, merit: 4.5 }), person({ perf: 3, merit: 3 })], out = findUnusual([{ id: 'M', mgr: null, rows }]);
  assert.deepEqual(out.map((x) => [x.code, x.empId, x.otherId]), [['ORDER', rows[0].e.id, rows[1].e.id]]);
  assert.deepEqual(codes([person({ perf: 5, merit: 2, salary: 80000 }), person({ perf: 4, merit: 4.5 })]), [], 'a different place in the range is not compared'); assert.deepEqual(codes([person({ perf: 5, merit: 2, promo: 5000 }), person({ perf: 4, merit: 4.5 })]), [], 'nor is a promotion');
});
test('example C and the other checks: payments, one raise for all, pay above the manager, copied notes', () => {
  assert.deepEqual(codes([person({ salary: 120000, mid: 120000, lump: 12000 })]), []); assert.deepEqual(codes([person({ salary: 120000, mid: 120000, lump: 12001 })]), ['LUMP']);
  assert.deepEqual(codes([5, 4, 3, 3, 3].map((perf) => person({ perf, merit: 3 }))), ['FLAT']); assert.deepEqual(codes([4, 4, 3, 3, 3].map((perf) => person({ perf, merit: 3 }))), [], 'two ratings are not enough');
  const boss = person({ salary: 103000 }); assert.deepEqual(codes([person({ merit: 4 })], boss), ['ABOVE_MANAGER']); assert.deepEqual(codes([person({ merit: 2 })], boss), []); assert.deepEqual(codes([person({ merit: 4, country: 'SA' })], boss), []); assert.deepEqual(codes([person({ salary: 104000, merit: 1 })], boss), [], 'already above before');
  assert.deepEqual(codes(Array.from({ length: 5 }, (_, i) => person({ note: i ? 'Strong  Year' : 'strong year ' }))), ['SAME_NOTE']); assert.deepEqual(codes([person({ merit: 9, eligible: false, lump: 99999 })]), []);
});
test('examples D and F: approval steps and full months', () => {
  const rules = approvalRules([{ when: 'over', need: 'hr' }, { when: 'promotions', value: 2, need: 'above' }, { when: 'spend', value: 100000, need: 'hr' }], ['Retail']);
  assert.deepEqual(extraSteps(rules, { over: true, promotions: 2, spend: 150000, flags: 0, raise: 0, division: 'Retail' }), ['above', 'hr']); assert.deepEqual(extraSteps(rules, { over: false, promotions: 1, spend: 100000, flags: 0, raise: 0 }), []); assert.deepEqual(extraSteps(undefined, {}), []);
  assert.deepEqual(extraSteps(approvalRules([{ when: 'always', need: 'exec', division: 'Retail' }], ['Retail']), { division: 'HQ' }), []);
  assert.equal(fullMonths('2026-07-01', '2027-01-01'), 6); assert.equal(fullMonths('2026-07-02', '2027-01-01'), 5); assert.equal(fullMonths('2026-07-15', '2027-01-01'), 5);
  const o = { grades: [1, 2], countries: ['AE'], families: ['Retail'], divisions: ['HQ'] }, r = eligibilityRules([{ kind: 'hired', value: 6 }, { kind: 'grade', list: ['2'], reason: ' Own plan ' }], o), e = { hireDate: '2026-07-02', grade: 2 };
  assert.equal(leftOutBy(r, e, '2027-01-01').reason, 'Hired too recently'); assert.equal(leftOutBy(r, { ...e, hireDate: '2026-07-01' }, '2027-01-01').reason, 'Own plan'); assert.equal(leftOutBy(r, { hireDate: '2020-01-01', grade: 1 }, '2027-01-01'), null);
  for (const bad of [[{ kind: 'grade', list: [] }], [{ kind: 'grade', list: [9] }], [{ kind: 'hired', value: 0 }], [{ kind: '__proto__' }], [null], 'x', [{ kind: 'rating', value: 5 }]]) assert.throws(() => eligibilityRules(bad, o)); for (const bad of [[{ when: 'spend', need: 'hr' }], [{ when: 'x', need: 'hr' }], [{ when: 'over', need: 'board' }], Array(11).fill({ when: 'over', need: 'hr' })]) assert.throws(() => approvalRules(bad, []));
});

let s, I, hr, call; const must = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a.slice(1, 3).join(' ')} ${JSON.stringify(r.body).slice(0, 300)}`); return r.body; }, sheet = (id, u = hr) => must(u, 'GET', '/worksheet/' + id), status = async (...a) => (await call(...a)).status;
const plan = async (id) => { const g = await must(id, 'POST', `/worksheet/${id}/apply-guidelines`, {}); for (const r of g.rows) if (r.flags.some((f) => f.needsNote)) await must(id, 'PUT', `/worksheet/${id}/${r.id}`, { note: 'Documented business reason' }); }, ask = (u, q) => must(u, 'POST', '/ask', { q });
const setRules = async (approvalRules_) => must(hr, 'PUT', '/cycle', { approvalRules: approvalRules_ });
/** Submit and approve every team below this one. */
const below = async (id, by) => { for (const c of (await sheet(id, by)).rows.filter((r) => r.isManager)) { if ((await sheet(c.id, by)).status === 'approved') continue; await below(c.id, by); await plan(c.id); await must(c.id, 'POST', `/worksheet/${c.id}/submit`); await must(by, 'POST', `/nodes/${c.id}/approve`); } };
test.before(async () => { s = await startServer(3460, { COMPFLOW_EMPLOYEES: '3000' }); call = s.call; I = await ids(call); hr = I.chro.id; await must(hr, 'POST', '/cycle/transition', { to: 'planning' }); }); test.after(() => s.stop());

test('approval route: each step needs a different person, in order, and the worksheet is approved only at the end', async () => {
  const m = I.store.id, up = (await sheet(m)).manager.managerId, chain = [up]; for (let x = up; (x = (await sheet(x)).manager.managerId);) chain.push(x); await setRules([{ when: 'always', need: 'hr' }, { when: 'always', need: 'above' }]);
  await plan(m); const sent = await must(m, 'POST', `/worksheet/${m}/submit`); assert.deepEqual(sent.route.map((x) => x.k), ['line', 'above', 'hr']);
  assert.equal(await status(m, 'POST', `/nodes/${m}/approve`), 403, 'never their own'); const r1 = await must(up, 'POST', `/nodes/${m}/approve`, { step: 'line' }); assert.deepEqual([r1.approved, r1.next], [false, 'above']); assert.equal((await sheet(m)).status, 'submitted');
  const again = await call(up, 'POST', `/nodes/${m}/approve`); assert.equal(again.status, 403); assert.match(again.body.error, /already approved/); assert.equal(await status(hr, 'POST', `/nodes/${m}/approve`), 403, 'HR waits for its turn');
  const seen = (await must(chain[1], 'GET', '/approvals')).items.find((x) => x.id === m); assert.ok(seen.canApprove); assert.equal(seen.step, 'above'); assert.equal((await call(chain[1], 'POST', `/nodes/${m}/approve`, { step: 'line' })).status, 409, 'a page opened before the last step is refused');
  await must(chain[1], 'POST', `/nodes/${m}/approve`, { step: 'above' }); const bulk = await must(I.hrm.id, 'POST', '/approvals/approve', { items: [{ id: m, step: 'hr' }] }); assert.deepEqual([bulk.approved, bulk.more], [1, 0]); const end = await sheet(m); assert.equal(end.status, 'approved'); assert.ok(end.route.every((x) => x.by));
});
test('returning a worksheet starts its approvals again, and rule changes affect later submissions only', async () => {
  const m = I.area.id; await setRules([]); await below(m, m);
  await setRules([{ when: 'always', need: 'exec' }]); await plan(m); await must(m, 'POST', `/worksheet/${m}/submit`); await must(hr, 'POST', `/nodes/${m}/approve`); await setRules([]); assert.equal((await sheet(m)).route.length, 2, 'the route stays as submitted');
  assert.equal(await status(I.cfo.id, 'POST', `/nodes/${m}/return`, { comment: 'Please check the figures' }), 200, 'whoever is asked to approve can also return it'); const w = await must(m, 'POST', `/worksheet/${m}/submit`); assert.equal(w.route, null); assert.equal((await must(hr, 'POST', `/nodes/${m}/approve`)).approved, true);
});
test('example E: the HR leader’s own worksheet cannot be stuck or approved by their own staff', async () => {
  const m = I.chro.id; await below(m, I.ceo.id);
  await setRules([{ when: 'always', need: 'hr' }]); await plan(m); await must(m, 'POST', `/worksheet/${m}/submit`); await must(I.ceo.id, 'POST', `/nodes/${m}/approve`); for (const u of [m, I.hrm.id, I.ceo.id, 'BOARD']) assert.equal(await status(u, 'POST', `/nodes/${m}/approve`), 403, u); assert.equal((await must(I.cfo.id, 'POST', `/nodes/${m}/approve`)).approved, true); await setRules([]);
});
test('eligibility: preview changes nothing, applying clears entries and reopens worksheets, and nobody changes their own', async () => {
  const before = await must(hr, 'GET', '/eligibility'); assert.equal(before.rules, null); const T = I.store.id, team = await sheet(T), who = team.rows.find((r) => r.eligible && !r.isManager); assert.equal(team.status, 'approved');
  const rules = [{ kind: 'hired', value: 6 }, { kind: 'grade', list: [who.grade], reason: 'On a separate plan' }], p = await must(hr, 'POST', '/eligibility', { rules }); assert.ok(p.off > 0 && p.entries >= 1 && p.reopened >= 1 && p.people.length); assert.deepEqual(await sheet(T), team); assert.equal((await must(hr, 'GET', '/eligibility')).rules, null);
  assert.equal(await status(hr, 'POST', '/eligibility', { rules, apply: true }), 409, 'a preview comes first'); assert.equal(await status(hr, 'POST', '/eligibility', { rules, apply: true, expect: { off: p.off + 1, on: p.on, entries: p.entries, reopened: p.reopened } }), 409);
  await must(hr, 'POST', '/eligibility', { rules, apply: true, expect: p }); const after = await sheet(T), now = after.rows.find((r) => r.id === who.id); assert.equal(after.status, 'in_progress'); assert.ok((await must(T, 'GET', '/notices')).items.some((x) => x.kind === 'eligibility')); assert.deepEqual([now.eligible, now.ineligibleReason, now.input.merit], [false, 'On a separate plan', undefined]);
  const view = await must(hr, 'GET', '/eligibility'); assert.equal(view.eligible, p.eligible); assert.equal(view.stale, 0); const all = await must(hr, 'GET', '/dashboard/' + I.ceo.id); assert.equal(all.kpi.headcount, p.eligible, 'every screen uses the new list'); assert.equal((await sheet(I.ceo.id)).manager.id, I.ceo.id);
  // HR's own grade
  const me = (await sheet(I.ceo.id, I.ceo.id)).rows.find((r) => r.id === hr), own = [{ kind: 'grade', list: [me.grade] }], q = await must(hr, 'POST', '/eligibility', { rules: own }); assert.equal(q.you, true); await must(hr, 'POST', '/eligibility', { rules: own, apply: true, expect: q }); assert.equal((await sheet(I.ceo.id, I.ceo.id)).rows.find((r) => r.id === hr).eligible, true); assert.equal((await must(hr, 'GET', '/eligibility')).stale, 1);
  assert.equal(await status(hr, 'POST', '/eligibility', { rules: [{ kind: 'grade', list: view.options.grades }] }), 400, 'at least someone takes part'); const none = await must(hr, 'POST', '/eligibility', { rules: [] }); await must(hr, 'POST', '/eligibility', { rules: [], apply: true, expect: none });
});
test('eligibility and leavers: leaving wins over the rules, and undoing it follows them', async () => {
  const who = (await sheet(I.store.id)).rows.find((r) => !r.isManager && r.eligible), out = async () => { const r = (await sheet(I.store.id)).rows.find((x) => x.id === who.id); return r.eligible || r.ineligibleReason; }, apply = async (rules) => { const p = await must(hr, 'POST', '/eligibility', { rules }); await must(hr, 'POST', '/eligibility', { rules, apply: true, expect: p }); };
  await must(hr, 'POST', '/rewards/events', { emp: who.id, kind: 'left', date: '2026-12-01', good: true }); await apply([{ kind: 'hired', value: 6 }]); assert.equal(await out(), 'Leaving the company'); await apply([{ kind: 'grade', list: [who.grade] }]); const ev = (await must(hr, 'GET', '/rewards')).events.find((x) => x.empId === who.id || x.id); await must(hr, 'DELETE', '/rewards/events/' + ev.id); assert.equal(await out(), 'Grade not included'); await apply([]); assert.equal(await out(), true);
});
test('drafted notes hold facts only, never gender or nationality, and follow access rules', async () => {
  const rows = (await sheet(I.mgr.id)).rows, r = rows.find((x) => x.eligible); for (const lang of ['en', 'ar']) { const { text } = await must(I.mgr.id, 'GET', `/worksheet/${I.mgr.id}/draft/${r.id}?lang=${lang}`); assert.ok(text.length > 40 && text.length <= 240, text); assert.ok(text.includes(String(r.perf))); assert.doesNotMatch(text, /national|expat|gender|\bshe\b|\bhe\b|undefined|NaN|مواطن|وافد/i); }
  assert.equal((await sheet(I.mgr.id)).rows.find((x) => x.id === r.id).input.note, r.input.note, 'nothing is saved'); assert.equal(await status(I.store.id, 'GET', `/worksheet/${I.mgr.id}/draft/${r.id}`), 403); const mine = await call(hr, 'GET', `/worksheet/${I.ceo.id}/draft/${hr}`); assert.equal(mine.status, 403); assert.equal(await status(hr, 'GET', `/worksheet/${I.mgr.id}/draft/${I.ceo.id}`), 404);
});
test('assistant: understands its own examples in both languages', async () => {
  for (const [k, { q }] of Object.entries(QUESTIONS)) for (const text of [q, AR[q]]) { const a = await ask(hr, text); assert.equal(a.topic, k, text); assert.ok(!a.ignored?.length && (a.say.length || a.screen)); }
  for (const [k, x] of Object.entries(TASKS)) for (const text of [x.q, AR[x.q]]) { const a = await ask(x.roles.includes('hr') ? hr : I.mgr.id, text); assert.equal(a.topic, 'how', text); if (k !== 'signoff') assert.equal(a.how, k, text); }
  assert.deepEqual((await ask(hr, 'top performers below midpoint')).filters.map((x) => x.v), ['4–5']); assert.equal((await ask(hr, 'What is a compa-ratio?')).say[0][0], 'term.compa'); assert.equal((await ask(hr, 'Tell me a joke')).topic, 'unknown'); assert.deepEqual((await ask(hr, 'What budget is left in Oman?')).ignored.map((x) => x.k), ['country'], 'it says when it leaves something out');
});
test('assistant: figures match the pages they come from', async () => {
  const d = await must(I.mgr.id, 'GET', '/dashboard/' + I.mgr.id), a = await ask(I.mgr.id, 'How much budget is left?'), num = (x) => Number(x.replace(/,/g, '')); assert.equal(num(a.say[0][1].budget), Math.round(d.kpi.budget)); assert.equal(num(a.say[0][1].projected), Math.round(d.kpi.projected));
  const prog = await must(hr, 'GET', '/progress'), st = await ask(hr, 'Who has not submitted yet?'); assert.equal(num(st.say[0][1].open), prog.filter((x) => !['submitted', 'approved'].includes(x.status)).length); assert.equal(num(st.say[0][1].all), prog.length); const n = await ask(hr, 'How many employees are there?'); assert.equal(num(n.say[0][1].n), 2998, 'everyone but the CEO and the person asking');
});
test('assistant: sees only what the asker may see, never their own pay, and never changes anything', async () => {
  const mine = await sheet(I.mgr.id, I.mgr.id), inside = mine.rows.find((r) => r.eligible), above = (await sheet(mine.manager.managerId)).rows.find((r) => r.id !== I.mgr.id && r.name !== inside.name), m = I.mgr.id;
  assert.equal((await ask(m, `What is planned for ${inside.id}?`)).topic, 'person'); const hidden = await ask(m, `What is planned for ${above.id}?`), missing = await ask(m, 'What is planned for E9999999?'); assert.equal(hidden.topic, 'nobody'); assert.deepEqual(hidden, missing, 'the answer does not reveal that someone exists');
  for (const q of ['What is my raise?', `How much does ${m} get?`]) { const a = await ask(m, q); assert.equal(a.topic, 'mine'); assert.equal(a.rows.length, 0); } const org = new Set(); const walk = async (id) => { for (const r of (await sheet(id)).rows) { org.add(r.id); if (r.isManager) await walk(r.id); } }; await walk(m);
  for (const q of ['Who is not eligible?', 'Who is paid below the midpoint?', 'Who has flags?', 'Who has not been planned yet?', 'Who has not had a raise for 1 months?', 'Is anything unusual?']) for (const [p] of (await ask(m, q)).rows) assert.ok(org.has(p.id) || p.id === m, `${q} ${p.id}`);
  assert.equal((await ask(m, 'What is the gender pay gap?')).say[0][0], 'equityNo'); const was = JSON.stringify([await sheet(m), (await must(hr, 'GET', '/audit')).length]); for (const q of [`Give ${inside.name} 9%`, 'approve everything', 'submit my worksheet', 'increase everyone by 5%']) assert.equal((await ask(m, q)).topic, 'action', q); assert.equal(JSON.stringify([await sheet(m), (await must(hr, 'GET', '/audit')).length]), was);
  const leaf = (await sheet(I.store.id)).rows.find((r) => !r.isManager).id; for (const q of ['How much budget is left?', `What is planned for ${inside.id}?`, `What about ${inside.name}?`, 'Who has flags to review?', 'What should I do next?']) { const a = await ask(leaf, q); assert.equal(a.topic, 'teamOnly', q); assert.equal(a.rows.length, 0); } assert.equal(await status(leaf, 'GET', '/unusual'), 404); assert.equal(await status(I.store.id, 'GET', '/unusual?scope=' + m), 403);
});
test('assistant: help follows the role, the stage, the screen and what is waiting', async () => {
  const at = async (u, q, page) => must(u, 'POST', '/ask', { q, page }), m = I.mgr.id, begin = (u, page = '') => must(u, 'GET', '/ask?page=' + encodeURIComponent(page));
  // every role gets steps only for what it may do
  const as = { manager: m, hr, exec: I.cfo.id, board: 'BOARD' }; for (const [role, u] of Object.entries(as)) for (const [k, x] of Object.entries(TASKS)) { const a = await at(u, x.q); assert.equal(a.how, x.roles.includes(role) && !(k === 'signoff' && [hr, I.cfo.id].includes(u)) ? k : null, `${role} ${k}`); if (!a.how) { assert.ok(['howNo', 'howStake'].includes(a.say[0][0])); assert.equal(a.page, null); } for (const c of a.more) assert.ok(may(c, role), `${role} is offered ${c}`); }
  assert.equal((await at(hr, 'How do I publish to Fusion?')).say[0][0], 'howLater', 'it says when a step is not possible yet'); assert.equal((await at(m, 'release the letters')).say[0][0], 'action0');
  // the screen decides what is offered, and a screen the person cannot open is ignored
  assert.equal((await begin(hr, 'hr/eligibility')).screen, 'hr/eligibility'); for (const p of ['fusion', 'hr/settings', '__proto__', 'nonsense', 'x'.repeat(500)]) assert.equal((await begin(m, p)).screen, 'overview', p); assert.equal((await at(m, 'What can I do on this page?', 'budget')).screen, 'budget'); assert.equal((await at(m, 'open the Fusion page')).say[0][0], 'howNo');
  const leaf = (await sheet(I.store.id)).rows.find((r) => !r.isManager).id, l = await begin(leaf, 'mine'); assert.deepEqual([l.role, l.screen, l.todo], ['employee', 'mine', []]); assert.equal((await at(leaf, 'Where is my pay letter?')).how, 'myletter'); assert.equal((await at(leaf, 'How do I give someone a raise?')).how, null);
  // to-do list agrees with the screens
  const todo = (await begin(hr)).todo, n = (k) => todo.find((x) => x.k === k)?.n || 0, prog = await must(hr, 'GET', '/progress'), mine = await sheet(hr); assert.equal(n('chase'), prog.filter((x) => !['submitted', 'approved'].includes(x.status)).length); assert.equal(n('approve'), (await must(hr, 'GET', '/approvals')).items.filter((x) => x.canApprove && !x.waitingOn).length); if (!['submitted', 'approved'].includes(mine.status)) assert.equal(n('plan'), mine.rows.filter((r) => r.eligible && r.input.merit === undefined && !r.input.promoTo && !r.input.lump).length);
  // “this team” means the worksheet that is open, and only when the person may open it
  const d = await must(hr, 'GET', '/dashboard/' + m), here = await at(hr, 'How much budget does this team have left?', 'worksheet/' + m), num = (x) => Number(x.replace(/,/g, '')); assert.equal(num(here.say[0][1].budget), Math.round(d.kpi.budget)); assert.equal(here.filters[0].k, 'team');
  const above = (await sheet(m)).manager.managerId, own = await must(m, 'GET', '/dashboard/' + m), out = await at(m, 'How much budget does this team have left?', 'worksheet/' + above); assert.equal(num(out.say[0][1].budget), Math.round(own.kpi.budget)); assert.ok(!out.filters.length); assert.equal(await status(m, 'POST', '/ask', { q: 'help', page: { a: 1 } }), 200);
});
test('unusual entries reach only people who may see them, and never concern the viewer', async () => {
  const id = (await must(hr, 'GET', '/dashboard/' + I.ceo.id)).orgs.map((o) => o.id).find((x) => ![hr, I.cfo.id].includes(x)), rows = (await sheet(id)).rows.filter((r) => r.eligible), boss = (await sheet(I.ceo.id)).rows.find((r) => r.id === id); assert.ok(boss);
  const p = rows.find((r) => r.currency === boss.currency && r.salary < boss.salary); await must(hr, 'PUT', `/worksheet/${id}/${p.id}`, { merit: 100, lump: Math.ceil(p.salary / 5) }); const see = async (u) => (await must(u, 'GET', '/unusual?scope=' + id)).items.filter((x) => x.emp?.id === p.id).map((x) => x.code); assert.ok((await see(hr)).includes('LUMP'));
  await must(hr, 'PUT', `/worksheet/${id}/${p.id}`, { merit: 100, promoTo: 8, promoPct: 50 }); const wide = await see(hr); if (p.salary * 3 > boss.salary) assert.ok(wide.includes('ABOVE_MANAGER')); assert.ok(!(await see(id)).includes('ABOVE_MANAGER'), 'a manager, or their stand-in, is not told about the manager’s pay'); assert.ok(!(await see(p.id).catch(() => [])).length);
});
