import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const inUse = (port) => new Promise((res) => { const s = net.connect(port, '127.0.0.1'); s.on('connect', () => { s.destroy(); res(true); }); s.on('error', () => res(false)); });

export async function startServer(port, env = {}) {
  if (await inUse(port)) throw new Error(`port ${port} already in use – refusing to test against a stale server`);
  const data = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'cf-')), 'state.json');
  const proc = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(port), COMPFLOW_DATA: data, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((res, rej) => { proc.stdout.on('data', (d) => String(d).includes('running') && res()); proc.on('exit', (c) => rej(new Error('server exited ' + c))); setTimeout(() => rej(new Error('server start timeout')), 8000); });
  const base = `http://127.0.0.1:${port}`;
  const call = async (user, method, p, body, raw) => {
    const r = await fetch(base + '/api' + p, { method, headers: { 'X-User': user, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, body: j };
  };
  return { base, call, stop: () => proc.kill() };
}
export const ids = async (call) => {
  const users = (await call('x', 'GET', '/users')).body;
  const by = (re) => users.find((u) => re.test(u.title));
  return { users, ceo: by(/Chief Executive/), cfo: by(/Chief Financial/), chro: by(/Chief People/), hrm: by(/Total Rewards/), board: users.find((u) => u.id === 'BOARD') };
};
