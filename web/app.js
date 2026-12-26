// CompFlow SPA – vanilla JS modules, hash-routed, English/Arabic (RTL). Persona is sent as X-User (demo auth).
import { $, $$, app, api, t, esc, nm, icon, pref, report, initTooltips, tip, watchTables } from './ui.js';
import * as P from './pages.js';
import * as W from './worksheet.js';
import * as Team from './team.js';
import * as I from './insights.js';
import * as R from './rewards.js';
import * as A from './assist.js';
import * as Chat from './chat.js';
import { MENU, MENU_STEPS, TABS, STEPS, STEP_OF, notYet } from './guide.js';

const q = new URLSearchParams(location.search);
if (q.get('as')) pref.set('user', q.get('as'));
if (q.get('lang')) { app.lang = q.get('lang') === 'ar' ? 'ar' : 'en'; pref.set('lang', app.lang); }
if (q.get('as') || q.get('lang')) history.replaceState(null, '', location.pathname + location.hash);

const PAGES = { ...P.PAGES, ...I.PAGES, ...R.PAGES, ...A.PAGES, worksheet: W.worksheetPage }, ACTIONS = { ...P.ACTIONS, ...W.ACTIONS, ...Team.ACTIONS, ...I.ACTIONS, ...R.ACTIONS, ...A.ACTIONS };
/** Someone without a team has nothing to plan or approve; they only see their own statement. */
const roleKey = () => (app.me.role === 'manager' && !app.me.reports ? 'employee' : app.me.role), menu = () => MENU[roleKey()], home = () => menu()[0][0];
/** Pages reachable by link but not in the menu (approvers open worksheets read-only; managers cannot). */
const allowed = (page) => menu().some(([k]) => k === page) || page === 'letter' || (menu() !== MENU.employee && (page === 'worksheet' || (page === 'statement' && app.me.role !== 'board')));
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
/** The menu follows the review: what each role can open, by step, with the current step named and a lock on screens that are not usable yet. The reason shows on hover or focus, and at the top of the screen. */
const phone = matchMedia('(max-width:860px)'); let stage = {};
function drawNav() {
  const [page] = route(), role = roleKey(), now = STEP_OF[stage.state], nav = $('#nav'), at = nav.scrollTop, back = nav.contains(document.activeElement) ? document.activeElement.getAttribute('href') : null;
  const link = ([k, l]) => { const why = notYet(k, role, stage); return `<a href="#/${k}" class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''} ${why ? tip(t(why)) : ''}>${icon(k)}<span>${t(l)}</span>${why ? `<small>${icon('lock')}<i> ${t(why)}</i></small>` : ''}</a>`; };
  const tabs = phone.matches ? TABS[role] : [];
  const steps = Object.entries(MENU_STEPS[role]).map(([s, items]) => { const l = items.filter(([k]) => !tabs.includes(k)); return !l.length ? '' : !s ? l.map(link).join('') : `<div role="group" aria-labelledby="st-${s}"><p class="grp" id="st-${s}">${t(STEPS[s])}${s === now ? ` <em>${t('Now')}</em>` : ''}</p>${l.map(link).join('')}</div>`; }).join('');
  nav.innerHTML = tabs.length ? `${tabs.map((k) => link(menu().find(([x]) => x === k))).join('')}${steps ? `<button type="button" id="more" aria-expanded="false" aria-controls="rest" class="${tabs.includes(page) || !menu().some(([k]) => k === page) ? '' : 'on'}">${icon('more')}<span>${t('More')}</span></button><div id="rest">${steps}</div>` : ''}` : steps;
  if ($('#tip')) $('#tip').style.display = 'none'; nav.scrollTop = at; if (back) $(`a[href="${back}"]`, nav)?.focus({ preventScroll: true }); if (!tabs.length) $('a.on', nav)?.scrollIntoView({ block: 'nearest' });
}
/** On a screen that is not usable yet: why, above its content. */
function shutNote(view, page) { const why = notYet(page, roleKey(), stage); if (!why) return; const h = $('.page-h', view), html = `<p class="shut noprint">${icon('lock')}<span><b>${t(why)}.</b> ${t(why === 'Closed for this review' ? 'You can still read it.' : 'You can look around until then.')}</span></p>`; h ? h.insertAdjacentHTML('afterend', html) : view.insertAdjacentHTML('afterbegin', html); }
/** The stage can change while someone works, so it is read again with every page. */
async function readStage() { const who = app.me.id, c = await api('/cycle').catch(() => null); if (!c || app.me?.id !== who) return; const next = { state: c.state, letters: !!c.letters }, same = next.state === stage.state && next.letters === stage.letters; stage = next; if (!same) drawNav(); }
async function render() {
  const [page, arg] = route(), my = ++seq, view = $('#view');
  closeMenus(); drawNav();
  if (!PAGES[page] || !allowed(page)) { location.hash = '#/' + home(); return; }
  view.setAttribute('aria-busy', 'true');
  const known = readStage(); let html; try { html = await PAGES[page](arg); } catch (e) { html = `<div class="card"><h1>${t('Something went wrong')}</h1><p class="flag error">${esc(e.message)}</p></div>`; }
  await known; if (my !== seq) return;
  view.innerHTML = html; shutNote(view, page); $('.tabs a.on', view)?.scrollIntoView({ block: 'nearest', inline: 'center' }); view.dataset.page = route().join('/'); view.removeAttribute('aria-busy'); Chat.onPage(route().join('/'));
  document.title = `${$('h1', view)?.textContent || ''} – CompFlow`;
}
/** Phone menus: More (navigation) and the options button in the header. */
const toggle = (btn, box, open = !box.classList.contains('open')) => { box.classList.toggle('open', open); btn?.setAttribute('aria-expanded', String(open)); };
function closeMenus() { toggle($('#more'), $('#nav'), false); toggle($('#opts'), $('.top'), false); }
app.render = render; phone.addEventListener('change', () => app.me && drawNav());
const run = async (fn) => { try { if ((await fn()) === 'render') await render(); } catch (e) { report(e); } };

