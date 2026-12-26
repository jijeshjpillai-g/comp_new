// Manager worksheet: frozen name column, live budget, filters, column chooser, details drawer, in-place saves.
import { $, $$, app, api, t, esc, nm, fmt, money, ltr, pct, chip, meter, tw, head, icon, rangeBar, toast, msg, report, ask, pref, day, tf, flagMsg } from './ui.js';
import { openComments, openModels, openUpload, mountThread } from './team.js';
import { bonusHow } from './rewards.js';
import { mountDraft, routeHtml } from './assist.js';

/** Currency the amounts are shown in; 'local' is each person's own. What people type stays in the person's currency. */
let shownIn = pref.get('ws-cur', 'local');
const conv = (r, v) => (shownIn === 'local' ? v : (v / r.fx) * (sheet.cycle.fx[shownIn] ?? 1)), curOf = (r) => (shownIn === 'local' ? r.currency : shownIn);
const planIn = (v) => (shownIn === 'local' ? v : v * (sheet.cycle.fx[shownIn] ?? 1)), planCur = () => (shownIn === 'local' ? sheet.cycle.currency : shownIn);
let sheet = null, queue = Promise.resolve();
const view = { q: '', perf: '', only: '', sort: '', dir: 1 };
const hidden = new Set(pref.get('ws-hidden', 'grade,allow,cash').split(',').filter(Boolean));
const GRADES = [2, 3, 4, 5, 6, 7, 8, 9];
const planned = (r) => r.input.merit !== undefined || r.input.promoTo || r.input.lump;
const errs = (r) => r.flags.filter((f) => f.severity === 'error').length;

