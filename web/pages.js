// All pages except the worksheet. Each page returns HTML; actions are delegated from app.js.
import { $, $$, app, api, t, esc, nm, fmt, compact, ltr, pct, day, when, chip, meter, tw, card, kpi, head, empty, table, stepper, hbars, columns, asTable, toast, msg, ask, icon, STATES } from './ui.js';

const flag = (sev, text) => `<span class="flag ${esc(sev)}">${icon(sev === 'error' ? 'error' : 'warn')}${esc(text)}</span>`;
const spendCell = (spend, budget) => `<div class="mcell">${meter(spend, budget)}<small>${ltr(`${fmt(spend)} / ${fmt(budget)}`)}</small></div>`;
const BANDS = ['< 0.90', '0.90 – 0.99', '1.00 – 1.09', '≥ 1.10'];
const LABELS = { 1: 'Unsatisfactory', 2: 'Needs Improvement', 3: 'Meets Expectations', 4: 'Exceeds Expectations', 5: 'Outstanding' };
const back = (page, id) => (id !== app.me.scope ? `<a class="btn sec" href="#/${page}">${t('Back to my organization')}</a>` : '');
let scen = {}, prog = [], excs = [], hrData = null;

export const PAGES = {
  async overview(arg) {
    const scope = arg || app.me.scope, d = await api('/dashboard/' + scope), k = d.kpi, nat = d.nationalisation;
    const p4p = d.perf.map((p) => ({ label: `${p.perf} – ${t(p.label)}`, value: p.avgPct, text: pct(p.avgPct), tip: `${t(p.label)}: ${p.avgPct.toFixed(1)}%, ${fmt(p.n)} ${t('employees')}, ${t('Compa')} ${p.avgCompa}` }));
    const todo = [d.pending.length ? `<a href="#/approvals">${icon('approvals')}<b>${fmt(d.pending.length)}</b> ${t('worksheets awaiting approval')}</a>` : '', k.flagged ? `<a href="#/${app.me.role === 'manager' ? 'worksheet' : 'hr/exceptions'}">${icon('warn')}<b>${fmt(k.flagged)}</b> ${t('employees with policy flags')}</a>` : '', k.projected > k.budget ? `<a href="#/budget">${icon('error')}${t('Projected spend is over budget')}</a>` : ''].filter(Boolean);
    const natName = (c) => (app.lang === 'ar' ? c.nameAr || c.name : c.name);
    return `${head(esc(d.cycle.name), `${nm(d.scope)} · ${esc(d.scope.title)} · ${t('effective')} ${day(d.cycle.effectiveDate)}`, back('overview', scope))}
    ${card('', stepper(d.cycle.state, d.cycle.timeline))}
    ${todo.length ? `<div class="todo">${todo.join('')}</div>` : ''}
    <div class="grid">${kpi('Headcount', fmt(k.headcount), t('eligible employees'))}${kpi('Eligible payroll', compact(k.payroll), 'AED')}${kpi('Budget', compact(k.budget), `AED · ${pct(k.budgetPct)} ${t('of payroll')}`)}${kpi('Projected spend', compact(k.projected), `AED · ${pct(k.projectedPct)} ${t('of payroll')}`)}${kpi('Budget used', pct(k.utilization), meter(k.projected, k.budget, t('Budget used')))}${kpi('Approved orgs', ltr(`${fmt(k.completed)} / ${fmt(k.nodes)}`), meter(k.completed, k.nodes * 1.0001, t('Approved orgs')))}</div>
    <div class="two">${card(t('Pay for performance'), hbars(p4p) + asTable(table([t('Rating'), [t('Employees'), 'n'], [t('Avg increase'), 'n'], [t('Avg compa'), 'n']], d.perf.map((p) => `<tr><td>${p.perf} – ${t(p.label)}</td><td class="n">${fmt(p.n)}</td><td class="n">${pct(p.avgPct)}</td><td class="n">${p.avgCompa}</td></tr>`)), t('Pay for performance')), { sub: t('Average increase by performance rating') })}
    ${card(t('Compa-ratio distribution'), columns(d.compa.bins, d.compa.before, d.compa.after, [t('Before'), t('After')]) + asTable(table([t('Band'), ...d.compa.bins.map((b) => [ltr(esc(b)), 'n'])], [['Before', d.compa.before], ['After', d.compa.after]].map(([l, a]) => `<tr><td>${t(l)}</td>${a.map((x) => `<td class="n">${fmt(x)}</td>`).join('')}</tr>`)), t('Compa-ratio distribution')), { sub: `${t('Employees per band')} · ${t('Gender pay gap (compa points)')}: ${ltr(d.equity.before + ' → ' + d.equity.after)}` })}</div>
    ${card(t('Organizations'), tw(table([t('Leader'), [t('HC'), 'n'], t('Projected vs budget (AED)'), t('Status')], d.orgs.map((o) => `<tr><td><a href="#/overview/${esc(o.id)}">${nm(o)}</a><small>${esc(o.title)}</small></td><td class="n">${fmt(o.headcount)}</td><td>${spendCell(o.projected, o.budget)}</td><td>${chip(o.status)}</td></tr>`), t('No sub-organizations')), t('Organizations')))}
    ${card(t('Nationalisation'), hbars(nat.countries.map((c) => ({ label: natName(c), value: c.share, target: c.target, text: `${pct(c.share)}`, tip: `${natName(c)}: ${c.share}%, ${t('Target')} ${c.target}%, ${fmt(c.nationals)} / ${fmt(c.headcount)}` }))) + asTable(table([t('Country'), [t('HC'), 'n'], [t('Nationals'), 'n'], [t('Share'), 'n'], [t('Target'), 'n'], t('Status')], nat.countries.map((c) => `<tr><td>${esc(natName(c))}</td><td class="n">${fmt(c.headcount)}</td><td class="n">${fmt(c.nationals)}</td><td class="n">${pct(c.share)}</td><td class="n">${pct(c.target, 0)}</td><td>${c.share >= c.target ? chip('On target', 'ok') : chip('Below target', 'warn')}</td></tr>`)), t('Nationalisation')), { sub: `${t('Share of nationals; the marker shows the target')} · ${t('Avg increase – nationals')} ${pct(nat.nationals.avgPct)} · ${t('Avg increase – expats')} ${pct(nat.expats.avgPct)}` })}`;
  },
  async budget(arg) {
    const id = arg || app.me.scope, v = await api('/budget/' + id);
    return `${head(`<i>${t('Budget –')}</i> ${nm(v)}`, t('Split the budget between your sub-managers. What you do not pass down stays with your direct reports.'), back('budget', id))}
    <div class="grid">${kpi('Org budget', fmt(v.org), 'AED')}${kpi('Passed down', `<span id="b-pass">${fmt(v.passed)}</span>`, 'AED')}${kpi('Kept for direct reports', `<span id="b-keep" data-org="${v.org}">${fmt(v.direct)}</span>`, 'AED')}</div>
    ${card('', tw(table([t('Sub-organization'), [t('HC'), 'n'], [t('Payroll'), 'n'], [t('Guideline need'), 'n'], [t('Budget'), 'n'], [t('vs need'), 'n'], t('Projected vs budget (AED)'), t('Status')], v.children.map((c) => `<tr><td><a href="#/budget/${esc(c.id)}">${nm(c)}</a><small>${esc(c.title)}</small></td><td class="n">${fmt(c.headcount)}</td><td class="n">${compact(c.payroll)}</td><td class="n">${fmt(c.guidelineNeed)}</td><td class="n"><input class="in wide" inputmode="numeric" aria-label="${t('Budget')} – ${esc(c.name)}" data-bud="${esc(c.id)}" data-need="${c.guidelineNeed}" value="${Math.round(c.budget)}" ${v.editable ? '' : 'disabled'}></td><td class="n" data-vs>${vsNeed(c.budget, c.guidelineNeed)}</td><td>${spendCell(c.projected, c.budget)}</td><td>${chip(c.status)}</td></tr>`), t('No sub-organizations')), t('Budget')))}
    <div class="row">${v.children.length && v.editable ? `<button data-act="savebud" data-id="${esc(id)}">${t('Save allocation')}</button>` : ''}<span id="msg" role="status"></span></div>`;
  },
  async approvals() {
    const { total, items } = await api('/approvals');
    return `${head(t('Approvals'), t('Worksheets awaiting your decision. You cannot approve a worksheet that decides your own pay.'), total ? `<span class="chip info">${fmt(total)}</span>` : '')}<div id="msg" role="status"></div>
    ${card('', items.length ? tw(table([t('Organization'), [t('Reports'), 'n'], t('Spend vs budget (AED)'), t('Flags'), t('Submitted'), ''], items.map((p) => `<tr><td><a href="#/worksheet/${esc(p.id)}">${nm(p)}</a><small>${esc(p.title)}</small></td><td class="n">${fmt(p.headcount)}</td><td>${spendCell(p.spend, p.budget)}</td><td>${p.flags ? flag('warn', p.flags) : '–'}</td><td>${when(p.submittedAt)}</td><td><div class="row nowrap">${p.canApprove ? `<button class="blue" data-act="approve" data-id="${esc(p.id)}" ${p.waitingOn ? 'disabled' : ''} aria-label="${t('Approve')} – ${esc(p.name)}">${t('Approve')}</button>` : ''}<button class="sec" data-act="return" data-id="${esc(p.id)}" data-name="${esc(p.name)}" aria-label="${t('Return')} – ${esc(p.name)}">${t('Return')}</button></div>${p.waitingOn ? `<small>${t('Sub-teams not approved yet')}: ${p.waitingOn}</small>` : ''}</td></tr>`)), t('Approvals')) : empty(t('Nothing pending')))}${total > items.length ? `<p class="sub">${ltr(`${fmt(items.length)} / ${fmt(total)}`)}</p>` : ''}`;
  },
  async scenario() {
    const base = await api('/scenario'); scen = { merit: base.merit, promo: base.promo, flat: false, base };
    const ctl = (k, label, max) => `<label class="slide"><span>${t(label)}</span><input type="range" data-scen="${k}" min="0" max="${max}" step="0.1" value="${base[k]}"><output id="o-${k}">${pct(base[k])}</output></label>`;
    return `${head(t('Scenario planner'), t('Model the merit pool before committing.'))}
    ${card('', `<div class="ctl">${ctl('merit', 'Merit pool %', 8)}${ctl('promo', 'Promo pool %', 3)}<label class="chk"><input type="checkbox" data-scen="flat"> ${t('Same increase for every rating above 1')}</label><button class="sec" data-act="scen-reset">${t('Reset')}</button></div><div id="msg" role="status"></div>`)}<div id="scen-out">${scenOut(base, base)}</div>`;
  },
  async hr(arg) {
    const { me } = app, tab = arg || 'cycle', board = me.role === 'board', tabs = [['cycle', 'Cycle'], ...(board ? [] : [['progress', 'Progress'], ['exceptions', 'Exceptions']]), ...(me.role === 'hr' ? [['settings', 'Settings']] : [])];
    const c = (hrData = await api('/cycle')), i = STATES.indexOf(c.state), last = i >= STATES.length - 1;
    let body = '';
    if (tab === 'progress' && !board) { prog = await api('/progress'); body = card(t('Org progress'), `<div class="tools"><label class="find">${icon('search')}<input type="search" id="p-q" aria-label="${t('Find a manager')}" placeholder="${t('Find a manager')}"></label><select id="p-s" aria-label="${t('Status')}"><option value="">${t('All statuses')}</option>${['not_started', 'in_progress', 'submitted', 'returned', 'approved'].map((s) => `<option value="${s}">${t(s.replace('_', ' '))}</option>`).join('')}</select></div><div id="p-out">${progOut()}</div>`); }
    else if (tab === 'exceptions' && !board) { excs = await api('/exceptions'); body = card(t('Exceptions'), `<div class="tools"><label class="find">${icon('search')}<input type="search" id="x-q" aria-label="${t('Find an employee')}" placeholder="${t('Find an employee')}"></label><select id="x-s" aria-label="${t('Severity')}"><option value="">${t('All severities')}</option><option value="error">${t('Error')}</option><option value="warn">${t('Warning')}</option></select></div><div id="x-out">${excOut()}</div>`); }
    else if (tab === 'settings' && me.role === 'hr') body = settings(c);
    else body = `${card(t('Cycle state'), `${stepper(c.state, c.timeline)}<div class="row">${me.role === 'hr' ? `<button class="sec" data-act="go" data-to="${STATES[i - 1] || ''}" ${i < 1 || last ? 'disabled' : ''}>${t('Back')}</button><button data-act="go" data-to="${STATES[i + 1] || ''}" ${last || c.state === 'finalized' ? 'disabled' : ''}>${t('Advance')}</button>` : ''}</div>${c.state === 'finalized' && me.role === 'hr' ? `<p class="sub">${t('Publish from the Fusion page to finish the cycle.')}</p>` : ''}`)}
      ${card(t('Sign-offs'), `${(c.signoffs || []).length ? `<ul class="plain">${c.signoffs.map((s) => `<li>${icon('ok')}<b>${esc(s.by)}</b> ${esc(s.title)} · ${when(s.at)}</li>`).join('')}</ul>` : `<p class="sub">${t('nobody yet')}</p>`}<button data-act="signoff" class="sec">${t('Sign off')} (${(c.signoffs || []).length}/${c.requiredSignoffs})</button>`, { sub: t('The top-level worksheet must be approved first.') })}`;
    return `${head(me.role === 'hr' ? t('HR Cockpit') : t('Governance'), `${esc(c.name)} · ${chip(c.state)}`)}<div class="tabs" role="navigation" aria-label="${t('Sections')}">${tabs.map(([k, l]) => `<a href="#/hr${k === 'cycle' ? '' : '/' + k}" class="${tab === k ? 'on' : ''}" ${tab === k ? 'aria-current="page"' : ''}>${t(l)}</a>`).join('')}</div><div id="msg" role="status"></div>${body}`;
  },
  async fusion() {
    const f = await api('/fusion');
    return `${head(t('Oracle Fusion integration'), `${t('Mode')}: ${chip(f.mode, f.mode === 'live' ? 'ok' : '')} ${t('Field mappings are unverified against a real tenant.')}`, `<button data-act="push" ${f.published ? 'disabled' : ''}>${t('Publish to Fusion')}</button>`)}<div id="msg" role="status"></div>
    <div class="grid">${kpi('Salary changes', fmt(f.counts.salary))}${kpi('Promotions (assignment)', fmt(f.counts.assignment))}${kpi('Lump sums', fmt(f.counts.lumpSum))}</div>
    ${card(t('HDL files'), `<div class="row">${f.files.map((x) => `<button class="sec" data-act="hdl" data-file="${esc(x.name)}">${esc(x.name)} · ${fmt(x.rows)} ${t('rows')}</button>`).join('') || t('No changes yet')}</div><pre id="hdl" hidden tabindex="0"></pre>`, { sub: t('Select a file to preview its first 40 lines.') })}
    ${card(t('Push log'), tw(table([t('When'), t('Who'), [t('Sent'), 'n'], [t('failed'), 'n'], [t('need HDL'), 'n']], f.log.map((l) => `<tr><td>${when(l.at)}</td><td>${esc(l.by)}</td><td class="n">${l.sent}</td><td class="n">${l.failed}</td><td class="n">${l.needsHdl}</td></tr>`)), t('Push log')))}`;
  },
  async audit() {
    const a = await api('/audit');
    const val = (v) => (v && typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k} ${x && typeof x === 'object' ? JSON.stringify(x) : x}`).join(', ') : String(v));
    const det = (o) => Object.entries(o || {}).filter(([, v]) => v != null).map(([k, v]) => `<span class="kv">${esc(k)}: <b>${esc(val(v).slice(0, 90))}</b></span>`).join(' ');
    return `${head(t('Audit trail'), t('The latest 200 changes, newest first.'))}${card('', `<div class="tools"><label class="find">${icon('search')}<input type="search" id="a-q" aria-label="${t('Filter the audit trail')}" placeholder="${t('Filter the audit trail')}"></label></div>${tw(table([t('When'), t('Who'), t('Action'), t('Detail')], a.map((x) => `<tr data-a><td>${when(x.at)}</td><td>${esc(x.by)}</td><td><span class="chip">${esc(String(x.action).replace(/_/g, ' ').toLowerCase())}</span></td><td class="wrap">${det(x.detail)}</td></tr>`)), t('Audit trail'))}`)}`;
  },
};

/* ---------------- fragments ---------------- */
const vsNeed = (b, need) => { const d = need ? ((b - need) / need) * 100 : 0; return ltr(`${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(0)}%`); };
function scenOut(s, base) {
  const d = s.totalCost - base.totalCost, sign = `${d >= 0 ? '+' : '−'}${fmt(Math.abs(d))}`;
  return `<div class="grid">${kpi('Total cost', compact(s.totalCost), d ? `AED · ${ltr(sign)} ${t('vs current plan')}` : `AED · ${t('Same as current plan')}`)}${kpi('Merit cost', compact(s.meritCost), 'AED')}${kpi('Promotion cost', compact(s.promoCost), 'AED')}${kpi('Top vs. meets differentiation', ltr(s.differentiation + '×'), `${t('Current plan')} ${ltr(base.differentiation + '×')}`)}</div>
  ${card(t('Average increase by rating'), hbars(s.perf.map((p, i) => ({ label: `${p.perf} – ${t(LABELS[p.perf])}`, value: p.avgPct, base: base.perf[i].avgPct, text: pct(p.avgPct), tip: `${t(LABELS[p.perf])}: ${t('Scenario')} ${p.avgPct}%, ${t('Current plan')} ${base.perf[i].avgPct}%, ${fmt(p.n)} ${t('employees')}` })), { legend: [['b0', t('Current plan')], ['b1', t('Scenario')]] }) + asTable(table([t('Rating'), [t('Employees'), 'n'], [t('Current plan'), 'n'], [t('Scenario'), 'n']], s.perf.map((p, i) => `<tr><td>${p.perf}</td><td class="n">${fmt(p.n)}</td><td class="n">${pct(base.perf[i].avgPct, 2)}</td><td class="n">${pct(p.avgPct, 2)}</td></tr>`)), t('Average increase by rating')))}`;
}
function progOut() {
  const q = ($('#p-q')?.value || '').toLowerCase(), s = $('#p-s')?.value || '', all = prog.filter((p) => (!s || p.status === s) && (!q || `${p.name} ${p.nameAr || ''} ${p.title}`.toLowerCase().includes(q)));
  return `${tw(table([t('Manager'), [t('Reports'), 'n'], t('Spend vs budget (AED)'), t('Status')], all.slice(0, 60).map((p) => `<tr><td><a href="#/worksheet/${esc(p.id)}">${nm(p)}</a><small>${esc(p.title)}</small></td><td class="n">${fmt(p.headcount)}</td><td>${spendCell(p.spend, p.budget)}</td><td>${chip(p.status)}</td></tr>`)), t('Org progress'))}<p class="sub">${t('Showing')} ${ltr(`${fmt(Math.min(60, all.length))} / ${fmt(all.length)}`)}</p>`;
}
function excOut() {
  const q = ($('#x-q')?.value || '').toLowerCase(), s = $('#x-s')?.value || '', all = excs.filter((x) => (!s || x.severity === s) && (!q || `${x.name} ${x.mgr}`.toLowerCase().includes(q)));
  if (!excs.length) return empty(t('No exceptions'));
  return `${tw(table([t('Employee'), t('Manager'), t('Issue'), t('Note')], all.slice(0, 100).map((x) => `<tr><td>${esc(x.name)}</td><td><a href="#/worksheet/${esc(x.mgrId)}">${esc(x.mgr)}</a></td><td>${flag(x.severity, x.msg)}</td><td class="wrap">${esc(x.note || '–')}</td></tr>`)), t('Exceptions'))}<p class="sub">${t('Showing')} ${ltr(`${fmt(Math.min(100, all.length))} / ${fmt(all.length)}`)}</p>`;
}
function settings(c) {
  const num = (k, label, v, step = '0.1') => `<label class="fld">${t(label)}<input type="number" step="${step}" min="0" data-set="${k}" value="${esc(v)}"></label>`;
  const sel = (k, label, v, o) => `<label class="fld">${t(label)}<select data-set="${k}">${o.map(([x, l]) => `<option value="${x}" ${String(v) === String(x) ? 'selected' : ''}>${t(l)}</option>`).join('')}</select></label>`;
  const max = Math.max(...Object.values(c.matrix).flat().map((g) => g[1]), 1);
  return `${card(t('Budget pool'), `<div class="form" data-form="pool">${num('meritPoolPct', 'Merit pool %', c.meritPoolPct)}${num('promoPoolPct', 'Promo pool %', c.promoPoolPct)}${num('holdbackPct', 'Holdback %', c.holdbackPct)}${sel('allocMethod', 'Allocate by', c.allocMethod, [['matrix', 'Guideline need'], ['payroll', 'Payroll']])}</div><button class="blue" data-act="save-pool">${t('Save pool')}</button>`, { sub: t('Saving re-splits every budget and replaces changes managers made to theirs.') })}
  ${card(t('Policy rules'), `<div class="form" data-form="rules">${num('maxMeritPct', 'Merit cap %', c.maxMeritPct)}${num('minMonthsSinceIncrease', 'Months between increases', c.minMonthsSinceIncrease, '1')}${num('requiredSignoffs', 'Sign-offs required', c.requiredSignoffs, '1')}${sel('budgetEnforcement', 'When over budget', c.budgetEnforcement, [['soft', 'Warn'], ['hard', 'Block submit']])}${sel('guidelineEnforcement', 'When above guideline', c.guidelineEnforcement, [['warn', 'Warn'], ['error', 'Block submit']])}${sel('allowanceLinked', 'Allowances', c.allowanceLinked, [['false', 'Fixed'], ['true', 'Rise with basic']])}</div><button class="blue" data-act="save-rules">${t('Save rules')}</button>`)}
  ${card(t('Merit matrix'), `${tw(`<table class="mx"><thead><tr><th>${t('Rating')}</th>${BANDS.map((b) => `<th>${t('Compa')} ${ltr(esc(b))}</th>`).join('')}</tr></thead><tbody>${[5, 4, 3, 2, 1].map((p) => `<tr><th scope="row">${p} – ${t(LABELS[p])}</th>${c.matrix[p].map((g, b) => `<td style="--h:${Math.round((g[1] / max) * 45)}%">${g.map((v, j) => `<input class="in" inputmode="decimal" data-mx="${p},${b},${j}" aria-label="${t('Rating')} ${p}, ${esc(BANDS[b])}, ${t(['Minimum', 'Target', 'Maximum'][j])}" value="${v}">`).join('')}</td>`).join('')}</tr>`).join('')}</tbody></table>`, t('Merit matrix'))}<button class="blue" data-act="save-matrix">${t('Save matrix')}</button>`, { sub: t('Minimum, target and maximum merit % by rating and compa-ratio. Darker cells have higher targets.') })}
  ${card(t('Exchange rates'), `<div class="form" data-form="fx">${Object.entries(c.fx).filter(([k]) => k !== c.currency).map(([k, v]) => `<label class="fld">${esc(k)}<input type="number" step="any" min="0" data-set="${esc(k)}" value="${esc(v)}"></label>`).join('')}</div><button class="blue" data-act="save-fx">${t('Save rates')}</button>`, { sub: `${t('Local currency units per 1')} ${esc(c.currency)}` })}`;
}
const form = (name) => Object.fromEntries($$(`[data-form=${name}] [data-set]`).map((e) => [e.dataset.set, e.value]));
const put = (body) => api('/cycle', { method: 'PUT', body });

/* ---------------- actions: return 'render' to redraw the page ---------------- */
export const ACTIONS = {
  async savebud(b) { const children = Object.fromEntries($$('[data-bud]').map((i) => [i.dataset.bud, i.value])); await api('/budget/' + b.dataset.id, { method: 'PUT', body: { children } }); toast(t('Saved')); return 'render'; },
  async approve(b) { await api(`/nodes/${b.dataset.id}/approve`, { method: 'POST' }); toast(t('Approved')); return 'render'; },
  async return(b) { const c = await ask({ title: `${t('Return')} – ${esc(b.dataset.name)}`, field: t('Reason for returning?'), min: 3, ok: t('Return'), danger: true }); if (!c) return; await api(`/nodes/${b.dataset.id}/return`, { method: 'POST', body: { comment: c } }); toast(t('returned')); return 'render'; },
  async go(b) { const to = b.dataset.to; if (!(await ask({ title: `${t(hrData.state)} → ${t(to)}`, body: `<p>${t('This changes what every manager can do in the cycle.')} ${STATES.indexOf(to) < STATES.indexOf(hrData.state) ? t('Moving back clears all sign-offs.') : ''}</p>`, ok: t('Continue') }))) return; await api('/cycle/transition', { method: 'POST', body: { to } }); return 'render'; },
  async signoff() { await api('/cycle/signoff', { method: 'POST' }); toast(t('Signed off')); return 'render'; },
  async push() { if (!(await ask({ title: t('Publish to Fusion'), body: `<p>${t('This sends all approved pay changes and closes the cycle.')}</p>`, ok: t('Publish to Fusion') }))) return; const r = await api('/fusion/push', { method: 'POST' }); toast(`${r.sent} ${t('Sent')}, ${r.failed} ${t('failed')}, ${r.needsHdl} ${t('need HDL')}`); return 'render'; },
  async hdl(b) { const txt = await api('/fusion/hdl?file=' + encodeURIComponent(b.dataset.file)), p = $('#hdl'); p.hidden = false; p.textContent = String(txt).split('\n').slice(0, 40).join('\n'); },
  async 'scen-reset'() { return 'render'; },
  async 'save-pool'() { if (!(await ask({ title: t('Save pool'), body: `<p>${t('Saving re-splits every budget and replaces changes managers made to theirs.')}</p>`, ok: t('Save pool'), danger: true }))) return; await api('/pool', { method: 'POST', body: form('pool') }); toast(t('Saved')); return 'render'; },
  async 'save-rules'() { const f = form('rules'); await put({ ...f, allowanceLinked: f.allowanceLinked === 'true' }); toast(t('Saved')); return 'render'; },
  async 'save-matrix'() { const m = structuredClone(hrData.matrix); for (const i of $$('[data-mx]')) { const [p, b, j] = i.dataset.mx.split(','), v = i.value.trim() === '' ? NaN : Number(i.value); if (!Number.isFinite(v)) { i.focus(); throw new Error(`${i.getAttribute('aria-label')}: ${t('enter a number')}`); } m[p][b][j] = v; } await put({ matrix: m }); toast(t('Saved')); return 'render'; },
  async 'save-fx'() { await put({ fx: form('fx') }); toast(t('Saved')); return 'render'; },
};
let scenSeq = 0;
export async function onInput(el) {
  if (el.id === 'p-q') $('#p-out').innerHTML = progOut();
  if (el.id === 'x-q') $('#x-out').innerHTML = excOut();
  if (el.id === 'a-q') { const q = el.value.toLowerCase(); $$('[data-a]').forEach((r) => (r.hidden = !r.textContent.toLowerCase().includes(q))); }
  if (el.dataset.bud) { const sum = $$('[data-bud]').reduce((a, i) => a + (Number(i.value) || 0), 0), k = $('#b-keep'), left = Number(k.dataset.org) - sum; $('#b-pass').textContent = fmt(sum); k.textContent = fmt(left); k.classList.toggle('neg', left < 0); $('[data-vs]', el.closest('tr')).innerHTML = vsNeed(Number(el.value) || 0, Number(el.dataset.need)); }
  if (el.dataset.scen) {
    const k = el.dataset.scen; scen[k] = k === 'flat' ? el.checked : el.value; if (k !== 'flat') $('#o-' + k).innerHTML = pct(el.value);
    const my = ++scenSeq; await new Promise((r) => setTimeout(r, 150)); if (my !== scenSeq) return;
    const s = await api(`/scenario?merit=${encodeURIComponent(scen.merit)}&promo=${encodeURIComponent(scen.promo)}${scen.flat ? '&flat=1' : ''}`); if (my === scenSeq && $('#scen-out')) { $('#scen-out').innerHTML = scenOut(s, scen.base); msg(''); }
  }
}
export function onChange(el) { if (el.id === 'p-s') $('#p-out').innerHTML = progOut(); if (el.id === 'x-s') $('#x-out').innerHTML = excOut(); }
