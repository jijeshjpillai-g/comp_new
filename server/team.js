// Working together on a cycle: delegation, bulk approval, reminders, comments with files, saved models and spreadsheet upload.
import path from 'node:path';
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as V from './validate.js';
import * as fusion from './fusion.js';
import { HttpError } from './errors.js';

const { S, T, ctx, known, fail, canView, statusOf, sheetFor, row, reopenForEdit, nodeRec, nodesWithReports, mayEditState, fit, waitingFor } = svc.shared;
const now = () => new Date().toISOString();
const { today } = svc;
const rowId = (t, id) => S()[t].get(/^\d{1,15}$/.test(id) ? Number(id) : -1);
const list = (v, name, max) => (Array.isArray(v) && v.length <= max ? v : fail(400, `${name} must be a list of up to ${max}`));
const object = (v, name) => (v && typeof v === 'object' && !Array.isArray(v) ? v : fail(400, `${name} must be an object`));
const notify = (to, kind, mgrId, u) => { if (to && to !== u.id && to !== u.actor) store.putRow('notices', { to, kind, mgrId, by: u.name, at: now() }); };
const own = (id, u) => id === u.id || id === u.actor;
const person_ = (id) => { const e = T().byId.get(id); return e ? { id, name: e.name, nameAr: e.nameAr, title: e.title } : { id, name: id }; };

/* ---------------- delegation ----------------
 * A manager lets a colleague do their work for a while. The colleague acts with the manager's own access and nothing more, under both names.
 * It never goes to someone inside the manager's organisation: they would see and decide pay for themselves and their team mates.
 */
const inOrg = (id, mgrId) => id === mgrId || T().chain(id).includes(mgrId);
const mayDelegate = (u) => u.role === 'manager' && !u.actor;
const valid = (d) => { const f = svc.userOf(d.from); return f?.role === 'manager' && T().isMgr(d.to) && !inOrg(d.to, d.from); };
const active = (d, day = today()) => !d.endedAt && d.start <= day && day <= d.end && valid(d);
export function actAs(u, fromId) {
  if (![...S().delegations.values()].some((d) => d.to === u.id && d.from === fromId && active(d))) fail(403, 'You are not a delegate for this person');
  const f = svc.userOf(fromId); return { ...f, name: `${u.name} (for ${f.name})`, actor: u.id, actingFor: { id: f.id, name: f.name, nameAr: f.nameAr } };
}
export function me(u) {
  const real = u.actor || u.id, may = [...new Map([...S().delegations.values()].filter((d) => d.to === real && active(d)).map((d) => [d.from, d])).values()];
  return { ...u, mayDelegate: mayDelegate(u), canActFor: may.map((d) => ({ ...person_(d.from), until: d.end })) };
}
export const delegations = (u) => ({ items: [...S().delegations.values()].filter((d) => d.from === u.id && !d.endedAt && d.end >= today()).map((d) => ({ id: d.id, start: d.start, end: d.end, to: person_(d.to), active: active(d) })) });
export function findDelegates(q, u) {
  if (!mayDelegate(u)) fail(403, 'Only managers can delegate, and not while acting for someone else');
  const s = String(q || '').trim().toLowerCase(); if (s.length < 2) return [];
  const out = []; for (const e of S().emps) { if (`${e.name} ${e.nameAr || ''} ${e.title}`.toLowerCase().includes(s) && T().isMgr(e.id) && !inOrg(e.id, u.id)) out.push(e); }
  return out.sort((a, b) => b.grade - a.grade || a.name.localeCompare(b.name)).slice(0, 20).map((e) => person_(e.id));
}
export function delegate({ to, start, end }, u) {
  if (!mayDelegate(u)) fail(403, 'Only managers can delegate, and not while acting for someone else');
  const e = known(to); start = V.isoDate(start, 'start'); end = V.isoDate(end, 'end');
  if (!T().isMgr(to)) fail(400, 'The delegate must be a manager');
  if (inOrg(to, u.id)) fail(400, 'Choose someone outside your own organization: a delegate must not decide pay for themselves or their colleagues');
  if (end < today() || end < start) fail(400, 'The end date must be today or later, and not before the start date');
  if ((new Date(end) - new Date(start)) / 864e5 > 90) fail(400, 'A delegation can last at most 90 days');
  if ([...S().delegations.values()].some((d) => d.from === u.id && !d.endedAt && d.start <= end && start <= d.end)) fail(409, 'You already have a delegate in this period. End that one first.');
  store.putRow('delegations', { from: u.id, to, start, end, at: now() }); notify(to, 'delegation', u.id, u);
  store.audit(u, 'DELEGATE', { to: e.name, start, end }); store.save(); return delegations(u);
}
export function endDelegation(id, u) {
  const d = rowId('delegations', id); if (!d || (u.role !== 'hr' && (d.from !== u.id || u.actor))) fail(404, 'Unknown delegation');
  store.putRow('delegations', { ...d, endedAt: now() }); store.audit(u, 'DELEGATE_END', { to: person_(d.to).name }); store.save(); return delegations(u);
}