const field = (k, label, r, attrs = '') => `<input class="in" inputmode="decimal" autocomplete="off" aria-label="${esc(label)} – ${esc(r.name)}" data-k="${k}" value="${esc(r.input[k] ?? '')}" ${attrs} ${sheet.canEdit ? '' : 'disabled'}>`;
const flagsCell = (r) => (r.comments ? `<button class="alert talkc" data-act="ws-detail" aria-label="${r.comments} ${t('Comments')} – ${esc(r.name)}">${icon('comment')}${r.comments}</button> ` : '') + (r.flags.length ? `<button class="alert ${errs(r) ? 'error' : 'warn'}" data-act="ws-detail" aria-label="${r.flags.length} ${t('Flags')} – ${esc(r.name)}" data-tip="${esc(r.flags.map(flagMsg).join('\n'))}">${icon(errs(r) ? 'error' : 'warn')}${r.flags.length}</button>` : planned(r) ? `<span class="okm" role="img" aria-label="${t('No issues')}">${icon('ok')}</span>` : '');
/** k: column key; live: refreshed in place after a save (never contains an input). */
const COLS = [
  { k: 'flags', label: 'Flags', live: 1, html: flagsCell },
  { k: 'grade', label: 'Gr', opt: 1, sort: (r) => r.grade, html: (r) => `G${r.grade}` },
  { k: 'perf', label: 'Perf', cls: 'n', sort: (r) => r.perf, html: (r) => `<span class="perf p${r.perf}">${r.perf}</span>` },
  { k: 'basic', label: 'Basic', opt: 1, cls: 'n', sort: (r) => r.salaryBase, html: (r) => `${fmt(conv(r, r.salary))} <small>${esc(curOf(r))}</small>` },
  { k: 'allow', label: 'Allowances', opt: 1, cls: 'n', html: (r) => fmt(conv(r, r.housing + r.transport)) },
  { k: 'range', label: 'Position in range', opt: 1, live: 1, sort: (r) => r.compa, html: (r) => `${rangeBar(r)} <small>${ltr(r.compa.toFixed(2))}</small>` },
  { k: 'guide', label: 'Guideline', cls: 'n', html: (r) => `${ltr(`${r.guideline.min}–${r.guideline.max}%`)}${r.eligible && sheet.canEdit ? ` <button class="lnk" data-act="ws-target" aria-label="${t('Use target')} ${r.guideline.target}% – ${esc(r.name)}" data-tip="${t('Use target')}">${ltr(Math.min(r.guideline.max, Math.round(r.guideline.target * 10) / 10) + '%')}</button>` : ''}` },
  { k: 'merit', label: 'Merit %', cls: 'n', input: 1, sort: (r) => Number(r.input.merit ?? -1), html: (r) => field('merit', 'Merit %', r) },
  { k: 'promoTo', label: 'Promo →', input: 1, html: (r) => `<select data-k="promoTo" aria-label="${t('Promo →')} – ${esc(r.name)}" ${sheet.canEdit ? '' : 'disabled'}><option value="">–</option>${GRADES.filter((g) => g > r.grade).map((g) => `<option value="${g}" ${Number(r.input.promoTo) === g ? 'selected' : ''}>G${g}</option>`).join('')}</select>` },
  { k: 'promoPct', label: 'Promo %', cls: 'n', input: 1, html: (r) => field('promoPct', 'Promo %', r) },
  { k: 'lump', label: 'Lump', cls: 'n', input: 1, html: (r) => field('lump', 'Lump', r) },
  { k: 'eq', label: 'Equity', cls: 'n', live: 1, when: (s) => s.rows.some((r) => r.input.equity), html: (r) => (r.input.equity ? pct(r.input.equity, 2) : '–') },
  { k: 'newb', label: 'New basic', cls: 'n', live: 1, html: (r) => `<b>${fmt(conv(r, r.result.newSalary))}</b>${r.result.recurring > 0 ? `<br><small class="up">${ltr('+' + r.result.totalPct.toFixed(1) + '%')}</small>` : ''}` },
  { k: 'cash', label: 'Total cash', opt: 1, cls: 'n', live: 1, html: (r) => fmt(conv(r, r.totalCashAfter)) },
  { k: 'bonus', label: 'Bonus score %', cls: 'n', own: 'bonus', when: (s) => s.rows.some((r) => r.bonus), html: (r) => (r.bonus.why ? '–' : field('bonus', 'Bonus score %', r, `placeholder="${r.bonus.guide[1]}" data-tip="${t('Guideline')} ${r.bonus.guide[0]}–${r.bonus.guide[2]}%"`)) },
  { k: 'bonusAmt', label: 'Bonus', opt: 1, cls: 'n', live: 1, when: (s) => s.rows.some((r) => r.bonus), sort: (r) => r.bonus?.base ?? -1, html: (r) => (r.bonus ? fmt(conv(r, r.bonus.amount)) : '–') },
  { k: 'grant', label: 'Grant %', cls: 'n', own: 'grant', when: (s) => s.rows.some((r) => r.grant), html: (r) => field('grant', 'Grant %', r, `data-tip="${t('Guideline')} ${r.grant.guide[0]}–${r.grant.guide[2]}%"`) },
  { k: 'grantAmt', label: 'Grant', opt: 1, cls: 'n', live: 1, when: (s) => s.rows.some((r) => r.grant), sort: (r) => r.grant?.base ?? -1, html: (r) => (r.grant?.value ? fmt(conv(r, r.grant.value)) : '–') },
  { k: 'note', label: 'Note', opt: 1, input: 1, html: (r) => `<input class="note" aria-label="${t('Note')} – ${esc(r.name)}" data-k="note" maxlength="500" placeholder="${t('Add a reason')}" value="${esc(r.input.note || '')}" ${sheet.canEdit ? '' : 'disabled'}>` },
];
/** What each field showed when it was last drawn. Sent with an edit, so the server can tell when someone else changed it in between. */
const seen = new Map(), shown = (r, k) => String(r.input[k] ?? '');
const cols = () => COLS.filter((c) => !hidden.has(c.k) && (!c.when || c.when(sheet)));

