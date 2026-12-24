// CompFlow SPA – vanilla JS, hash-routed, English/Arabic (RTL). Persona is sent as X-User (demo auth).
import { AR } from './i18n.js';
const $ = (s) => document.querySelector(s);
let lang = localStorage.getItem('lang') || 'en';
const t = (s) => (lang === 'ar' ? AR[s] ?? s : s);
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });   // Latin digits in both languages (common in GCC business UIs)
const fmt = (n) => (n == null ? '–' : nf.format(Math.round(n)));
/** Keep compound numeric values (ranges, dates, signed numbers) in logical order inside RTL text. */
const ltr = (x) => `<bdi dir="ltr">${x}</bdi>`;
const pct = (n) => (n == null ? '–' : ltr(Number(n).toFixed(1) + '%'));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nm = (o) => esc(lang === 'ar' && o?.nameAr ? o.nameAr : o?.name);
let me = null, users = [], seq = 0;

const q = new URLSearchParams(location.search);
if (q.get('as')) localStorage.setItem('user', q.get('as'));
if (q.get('lang')) { lang = q.get('lang') === 'ar' ? 'ar' : 'en'; localStorage.setItem('lang', lang); }
if (q.get('as') || q.get('lang')) history.replaceState(null, '', location.pathname + location.hash);
const applyLang = () => {
  document.documentElement.lang = lang; document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  document.querySelectorAll('[data-i]').forEach((el) => (el.textContent = t(el.dataset.i)));
  $('#lang').value = lang; $('#persona').setAttribute('aria-label', t('Switch persona')); $('#nav').setAttribute('aria-label', t('Main'));
};

