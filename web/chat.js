// The assistant: a chat button on every screen. It knows the screen, the person's role and the stage of the cycle.
// Figures come from server/assistant.js, help with screens and steps from guide.js. It cannot change anything, and it is not an AI model.
import { $, app, api, t, tf, esc, nm, fmt, ltr, icon, flagMsg } from './ui.js';
import { vals, unusualText } from './assist.js';
import { TASKS, SCREENS, wording, screenOf, pageName } from './guide.js';

const SAY = () => ({
  budget: t('Your budget is {budget} AED. The projected cost is {projected} AED, which leaves {left} AED.'), budgetOver: t('Your budget is {budget} AED. The projected cost is {projected} AED, which is {left} AED too much.'), entered: t('Raises entered so far cost {x} AED. The projection adds the guideline for everyone else.'),
  over: t('Worksheets over their own budget: {n}, largest first.'), overNone: t('No worksheet is over its own budget.'), status: t('{open} of {all} worksheets are not submitted yet. {sent} are waiting for approval and {done} are approved.'),
  waiting: t('Worksheets needing your approval: {n}. Ready now: {ready}; the rest wait for a sub-team.'), waitingNone: t('Nothing is waiting for your approval.'), unplanned: t('{n} of {all} eligible people have no raise, promotion or payment entered yet.'),
  promotions: t('Planned promotions: {n}, costing {cost} AED a year.'), promotionsNone: t('No promotions are planned.'), flags: t('People with something to review: {n}. Errors come first.'), flagsNone: t('No entry has a flag.'),
  lowMid: t('{n} of {all} people are paid below 90% of their range midpoint, lowest first.'), lowMarket: t('{n} of {all} people are paid below 90% of the market median, lowest first.'), lowRange: t('{n} of {all} people are paid below the minimum of their range, lowest first.'), stale: t('People who will have gone {m} months or more without a raise by {on}: {n}, longest first.'),
  eligibility: t('{n} of {all} people are not in this review.'), eligibilityNone: t('Everyone is in this review.'), reason: t('{why}: {n}'), average: t('The average merit entered so far is {x} (employees: {n}).'), averageNone: t('No merit has been entered yet.'), count: t('Employees: {n}, of whom {el} are in this review.'),
  deadline: t('The cycle is at this stage: {state}. New pay starts on {on}.'), unusual: t('Entries that stand out: {n}. They may be right, but deserve a second look.'), unusualNone: t('No entry stands out.'),
  equity: t('Women are paid {gap} {dir} than men in comparable jobs, allowing for years of service. The likely range is {lo} to {hi}.'), equityFew: t('There are too few people to measure a pay gap.'), equityGroups: t('{n} of {all} comparable groups show a gap that is unlikely to be chance.'), equityNo: t('Pay equity figures are for HR and executives only.'),
  person: t('{who}, {title}, grade {grade}, rating {perf}. Paid at {compa} of the range midpoint.'), personOut: t('Not in this review: {why}.'), personGuide: t('The guideline is {min} to {max} merit.'), personNone: t('Nothing is planned yet.'), personPlan: t('Planned merit is {m}, and the total increase is {total}.'), personPromo: t('A promotion to {g} is planned.'), personLump: t('A one-time payment of {x} {cur} is planned.'),
  several: t('{n} people have that name. Ask again with the employee ID.'), nobody: t('I can’t find that person among the people whose pay you can open.'), unknown: t('I don’t recognise that question. I can answer questions like these:'),
  action: t('I can’t change anything. You can do this yourself on the page below.'), mine: t('I don’t answer questions about your own pay. After letters are released, yours is under My rewards.'),
  'term.compa': t('Compa-ratio is basic pay divided by the midpoint of the pay range. 1.00 means paid at the midpoint; 0.85 means 15% below it.'), 'term.guideline': t('The guideline is the suggested merit range for a rating and a position in the pay range. HR sets it in the merit matrix.'), 'term.merit': t('Merit is the raise for performance, as a percentage of basic pay.'), 'term.market': t('The market median (P50) is what the middle employer pays for a comparable job, from a salary survey.'),
  'term.range': t('A pay range is the minimum, midpoint and maximum basic pay for a grade, job family and country.'), 'term.flag': t('A flag marks an entry outside the policy, such as merit above the guideline. Some need a note before you can submit.'), 'term.calibration': t('Calibration is where leaders compare ratings across teams and agree changes before pay is approved.'), 'term.holdback': t('Holdback is the part of the budget a leader keeps in reserve instead of passing it down.'), 'term.equity': t('An equity adjustment is a raise set by HR to close a pay gap between comparable people. It does not use a manager’s budget.'),
  howNo: t('This is for: {who}. Your role does not include it.'), howStake: t('Your own pay is in the top-level worksheet, so someone else has to sign off.'), howActing: t('You can’t do this while you stand in for someone.'),
  howLater: t('This is possible at these stages: {on}. The cycle is now at: {state}.'), howLocked: t('Your worksheet is {s}, so it can’t be changed unless it is returned.'), actionHow: t('I can’t change anything myself. This is how you do it:'), action0: t('I can’t change anything.'),
  teamOnly: t('I look up pay figures only for people who manage a team. I can still help you with your own letter.'), next: t('To do now: {n}.'), nextNone: t('Nothing is waiting for you right now.'),
  lettersYes: t('The letters have been released.'), lettersNo: t('The letters have not been released yet.'), offcycle: t('Off-cycle requests waiting: {n}. Waiting for you: {mine}.'), offcycleNone: t('No off-cycle requests are waiting.'), sessions: t('Open calibration sessions: {n}.'), sessionsNone: t('No calibration session is open.'),
  bonus: t('Bonuses are forecast at {f} AED, against {tg} AED at target. Grants this year come to {g} AED.'), bonusNone: t('No bonus or incentive plan is in use.'), fusion: t('Of {all} changes, Fusion accepted {ok} and rejected {bad}. Waiting: {wait}.'), fusionNone: t('Nothing has been sent to Fusion yet. Changes planned so far: {all}.'),
});
const TODO = () => ({ returned: t('Your worksheet was returned. Correct it and submit it again.'), plan: t('People on your team not planned yet: {n}'), fix: t('Fix before you submit: {n}'), submit: t('Submit your worksheet'), approve: t('Worksheets to approve: {n}'), decide: t('Off-cycle requests to decide: {n}'), calibrate: t('Open calibration sessions: {n}'), chase: t('Worksheets not submitted: {n}'), sign: t('Sign off the review'), publish: t('Publish to Fusion'), release: t('Release letters'), messages: t('Unread messages: {n}') });
const FILTER = () => ({ team: t('Team of'), rating: t('Rating'), grade: t('Grade'), country: t('Country'), division: t('Division') });
const SHOWN = 5;
let talk = [], owner = '', intro = null, seq = 0, here = '';
const me = () => app.acting + '|' + (app.me?.id || ''), role = () => (app.me.role === 'manager' && !app.me.reports ? 'employee' : app.me.role), box = () => $('#chat'), isOpen = () => !box().hidden;
/** [Label] in a step is the translated text of a button or field, in bold. */
const step = (s) => esc(t(s)).replace(/\[([^\]]+)\]/g, (m, l) => `<b>${esc(t(l.replace(/&amp;/g, '&')))}</b>`);
const chips = (keys) => (keys.length ? `<div class="sugg">${keys.map((k) => `<button type="button" class="lnk" data-ask="${esc(k)}">${esc(t(wording(k)))}</button>`).join('')}</div>` : '');
const todoHtml = (l) => (l.length ? `<ul class="todo2">${l.map((x) => `<li><a href="#/${esc(x.page)}">${tf(TODO()[x.k], { n: ltr(fmt(x.n)) })}</a></li>`).join('')}</ul>` : '');
function cell(v, type) {
  if (type === 'flag') return v.flags.map((f) => `<span class="flag ${esc(f.severity || 'warn')}">${icon('warn')}<span>${esc(flagMsg(f))}</span></span>`).join(''); if (type === 'unusual') return unusualText(v.unusual);
  if (v && typeof v === 'object') return esc('t' in v ? t(v.t) : (app.lang === 'ar' && v.ar) || v.en); return ltr(esc(v));
}
/** One entry per row, because a table with five columns does not fit a chat. */
function rowHtml(cols, r) {
  const first = cols[0][0] === 'person' ? `<a href="#/${esc(r[0].href)}">${nm(r[0])}</a>${r[0].title ? ` <small>${esc(r[0].title)}</small>` : ''}` : `<b>${cols[0][1] === 'Rating' ? `${t('Rating')} ` : ''}${cell(r[0], cols[0][0])}</b>`;
  const rest = r.slice(1).map((v, i) => { const [ty, l] = cols[i + 1]; return ['flag', 'unusual'].includes(ty) ? cell(v, ty) : `<span class="kv2">${t(l)}: <b>${cell(v, ty)}</b></span>`; }).join(' '); return `<li>${first}<div>${rest}</div></li>`;
}
const rowsHtml = (a) => { const all = a.rows.map((r) => rowHtml(a.cols, r)), more = all.slice(SHOWN); return all.length ? `<ul class="hits">${all.slice(0, SHOWN).join('')}</ul>${more.length ? `<details class="tbl"><summary>${tf(t('Show {n} more'), { n: ltr(fmt(more.length)) })}</summary><ul class="hits">${more.join('')}</ul></details>` : ''}` : ''; };
const nameOf = (page) => t(pageName(screenOf(page), role()));
function answerHtml(a) {
  const S = SAY(), list = (fs) => fs.map((x) => `${FILTER()[x.k]} ${ltr(esc((app.lang === 'ar' && x.ar) || x.v))}`).join(' · '), scr = a.screen && SCREENS[a.screen];
  const from = [a.page ? `<a href="#/${esc(a.page)}">${tf(t('Open {page}'), { page: esc(nameOf(a.page)) })}</a>` : '', a.checked ? (a.what === 'sheets' ? tf(t('Worksheets checked: {n}'), { n: fmt(a.checked) }) : tf(t('People checked: {n}'), { n: fmt(a.checked) })) : '', a.filters?.length ? `${t('Only')} ${list(a.filters)}` : ''].filter(Boolean);
  return `<div class="ans">${scr ? `<p><b>${esc(nameOf(a.screen))}.</b> ${t(scr.what)}</p>` : ''}${a.say.length ? `<p>${a.say.map(([k, v]) => tf(S[k], vals(v))).join(' ')}</p>` : ''}${a.how ? `<ol class="how">${TASKS[a.how].steps.map((s) => `<li>${step(s)}</li>`).join('')}</ol>` : ''}${a.todo ? todoHtml(a.todo) : ''}
    ${a.ignored?.length ? `<p class="flag warn">${icon('warn')}<span>${tf(t('This answer does not take {x} into account.'), { x: list(a.ignored) })}</span></p>` : ''}${rowsHtml(a)}${a.total > a.rows.length ? `<p class="sub">${tf(t('Showing the first {a} of {b}.'), { a: fmt(a.rows.length), b: fmt(a.total) })}</p>` : ''}
    ${from.length ? `<p class="src">${from.join(' · ')}</p>` : ''}${chips(a.more)}</div>`;
}
const introHtml = () => (intro ? `<p><b>${esc(nameOf(intro.screen))}.</b> ${t(SCREENS[intro.screen].what)}</p>${intro.todo.length ? `<h3>${t('Waiting for you')}</h3>${todoHtml(intro.todo)}` : ''}<h3>${t('Ask about this page')}</h3>${chips(intro.more)}` : '');
function draw() {
  $('#ai-log').innerHTML = talk.map((x) => `<li><p class="q" dir="auto">${esc(x.q)}</p>${answerHtml(x.a)}</li>`).join(''); $('#ai-start').innerHTML = introHtml(); $('#ai-start').hidden = talk.length > 0; $('#ai-new').hidden = !talk.length;
  const s = intro && talk.length ? intro.more.filter((k) => !talk.at(-1).a.more.includes(k) && ![talk.at(-1).a.how, talk.at(-1).a.topic].includes(k)).slice(0, 3) : []; $('#ai-here').innerHTML = s.length ? `<p class="sub">${esc(nameOf(intro.screen))}</p>${chips(s)}` : '';   // the person moved on: offer what fits the screen they are on now
}
const problem = (text = '') => { $('#ai-msg').innerHTML = text ? `<span class="flag error">${icon('error')}<span>${esc(text)}</span></span>` : ''; };
async function load() { const my = ++seq, who = me(); try { const r = await api('/ask?page=' + encodeURIComponent(here)); if (my !== seq || who !== me()) return; intro = r; problem(); draw(); } catch (e) { if (my === seq) problem(e.message); } }
let busy = false;
async function askIt(q) {
  const input = $('#ai-q'), text = q.trim(), who = me(); if (!text || busy) { input.focus(); return; } busy = true; problem();
  try { const a = await api('/ask', { method: 'POST', body: { q: text, page: here } }); if (who !== me()) return; talk.push({ q: text, a }); if (talk.length > 20) talk.shift(); input.value = ''; draw(); $('#ai-log').lastElementChild.scrollIntoView({ block: 'start' }); } catch (e) { if (who === me()) problem(e.message); } finally { busy = false; }
  input.focus({ preventScroll: true });
}
/** On a phone the chat fills the screen, so what is behind it must not take the focus. */
const small = matchMedia('(max-width:640px)'), cover = () => { for (const el of document.querySelectorAll('.top,#nav,#main,.skip')) el.inert = isOpen() && small.matches; };
function show(open) { box().hidden = !open; $('#chat-btn').hidden = open; $('#chat-btn').setAttribute('aria-expanded', String(open)); cover(); if (open) { draw(); load(); $('#ai-q').focus(); } else $('#chat-btn').focus(); }
function words() {
  $('#chat-btn').innerHTML = `${icon('ask')}<span>${t('Assistant')}</span>`; $('#chat-t').textContent = t('Assistant'); $('#chat-who').textContent = app.me ? `${(app.lang === 'ar' && app.me.nameAr) || app.me.name} · ${app.me.title}` : '';
  $('#ai-new').textContent = t('Start again'); $('#ai-close').innerHTML = icon('close'); $('#ai-close').setAttribute('aria-label', t('Close')); $('#ai-l').textContent = t('Your question'); $('#ai-send').textContent = t('Ask'); $('#ai-foot').textContent = t('Answers come from CompFlow’s own figures, not from an AI model. Your questions are not stored and do not leave this server.');
}
/** After every page change. Someone else's answers must never stay on screen. */
export function onPage(path) {
  const changed = owner !== me(); here = path; if (changed) { owner = me(); talk = []; intro = null; seq++; $('#ai-q').value = ''; problem(); } words(); if (isOpen()) { draw(); load(); } $('#chat-btn').hidden = isOpen();
}
/** The person is about to change: hide everything at once, before the new page arrives. */
export function forget() { talk = []; intro = null; owner = ''; seq++; $('#ai-log').innerHTML = $('#ai-start').innerHTML = $('#ai-here').innerHTML = ''; }
export function initChat() {
  $('#chat-btn').onclick = () => show(true); $('#ai-close').onclick = () => show(false); $('#ai-new').onclick = () => { talk = []; draw(); $('#ai-q').focus(); };
  $('#chat form').onsubmit = (e) => { e.preventDefault(); askIt($('#ai-q').value); }; small.addEventListener('change', cover);
  box().addEventListener('click', (e) => { const b = e.target.closest('[data-ask]'); if (b) askIt(t(wording(b.dataset.ask))); else if (e.target.closest('a') && small.matches) { box().hidden = true; $('#chat-btn').hidden = false; $('#chat-btn').setAttribute('aria-expanded', 'false'); cover(); } });
  box().addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); show(false); } });
}
