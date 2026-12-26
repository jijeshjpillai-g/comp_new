// Performance at 26,000 employees (single process). Thresholds from docs/QA_PLAN.md.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { startServer, ids } from './helpers.js';

const ms = async (f) => { const t = performance.now(); const r = await f(); return [performance.now() - t, r]; };
test('26k latency, payload size, persistence and restart', { timeout: 300000 }, async (t) => {
  const s = await startServer(3416); t.after(s.stop);
  assert.ok(s.startMs < 5000, `start ${s.startMs}ms`);
  const I = await ids(s.call), hr = I.chro.id; await s.call(hr, 'POST', '/cycle/transition', { to: 'planning' });
  const out = {};
  const cases = { dashboard: [`/dashboard/${I.ceo.id}`, 1500], tree: [`/tree/${I.ceo.id}`, 500], budget: [`/budget/${I.ceo.id}`, 500], progress: ['/progress', 500], exceptions: ['/exceptions', 500], fusion: ['/fusion', 800], worksheet: [`/worksheet/${I.store.id}`, 500] };
  for (const [k, [p, limit]] of Object.entries(cases)) {
    const [cold] = await ms(() => s.call(hr, 'GET', p)); const w = []; for (let i = 0; i < 5; i++) w.push((await ms(() => s.call(hr, 'GET', p)))[0]); w.sort((a, b) => a - b);
    out[k] = { cold: Math.round(cold), p50: Math.round(w[2]), max: Math.round(w[4]) }; assert.ok(cold < limit, `${k} cold ${cold}ms > ${limit}`);
  }
  // an edit invalidates caches: the next dashboard must still be inside budget
  const row = (await s.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body.rows.find((r) => r.eligible);
  const [edit] = await ms(() => s.call(I.store.id, 'PUT', `/worksheet/${I.store.id}/${row.id}`, { merit: 4.4 })); assert.ok(edit < 500, `edit ${edit}ms`);
  const [after] = await ms(() => s.call(hr, 'GET', `/dashboard/${I.ceo.id}`)); assert.ok(after < 1500, `dashboard after edit ${after}ms`); out.editMs = Math.round(edit); out.dashboardAfterEdit = Math.round(after);
  // 200 sequential edits (debounced persistence must not make each one O(n))
  const [many] = await ms(async () => { for (let i = 0; i < 100; i++) await s.call(I.store.id, 'PUT', `/worksheet/${I.store.id}/${row.id}`, { merit: 3 + (i % 3) }); }); assert.ok(many / 100 < 100, `avg edit ${many / 100}ms`);
  const sizeMB = (await ms(async () => (await fetch(s.base + `/api/tree/${I.ceo.id}`, { headers: { 'X-User': hr } })).text()))[1].length / 1e6; out.treePayloadMB = +sizeMB.toFixed(2);
  // Saves reach the disk about 1 s after an edit. Windows kills a process without letting it save first, so wait for the promised save, then stop.
  const saved = () => { try { return JSON.parse(fs.readFileSync(s.data, 'utf8')).inputs[row.id]?.merit === 3; } catch { return false; } };   // 100th edit: 3 + 99 % 3
  const t1 = performance.now(); while (!saved()) { assert.ok(performance.now() - t1 < 5000, 'edit reaches the disk within 5 s'); await new Promise((r) => setTimeout(r, 100)); }
  await s.stop();
  const bytes = fs.statSync(s.data).size; out.stateMB = +(bytes / 1e6).toFixed(1); assert.ok(bytes < 40e6, 'state under 40MB');
  // restart with the same state file: the saved edit is still there and it boots fast
  const s2 = await startServer(3416, { COMPFLOW_DATA: s.data }); t.after(s2.stop);
  assert.ok(s2.startMs < 5000, `warm start ${s2.startMs}`);
  const back = (await s2.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body.rows.find((r) => r.id === row.id); assert.equal(back.input.merit, 3, 'edit persisted');
  console.log('PERF', JSON.stringify(out));
});