/* ---------------- bulk approval ---------------- */
/** Approve several worksheets, lowest level first so a team and its sub-teams can go together. What cannot be approved is reported; the rest still counts. */
export function approveMany({ items }, u) {
  const want = new Map(list(items, 'items', 2000).map((x) => [String(object(x, 'item').id), { submittedAt: x.submittedAt, step: x.step }])), depth = (id) => T().chain(id).length;
  for (const id of want.keys()) known(id);
  const approved = [], skipped = []; let more = 0;
  for (const id of [...want.keys()].sort((a, b) => depth(b) - depth(a))) {
    try { if (!svc.approve(id, u, want.get(id)).approved) more++; approved.push(id); }
    catch (e) { if (!(e instanceof HttpError)) throw e; skipped.push({ ...person_(id), reason: e.message }); }
  }
  return { approved: approved.length, more, skipped };
}

/* ---------------- notices and reminders (inside CompFlow only: nothing is e-mailed) ---------------- */
export function notices(u) {
  const mine = [...S().notices.values()].filter((n) => n.to === u.id && !n.readAt).reverse();
  return { total: mine.length, items: mine.slice(0, 20).map((n) => ({ id: n.id, kind: n.kind, by: n.by, at: n.at, about: n.mgrId ? person_(n.mgrId) : null })) };
}
export function readNotice(id, u) {
  for (const n of id === 'all' ? [...S().notices.values()].filter((x) => x.to === u.id && !x.readAt) : [rowId('notices', id)]) { if (n?.to !== u.id) fail(404, 'Unknown notice'); store.putRow('notices', { ...n, readAt: now() }); }
  store.save(); return { ok: true };
}
/** Remind managers to submit, or, when a worksheet is submitted, its approver to decide. At most one of each kind per person per day. */
export function remind({ ids, all }, u) {
  const wide = ['hr', 'exec'].includes(u.role); if (all && !wide) fail(403, 'Only HR and executives can remind everyone');
  if (!['planning', 'calibration', 'approval'].includes(S().cycle.state)) fail(409, 'There is nothing to remind anyone about at this stage of the cycle');
  const day = new Date(Date.now() - 864e5).toISOString(), recent = new Set([...S().notices.values()].filter((n) => n.at > day).map((n) => `${n.to}|${n.kind}`)); let sent = 0, skipped = 0;
  for (const id of all ? nodesWithReports() : list(ids, 'ids', 2000)) {
    const e = known(id); if (!T().isMgr(id)) fail(400, `${e.name} has no worksheet`);
    if (!wide && !T().chain(id).includes(u.id)) fail(403, 'You can only remind managers in your organization');
    const st = statusOf(id); if (st === 'approved') continue;
    const [people, kind] = st === 'submitted' ? [waitingFor(id).slice(0, 3), 'approve'] : [[id], 'submit'], to = people.filter((x) => !own(x, u) && !recent.has(`${x}|${kind}`));
    if ((kind === 'submit' && !mayEditState()) || !to.length) { skipped++; continue; }
    for (const x of to) { recent.add(`${x}|${kind}`); notify(x, kind, kind === 'submit' ? id : null, u); sent++; }
  }
  store.audit(u, 'REMIND', { sent, skipped }); store.save(); return { sent, skipped };
}

