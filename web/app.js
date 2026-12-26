// CompFlow SPA – vanilla JS modules, hash-routed, English/Arabic (RTL). Persona is sent as X-User (demo auth).
import { $, $$, app, api, t, esc, nm, icon, pref, report, initTooltips, watchTables } from './ui.js';
import * as P from './pages.js';
import * as W from './worksheet.js';
import * as Team from './team.js';
import * as I from './insights.js';
import * as R from './rewards.js';

const q = new URLSearchParams(location.search);
if (q.get('as')) pref.set('user', q.get('as'));
if (q.get('lang')) { app.lang = q.get('lang') === 'ar' ? 'ar' : 'en'; pref.set('lang', app.lang); }
if (q.get('as') || q.get('lang')) history.replaceState(null, '', location.pathname + location.hash);

const PAGES = { ...P.PAGES, ...I.PAGES, ...R.PAGES, worksheet: W.worksheetPage }, ACTIONS = { ...P.ACTIONS, ...W.ACTIONS, ...Team.ACTIONS, ...I.ACTIONS, ...R.ACTIONS };
/** On a phone the first four are always visible; the rest are under More. */
const NAV = {
  manager: [['overview', 'Overview'], ['worksheet', 'Worksheet'], ['approvals', 'Approvals'], ['budget', 'Budget'], ['calibration', 'Calibration'], ['scenario', 'Scenarios'], ['offcycle', 'Off-cycle changes'], ['letters', 'Letters'], ['mine', 'My rewards']],
  exec: [['overview', 'Overview'], ['approvals', 'Approvals'], ['budget', 'Budget'], ['equity', 'Pay equity'], ['calibration', 'Calibration'], ['scenario', 'Scenarios'], ['rewards', 'Bonus and incentives'], ['offcycle', 'Off-cycle changes'], ['letters', 'Letters'], ['hr', 'Cycle & Governance'], ['mine', 'My rewards']],
  hr: [['overview', 'Overview'], ['hr', 'HR Cockpit'], ['worksheet', 'Worksheet'], ['approvals', 'Approvals'], ['budget', 'Budget'], ['calibration', 'Calibration'], ['equity', 'Pay equity'], ['market', 'Market and ranges'], ['rewards', 'Bonus and incentives'], ['offcycle', 'Off-cycle changes'], ['scenario', 'Scenarios'], ['letters', 'Letters'], ['fusion', 'Fusion'], ['audit', 'Audit'], ['mine', 'My rewards']],
  board: [['overview', 'Overview'], ['approvals', 'Approvals'], ['hr', 'Governance'], ['audit', 'Audit'], ['offcycle', 'Off-cycle changes']],
  employee: [['mine', 'My rewards']],
};
/** Someone without a team has nothing to plan or approve; they only see their own statement. */
const menu = () => NAV[app.me.role === 'manager' && !app.me.reports ? 'employee' : app.me.role], home = () => menu()[0][0];
/** Pages reachable by link but not in the menu (approvers open worksheets read-only; managers cannot). */
const allowed = (page) => menu().some(([k]) => k === page) || page === 'letter' || (menu() !== NAV.employee && (page === 'worksheet' || (page === 'statement' && app.me.role !== 'board')));
const route = () => (location.hash.slice(2) || home()).split('/');
let seq = 0;

