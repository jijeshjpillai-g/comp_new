// Dialogs and page parts for working together: comments, models, spreadsheet upload, bulk approval, delegation, messages.
import { $, $$, app, api, download, t, tf, esc, nm, fmt, ltr, when, day, tw, card, table, icon, chip, ask, toast, msg, flagMsg } from './ui.js';

const err = (text) => `<p class="flag error" role="alert">${icon('error')}${esc(text)}</p>`;
/** Run something from inside a dialog; problems are shown there, because the page behind it cannot be seen. */
export const guard = (d, fn) => async (e) => { e?.preventDefault?.(); const b = e?.submitter || e?.currentTarget, box = $('.dlg-e', d); if (box) box.innerHTML = ''; if (b?.tagName === 'BUTTON') b.disabled = true; try { await fn(e); } catch (x) { if (box) box.innerHTML = err(x.message + (Array.isArray(x.details) ? ' ' + x.details.map((y) => `${y.emp}: ${y.msg}`).join('; ') : '')); } finally { if (b?.tagName === 'BUTTON') b.disabled = false; } };

/* ---------------- comments ---------------- */
const size = (n) => ltr(n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const threadHtml = (list, names) => (list.length ? `<ul class="talk">${list.map((c) => `<li><p class="by"><b>${esc(c.by)}</b> <small>${when(c.at)}</small></p>${c.empId && names ? `<p class="sub">${t('About')} ${esc(names.get(c.empId) || c.empId)}</p>` : ''}${c.text ? `<p class="tx" dir="auto">${esc(c.text)}</p>` : ''}${c.file ? `<button type="button" class="lnk" data-file="${c.id}" data-name="${esc(c.file.name)}">${icon('download')}${esc(c.file.name)} · ${size(c.file.size)}</button>` : ''}</li>`).join('')}</ul>` : `<p class="sub">${t('No comments yet')}</p>`);
/** A thread with its form. `emp` limits it to one person. onCount(n) is called after posting. */
export function mountThread(d, box, { id, emp, list, names, onPost }) {
  const draw = (l) => { $('.thread', box).innerHTML = threadHtml(l, names); };
  box.innerHTML = `<div class="thread"></div><div class="talk-f"><label class="fld">${t('Add a comment')}<textarea rows="2" maxlength="2000"></textarea></label><label class="fld">${t('Attach a file (PDF, Office, image or text, up to 2 MB)')}<input type="file" accept=".pdf,.png,.jpg,.jpeg,.docx,.xlsx,.csv,.txt"></label><button type="button" class="blue" data-post>${t('Post comment')}</button></div>`; draw(list);
  box.addEventListener('click', (e) => { const b = e.target.closest('[data-file]'); if (b) guard(d, () => download('/files/' + b.dataset.file, b.dataset.name))(e); });
  $('[data-post]', box).onclick = guard(d, async () => {
    const tx = $('textarea', box), f = $('input[type=file]', box), file = f.files[0]; if (file && file.size > 2 * 1024 * 1024) throw new Error(t('The file is larger than 2 MB'));
    const all = await api(`/worksheet/${id}/comments`, { method: 'POST', body: { text: tx.value, emp: emp || undefined, file: file ? { name: file.name, data: await base64(file) } : undefined } });
    tx.value = ''; f.value = ''; draw(emp ? all.filter((c) => c.empId === emp) : all); onPost?.(all); toast(t('Comment posted'));
  });
}
const base64 = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
export const openComments = (sheet, onPost) => ask({ drawer: true, title: t('Comments'), body: `<p class="sub">${t('Visible to everyone who can open this worksheet.')}</p><div class="dlg-e"></div><div data-talk>${t('Loading…')}</div>`, onOpen: async (d) => mountThread(d, $('[data-talk]', d), { id: sheet.manager.id, list: await api(`/worksheet/${sheet.manager.id}/comments`), names: new Map(sheet.rows.map((r) => [r.id, app.lang === 'ar' && r.nameAr ? r.nameAr : r.name])), onPost }) });

/* ---------------- models ---------------- */
const START = { rates: { 5: 6, 4: 4.5, 3: 3, 2: 1, 1: 0 }, cap: true, fit: true };
export const openModels = (sheet, done) => ask({ wide: true, title: t('Plan with a model'), body: `<p class="sub">${t('Set a merit % for each rating, check the result, then apply it to the team.')}</p><div class="dlg-e"></div>
  <div class="row"><label class="fld sp">${t('Saved models')}<select data-pick></select></label><button type="button" class="sec" data-del hidden>${t('Delete')}</button></div>
  <div class="form five">${[5, 4, 3, 2, 1].map((p) => `<label class="fld">${t('Rating')} ${p}<input type="number" min="0" max="100" step="0.1" data-rate="${p}"></label>`).join('')}</div>
  <div class="checks"><label class="chk"><input type="checkbox" data-fit> ${t('Lower every rate if the team would go over budget')}</label><label class="chk"><input type="checkbox" data-cap> ${t('Stay within each person’s guideline maximum')}</label><label class="chk"><input type="checkbox" data-over> ${t('Replace merit already entered')}</label></div>
  <div class="card soft" data-out aria-live="polite"></div>
  <div class="row"><label class="fld sp">${t('Save as')}<input type="text" maxlength="60" data-name></label><button type="button" class="sec" data-save>${t('Save model')}</button></div>${app.me.role === 'hr' ? `<label class="chk"><input type="checkbox" data-share> ${t('Share with every manager')}</label>` : ''}
  <div class="dlg-a"><button type="button" data-apply>${t('Apply to team')}</button></div>`,
  onOpen: async (d) => {
    const q = (s) => $(s, d), id = sheet.manager.id; let list = [], n = 0;
    const read = () => ({ model: { rates: Object.fromEntries($$('[data-rate]', d).map((i) => [i.dataset.rate, i.value])), fit: q('[data-fit]').checked, cap: q('[data-cap]').checked }, overwrite: q('[data-over]').checked });
    const fill = (m) => { $$('[data-rate]', d).forEach((i) => (i.value = m.rates[i.dataset.rate])); q('[data-fit]').checked = m.fit; q('[data-cap]').checked = m.cap; };
    const pick = (sel = '') => { q('[data-pick]').innerHTML = `<option value="">–</option>${list.map((m) => `<option value="${m.id}" ${String(m.id) === String(sel) ? 'selected' : ''}>${esc(m.name)}${m.shared ? ` (${t('shared')})` : ''}</option>`).join('')}`; q('[data-del]').hidden = !list.find((m) => String(m.id) === String(sel))?.mine; };
    const preview = guard(d, async () => {
      const my = ++n, r = await api(`/worksheet/${id}/model`, { method: 'POST', body: read() }); if (my !== n) return;
      q('[data-out]').innerHTML = `<b class="${r.over ? 'neg' : ''}">${fmt(r.spend)} ${t('of')} ${fmt(r.budget)} AED</b><p class="sub">${tf(t('{n} people get a new merit %; {k} keep what they have.'), { n: fmt(r.people), k: fmt(r.skipped) })}${r.scale < 100 ? ' ' + tf(t('Rates are lowered to {p}% of what you entered to fit the budget.'), { p: r.scale }) : ''}${r.over ? ' ' + t('This worksheet is over budget.') : ''}</p>`; q('[data-apply]').disabled = !r.people;
    });
    let timer; d.addEventListener('input', (e) => { if (e.target.matches('[data-rate],[data-fit],[data-cap],[data-over]')) { clearTimeout(timer); timer = setTimeout(preview, 250); } });
    q('[data-pick]').onchange = (e) => { const m = list.find((x) => String(x.id) === e.target.value); pick(e.target.value); if (m) { fill(m.def); q('[data-name]').value = m.mine ? m.name : ''; preview(); } };
    q('[data-save]').onclick = guard(d, async () => { const name = q('[data-name]').value.trim(); if (!name) { q('[data-name]').focus(); throw new Error(t('Give the model a name')); } list = await api('/models', { method: 'POST', body: { name, model: read().model, shared: !!q('[data-share]')?.checked } }); pick(list.find((m) => m.mine && m.name.toLowerCase() === name.toLowerCase())?.id); toast(t('Saved')); });
    q('[data-del]').onclick = guard(d, async () => { list = await api('/models/' + q('[data-pick]').value, { method: 'DELETE' }); pick(); toast(t('Deleted')); });
    q('[data-apply]').onclick = guard(d, async () => { const s = await api(`/worksheet/${id}/model`, { method: 'POST', body: { ...read(), apply: true } }); d.close(''); done(s); toast(t('Model applied')); });
    fill(START); list = await api('/models'); pick(); await preview();
  } });

/* ---------------- spreadsheet upload ---------------- */
const HEAD = { 'employee id': 'id', 'merit %': 'merit', 'promotion grade': 'promoTo', 'promotion %': 'promoPct', 'lump sum': 'lump', 'bonus score %': 'bonus', 'grant %': 'grant', note: 'note' };
const NAMES = () => ({ merit: t('Merit %'), promoTo: t('Promotion'), promoPct: t('Promo %'), lump: t('Lump'), bonus: t('Bonus score %'), grant: t('Grant %'), note: t('Note') });
/** CSV with comma, semicolon or tab, as Excel saves it. */
export function csvCells(text) {
  text = text.replace(/^\ufeff/, ''); const first = text.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = []; let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c; }
    else if (c === '"' && cell === '') quoted = true; else if (c === sep) { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
/** A worksheet file. Exported for tests. */
export function parseCsv(text) {
  const rows = csvCells(text);
  const cols = (rows.shift() || []).map((h) => HEAD[h.trim().toLowerCase()]); if (!cols.includes('id')) return { error: 'id' }; if (cols.filter(Boolean).length < 2) return { error: 'columns' };
  return { rows: rows.map((r, i) => ({ line: i + 2, r })).filter(({ r }) => r.some((x) => x.trim())).map(({ line, r }) => { const o = { line }; cols.forEach((k, j) => { if (!k) return; let v = (r[j] ?? '').trim(); if (k === 'note') v = v.replace(/^'(?=[=+\-@\t\r])/, ''); else if (k === 'promoTo') v = v.replace(/^g/i, ''); else if (k !== 'id') v = v.replace(/\s*%$/, ''); o[k] = v; }); return o; }) };
}
export const openUpload = (sheet, done) => ask({ wide: true, title: t('Upload a spreadsheet'), body: `<ol class="how"><li>${t('Use Export to download this worksheet.')}</li><li>${t('Edit merit, promotion, lump sum, bonus score, grant or note. Keep the header row and the Employee ID column.')}</li><li>${t('Save it as CSV UTF-8 and choose it here. Nothing changes until you confirm.')}</li></ol><div class="dlg-e"></div><label class="fld">${t('File')}<input type="file" accept=".csv,text/csv" data-csv></label><div data-out aria-live="polite"></div><div class="dlg-a"><button type="button" data-apply disabled>${t('Apply changes')}</button></div>`,
  onOpen: (d) => {
    const q = (s) => $(s, d), url = `/worksheet/${sheet.manager.id}/import`; let rows = null;
    q('[data-csv]').onchange = guard(d, async (e) => {
      rows = null; q('[data-apply]').disabled = true; q('[data-out]').innerHTML = ''; const f = e.target.files[0]; if (!f) return;
      if (f.size > 1024 * 1024) throw new Error(t('This file is too large for one team.'));
      let text; try { text = new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()); } catch { throw new Error(t('This file is not CSV UTF-8. In Excel, choose Save As and then CSV UTF-8.')); }
      if (text.startsWith('PK')) throw new Error(t('This file is not CSV UTF-8. In Excel, choose Save As and then CSV UTF-8.'));
      const p = parseCsv(text); if (p.error) throw new Error(p.error === 'id' ? t('The Employee ID column is missing.') : t('There is no column to change, such as Merit %, Lump sum, Bonus score %, Grant % or Note.'));
      const r = await api(url, { method: 'POST', body: { rows: p.rows } }), N = NAMES(), v = (x) => (x === '' ? '–' : `<bdi>${esc(x)}</bdi>`);
      q('[data-out]').innerHTML = `${r.errors.length ? `<h3>${t('Fix these rows first')}</h3><ul class="issues">${r.errors.slice(0, 20).map((x) => `<li class="flag error">${icon('error')}<span><b>${t('Row')} ${x.line} · ${esc(x.name || x.id || '–')}</b> ${esc(x.error)}</span></li>`).join('')}</ul>` : ''}<h3>${r.changes.length ? tf(t('People with changes: {n}'), { n: fmt(r.people) }) : t('This file matches the worksheet. There is nothing to change.')}</h3>${r.changes.length ? tw(table([t('Employee'), t('Change'), t('Before'), t('After')], r.changes.slice(0, 100).map((c) => `<tr><td>${esc(c.name)}</td><td>${N[c.field]}</td><td class="wrap0">${v(c.from)}</td><td class="wrap0"><b>${v(c.to)}</b></td></tr>`)), t('Change'), 'short') : ''}`;
      const was = new Map(); for (const c of r.changes) was.set(c.id, { ...was.get(c.id), [c.field]: c.from }); rows = p.rows.map((x) => ({ ...x, was: was.get(x.id) || {} })).filter((x) => was.has(x.id)); q('[data-apply]').disabled = !rows.length || r.errors.length > 0;
    });
    q('[data-apply]').onclick = guard(d, async () => { const s = await api(url, { method: 'POST', body: { rows, apply: true } }); d.close(''); done(s); toast(t('Changes applied')); });
  } });

/* ---------------- messages ---------------- */
export function messagesCard({ total, items }) {
  const say = { eligibility: [t('HR changed who is eligible on your worksheet. Review it and submit it again.'), (n) => 'worksheet/' + n.about?.id], ratings: [t('Calibration changed ratings on your worksheet. Review it and submit it again.'), (n) => 'worksheet/' + n.about?.id], equity: [t('HR changed equity adjustments on your worksheet. Review it and submit it again.'), (n) => 'worksheet/' + n.about?.id], submit: [t('{by} reminds you to submit your worksheet.'), (n) => 'worksheet/' + n.about?.id], approve: [t('{by} reminds you that worksheets are waiting for your decision.'), () => 'approvals'], offcycle_ok: [t('{by} approved your off-cycle request for {who}.'), () => 'offcycle'], offcycle_no: [t('{by} refused your off-cycle request for {who}.'), () => 'offcycle'], comment: [t('{by} commented on the worksheet of {who}.'), (n) => 'worksheet/' + n.about?.id], returned: [t('{by} returned your worksheet.'), (n) => 'worksheet/' + n.about?.id], delegation: [t('{by} asked you to stand in for them. Use “Acting for” at the top of the page.'), null] };
  return total ? card(t('Messages'), `<ul class="plain msgs">${items.map((n) => { const [text, to] = say[n.kind] || ['{by}', null], s = tf(text, { by: `<b>${esc(n.by)}</b>`, who: nm(n.about) }); return `<li><span class="sp">${to ? `<a href="#/${esc(to(n))}">${s}</a>` : s} <small>${when(n.at)}</small></span><button class="lnk" data-act="read" data-id="${n.id}">${t('Dismiss')}</button></li>`; }).join('')}</ul>${total > items.length ? `<p class="sub">${ltr(`${fmt(items.length)} / ${fmt(total)}`)}</p>` : ''}`, { extra: total > 1 ? `<button class="sec" data-act="read" data-id="all">${t('Dismiss all')}</button>` : '' }) : '';
}

/* ---------------- delegation ---------------- */
export const delegationCard = ({ items }) => card(t('Stand-in while you are away'), `${items.length ? `<ul class="plain msgs">${items.map((d) => `<li><span class="sp"><b>${nm(d.to)}</b> <small>${esc(d.to.title || '')}</small><br>${ltr(`${day(d.start)} – ${day(d.end)}`)} ${d.active ? chip('active now', 'ok') : chip('planned')}</span><button class="sec" data-act="undelegate" data-id="${d.id}" data-name="${esc(d.to.name)}">${t('End')}</button></li>`).join('')}</ul>` : ''}<button class="blue" data-act="delegate">${t('Choose a stand-in')}</button>`, { sub: t('They can plan and approve for your organization, for the dates you choose. Everything they do is recorded under both names.') });
const pad = (d) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

/* ---------------- page actions ---------------- */
const picked = () => $$('[data-pick-id]:checked');
export const ACTIONS = {
  async read(b) { await api(`/notices/${b.dataset.id}/read`, { method: 'POST' }); return 'render'; },
  async remind(b) { const r = await api('/reminders', { method: 'POST', body: { ids: [b.dataset.id] } }); toast(r.sent ? t('Reminder sent') : t('Already reminded in the last 24 hours')); },
  async 'remind-all'() { if (!(await ask({ title: t('Remind everyone'), body: `<p>${t('Managers who have not submitted, and approvers with worksheets waiting, get a message in CompFlow. Nothing is e-mailed. People reminded in the last 24 hours are skipped.')}</p>`, ok: t('Send reminders') }))) return; const r = await api('/reminders', { method: 'POST', body: { all: true } }); toast(tf(t('{n} reminders sent'), { n: r.sent })); },
  async 'approve-many'() {
    const items = picked().map((c) => ({ id: c.dataset.pickId, submittedAt: c.dataset.at, step: c.dataset.step })), sum = (k) => picked().reduce((a, c) => a + Number(c.dataset[k]), 0), flags = sum('flags'), over = picked().filter((c) => Number(c.dataset.spend) > Number(c.dataset.budget) + 0.5).length; if (!items.length) return;
    if (!(await ask({ title: tf(t('Approve {n} worksheets?'), { n: fmt(items.length) }), body: `<dl><div><dt>${t('Employees')}</dt><dd>${fmt(sum('hc'))}</dd></div><div><dt>${t('Spend vs budget (AED)')}</dt><dd>${ltr(`${fmt(sum('spend'))} / ${fmt(sum('budget'))}`)}</dd></div><div><dt>${t('Over budget')}</dt><dd>${fmt(over)}</dd></div><div><dt>${t('Flags')}</dt><dd>${fmt(flags)}</dd></div></dl>`, ok: t('Approve') }))) return;
    const r = await api('/approvals/approve', { method: 'POST', body: { items } }); toast(`${tf(t('{n} approved'), { n: fmt(r.approved) })}${r.more ? ` ${tf(t('Still waiting for another approval: {n}.'), { n: fmt(r.more) })}` : ''}`);
    if (r.skipped.length) await ask({ title: tf(t('{n} not approved'), { n: fmt(r.skipped.length) }), body: `<ul class="issues">${r.skipped.slice(0, 30).map((x) => `<li class="flag error">${icon('error')}<span><b>${nm(x)}</b> ${esc(x.reason)}</span></li>`).join('')}</ul>` }); return 'render';
  },
  async delegate() {
    const now = new Date(), next = new Date(+now + 7 * 864e5); let ok = false;
    await ask({ title: t('Choose a stand-in'), body: `<div class="dlg-e"></div><label class="fld">${t('Find a manager outside your organization')}<input type="search" data-q autocomplete="off"></label><div data-list class="picks" role="radiogroup" aria-label="${t('Manager')}"></div><div class="form"><label class="fld">${t('From')}<input type="date" data-from value="${pad(now)}"></label><label class="fld">${t('Until')}<input type="date" data-to value="${pad(next)}"></label></div><div class="dlg-a"><button type="button" data-go>${t('Confirm')}</button></div>`, onOpen: (d) => {
      let n = 0; $('[data-q]', d).oninput = guard(d, async (e) => { const my = ++n; await new Promise((r) => setTimeout(r, 200)); if (my !== n) return; const l = await api('/delegates?q=' + encodeURIComponent(e.target.value)); if (my === n) $('[data-list]', d).innerHTML = l.map((x) => `<label><input type="radio" name="who" value="${esc(x.id)}"> <span><b>${nm(x)}</b> <small>${esc(x.title)}</small></span></label>`).join('') || `<p class="sub">${t('No one found')}</p>`; });
      $('[data-go]', d).onclick = guard(d, async () => { const w = $('input[name=who]:checked', d); if (!w) throw new Error(t('Choose a person first')); await api('/delegations', { method: 'POST', body: { to: w.value, start: $('[data-from]', d).value, end: $('[data-to]', d).value } }); ok = true; d.close(''); });
    } });
    if (ok) { toast(t('Saved')); return 'render'; }
  },
  async undelegate(b) { if (!(await ask({ title: `${t('End')} – ${esc(b.dataset.name)}`, body: `<p>${t('They lose access to your organization straight away.')}</p>`, ok: t('End'), danger: true }))) return; await api('/delegations/' + b.dataset.id, { method: 'DELETE' }); return 'render'; },
};
export function onChange(el) {
  if (el.dataset.pickAll !== undefined) $$('[data-pick-id]').forEach((c) => (c.checked = el.checked));
  if (el.dataset.pickAll !== undefined || el.dataset.pickId) { const n = picked().length, b = $('[data-act=approve-many]'), all = $('[data-pick-all]'); b.disabled = !n; $('b', b).textContent = fmt(n); all.checked = n === $$('[data-pick-id]').length; all.indeterminate = n > 0 && !all.checked; }
}
export { flagMsg };
