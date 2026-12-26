// Scale benchmark at 26,000 employees: in-process timings, memory and persisted size.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bench-')), 's.json'); process.env.COMPFLOW_DATA = file;
const mem = () => Math.round(process.memoryUsage().heapUsed / 1e6);
const t0 = performance.now();
const store = await import('../server/store.js'); const svc = await import('../server/service.js');
const s = store.load(); const buildMs = performance.now() - t0;
const hr = svc.users().find((u) => u.role === 'hr'), root = s.emps[0].id;
console.log(`employees ${s.emps.length} | build+load ${buildMs.toFixed(0)} ms | heap ${mem()} MB`);
const t = (n, f) => { const a = performance.now(); f(); const b = performance.now() - a; const c = performance.now(); f(); console.log(n.padEnd(12), `${b.toFixed(1)} ms cold`.padEnd(18), `${(performance.now() - c).toFixed(1)} ms warm`); };
t('dashboard', () => svc.dashboard(root, hr)); t('tree', () => svc.orgTree(root, hr)); t('progress', () => svc.progress(hr)); t('exceptions', () => svc.exceptions(hr)); t('budget', () => svc.budgetView(root, hr)); t('fusion', () => svc.fusionStatus(hr));
store.close(); const db = file.replace('.json', '.db'); console.log(`database ${(fs.statSync(db).size / 1e6).toFixed(1)} MB | heap ${mem()} MB | rss ${Math.round(process.memoryUsage().rss / 1e6)} MB`);