/** theme.js sets the mode before first paint; here we only mark which one is active. */
function markTheme() {
  const now = document.documentElement.dataset.theme;
  $$('[data-theme-set]').forEach((b) => { b.setAttribute('aria-pressed', String(b.dataset.themeSet === now)); b.innerHTML = `${icon(b.dataset.themeSet)}<span>${b.dataset.themeSet === 'dark' ? t('Dark') : t('Light')}</span>`; });
}
function applyLang() {
  document.documentElement.lang = app.lang; document.documentElement.dir = app.lang === 'ar' ? 'rtl' : 'ltr';
  $$('[data-i]').forEach((el) => (el.textContent = t(el.dataset.i)));
  $('#lang').value = app.lang; $('#lang').setAttribute('aria-label', t('Language')); $('#persona').setAttribute('aria-label', t('Switch persona')); $('#nav').setAttribute('aria-label', t('Main')); $('#theme').setAttribute('aria-label', t('Theme')); $('#opts').innerHTML = icon('options'); $('#opts').setAttribute('aria-label', t('User, language and theme')); markTheme();
}
/** Shown only to people who are someone's stand-in. */
function drawActing() {
  const list = app.me.canActFor || [], box = $('#acting'); box.hidden = !list.length && !app.acting; box.classList.toggle('on', !!app.acting);
  $('select', box).innerHTML = `<option value="">${t('Myself')}</option>${list.map((p) => `<option value="${esc(p.id)}" ${p.id === app.acting ? 'selected' : ''}>${nm(p)}</option>`).join('')}`; $('select', box).setAttribute('aria-label', t('Acting for'));
}
async function boot() {
  app.users = await api('/users');
  let id = pref.get('user');
  if (id && !app.users.some((u) => u.id === id)) { const other = await api('/me').catch(() => null); if (other?.id === id) app.users.push(other); }   // anyone can be opened with ?as=, not only the people listed
  if (!app.users.some((u) => u.id === id)) { id = (app.users.find((u) => u.role === 'hr') || app.users[0]).id; pref.set('user', id); }
  try { app.me = await api('/me'); } catch (e) { if (!app.acting) throw e; app.acting = ''; app.me = await api('/me'); }   // the stand-in period may have ended
  drawActing();
  $('#persona').innerHTML = app.users.map((u) => `<option value="${esc(u.id)}" ${u.id === id ? 'selected' : ''}>${nm(u)} · ${esc(u.title)}</option>`).join('');
  applyLang(); await render();
}
async function render() {
  const [page, arg] = route(), my = ++seq, view = $('#view');
  const all = menu(), link = ([k, l]) => `<a href="#/${k}" class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''}>${icon(k)}<span>${t(l)}</span></a>`, rest = all.length > 5 ? all.slice(4) : [];
  closeMenus(); $('#nav').innerHTML = `${all.slice(0, rest.length ? 4 : 5).map(link).join('')}${rest.length ? `<button type="button" id="more" aria-expanded="false" aria-controls="rest" class="${rest.some(([k]) => k === page) ? 'on' : ''}">${icon('more')}<span>${t('More')}</span></button><div id="rest">${rest.map(link).join('')}</div>` : ''}`;
  if (!PAGES[page] || !allowed(page)) { location.hash = '#/' + home(); return; }
  view.setAttribute('aria-busy', 'true');
  let html; try { html = await PAGES[page](arg); } catch (e) { html = `<div class="card"><h1>${t('Something went wrong')}</h1><p class="flag error">${esc(e.message)}</p></div>`; }
  if (my !== seq) return;
  view.innerHTML = html; view.dataset.page = route().join('/'); view.removeAttribute('aria-busy');
  document.title = `${$('h1', view)?.textContent || ''} – CompFlow`;
}
/** Phone menus: More (navigation) and the options button in the header. */
const toggle = (btn, box, open = !box.classList.contains('open')) => { box.classList.toggle('open', open); btn?.setAttribute('aria-expanded', String(open)); };
function closeMenus() { toggle($('#more'), $('#nav'), false); toggle($('#opts'), $('.top'), false); }
app.render = render;
const run = async (fn) => { try { if ((await fn()) === 'render') await render(); } catch (e) { report(e); } };

addEventListener('hashchange', async () => { if (!app.me) return; await render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
$('#view').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  run(async () => { b.disabled = true; try { return await ACTIONS[b.dataset.act](b); } finally { b.disabled = false; } });
});
for (const [type, fn] of [['change', 'onChange'], ['input', 'onInput']]) $('#view').addEventListener(type, (e) => run(async () => { for (const m of [P, W, Team, I, R]) await m[fn]?.(e.target); }));
$('#view').addEventListener('keydown', W.onKey);
document.addEventListener('click', (e) => $$('details.pop[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
$('#nav').addEventListener('click', (e) => { if (e.target.closest('#more')) toggle($('#more'), $('#nav')); else if (e.target.closest('a.on')) closeMenus(); });
$('#opts').onclick = () => toggle($('#opts'), $('.top'));
document.addEventListener('click', (e) => { if (!e.target.closest('#nav')) toggle($('#more'), $('#nav'), false); if (!e.target.closest('.top')) toggle($('#opts'), $('.top'), false); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const b = $('#nav').classList.contains('open') ? $('#more') : $('.top').classList.contains('open') ? $('#opts') : null; closeMenus(); b?.focus(); });
$('#acting select').onchange = (e) => { app.acting = e.target.value; app.me = null; history.replaceState(null, '', '#/'); boot(); };
$('#persona').onchange = (e) => { app.acting = ''; pref.set('user', e.target.value); app.me = null; history.replaceState(null, '', '#/'); boot(); };
$('#lang').onchange = (e) => { app.lang = e.target.value; pref.set('lang', app.lang); boot(); };
$('#theme').onclick = (e) => { const b = e.target.closest('[data-theme-set]'); if (!b) return; document.documentElement.dataset.theme = b.dataset.themeSet; pref.set('theme', b.dataset.themeSet); markTheme(); };
markTheme(); initTooltips(); watchTables();
boot().catch((e) => { $('#view').textContent = t('Failed to start') + ': ' + e.message; });
