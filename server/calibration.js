// Calibration sessions: a group agrees ratings and potential side by side. Changes are proposals until HR closes the session.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as V from './validate.js';

const { S, T, known, fail, canView, row, reopenForEdit, mayEditState, own, need, conflict } = svc.shared;
export const POTENTIAL = ['Low', 'Medium', 'High'], TARGET = { 1: 4, 2: 11, 3: 50, 4: 25, 5: 10 }, MIN = 5, MAX = 500;
const now = () => new Date().toISOString();
const find = (id, u) => { const s = S().calibration_sessions.get(/^\d{1,15}$/.test(id) ? Number(id) : -1); if (!s || u.role === 'board' || !canView(u, s.scope)) fail(404, 'Unknown calibration session'); return s; };
const inside = (scope, lo, hi) => T().subtree(scope).map((id) => T().byId.get(id)).filter((e) => e && e.eligible && e.grade >= lo && e.grade <= hi);
const people = (s) => inside(s.scope, s.minGrade, s.maxGrade);
/** The latest proposal for each person. */
const proposals = (s) => { const m = new Map(); for (const x of S().calibration_moves.values()) if (x.sid === s.id && !(m.get(x.empId)?.id > x.id)) m.set(x.empId, x); return m; };
/** HR runs the session; the managers above the people in it can propose changes. */
const mayMove = (s, u) => !s.closedAt && mayEditState() && (u.role === 'hr' || u.id === s.scope || T().chain(s.scope).includes(u.id));
const brief = (id) => { const e = T().byId.get(id); return { id, name: e.name, nameAr: e.nameAr, title: e.title }; };
const head = (s, u) => ({ id: s.id, name: s.name, scope: brief(s.scope), minGrade: s.minGrade, maxGrade: s.maxGrade, by: s.by, at: s.at, closedAt: s.closedAt || null, closedBy: s.closedBy || null, applied: s.result ? s.result.applied : null, canMove: mayMove(s, u), canClose: u.role === 'hr' && !s.closedAt });
const spread = (list) => [1, 2, 3, 4, 5].map((p) => list.filter((x) => x === p).length);

