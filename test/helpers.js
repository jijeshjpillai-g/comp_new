import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const inUse = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });

export async function startServer(port, env = {}) {
  if (await inUse(port)) throw new Error(`port ${port} already in use – refusing to test against a stale server`);
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cf-')), 'state.json');
  const proc = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), COMPFLOW_DATA: data, RATE_LIMIT_PER_MIN: '10000000', ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  const t0 = Date.now();
  await new Promise((res, rej) => { const late = setTimeout(() => rej(new Error('server start timeout')), 20000); proc.stdout.on('data', (d) => { if (String(d).includes('running')) { clearTimeout(late); res(); } }); proc.on('exit', (c) => { clearTimeout(late); rej(new Error('server exited ' + c)); }); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (user, method, p, body) => {
    const r = await fetch(base + '/api' + p, { method, headers: { 'X-User': user, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body) });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, body: j, headers: r.headers };
  };
  // A killed process has a signalCode and no exitCode (always so on Windows), so check both or a second stop() waits forever.
  const stop = () => new Promise((res) => { if (proc.exitCode !== null || proc.signalCode !== null) return res(); proc.once('exit', res); proc.kill(); });
  return { base, call, stop, data, startMs: Date.now() - t0 };
}
export const ids = async (call) => {
  const users = (await call('x', 'GET', '/users')).body;
  const by = (re) => users.find((u) => re.test(u.title));
  const mgrs = users.filter((u) => u.role === 'manager' && u.reports > 3);
  return { users, ceo: by(/Chief Executive/), cfo: by(/Chief Financial/), chro: by(/Chief People/), hrm: by(/Total Rewards/), board: users.find((u) => u.id === 'BOARD'),
    mgr: mgrs.find((u) => u.level === 7), area: users.find((u) => u.level === 6 && u.role === 'manager'), store: users.find((u) => u.level === 5 && u.role === 'manager') };
};
