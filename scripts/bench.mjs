// Scale benchmark: loads a ~4.8k-employee org in-process and times the hot read paths.
import { generate } from '../server/seed.js';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.COMPFLOW_DATA = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'bench-')), 's.json');
const store = await import('../server/store.js'); const svc = await import('../server/service.js');
const s = store.load();
const base = generate(); const emps = [];
for (let k = 0; k < 23; k++) for (const e of base) { const c = structuredClone(e); if (k) { c.id = e.id + '_' + k; c.managerId = e.managerId ? e.managerId + '_' + k : null; } if (k && !e.managerId) c.managerId = base[0].id; emps.push(c); }
store.replaceEmployees(emps);
const t = (n, f) => { const a = performance.now(); f(); console.log(n.padEnd(12), (performance.now() - a).toFixed(1) + ' ms'); };
const hr = svc.users().find((u) => u.role === 'hr'); const root = svc.userOf(emps[0].id);
console.log('employees', emps.length);
t('dashboard', () => svc.dashboard(root.scope, hr));
t('tree', () => svc.orgTree(root.scope, hr));
t('progress', () => svc.progress(hr));
t('exceptions', () => svc.exceptions(hr));
t('budget', () => svc.budgetView(root.scope, hr));