async function api(path, opt = {}) {
  const r = await fetch('/api' + path, { method: opt.method || 'GET', headers: { 'X-User': localStorage.getItem('user') || '', 'Content-Type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const txt = await r.text(); let j; try { j = JSON.parse(txt); } catch { j = txt; }
  if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; e.details = j.details; throw e; }
  return j;
}
function toast(m) { const el = $('#toast'); el.textContent = m; el.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (el.style.display = 'none'), 3500); }
const chip = (s) => `<span class="chip ${{ approved: 'ok', submitted: 'info', returned: 'err', in_progress: 'warn' }[s] || ''}">${esc(t(String(s).replace('_', ' ')))}</span>`;
const meter = (v, max) => `<div class="meter ${v > max ? 'over' : ''}" role="img" aria-label="${fmt(v)} / ${fmt(max)}"><i style="width:${Math.min(100, max ? (v / max) * 100 : 0)}%"></i></div>`;
const bar = (l, v, max, txt) => `<div class="bar"><span class="l">${esc(l)}</span><span class="t"><div class="meter"><i style="width:${Math.min(100, max ? (v / max) * 100 : 0)}%"></i></div></span><span class="v">${txt}</span></div>`;
const tw = (html, label) => `<div class="tw" tabindex="0" role="region" aria-label="${esc(label)}">${html}</div>`;

const NAV = {
  manager: [['overview', 'Overview'], ['worksheet', 'Worksheet'], ['budget', 'Budget'], ['approvals', 'Approvals'], ['scenario', 'Scenarios']],
  exec: [['overview', 'Overview'], ['budget', 'Budget'], ['approvals', 'Approvals'], ['scenario', 'Scenarios'], ['hr', 'Cycle & Governance']],
  hr: [['overview', 'Overview'], ['hr', 'HR Cockpit'], ['worksheet', 'Worksheet'], ['budget', 'Budget'], ['approvals', 'Approvals'], ['scenario', 'Scenarios'], ['fusion', 'Fusion'], ['audit', 'Audit']],
  board: [['overview', 'Overview'], ['approvals', 'Approvals'], ['hr', 'Governance'], ['audit', 'Audit']],
};
const route = () => (location.hash.slice(2) || 'overview').split('/');

async function boot() {
  users = await api('/users');
  let id = localStorage.getItem('user');
  if (!users.some((u) => u.id === id)) { id = (users.find((u) => u.role === 'hr') || users[0]).id; localStorage.setItem('user', id); }
  me = await api('/me');
  $('#persona').innerHTML = users.map((u) => `<option value="${esc(u.id)}" ${u.id === id ? 'selected' : ''}>${nm(u)} · ${esc(u.title)}</option>`).join('');
  $('#persona').onchange = (e) => { localStorage.setItem('user', e.target.value); location.hash = '#/overview'; boot(); };
  $('#lang').onchange = (e) => { lang = e.target.value; localStorage.setItem('lang', lang); boot(); };
  applyLang(); render();
}
async function render() {
  const [page, arg] = route(); const my = ++seq;
  $('#nav').innerHTML = NAV[me.role].map(([k, l]) => `<a href="#/${k}" class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''}>${t(l)}</a>`).join('');
  if (!NAV[me.role].some(([k]) => k === page)) { location.hash = '#/overview'; return; }
  try { const html = await PAGES[page](arg || me.scope); if (my === seq) { $('#view').innerHTML = html; bind(page, arg || me.scope); } }
  catch (e) { if (my === seq) $('#view').innerHTML = `<div class="card"><h2>${t('Something went wrong')}</h2><p class="flag error">${esc(e.message)}</p></div>`; }
}
addEventListener('hashchange', () => { if (me) render(); });

const PAGES = {
  async overview(scope) {
    const d = await api('/dashboard/' + scope), k = d.kpi, nat = d.nationalisation;
    return `<h1>${esc(d.cycle.name)}</h1><div class="sub">${nm(d.scope)} · ${esc(d.scope.title)} · ${t('state')}: ${chip(d.cycle.state)} · ${t('effective')} ${ltr(esc(d.cycle.effectiveDate))} · AED</div>
    <div class="grid">${[['Headcount', fmt(k.headcount)], ['Eligible payroll', fmt(k.payroll)], ['Budget', ltr(fmt(k.budget) + ' (' + Number(k.budgetPct).toFixed(1) + '%)')], ['Projected spend', ltr(fmt(k.projected) + ' (' + Number(k.projectedPct).toFixed(1) + '%)')], ['Budget used', pct(k.utilization)], ['Approved orgs', ltr(k.completed + ' / ' + k.nodes)]].map(([l, v]) => `<div class="card kpi"><b>${v}</b><span>${t(l)}</span></div>`).join('')}</div>
    <div class="card"><h2>${t('Budget vs projected')}</h2>${meter(k.projected, k.budget)}</div>
    <div class="card"><h2>${t('Pay for performance')}</h2>${d.perf.map((p) => bar(`${p.perf} – ${t(p.label)}`, p.avgPct, 8, pct(p.avgPct))).join('')}</div>
    <div class="card"><h2>${t('Compa-ratio distribution (before → after)')}</h2>${tw(`<table><thead><tr><th>${t('Band')}</th>${d.compa.bins.map((b) => `<th class="n">${ltr(b)}</th>`).join('')}</tr></thead><tbody><tr><td>${t('Before')}</td>${d.compa.before.map((x) => `<td class="n">${fmt(x)}</td>`).join('')}</tr><tr><td>${t('After')}</td>${d.compa.after.map((x) => `<td class="n">${fmt(x)}</td>`).join('')}</tr></tbody></table>`, t('Compa-ratio distribution (before → after)'))}<p class="sub">${t('Gender pay gap (compa points)')}: ${ltr(d.equity.before + ' → ' + d.equity.after)}</p></div>
    <div class="card"><h2>${t('Nationalisation')}</h2>${tw(`<table><thead><tr><th>${t('Country')}</th><th class="n">${t('HC')}</th><th class="n">${t('Nationals')}</th><th class="n">${t('Share')}</th><th class="n">${t('Target')}</th></tr></thead><tbody>${nat.countries.map((c) => `<tr><td>${esc(lang === 'ar' ? c.nameAr || c.name : c.name)}</td><td class="n">${fmt(c.headcount)}</td><td class="n">${fmt(c.nationals)}</td><td class="n">${c.share}%</td><td class="n">${c.target}%</td></tr>`).join('')}</tbody></table>`, t('Nationalisation'))}
      <p class="sub">${t('Avg increase – nationals')}: ${pct(nat.nationals.avgPct)} · ${t('Avg increase – expats')}: ${pct(nat.expats.avgPct)}</p></div>
    <div class="card"><h2>${t('Organizations')}</h2>${tw(`<table><thead><tr><th>${t('Leader')}</th><th class="n">${t('HC')}</th><th class="n">${t('Budget')}</th><th class="n">${t('Projected')}</th><th>${t('Status')}</th></tr></thead><tbody>${d.orgs.map((o) => `<tr><td><a href="#/overview/${esc(o.id)}">${nm(o)}</a><br><small class="sub">${esc(o.title)}</small></td><td class="n">${fmt(o.headcount)}</td><td class="n">${fmt(o.budget)}</td><td class="n">${fmt(o.projected)}</td><td>${chip(o.status)}</td></tr>`).join('') || `<tr><td colspan="5">${t('No sub-organizations')}</td></tr>`}</tbody></table>`, t('Organizations'))}</div>`;
  },
  async worksheet(id) {
    const target = id === me.scope && me.role !== 'manager' ? (await api('/dashboard/' + id)).orgs[0]?.id || id : id;
    const s = await api('/worksheet/' + target), b = s.budget, cur = s.manager.currency || '';
    return `<h1>${t('Worksheet –')} ${nm(s.manager)}</h1><div class="sub">${esc(s.manager.title)} ${s.manager.site ? '· ' + esc(s.manager.site) : ''} · ${chip(s.status)} ${s.locked ? `<span class="chip warn">${t('locked')}</span>` : ''} ${s.comment ? '· ' + esc(s.comment) : ''} · ${t('Basic only – allowances are fixed')}</div>
    <div class="card"><div class="row"><div class="sp"><b>${fmt(b.directSpend)}</b> ${t('of')} <b>${fmt(b.direct)}</b> AED ${t('direct budget')} (${fmt(b.remaining)} ${t('left')})</div>
    <button class="sec" data-act="guide" ${s.canEdit ? '' : 'disabled'}>${t('Apply guidelines')}</button><button data-act="submit" ${s.canEdit ? '' : 'disabled'}>${t('Submit')}</button></div>${meter(b.directSpend, b.direct)}<div id="msg"></div></div>
    <div class="card" data-mgr="${esc(s.manager.id)}">${tw(`<table><thead><tr><th>${t('Employee')}</th><th>${t('Gr')}</th><th class="n">${t('Perf')}</th><th class="n">${t('Basic')}</th><th class="n">${t('Allowances')}</th><th class="n">${t('Compa')}</th><th class="n">${t('Guideline')}</th><th class="n">${t('Merit %')}</th><th class="n">${t('Promo →')}</th><th class="n">${t('Promo %')}</th><th class="n">${t('Lump')}</th><th class="n">${t('New basic')}</th><th class="n">${t('Total cash')}</th><th>${t('Note')}</th><th>${t('Flags')}</th></tr></thead><tbody>
    ${s.rows.map((r) => `<tr data-id="${esc(r.id)}"><td>${nm(r)} <span class="chip">${t(r.nationality)}</span><br><small class="sub">${esc(r.title)}</small></td><td>G${r.grade}</td><td class="n">${r.perf}</td><td class="n">${fmt(r.salary)} ${esc(r.currency)}</td><td class="n">${fmt(r.housing + r.transport)}</td><td class="n">${r.compa}</td><td class="n">${ltr(r.guideline.min + '–' + r.guideline.target + '–' + r.guideline.max + '%')}</td>
      ${r.eligible ? ['merit', 'promoTo', 'promoPct', 'lump'].map((k) => `<td class="n"><input class="in" inputmode="decimal" aria-label="${esc(k)} – ${esc(r.name)}" data-k="${k}" value="${esc(r.input[k] ?? '')}" ${s.canEdit ? '' : 'disabled'}></td>`).join('') : `<td colspan="4"><span class="chip">${esc(t(r.ineligibleReason))}</span></td>`}
      <td class="n">${fmt(r.result.newSalary)}</td><td class="n">${fmt(r.totalCashAfter)}</td><td>${r.eligible ? `<input aria-label="${t('Note')} – ${esc(r.name)}" data-k="note" value="${esc(r.input.note || '')}" ${s.canEdit ? '' : 'disabled'}>` : ''}</td><td>${r.flags.map((f) => `<div class="flag ${esc(f.severity)}">${esc(f.msg)}</div>`).join('')}</td></tr>`).join('')}</tbody></table>`, t('Worksheet'))}</div>`;
  },
  async budget(id) {
    const v = await api('/budget/' + id);
    return `<h1>${t('Budget –')} ${nm(v)}</h1><div class="sub">${t('Org budget')} ${fmt(v.org)} · ${t('passed down')} ${fmt(v.passed)} · ${t('kept for direct reports')} ${fmt(v.direct)} (AED)</div>
    <div class="card">${tw(`<table><thead><tr><th>${t('Sub-organization')}</th><th class="n">${t('HC')}</th><th class="n">${t('Payroll')}</th><th class="n">${t('Guideline need')}</th><th class="n">${t('Budget')}</th><th class="n">${t('Projected')}</th><th>${t('Status')}</th></tr></thead><tbody>
    ${v.children.map((c) => `<tr><td><a href="#/budget/${esc(c.id)}">${nm(c)}</a></td><td class="n">${fmt(c.headcount)}</td><td class="n">${fmt(c.payroll)}</td><td class="n">${fmt(c.guidelineNeed)}</td><td class="n"><input class="in" style="width:110px" aria-label="${t('Budget')} – ${esc(c.name)}" data-bud="${esc(c.id)}" value="${Math.round(c.budget)}" ${v.editable ? '' : 'disabled'}></td><td class="n">${fmt(c.projected)}</td><td>${chip(c.status)}</td></tr>`).join('') || `<tr><td colspan="7">${t('No sub-organizations')}</td></tr>`}</tbody></table>`, t('Budget'))}</div>
    ${v.children.length && v.editable ? `<button data-act="savebud">${t('Save allocation')}</button> <span id="msg"></span>` : ''}`;
  },
  async approvals() {
    const list = me.role === 'manager' ? (await api('/dashboard/' + me.scope)).pending : (await api('/progress?status=submitted&limit=100')).map((p) => ({ id: p.id, name: p.name, nameAr: p.nameAr }));
    return `<h1>${t('Approvals')}</h1><div class="sub">${t('Worksheets awaiting your decision. You cannot approve a worksheet that decides your own pay.')}</div>
    <div class="card">${tw(`<table><thead><tr><th>${t('Organization')}</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td>${nm(p)}</td><td><button data-approve="${esc(p.id)}">${t('Approve')}</button> <button class="sec" data-return="${esc(p.id)}">${t('Return')}</button></td></tr>`).join('') || `<tr><td colspan="2">${t('Nothing pending')}</td></tr>`}</tbody></table>`, t('Approvals'))}</div><div id="msg"></div>`;
  },
  async scenario() {
    const s = await api('/scenario');
    return `<h1>${t('Scenario planner')}</h1><div class="sub">${t('Model the merit pool before committing.')}</div><div class="card"><div class="row"><label>${t('Merit pool %')} <input id="sm" type="number" step="0.1" value="${s.merit}"></label><label>${t('Promo pool %')} <input id="sp" type="number" step="0.1" value="${s.promo}"></label><button data-act="scen">${t('Model')}</button></div></div>
    <div class="grid"><div class="card kpi"><b>${fmt(s.totalCost)}</b><span>${t('Total cost')} (AED)</span></div><div class="card kpi"><b>${s.scale}×</b><span>${t('Matrix scale')}</span></div><div class="card kpi"><b>${s.differentiation}×</b><span>${t('Top vs. meets differentiation')}</span></div></div>
    <div class="card"><h2>${t('Average increase by rating')}</h2>${s.perf.map((p) => bar(t('Rating') + ' ' + p.perf + ' (' + fmt(p.n) + ')', p.avgPct, 8, pct(p.avgPct))).join('')}</div>`;
  },
  async hr() {
    const [c, ex, pr] = await Promise.all([api('/cycle'), me.role === 'board' ? [] : api('/exceptions'), me.role === 'board' ? [] : api('/progress?minLevel=7&limit=60')]);
    const states = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'], i = states.indexOf(c.state);
    return `<h1>${me.role === 'hr' ? t('HR Cockpit') : t('Governance')}</h1><div class="sub">${esc(c.name)}</div>
    <div class="card"><h2>${t('Cycle state')}</h2><div class="row">${states.map((s, j) => `<span class="chip ${j < i ? 'ok' : j === i ? 'info' : ''}">${t(s)}</span>`).join(' → ')}</div>
    <div class="row" style="margin-top:8px">${me.role === 'hr' ? `<button class="sec" data-go="${states[i - 1] || ''}" ${i < 1 || i >= 5 ? 'disabled' : ''}>${t('Back')}</button><button data-go="${states[i + 1] || ''}" ${i >= 5 ? 'disabled' : ''}>${t('Advance')}</button>` : ''}<button data-act="signoff" class="sec">${t('Sign off')} (${(c.signoffs || []).length}/${c.requiredSignoffs})</button></div><div id="msg"></div>
    <p class="sub">${t('Signed:')} ${(c.signoffs || []).map((s) => esc(s.by)).join(', ') || t('nobody yet')}</p></div>
    ${me.role === 'board' ? '' : `<div class="card"><h2>${t('Org progress')}</h2>${tw(`<table><thead><tr><th>${t('Manager')}</th><th class="n">${t('Reports')}</th><th class="n">${t('Budget')}</th><th class="n">${t('Spend')}</th><th>${t('Status')}</th></tr></thead><tbody>${pr.map((p) => `<tr><td>${nm(p)}</td><td class="n">${fmt(p.headcount)}</td><td class="n">${fmt(p.budget)}</td><td class="n">${fmt(p.spend)}</td><td>${chip(p.status)}</td></tr>`).join('')}</tbody></table>`, t('Org progress'))}</div>
    <div class="card"><h2>${t('Exceptions')} (${fmt(ex.length)})</h2>${tw(`<table><thead><tr><th>${t('Employee')}</th><th>${t('Manager')}</th><th>${t('Issue')}</th></tr></thead><tbody>${ex.slice(0, 40).map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.mgr)}</td><td><span class="flag ${esc(x.severity)}">${esc(x.msg)}</span></td></tr>`).join('') || `<tr><td colspan="3">${t('None')}</td></tr>`}</tbody></table>`, t('Exceptions'))}</div>`}`;
  },
  async fusion() {
    const f = await api('/fusion');
    return `<h1>${t('Oracle Fusion integration')}</h1><div class="sub">${t('Mode')}: <b>${esc(f.mode)}</b>. ${t('Field mappings are unverified against a real tenant.')}</div>
    <div class="grid"><div class="card kpi"><b>${fmt(f.counts.salary)}</b><span>${t('Salary changes')}</span></div><div class="card kpi"><b>${fmt(f.counts.assignment)}</b><span>${t('Promotions (assignment)')}</span></div><div class="card kpi"><b>${fmt(f.counts.lumpSum)}</b><span>${t('Lump sums')}</span></div></div>
    <div class="card"><h2>${t('HDL files')}</h2>${f.files.map((x) => `<a href="#/fusion" data-hdl="${esc(x.name)}">${esc(x.name)}</a> (${fmt(x.rows)} ${t('rows')}) `).join('') || t('No changes yet')}<pre id="hdl" hidden tabindex="0"></pre><div class="row" style="margin-top:8px"><button data-act="push" ${f.published ? 'disabled' : ''}>${t('Publish to Fusion')}</button><span id="msg"></span></div></div>
    <div class="card"><h2>${t('Push log')}</h2>${f.log.map((l) => `<div>${esc(l.at)} · ${esc(l.by)} · ${l.sent} ${t('Sent')}, ${l.failed} ${t('failed')}, ${l.needsHdl} ${t('need HDL')}</div>`).join('') || t('None')}</div>`;
  },
  async audit() {
    const a = await api('/audit');
    return `<h1>${t('Audit trail')}</h1><div class="card">${tw(`<table><thead><tr><th>${t('When')}</th><th>${t('Who')}</th><th>${t('Action')}</th><th>${t('Detail')}</th></tr></thead><tbody>${a.map((x) => `<tr><td>${esc(x.at)}</td><td>${esc(x.by)}</td><td>${esc(x.action)}</td><td><small>${esc(JSON.stringify(x.detail)).slice(0, 140)}</small></td></tr>`).join('')}</tbody></table>`, t('Audit trail'))}</div>`;
  },
};

