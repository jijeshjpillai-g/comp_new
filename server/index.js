import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as svc from './service.js';
import * as team from './team.js';
import * as calibration from './calibration.js';
import * as equity from './equity.js';
import * as market from './market.js';
import * as plans from './plans.js';
import * as offcycle from './offcycle.js';
import * as letters from './letters.js';
import * as setup from './setup.js';
import * as odd from './unusual.js';
import * as assistant from './assistant.js';
import { HttpError } from './errors.js';
import * as store from './store.js';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain' };
store.load();

// Demo auth: X-User header carries an employee id. Production: validate an OIDC token from Oracle IAM / IDCS
// (same SSO as Fusion) and map the `sub`/person number to the employee id here.
function authUser(req) {
  if (process.env.AUTH_MODE === 'oidc') throw new HttpError(501, 'AUTH_MODE=oidc requires a configured token verifier (see docs/ARCHITECTURE.md)');
  const id = req.headers['x-user'];   // header only: identities must not travel in URLs (logs, referers)
  const u = id && svc.userOf(String(id));
  if (!u) throw new HttpError(401, 'Unknown user');
  const other = req.headers['x-acting-for'];
  return other ? team.actAs(u, String(other)) : u;
}

const SEC = {
  'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
};
const MAX_BODY = 256 * 1024;
const RATE = Number(process.env.RATE_LIMIT_PER_MIN || 600), hits = new Map();
function rateOk(key, mult = 1) {
  const now = Date.now(), w = hits.get(key) || [];
  const recent = w.filter((t) => now - t < 60_000); recent.push(now); hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < 60_000)) hits.delete(k);
  return recent.length <= RATE * mult;
}
const routes = [];
/** `slow` handlers wait for Fusion. They save as they go; everything else that changes data is one transaction. */
const on = (method, pattern, fn, slow = false, maxBody = MAX_BODY) => routes.push({ slow, maxBody, method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });

