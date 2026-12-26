// Phase 4: calibration sessions, pay equity, market survey, pay ranges. Access, own pay, conflicts, money and restart.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, ids } from './helpers.js';

const boot = async (t, port) => { const env = { COMPFLOW_EMPLOYEES: '3000' }, s = await startServer(port, env); t.after(() => s.stop()); const I = await ids(s.call), hr = I.chro.id, call = async (u, m, p, b, want = 200) => { const r = await s.call(u, m, p, b); assert.equal(r.status, want, `${m} ${p} ${JSON.stringify(b)?.slice(0, 120)} -> ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`); return r.body; }; await call(hr, 'POST', '/cycle/transition', { to: 'planning' }); return { s, I, hr, call, env }; };
const sheet = (x, m, u = x.hr) => x.call(u, 'GET', '/worksheet/' + m);

test('calibration: proposals, conflicts, own rating, applying, and approval again', async (t) => {
  const x = await boot(t, 3440), { I, hr, call } = x, area = I.area.id, other = (await call(hr, 'GET', '/progress')).find((p) => p.level === 6 && p.id !== area).id;
  await call(I.store.id, 'POST', '/calibration', {}, 403); await call('BOARD', 'GET', '/calibration', undefined, 403); await call(area, 'GET', '/calibration/orgs?q=area', undefined, 403);
  const found = await call(hr, 'GET', `/calibration/orgs?q=${encodeURIComponent(I.area.name)}&minGrade=1&maxGrade=5`); assert.ok(found.find((o) => o.id === area).people >= 5);
  const make = { name: 'Area review', scope: area, minGrade: 1, maxGrade: 5 };
  for (const bad of [{ name: '' }, { scope: 'nope' }, { minGrade: 6 }, { minGrade: 9, maxGrade: 9 }, { target: { 1: 50, 2: 50, 3: 50, 4: 0, 5: 0 } }, { scope: I.ceo.id }]) assert.ok([400, 404].includes((await x.s.call(hr, 'POST', '/calibration', { ...make, ...bad })).status), JSON.stringify(bad));
  let c = await call(hr, 'POST', '/calibration', make); await call(hr, 'POST', '/calibration', { ...make, name: 'Overlap' }, 409);
  await call(other, 'GET', '/calibration/' + c.id, undefined, 404); await call(I.store.id, 'GET', '/calibration/' + c.id, undefined, 404); assert.equal((await call(other, 'GET', '/calibration')).sessions.length, 0);
  assert.equal((await call(area, 'GET', '/calibration')).sessions.length, 1);
  const who = c.rows.find((r) => r.perf === 3 && r.potential !== 'High' && r.grade < 5), mgr = (await call(hr, 'GET', '/progress')).find((p) => p.name === who.manager && p.level === 5).id, mv = { emp: who.id, perf: 4, potential: 'High', reason: 'Led two store openings', was: { perf: who.perf, potential: who.potential } };
  await call(I.ceo.id, 'POST', `/calibration/${c.id}/move`, { ...mv, reason: '' }, 400); await call(I.cfo.id, 'POST', `/calibration/${c.id}/move`, mv, 403); await call(area, 'POST', `/calibration/${c.id}/move`, { ...mv, emp: area }, 404); await call(area, 'POST', `/calibration/${c.id}/move`, { ...mv, perf: 6 }, 400); await call(area, 'POST', `/calibration/${c.id}/move`, { ...mv, potential: 'Huge' }, 400);
  c = await call(area, 'POST', `/calibration/${c.id}/move`, mv); assert.equal(c.rows.find((r) => r.id === who.id).perf, 4); assert.equal(c.after[3], c.before[3] + 1);
  assert.equal((await sheet(x, mgr)).rows.find((r) => r.id === who.id).perf, 3, 'nothing changes before closing');
  assert.match((await call(hr, 'POST', `/calibration/${c.id}/move`, { ...mv, perf: 5 }, 409)).error, new RegExp(I.area.name));
  // the manager submits; applying the new rating must send that worksheet back
  await call(mgr, 'POST', `/worksheet/${mgr}/apply-guidelines`, {}); for (const r of (await sheet(x, mgr)).rows) if (r.flags.some((f) => f.needsNote)) await call(mgr, 'PUT', `/worksheet/${mgr}/${r.id}`, { note: 'Agreed with HR' }); await call(mgr, 'POST', `/worksheet/${mgr}/submit`);
  await call(area, 'POST', `/calibration/${c.id}/close`, {}, 403); await call(hr, 'POST', `/calibration/${c.id}/close`, { changed: 0 }, 409); const done = await call(hr, 'POST', `/calibration/${c.id}/close`, { changed: 1 }); assert.equal(done.reopened, 1); assert.deepEqual(done.changes.map((r) => [r.id, r.perf, r.reason]), [[who.id, 4, 'Led two store openings']]);
  const s2 = await sheet(x, mgr), r2 = s2.rows.find((r) => r.id === who.id); assert.equal(s2.status, 'in_progress'); assert.equal(r2.perf, 4); assert.equal(r2.potential, 'High'); assert.notDeepEqual(r2.guideline.max, 0); assert.ok((await call(mgr, 'GET', '/notices')).items.some((n) => n.kind === 'ratings'));
  await call(area, 'POST', `/calibration/${c.id}/move`, mv, 409); await call(hr, 'POST', `/calibration/${c.id}/close`, {}, 409);
  // discarding changes nothing
  let d = await call(hr, 'POST', '/calibration', { ...make, name: 'Second' }); const p = d.rows[0]; await call(hr, 'POST', `/calibration/${d.id}/move`, { emp: p.id, perf: p.perf === 5 ? 4 : 5, potential: p.potential, reason: 'Try it' }); d = await call(hr, 'POST', `/calibration/${d.id}/close`, { apply: false }); assert.equal(d.applied, false); assert.deepEqual(d.before, d.after);
  // HR is in this one: not shown, cannot be changed by themselves, and cannot close it when it changes their own rating
  const mine = await call(hr, 'POST', '/calibration', { name: 'Leaders', scope: I.ceo.id, minGrade: 8, maxGrade: 8 }); assert.equal(mine.you, true); assert.ok(!mine.rows.some((r) => r.id === hr)); await call(hr, 'POST', `/calibration/${mine.id}/move`, { emp: hr, perf: 5, potential: 'High', reason: 'I am great' }, 403);
  const seen = (await call(I.ceo.id, 'GET', '/calibration/' + mine.id)).rows.find((r) => r.id === hr); await call(I.ceo.id, 'POST', `/calibration/${mine.id}/move`, { emp: hr, perf: seen.perf === 5 ? 4 : 5, potential: seen.potential, reason: 'Strong year' }); await call(hr, 'POST', `/calibration/${mine.id}/close`, {}, 403);
  // ratings survive a restart
  await x.s.kill(); const again = await startServer(3440, { ...x.env, COMPFLOW_DATA: x.s.data }); t.after(() => again.stop()); assert.equal((await again.call(hr, 'GET', '/worksheet/' + mgr)).body.rows.find((r) => r.id === who.id).perf, 4); assert.equal((await again.call(hr, 'GET', '/calibration')).body.sessions.length, 3);
});

