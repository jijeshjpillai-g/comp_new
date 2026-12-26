// The assistant must know every screen, tab and action. When this test fails after a change, add the missing entry to web/guide.js
// (the assistant-keeper agent does this). Nothing here starts a server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MENU, MENU_STEPS, TABS, STEPS, USABLE, notYet, HR_TABS, QUESTIONS, TASKS, SCREENS, NO_GUIDE, ROLE_NAMES, offers, maySee, screenOf } from '../web/guide.js';
import { AR } from '../web/i18n.js';

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8').replace(/\r\n/g, '\n'), web = fs.readdirSync(new URL('../web', import.meta.url)).filter((f) => f.endsWith('.js') && !['guide.js', 'i18n.js', 'theme.js'].includes(f));
const roles = Object.keys(MENU), fix = 'Add it to web/guide.js: ';

test('every screen and HR tab is known to the assistant', () => {
  const pages = new Set(['worksheet']);   // set directly in app.js
  for (const f of web) { const body = read('web/' + f).match(/export const PAGES = \{\n([\s\S]*?)\n\};/)?.[1]; if (body) for (const m of body.matchAll(/^ {2}(?:async )?(\w+)(?:\(|:)/gm)) pages.add(m[1]); }
  assert.ok(pages.size >= 18, `found ${[...pages]}`); assert.deepEqual([...pages].filter((p) => !SCREENS[p]), [], fix + 'SCREENS');
  assert.deepEqual(HR_TABS.map(([k]) => (k === 'cycle' ? 'hr' : 'hr/' + k)).filter((k) => !SCREENS[k]), [], fix + 'SCREENS'); assert.deepEqual(Object.values(MENU).flat().map(([k]) => k).filter((k) => !SCREENS[k]), []);
  assert.deepEqual(Object.keys(SCREENS).filter((k) => !pages.has(k.split('/')[0])), [], 'screens that no longer exist');
  assert.match(read('web/app.js'), /MENU\[roleKey\(\)\]/, 'the menu comes from guide.js'); assert.match(read('web/pages.js'), /HR_TABS\.filter/, 'the HR tabs come from guide.js');
});
test('every role is offered something on every screen it can open', () => {
  for (const r of roles) for (const k of Object.keys(SCREENS)) if (maySee(k, r)) assert.ok(offers(k, r).length, `${k} offers nothing to ${r}`);
  for (const [k, s] of Object.entries(SCREENS)) for (const a of s.asks) assert.ok(QUESTIONS[a] || TASKS[a], `${k}: ${a} does not exist`);
  const used = new Set(Object.values(SCREENS).flatMap((s) => s.asks)); assert.deepEqual(Object.keys(TASKS).filter((k) => !used.has(k)), [], 'tasks no screen offers');
  assert.ok(!Object.keys(TASKS).some((k) => QUESTIONS[k]), 'a task and a question share a name');
});
test('the menu follows the review, and marks what cannot be used at each stage', () => {
  for (const r of roles) { const keys = MENU[r].map(([k]) => k); assert.equal(new Set(keys).size, keys.length, `${r}: an item appears twice`); assert.ok(TABS[r].length <= 4 && TABS[r].every((k) => keys.includes(k)), `${r}: phone tabs`); assert.deepEqual(Object.keys(MENU_STEPS[r]).filter(Boolean), Object.keys(STEPS).filter((s) => MENU_STEPS[r][s]), `${r}: steps in order`); }
  assert.deepEqual(Object.keys(USABLE).filter((k) => !SCREENS[k]), []); const why = (k, state, role = 'hr', letters = false) => notYet(k, role, { state, letters });
  assert.deepEqual(['draft', 'planning', 'calibration', 'approval', 'finalized'].map((s) => why('worksheet', s)), ['Opens in Planning', '', '', 'Closed for this review', 'Closed for this review']); assert.deepEqual(['draft', 'finalized', 'published'].map((s) => why('letters', s)), ['Opens when finalized', '', '']);
  assert.equal(why('mine', 'finalized'), 'Opens when letters are released'); assert.equal(why('mine', 'finalized', 'employee', true), ''); assert.equal(why('budget', 'approval', 'exec'), '', 'executives only read the budget'); assert.equal(why('budget', 'approval', 'manager'), 'Closed for this review'); assert.equal(why('overview', 'draft'), ''); assert.equal(why('worksheet', undefined), '');
  // a how-to is never possible at a stage when the menu says its screen is closed
  for (const [k, x] of Object.entries(TASKS)) for (const s of x.on || []) if (x.page && USABLE[x.page]) assert.equal(notYet(x.page, x.roles[0], { state: s, letters: true }), '', `${k} at ${s}`);
  for (const w of [...Object.values(STEPS), 'Now', 'Opens in Planning', 'Opens when finalized', 'Opens when letters are released', 'Closed for this review', 'You can look around until then.', 'You can still read it.']) assert.ok(w in AR, w);
});
test('every action in the app has a how-to, or a reason why not', () => {
  const routes = [...read('server/index.js').matchAll(/^on\('(POST|PUT|DELETE|PATCH)', '([^']+)'/gm)].map((m) => `${m[1]} ${m[2]}`), done = new Set([...Object.values(TASKS).flatMap((x) => x.api || []), ...Object.keys(NO_GUIDE)]);
  assert.ok(routes.length > 40); assert.deepEqual(routes.filter((r) => !done.has(r)), [], fix + 'the api list of a task, or NO_GUIDE with the reason'); assert.deepEqual([...done].filter((r) => !routes.includes(r)), [], 'routes that no longer exist');
});
test('how-to entries are complete and use labels that are on the screen', () => {
  const ui = web.map((f) => read('web/' + f)).join('\n') + read('web/index.html') + JSON.stringify([MENU, HR_TABS]), STATES = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'];
  for (const [k, x] of Object.entries(TASKS)) {
    assert.ok(x.steps.length && x.roles.every((r) => roles.includes(r)) && (x.on || []).every((s) => STATES.includes(s)), k); if (x.page) for (const r of x.roles) assert.ok(maySee(screenOf(x.page), r), `${k}: ${r} cannot open ${x.page}`);
    for (const s of x.steps) for (const [, l] of s.matchAll(/\[([^\]]+)\]/g)) assert.ok(ui.includes(`'${l}'`) || ui.includes(`"${l}"`), `${k}: no button or field is called “${l}”`);
  }
});
test('everything the assistant says about the app is also in Arabic, with the same labels', () => {
  const all = [...Object.values(QUESTIONS).map((x) => x.q), ...Object.values(TASKS).flatMap((x) => [x.q, ...x.steps]), ...Object.values(SCREENS).flatMap((s) => [s.name, s.what]), ...Object.values(ROLE_NAMES)], labels = (s) => [...s.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).sort();
  assert.deepEqual(all.filter((s) => !(s in AR)), [], 'Add the Arabic text to web/i18n.js'); for (const s of all) { assert.deepEqual(labels(AR[s]), labels(s), s); for (const l of labels(s)) assert.ok(l in AR, l); }
});
