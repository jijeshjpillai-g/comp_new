// Pay letters and personal statements. Every figure comes from the same calculation as the worksheet and the Fusion load.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as R from './rewards.js';
import * as fusion from './fusion.js';

const { S, T, known, fail, canView, need, own, row } = svc.shared;
const released = () => S().cycle.letters || null, FINAL = () => ['finalized', 'published'].includes(S().cycle.state);
const person = (e) => ({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title, grade: e.grade, division: e.division, country: e.country, managerId: e.managerId });
function facts(e) {
  const { r } = row(e), none = !e.eligible, h = e.housing || 0, tr = e.transport || 0, after = none ? { housing: h, transport: tr } : fusion.allowances(e, r), amt = (n) => E.roundAmt(n, e.currency), { bonus: b, grant: g } = R.rewardOf(e), basic = none ? e.salary : r.newSalary;
  const now = { basic: e.salary, housing: h, transport: tr, total: amt(e.salary + h + tr) }, next = { basic, ...after, total: amt(basic + after.housing + after.transport) };
  return {
    person: person(e), currency: e.currency, effectiveDate: S().cycle.effectiveDate, cycle: S().cycle.name, eligible: e.eligible, reason: e.ineligibleReason || null, now, next, newGrade: none ? e.grade : r.newGrade,
    change: { merit: none ? 0 : r.meritAmt, promotion: none ? 0 : r.promoAmt, equity: none ? 0 : r.equityAmt, allowances: none ? 0 : r.allowDelta, basic: none ? 0 : r.recurring, pct: none ? 0 : r.totalPct, yearly: amt(next.total - now.total) }, lump: none ? 0 : r.lump,
    bonus: b && { plan: b.plan, amount: b.amount, target: b.target, payDate: b.payDate, days: b.days, year: b.year, why: b.why, personal: b.personal, parts: b.parts }, grant: g?.value ? { plan: g.plan, type: g.type, units: g.units, price: g.price, value: g.value, date: g.date, perfShare: g.perfShare, tranches: g.tranches } : null, held: R.heldBy(e),
  };
}
/** People see their own only after HR has released letters. Managers and HR see a preview of the people they plan for. */
export function statement(id, u) {
  const e = known(id === 'me' ? u.actor || u.id : id), mine = own(e.id, u), out = released();
  if (mine) { if (!out || !FINAL()) return { waiting: true, person: person(e) }; } else { need(u, 'hr', 'exec', 'manager'); if (!e.managerId ? u.role === 'manager' : !canView(u, e.managerId)) fail(403, 'Outside your organization'); }
  return { ...facts(e), mine, released: out && FINAL() ? { at: out.at.slice(0, 10), signatory: out.signatory, signTitle: out.signTitle, company: out.company, noteEn: out.noteEn, noteAr: out.noteAr } : null };
}
/** A manager's direct reports, for reading or printing their letters together. */
export function team(id, u) {
  need(u, 'hr', 'exec', 'manager'); const m = known(id); if (!canView(u, id)) fail(403, 'Outside your organization'); const t = T();
  return { manager: { ...person(m), managerId: m.managerId }, state: S().cycle.state, released: released(), canRelease: u.role === 'hr' && FINAL(), letters: t.reports(id).filter((x) => !own(x, u)).map((x) => ({ ...statement(x, u), isManager: t.isMgr(x) })) };
}
const text = (v, name, max, min = 0) => (typeof (v ?? '') === 'string' && (v ?? '').trim().length >= min && (v ?? '').length <= max ? (v ?? '').trim() : fail(400, `${name} must be ${min ? min + '–' : 'up to '}${max} characters`));
export function release({ on = true, company, signatory, signTitle, noteEn, noteAr }, u) {
  need(u, 'hr'); if (!FINAL()) fail(409, 'Letters can be released after the cycle is finalized'); if (typeof on !== 'boolean') fail(400, 'on must be true or false');
  S().cycle.letters = on ? { at: new Date().toISOString(), by: u.name, company: text(company, 'Company', 100, 2), signatory: text(signatory, 'Signed by', 100, 2), signTitle: text(signTitle, 'Job title', 100, 2), noteEn: text(noteEn, 'Message', 600), noteAr: text(noteAr, 'Arabic message', 600) } : null;
  store.audit(u, on ? 'LETTERS_RELEASE' : 'LETTERS_WITHDRAW', {}); store.save(); return S().cycle.letters || { withdrawn: true };
}