function msg(text, err) { const m = $('#msg'); if (m) m.innerHTML = `<span class="flag ${err ? 'error' : ''}">${esc(text)}</span>`; else toast(text); }
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { const d = (e.details || []).slice(0, 3).map((x) => `${x.emp}: ${x.msg}`).join('; '); msg(e.message + (d ? ' — ' + d : ''), true); } };

function bind(page, arg) {
  if (page === 'worksheet') {
    const id = document.querySelector('[data-mgr]')?.dataset.mgr;
    document.querySelectorAll('[data-k]').forEach((el) => { el.onchange = guard(async () => { await api(`/worksheet/${id}/${el.closest('tr').dataset.id}`, { method: 'PUT', body: { [el.dataset.k]: el.dataset.k === 'note' ? el.value : el.value } }); await render(); }); });
    document.querySelectorAll('[data-act]').forEach((b) => (b.onclick = guard(async () => {
      if (b.dataset.act === 'guide') { await api(`/worksheet/${id}/apply-guidelines`, { method: 'POST', body: {} }); toast(t('Guidelines applied')); }
      if (b.dataset.act === 'submit') { await api(`/worksheet/${id}/submit`, { method: 'POST' }); toast(t('Submitted')); }
      render();
    })));
  } else {
    document.querySelectorAll('[data-act]').forEach((b) => (b.onclick = guard(async () => {
      const a = b.dataset.act;
      if (a === 'signoff') { await api('/cycle/signoff', { method: 'POST' }); toast(t('Signed off')); render(); }
      if (a === 'push') { const r = await api('/fusion/push', { method: 'POST' }); msg(`${r.sent} ${t('Sent')}, ${r.failed} ${t('failed')}, ${r.needsHdl} ${t('need HDL')}`); }
      if (a === 'scen') { const s = await api(`/scenario?merit=${encodeURIComponent($('#sm').value)}&promo=${encodeURIComponent($('#sp').value)}`); $('#view').innerHTML = (await PAGES.scenario()).replace(/value="[\d.]+"/, `value="${s.merit}"`); bind('scenario'); }
      if (a === 'savebud') { const children = {}; document.querySelectorAll('[data-bud]').forEach((i) => (children[i.dataset.bud] = i.value)); await api('/budget/' + arg, { method: 'PUT', body: { children } }); msg(t('Saved')); }
    })));
  }
  document.querySelectorAll('[data-approve]').forEach((b) => (b.onclick = guard(async () => { await api(`/nodes/${b.dataset.approve}/approve`, { method: 'POST' }); toast(t('Approved')); render(); })));
  document.querySelectorAll('[data-return]').forEach((b) => (b.onclick = guard(async () => { const c = prompt(t('Reason for returning?')); if (!c) return; await api(`/nodes/${b.dataset.return}/return`, { method: 'POST', body: { comment: c } }); render(); })));
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = guard(async () => { await api('/cycle/transition', { method: 'POST', body: { to: b.dataset.go } }); render(); })));
  document.querySelectorAll('[data-hdl]').forEach((a) => (a.onclick = guard(async (e) => { e.preventDefault(); const txt = await api('/fusion/hdl?file=' + encodeURIComponent(a.dataset.hdl)); const p = $('#hdl'); p.hidden = false; p.textContent = txt.split('\n').slice(0, 40).join('\n'); })));
}
boot().catch((e) => { $('#view').textContent = t('Failed to start') + ': ' + e.message; });
