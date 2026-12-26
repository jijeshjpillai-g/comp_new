// Calibration sessions, pay equity, market data and pay ranges.
import { $, $$, app, api, t, tf, esc, nm, fmt, money, ltr, pct, day, chip, tw, card, kpi, head, empty, table, hbars, asTable, meter, toast, ask, icon } from './ui.js';
import { guard, csvCells } from './team.js';

const signed = (n, d = 1) => (n == null ? '–' : ltr(`${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(n).toFixed(d)}%`));
const place = (o) => esc(app.lang === 'ar' ? o.countryNameAr || o.nameAr || o.countryName || o.name : o.countryName || o.name);
const editState = (s) => ['planning', 'calibration'].includes(s);
const note = (text) => `<p class="flag warn">${icon('warn')}<span>${text}</span></p>`;

/* ================ calibration ================ */
let ses = null, cell = null, find = '';
const POT = ['High', 'Medium', 'Low'], PERF = [['Low', [1, 2]], ['Solid', [3]], ['High', [4, 5]]];
const colOf = (p) => (p < 3 ? 0 : p === 3 ? 1 : 2), moved = (r) => r.perf !== r.from.perf || r.potential !== r.from.potential;
const arrow = (a, b) => (a === b ? esc(b) : `<s class="sub">${esc(a)}</s> <b>${esc(b)}</b>`);
const grid = () => `<div class="nine" role="group" aria-label="${t('Performance and potential')}"><span class="ax y">${t('Potential')}</span>${POT.map((pot, y) => `<span class="lb y">${t(pot)}</span>${PERF.map(([name], x) => { const n = ses.rows.filter((r) => r.potential === pot && colOf(r.perf) === x), k = `${pot}|${x}`; return `<button type="button" class="cell c${x + 2 - y}" data-act="cal-cell" data-cell="${k}" aria-pressed="${cell === k}" aria-label="${t('Performance')} ${t(name)}, ${t('Potential')} ${t(pot)}: ${n.length} ${t('people')}"><b>${n.length}</b><small>${ses.rows.length ? pct((n.length / ses.rows.length) * 100, 0) : ''}</small></button>`; }).join('')}`).join('')}<i></i>${PERF.map(([name, r]) => `<span class="lb">${t(name)} <small>${ltr(r.length > 1 ? `${r[0]}–${r.at(-1)}` : r[0])}</small></span>`).join('')}<span class="ax x">${t('Performance')}</span></div>`;
const share = (list) => { const n = list.reduce((a, b) => a + b, 0) || 1; return list.map((x) => (x / n) * 100); };
function curve() {
  const b = share(ses.before), a = share(ses.after);
  return hbars([5, 4, 3, 2, 1].map((p) => ({ label: `${t('Rating')} ${p}`, value: a[p - 1], base: b[p - 1], target: ses.target[p], text: pct(a[p - 1], 0), tip: `${t('Rating')} ${p}: ${t('Before')} ${ses.before[p - 1]}, ${t('After')} ${ses.after[p - 1]}, ${t('Target')} ${ses.target[p]}%` })), { legend: [['b0', t('Before')], ['b1', t('After')]] })
    + asTable(table([t('Rating'), [t('Before'), 'n'], [t('After'), 'n'], [t('Target'), 'n']], [5, 4, 3, 2, 1].map((p) => `<tr><td>${p}</td><td class="n">${ses.before[p - 1]} (${pct(b[p - 1], 0)})</td><td class="n">${ses.after[p - 1]} (${pct(a[p - 1], 0)})</td><td class="n">${pct(ses.target[p], 0)}</td></tr>`)), t('Rating distribution'));
}
function peopleList() {
  const q = find.trim().toLowerCase(), list = ses.rows.filter((r) => (!cell || (cell === 'moved' ? moved(r) : `${r.potential}|${colOf(r.perf)}` === cell)) && (!q || `${r.name} ${r.nameAr || ''} ${r.title} ${r.manager}`.toLowerCase().includes(q)));
  return `${tw(table([t('Employee'), t('Manager'), [t('Grade'), 'n'], t('Rating'), t('Potential'), [t('Compa'), 'n'], [t('Merit %'), 'n'], ...(ses.canMove ? [''] : [])], list.slice(0, 60).map((r) => `<tr><td><b>${nm(r)}</b><small>${esc(r.title)}</small></td><td>${esc(r.manager)}</td><td class="n">G${r.grade}</td><td>${arrow(r.from.perf, r.perf)}</td><td>${arrow(t(r.from.potential), t(r.potential))}</td><td class="n">${r.compa.toFixed(2)}</td><td class="n">${r.merit ? pct(r.merit) : '–'}</td>${ses.canMove ? `<td><button class="sec" data-act="cal-move" data-id="${esc(r.id)}" aria-label="${t('Change')} – ${esc(r.name)}">${t('Change')}</button></td>` : ''}</tr>`), t('No one matches these filters')), t('People'))}<p class="sub">${t('Showing')} ${ltr(`${Math.min(60, list.length)} / ${list.length}`)}</p>`;
}
function sessionHtml() {
  const n = ses.rows.filter(moved).length, sub = `${nm(ses.scope)} · ${esc(ses.scope.title)} · ${ltr(`G${ses.minGrade}–G${ses.maxGrade}`)} · ${ses.closedAt ? chip(ses.applied ? 'applied' : 'discarded', ses.applied ? 'ok' : '') : chip('open', 'info')}`;
  if (ses.closedAt) return `${head(`<i>${t('Calibration –')}</i> ${esc(ses.name)}`, sub, `<a class="btn sec" href="#/calibration">${t('All sessions')}</a>`)}${card(t('Rating distribution'), curve(), { sub: `${t('Closed by')} ${esc(ses.closedBy)} · ${day(ses.closedAt)}` })}${card(t('Changes'), tw(table([t('Employee'), t('Rating'), t('Potential'), t('Reason'), t('Who')], ses.changes.map((r) => `<tr><td><b>${nm(r)}</b><small>${esc(r.title)}</small></td><td>${arrow(r.from.perf, r.perf)}</td><td>${arrow(t(r.from.potential), t(r.potential))}</td><td class="wrap">${esc(r.reason)}</td><td>${esc(r.by)}</td></tr>`)), t('Changes')))}`;
  return `${head(`<i>${t('Calibration –')}</i> ${esc(ses.name)}`, sub, `<a class="btn sec" href="#/calibration">${t('All sessions')}</a>${ses.canClose ? `<button data-act="cal-close">${t('Close session')}</button>` : ''}`)}<div id="msg" role="status"></div>
  ${ses.you ? note(t('You are in this group, so you are not shown and cannot change your own rating.')) : ''}
  <div class="two">${card(t('Performance and potential'), grid(), { sub: t('Select a box to see the people in it.') })}${card(t('Rating distribution'), curve(), { sub: t('The marker shows the target. It is a guide, not a quota.') })}</div>
  ${card(t('People'), `<div class="tools"><label class="find">${icon('search')}<input type="search" id="cal-q" value="${esc(find)}" aria-label="${t('Find an employee')}" placeholder="${t('Find an employee')}"></label><button class="${cell === 'moved' ? 'blue' : 'sec'}" data-act="cal-cell" data-cell="moved" aria-pressed="${cell === 'moved'}">${t('Changed')} ${n}</button>${cell ? `<button class="sec" data-act="cal-cell" data-cell="">${t('Show everyone')}</button>` : ''}</div><div id="cal-list">${peopleList()}</div>`)}`;
}
const redrawSession = () => { $('#view').innerHTML = sessionHtml(); };
function moveDialog(r) {
  const opt = (v, l, sel) => `<option value="${v}" ${sel ? 'selected' : ''}>${l}</option>`, was = { perf: r.perf, potential: r.potential };
  return ask({ title: nm(r), body: `<p class="sub">${esc(r.title)} · ${t('Now')}: ${t('Rating')} ${r.from.perf}, ${t('Potential')} ${t(r.from.potential)}</p><div class="dlg-e"></div><div class="form"><label class="fld">${t('Rating')}<select data-p>${[5, 4, 3, 2, 1].map((p) => opt(p, p, p === r.perf)).join('')}</select></label><label class="fld">${t('Potential')}<select data-t>${POT.map((p) => opt(p, t(p), p === r.potential)).join('')}</select></label></div><p class="sub" data-g></p><label class="fld">${t('Reason')}<textarea rows="3" maxlength="500" data-r>${esc(r.reason)}</textarea></label><div class="dlg-a"><button type="button" data-save>${t('Save change')}</button></div>`,
    onOpen: (d) => {
      const g = () => { const [lo, hi] = r.guides[$('[data-p]', d).value - 1]; $('[data-g]', d).innerHTML = `${t('Merit guideline with this rating')}: ${ltr(`${lo}–${hi}%`)}`; }; g(); $('[data-p]', d).onchange = g;
      $('[data-save]', d).onclick = guard(d, async () => { const s = await api(`/calibration/${ses.id}/move`, { method: 'POST', body: { emp: r.id, perf: $('[data-p]', d).value, potential: $('[data-t]', d).value, reason: $('[data-r]', d).value, was } }); ses = s; d.close(''); redrawSession(); toast(t('Saved')); });
    } });
}
const createDialog = (target) => ask({ wide: true, title: t('New calibration session'), body: `<div class="dlg-e"></div><label class="fld">${t('Session name')}<input type="text" maxlength="80" data-n></label><div class="form two2"><label class="fld">${t('Lowest grade')}<select data-lo>${[1, 2, 3, 4, 5, 6, 7, 8].map((g) => `<option ${g === 3 ? 'selected' : ''} value="${g}">G${g}</option>`).join('')}</select></label><label class="fld">${t('Highest grade')}<select data-hi>${[1, 2, 3, 4, 5, 6, 7, 8].map((g) => `<option ${g === 6 ? 'selected' : ''} value="${g}">G${g}</option>`).join('')}</select></label></div>
  <label class="fld">${t('Find the leader of the organization')}<input type="search" data-q autocomplete="off"></label><div class="picks" data-out role="radiogroup" aria-label="${t('Organization')}"></div>
  <h3>${t('Target curve %')}</h3><div class="form five">${[5, 4, 3, 2, 1].map((p) => `<label class="fld">${t('Rating')} ${p}<input type="number" min="0" max="100" step="1" data-c="${p}" value="${target[p]}"></label>`).join('')}</div><p class="sub">${t('5 to 500 people per session. Nothing changes until you close it.')}</p><div class="dlg-a"><button type="button" data-go>${t('Create session')}</button></div>`,
  onOpen: (d) => {
    const q = (s) => $(s, d); let timer, n = 0;
    const search = guard(d, async () => { const my = ++n, chosen = q('input[name=org]:checked')?.value, list = await api(`/calibration/orgs?q=${encodeURIComponent(q('[data-q]').value)}&minGrade=${q('[data-lo]').value}&maxGrade=${q('[data-hi]').value}`); if (my !== n) return; q('[data-out]').innerHTML = list.map((x) => `<label><input type="radio" name="org" value="${esc(x.id)}" ${x.id === chosen ? 'checked' : ''} ${x.people < 5 || x.people > 500 ? 'disabled' : ''}><span><b>${nm(x)}</b> <small>${esc(x.title)} · ${fmt(x.people)} ${t('people')}</small></span></label>`).join('') || (q('[data-q]').value.trim().length > 1 ? `<p class="sub">${t('No one found')}</p>` : ''); });
    d.addEventListener('input', (e) => { if (e.target.matches('[data-q],[data-lo],[data-hi]')) { clearTimeout(timer); timer = setTimeout(search, 250); } });
    q('[data-go]').onclick = guard(d, async () => { const org = q('input[name=org]:checked')?.value; if (!org) throw new Error(t('Choose an organization first')); const s = await api('/calibration', { method: 'POST', body: { name: q('[data-n]').value, scope: org, minGrade: q('[data-lo]').value, maxGrade: q('[data-hi]').value, target: Object.fromEntries($$('[data-c]', d).map((i) => [i.dataset.c, i.value])) } }); d.close(''); location.hash = '#/calibration/' + s.id; });
  } });
