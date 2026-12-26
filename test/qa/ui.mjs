// Browser QA: persona × route × {en, ar} × {desktop, mobile}: renders, console clean, axe WCAG A/AA (desktop), no overflow (mobile), RTL, interactions, XSS.
import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { startServer, ids, finalize } from '../helpers.js';
const axeSrc = createRequire(import.meta.url)('axe-core').source;
const srv = await startServer(3499); const I = await ids(srv.call);
let pass = 0, fail = 0; const ok = (c, m) => { c ? pass++ : (fail++, console.log('FAIL', m)); };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', args: ['--no-sandbox'] }).catch(() => chromium.launch({ args: ['--no-sandbox'] }));
const personas = { hr: I.chro.id, exec: I.ceo.id, board: 'BOARD', manager: I.mgr.id, store: I.store.id };
await srv.call(I.chro.id, 'POST', '/cycle/transition', { to: 'planning' });
const routes = { hr: ['overview', 'hr', 'hr/progress', 'hr/exceptions', 'hr/settings', 'worksheet', 'budget', 'approvals', 'scenario', 'fusion', 'audit'], exec: ['overview', 'budget', 'approvals', 'scenario', 'hr'], board: ['overview', 'approvals', 'hr', 'audit'], manager: ['overview', 'worksheet', 'budget', 'approvals', 'scenario'], store: ['overview', 'worksheet', 'budget', 'approvals', 'scenario'] };
const combos = ['en', 'ar'].flatMap((lang) => Object.entries(personas).flatMap(([role, id]) => [false, true].map((mobile) => ({ lang, role, id, mobile }))));
const visit = async ({ lang, role, id, mobile }) => {
  const ctx = await browser.newContext({ viewport: mobile ? { width: 390, height: 800 } : { width: 1280, height: 900 } });
  const page = await ctx.newPage(); const errs = [];
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text())); page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${srv.base}/?as=${encodeURIComponent(id)}&lang=${lang}`);
  await page.waitForSelector('#nav a');
  ok(await page.evaluate(() => document.documentElement.dir) === (lang === 'ar' ? 'rtl' : 'ltr'), `${lang}/${role} html dir`);
  ok(await page.evaluate(() => document.documentElement.lang) === lang, `${lang}/${role} html lang`);
  for (const r of routes[role]) {
    await page.evaluate((h) => (location.hash = h), '#/' + r); await page.waitForFunction((x) => { const v = document.querySelector('#view'); return v.dataset.page === x && !v.hasAttribute('aria-busy'); }, r, { timeout: 15000 });
    const txt = await page.textContent('#view'); const tag = `${lang}/${role}/${r}${mobile ? ' (mobile)' : ''}`;
    ok(txt && !/Something went wrong|حدث خطأ|Failed to start/.test(txt), `${tag} renders: ${txt?.slice(0, 80)}`);
    if (lang === 'ar' && !['audit', 'fusion'].includes(r)) ok(/[\u0600-\u06FF]/.test(txt), `${tag} has Arabic text`);
    if (mobile) ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${tag} no horizontal overflow`);
    else { await page.evaluate(axeSrc); const res = await page.evaluate(() => axe.run({ runOnly: ['wcag2a', 'wcag2aa'] })); const bad = res.violations.filter((v) => ['serious', 'critical'].includes(v.impact)); ok(!bad.length, `${tag} axe: ${bad.map((v) => v.id + '×' + v.nodes.length).join(',')}`); }
  }
  ok(!errs.length, `${lang}/${role} console clean${mobile ? ' (mobile)' : ''}: ${errs.slice(0, 2)}`);
  await ctx.close();
};
await Promise.all(Array.from({ length: 5 }, async () => { for (let c; (c = combos.shift());) await visit(c); }));   // 5 browsers contexts at a time
// RTL layout: the sidebar sits on the right of the content, and the text direction follows
{
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  await page.goto(`${srv.base}/?as=${I.chro.id}&lang=ar`); await page.waitForSelector('#nav a');
  const x = await page.evaluate(() => ['#nav', '#main'].map((s) => document.querySelector(s).getBoundingClientRect().left));
  ok(x[0] > x[1], 'RTL: sidebar is to the right of the content');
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
// Worksheet UX: in-place save keeps focus, filters, details drawer, submit review; HR settings; approvals with return reason
{
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage(); const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(`${srv.base}/?as=${I.store.id}&lang=en#/worksheet`); await page.waitForSelector('input[data-k=merit]:not([disabled])');
  await page.click('.name'); ok((await page.textContent('dialog.drawer')).includes('Pay change'), 'employee drawer opens'); await page.evaluate(axeSrc);
  const ax = await page.evaluate(() => axe.run('dialog', { runOnly: ['wcag2a', 'wcag2aa'] })); ok(!ax.violations.some((v) => ['serious', 'critical'].includes(v.impact)), 'drawer axe: ' + ax.violations.map((v) => v.id));
  await page.keyboard.press('Escape'); ok(await page.waitForSelector('dialog', { state: 'detached', timeout: 2000 }).then(() => true, () => false), 'Escape closes the drawer');
  const m = page.locator('input[data-k=merit]'); await m.nth(1).fill('3'); await m.nth(1).press('Enter'); await page.keyboard.type('2.5'); await page.waitForTimeout(600);
  ok((await m.nth(2).inputValue()) === '2.5' && await m.nth(2).evaluate((e) => e === document.activeElement), 'saving one row does not disturb typing in the next');
  await m.nth(2).press('Tab'); await page.waitForTimeout(500);
  const sheet = (await srv.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body; ok(sheet.rows.some((r) => String(r.input.merit) === '2.5'), 'typed value reached the server');
  const n = await page.locator('tr[data-id]').count(); await page.fill('#ws-q', sheet.rows[0].name); ok(await page.locator('tr[data-id]').count() < n, 'search narrows the list'); await page.fill('#ws-q', '');
  await page.click('[data-act=ws-guide]'); await page.waitForTimeout(500);
  for (const r of (await srv.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body.rows.filter((x) => x.eligible)) await srv.call(I.store.id, 'PUT', `/worksheet/${I.store.id}/${r.id}`, { merit: Math.min(r.guideline.max, r.guideline.target), note: 'Reviewed with HR' });
  await page.reload(); await page.waitForSelector('[data-act=ws-submit]:not([disabled])'); await page.click('[data-act=ws-submit]'); await page.waitForSelector('dialog button[value=ok]'); await page.click('dialog button[value=ok]'); await page.waitForTimeout(700);
  ok(/submitted/.test(await page.textContent('#ws-sub')) && await m.first().isDisabled(), 'submit locks the worksheet');
  await page.goto(`${srv.base}/?as=${I.chro.id}#/approvals`); await page.waitForSelector(`[data-act=return][data-id="${I.store.id}"]`); await page.click(`[data-act=return][data-id="${I.store.id}"]`); await page.fill('dialog textarea', 'Please rebalance'); await page.click('dialog button[value=ok]'); await page.waitForTimeout(600);
  ok((await srv.call(I.store.id, 'GET', '/worksheet/' + I.store.id)).body.status === 'returned', 'return with a reason reaches the manager');
  await page.evaluate(() => (location.hash = '#/hr/settings')); await page.waitForSelector('[data-set=maxMeritPct]'); await page.fill('[data-set=maxMeritPct]', '9'); await page.click('[data-act=save-rules]'); await page.waitForTimeout(500);
  ok((await srv.call(I.chro.id, 'GET', '/cycle')).body.maxMeritPct === 9, 'policy rules save'); await page.fill('[data-mx="5,0,1"]', '99'); await page.click('[data-act=save-matrix]'); await page.waitForTimeout(500);
  ok(/min ≤ target ≤ max/.test(await page.textContent('#msg')), 'invalid matrix is explained');
  await page.evaluate(() => (location.hash = '#/scenario')); await page.waitForSelector('[data-scen=merit]'); const c0 = await page.textContent('#scen-out .kpi b'); await page.locator('[data-scen=merit]').fill('6'); await page.waitForTimeout(700); ok((await page.textContent('#scen-out .kpi b')) !== c0, 'scenario slider updates cost');
  { const c = await browser.newContext({ colorScheme: 'dark' }), p = await c.newPage(); await p.goto(srv.base); await p.waitForSelector('#nav a'); ok(await p.evaluate(() => getComputedStyle(document.body).backgroundColor) === 'rgb(255, 255, 255)', 'new visitors start in light mode even on a dark device'); await c.close(); }
  const mode = () => page.evaluate(() => [getComputedStyle(document.body).backgroundColor, document.querySelector('#theme [aria-pressed=true]').dataset.themeSet].join());
  await page.click('[data-theme-set=light]'); ok(await mode() === 'rgb(255, 255, 255),light', 'light mode is white and marked active');
  await page.click('[data-theme-set=dark]'); ok(await mode() === 'rgb(18, 20, 22),dark', 'dark mode is applied and marked active'); await page.reload(); await page.waitForSelector('#nav a'); ok(await mode() === 'rgb(18, 20, 22),dark', 'theme choice survives a reload'); await page.waitForTimeout(400);
  for (const r of ['overview', 'hr/settings', 'approvals', 'budget', 'worksheet']) { await page.evaluate((h) => (location.hash = '#/' + h), r); await page.waitForFunction((x) => document.querySelector('#view').dataset.page === x, r); await page.waitForTimeout(300); await page.evaluate(axeSrc); const a = await page.evaluate(() => axe.run({ runOnly: ['wcag2a', 'wcag2aa'] })); const bad = a.violations.filter((v) => ['serious', 'critical'].includes(v.impact)); ok(!bad.length, `dark ${r} axe: ${bad.map((v) => v.id + ' ' + v.nodes[0].html.slice(0, 90))}`); }
  ok(await page.evaluate(async () => { await document.fonts.ready; return [...document.fonts].some((f) => f.family === 'Raleway' && f.status === 'loaded'); }), 'brand font loads from this server');
  ok(!errs.length, 'no page errors: ' + errs);
}
// Two people on one worksheet: the other person's edit is kept and explained, and other cells refresh in place
{
  const m = I.area.id, url = `${srv.base}/?as=${m}&lang=en#/worksheet`, page = await (await browser.newContext()).newPage(), errs = []; page.on('pageerror', (e) => errs.push(String(e)));
  await page.goto(url); await page.waitForSelector('input[data-k=merit]:not([disabled])'); const f = page.locator('tr[data-id]:not(.off) input[data-k=merit]'), row = (i) => f.nth(i).evaluate((e) => e.closest('tr').dataset.id), [a, b] = [await row(0), await row(1)];
  for (const [id, v] of [[a, 4.2], [b, 3.7]]) await srv.call(I.chro.id, 'PUT', `/worksheet/${m}/${id}`, { merit: v });
  const enter = async (i, v) => { await f.nth(i).fill(v); await f.nth(i).press('Tab'); await page.waitForTimeout(500); };
  await enter(0, '5'); ok(/changed Merit % .* to 4\.2 .*not saved/.test(await page.textContent('#msg')) && await f.nth(0).inputValue() === '4.2', 'conflict is explained and their value is shown');
  ok(await f.nth(1).inputValue() === '3.7', 'other cells pick up their changes'); await enter(1, '3.9'); ok(/not saved/.test(await page.textContent('#msg')), 'the conflict message stays until its field is handled');
  await enter(0, '5'); await enter(0, '5.5'); const now = (await srv.call(m, 'GET', '/worksheet/' + m)).body.rows, val = (id) => now.find((r) => r.id === id).input.merit;
  ok(val(a) === 5.5 && val(b) === 3.9 && !(await page.textContent('#msg')).trim(), 'entering it again replaces it, and later edits of the same cell do not clash'); ok(!errs.length, 'conflict page errors: ' + errs);
}
// Fusion page through a stopped, a partly rejected and a complete load (small organisation, so the whole cycle can be run)
{
  const small = await startServer(3497, { COMPFLOW_EMPLOYEES: '2000' }), J = await ids(small.call); await (await finalize(small.call, J)).finish();
  const page = await (await browser.newContext({ viewport: { width: 1360, height: 900 } })).newPage(), errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (x) => x.type() === 'error' && errs.push(x.text()));
  await page.goto(`${small.base}/?as=${J.chro.id}&lang=en#/fusion`); await page.waitForSelector('[data-act=push]');
  const opts = async () => { await page.waitForTimeout(500); if (!(await page.isVisible('#lang'))) await page.click('#opts'); };
  const load = async (mode) => { await page.selectOption('#fx-sim', mode); await page.click('[data-act=push]'); await page.click('dialog button[value=ok]'); await page.waitForFunction(() => !document.querySelector('dialog') && /Accepted/.test(document.querySelector('#toast').textContent)); await page.waitForTimeout(600); await page.evaluate(() => (document.querySelector('#toast').textContent = '')); };
  const n = async (id) => Number((await page.textContent(id)).replace(/,/g, '')), axe = async (l) => { await page.evaluate(axeSrc); const v = (await page.evaluate(() => window.axe.run({ runOnly: ['wcag2a', 'wcag2aa'] }))).violations.filter((x) => ['serious', 'critical'].includes(x.impact)); ok(!v.length, `${l} axe: ${v.map((x) => x.id + ' ' + x.nodes[0].html.slice(0, 90))}`); };
  await load('interrupt'); ok(await n('#fx-ok') > 0 && await n('#fx-wait') > 0 && /nobody is paid twice/.test(await page.textContent('#view')), 'a stopped load shows what is left');
  await load('reject'); const bad = await n('#fx-bad'); ok(bad > 0 && await n('#fx-wait') === 0 && (await page.locator('tr:has(.flag.error)').count()) === bad, 'every rejected line is listed with a reason'); await axe('fusion rejected');
  if (process.env.SHOTS) for (const [name, lang, w, dark] of [['en', 'en', 1360, 0], ['ar-dark-mobile', 'ar', 390, 1]]) { await page.setViewportSize({ width: w, height: 900 }); await opts(); await page.selectOption('#lang', lang); await opts(); await page.click(`[data-theme-set=${dark ? 'dark' : 'light'}]`); await page.waitForTimeout(600); await page.screenshot({ path: `${process.env.SHOTS}/fusion-${name}.png`, fullPage: true }); }
  await page.setViewportSize({ width: 390, height: 800 }); await opts(); await page.selectOption('#lang', 'ar'); await page.waitForTimeout(500); ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fusion load fits a phone in Arabic'); await opts(); await page.click('[data-theme-set=dark]'); await axe('fusion dark ar');
  await page.setViewportSize({ width: 1360, height: 900 }); await page.selectOption('#lang', 'en'); await page.waitForTimeout(500); await load('accept');
  ok(await n('#fx-bad') === 0 && !(await page.$('[data-act=push]')) && (await small.call(J.chro.id, 'GET', '/cycle')).body.state === 'published', 'the last retry closes the cycle'); ok(!errs.length, 'fusion page errors: ' + errs.slice(0, 2)); await small.stop();
}
await browser.close(); await srv.stop();
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
