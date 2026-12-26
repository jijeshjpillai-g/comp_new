// Shared UI helpers: session state, i18n, formatting, API access, dialogs, tooltips and chart primitives.
import { AR, POLICY_AR } from './i18n.js';

export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
/** Per-viewer conveniences only; storage can be blocked, so never let it throw. */
export const pref = {
  get(k, d = null) { try { return localStorage.getItem(k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage unavailable */ } },
};
export const app = { acting: '', me: null, users: [], lang: pref.get('lang', 'en') };

/* ---------------- text & numbers ---------------- */
export const t = (s) => (app.lang === 'ar' ? AR[s] ?? s : s);
/** Fill {placeholders}. Values are HTML: escape them first. */
export const tf = (text, v) => text.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m));
const nf = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });   // Latin digits in both languages (common in GCC business UIs)
const cf = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const fmt = (n) => (n == null ? '–' : nf.format(Math.round(n)));
/** Exact pay amount in its own currency: 3 decimals for KWD, BHD and OMR, 2 otherwise (same rule as server/engine.js). */
export const money = (n, cur) => { if (n == null) return '–'; const d = ['KWD', 'BHD', 'OMR'].includes(cur) ? 3 : 2; return Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d }); };
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/** Keep compound numeric values (ranges, dates, signed numbers) in logical order inside RTL text. */
export const ltr = (x) => `<bdi dir="ltr">${x}</bdi>`;
export const compact = (n) => (n == null ? '–' : `<span title="${fmt(n)}">${ltr(cf.format(n))}</span>`);
export const pct = (n, d = 1) => (n == null ? '–' : ltr(Number(n).toFixed(d) + '%'));
export const nm = (o) => esc(app.lang === 'ar' && o?.nameAr ? o.nameAr : o?.name);
export const day = (iso) => `<span class="nw">${ltr(esc(String(iso || '').slice(0, 10)))}</span>`;
export const when = (iso) => ltr(esc(String(iso || '').slice(0, 16).replace('T', ' ')));

/** Policy message in the chosen language, as plain text. The server writes English and adds the code and values. */
export function flagMsg(f) {
  const s = app.lang === 'ar' && POLICY_AR[f.code]; if (!s) return f.msg;
  return tf(s, Object.fromEntries(Object.entries(f.p || {}).map(([k, v]) => [k, typeof v === 'number' ? v.toLocaleString('en-US') : t(v)]))) + (f.needsNote ? POLICY_AR.NOTE : '');
}

/* ---------------- API ---------------- */
const headers = () => ({ 'X-User': pref.get('user', ''), ...(app.acting ? { 'X-Acting-For': app.acting } : {}) });
/** Files need the identity header, so a plain link would not work. */
export async function download(path, name) {
  const r = await fetch('/api' + path, { headers: headers() }); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText);
  const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export async function api(path, opt = {}) {
  const r = await fetch('/api' + path, { method: opt.method || 'GET', headers: { ...headers(), 'Content-Type': 'application/json' }, body: opt.body ? JSON.stringify(opt.body) : undefined });
  const txt = await r.text(); let j; try { j = JSON.parse(txt); } catch { j = txt; }
  if (!r.ok) { const e = new Error(j.error || r.statusText); e.status = r.status; e.details = j.details; throw e; }
  return j;
}