let calList = null;

/* ================ pay equity ================ */
let eqv = { dim: 'gender', scope: '', rating: false }, eq = null, eqShow = 'found';
const SIDES = () => ({ gender: [t('Women'), t('Men')], nationality: [t('Nationals'), t('Expats')] }), STATUS = { gap: ['Gap', 'err'], watch: ['Watch', 'warn'], ok: ['No gap', 'ok'], few: ['Too few people', ''] };
const job = (g) => `${esc(g.family)} · G${g.grade}`;
const eqRows = () => eq.groups.filter((g) => (eqShow === 'all' ? true : eqShow === 'found' ? ['gap', 'watch'].includes(g.status) : g.status === eqShow));
function eqTable() {
  const [a, b] = SIDES()[eq.dim], hr = app.me.role === 'hr' && eq.canFix, list = eqRows(), can = (g) => ['gap', 'watch'].includes(g.status) || g.equity > 0;
  return `${tw(table([...(hr ? [`<input type="checkbox" data-eq-all aria-label="${t('Select all')}">`] : []), t('Comparable group'), [a, 'n'], [b, 'n'], [t('Gap today'), 'n'], t('Result'), [t('With planned pay'), 'n'], [t('Adjustments (AED)'), 'n']], list.slice(0, 80).map((g) => `<tr>${hr ? `<td class="pick">${can(g) ? `<input type="checkbox" data-eq="${esc(g.key)}" aria-label="${t('Select')} – ${job(g)} ${place(g)}">` : ''}</td>` : ''}<td><b>${job(g)}</b><small>${place(g)}</small></td><td class="n">${fmt(g.na)}</td><td class="n">${fmt(g.nb)}</td><td class="n">${signed(g.gap)}</td><td>${chip(...STATUS[g.status])}</td><td class="n">${signed(g.after)}</td><td class="n">${g.equity ? fmt(g.equity) : '–'}</td></tr>`), t('No groups here')), t('Comparable groups'))}<p class="sub">${t('Showing')} ${ltr(`${Math.min(80, list.length)} / ${list.length}`)}</p>`;
}
const chosen = () => $$('[data-eq]:checked').map((i) => i.dataset.eq);
const eqBody = () => ({ dim: eqv.dim, scope: eqv.scope || undefined, groups: chosen() });
const fixDialog = (body) => ask({ wide: true, title: t('Suggest a fix'), body: `<p class="sub">${t('Raises go to the lower-paid side, to people paid below the other side’s average. Nobody’s pay is reduced.')}</p><div class="dlg-e"></div><div class="form two2"><label class="fld">${t('Bring each gap down to %')}<input type="number" min="0" max="20" step="0.5" value="1" data-target></label><label class="fld">${t('Highest raise per person %')}<input type="number" min="0.5" max="20" step="0.5" value="5" data-cap></label></div><div data-out aria-live="polite">${t('Loading…')}</div><div class="dlg-a"><button type="button" data-apply disabled>${t('Apply adjustments')}</button></div>`,
  onOpen: async (d) => {
    const q = (s) => $(s, d); let n = 0, last = null, timer; const read = () => ({ ...body, target: q('[data-target]').value, cap: q('[data-cap]').value });
    const preview = guard(d, async () => {
      const my = ++n; q('[data-apply]').disabled = true; const r = await api('/equity/fix', { method: 'POST', body: read() }); if (my !== n) return; last = r; const met = r.groups.filter((g) => g.met).length;
      q('[data-out]').innerHTML = `<div class="stats"><div><span>${t('People')}</span><b>${fmt(r.total)}</b></div><div><span>${t('Cost a year')}</span><b>${fmt(r.cost)}</b><small>AED</small></div><div class="${r.over ? 'bad' : ''}"><span>${r.over ? t('Over the equity pool by') : t('Left in the equity pool')}</span><b>${fmt(Math.abs(r.left))}</b><small>AED</small></div><div><span>${t('Groups at target')}</span><b>${ltr(`${met} / ${r.groups.length}`)}</b></div></div>
      ${r.over ? note(t('Choose fewer groups, lower the limits, or raise the pool in HR Cockpit, Settings.')) : ''}${met < r.groups.length ? note(t('Some groups stay above the target because of the raise limit or the top of the pay range.')) : ''}${r.reopen ? note(tf(t('{n} submitted worksheets will need approval again.'), { n: fmt(r.reopen) })) : ''}${r.replaced ? note(tf(t('This replaces earlier adjustments for {n} people in these groups.'), { n: fmt(r.replaced) })) : ''}${r.you ? note(t('You are in one of these groups. You are not included.')) : ''}
      <h3>${t('Groups')}</h3>${tw(table([t('Comparable group'), [t('Gap today'), 'n'], [t('After the fix'), 'n'], [t('People'), 'n']], r.groups.slice(0, 50).map((g) => `<tr><td><b>${job(g)}</b><small>${place(eq.groups.find((x) => x.key === g.key) || { name: g.country })}</small></td><td class="n">${signed(g.before)}</td><td class="n">${signed(g.after)}</td><td class="n">${fmt(g.people)}</td></tr>`)), t('Groups'), 'short')}
      <h3>${t('People')}</h3>${tw(table([t('Employee'), t('Manager'), [t('Raise'), 'n'], [t('Amount'), 'n']], r.people.map((p) => `<tr><td><b>${nm(p)}</b><small>${esc(p.title)}</small></td><td>${esc(p.manager)}</td><td class="n">${pct(p.pct, 2)}</td><td class="n">${money(p.amount, p.currency)} <small>${esc(p.currency)}</small></td></tr>`)), t('People'), 'short')}${r.total > r.people.length ? `<p class="sub">${t('Showing')} ${ltr(`${r.people.length} / ${fmt(r.total)}`)}</p>` : ''}`;
      q('[data-apply]').disabled = r.over || !r.total;
    });
    d.addEventListener('input', (e) => { if (e.target.matches('[data-target],[data-cap]')) { clearTimeout(timer); timer = setTimeout(preview, 300); } });
    q('[data-apply]').onclick = guard(d, async () => { const r = await api('/equity/fix', { method: 'POST', body: { ...read(), apply: true, cost: last.cost } }); d.close(''); toast(tf(t('Adjustments applied for {n} people'), { n: fmt(r.people) })); await app.render(); });
    await preview();
  } });
