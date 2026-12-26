// Run the browser QA files side by side and add up the result.
import { spawn } from 'node:child_process';
const codes = await Promise.all(['ui', 'team', 'insight', 'rewards', 'assist'].map((f) => new Promise((res) => { let out = ''; const p = spawn(process.execPath, [`test/qa/${f}.mjs`], { stdio: ['ignore', 'pipe', 'pipe'] }); for (const s of [p.stdout, p.stderr]) s.on('data', (d) => (out += d)); p.on('exit', (c) => { console.log(`${f}: ${out.trim()}`); res(c); }); })));
process.exit(codes.some(Boolean) ? 1 : 0);