export function list(u) {
  need(u, 'hr', 'exec', 'manager');
  return { canCreate: u.role === 'hr' && mayEditState(), target: TARGET, sessions: [...S().calibration_sessions.values()].filter((s) => canView(u, s.scope)).map((s) => ({ ...head(s, u), people: s.result ? s.result.people : people(s).length, changed: s.result ? s.result.changed : [...proposals(s).values()].filter((x) => x.perf !== x.fromPerf || x.potential !== x.fromPotential).length })).sort((a, b) => Number(!!a.closedAt) - Number(!!b.closedAt) || b.id - a.id) };
}
/** Organizations HR can choose, with how many people a session would hold. */
export function orgs({ q = '', minGrade = 1, maxGrade = 9 }, u) {
  need(u, 'hr'); const s = String(q).trim().toLowerCase(), lo = V.num(minGrade, { min: 1, max: 9, int: true, name: 'minGrade' }), hi = V.num(maxGrade, { min: 1, max: 9, int: true, name: 'maxGrade' }), out = []; if (s.length < 2) return out;
  for (const e of S().emps) { if (!T().isMgr(e.id) || !`${e.name} ${e.nameAr || ''} ${e.title} ${e.site || ''} ${e.division || ''}`.toLowerCase().includes(s)) continue; out.push(e); }
  return out.sort((a, b) => b.grade - a.grade || a.name.localeCompare(b.name)).slice(0, 20).map((e) => ({ ...brief(e.id), people: inside(e.id, lo, hi).length }));
}
export function create({ name, scope, minGrade, maxGrade, target = TARGET }, u) {
  need(u, 'hr'); if (!mayEditState()) fail(409, 'Calibration is open only during planning and calibration');
  if (typeof name !== 'string' || !name.trim() || name.length > 80) fail(400, 'name must be 1–80 characters');
  known(scope); if (!T().isMgr(scope)) fail(400, 'Choose a manager with a team');
  const lo = V.num(minGrade, { min: 1, max: 9, int: true, name: 'minGrade' }), hi = V.num(maxGrade, { min: 1, max: 9, int: true, name: 'maxGrade' }); if (lo > hi) fail(400, 'The lowest grade must not be above the highest');
  if (!target || typeof target !== 'object') fail(400, 'target must be an object {rating: %}');
  const curve = Object.fromEntries([1, 2, 3, 4, 5].map((p) => [p, V.num(target[p], { min: 0, max: 100, name: `target for rating ${p}` })])); if (Math.abs(Object.values(curve).reduce((a, b) => a + b, 0) - 100) > 0.01) fail(400, 'The target curve must add up to 100%');
  const n = inside(scope, lo, hi).length; if (n < MIN || n > MAX) fail(400, `A session needs ${MIN} to ${MAX} people; this selection has ${n}`);
  const under = (a, b) => a === b || T().chain(a).includes(b);
  const clash = [...S().calibration_sessions.values()].find((s) => !s.closedAt && s.minGrade <= hi && lo <= s.maxGrade && (under(s.scope, scope) || under(scope, s.scope))); if (clash) fail(409, `Some of these people are already in the open session “${clash.name}”. Close that one first.`);
  const s = store.putRow('calibration_sessions', { name: name.trim(), scope, minGrade: lo, maxGrade: hi, target: curve, byId: u.actor || u.id, by: u.name, at: now() });
  store.audit(u, 'CALIBRATION_OPEN', { session: s.name, scope: T().byId.get(scope).name, people: n }); store.save(); return session(String(s.id), u);
}
export function session(id, u) {
  const s = find(id, u), t = T(), mv = proposals(s), all = s.closedAt ? [] : people(s), rows = [];
  for (const e of all) {
    if (own(e.id, u)) continue; const m = mv.get(e.id), r = row(e).r, band = E.bandOf(E.compaRatio(e)).id;
    rows.push({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, grade: e.grade, manager: t.byId.get(e.managerId)?.name, from: { perf: e.perf, potential: e.potential }, perf: m ? m.perf : e.perf, potential: m ? m.potential : e.potential, reason: m?.reason || '', by: m?.by || '', compa: E.round2(E.compaRatio(e)), merit: r.merit, guides: [1, 2, 3, 4, 5].map((p) => { const g = S().cycle.matrix[p][band]; return [g[0], g[2]]; }) });
  }
  const changes = s.closedAt ? [...mv.values()].filter((x) => !own(x.empId, u) && t.byId.get(x.empId) && (x.perf !== x.fromPerf || x.potential !== x.fromPotential)).map((x) => ({ ...brief(x.empId), from: { perf: x.fromPerf, potential: x.fromPotential }, perf: x.perf, potential: x.potential, reason: x.reason, by: x.by })) : [];
  return { ...head(s, u), target: s.target, you: all.some((e) => own(e.id, u)), rows, changes, before: s.result ? s.result.before : spread(all.map((e) => e.perf)), after: s.result ? s.result.after : spread(all.map((e) => mv.get(e.id)?.perf ?? e.perf)) };
}
export function move(id, { emp, perf, potential, reason, was }, u) {
  const s = find(id, u); if (s.closedAt) fail(409, 'This session is closed'); if (!mayEditState()) fail(409, 'Calibration is open only during planning and calibration'); if (!mayMove(s, u)) fail(403, 'You can view this session but not change it');
  const e = known(emp); if (!people(s).includes(e)) fail(404, 'This person is not in the session'); if (own(emp, u)) fail(403, 'Conflict of interest: you cannot change your own rating');
  const p = V.num(perf, { min: 1, max: 5, int: true, name: 'perf' }), pot = V.oneOf(potential, POTENTIAL, 'potential');
  if (typeof reason !== 'string' || reason.trim().length < 3 || reason.length > 500) fail(400, 'Give a reason of 3 to 500 characters');
  const last = proposals(s).get(emp), cur = last || e;
  if (was !== undefined && (!was || was.perf !== cur.perf || was.potential !== cur.potential)) conflict(`${last?.by || 'Someone else'} changed ${e.name} to rating ${cur.perf}, potential ${cur.potential}, after you opened this page. Your change was not saved.`);
  if (p === cur.perf && pot === cur.potential) fail(400, 'Choose a different rating or potential');
  store.putRow('calibration_moves', { sid: s.id, empId: emp, fromPerf: e.perf, fromPotential: e.potential, perf: p, potential: pot, reason: reason.trim(), byId: u.actor || u.id, by: u.name, at: now() });
  store.audit(u, 'CALIBRATION_MOVE', { session: s.name, emp: e.name, empId: emp, from: `${cur.perf}/${cur.potential}`, to: `${p}/${pot}`, reason: reason.trim() }); store.save(); return session(id, u);
}
/** Close and apply every proposal, or discard them all. HR's own proposed change is applied by whoever else in HR closes the session. */
export function close(id, { apply = true, changed }, u) {
  const s = find(id, u); need(u, 'hr'); if (s.closedAt) fail(409, 'This session is closed'); if (apply && !mayEditState()) fail(409, 'Calibration is open only during planning and calibration');
  const all = people(s), here = new Set(all.map((e) => e.id)), list = [...proposals(s).values()].filter((x) => here.has(x.empId) && (x.perf !== x.fromPerf || x.potential !== x.fromPotential)), t = T();
  if (apply && list.some((x) => own(x.empId, u))) fail(403, 'Conflict of interest: this session changes your own rating, so someone else in HR must close it');
  if (changed !== undefined && changed !== list.filter((x) => !own(x.empId, u)).length) conflict('Someone changed this session after you opened this page. Review it before closing.');
  const before = spread(all.map((e) => e.perf)), after = apply ? spread(all.map((e) => list.find((x) => x.empId === e.id)?.perf ?? e.perf)) : before, reopened = new Set();
  if (apply) for (const x of list) {
    const e = t.byId.get(x.empId); if (x.perf !== e.perf && ['submitted', 'approved'].includes(S().nodes[e.managerId]?.status)) { reopenForEdit(e.managerId, u, { action: 'calibration', session: s.name }); reopened.add(e.managerId); }
    store.putEmp(e, { perf: x.perf, potential: x.potential });
  }
  for (const m of reopened) store.putRow('notices', { to: m, kind: 'ratings', mgrId: m, by: u.name, at: now() });
  store.putRow('calibration_sessions', { ...s, closedAt: now(), closedBy: u.name, result: { applied: !!apply, people: all.length, changed: list.length, before, after } });
  store.audit(u, apply ? 'CALIBRATION_APPLY' : 'CALIBRATION_DISCARD', { session: s.name, changed: list.length, reopened: reopened.size }); store.save(); return { ...session(id, u), reopened: reopened.size };
}