/* ---------------- icons (24px stroke paths) ---------------- */
const ICONS = {
  overview: 'M4 13h6V4H4zM14 20h6V11h-6zM4 20h6v-4H4zM14 8h6V4h-6z', worksheet: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', budget: 'M12 3v9l7 5M12 3a9 9 0 1 0 9 9',
  approvals: 'M5 12l5 5L20 7', scenario: 'M5 5v14M12 5v14M19 5v14M3 9h4M10 15h4M17 8h4', hr: 'M4 20h16M6 16v-5M12 16V5M18 16V9', fusion: 'M7 8l-4 4 4 4M17 8l4 4-4 4M14 5l-4 14', audit: 'M12 7v5l3 2M12 3a9 9 0 1 1-9 9M3 4v5h5',
  calibration: 'M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5zM9 6.5h6M9 17.5h6', equity: 'M12 4v16M7 20h10M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z', market: 'M4 18l5-6 4 3 7-9M15 6h5v5', rewards: 'M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z', offcycle: 'M12 3a9 9 0 1 0 9 9M12 7v5l3 2M15 4h6M18 1v6', ask: 'M4 5h16v11H10l-4 4v-4H4zM8.5 9.2h7M8.5 12h4.5', unusual: 'M3 17l4-5 4 3 3-9 3 7 4-2M14 3.5v.01', letters: 'M3 6h18v13H3zM3 7l9 7 9-7', mine: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21a8 8 0 0 1 16 0', lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', more: 'M5 12h.01M12 12h.01M19 12h.01', options: 'M4 7h10M18 7h2M4 17h2M10 17h10M14 5v4M8 15v4',
  comment: 'M4 5h16v11H9l-5 4z', upload: 'M12 16V5M7 9l5-5 5 5M5 20h14', model: 'M4 20V10M10 20V4M16 20v-7M21 20H3',
  error: 'M12 8v5M12 16.5v.01M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z', warn: 'M12 9v4M12 16.5v.01M12 4L2.5 20h19z', ok: 'M5 12l5 5L20 7', close: 'M6 6l12 12M18 6L6 18', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4', download: 'M12 4v11M7 11l5 5 5-5M5 20h14', columns: 'M4 5h16v14H4zM10 5v14M15 5v14', light: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4', dark: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
};
export const icon = (n) => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[n] || ''}"/></svg>`;