on('GET', '/api/users', () => svc.users());
on('GET', '/api/me', (c) => team.me(c.u));
on('GET', '/api/worksheet/:id', (c) => svc.getSheet(c.p.id, c.u));
on('PUT', '/api/worksheet/:id/:emp', (c) => svc.setInput(c.p.id, c.p.emp, c.body, c.u));
on('POST', '/api/worksheet/:id/apply-guidelines', (c) => svc.applyGuidelines(c.p.id, c.body, c.u));
on('POST', '/api/worksheet/:id/clear', (c) => svc.clearInputs(c.p.id, c.u));
on('GET', '/api/worksheet/:id/check', (c) => svc.checkSheet(c.p.id, c.u));
on('POST', '/api/worksheet/:id/submit', (c) => svc.submit(c.p.id, c.u));
on('POST', '/api/nodes/:id/approve', (c) => svc.approve(c.p.id, c.u, c.body));
on('POST', '/api/nodes/:id/return', (c) => svc.sendBack(c.p.id, c.body.comment, c.u));
on('POST', '/api/nodes/:id/reopen-subtree', (c) => svc.reopenSubtree(c.p.id, c.body.comment, c.u));
on('GET', '/api/worksheet/:id/person/:emp', (c) => team.person(c.p.id, c.p.emp, c.u), true);
on('POST', '/api/worksheet/:id/import', (c) => team.importRows(c.p.id, c.body, c.u));
on('POST', '/api/worksheet/:id/model', (c) => team.applyModel(c.p.id, c.body, c.u));
on('GET', '/api/worksheet/:id/comments', (c) => team.comments(c.p.id, c.u));
on('POST', '/api/worksheet/:id/comments', (c) => team.addComment(c.p.id, c.body, c.u), false, 3 * 1024 * 1024);
on('GET', '/api/files/:id', (c) => team.file(c.p.id, c.u));
on('GET', '/api/models', (c) => team.models(c.u));
on('POST', '/api/models', (c) => team.saveModel(c.body, c.u));
on('DELETE', '/api/models/:id', (c) => team.deleteModel(c.p.id, c.u));
on('POST', '/api/approvals/approve', (c) => team.approveMany(c.body, c.u));
on('GET', '/api/delegations', (c) => team.delegations(c.u));
on('GET', '/api/delegates', (c) => team.findDelegates(c.q.q, c.u));
on('POST', '/api/delegations', (c) => team.delegate(c.body, c.u));
on('DELETE', '/api/delegations/:id', (c) => team.endDelegation(c.p.id, c.u));
on('GET', '/api/notices', (c) => team.notices(c.u));
on('POST', '/api/notices/:id/read', (c) => team.readNotice(c.p.id, c.u));
on('POST', '/api/reminders', (c) => team.remind(c.body, c.u));
on('GET', '/api/calibration', (c) => calibration.list(c.u));
on('GET', '/api/calibration/orgs', (c) => calibration.orgs(c.q, c.u));
on('POST', '/api/calibration', (c) => calibration.create(c.body, c.u));
on('GET', '/api/calibration/:id', (c) => calibration.session(c.p.id, c.u));
on('POST', '/api/calibration/:id/move', (c) => calibration.move(c.p.id, c.body, c.u));
on('POST', '/api/calibration/:id/close', (c) => calibration.close(c.p.id, c.body, c.u));
on('GET', '/api/equity', (c) => equity.view(c.q, c.u));
on('POST', '/api/equity/fix', (c) => equity.fix(c.body, c.u));
on('POST', '/api/equity/clear', (c) => equity.clear(c.body, c.u));
on('GET', '/api/market', (c) => market.view(c.u));
on('POST', '/api/market/import', (c) => market.importSurvey(c.body, c.u), false, 1024 * 1024);
on('POST', '/api/ranges', (c) => market.ranges(c.body, c.u));
on('GET', '/api/rewards', (c) => plans.view(c.u));
on('GET', '/api/rewards/people', (c) => plans.find(c.q.q, c.u));
on('POST', '/api/rewards/plans', (c) => plans.savePlan(c.body, c.u));
on('DELETE', '/api/rewards/plans/:id', (c) => plans.dropPlan(c.p.id, c.u));
on('POST', '/api/rewards/samples', (c) => plans.starters(c.u));
on('POST', '/api/rewards/events', (c) => plans.addEvent(c.body, c.u));
on('DELETE', '/api/rewards/events/:id', (c) => plans.dropEvent(c.p.id, c.u));
on('POST', '/api/rewards/awards', (c) => plans.importAwards(c.body, c.u), false, 5 * 1024 * 1024);
on('GET', '/api/rewards/awards', (c) => plans.awardsFile(c.u));
on('GET', '/api/offcycle', (c) => offcycle.list(c.u));
on('GET', '/api/offcycle/people', (c) => offcycle.people(c.q.q, c.u));
on('GET', '/api/offcycle/file', (c) => offcycle.file(String(c.q.name || ''), c.u));
on('POST', '/api/offcycle', (c) => offcycle.request(c.body, c.u));
on('POST', '/api/offcycle/:id/decide', (c) => offcycle.decide(c.p.id, c.body, c.u));
on('DELETE', '/api/offcycle/:id', (c) => offcycle.withdraw(c.p.id, c.u));
on('GET', '/api/statement/:id', (c) => letters.statement(c.p.id, c.u));
on('GET', '/api/letters/:id', (c) => letters.team(c.p.id, c.u));
on('POST', '/api/letters/release', (c) => letters.release(c.body, c.u));
on('GET', '/api/approval-rules', (c) => setup.approvalSetup(c.u));
on('POST', '/api/approval-rules/preview', (c) => setup.previewApprovals(c.body, c.u));
on('GET', '/api/eligibility', (c) => setup.eligibility(c.u));
on('POST', '/api/eligibility', (c) => setup.setEligibility(c.body, c.u));
on('GET', '/api/unusual', (c) => odd.unusual(c.q, c.u));
on('GET', '/api/worksheet/:id/draft/:emp', (c) => odd.draft(c.p.id, c.p.emp, c.q.lang, c.u));
on('GET', '/api/ask', (c) => assistant.start(c.u, c.q.page));
on('POST', '/api/ask', (c) => assistant.ask(c.body, c.u));   // POST keeps questions out of addresses and logs; nothing is saved
on('GET', '/api/budget/:id', (c) => svc.budgetView(c.p.id, c.u));
on('PUT', '/api/budget/:id', (c) => svc.setBudget(c.p.id, c.body.children || {}, c.u, c.body.was));
on('POST', '/api/pool', (c) => svc.setPool(c.body, c.u));
on('GET', '/api/tree/:id', (c) => svc.orgTree(c.p.id, c.u, 3));
on('GET', '/api/dashboard/:id', (c) => svc.dashboard(c.p.id, c.u));
on('GET', '/api/scenario', (c) => svc.scenario(c.q, c.u));
on('GET', '/api/cycle', () => { const s = store.load(); return { ...s.cycle }; });
on('PUT', '/api/cycle', (c) => svc.updateCycle(c.body, c.u));
on('POST', '/api/cycle/transition', (c) => svc.transition(c.body.to, c.u, { reopen: c.body.reopen }));
on('POST', '/api/cycle/signoff', (c) => svc.signOff(c.u));
on('GET', '/api/exceptions', (c) => svc.exceptions(c.u));
on('GET', '/api/progress', (c) => svc.progress(c.u, c.q));
on('GET', '/api/approvals', (c) => svc.approvals(c.u));
on('GET', '/api/audit', (c) => svc.auditLog(c.u));
on('GET', '/api/fusion', (c) => svc.fusionStatus(c.u));
on('POST', '/api/fusion/pull', (c) => svc.pull(c.u), true);
on('POST', '/api/fusion/push', (c) => svc.publish(c.u, c.body), true);
on('GET', '/api/fusion/hdl', (c) => ({ raw: svc.hdl(c.u, c.q.file || 'Salary.dat', c.q.legislation) }));
on('POST', '/api/reset', (c) => svc.resetAll(c.u), true);

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SEC }); res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body)); };
  if (url.pathname.startsWith('/api/')) {
    try {
      const r = routes.find((x) => x.method === req.method && x.re.test(url.pathname));
      if (!r) return send(404, { error: 'Not found' });
      let body = {};
      const who = String(req.headers['x-user'] || '').slice(0, 64);
      if (!rateOk('u:' + who) || !rateOk('ip:' + req.socket.remoteAddress, 10)) { res.setHeader('Retry-After', '30'); return send(429, { error: 'Too many requests' }); }
      if (req.method !== 'GET') {
        const chunks = []; let size = 0;
        for await (const ch of req) { size += ch.length; if (size > r.maxBody) { res.setHeader('Connection', 'close'); res.once('finish', () => req.destroy()); return send(413, { error: 'Request body too large' }); } chunks.push(ch); }
        const raw = Buffer.concat(chunks).toString(); body = raw ? JSON.parse(raw) : {};
        if (body === null || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Body must be a JSON object');
      }
      const u = url.pathname === '/api/users' && process.env.AUTH_MODE !== 'oidc' ? null : authUser(req), run = () => r.fn({ u, p: url.pathname.match(r.re).groups || {}, q: Object.fromEntries(url.searchParams), body });
      const out = r.slow ? await run() : req.method === 'GET' ? run() : store.tx(run);
      if (url.pathname === '/api/fusion/hdl') return send(200, out.raw, 'text/plain');
      if (out?.download) { res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(out.download)}`); return send(200, out.content, 'application/octet-stream'); }
      return send(200, out);
    } catch (e) {
      if (e instanceof HttpError) return send(e.code, { error: e.message, details: e.details });
      if (e instanceof SyntaxError) return send(400, { error: 'Bad JSON' });
      console.error(e); return send(500, { error: 'Server error' });
    }
  }
  const file = path.join(WEB, url.pathname === '/' ? 'index.html' : path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
  if (!file.startsWith(WEB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, 'Not found', 'text/plain');
  send(200, fs.readFileSync(file), MIME[path.extname(file)] || 'application/octet-stream');
});
server.requestTimeout = 30_000; server.headersTimeout = 15_000; server.keepAliveTimeout = 5_000;
const PORT = process.env.PORT || 3000;
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE') throw e;
  console.error(`Port ${PORT} is already in use - CompFlow may already be running at http://localhost:${PORT}. Stop it, or set PORT to a different port.`);
  process.exit(1);
});
server.listen(PORT, () => console.log(`CompFlow running on http://localhost:${PORT}  (Fusion mode: ${process.env.FUSION_MODE || 'mock'})`));