function rowsShown() {
  const q = view.q.trim().toLowerCase(), c = COLS.find((x) => x.k === view.sort);
  const out = sheet.rows.filter((r) => (!q || `${r.name} ${r.nameAr || ''} ${r.title}`.toLowerCase().includes(q)) && (!view.perf || String(r.perf) === view.perf)
    && (view.only !== 'flags' || r.flags.length) && (view.only !== 'todo' || (r.eligible && !planned(r))) && (view.only !== 'elig' || r.eligible));
  if (view.sort === 'name') out.sort((a, b) => a.name.localeCompare(b.name) * view.dir); else if (c?.sort) out.sort((a, b) => (c.sort(a) - c.sort(b)) * view.dir);
  return out;
}
const th = (k, label, cls, sortable) => `<th class="${cls || ''}" ${view.sort === k ? `aria-sort="${view.dir > 0 ? 'ascending' : 'descending'}"` : ''}>${sortable ? `<button class="sort" data-act="ws-sort" data-sort="${k}">${t(label)}${view.sort === k ? (view.dir > 0 ? ' ↑' : ' ↓') : ''}</button>` : t(label)}</th>`;
function tableHtml() {
  for (const r of sheet.rows) for (const c of COLS) if (c.input || c.own) seen.set(`${r.id}|${c.k}`, shown(r, c.k));
  const cs = cols(), rows = rowsShown(), inputs = cs.filter((c) => c.input).length;
  return `<table class="ws"><thead><tr>${th('name', 'Employee', 'stick', true)}${cs.map((c) => th(c.k, c.label, c.cls, !!c.sort)).join('')}</tr></thead><tbody>${rows.map((r) => {
    let merged = false;
    return `<tr data-id="${esc(r.id)}" class="${r.eligible ? '' : 'off'}"><th scope="row" class="stick"><button class="name" data-act="ws-detail">${nm(r)}</button>${r.isManager ? ` <a class="go" href="#/worksheet/${esc(r.id)}" aria-label="${t('Open team worksheet')} – ${esc(r.name)}" data-tip="${t('Open team worksheet')}">${icon('worksheet')}</a>` : ''}<small>${esc(r.title)}</small></th>${cs.map((c) => {
      if (c.input && !r.eligible) { if (merged) return ''; merged = true; const n = cs.filter((x) => x.input && x.k !== 'note').length; return c.k === 'note' ? '<td></td>' : `<td colspan="${n}"><span class="chip">${esc(t(r.ineligibleReason))}</span></td>`; }
      if (c.own && !r[c.own]) return '<td class="n">–</td>';
      return `<td class="${c.cls || ''}" ${c.live ? `data-c="${c.k}"` : ''}>${c.html(r)}</td>`;
    }).join('')}${!r.eligible && inputs && cs.some((c) => c.k === 'note') && cs.filter((c) => c.input).length > 1 ? '<td></td>' : ''}</tr>`;
  }).join('') || `<tr><td colspan="${cs.length + 1}">${t('No one matches these filters')}</td></tr>`}</tbody></table>`;
}
function statsHtml() {
  const b = sheet.budget, el = sheet.rows.filter((r) => r.eligible), pay = el.reduce((a, r) => a + r.salaryBase, 0), done = el.filter(planned).length;
  const merit = pay ? el.reduce((a, r) => a + r.salaryBase * Number(r.input.merit || 0), 0) / pay : 0, flags = sheet.rows.reduce((a, r) => a + r.flags.length, 0), over = b.remaining < -0.5;
  return `<div class="stats"><div><span>${t('Allocated')}</span><b>${fmt(planIn(b.directSpend))}</b><small>${t('of')} ${fmt(planIn(b.direct))} ${esc(planCur())}</small></div><div class="${over ? 'bad' : ''}"><span>${over ? t('Over budget') : t('Remaining')}</span><b>${fmt(Math.abs(planIn(b.remaining)))}</b><small>${esc(planCur())}</small></div>
    <div><span>${t('Average merit')}</span><b>${pct(merit)}</b><small>${t('of eligible payroll')}</small></div><div><span>${t('Planned')}</span><b>${ltr(done + ' / ' + el.length)}</b><small>${t('eligible employees')}</small></div><div class="${flags ? 'att' : ''}"><span>${t('Flags')}</span><b>${fmt(flags)}</b><small>${flags ? t('to review') : t('No issues')}</small></div></div>${meter(b.directSpend, b.direct, t('Budget'))}${sheet.equity.n ? `<p class="sub eqn">${tf(t('Plus {x} AED of equity adjustments for {n} people, paid from the central pool.'), { x: fmt(sheet.equity.cost), n: sheet.equity.n })}</p>` : ''}${rewardLine()}`;
}
/** Bonus and grants have their own budgets: what target scores and target grants would cost. */
const rewardParts = () => Object.entries({ bonus: t('Bonus'), grant: t('Grants') }).filter(([k]) => sheet.rewards?.[k]).map(([k, l]) => { const x = sheet.rewards[k]; return { l, x, over: x.spend - x.budget >= 1 }; });
const rewardLine = () => { const p = rewardParts(); return p.length ? `<div class="rwline">${p.map(({ l, x, over }) => `<span class="${over ? 'bad' : ''}">${l}: <b>${fmt(planIn(x.spend))}</b> ${t('of')} ${fmt(planIn(x.budget))} ${esc(planCur())}${over ? ` · ${t('Over budget')}` : ''}</span>`).join('')}</div>` : ''; };
/** Phones: what is left and the submit button stay in reach while scrolling. */
const miniHtml = () => { const b = sheet.budget, over = b.remaining < -0.5; return `<div class="sp ${over ? 'bad' : ''}"><span>${over ? t('Over budget') : t('Remaining')}</span> <b>${fmt(Math.abs(planIn(b.remaining)))}</b> <small>${esc(planCur())}</small>${meter(b.directSpend, b.direct, t('Budget'))}</div><button data-act="ws-submit" ${sheet.canEdit ? '' : 'disabled'}>${t('Submit')}</button>`; };
const subHtml = () => `${esc(sheet.manager.title)}${sheet.manager.site ? ' · ' + esc(sheet.manager.site) : ''} · ${chip(sheet.status)}${sheet.locked ? ` <span class="chip warn">${t('locked')}</span>` : ''}${sheet.comment ? ` · ${esc(sheet.comment)}` : ''}${sheet.route ? routeHtml(sheet.route) : ''}`;

