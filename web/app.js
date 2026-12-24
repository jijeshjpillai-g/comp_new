// CompFlow SPA – vanilla JS, hash-routed. Persona is sent as X-User (demo auth).
const $ = (s) => document.querySelector(s);
const fmt = (n) => (n == null ? '–' : Math.round(n).toLocaleString());
const pct = (n) => (n == null ? '–' : Number(n).toFixed(1) + '%');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let me = null, users = [], seq = 0;

const q = new URLSearchParams(location.search);
if (q.get('as')) { localStorage.setItem('user', q.get('as')); history.replaceState(null, '', location.pathname + location.hash); }

async function api(path, opt = {}) {
  const r = await fetch('/api' + path, { method: opt.method || 'GET', headers: { 'X-User': localStorage.getItem('user') || '', 'Content-Type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
  if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; e.details = j.details; throw e; }
  return j;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.t); toast.t = setTimeout(() => (t.style.display = 'none'), 3500); }
const chip = (s) => `<span class="chip ${{ approved: 'ok', submitted: 'info', returned: 'err', in_progress: 'warn' }[s] || ''}">${esc(String(s).replace('_', ' '))}</span>`;
const meter = (v, max) => `<div class="meter ${v > max ? 'over' : ''}" role="img" aria-label="${fmt(v)} of ${fmt(max)}"><i style="width:${Math.min(100, max ? (v / max) * 100 : 0)}%"></i></div>`;
const bar = (l, v, max, txt) => `<div class="bar"><span class="l">${esc(l)}</span><span class="t"><div class="meter"><i style="width:${Math.min(100, max ? (v / max) * 100 : 0)}%"></i></div></span><span class="v">${txt}</span></div>`;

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
  $('#persona').innerHTML = users.map((u) => `<option value="${esc(u.id)}" ${u.id === id ? 'selected' : ''}>${esc(u.name)} · ${esc(u.title)}</option>`).join('');
  $('#persona').onchange = (e) => { localStorage.setItem('user', e.target.value); location.hash = '#/overview'; boot(); };
  render();
}
async function render() {
  const [page, arg] = route(); const my = ++seq;
  $('#nav').innerHTML = NAV[me.role].map(([k, l]) => `<a href="#/${k}" class="${k === page ? 'on' : ''}" ${k === page ? 'aria-current="page"' : ''}>${l}</a>`).join('');
  if (!NAV[me.role].some(([k]) => k === page)) { location.hash = '#/overview'; return; }
  try { const html = await PAGES[page](arg || me.scope); if (my === seq) { $('#view').innerHTML = html; bind(page, arg || me.scope); } }
  catch (e) { if (my === seq) $('#view').innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="flag error">${esc(e.message)}</p></div>`; }
}
addEventListener('hashchange', () => { if (me) render(); });

const PAGES = {
  async overview(scope) {
    const d = await api('/dashboard/' + scope), k = d.kpi;
    return `<h1>${esc(d.cycle.name)}</h1><div class="sub">${esc(d.scope.name)} · ${esc(d.scope.title)} · state: ${chip(d.cycle.state)} · effective ${esc(d.cycle.effectiveDate)}</div>
    <div class="grid">${[['Headcount', fmt(k.headcount)], ['Eligible payroll', fmt(k.payroll)], ['Budget', fmt(k.budget) + ' (' + pct(k.budgetPct) + ')'], ['Projected spend', fmt(k.projected) + ' (' + pct(k.projectedPct) + ')'], ['Budget used', pct(k.utilization)], ['Approved orgs', k.completed + ' / ' + k.nodes]].map(([l, v]) => `<div class="card kpi"><b>${v}</b><span>${l}</span></div>`).join('')}</div>
    <div class="card"><h2>Budget vs projected</h2>${meter(k.projected, k.budget)}</div>
    <div class="card"><h2>Pay for performance</h2>${d.perf.map((p) => bar(`${p.perf} – ${p.label}`, p.avgPct, 8, pct(p.avgPct))).join('')}</div>
    <div class="card"><h2>Compa-ratio distribution (before → after)</h2><div class="tw"><table><thead><tr><th>Band</th>${d.compa.bins.map((b) => `<th class="n">${b}</th>`).join('')}</tr></thead><tbody><tr><td>Before</td>${d.compa.before.map((x) => `<td class="n">${x}</td>`).join('')}</tr><tr><td>After</td>${d.compa.after.map((x) => `<td class="n">${x}</td>`).join('')}</tr></tbody></table></div><p class="sub">Gender pay gap (compa points): ${d.equity.before} → ${d.equity.after}</p></div>
    <div class="card"><h2>Organizations</h2><div class="tw"><table><thead><tr><th>Leader</th><th class="n">HC</th><th class="n">Budget</th><th class="n">Projected</th><th>Status</th></tr></thead><tbody>${d.orgs.map((o) => `<tr><td><a href="#/overview/${o.id}">${esc(o.name)}</a></td><td class="n">${o.headcount}</td><td class="n">${fmt(o.budget)}</td><td class="n">${fmt(o.projected)}</td><td>${chip(o.status)}</td></tr>`).join('') || '<tr><td colspan="5">No sub-organizations</td></tr>'}</tbody></table></div></div>`;
  },
  async worksheet(id) {
    const s = await api('/worksheet/' + (id === me.scope && me.role !== 'manager' ? (await api('/dashboard/' + id)).orgs[0]?.id || id : id));
    const b = s.budget;
    return `<h1>Worksheet – ${esc(s.manager.name)}</h1><div class="sub">${esc(s.manager.title)} · ${chip(s.status)} ${s.locked ? '<span class="chip warn">locked</span>' : ''} ${s.comment ? '· ' + esc(s.comment) : ''}</div>
    <div class="card"><div class="row"><div class="sp"><b>${fmt(b.directSpend)}</b> of <b>${fmt(b.direct)}</b> direct budget (${fmt(b.remaining)} left)</div>
    <button class="sec" data-act="guide" ${s.canEdit ? '' : 'disabled'}>Apply guidelines</button><button data-act="submit" ${s.canEdit ? '' : 'disabled'}>Submit</button></div>${meter(b.directSpend, b.direct)}<div id="msg"></div></div>
    <div class="card tw"><table><thead><tr><th>Employee</th><th>Gr</th><th class="n">Perf</th><th class="n">Salary</th><th class="n">Compa</th><th class="n">Guideline</th><th class="n">Merit %</th><th class="n">Promo→</th><th class="n">Promo %</th><th class="n">Lump</th><th class="n">New salary</th><th>Note</th><th>Flags</th></tr></thead><tbody>
    ${s.rows.map((r) => `<tr data-id="${r.id}"><td>${esc(r.name)}<br><small class="sub">${esc(r.title)}</small></td><td>G${r.grade}</td><td class="n">${r.perf}</td><td class="n">${fmt(r.salary)} ${esc(r.currency)}</td><td class="n">${r.compa}</td><td class="n">${r.guideline.min}–${r.guideline.target}–${r.guideline.max}%</td>
      ${r.eligible ? ['merit', 'promoTo', 'promoPct', 'lump'].map((k) => `<td class="n"><input class="in" aria-label="${k} for ${esc(r.name)}" data-k="${k}" value="${r.input[k] ?? ''}" ${s.canEdit ? '' : 'disabled'}></td>`).join('') : `<td colspan="4"><span class="chip">${esc(r.ineligibleReason)}</span></td>`}
      <td class="n">${fmt(r.result.newSalary)}</td><td>${r.eligible ? `<input aria-label="note for ${esc(r.name)}" data-k="note" value="${esc(r.input.note || '')}" ${s.canEdit ? '' : 'disabled'}>` : ''}</td><td>${r.flags.map((f) => `<div class="flag ${f.severity}">${esc(f.msg)}</div>`).join('')}</td></tr>`).join('')}</tbody></table></div>`;
  },
  async budget(id) {
    const v = await api('/budget/' + id);
    return `<h1>Budget – ${esc(v.name)}</h1><div class="sub">Org budget ${fmt(v.org)} · passed down ${fmt(v.passed)} · kept for direct reports ${fmt(v.direct)}</div>
    <div class="card tw"><table><thead><tr><th>Sub-organization</th><th class="n">HC</th><th class="n">Payroll</th><th class="n">Guideline need</th><th class="n">Budget</th><th class="n">Projected</th><th>Status</th></tr></thead><tbody>
    ${v.children.map((c) => `<tr><td><a href="#/budget/${c.id}">${esc(c.name)}</a></td><td class="n">${c.headcount}</td><td class="n">${fmt(c.payroll)}</td><td class="n">${fmt(c.guidelineNeed)}</td><td class="n"><input class="in" style="width:110px" aria-label="Budget for ${esc(c.name)}" data-bud="${c.id}" value="${Math.round(c.budget)}" ${v.editable ? '' : 'disabled'}></td><td class="n">${fmt(c.projected)}</td><td>${chip(c.status)}</td></tr>`).join('') || '<tr><td colspan="7">No sub-organizations</td></tr>'}</tbody></table></div>
    ${v.children.length && v.editable ? '<button data-act="savebud">Save allocation</button> <span id="msg"></span>' : ''}`;
  },
  async approvals() {
    const d = await api('/dashboard/' + me.scope);
    const list = me.role === 'manager' ? d.pending : (await api('/progress')).filter((p) => p.status === 'submitted').map((p) => ({ id: p.id, name: p.name }));
    return `<h1>Approvals</h1><div class="sub">Worksheets awaiting your decision. You cannot approve a worksheet that decides your own pay.</div>
    <div class="card tw"><table><thead><tr><th>Organization</th><th></th></tr></thead><tbody>${list.map((p) => `<tr><td>${esc(p.name)}</td><td><button data-approve="${p.id}">Approve</button> <button class="sec" data-return="${p.id}">Return</button></td></tr>`).join('') || '<tr><td colspan="2">Nothing pending</td></tr>'}</tbody></table></div><div id="msg"></div>`;
  },
  async scenario() {
    const s = await api('/scenario');
    return `<h1>Scenario planner</h1><div class="sub">Model the merit pool before committing.</div><div class="card"><div class="row"><label>Merit pool % <input id="sm" type="number" step="0.1" value="${s.merit}"></label><label>Promo pool % <input id="sp" type="number" step="0.1" value="${s.promo}"></label><button data-act="scen">Model</button></div></div>
    <div class="grid"><div class="card kpi"><b>${fmt(s.totalCost)}</b><span>Total cost</span></div><div class="card kpi"><b>${s.scale}×</b><span>Matrix scale</span></div><div class="card kpi"><b>${s.differentiation}×</b><span>Top vs. meets differentiation</span></div></div>
    <div class="card"><h2>Average increase by rating</h2>${s.perf.map((p) => bar('Rating ' + p.perf + ' (' + p.n + ')', p.avgPct, 8, pct(p.avgPct))).join('')}</div>`;
  },
  async hr() {
    const [c, ex, pr] = await Promise.all([api('/cycle'), me.role === 'board' ? [] : api('/exceptions'), me.role === 'board' ? [] : api('/progress')]);
    const states = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'], i = states.indexOf(c.state);
    return `<h1>${me.role === 'hr' ? 'HR Cockpit' : 'Cycle & Governance'}</h1><div class="sub">${esc(c.name)}</div>
    <div class="card"><h2>Cycle state</h2><div class="row">${states.map((s, j) => `<span class="chip ${j < i ? 'ok' : j === i ? 'info' : ''}">${s}</span>`).join(' → ')}</div>
    <div class="row" style="margin-top:8px">${me.role === 'hr' ? `<button class="sec" data-go="${states[i - 1] || ''}" ${i < 1 || i >= 5 ? 'disabled' : ''}>◀ Back</button><button data-go="${states[i + 1] || ''}" ${i >= 5 ? 'disabled' : ''}>Advance ▶</button>` : ''}<button data-act="signoff" class="sec">Sign off (${(c.signoffs || []).length}/${c.requiredSignoffs})</button></div><div id="msg"></div>
    <p class="sub">Signed: ${(c.signoffs || []).map((s) => esc(s.by)).join(', ') || 'nobody yet'}</p></div>
    ${me.role === 'board' ? '' : `<div class="card"><h2>Org progress</h2><div class="tw"><table><thead><tr><th>Manager</th><th class="n">Reports</th><th class="n">Budget</th><th class="n">Spend</th><th>Status</th></tr></thead><tbody>${pr.map((p) => `<tr><td>${esc(p.name)}</td><td class="n">${p.headcount}</td><td class="n">${fmt(p.budget)}</td><td class="n">${fmt(p.spend)}</td><td>${chip(p.status)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="card"><h2>Exceptions (${ex.length})</h2><div class="tw"><table><thead><tr><th>Employee</th><th>Manager</th><th>Issue</th></tr></thead><tbody>${ex.slice(0, 40).map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.mgr)}</td><td><span class="flag ${x.severity}">${esc(x.msg)}</span></td></tr>`).join('') || '<tr><td colspan="3">None</td></tr>'}</tbody></table></div></div>`}`;
  },
  async fusion() {
    const f = await api('/fusion');
    return `<h1>Oracle Fusion integration</h1><div class="sub">Mode: <b>${esc(f.mode)}</b>. Field mappings are unverified against a real tenant.</div>
    <div class="grid"><div class="card kpi"><b>${f.counts.salary}</b><span>Salary changes</span></div><div class="card kpi"><b>${f.counts.assignment}</b><span>Promotions (assignment)</span></div><div class="card kpi"><b>${f.counts.lumpSum}</b><span>Lump sums</span></div></div>
    <div class="card"><h2>HDL files</h2>${f.files.map((x) => `<a href="#/fusion" data-hdl="${x.name}">${x.name}</a> (${x.rows} rows) `).join('') || 'No changes yet'}<pre id="hdl" hidden></pre><div class="row" style="margin-top:8px"><button data-act="push" ${f.published ? 'disabled' : ''}>Publish to Fusion</button><span id="msg"></span></div></div>
    <div class="card"><h2>Push log</h2>${f.log.map((l) => `<div>${esc(l.at)} · ${esc(l.by)} · ${l.sent} sent, ${l.failed} failed, ${l.needsHdl} need HDL</div>`).join('') || 'None'}</div>`;
  },
  async audit() {
    const a = await api('/audit');
    return `<h1>Audit trail</h1><div class="card tw"><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>${a.map((x) => `<tr><td>${esc(x.at)}</td><td>${esc(x.by)}</td><td>${esc(x.action)}</td><td><small>${esc(JSON.stringify(x.detail)).slice(0, 140)}</small></td></tr>`).join('')}</tbody></table></div>`;
  },
};

function msg(t, err) { const m = $('#msg'); if (m) m.innerHTML = `<span class="flag ${err ? 'error' : ''}">${esc(t)}</span>`; else toast(t); }
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { const d = (e.details || []).map((x) => `${x.emp}: ${x.msg}`).join('; '); msg(e.message + (d ? ' — ' + d : ''), true); } };

function bind(page, arg) {
  // worksheet inputs: manager id is stored on the page after render
  if (page === 'worksheet') {
    const mgr = location.hash.split('/')[2] || (me.role === 'manager' ? me.id : null);
    api('/worksheet/' + (mgr || me.scope)).then((s) => {
      const id = s.manager.id;
      document.querySelectorAll('[data-k]').forEach((el) => { el.onchange = guard(async () => { await api(`/worksheet/${id}/${el.closest('tr').dataset.id}`, { method: 'PUT', body: { [el.dataset.k]: el.value } }); await render(); }); });
      document.querySelectorAll('[data-act]').forEach((b) => (b.onclick = guard(async () => {
        if (b.dataset.act === 'guide') { await api(`/worksheet/${id}/apply-guidelines`, { method: 'POST', body: {} }); toast('Guidelines applied'); }
        if (b.dataset.act === 'submit') { await api(`/worksheet/${id}/submit`, { method: 'POST' }); toast('Submitted'); }
        render();
      })));
    });
  }
  document.querySelectorAll('[data-approve]').forEach((b) => (b.onclick = guard(async () => { await api(`/nodes/${b.dataset.approve}/approve`, { method: 'POST' }); toast('Approved'); render(); })));
  document.querySelectorAll('[data-return]').forEach((b) => (b.onclick = guard(async () => { const c = prompt('Reason for returning?'); if (!c) return; await api(`/nodes/${b.dataset.return}/return`, { method: 'POST', body: { comment: c } }); render(); })));
  document.querySelectorAll('[data-go]').forEach((b) => (b.onclick = guard(async () => { await api('/cycle/transition', { method: 'POST', body: { to: b.dataset.go } }); render(); })));
  document.querySelectorAll('[data-hdl]').forEach((a) => (a.onclick = async (e) => { e.preventDefault(); const t = await api('/fusion/hdl?file=' + a.dataset.hdl); const p = $('#hdl'); p.hidden = false; p.textContent = t; }));
  document.querySelectorAll('[data-act]').forEach((b) => {
    if (page === 'worksheet') return;
    b.onclick = guard(async () => {
      const a = b.dataset.act;
      if (a === 'signoff') { await api('/cycle/signoff', { method: 'POST' }); toast('Signed off'); render(); }
      if (a === 'push') { const r = await api('/fusion/push', { method: 'POST' }); msg(`Sent ${r.sent}, failed ${r.failed}, ${r.needsHdl} need HDL`); }
      if (a === 'scen') { location.hash = '#/scenario'; const s = await api(`/scenario?merit=${$('#sm').value}&promo=${$('#sp').value}`); $('#view').innerHTML = await PAGES.scenario(); }
      if (a === 'savebud') { const children = {}; document.querySelectorAll('[data-bud]').forEach((i) => (children[i.dataset.bud] = i.value)); await api('/budget/' + arg, { method: 'PUT', body: { children } }); msg('Saved'); }
    });
  });
}
boot().catch((e) => { $('#view').textContent = 'Failed to start: ' + e.message; });
