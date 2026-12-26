// Unusual entries, drafted notes, and HR's self-service setup of approval routes and eligibility.
import { $, $$, app, api, t, tf, esc, nm, fmt, ltr, day, card, head, empty, table, tw, icon, toast, msg, ask, flagMsg, chip } from './ui.js';
import { guard } from './team.js';

/* ---------------- shared wording ---------------- */
export const vals = (p) => Object.fromEntries(Object.entries(p || {}).map(([k, v]) => [k, v && typeof v === 'object' ? (v.ts ? esc(v.ts.map(t).join(app.lang === 'ar' ? '، ' : ', ')) : esc('t' in v ? t(v.t) : (app.lang === 'ar' && v.ar) || v.en)) : ltr(esc(v))]));
const UNUSUAL = () => ({
  FAR: t('Merit {m}% is far from similar people: the middle value is {mid}% among {n} people with rating {perf} and similar pay in their range.'), ORDER: t('Rated {perf} with merit {m}%, while {other}, rated {perf2} with similar pay in range, gets {m2}%.'),
  FLAT: t('All {n} people planned so far get the same merit, {m}%, whatever their rating.'), ABOVE_MANAGER: t('New basic pay goes above their manager’s.'), LUMP: t('One-time payment of {pct}% of yearly basic pay. The usual limit for a second look is {limit}%.'), SAME_NOTE: t('The same note is used for {n} people.'),
});
export const unusualText = (x) => tf(UNUSUAL()[x.code], vals(x.p));
const NAMES = () => ({ FAR: t('Far from similar people'), ORDER: t('Higher rating, lower raise'), FLAT: t('Same raise for everyone'), ABOVE_MANAGER: t('Paid more than their manager'), LUMP: t('Large one-time payment'), SAME_NOTE: t('Same note on many people') });

/* ---------------- unusual entries ---------------- */
let odd = null, oddCode = '';
const oddTable = () => { const l = odd.items.filter((x) => !oddCode || x.code === oddCode), N = NAMES(); return l.length ? tw(table([t('Employee or team'), t('Why it stands out')], l.map((x) => `<tr><td class="wrap0"><a href="#/worksheet/${esc(x.mgr.id)}">${nm(x.emp || x.mgr)}</a><small>${x.emp ? `${esc(x.emp.title)} · ${t('Team of')} ${nm(x.mgr)}` : t('Whole team')}</small></td><td class="wrap0"><b>${N[x.code]}</b><br>${unusualText(x)}</td></tr>`)), t('Unusual entries')) : empty(odd.planned ? t('No entry stands out.') : t('No merit has been entered yet.')); };