/* ---------------- small components ---------------- */
const CHIP = { approved: 'ok', submitted: 'info', returned: 'err', in_progress: 'warn', published: 'ok', finalized: 'ok', completed: 'ok', partial: 'warn', stopped: 'err', running: 'info' };
export const chip = (s, cls) => `<span class="chip ${cls ?? CHIP[s] ?? ''}">${esc(t(String(s).replace('_', ' ')))}</span>`;
/** `goal`: reaching the maximum is good (progress), so it never turns to a warning colour. */
export const meter = (v, max, label = '', goal = false) => {
  const p = max ? (v / max) * 100 : 0;
  return `<div class="meter ${goal ? '' : p > 100.05 ? 'over' : p > 95 ? 'near' : ''}" role="img" aria-label="${esc(label)} ${fmt(v)} / ${fmt(max)}"><i style="width:${Math.max(0, Math.min(100, p)).toFixed(1)}%"></i></div>`;
};
export const tw = (html, label, cls = '') => `<div class="tw ${cls}" tabindex="0" role="region" aria-label="${esc(label)}">${html}</div>`;
export const card = (title, body, { sub = '', extra = '', cls = '' } = {}) => `<section class="card ${cls}">${title ? `<div class="card-h"><div><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}</div>${extra}</div>` : ''}${body}</section>`;
export const kpi = (label, value, note = '') => `<div class="card kpi"><span>${t(label)}</span><b>${value}</b><small>${note}</small></div>`;
export const head = (title, sub, actions = '') => `<div class="page-h"><div><h1>${title}</h1><div class="sub">${sub}</div></div><div class="row">${actions}</div></div>`;
export const empty = (text) => `<div class="empty">${icon('ok')}<p>${text}</p></div>`;
export const table = (heads, rows, none = t('None')) => `<table><thead><tr>${heads.map((h) => (Array.isArray(h) ? `<th class="${h[1]}">${h[0]}</th>` : `<th>${h}</th>`)).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${heads.length}">${none}</td></tr>`}</tbody></table>`;
export const STATES = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'];
const DUE = { planning: 'managersDue', calibration: 'calibration', approval: 'approvalsDue', published: 'payrollCutoff' };
export function stepper(state, timeline = {}) {
  const i = STATES.indexOf(state);
  return `<ol class="steps">${STATES.map((s, j) => `<li class="${j < i ? 'done' : j === i ? 'now' : ''}" ${j === i ? 'aria-current="step"' : ''}><span class="dot">${j < i ? icon('ok') : j + 1}</span><span class="lb">${t(s)}</span><small>${timeline[DUE[s]] ? `${t('due')} ${day(timeline[DUE[s]])}` : ''}</small></li>`).join('')}</ol>`;
}

/* ---------------- charts: HTML marks + shared tooltip; every chart ships a table view ---------------- */
export const tip = (text) => `data-tip="${esc(text)}"`;
/** items: [{label, value, base?, text, tip}] – horizontal bars; `base` draws a grey comparison bar. */
export function hbars(items, { max, legend } = {}) {
  const m = max || Math.max(1e-9, ...items.map((x) => Math.max(x.value, x.base ?? 0))) * 1.05, w = (v) => Math.max(0, Math.min(100, (v / m) * 100)).toFixed(1);
  return `${legend ? legendHtml(legend) : ''}<div class="hbars">${items.map((x) => `<div class="hb" tabindex="0" role="img" aria-label="${esc(x.tip)}" ${tip(x.tip)}><span class="l">${esc(x.label)}</span><span class="t">${x.base != null ? `<i class="b0" style="width:${w(x.base)}%"></i>` : ''}<i class="b1" style="width:${w(x.value)}%"></i>${x.target != null ? `<em style="inset-inline-start:${w(x.target)}%"></em>` : ''}</span><span class="v">${x.text}</span></div>`).join('')}</div>`;
}
const legendHtml = (l) => `<div class="legend">${l.map(([cls, text]) => `<span><i class="${cls}"></i>${text}</span>`).join('')}</div>`;
export function columns(cats, a, b, names) {
  const max = Math.max(1, ...a, ...b);
  return `${legendHtml([['b0', names[0]], ['b1', names[1]]])}<div class="cols">${cats.map((c, i) => { const s = `${c}: ${names[0]} ${fmt(a[i])}, ${names[1]} ${fmt(b[i])}`; return `<div class="cg" tabindex="0" role="img" aria-label="${esc(s)}" ${tip(s)}><div class="pl"><i class="b0" style="height:${((a[i] / max) * 100).toFixed(1)}%"></i><i class="b1" style="height:${((b[i] / max) * 100).toFixed(1)}%"></i></div><span>${ltr(esc(c))}</span></div>`; }).join('')}</div>`;
}
export const asTable = (html, label) => `<details class="tbl"><summary>${t('View as table')}</summary>${tw(html, label)}</details>`;
/** Position in pay range: grey dot = today, blue dot = proposed (in the new range when promoted). */
export function rangeBar(r) {
  const at = (v, lo, hi) => Math.max(0, Math.min(100, ((v - lo) / (hi - lo || 1)) * 100)).toFixed(1), n = r.result;
  const s = `${t('Position in range')}: ${fmt(r.min)} – ${fmt(r.max)} ${r.currency}. ${t('Compa')} ${r.compa} → ${n.newCompa}`;
  return `<span class="rng" role="img" aria-label="${esc(s)}" ${tip(s)}><u></u><i class="d0" style="inset-inline-start:${at(r.salary, r.min, r.max)}%"></i>${n.recurring > 0 ? `<i class="d1" style="inset-inline-start:${at(n.newSalary, n.newMin, n.newMax)}%"></i>` : ''}</span>`;
}
export function initTooltips() {
  const el = document.createElement('div'); el.id = 'tip'; el.setAttribute('aria-hidden', 'true'); document.body.append(el);
  const show = (e) => { const x = e.target.closest?.('[data-tip]'); if (!x) { el.style.display = 'none'; return; } el.textContent = x.dataset.tip; el.style.display = 'block'; const b = x.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight; el.style.left = Math.max(8, Math.min(innerWidth - w - 8, b.left + b.width / 2 - w / 2)) + 'px'; el.style.top = (b.top - h - 8 > 0 ? b.top - h - 8 : b.bottom + 8) + 'px'; if (x.closest('#nav') && innerWidth > 860) { el.style.left = (document.dir === 'rtl' ? b.left - w - 14 : b.right + 14) + 'px'; el.style.top = b.top + (b.height - h) / 2 + 'px'; } };
  addEventListener('pointerover', show); addEventListener('focusin', show); addEventListener('scroll', () => (el.style.display = 'none'), true);
}

/**
 * Phones show wide tables as cards (style.css, .stack). Each cell gets its column heading as a label, and explicit roles,
 * because the browser stops treating the table as a table once it is laid out as cards.
 */
export function stackTables(root) {
  for (const tb of root.matches?.('table') ? [root] : root.querySelectorAll?.('table') || []) {
    const heads = [...tb.querySelectorAll('thead th')]; if (heads.length < 4 || tb.classList.contains('stack')) continue; tb.classList.add('stack'); tb.setAttribute('role', 'table');
    for (const x of tb.querySelectorAll('thead,tbody')) x.setAttribute('role', 'rowgroup'); for (const x of tb.querySelectorAll('tr')) x.setAttribute('role', 'row'); for (const h of heads) h.setAttribute('role', 'columnheader');
    const names = heads.map((h) => h.textContent.replace(/[↑↓]/g, '').trim());
    for (const tr of tb.tBodies[0]?.rows || []) { let i = 0; for (const c of tr.cells) { c.setAttribute('role', c.tagName === 'TH' ? 'rowheader' : 'cell'); if (c.colSpan === 1 && names[i]) c.dataset.l = names[i]; else if (c.colSpan > 1) c.classList.add('full'); i += c.colSpan; } }
  }
}
export const watchTables = () => new MutationObserver((list) => { for (const m of list) for (const n of m.addedNodes) if (n.nodeType === 1) stackTables(n); }).observe(document.body, { childList: true, subtree: true });

/* ---------------- feedback ---------------- */
let toastT; export function toast(m) { const el = $('#toast'); el.textContent = m; el.style.display = 'block'; clearTimeout(toastT); toastT = setTimeout(() => (el.style.display = 'none'), 3500); }
export function msg(text, err) { const m = $('#msg'); if (m) m.innerHTML = text ? `<span class="flag ${err ? 'error' : ''}">${err ? icon('error') : ''}${esc(text)}</span>` : ''; else if (text) toast(text); }
export const report = (e) => { const d = (Array.isArray(e.details) ? e.details : []).slice(0, 3).map((x) => `${x.emp}: ${flagMsg(x)}`).join('; '); msg(e.message + (d ? ' — ' + d : ''), true); };
/** Modal. onOpen(dialog) can wire extra controls; show its problems in a .dlg-e element. Resolves null when cancelled, otherwise true or the text typed (when `field` is set). `body` is trusted HTML: escape inputs first. */
export function ask({ title, body = '', ok, cancel = t('Cancel'), field, min = 0, danger, drawer, wide, onOpen }) {
  return new Promise((res) => {
    const d = document.createElement('dialog'); d.className = drawer ? 'drawer' : wide ? 'wide' : ''; d.setAttribute('aria-labelledby', 'dlg-t');
    d.innerHTML = `<form method="dialog"><div class="dlg-h"><h2 id="dlg-t">${title}</h2><button class="icon" value="" formnovalidate aria-label="${t('Close')}">${icon('close')}</button></div><div class="dlg-b">${body}${field ? `<label class="fld">${field}<textarea rows="3" maxlength="500" required minlength="${min}"></textarea></label>` : ''}</div>${ok ? `<div class="dlg-f"><button class="sec" value="" formnovalidate>${cancel}</button><button value="ok" class="${danger ? 'danger' : ''}">${ok}</button></div>` : ''}</form>`;
    d.addEventListener('close', () => { const v = d.returnValue === 'ok' ? (field ? $('textarea', d).value.trim() : true) : null; d.remove(); res(v); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close(''); });
    if (onOpen) d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.preventDefault(); });   // Enter would press the close button
    document.body.append(d); d.showModal(); if (field) $('textarea', d).focus();
    Promise.resolve(onOpen?.(d)).catch((e) => { const b = $('.dlg-e', d) || $('.dlg-b', d); b.insertAdjacentHTML('afterbegin', `<p class="flag error">${icon('error')}${esc(e.message)}</p>`); });
  });
}