/* ---------------- comments and files ---------------- */
const seeSheet = (mgrId, u) => { known(mgrId); if (!T().isMgr(mgrId)) fail(404, 'Unknown manager'); if (!canView(u, mgrId)) fail(403, 'Outside your organization'); };
/** Nobody reads comments about themselves here, even with access to the worksheet. */
const thread = (mgrId, u) => [...S().worksheet_comments.values()].filter((c) => c.mgrId === mgrId && !(c.empId && own(c.empId, u)));
const view = (c) => ({ id: c.id, empId: c.empId || null, by: c.by, at: c.at, text: c.text || '', file: c.file ? { name: c.file, size: c.size } : null });
export function comments(mgrId, u) { seeSheet(mgrId, u); return thread(mgrId, u).map(view); }

const MAX_FILE = 2 * 1024 * 1024, starts = (...b) => (f) => b.every((x, i) => f[i] === x), text = (f) => !f.includes(0);
const KINDS = { '.pdf': starts(0x25, 0x50, 0x44, 0x46), '.png': starts(0x89, 0x50, 0x4e, 0x47), '.jpg': starts(0xff, 0xd8, 0xff), '.jpeg': starts(0xff, 0xd8, 0xff), '.docx': starts(0x50, 0x4b, 3, 4), '.xlsx': starts(0x50, 0x4b, 3, 4), '.csv': text, '.txt': text };
/** Allowed types only, and the content has to look like what the name says. Files are always sent back as downloads, never shown in the page. */
function checkFile(f) {
  const { name, data } = object(f, 'file'); if (typeof name !== 'string' || typeof data !== 'string') fail(400, 'file needs a name and data');
  const clean = path.win32.basename(name).replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"/\\|?*]/g, '').trim().slice(-120), kind = KINDS[path.extname(clean).toLowerCase()];
  if (!kind || clean.startsWith('.')) fail(400, `This file type is not allowed. Use ${Object.keys(KINDS).map((k) => k.slice(1)).join(', ')}.`);
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data)) fail(400, 'file data must be base64');
  const content = Buffer.from(data, 'base64'); if (!content.length) fail(400, 'The file is empty'); if (content.length > MAX_FILE) fail(413, 'The file is larger than 2 MB');
  if (!kind(content)) fail(400, 'The file content does not match its type'); return { name: clean, content };
}
export function addComment(mgrId, { text: body = '', emp, file: f }, u) {
  seeSheet(mgrId, u); if (typeof body !== 'string') fail(400, 'text must be text');
  const words = body.trim(); if (words.length > 2000) fail(400, 'A comment can have at most 2,000 characters'); if (!words && !f) fail(400, 'Write a comment or attach a file');
  if (emp !== undefined && emp !== null) { if (!T().reports(mgrId).includes(emp)) fail(404, 'Employee does not report to this manager'); if (own(emp, u)) fail(403, 'Conflict of interest: this is about your own pay'); }
  const got = f ? checkFile(f) : null, c = store.putRow('worksheet_comments', { mgrId, empId: emp || undefined, byId: u.actor || u.id, by: u.name, text: words, at: now(), file: got?.name, size: got?.content.length });
  if (got) store.putFile(c.id, got.content);
  // tell the other side: the worksheet's owner, or the manager above when the owner wrote it
  const to = u.id === mgrId ? T().byId.get(mgrId).managerId : mgrId; if (!emp || to !== emp) notify(to, 'comment', mgrId, u);
  store.audit(u, 'COMMENT', { mgrId, empId: emp || undefined, file: got?.name }); store.save(); return comments(mgrId, u);
}
export function file(id, u) {
  const c = rowId('worksheet_comments', id); if (!c?.file || !canView(u, c.mgrId) || (c.empId && own(c.empId, u))) fail(404, 'Unknown file');
  return { download: c.file, content: store.getFile(c.id) };
}