test('pay equity: find, cost and fix a gap without touching the manager’s budget', async (t) => {
  const x = await boot(t, 3441), { I, hr, call } = x;
  for (const u of [I.store.id, I.area.id, I.mgr.id, 'BOARD']) await call(u, 'GET', '/equity', undefined, 403); for (const u of [I.store.id, I.cfo.id, 'BOARD']) for (const p of ['/equity/fix', '/equity/clear']) await call(u, 'POST', p, { groups: ['x'] }, 403);
  await call(hr, 'GET', '/equity?dim=age', undefined, 400); await call(hr, 'GET', '/equity?scope=nope', undefined, 404);
  const v = await call(hr, 'GET', '/equity'), few = v.groups.find((g) => g.status === 'few'); assert.ok(v.today.adjusted.gap < -2 && v.today.adjusted.gap > -4, 'the sample data is built with a gap of about 3 points'); assert.equal(few.gap, null, 'small groups show no figure');
  assert.equal((await call(I.cfo.id, 'GET', '/equity')).groups.length, v.groups.length); await call(hr, 'POST', '/equity/fix', { groups: [few.key] }, 400); await call(hr, 'POST', '/equity/fix', { groups: ['__proto__'] }, 404);
  const g = v.groups.find((q) => q.status === 'gap' && q.gap < 0 && q.gap > -5), body = { groups: [g.key], cap: 10 }, p = await call(hr, 'POST', '/equity/fix', body); assert.ok(p.total > 0 && p.cost > 0 && !p.over); assert.ok(Math.abs(p.groups[0].after) < Math.abs(g.gap)); assert.ok(p.groups[0].met, `gap ${g.gap} -> ${p.groups[0].after}`);
  const one = p.people.find((q) => q.pct > 0), mgrs = await call(hr, 'GET', '/progress'); let m, before; for (const q of mgrs.filter((z) => z.name === one.manager)) { const s = await sheet(x, q.id); if (s.rows.some((r) => r.id === one.id)) { m = q.id; before = s; } }
  assert.equal((await sheet(x, m)).equity.n, 0, 'a preview changes nothing'); await call(hr, 'POST', '/equity/fix', { ...body, apply: true, cost: p.cost + 5 }, 409);
  await call(m, 'POST', `/worksheet/${m}/apply-guidelines`, {}); for (const r of (await sheet(x, m)).rows) if (r.flags.some((f) => f.needsNote)) await call(m, 'PUT', `/worksheet/${m}/${r.id}`, { note: 'Agreed with HR' }); const mid = await call(m, 'POST', `/worksheet/${m}/submit`);
  const seen = await call(hr, 'POST', '/equity/fix', body); assert.equal(seen.reopen, 1); assert.deepEqual(await call(hr, 'POST', '/equity/fix', { ...body, apply: true, cost: seen.cost }), { people: p.total, cost: seen.cost, reopened: 1 }, 'the cost charged is exactly the cost confirmed'); assert.ok(Math.abs(seen.cost - p.cost) < 0.05, 'merit only moves it by rounding');
  const s = await sheet(x, m, m), r = s.rows.find((q) => q.id === one.id); assert.equal(s.status, 'in_progress'); assert.equal(r.input.equity, one.pct); assert.equal(r.result.equityAmt, one.amount); assert.equal(s.budget.directSpend, mid.budget.directSpend, 'the manager’s budget is untouched'); assert.equal(s.budget.org, before.budget.org);
  const w = await call(hr, 'GET', '/equity'); assert.ok(Math.abs(w.groups.find((q) => q.key === g.key).equity - p.cost) < 1); assert.ok(Math.abs(w.pool.cost - seen.cost) < 0.005); assert.equal((await call(hr, 'GET', '/dashboard/' + I.ceo.id)).equityAdj.n, p.total);
  // managers cannot set or remove it
  assert.equal((await call(m, 'PUT', `/worksheet/${m}/${one.id}`, { equity: 9, merit: 1 })).rows.find((q) => q.id === one.id).input.equity, one.pct); const cleared = await call(m, 'POST', `/worksheet/${m}/clear`); assert.equal(cleared.rows.find((q) => q.id === one.id).input.equity, one.pct); assert.equal(cleared.status, 'in_progress', 'a reopened worksheet stays open');
  let idle = 0; for (const q of mgrs.filter((z) => z.id !== m && p.people.some((o) => o.manager === z.name))) { const o = await sheet(x, q.id); if (o.equity.n) { idle++; assert.equal(o.status, 'not_started', 'HR’s adjustment alone is not planning'); } } assert.ok(idle > 0); assert.equal(cleared.rows.find((q) => q.id === one.id).flags.length, 0);
  // Fusion receives it
  assert.ok((await call(hr, 'GET', '/fusion')).counts.salary >= p.total);
  // too much money is refused; the whole request is undone
  const all = v.groups.filter((q) => ['gap', 'watch'].includes(q.status)).map((q) => q.key); await call(hr, 'PUT', '/cycle', { equityPoolPct: 0.001 }); const big = await call(hr, 'POST', '/equity/fix', { groups: all, target: 0, cap: 20 }); assert.equal(big.over, true); await call(hr, 'POST', '/equity/fix', { groups: all, target: 0, cap: 20, apply: true }, 422); assert.equal((await sheet(x, m)).equity.n, s.equity.n);
  await call(hr, 'POST', '/equity/clear', { groups: [g.key] }); assert.equal((await call(hr, 'GET', '/equity')).pool.n, 0);
});
test('pay equity: HR never raises their own pay', async (t) => {
  const x = await boot(t, 3442), { hr, call, I } = x, me = I.hrm.id; await call(hr, 'PUT', '/cycle', { equityPoolPct: 5 });
  for (const dim of ['gender', 'nationality']) { const keys = (await call(me, 'GET', '/equity?dim=' + dim)).groups.filter((g) => g.gap).map((g) => g.key), p = await call(me, 'POST', '/equity/fix', { dim, groups: keys, target: 0, cap: 20 }); assert.ok(!p.people.some((q) => q.id === me)); await call(me, 'POST', '/equity/fix', { dim, groups: keys, target: 0, cap: 20, apply: !p.over, cost: p.cost }); }
  const boss = (await call(hr, 'GET', '/progress')).filter((p) => p.level >= 7); for (const b of boss) { const r = (await sheet(x, b.id)).rows.find((q) => q.id === me); if (r) assert.equal(r.input.equity, undefined); }
});

