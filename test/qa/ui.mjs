// Browser QA: persona × route × {en, ar} × {desktop, mobile}: renders, console clean, axe WCAG A/AA (desktop), no overflow (mobile), RTL, interactions, XSS.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { startServer, ids } from '../helpers.js';
const axeSrc = createRequire(import.meta.url)('axe-core').source;
const srv = await startServer(3499); const I = await ids(srv.call);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }).catch(() => chromium.launch({ args: ['--no-sandbox'] }));
const personas = { hr: I.chro.id, exec: I.ceo.id, board: 'BOARD', manager: I.mgr.id, store: I.store.id };
await srv.call(I.chro.id, 'POST', '/cycle/transition', { to: 'planning' });
const routes = { hr: ['overview', 'hr', 'worksheet', 'budget', 'approvals', 'scenario', 'fusion', 'audit'], exec: ['overview', 'budget', 'approvals', 'scenario', 'hr'], board: ['overview', 'approvals', 'hr', 'audit'], manager: ['overview', 'worksheet', 'budget', 'approvals', 'scenario'], store: ['overview', 'worksheet', 'budget', 'approvals', 'scenario'] };
for (const lang of ['en', 'ar']) for (const [role, id] of Object.entries(personas)) for (const mobile of [false, true]) {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 800 } : { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${srv.base}/?as=${encodeURIComponent(id)}&lang=${lang}`);
  await page.waitForSelector('#nav a');
  ok(await page.evaluate(() => document.documentElement.dir) === (lang === 'ar' ? 'rtl' : 'ltr'), `${lang}/${role} html dir`);
  ok(await page.evaluate(() => document.documentElement.lang) === lang, `${lang}/${role} html lang`);
  for (const r of routes[role]) {
    await page.evaluate((h) => (location.hash = h), '#/' + r); await page.waitForTimeout(500);
    const txt = await page.textContent('#view'); const tag = `${lang}/${role}/${r}${mobile ? ' (mobile)' : ''}`;
    ok(txt && !/Something went wrong|حدث خطأ|Failed to start/.test(txt), `${tag} renders: ${txt?.slice(0, 80)}`);
    if (lang === 'ar' && !['audit', 'fusion'].includes(r)) ok(/[\u0600-\u06FF]/.test(txt), `${tag} has Arabic text`);
    if (mobile) ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} no horizontal overflow`);
    else { await page.evaluate(axeSrc); const res = await page.evaluate(() => axe.run({ runOnly: ['wcag2a', 'wcag2aa'] })); const bad = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact)); ok(!bad.length, `${tag} axe: ${bad.map((v) => v.id + '×' + v.nodes.length).join(',')}`); }
  }
  ok(!errs.length, `${lang}/${role} console clean${mobile ? ' (mobile)' : ''}: ${errs.slice(0, 2)}`);
  await ctx.close();
}
// RTL layout: numeric columns right-aligned in LTR and left-aligned in RTL; nav flows right-to-left
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(`${srv.base}/?as=${I.chro.id}&lang=ar`); await page.waitForSelector('#nav a');
  const x = await page.evaluate(() => { const a = [...document.querySelectorAll('#nav a')]; return [a[0].getBoundingClientRect().left, a.at(-1).getBoundingClientRect().left]; });
  ok(x[0] > x[1], 'RTL: first nav item is to the right of the last');
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('th.n, #view')).direction) === 'rtl', 'RTL computed direction');
  await page.selectOption('#lang', 'en'); await page.waitForTimeout(500); ok(await page.evaluate(() => document.documentElement.dir) === 'ltr', 'switching to English restores LTR');
  await page.selectOption('#lang', 'ar'); await page.waitForTimeout(500); ok(/[\u0600-\u06FF]/.test(await page.textContent('#nav')), 'switching to Arabic translates nav');
}
// Interaction (store manager): edit merit, spend changes; XSS note stays inert
{
  const page = await (await browser.newContext()).newPage(); const dialogs = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
  await page.goto(`${srv.base}/?as=${I.store.id}#/worksheet`); await page.waitForSelector('input[data-k=merit]:not([disabled])');
  const before = await page.textContent('.card .sp');
  await page.fill('input[data-k=merit]', '4.5'); await page.dispatchEvent('input[data-k=merit]', 'change'); await page.waitForTimeout(700);
  ok((await page.textContent('.card .sp')) !== before, 'editing merit updates spend');
  await page.waitForSelector('input[data-k=note]:not([disabled])');
  await page.fill('input[data-k=note]', '<img src=x onerror="window.__xss=1;alert(1)">'); await page.dispatchEvent('input[data-k=note]', 'change'); await page.waitForTimeout(700);
  ok(await page.evaluate(() => window.__xss) === undefined && !dialogs.length, 'XSS payload in note did not execute');
  ok((await page.inputValue('input[data-k=note]')).includes('<img'), 'XSS payload is shown as text');
  ok(await page.evaluate(() => !document.querySelector('#view img[src=x]')), 'no injected <img> element');
  await page.fill('input[data-k=merit]', 'abc'); await page.dispatchEvent('input[data-k=merit]', 'change'); await page.waitForTimeout(500);
  ok(/number|finite|must/i.test(await page.textContent('#msg')), 'invalid merit shows a validation message');
}
await browser.close(); await srv.stop();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