/* ---------------- one person: calculation, salary history, comments ---------------- */
export async function person(mgrId, empId, u) {
  seeSheet(mgrId, u); if (!T().reports(mgrId).includes(empId)) fail(404, 'Employee does not report to this manager');
  const e = T().byId.get(empId), out = { steps: e.eligible ? E.explainRow(e, S().inputs[empId] || {}, ctx(), fit(mgrId)) : [], comments: own(empId, u) ? [] : thread(mgrId, u).filter((c) => c.empId === empId).map(view), history: [], historyError: false };
  try { out.history = await fusion.salaryHistory(e, S().emps); } catch (x) { console.error('Salary history:', x.message); out.historyError = true; }   // the rest of the panel is still useful
  return out;
}

/* ---------------- many edits at once ---------------- */
function editable(mgrId, u) { const sh = sheetFor(mgrId, u); if (!sh.canEdit) fail(409, sh.locked ? 'Worksheet is locked (cycle state or submitted)' : 'You cannot edit this worksheet'); return sh; }
/** edits: [{ e, cur, patch }]. Each person gets their own audit entry, as if typed in. */
function save(mgrId, u, edits, via) {
  reopenForEdit(mgrId, u, { action: via });
  for (const { e, cur, patch } of edits) { store.putInput(e.id, cur); store.audit(u, 'EDIT', { emp: e.name, empId: e.id, patch, via }); }
  const n = nodeRec(mgrId); if (n.status === 'returned') n.status = 'in_progress';
  store.save(); return sheetFor(mgrId, u);
}
const eq = (a, b) => String(a ?? '') === String(b ?? '');

/**
 * Spreadsheet upload. Without \`apply\` it only reports what would change. A column that is present but empty clears the value; a missing column changes nothing.
 * All rows are saved or none.
 */
export function importRows(mgrId, { rows, apply = false }, u) {
  const sh = editable(mgrId, u), team = new Set(sh.rows.map((r) => r.id)), seen = new Set(), edits = [], changes = [], errors = [];
  list(rows, 'rows', 1000).forEach((x, i) => {
    object(x, 'row'); const id = String(x.id ?? '').trim(), line = Number.isInteger(x.line) ? x.line : i + 2, bad = (error) => errors.push({ line, id: id.slice(0, 40), name: e?.name || '', error });
    const e = team.has(id) ? T().byId.get(id) : null; if (!e) return bad('This person is not in this team');
    if (seen.has(id)) return bad('This person appears twice'); seen.add(id);
    const old = S().inputs[id] || {}, patch = Object.fromEntries(svc.FIELDS.filter((k) => k in x).map((k) => [k, x[k]])); let cur;
    try { cur = svc.applyPatch(e, old, patch, { blank: true }); } catch (err) { if (!(err instanceof HttpError)) throw err; return bad(err.message); }
    const diff = svc.FIELDS.filter((k) => k in patch && !eq(old[k], cur[k])); if (!diff.length) return;
    if (!e.eligible) return bad(`Not eligible: ${e.ineligibleReason}`); if (own(id, u)) return bad('Conflict of interest: you cannot set your own pay');
    if (x.was && diff.some((k) => k in object(x.was, 'was') && !eq(old[k], x.was[k]))) return bad('Someone else changed this person after you checked the file. Check it again.');
    edits.push({ e, cur, patch: Object.fromEntries(diff.map((k) => [k, cur[k] ?? null])) });
    for (const k of diff) changes.push({ id, name: e.name, field: k, from: old[k] ?? '', to: cur[k] ?? '' });
  });
  if (!apply) return { people: edits.length, changes, errors };
  if (errors.length) throw new HttpError(422, 'Nothing was saved. Fix these rows and try again.', errors.slice(0, 20).map((x) => ({ emp: x.name || x.id, msg: x.error })));
  return save(mgrId, u, edits, 'upload');
}