addEventListener('hashchange', async () => { if (!app.me) return; await render(); scrollTo(0, 0); $('#main').focus({ preventScroll: true }); });
$('#view').addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]'); if (!b || b.disabled) return;
  run(async () => { b.disabled = true; try { return await ACTIONS[b.dataset.act](b); } finally { b.disabled = false; } });
});
for (const [type, fn] of [['change', 'onChange'], ['input', 'onInput']]) $('#view').addEventListener(type, (e) => run(async () => { for (const m of [P, W, Team, I, R, A]) await m[fn]?.(e.target); }));
$('#view').addEventListener('keydown', W.onKey);
document.addEventListener('click', (e) => $$('details.pop[open]').forEach((d) => { if (!d.contains(e.target)) d.open = false; }));
$('#nav').addEventListener('click', (e) => { if (e.target.closest('#more')) toggle($('#more'), $('#nav')); else if (e.target.closest('a.on')) closeMenus(); });
$('#opts').onclick = () => toggle($('#opts'), $('.top'));
document.addEventListener('click', (e) => { if (!e.target.closest('#nav')) toggle($('#more'), $('#nav'), false); if (!e.target.closest('.top')) toggle($('#opts'), $('.top'), false); });
addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; const b = $('#nav').classList.contains('open') ? $('#more') : $('.top').classList.contains('open') ? $('#opts') : null; closeMenus(); b?.focus(); });
$('#acting select').onchange = (e) => { app.acting = e.target.value; app.me = null; Chat.forget(); history.replaceState(null, '', '#/'); boot(); };
$('#persona').onchange = (e) => { Chat.forget(); app.acting = ''; pref.set('user', e.target.value); app.me = null; history.replaceState(null, '', '#/'); boot(); };
$('#lang').onchange = (e) => { app.lang = e.target.value; pref.set('lang', app.lang); boot(); };
$('#theme').onclick = (e) => { const b = e.target.closest('[data-theme-set]'); if (!b) return; document.documentElement.dataset.theme = b.dataset.themeSet; pref.set('theme', b.dataset.themeSet); markTheme(); };
markTheme(); initTooltips(); watchTables(); Chat.initChat();
boot().catch((e) => { $('#view').textContent = t('Failed to start') + ': ' + e.message; });
