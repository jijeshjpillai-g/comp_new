// Off-cycle changes: a raise, promotion or one-time payment outside the annual review. Two approvals: a manager above, and HR.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as V from './validate.js';
import * as fusion from './fusion.js';

const { S, T, ctx, known, fail, canView, need, own, conflict, mayEditState, reopenForEdit } = svc.shared;
const now = () => new Date().toISOString(), rowId = (id) => S().pay_requests.get(/^\d{1,15}$/.test(id) ? Number(id) : -1) || fail(404, 'Unknown request');
const OPEN = () => ['draft'].includes(S().cycle.state) || mayEditState();
const mgrView = (u, e) => e.id !== u.id && canView(u, e.managerId);
/** HR people with no stake in this request: not the person, not who asked, and not someone who works for the person. */
const freeHr = (q) => svc.users().filter((h) => h.role === 'hr' && h.id !== q.empId && h.id !== q.byId && !T().chain(h.id).includes(q.empId) && !q.decisions.some((d) => d.byId === h.id));
/** Pay after the change, by the same rules as the annual review. */
function price(e, terms) { const input = terms.kind === 'payment' ? { lump: terms.amount } : terms.kind === 'promotion' ? { promoTo: terms.newGrade, promoPct: terms.pct } : { merit: terms.pct }; return E.computeRow(e, input, ctx()); }
const summary = (e, r) => ({ currency: e.currency, basic: e.salary, newBasic: r.newSalary, grade: e.grade, newGrade: r.newGrade, payment: r.lump, yearly: E.roundAmt(r.recurring + r.allowDelta, e.currency), base: r.costBase, pct: r.totalPct, overMax: r.newSalary > r.newMax + 0.5 });
function read({ kind, pct, grade, amount }, e) {
  const k = V.oneOf(kind, ['raise', 'promotion', 'payment'], 'kind');
  if (k === 'payment') { const a = E.roundAmt(V.num(amount, { min: 0.01, max: 1e7, name: 'Amount' }), e.currency); if (!(a > 0)) fail(400, 'Amount is too small'); return { kind: k, amount: a }; }
  const p = V.num(pct ?? 0, { min: k === 'raise' ? 0.01 : 0, max: 50, name: 'Increase %' }); if (k === 'raise') return { kind: k, pct: p };
  const g = V.num(grade, { min: 1, max: 8, int: true, name: 'New grade' }); if (g <= e.grade) fail(400, `The new grade must be above G${e.grade}`); return { kind: k, pct: p, newGrade: g };
}
const DATE_FROM = () => { const d = new Date(Date.now() - 92 * 864e5); return d.toISOString().slice(0, 10); };
/** Preview, or send for approval with `apply`. */
export function request({ emp, date, reason, apply = false, ...terms }, u) {
  need(u, 'hr', 'manager', 'exec'); const e = known(emp); if (own(emp, u)) fail(403, 'Conflict of interest: you cannot change your own pay'); if (!e.managerId) fail(400, 'The Group CEO’s pay is set by the Compensation Committee'); if (u.role === 'exec' && !T().chain(emp).includes(u.id) || !mgrView(u, e)) fail(403, 'Outside your organization');
  if (!OPEN()) fail(409, 'Off-cycle changes are closed from the approval stage until the annual review is complete'); const x = read(terms, e), r = price(e, x), s = summary(e, r); if (!apply) return s;
  const d = V.isoDate(date, 'Effective date'); if (d >= S().cycle.effectiveDate) fail(400, `Use the annual review for changes from ${S().cycle.effectiveDate}`); if (d < DATE_FROM() || d <= e.lastIncreaseDate && x.kind !== 'payment') fail(400, d < DATE_FROM() ? 'The effective date is more than three months ago' : `The last increase was on ${e.lastIncreaseDate}. Choose a later date.`);
  if (typeof reason !== 'string' || reason.trim().length < 5 || reason.length > 500) fail(400, 'Give a reason of 5 to 500 characters'); if ([...S().pay_requests.values()].some((q) => q.empId === emp && q.status === 'waiting')) fail(409, 'A request for this person is already waiting for approval');
  store.putRow('pay_requests', { empId: emp, kind: x.kind, status: 'waiting', date: d, terms: { ...x, ...s }, reason: reason.trim(), byId: u.actor || u.id, by: u.name, at: now(), decisions: [] });
  store.audit(u, 'OFFCYCLE_REQUEST', { emp: e.name, empId: emp, kind: x.kind, date: d, base: s.base }); store.save(); return list(u);
}
/** Which of the two approvals this person can give, or null. One person can never give both. */
function step(q, u) {
  const e = T().byId.get(q.empId); if (!e || q.status !== 'waiting' || own(q.empId, u) || own(q.byId, u) || q.decisions.some((d) => own(d.byId, u))) return null; const done = (k) => q.decisions.some((d) => d.step === k), above = T().chain(q.empId).filter((id) => id !== q.byId);
  // With nobody else above the person, the committee stands in. Whoever is the only possible line approver gives that approval, not the other one, or the request could never finish.
  const line = !done('line') && (above.length ? above.includes(u.id) : u.role === 'board'), only = line && (!above.length || above.length === 1), free = freeHr(q);
  if (!done('hr') && !only && (free.length ? free.some((h) => h.id === u.id) : ['exec', 'board'].includes(u.role))) return 'hr';
  return line ? 'line' : null;
}
const sees = (q, u) => { const e = T().byId.get(q.empId); return !!e && !own(q.empId, u) && (own(q.byId, u) || (u.role === 'manager' ? canView(u, e.managerId) : true)); };
export function list(u) {
  const items = [...S().pay_requests.values()].filter((q) => sees(q, u)).reverse().slice(0, 200).map((q) => { const e = T().byId.get(q.empId); return { id: q.id, empId: q.empId, name: e.name, nameAr: e.nameAr, title: e.title, kind: q.kind, status: q.status, date: q.date, terms: q.terms, reason: q.reason, by: q.by, at: q.at, decisions: q.decisions.map(({ byId, ...d }) => d), need: ['line', 'hr'].filter((k) => !q.decisions.some((d) => d.step === k)), canDecide: !!step(q, u), canWithdraw: q.status === 'waiting' && own(q.byId, u) }; });
  const done = [...S().pay_requests.values()].filter((q) => q.status === 'approved');
  return { items, open: OPEN(), canRequest: OPEN() && ['hr', 'manager', 'exec'].includes(u.role), before: S().cycle.effectiveDate, files: u.role === 'hr' ? Object.keys(fusion.buildHdlFiles(done.flatMap((q) => q.changes || []))) : [], approved: u.role === 'manager' ? null : { n: done.length, base: E.round2(done.reduce((a, q) => a + q.terms.base, 0)) } };
}
/** People this user may ask for: their own organization, or anyone for HR. */
export function people(q, u) {
  need(u, 'hr', 'manager', 'exec'); const s = String(q || '').trim().toLowerCase(), out = []; if (s.length < 2) return out;
  for (const e of S().emps) if (e.managerId && !own(e.id, u) && `${e.id} ${e.name} ${e.nameAr || ''} ${e.title}`.toLowerCase().includes(s) && (u.role === 'hr' || T().chain(e.id).includes(u.id))) { out.push({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, grade: e.grade, currency: e.currency }); if (out.length === 20) break; } return out;
}
export function decide(id, { approve, comment = '' }, u) {
  const q = rowId(id); if (!sees(q, u)) fail(404, 'Unknown request'); if (typeof approve !== 'boolean') fail(400, 'approve must be true or false'); if (q.status !== 'waiting') conflict('Someone already decided this request. Reload the page.');
  const k = step(q, u); if (!k) fail(403, 'You cannot decide this request. It needs a manager above the person and HR, and neither can be who asked for it.'); if (typeof comment !== 'string' || comment.length > 500) fail(400, 'A comment can have at most 500 characters'); if (!approve && comment.trim().length < 3) fail(400, 'Give a reason for refusing');
  const e = known(q.empId), row = { ...q, decisions: [...q.decisions, { step: k, byId: u.actor || u.id, by: u.name, approve, comment: comment.trim(), at: now() }] };
  if (!approve) row.status = 'refused'; else if (row.decisions.length === 2) Object.assign(row, carryOut(e, q, u));
  store.putRow('pay_requests', row); if (row.status !== 'waiting' && !own(q.byId, u)) store.putRow('notices', { to: q.byId, kind: row.status === 'approved' ? 'offcycle_ok' : 'offcycle_no', mgrId: q.empId, by: u.name, at: now() });
  store.audit(u, approve ? 'OFFCYCLE_APPROVE' : 'OFFCYCLE_REFUSE', { emp: e.name, empId: e.id, step: k, done: row.status === 'approved' }); store.save(); return list(u);
}
/** Both approvals are in: the new pay becomes the person's record. */
function carryOut(e, q, u) {
  if (!OPEN()) fail(409, 'Off-cycle changes are closed from the approval stage until the annual review is complete'); const r = price(e, q.terms), s = summary(e, r);
  if (['basic', 'newBasic', 'grade', 'newGrade', 'payment'].some((k) => s[k] !== q.terms[k])) conflict('This person’s pay or range changed after the request was made, so the figures no longer match. Refuse it and ask for a new request.');
  const changes = fusion.buildChanges([e], [{ id: e.id, ...r }], { effectiveDate: q.date, currency: S().cycle.currency }); if (q.kind === 'payment') return { status: 'approved', changes };
  reopenForEdit(e.managerId, u, { emp: e.name, action: 'off-cycle change' }); const input = S().inputs[e.id];
  if (r.newGrade !== e.grade) { if (input?.promoTo && input.promoTo <= r.newGrade) store.putInput(e.id, { ...input, promoTo: null, promoPct: undefined }); store.putRow('job_events', { empId: e.id, kind: 'transfer', date: q.date, fromGrade: e.grade, fromDivision: e.division, by: u.name, at: now() }); }
  store.putEmp(e, { salary: r.newSalary, grade: r.newGrade, min: r.newMin, mid: r.newMid, max: r.newMax, lastIncreaseDate: q.date, ...fusion.allowances(e, r) }); return { status: 'approved', changes };
}
export function withdraw(id, u) { const q = rowId(id); if (!own(q.byId, u)) fail(404, 'Unknown request'); if (q.status !== 'waiting') conflict('This request was already decided'); store.putRow('pay_requests', { ...q, status: 'withdrawn' }); store.audit(u, 'OFFCYCLE_WITHDRAW', { empId: q.empId }); store.save(); return list(u); }
/** Approved changes as HCM Data Loader files, because they fall outside the annual load. */
export function file(name, u) { need(u, 'hr'); const files = fusion.buildHdlFiles([...S().pay_requests.values()].filter((q) => q.status === 'approved').flatMap((q) => q.changes || [])); if (!Object.hasOwn(files, name)) fail(404, 'Unknown file'); return { download: name, content: Buffer.from(files[name]) }; }