const range95 = (o) => (o ? `${t('95% range')} ${ltr(`${signed(o.lo)} … ${signed(o.hi)}`)}` : t('Not enough data'));

/* ================ market data and ranges ================ */
let mk = null, built = null, rg = { country: 'AE', family: '', position: 100, spread: 20 };
const mkRows = () => mk.groups.filter((g) => (!rg.country || g.country === rg.country) && (!rg.family || g.family === rg.family));
function mkTable() {
  const by = new Map((built?.rows || []).map((r) => [r.key, r])), bad = new Set((built?.problems || []).map((p) => p.key)), cname = (id) => place(mk.countries.find((c) => c.id === id));
  return tw(table([t('Job'), [t('People'), 'n'], [t('Market P50'), 'n'], [t('Pay vs market'), 'n'], t('Range today'), ...(built ? [[t('New midpoint'), 'n'], t('New range'), [t('Change'), 'n'], [t('Below minimum'), 'n']] : [])], mkRows().map((g) => { const r = by.get(g.key); return `<tr data-g="${esc(g.key)}"><td><b>${job(g)}</b><small>${cname(g.country)}${g.surveyed ? ` · ${t('survey')}` : ''}${g.custom ? ` · ${t('set by HR')}` : ''}</small></td><td class="n">${fmt(g.people)}</td><td class="n">${fmt(g.p50)} <small>${esc(g.currency)}</small></td><td class="n">${pct(g.vsMarket, 0)}</td><td>${ltr(`${fmt(g.min)} – ${fmt(g.mid)} – ${fmt(g.max)}`)}</td>${built ? (r ? `<td class="n"><input class="in wide" inputmode="numeric" data-mid="${esc(g.key)}" value="${r.mid}" aria-label="${t('New midpoint')} – ${job(g)}" ${bad.has(g.key) ? 'aria-invalid="true"' : ''}></td><td>${ltr(`${fmt(r.min)} – ${fmt(r.max)}`)}</td><td class="n">${signed(r.change)}</td><td class="n">${r.below ? fmt(r.below) : '–'}</td>` : '<td></td><td></td><td></td><td></td>') : ''}</tr>`; }), t('No jobs match this selection')), t('Pay ranges'));
}
const mkSummary = () => (built ? `<div class="stats"><div><span>${t('People covered')}</span><b>${fmt(built.people)}</b></div><div class="${built.below ? 'att' : ''}"><span>${t('Below the new minimum')}</span><b>${fmt(built.below)}</b></div><div><span>${t('Cost to bring them up')}</span><b>${fmt(built.cost)}</b><small>AED</small></div><div><span>${t('Above the new maximum')}</span><b>${fmt(built.above)}</b></div></div>${built.problems.length ? note(t('Each grade needs a higher midpoint than the grade below it. Fix the marked rows first.')) : ''}` : '');
let mids = {};
const rangeBody = () => ({ ...rg, mids });
async function preview() { built = await api('/ranges', { method: 'POST', body: rangeBody() }); $('#rg-sum').innerHTML = mkSummary(); $('#rg-out').innerHTML = mkTable(); const b = $('[data-act=rg-apply]'); if (b) b.disabled = !!built.locked || built.problems.length > 0; }
const MHEAD = { family: 'family', 'job family': 'family', country: 'country', grade: 'grade', p25: 'p25', p50: 'p50', median: 'p50', p75: 'p75' };
const csvOut = (name, rows) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map((v) => (typeof v === 'number' ? v : `"${String(v).replace(/"/g, '""')}"`)).join(',')).join('\r\n')], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
const surveyDialog = () => ask({ wide: true, title: t('Upload a market survey'), body: `<ol class="how"><li>${t('Download the template. It lists every job with today’s figures.')}</li><li>${t('Replace P25, P50 and P75 with yearly basic pay from your survey, in local currency.')}</li><li>${t('Save it as CSV UTF-8 and choose it here. Nothing changes until you confirm.')}</li></ol><div class="dlg-e"></div><div class="form"><label class="fld">${t('Survey name')}<input type="text" maxlength="80" data-n></label><label class="fld">${t('Survey date')}<input type="date" data-d max="${esc(mk.effectiveDate)}"></label><label class="fld">${t('Yearly pay movement %')}<input type="number" min="0" max="30" step="0.1" value="3" data-a></label></div><label class="fld">${t('File')}<input type="file" accept=".csv,text/csv" data-csv></label><div data-out aria-live="polite"></div><div class="dlg-a"><button type="button" data-apply disabled>${t('Use this survey')}</button></div>`,
  onOpen: (d) => {
    const q = (s) => $(s, d); let rows = null, n = 0; const body = () => ({ name: q('[data-n]').value, asOf: q('[data-d]').value, ageing: q('[data-a]').value, rows });
    const issues = (l, sev) => `<ul class="issues">${l.slice(0, 15).map((x) => `<li class="flag ${sev}">${icon(sev)}<span><b>${t('Row')} ${x.line} · ${esc(x.label)}</b> ${esc(x.error)}</span></li>`).join('')}${l.length > 15 ? `<li>${ltr('+' + (l.length - 15))}</li>` : ''}</ul>`;
    const check = guard(d, async () => {
      q('[data-apply]').disabled = true; if (!rows) return; if (!q('[data-n]').value.trim() || !q('[data-d]').value) { q('[data-out]').innerHTML = `<p class="sub">${t('Fill in the survey name and date to check the file.')}</p>`; return; }
      const my = ++n, r = await api('/market/import', { method: 'POST', body: body() }); if (my !== n) return;
      q('[data-out]').innerHTML = `${r.errors.length ? `<h3>${t('Fix these rows first')}</h3>${issues(r.errors, 'error')}` : ''}${r.warnings.length ? `<h3>${t('Worth a second look')}</h3>${issues(r.warnings, 'warn')}` : ''}<div class="stats"><div><span>${t('Jobs in the file')}</span><b>${fmt(r.jobs)}</b></div><div><span>${t('Jobs matched')}</span><b>${fmt(r.matched)}</b></div><div><span>${t('People covered')}</span><b>${fmt(r.people)}</b></div><div class="${r.missing ? 'att' : ''}"><span>${t('Jobs without survey data')}</span><b>${fmt(r.missing)}</b></div></div>`; q('[data-apply]').disabled = r.errors.length > 0 || !r.matched;
    });
    q('[data-csv]').onchange = guard(d, async (e) => {
      rows = null; q('[data-out]').innerHTML = ''; q('[data-apply]').disabled = true; const f = e.target.files[0]; if (!f) return; let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()); } catch { throw new Error(t('This file is not CSV UTF-8. In Excel, choose Save As and then CSV UTF-8.')); }
      if (text.startsWith('PK')) throw new Error(t('This file is not CSV UTF-8. In Excel, choose Save As and then CSV UTF-8.')); const all = csvCells(text), cols = (all.shift() || []).map((h) => MHEAD[h.trim().toLowerCase()]); if (!['family', 'country', 'grade', 'p25', 'p50', 'p75'].every((k) => cols.includes(k))) throw new Error(t('The file needs the columns Family, Country, Grade, P25, P50 and P75.'));
      rows = all.map((r, i) => ({ r, line: i + 2 })).filter(({ r }) => r.some((x) => x.trim())).map(({ r, line }) => { const o = { line }; cols.forEach((k, j) => { if (k) o[k] = (r[j] ?? '').trim().replace(/^(\d[\d,]*)(\.\d+)?$/, (m) => m.replace(/,/g, '')); }); return o; }); await check();
    });
    for (const s of ['[data-n]', '[data-d]', '[data-a]']) q(s).onchange = check;
    q('[data-apply]').onclick = guard(d, async () => { await api('/market/import', { method: 'POST', body: { ...body(), apply: true } }); d.close(''); toast(t('Survey in use')); await app.render(); });
  } });