export async function worksheetPage(arg) {
  const { me } = app; await queue;
  const id = arg || (me.role === 'manager' ? me.scope : (await api('/dashboard/' + me.scope)).orgs[0]?.id || me.scope);
  if (sheet?.manager.id !== id) Object.assign(view, { q: '', perf: '', only: '', sort: '', dir: 1 });
  sheet = await api('/worksheet/' + id); if (shownIn !== 'local' && !sheet.cycle.fx[shownIn]) shownIn = 'local';
  const m = sheet.manager, up = m.managerId && (me.role !== 'manager' || m.id !== me.id), dis = sheet.canEdit ? '' : 'disabled';
  return `${head(`<i>${t('Worksheet –')}</i> ${nm(m)}`, `<span id="ws-sub">${subHtml()}</span>`, up ? `<a class="btn sec" href="#/worksheet/${esc(m.managerId)}">${t('Up one level')}</a>` : '')}
  <section class="card wsbar"><div class="row top"><div class="sp" id="ws-stats">${statsHtml()}</div><div class="row"><button class="sec" data-act="ws-guide" ${dis}>${t('Apply guidelines')}</button><button class="sec" data-act="ws-model" ${dis}>${icon('model')}${t('Models')}</button><button data-act="ws-submit" ${dis}>${t('Review and submit')}</button></div></div><div id="msg" role="status"></div></section>
  <div class="tools"><label class="find">${icon('search')}<input id="ws-q" type="search" placeholder="${t('Find an employee')}" aria-label="${t('Find an employee')}" value="${esc(view.q)}"></label>
    <select id="ws-perf" aria-label="${t('Rating')}"><option value="">${t('All ratings')}</option>${[5, 4, 3, 2, 1].map((p) => `<option ${view.perf === String(p) ? 'selected' : ''} value="${p}">${t('Rating')} ${p}</option>`).join('')}</select>
    <select id="ws-only" aria-label="${t('Show')}">${[['', 'Everyone'], ['todo', 'Not planned yet'], ['flags', 'With flags'], ['elig', 'Eligible only']].map(([v, l]) => `<option ${view.only === v ? 'selected' : ''} value="${v}">${t(l)}</option>`).join('')}</select>
    <select id="ws-sort" class="phone" aria-label="${t('Sort by')}"><option value="">${t('Sort by')}</option>${[['name', 'Employee'], ...COLS.filter((c) => c.sort && c.k !== 'grade').map((c) => [c.k, c.label])].map(([k, l]) => `<option value="${k}" ${view.sort === k ? 'selected' : ''}>${t(l)}</option>`).join('')}</select>
    <select id="ws-cur" aria-label="${t('Show amounts in')}">${['local', ...Object.keys(sheet.cycle.fx)].map((c) => `<option value="${esc(c)}" ${shownIn === c ? 'selected' : ''}>${c === 'local' ? t('Local currency') : esc(c)}</option>`).join('')}</select><span class="sp"></span>
    <button class="sec" data-act="ws-talk">${icon('comment')}${t('Comments')} <span id="ws-talk-n">${sheet.comments || ''}</span></button>
    <details class="pop"><summary class="btn sec">${icon('columns')}${t('Columns')}</summary><div class="menu">${COLS.filter((c) => c.opt).map((c) => `<label><input type="checkbox" data-col="${c.k}" ${hidden.has(c.k) ? '' : 'checked'}> ${t(c.label)}</label>`).join('')}</div></details>
    <button class="sec" data-act="ws-upload" ${dis}>${icon('upload')}${t('Upload')}</button><button class="sec" data-act="ws-csv">${icon('download')}${t('Export')}</button></div>
  <section class="card flush" id="ws-table">${tw(tableHtml(), t('Worksheet'), 'tall')}</section><p class="sub">${t('Basic only – allowances are fixed')}. ${t('Press Enter or the arrow keys to move between rows. Changes save automatically.')}</p><div class="wsmini">${miniHtml()}</div>`;
}
const redraw = () => { const s = $('#ws-table .tw'); if (s) s.innerHTML = tableHtml(); };
/** Refresh computed cells, and fields nobody is typing in, so other people's changes appear and typing is never lost. */
function patch() {
  if (!$('#ws-stats')) return;
  $('#ws-stats').innerHTML = statsHtml(); $('.wsmini').innerHTML = miniHtml(); $('#ws-sub').innerHTML = subHtml();
  const by = new Map(sheet.rows.map((r) => [r.id, r]));
  $$('#ws-table tr[data-id] [data-k]').forEach((el) => { const r = by.get(el.closest('tr').dataset.id), id = `${r?.id}|${el.dataset.k}`; if (r && el !== document.activeElement && el.value === seen.get(id)) { el.value = shown(r, el.dataset.k); seen.set(id, el.value); } });
  $$('#ws-table tr[data-id]').forEach((tr) => { const r = by.get(tr.dataset.id); if (r) $$('[data-c]', tr).forEach((td) => (td.innerHTML = COLS.find((c) => c.k === td.dataset.c).html(r))); });
}
function save(el) {
  const emp = el.closest('tr').dataset.id, k = el.dataset.k, id = sheet.manager.id, raw = el.value;
  const value = k === 'note' ? raw : k === 'promoTo' ? raw || null : raw.trim() === '' && !['bonus', 'grant'].includes(k) ? 0 : raw.trim();
  const key = `${emp}|${k}`, settle = (s) => { sheet = s; const r = s.rows.find((x) => x.id === emp); if (el.value === raw) el.value = shown(r, k); seen.set(key, shown(r, k)); patch(); };
  queue = queue.then(async () => {
    try {
      const s = await api(`/worksheet/${id}/${emp}`, { method: 'PUT', body: { [k]: value, was: { [k]: seen.get(key) ?? '' } } });
      el.removeAttribute('aria-invalid'); if (sheet.manager.id === id) { settle(s); if (!$('#ws-table [aria-invalid=true]')) msg(''); }   // keep a message until its field is dealt with
    } catch (e) {
      if (e.details?.conflict) { const s = await api('/worksheet/' + id).catch(() => null); if (s && sheet.manager.id === id) settle(s); }
      el.setAttribute('aria-invalid', 'true'); report(e);
    }
  });
  return queue;
}
const rowOf = (el) => sheet.rows.find((r) => r.id === el.closest('tr').dataset.id);
const fact = (l, v) => `<div><dt>${t(l)}</dt><dd>${v}</dd></div>`;
function detail(r) {
  const n = r.result, cur = `<small>${esc(r.currency)}</small>`, m = (x) => money(x, r.currency);
  ask({ drawer: true, title: nm(r), onOpen: (d) => fillDetail(d, r), body: `<p class="sub">${esc(r.title)} · G${r.grade} · ${esc(r.id)}</p>
    ${r.flags.length ? `<div class="alerts">${r.flags.map((f) => `<div class="flag ${esc(f.severity)}">${icon(f.severity === 'error' ? 'error' : 'warn')}${esc(flagMsg(f))}</div>`).join('')}</div>` : ''}
    <h3>${t('Position in range')}</h3>${rangeBar(r)}<div class="legend"><span><i class="b0"></i>${t('Before')}</span><span><i class="b1"></i>${t('After')}</span></div>
    <dl>${fact('Pay range', `${ltr(`${fmt(r.min)} – ${fmt(r.mid)} – ${fmt(r.max)}`)} ${cur}`)}${fact('Compa', ltr(`${r.compa} → ${n.newCompa}`))}${fact('Market median (P50)', `${fmt(r.marketP50)} ${cur}`)}${fact('Pay vs market', pct(r.marketRatio * 100, 0))}</dl>
    <h3>${t('Pay change')}</h3><dl>${fact('Basic', `${m(r.salary)} ${cur}`)}${fact('Merit', `${m(n.meritAmt)} (${pct(n.merit)})`)}${fact('Promotion', n.promoAmt ? `${m(n.promoAmt)} (G${n.newGrade})` : '–')}${n.equityAmt ? fact('Equity adjustment', `${m(n.equityAmt)} (${pct(r.input.equity, 2)})`) : ''}${fact('Lump', n.lump ? m(n.lump) : '–')}${fact('New basic', `<b>${m(n.newSalary)}</b> ${cur}`)}${fact('Allowances', `${m(r.housing + r.transport + (n.allowDelta || 0))} ${cur}`)}${fact('Total cash', `${m(r.totalCashAfter)} ${cur}`)}</dl>
    ${rewardFacts(r, m, cur)}<h3>${t('Context')}</h3><dl>${fact('Perf', r.perf)}${fact('Potential', esc(t(r.potential)))}${fact('Guideline', `${ltr(`${r.guideline.min}–${r.guideline.max}%`)} · ${t('Target')} ${pct(r.guideline.target)}`)}${fact('Hired', day(r.hireDate))}${fact('Last increase', day(r.lastIncreaseDate))}${fact('Nationality', esc(t(r.nationality)))}${mayNote(r) ? '' : fact('Note', esc(r.input.note || '–'))}</dl>${mayNote(r) ? `<h3>${t('Note')}</h3><div class="dlg-n"></div>` : ''}
    <h3>${t('How this was calculated')}</h3><div data-steps class="sub">${t('Loading…')}</div>${r.id === app.me.id ? '' : `<p><a href="#/statement/${esc(r.id)}" data-close>${t('Statement and letter')}</a></p>`}<h3>${t('Salary history')}</h3><div data-hist class="sub">${t('Loading…')}</div><h3>${t('Comments')}</h3><div class="dlg-e"></div><div data-talk></div>` });
}
const mayNote = (r) => sheet.canEdit && r.eligible && r.id !== app.me.id;
/** Bonus score by part, and the grant, for the details panel. */
function rewardFacts(r, m, cur) {
  const b = r.bonus, g = r.grant; if (!b && !g) return '';
  return `<h3>${t('Bonus and incentives')}</h3>${b ? bonusHow(b, r.currency) : ''}${g ? `<dl>${fact('Grant', g.value ? `${m(g.value)} ${cur}${g.units === null ? '' : ` · ${fmt(g.units)} ${t('Units')}`}` : '–')}${fact('Guideline', `${ltr(`${g.guide[0]}–${g.guide[2]}%`)} · ${t('Target')} ${pct(g.guide[1], 0)}`)}</dl>` : ''}`;
}
const STEPS = () => ({
  compa: t('Basic {salary} ÷ range midpoint {mid} = compa-ratio {r}'), guide: t('Rating {perf} in band {band}: guideline {min}% to {max}%, target {target}%'), fitted: t('Target scaled to your budget ({factor}×): {r}%'),
  merit: t('Merit: {salary} × {pct}% = {r}'), promo: t('Promotion to G{grade}: {after} × {pct}% = {r}'), promoMin: t('Promotion to G{grade}: raised to the new range minimum {min}, which adds {r}'), equity: t('Equity adjustment from HR: {salary} × {pct}% = {r}'), basic: t('New basic: {salary} + {up} = {r}'),
  allow: t('Allowances rise with basic: {up} × {allow} ÷ {salary} = {r}'), cost: t('Cost: increase {recurring} + allowances {allow} + lump sum {lump} = {r}'), base: t('In the plan currency: {cost} ÷ {fx} = {r}'),
});
const PLAIN = new Set(['perf', 'grade', 'pct', 'factor', 'fx']);
function stepsHtml(steps, r) {
  const S = STEPS(), show = (s) => tf(S[s.k], Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'k').map(([k, v]) => [k, ltr(typeof v !== 'number' ? esc(v) : PLAIN.has(k) || ['compa', 'guide', 'fitted'].includes(s.k) && !['salary', 'mid'].includes(k) ? String(v) : money(v, s.k === 'base' && k === 'r' ? sheet.cycle.currency : r.currency))])));
  const all = steps.flatMap((s) => (s.k === 'guide' && s.factor !== 1 ? [s, { ...s, k: 'fitted' }] : [s]));
  return all.length ? `<ol class="calc">${all.map((s) => `<li>${show(s)}</li>`).join('')}</ol>` : `<p class="sub">${t('Not eligible')}</p>`;
}
async function fillDetail(d, r) {
  const a = $('[data-close]', d), n = $('.dlg-n', d); if (a) a.onclick = () => d.close('');
  if (n) mountDraft(d, n, { sheet, r, onSave: async (note) => { const was = { note: seen.get(`${r.id}|note`) ?? '' }; sheet = await api(`/worksheet/${sheet.manager.id}/${r.id}`, { method: 'PUT', body: { note, was } }); redraw(); patch(); } });
  const id = sheet.manager.id, x = await api(`/worksheet/${id}/person/${r.id}`), act = { HIRE: t('Hired'), PROMOTION: t('Promotion'), CHANGE_SALARY: t('Salary change') };
  $('[data-steps]', d).outerHTML = stepsHtml(x.steps, r);
  $('[data-hist]', d).outerHTML = x.historyError ? `<p class="flag warn">${icon('warn')}${t('Salary history is not available right now.')}</p>` : tw(`<table><thead><tr><th>${t('From')}</th><th>${t('Reason')}</th><th class="n">${t('Basic')} (${esc(r.currency)})</th><th class="n">${t('Change')}</th></tr></thead><tbody>${x.history.map((h) => `<tr><td>${day(h.from)}</td><td>${act[h.action] || esc(h.action || '–')}</td><td class="n">${money(h.basic, h.currency)}</td><td class="n">${h.pct == null ? '–' : pct(h.pct)}</td></tr>`).join('')}</tbody></table>`, t('Salary history'));
  mountThread(d, $('[data-talk]', d), { id, emp: r.id, list: x.comments, onPost: (all) => posted(all) });
}
/** Keep the counters on the page right after a comment. */
function posted(all) { sheet.comments = all.length; for (const r of sheet.rows) r.comments = all.filter((c) => c.empId === r.id).length; $('#ws-talk-n').textContent = all.length; patch(); }
const replace = (s) => { sheet = s; redraw(); patch(); msg(''); };
/** Text cells starting with = + - @ would run as formulas in Excel, so neutralise them. */
const csv = (v) => (typeof v === 'number' ? v : `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replace(/"/g, '""')}"`);
export const ACTIONS = {
  'ws-detail': (el) => detail(rowOf(el)),
  'ws-target': (el) => { const r = rowOf(el), i = $('[data-k=merit]', el.closest('tr')); i.value = Math.min(r.guideline.max, Math.round(r.guideline.target * 10) / 10); return save(i); },
  'ws-sort': (el) => { const k = el.dataset.sort; view.dir = view.sort === k ? -view.dir : 1; view.sort = k; redraw(); $(`[data-sort=${k}]`)?.focus(); },
  'ws-talk': () => openComments(sheet, posted),
  'ws-model': async () => { await queue; openModels(sheet, replace); },
  'ws-upload': async () => { await queue; openUpload(sheet, replace); },
  'ws-guide': async () => { await queue; sheet = await api(`/worksheet/${sheet.manager.id}/apply-guidelines`, { method: 'POST', body: {} }); redraw(); patch(); msg(''); toast(t('Guidelines applied')); },
  'ws-submit': async () => {
    await queue; const id = sheet.manager.id, c = await api(`/worksheet/${id}/check`), b = sheet.budget, todo = sheet.rows.filter((r) => r.eligible && !planned(r)).length;
    const list = (a, cls) => `<ul class="issues">${a.slice(0, 8).map((x) => `<li class="flag ${cls}">${icon(cls === 'error' ? 'error' : 'warn')}<span><b>${esc(x.emp)}</b> ${esc(flagMsg(x))}</span></li>`).join('')}${a.length > 8 ? `<li>${ltr('+' + (a.length - 8))}</li>` : ''}</ul>`;
    const body = `<dl>${fact('Allocated', `${fmt(b.directSpend)} ${t('of')} ${fmt(b.direct)} AED`)}${sheet.equity.n ? fact('Equity adjustments', `${fmt(sheet.equity.cost)} AED`) : ''}${rewardParts().map(({ l, x }) => `<div><dt>${l}</dt><dd>${fmt(x.spend)} ${t('of')} ${fmt(x.budget)} AED</dd></div>`).join('')}${fact('Not planned yet', fmt(todo))}</dl>${c.over ? `<p class="flag warn">${icon('warn')}${t('This worksheet is over budget.')}</p>` : ''}${c.blockers.length ? `<h3>${t('Fix before submitting')}</h3>${list(c.blockers, 'error')}` : ''}${c.warnings.length ? `<h3>${t('Worth a second look')}</h3>${list(c.warnings, 'warn')}` : ''}${!c.blockers.length && !c.warnings.length && !c.over ? `<p>${t('No issues found.')}</p>` : ''}`;
    if (!(await ask({ title: t('Review and submit'), body, ok: c.blockers.length ? null : t('Submit') }))) return;
    await api(`/worksheet/${id}/submit`, { method: 'POST' }); toast(t('Submitted')); return 'render';
  },
  'ws-csv': async () => {
    await queue;
    const H = ['Employee ID', 'Name', 'Title', 'Grade', 'Rating', 'Currency', 'Basic', 'Compa-ratio', 'Guideline min %', 'Guideline max %', 'Merit %', 'Promotion grade', 'Promotion %', 'Lump sum', 'Equity %', 'New basic', 'Increase %', 'Bonus score %', 'Bonus', 'Grant %', 'Grant value', 'Note', 'Flags'];
    const lines = rowsShown().map((r) => [r.id, r.name, r.title, r.grade, r.perf, r.currency, r.salary, r.compa, r.guideline.min, r.guideline.max, r.input.merit ?? '', r.input.promoTo ?? '', r.input.promoPct ?? '', r.input.lump ?? '', r.input.equity ?? '', r.result.newSalary, r.result.totalPct, r.input.bonus ?? '', r.bonus?.amount ?? '', r.input.grant ?? '', r.grant?.value ?? '', r.input.note || '', r.flags.map((f) => f.msg).join('; ')].map(csv).join(','));
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + [H.map(csv).join(','), ...lines].join('\r\n')], { type: 'text/csv' })); a.download = `worksheet-${sheet.manager.id}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};
export function onChange(el) {
  if (el.dataset.k) return save(el);
  if (el.dataset.col) { el.checked ? hidden.delete(el.dataset.col) : hidden.add(el.dataset.col); pref.set('ws-hidden', [...hidden].join(',')); return redraw(); }
  if (el.id === 'ws-cur') { shownIn = el.value; pref.set('ws-cur', shownIn); redraw(); patch(); }
  if (el.id === 'ws-sort') { view.sort = el.value; view.dir = ['', 'name', 'range'].includes(el.value) ? 1 : -1; redraw(); }
  if (el.id === 'ws-perf') { view.perf = el.value; redraw(); }
  if (el.id === 'ws-only') { view.only = el.value; redraw(); }
}
export function onInput(el) { if (el.id === 'ws-q') { view.q = el.value; redraw(); } }
export function onKey(e) {
  const k = e.target.dataset?.k; if (!k) return;
  const step = e.key === 'ArrowUp' ? -1 : e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : 0; if (!step || (e.target.tagName === 'SELECT' && e.key !== 'Enter')) return;
  const all = $$(`#ws-table [data-k=${k}]`), n = all[all.indexOf(e.target) + step]; if (n) { e.preventDefault(); n.focus(); n.select?.(); }
}
