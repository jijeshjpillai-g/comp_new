// Browser QA: every persona × route, console errors, axe WCAG A/AA, mobile overflow, basic interaction.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { startServer, ids } from '../helpers.js';
const axeSrc = createRequire(import.meta.url)('axe-core').source;
const srv = await startServer(3499); const I = await ids(srv.call);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }).catch(() => chromium.launch({ args: ['--no-sandbox'] }));
const personas = { hr: I.chro.id, exec: I.ceo.id, board: 'BOARD', manager: I.users.find((u) => u.role === 'manager' && u.reports > 3).id };
await srv.call(I.chro.id, 'POST', '/cycle/transition', { to: 'planning' });
const routes = { hr: ['overview', 'hr', 'worksheet', 'budget', 'approvals', 'scenario', 'fusion', 'audit'], exec: ['overview', 'budget', 'approvals', 'scenario', 'hr'], board: ['overview', 'approvals', 'hr', 'audit'], manager: ['overview', 'worksheet', 'budget', 'approvals', 'scenario'] };
for (const [role, id] of Object.entries(personas)) {
  for (const mobile of [false, true]) {
    const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 800 } : { width: 1280, height: 900 } });
    const page = await ctx.newPage(); const errs = [];
    page.on('console', (m) => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', (e) => errs.push(String(e)));
    await page.goto(`${srv.base}/?as=${encodeURIComponent(id)}`);
    for (const r of routes[role]) {
      await page.evaluate((h) => (location.hash = h), '#/' + r); await page.waitForTimeout(350);
      const txt = await page.textContent('#view');
      ok(txt && !/Something went wrong|Failed to start/.test(txt), `${role}/${r}${mobile ? ' (mobile)' : ''} renders`);
      if (mobile) ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${role}/${r} no horizontal overflow @390`);
      else {
        await page.evaluate(axeSrc); const res = await page.evaluate(() => axe.run({ runOnly: ['wcag2a', 'wcag2aa'] }));
        const bad = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact)); ok(!bad.length, `${role}/${r} axe: ${bad.map((v) => v.id).join(',')}`);
      }
    }
    ok(!errs.length, `${role} console clean${mobile ? ' (mobile)' : ''}: ${errs.slice(0, 2)}`);
    await ctx.close();
  }
}
// interaction: edit merit and see the meter figure change
{
  const page = await (await browser.newContext()).newPage(); await page.goto(`${srv.base}/?as=${personas.manager}#/worksheet`); await page.waitForSelector('input[data-k=merit]:not([disabled])');
  const before = await page.textContent('.card .sp'); await page.fill('input[data-k=merit]', '4.5'); await page.dispatchEvent('input[data-k=merit]', 'change'); await page.waitForTimeout(600);
  ok((await page.textContent('.card .sp')) !== before, 'editing merit updates spend');
}
await browser.close(); srv.stop();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