/* ================ pages ================ */
export const PAGES = {
  async calibration(arg) {
    if (arg) { const s = await api('/calibration/' + arg); if (ses?.id !== s.id) { cell = null; find = ''; } ses = s; return sessionHtml(); }
    calList = await api('/calibration'); ses = null;
    return `${head(t('Calibration'), t('Compare ratings and potential side by side, agree changes, then apply them together.'), calList.canCreate ? `<button data-act="cal-new">${t('New session')}</button>` : '')}<div id="msg" role="status"></div>
    ${card('', calList.sessions.length ? tw(table([t('Session'), t('Organization'), t('Grades'), [t('People'), 'n'], [t('Changed'), 'n'], t('Status')], calList.sessions.map((s) => `<tr><td><a href="#/calibration/${s.id}">${esc(s.name)}</a><small>${esc(s.by)} · ${day(s.at)}</small></td><td>${nm(s.scope)}<small>${esc(s.scope.title)}</small></td><td>${ltr(`G${s.minGrade}–G${s.maxGrade}`)}</td><td class="n">${fmt(s.people)}</td><td class="n">${fmt(s.changed)}</td><td>${s.closedAt ? chip(s.applied ? 'applied' : 'discarded', s.applied ? 'ok' : '') : chip('open', 'info')}</td></tr>`)), t('Calibration')) : empty(app.me.role === 'hr' ? (calList.canCreate ? t('No sessions yet') : t('Sessions can be created during planning and calibration.')) : t('No sessions include your organization yet')))}`;
  },
  async equity() {
    eq = await api(`/equity?dim=${eqv.dim}&scope=${encodeURIComponent(eqv.scope)}&rating=${eqv.rating ? 1 : 0}`); const [a, b] = SIDES()[eq.dim], n = (s) => eq.groups.filter((g) => g.status === s).length, hr = app.me.role === 'hr';
    const opt = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${l}</option>`;
    return `${head(t('Pay equity'), t('Are people in comparable jobs paid the same?'), hr ? `<button data-act="eq-fix" disabled>${t('Suggest a fix')} <b>0</b></button>` : '')}<div id="msg" role="status"></div>
    <div class="tools"><select id="eq-dim" aria-label="${t('Compare')}">${opt('gender', t('Women and men'), eq.dim === 'gender')}${opt('nationality', t('Nationals and expats'), eq.dim === 'nationality')}</select><select id="eq-scope" aria-label="${t('Organization')}">${eq.scopes.map((s, i) => opt(i ? s.id : '', i ? `${esc(s.title)} · ${nm(s)}` : t('Whole company'), s.id === eq.scope)).join('')}</select><label class="chk"><input type="checkbox" id="eq-rating" ${eq.rating ? 'checked' : ''}> ${t('Also allow for rating')}</label></div>
    <div class="grid">${kpi('Adjusted gap', signed(eq.today.adjusted?.gap), range95(eq.today.adjusted))}${kpi('With planned pay', signed(eq.planned.adjusted?.gap), t('Merit entered so far, plus adjustments'))}${kpi('Raw gap', signed(eq.today.raw), t('Before allowing for job, grade and country'))}${kpi('Equity pool used', compactAed(eq.pool.cost), `${meter(eq.pool.cost, eq.pool.total, t('Equity pool used'))}${t('of')} ${fmt(eq.pool.total)} AED`)}</div>
    ${card(t('Comparable groups'), `<div class="tools"><select id="eq-show" aria-label="${t('Show')}">${opt('found', `${t('Gap or watch')} (${n('gap') + n('watch')})`, eqShow === 'found')}${opt('ok', `${t('No gap')} (${n('ok')})`, eqShow === 'ok')}${opt('few', `${t('Too few people')} (${n('few')})`, eqShow === 'few')}${opt('all', `${t('All groups')} (${eq.groups.length})`, eqShow === 'all')}</select><span class="sp"></span>${hr && eq.pool.n ? `<button class="sec" data-act="eq-clear" disabled>${t('Remove adjustments')}</button>` : ''}</div><div id="eq-out">${eqTable()}</div>`, { sub: tf(t('Same job family, grade and country. A minus sign means {a} are paid less than {b}.'), { a: a.toLowerCase(), b: b.toLowerCase() }) })}
    ${card(t('How to read this'), `<ul class="how"><li>${t('Gap: at least 1%, and unlikely to be chance.')}</li><li>${t('Watch: at least 1%, but it could be chance.')}</li><li>${t('Groups with fewer than 5 people on either side show no figure, to protect privacy.')}</li><li>${t('Adjusted gap compares people within their group and allows for years of service.')}</li></ul>${note(t('This method needs sign-off from a compensation specialist and legal counsel before you use it with real pay.'))}`)}`;
  },
  async market() {
    mk = await api('/market'); built = null; mids = {}; if (!mk.groups.some((g) => g.country === rg.country)) rg.country = ''; const s = mk.survey, fams = [...new Set(mk.groups.map((g) => g.family))].sort(), n = (k, l, v, a) => `<label class="fld">${t(l)}<input type="number" data-rg="${k}" value="${v}" ${a}></label>`;
    return `${head(t('Market and pay ranges'), t('Compare pay with the market and rebuild pay ranges.'), `<button data-act="rg-apply" disabled>${t('Apply ranges')}</button>`)}<div id="msg" role="status"></div>
    ${card(t('Market survey'), `${s ? `<dl><div><dt>${t('Survey name')}</dt><dd>${esc(s.name)}</dd></div><div><dt>${t('Survey date')}</dt><dd>${day(s.asOf)}</dd></div><div><dt>${t('Yearly pay movement %')}</dt><dd>${pct(s.ageing)}</dd></div><div><dt>${t('Jobs in the file')}</dt><dd>${fmt(s.rows)}</dd></div></dl>` : `<p class="sub">${t('No survey yet. Market figures are invented sample data.')}</p>`}<div class="row gap"><button class="blue" data-act="mk-upload">${icon('upload')}${t('Upload a market survey')}</button><button class="sec" data-act="mk-template">${icon('download')}${t('Download template')}</button></div>`)}
    ${card(t('Pay ranges'), `<div class="form"><label class="fld">${t('Country')}<select data-rg="country"><option value="">${t('All countries')}</option>${mk.countries.map((c) => `<option value="${c.id}" ${rg.country === c.id ? 'selected' : ''}>${place(c)}</option>`).join('')}</select></label><label class="fld">${t('Job family')}<select data-rg="family"><option value="">${t('All job families')}</option>${fams.map((f) => `<option ${rg.family === f ? 'selected' : ''} value="${esc(f)}">${esc(f)}</option>`).join('')}</select></label>${n('position', 'Midpoint as % of market P50', rg.position, 'min="50" max="150" step="1"')}${n('spread', 'Range width ± %', rg.spread, 'min="5" max="60" step="1"')}</div><button class="blue" data-act="rg-preview">${t('Build ranges')}</button>${mk.locked ? note(esc(mk.locked)) : ''}<div id="rg-sum" aria-live="polite"></div><div id="rg-out">${mkTable()}</div>`, { sub: t('Building shows a preview. Pay does not change, but guidelines do once you apply.') })}`;
  },
};
const compactAed = (n) => fmt(n);

/* ================ actions ================ */
export const ACTIONS = {
  'cal-new': () => createDialog(calList.target),
  'cal-cell': (b) => { const k = b.dataset.cell; cell = cell === k ? null : k || null; redrawSession(); (k && $(`[data-cell="${k}"]`))?.focus(); if (cell && cell !== 'moved' && innerWidth < 861) $('#cal-list').scrollIntoView({ block: 'center' }); },
  'cal-move': (b) => moveDialog(ses.rows.find((r) => r.id === b.dataset.id)),
  async 'cal-close'() {
    const n = ses.rows.filter(moved).length, r = await ask({ title: t('Close session'), body: `<p>${tf(t('Apply {n} changes? New ratings change merit guidelines, and worksheets already submitted go back for approval.'), { n })}</p><label class="chk"><input type="checkbox" data-drop> ${t('Discard the changes instead')}</label>`, ok: t('Close session'), onOpen: (d) => { $('[data-drop]', d).onchange = (e) => (drop = e.target.checked); } }); let gone = drop; drop = false; if (!r) return;
    await api(`/calibration/${ses.id}/close`, { method: 'POST', body: { apply: !gone, changed: n } }); toast(t('Session closed')); return 'render';
  },
  'eq-fix': () => fixDialog(eqBody()),
  async 'eq-clear'() { if (!(await ask({ title: t('Remove adjustments'), body: `<p>${t('Equity adjustments in the selected groups are removed. Worksheets already submitted go back for approval.')}</p>`, ok: t('Remove adjustments'), danger: true }))) return; const r = await api('/equity/clear', { method: 'POST', body: eqBody() }); toast(tf(t('Adjustments removed for {n} people'), { n: fmt(r.people) })); return 'render'; },
  'mk-upload': () => surveyDialog(),
  'mk-template': () => csvOut('market-survey-template.csv', [['Family', 'Country', 'Grade', 'Currency', 'P25', 'P50', 'P75'], ...mk.groups.map((g) => [g.family, g.country, g.grade, g.currency, g.p25 ?? Math.round(g.p50 * 0.9), g.p50, g.p75 ?? Math.round(g.p50 * 1.1)])]),
  'rg-preview': async () => { mids = {}; await preview(); },
  async 'rg-apply'() { if (!(await ask({ title: t('Apply ranges'), body: `<p>${tf(t('New ranges for {n} people. Their pay does not change, but compa-ratios and merit guidelines do.'), { n: fmt(built.people) })}</p>`, ok: t('Apply ranges') }))) return; await api('/ranges', { method: 'POST', body: { ...rangeBody(), apply: true, cost: built.cost } }); toast(t('Ranges applied')); return 'render'; },
};
let drop = false;
const syncPicks = () => { const n = chosen().length, f = $('[data-act=eq-fix]'), c = $('[data-act=eq-clear]'); if (f) { f.disabled = !n; $('b', f).textContent = n; } if (c) c.disabled = !chosen().some((k) => eq.groups.find((g) => g.key === k)?.equity); };
export async function onChange(el) {
  if (el.id === 'eq-dim') { eqv.dim = el.value; return app.render(); } if (el.id === 'eq-scope') { eqv.scope = el.value; return app.render(); } if (el.id === 'eq-rating') { eqv.rating = el.checked; return app.render(); }
  if (el.id === 'eq-show') { eqShow = el.value; $('#eq-out').innerHTML = eqTable(); syncPicks(); }
  if ('eqAll' in el.dataset) { $$('[data-eq]').forEach((i) => (i.checked = el.checked)); syncPicks(); } if (el.dataset.eq) syncPicks();
  if (el.dataset.rg) { rg[el.dataset.rg] = el.value; mids = {}; if (['country', 'family'].includes(el.dataset.rg)) { built = null; $('#rg-sum').innerHTML = ''; $('#rg-out').innerHTML = mkTable(); $('[data-act=rg-apply]').disabled = true; } else if (built) await preview(); }
  if (el.dataset.mid) { mids[el.dataset.mid] = el.value; await preview(); }
}
export function onInput(el) { if (el.id === 'cal-q') { find = el.value; $('#cal-list').innerHTML = peopleList(); } }