/* ---------------- saved models: merit % by rating ---------------- */
function modelDef(m) {
  object(m, 'model'); const r = object(m.rates, 'model.rates');
  return { rates: Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, V.num(r[p], { min: 0, max: 100, name: `rate for rating ${p}` })])), cap: m.cap !== false, fit: m.fit !== false };
}
const mayUse = (m, u) => m.owner === u.id || m.shared;
export const models = (u) => [...S().saved_models.values()].filter((m) => mayUse(m, u)).map((m) => ({ id: m.id, name: m.name, shared: m.shared, mine: m.owner === u.id, def: m.def })).sort((a, b) => a.name.localeCompare(b.name));
export function saveModel({ name, model, shared = false }, u) {
  if (typeof name !== 'string' || !name.trim() || name.length > 60) fail(400, 'name must be 1–60 characters'); if (shared && u.role !== 'hr') fail(403, 'Only HR can share a model with everyone');
  const def = modelDef(model), mine = [...S().saved_models.values()].filter((m) => m.owner === u.id), old = mine.find((m) => m.name.toLowerCase() === name.trim().toLowerCase());
  if (!old && mine.length >= 20) fail(409, 'You can keep up to 20 models. Delete one first.');
  store.putRow('saved_models', { id: old?.id, owner: u.id, name: name.trim(), shared: !!shared, def, at: now() }); store.save(); return models(u);
}
export function deleteModel(id, u) { const m = rowId('saved_models', id); if (!m || m.owner !== u.id) fail(404, 'Unknown model'); store.dropRow('saved_models', m.id); store.save(); return models(u); }
/** Preview or apply. `fit` lowers every rate by the same share until the team is within its budget; it never raises them. */
export function applyModel(mgrId, { model, overwrite = false, apply = false }, u) {
  const sh = editable(mgrId, u), d = modelDef(model), max = S().cycle.maxMeritPct, inputs = S().inputs;
  const who = sh.rows.filter((r) => r.eligible && !own(r.id, u) && (overwrite || r.input.merit === undefined)).map((r) => ({ e: T().byId.get(r.id), old: inputs[r.id] || {}, want: Math.min(d.rates[r.perf], max, d.cap ? r.guideline.max : 100) }));
  const rest = sh.budget.directSpend - who.reduce((a, x) => a + row(x.e).r.budgetBase, 0);
  const at = (f) => who.map((x) => Math.floor(x.want * f * 10 + 1e-9) / 10), cost = (rates) => E.round2(rest + who.reduce((a, x, i) => a + E.computeRow(x.e, { ...x.old, merit: rates[i] }, ctx()).budgetBase, 0));
  let f = 1; if (d.fit && cost(at(1)) > sh.budget.direct) { let lo = 0, hi = 1; for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (cost(at(m)) <= sh.budget.direct) lo = m; else hi = m; } f = lo; }
  const rates = at(f), spend = cost(rates);
  if (!apply) return { people: who.length, skipped: sh.rows.filter((r) => r.eligible).length - who.length, scale: E.round2(f * 100), spend, budget: sh.budget.direct, over: spend > sh.budget.direct + 0.5 };
  return save(mgrId, u, who.map((x, i) => ({ e: x.e, cur: { ...x.old, merit: rates[i] }, patch: { merit: rates[i] } })), 'model');
}