/* ---------------- HR setup ---------------- */
let rt = null, rules = [], el = null, erules = [], shown = null;
const opt = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${l}</option>`;
const WHEN = () => ({ always: t('Always'), over: t('Over budget'), promotions: t('Promotions, at least'), flags: t('Flags, at least'), spend: t('Spend above (AED)'), raise: t('Any raise above (%)') }), NEED = () => ({ above: t('A second manager above'), hr: t('HR'), exec: t('An executive (CEO or CFO)') });
const hasNum = (w) => !['always', 'over'].includes(w), dropBtn = (act, i) => `<button type="button" class="sec" data-act="${act}" data-i="${i}" aria-label="${t('Remove rule')} ${i + 1}">${t('Remove')}</button>`;
const routeRows = () => rules.map((r, i) => `<li><div class="rule" role="group" aria-label="${t('Rule')} ${i + 1}"><label class="fld">${t('Condition')}<select data-rt="when" data-i="${i}">${Object.entries(WHEN()).map(([k, l]) => opt(k, l, r.when === k)).join('')}</select></label>${hasNum(r.when) ? `<label class="fld num">${t('Number')}<input type="number" min="0" step="any" data-rt="value" data-i="${i}" value="${esc(r.value ?? '')}"></label>` : ''}<label class="fld">${t('Division')}<select data-rt="division" data-i="${i}">${opt('', t('Every division'), !r.division)}${rt.divisions.map((d) => opt(d, esc(d), r.division === d)).join('')}</select></label><label class="fld">${t('Also needs')}<select data-rt="need" data-i="${i}">${Object.entries(NEED()).map(([k, l]) => opt(k, l, r.need === k)).join('')}</select></label>${dropBtn('rt-drop', i)}${shown ? `<p class="sub full">${tf(t('Worksheets matching today: {n}'), { n: fmt(shown.matched[i]) })}</p>` : ''}</div></li>`).join('');
const routesBody = () => `${rules.length ? `<ol class="rules">${routeRows()}</ol>` : `<p>${t('No extra approvals. One approval is enough for every worksheet.')}</p>`}<div class="row"><button type="button" class="sec" data-act="rt-add" ${rules.length >= 10 ? 'disabled' : ''}>${t('Add a rule')}</button>${rules.length ? `<button type="button" class="sec" data-act="rt-try">${t('Test the rules')}</button>` : ''}<button type="button" data-act="rt-save">${t('Save rules')}</button></div>${shown ? `<p class="sub">${tf(t('{n} of {all} worksheets would need an extra approval today.'), { n: fmt(shown.any), all: fmt(shown.worksheets) })}</p>` : ''}`;
const drawRoutes = () => { $('#rt-out').innerHTML = routesBody(); };

const KIND = () => ({ hired: t('Hired less than (months) before'), increase: t('Last raise less than (months) before'), rating: t('Rating at or below'), grade: t('Grade is one of'), country: t('Country is one of'), family: t('Job family is one of'), division: t('Division is one of') });
const choices = (k) => (k === 'grade' ? el.options.grades.map((g) => [g, 'G' + g]) : k === 'country' ? el.options.countries.map((c) => [c.id, esc((app.lang === 'ar' && c.nameAr) || c.name)]) : (k === 'family' ? el.options.families : el.options.divisions).map((x) => [x, esc(x)])), isList = (k) => ['grade', 'country', 'family', 'division'].includes(k);
const eligRows = () => erules.map((r, i) => `<li><div class="rule" role="group" aria-label="${t('Rule')} ${i + 1}"><label class="fld">${t('Leave out when')}<select data-el="kind" data-i="${i}">${Object.entries(KIND()).map(([k, l]) => opt(k, l, r.kind === k)).join('')}</select></label>${isList(r.kind) ? '' : `<label class="fld num">${t('Number')}<input type="number" min="1" step="1" data-el="value" data-i="${i}" value="${esc(r.value ?? '')}"></label>`}<label class="fld grow">${t('Reason managers see')}<input type="text" maxlength="80" data-el="reason" data-i="${i}" value="${esc(r.reason === REASON[r.kind] ? '' : r.reason || '')}" placeholder="${esc(t(REASON[r.kind]))}"></label>${dropBtn('el-drop', i)}${isList(r.kind) ? `<div class="checks two2 full" role="group" aria-label="${KIND()[r.kind]}">${choices(r.kind).map(([v, l]) => `<label class="chk"><input type="checkbox" data-el="list" data-i="${i}" value="${esc(v)}" ${(r.list || []).map(String).includes(String(v)) ? 'checked' : ''}> ${l}</label>`).join('')}</div>` : ''}</div></li>`).join('');
const REASON = { hired: 'Hired too recently', increase: 'Had a raise too recently', rating: 'Rating too low', grade: 'Grade not included', country: 'Country not included', family: 'Job family not included', division: 'Division not included' };
const eligBody = () => `${erules.length ? `<ol class="rules">${eligRows()}</ol>` : `<p>${t('No rules. Everyone except leavers and the Group CEO takes part.')}</p>`}<div class="row"><button type="button" class="sec" data-act="el-add" ${erules.length >= 10 || !el.editable ? 'disabled' : ''}>${t('Add a rule')}</button><button type="button" data-act="el-try" ${el.editable ? '' : 'disabled'}>${t('Preview and apply')}</button></div>`;
const drawElig = () => { $('#el-out').innerHTML = eligBody(); };
export async function setupTab(tab) {
  shown = null;
  if (tab === 'routes') { rt = await api('/approval-rules'); rules = structuredClone(rt.rules); return `${card(t('Approval routes'), `<div id="rt-out">${routesBody()}</div>`, { sub: t('Every worksheet needs one approval, from a manager above or HR. Add rules when some worksheets need more.') })}${card(t('How it works'), `<ul class="how"><li>${t('Each step needs a different person, and nobody approves a worksheet with their own pay in it.')}</li><li>${t('If nobody can give a step, an executive or the Compensation Committee does.')}</li><li>${t('Changes apply to worksheets submitted from now on.')}</li><li>${t('The top-level worksheet always goes to the Compensation Committee.')}</li></ul>`)}`; }
  el = await api('/eligibility'); erules = structuredClone(el.rules || []);
  return `${el.stale ? `<p class="flag warn">${icon('warn')}<span>${tf(t('People who no longer match these rules: {n}. Their details changed, or they work in HR. Apply the rules again, or ask someone else in HR to.'), { n: fmt(el.stale) })}</span></p>` : ''}${card(t('Who takes part'), `<div id="el-out">${eligBody()}</div>`, { sub: tf(t('Someone is left out when any rule matches. Dates are counted back from {on}.'), { on: day(el.effectiveDate) }) })}
  ${card(t('Today'), `<p>${tf(t('{n} of {all} people are eligible.'), { n: fmt(el.eligible), all: fmt(el.total) })}</p>${el.reasons.length ? tw(table([t('Reason'), [t('Employees'), 'n']], el.reasons.map((r) => `<tr><td>${esc(t(r.reason))}</td><td class="n">${fmt(r.count)}</td></tr>`)), t('Reason')) : ''}${el.rules ? '' : `<p class="sub">${t('These came with the employee data. Rules you apply here replace them.')}</p>`}`)}`;
}
/** A worksheet's approval steps, for example ✓ Manager above · HR. */
export function routeHtml(route) {
  const N = { line: t('Usual approval'), above: t('Second manager'), hr: t('HR'), exec: t('Executive') }, now = route.findIndex((s) => !s.by);
  return `<ol class="route" aria-label="${t('Approval steps')}">${route.map((s, i) => `<li class="${s.by ? 'done' : i === now ? 'now' : ''}" ${i === now ? 'aria-current="step"' : ''}>${s.by ? icon('ok') : ''}<span>${N[s.k]}${s.by ? `: <small>${esc(s.by)}</small>` : ''}</span></li>`).join('')}</ol>`;
}

/* ---------------- drafted note (worksheet panel) ---------------- */
export function mountDraft(d, box, { sheet, r, onSave }) {
  const start = () => { box.innerHTML = `<p dir="auto">${esc(r.input.note || '–')}</p><button type="button" class="blue" data-draft>${t('Draft a note')}</button>`; $('[data-draft]', box).onclick = guard(d, open); };
  const open = async () => {
    const { text } = await api(`/worksheet/${sheet.manager.id}/draft/${r.id}?lang=${app.lang}`);
    box.innerHTML = `<label class="fld">${t('Why is this right for this person?')}<textarea rows="2" maxlength="250" data-why dir="auto"></textarea></label><label class="fld">${t('Facts from CompFlow')}<textarea rows="4" maxlength="240" data-facts dir="auto">${esc(text)}</textarea></label><p class="sub">${r.input.note ? t('Saving replaces the current note.') : t('Nothing is saved until you choose Save note.')}</p><div class="row"><button type="button" class="blue" data-save>${t('Save note')}</button><button type="button" class="sec" data-no>${t('Cancel')}</button></div>`;
    $('[data-why]', box).focus(); $('[data-no]', box).onclick = start;
    $('[data-save]', box).onclick = guard(d, async () => { const why = $('[data-why]', box).value.trim(); if (why.length < 10) { $('[data-why]', box).focus(); throw new Error(t('Add your reason first, in at least 10 characters.')); } const note = `${why} ${$('[data-facts]', box).value.trim()}`.trim(); await onSave(note); r.input.note = note; start(); toast(t('Saved')); });
  }; start();
}

export const PAGES = {
  async unusual() {
    odd = await api('/unusual'); oddCode = ''; const N = NAMES();
    return `${head(t('Unusual entries'), t('Entries that differ from similar ones. They may be right, but deserve a second look.'))}${card('', `<div class="tools"><select id="odd-c" aria-label="${t('Check')}">${opt('', `${t('All checks')} (${odd.total})`, true)}${Object.entries(odd.codes).map(([k, n]) => opt(k, `${N[k]} (${n})`)).join('')}</select><span class="sp"></span><span class="sub">${tf(t('Raises compared: {n}'), { n: fmt(odd.planned) })}</span></div><div id="odd-out">${oddTable()}</div>${odd.total > odd.items.length ? `<p class="sub">${tf(t('Showing the first {a} of {b}.'), { a: fmt(odd.items.length), b: fmt(odd.total) })}</p>` : ''}`)}
    ${card(t('What is checked'), `<ul class="how"><li>${tf(t('Merit far from the middle value of people with the same rating and similar pay in range. Needs at least {n} people.'), { n: odd.limits.peers })}</li><li>${t('A higher-rated person getting at least 1 point less than a lower-rated teammate with similar pay in range.')}</li><li>${t('A whole team with the same merit despite different ratings, or the same note on 5 or more people.')}</li><li>${t('New basic pay above the manager’s, or a one-time payment above 10% of yearly basic pay.')}</li><li>${t('Gender and nationality are not used here. See Pay equity for those.')}</li></ul>`)}`;
  },
};
const readList = (i) => $$(`[data-el=list][data-i="${i}"]:checked`).map((c) => c.value);
export const ACTIONS = {
  'rt-add': () => { rules.push({ when: 'over', need: 'hr' }); shown = null; drawRoutes(); $$('[data-rt=when]').at(-1).focus(); }, 'rt-drop': (b) => { rules.splice(Number(b.dataset.i), 1); shown = null; drawRoutes(); $('[data-act=rt-add]').focus(); },
  'rt-try': async () => { shown = await api('/approval-rules/preview', { method: 'POST', body: { rules } }); drawRoutes(); msg(''); },
  'rt-save': async () => { await api('/cycle', { method: 'PUT', body: { approvalRules: rules, was: { approvalRules: rt.rules.length ? rt.rules : rt.saved ?? '' } } }); toast(t('Saved')); return 'render'; },
  'el-add': () => { erules.push({ kind: 'hired', value: 6 }); drawElig(); $$('[data-el=kind]').at(-1).focus(); }, 'el-drop': (b) => { erules.splice(Number(b.dataset.i), 1); drawElig(); $('[data-act=el-add]').focus(); },
  async 'el-try'() {
    const p = await api('/eligibility', { method: 'POST', body: { rules: erules } }), fact = (l, v) => `<div><dt>${l}</dt><dd>${v}</dd></div>`; msg('');
    const ok = await ask({ wide: true, title: t('Apply these rules?'), ok: t('Apply rules'), body: `<dl>${fact(t('Eligible after'), fmt(p.eligible))}${fact(t('Newly left out'), fmt(p.off))}${fact(t('Newly eligible'), fmt(p.on))}${fact(t('Pay entries removed'), fmt(p.entries))}${fact(t('Worksheets reopened'), fmt(p.reopened))}</dl>${p.poolBefore !== p.poolAfter ? `<p class="flag warn">${icon('warn')}<span>${tf(t('Budgets stay as they are. By the current pool %, the total would be {b} AED instead of {a} AED. Save the pool in Settings to split it again.'), { a: ltr(fmt(p.poolBefore)), b: ltr(fmt(p.poolAfter)) })}</span></p>` : ''}${p.you ? `<p class="flag warn">${icon('warn')}<span>${t('Your own eligibility does not change. Someone else in HR has to apply the rules for that.')}</span></p>` : ''}${p.people.length ? `<h3>${t('Who changes')}</h3>${tw(table([t('Employee'), t('Manager'), t('After'), t('Reason')], p.people.map((x) => `<tr><td>${nm(x)}<br><small>${esc(x.title)}</small></td><td>${esc(x.manager)}</td><td>${x.eligible ? chip('eligible', 'ok') : chip('left out', 'warn')}</td><td>${esc(t(x.reason || ''))}</td></tr>`)), t('Who changes'), 'short')}${p.off + p.on > p.people.length ? `<p class="sub">${tf(t('Showing the first {a} of {b}.'), { a: fmt(p.people.length), b: fmt(p.off + p.on) })}</p>` : ''}` : `<p>${t('Nobody’s eligibility changes.')}</p>`}` });
    if (!ok) return; await api('/eligibility', { method: 'POST', body: { rules: erules, apply: true, expect: { off: p.off, on: p.on, entries: p.entries, reopened: p.reopened } } }); toast(t('Rules applied')); return 'render';
  },
};
export function onChange(e) {
  if (e.id === 'odd-c') { oddCode = e.value; $('#odd-out').innerHTML = oddTable(); }
  const i = Number(e.dataset.i);
  if (e.dataset.rt) { const r = rules[i], k = e.dataset.rt; shown = null; if (k === 'when') { r.when = e.value; if (hasNum(r.when)) r.value = { promotions: 1, flags: 1, spend: 100000, raise: 10 }[r.when]; else delete r.value; } else if (k === 'division' && !e.value) delete r.division; else r[k] = e.value; if (k === 'when') { drawRoutes(); $(`[data-rt=when][data-i="${i}"]`).focus(); } else $$('.rule .sub.full, #rt-out>.sub').forEach((x) => x.remove()); }
  if (e.dataset.el) { const r = erules[i], k = e.dataset.el; if (k === 'kind') { erules[i] = isList(e.value) ? { kind: e.value, list: [] } : { kind: e.value, value: e.value === 'rating' ? 1 : 6 }; drawElig(); $(`[data-el=kind][data-i="${i}"]`).focus(); } else if (k === 'list') r.list = readList(i); else r[k] = e.value; }
}
