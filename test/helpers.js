import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const inUse = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });

export async function startServer(port, env = {}) {
  if (await inUse(port)) throw new Error(`port ${port} already in use – refusing to test against a stale server`);
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cf-')), 'compflow.db');
  const proc = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: String(port), COMPFLOW_DATA: data, RATE_LIMIT_PER_MIN: '10000000', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  const t0 = Date.now();
  await new Promise((res, rej) => { const late = setTimeout(() => rej(new Error('server start timeout')), 20000); proc.stdout.on('data', (d) => { if (String(d).includes('running')) { clearTimeout(late); res(); } }); proc.on('exit', (c) => { clearTimeout(late); rej(new Error('server exited ' + c)); }); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (user, method, p, body, extra = {}) => {
    const r = await fetch(base + '/api' + p, { method, headers: { 'X-User': user, 'Content-Type': 'application/json', ...extra }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, body: j, headers: r.headers };
  };
  // A killed process has a signalCode and no exitCode (always so on Windows), so check both or a second stop() waits forever.
  const stop = () => new Promise((res) => { if (proc.exitCode !== null || proc.signalCode !== null) return res(); proc.once('exit', res); proc.kill(); });
  return { base, call, stop, kill: () => { proc.kill('SIGKILL'); return stop(); }, data: env.COMPFLOW_DATA || data, startMs: Date.now() - t0 };
}
/** Start a server that is expected to refuse, and return what it said. */
export const refused = (env, port = 3498) => new Promise((res) => {
  let text = ''; const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], { env: { ...process.env, PORT: String(port), ...env } });
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (text += d)); const late = setTimeout(() => p.kill(), 15000); p.on('exit', (code) => { clearTimeout(late); res({ code, text }); });
});
/** Plan, submit, approve and sign off everyone, leaving the cycle finalized. Uses the calls people make. */
export async function finalize(call, I) {
  const hr = I.chro.id, must = async (...a) => { const r = await call(...a); if (r.status !== 200) throw new Error(`${a.slice(1, 3).join(' ')} -> ${r.status} ${JSON.stringify(r.body)}`); return r.body; };
  await must(hr, 'POST', '/cycle/transition', { to: 'planning' });
  const mgrs = (await must(hr, 'GET', '/progress')).reverse();
  for (const m of mgrs) { const g = await must(m.id, 'POST', `/worksheet/${m.id}/apply-guidelines`, {}); for (const r of g.rows) if (r.flags.some((f) => f.needsNote)) await must(m.id, 'PUT', `/worksheet/${m.id}/${r.id}`, { note: 'Documented business justification' }); }
  return { mgrs, must, finish: async () => {
    for (const m of mgrs) await must(m.id, 'POST', `/worksheet/${m.id}/submit`);
    for (const to of ['calibration', 'approval']) await must(hr, 'POST', '/cycle/transition', { to });
    for (const m of mgrs) { let r; for (const u of m.id === I.ceo.id ? ['BOARD'] : [hr, I.ceo.id, I.hrm.id]) if ((r = await call(u, 'POST', `/nodes/${m.id}/approve`)).status === 200) break; if (r.status !== 200) throw new Error(`${m.id} ${JSON.stringify(r.body)}`); }
    await must('BOARD', 'POST', '/cycle/signoff'); await must(I.ceo.id, 'POST', '/cycle/signoff'); await must(hr, 'POST', '/cycle/transition', { to: 'finalized' });
  } };
}
export const ids = async (call) => {
  const users = (await call('x', 'GET', '/users')).body;
  const by = (re) => users.find((u) => re.test(u.title));
  const mgrs = users.filter((u) => u.role === 'manager' && u.reports > 3);
  return { users, ceo: by(/Chief Executive/), cfo: by(/Chief Financial/), chro: by(/Chief People/), hrm: by(/Total Rewards/), board: users.find((u) => u.id === 'BOARD'),
    mgr: mgrs.find((u) => u.level === 7), area: users.find((u) => u.level === 6 && u.role === 'manager'), store: users.find((u) => u.level === 5 && u.role === 'manager') };
};