test('market survey and ranges: checks, preview, apply, locks, promotion range and restart', async (t) => {
  const x = await boot(t, 3443), { I, hr, call } = x;
  for (const u of [I.store.id, I.cfo.id, I.ceo.id, 'BOARD']) { await call(u, 'GET', '/market', undefined, 403); await call(u, 'POST', '/market/import', {}, 403); await call(u, 'POST', '/ranges', {}, 403); }
  const v = await call(hr, 'GET', '/market'), g = v.groups.find((q) => q.country === 'AE' && q.family === 'Store Operations' && q.grade === 2), up = v.groups.find((q) => q.country === 'AE' && q.family === 'Store Operations' && q.grade === 3), row = (q, f = 1) => ({ family: q.family, country: q.country, grade: `G${q.grade}`, p25: q.mid * 0.9 * f, p50: q.mid * f, p75: q.mid * 1.1 * f }), base = { name: 'Gulf 2026', asOf: '2026-01-01', ageing: 4 };
  for (const [bad, re] of [[{ ...row(g), family: 'Magic' }, /family/], [{ ...row(g), country: 'France' }, /country/], [{ ...row(g), p25: 1e6 }, /decrease/], [{ ...row(g), p50: 'x' }, /number/], [{ ...row(g), grade: 12 }, /between/]]) { const r = await call(hr, 'POST', '/market/import', { ...base, rows: [bad] }); assert.match(r.errors[0].error, re); await call(hr, 'POST', '/market/import', { ...base, rows: [bad], apply: true }, 422); }
  assert.match((await call(hr, 'POST', '/market/import', { ...base, rows: [row(g), row(g)] })).errors[0].error, /twice/); assert.match((await call(hr, 'POST', '/market/import', { ...base, rows: [row(g, 1 / 12)] })).warnings[0].error, /yearly/); await call(hr, 'POST', '/market/import', { ...base, asOf: '2027-06-01', rows: [row(g)] }, 400); await call(hr, 'POST', '/market/import', { ...base, rows: [null] }, 400);
  const sum = await call(hr, 'POST', '/market/import', { ...base, rows: [row(g), row(up)], apply: true }); assert.equal(sum.matched, 2); assert.equal(sum.people, g.people + up.people);
  const w = await call(hr, 'GET', '/market'), g2 = w.groups.find((q) => q.key === g.key); assert.equal(g2.p50, Math.round(g.mid * 1.04)); assert.equal(w.survey.name, 'Gulf 2026');
  const sel = { country: 'AE', family: 'Store Operations', position: 100, spread: 25 }, p = await call(hr, 'POST', '/ranges', sel), n2 = p.rows.find((r) => r.key === g.key), n3 = p.rows.find((r) => r.key === up.key); assert.equal(n2.mid, Math.round(g2.p50 / 100) * 100); assert.equal(n2.min, Math.round(n2.mid * 0.75)); assert.deepEqual(p.problems, []);
  const twisted = await call(hr, 'POST', '/ranges', { ...sel, mids: { [g.key]: n3.mid + 1 } }); assert.ok(twisted.problems.some((q) => q.key === up.key)); await call(hr, 'POST', '/ranges', { ...sel, mids: { [g.key]: n3.mid + 1 }, apply: true }, 422); await call(hr, 'POST', '/ranges', { ...sel, spread: 99 }, 400); await call(hr, 'POST', '/ranges', { ...sel, cost: p.cost + 10, apply: true }, 409);
  await call(hr, 'POST', '/ranges', { ...sel, cost: p.cost, apply: true });
  const mgrs = (await call(hr, 'GET', '/progress')).filter((q) => q.level === 5); let m, e; for (const q of mgrs) { const s = await sheet(x, q.id); e = s.rows.find((r) => r.eligible && r.country === 'AE' && r.family === 'Store Operations' && r.grade === 2); if (e) { m = q.id; break; } }
  assert.deepEqual([e.min, e.mid, e.max], [n2.min, n2.mid, n2.max]); const promoted = (await call(m, 'PUT', `/worksheet/${m}/${e.id}`, { promoTo: 3, promoPct: 0, note: 'Ready for the next step' })).rows.find((r) => r.id === e.id); assert.deepEqual([promoted.result.newMin, promoted.result.newMid], [n3.min, n3.mid], 'a promotion uses the range built for the new grade');
  await call(m, 'POST', `/worksheet/${m}/apply-guidelines`, {}); for (const r of (await sheet(x, m)).rows) if (r.flags.some((f) => f.needsNote)) await call(m, 'PUT', `/worksheet/${m}/${r.id}`, { note: 'Agreed with HR' }); await call(m, 'POST', `/worksheet/${m}/submit`); assert.match((await call(hr, 'POST', '/ranges', sel)).locked, /1 worksheet/); await call(hr, 'POST', '/ranges', { ...sel, apply: true }, 409);
  await x.s.kill(); const again = await startServer(3443, { ...x.env, COMPFLOW_DATA: x.s.data }); t.after(() => again.stop()); const back = (await again.call(hr, 'GET', '/market')).body, b2 = back.groups.find((q) => q.key === g.key); assert.deepEqual([b2.mid, b2.custom, back.survey.name], [n2.mid, true, 'Gulf 2026']);
});
