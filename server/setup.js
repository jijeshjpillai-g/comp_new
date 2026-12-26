// Self-service setup for HR: who takes part in the review, and what each approval rule would catch. Rules and examples: docs/ASSISTANT_METHODS.md.
import * as store from './store.js';
import * as svc from './service.js';
import * as M from './rules-math.js';
import { salB } from './engine.js';
import { COUNTRIES } from './seed.js';

const { S, T, fail, need, own, conflict, reopenForEdit, routeFacts, overBudget, nodesWithReports, divisions } = svc.shared;
const now = () => new Date().toISOString(), uniq = (k) => [...new Set(S().emps.filter((e) => e.managerId).map((e) => e[k]))].sort();
const options = () => ({ grades: uniq('grade'), countries: uniq('country'), families: uniq('family'), divisions: divisions() });
const mayChange = () => ['draft', 'planning', 'calibration'].includes(S().cycle.state);

/* ---------------- approval rules ---------------- */
/** How many worksheets each rule would match with today's entries. */
export function previewApprovals({ rules }, u) {
  need(u, 'hr'); const list = M.approvalRules(rules, divisions()), ids = nodesWithReports().filter((id) => id !== T().root), n = list.map(() => 0); let any = 0;
  const over = list.some((r) => r.when === 'over'); for (const id of ids) { const f = routeFacts(id, over && overBudget(id)); let hit = false; list.forEach((r, i) => { if (M.ruleMatches(r, f)) { n[i]++; hit = true; } }); if (hit) any++; }
  return { worksheets: ids.length, matched: n, any };
}
export const approvalSetup = (u) => { need(u, 'hr'); return { rules: S().cycle.approvalRules || [], saved: S().cycle.approvalRules, divisions: divisions() }; };

/* ---------------- eligibility ---------------- */
/** Who changes under these rules. Leavers and the CEO stay out whatever the rules say; nobody's own eligibility changes by their own hand. */
function outcome(rules, u) {
  const on = S().cycle.effectiveDate, left = new Map([...S().job_events.values()].filter((x) => x.kind === 'left' && x.date <= on).map((x) => [x.empId, x])), change = [], by = rules.map(() => 0); let after = 0, payroll = 0, was = 0, you = false;
  for (const e of S().emps) {
    if (e.eligible) was += salB(e);
    if (!e.managerId) continue; const r = M.leftOutBy(rules, e, on), ev = left.get(e.id), to = ev ? { eligible: false, reason: r ? r.reason : M.LEAVING } : { eligible: !r, reason: r?.reason }; if (r) by[rules.indexOf(r)]++;
    const differs = e.eligible !== to.eligible || (!e.eligible && e.ineligibleReason !== to.reason);
    if (differs && u && own(e.id, u)) { you = true; if (e.eligible) { after++; payroll += salB(e); } continue; }
    if (to.eligible) { after++; payroll += salB(e); } if (differs || (ev && !!ev.wasEligible === !!r)) change.push({ e, to, ev, out: !!r, differs });
  }
  return { change, by, after, payroll, was, you };
}
export function eligibility(u) {
  need(u, 'hr'); const c = S().cycle, rules = c.eligibilityRules || null, o = options(), why = {}; let n = 0;
  for (const e of S().emps) if (e.eligible) n++; else why[e.ineligibleReason] = (why[e.ineligibleReason] || 0) + 1;
  return { rules, editable: mayChange(), effectiveDate: c.effectiveDate, eligible: n, total: S().emps.length, reasons: Object.entries(why).map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count), stale: rules ? outcome(rules).change.filter((x) => x.differs).length : 0, options: { ...o, countries: o.countries.map((id) => ({ id, name: COUNTRIES[id]?.name || id, nameAr: COUNTRIES[id]?.ar })) } };
}
/** Preview, or apply. `expect` is what the preview showed: if it no longer holds, nothing is applied. */
export function setEligibility({ rules, apply = false, expect }, u) {
  need(u, 'hr'); if (!mayChange()) fail(409, 'Eligibility can change only until the approval stage'); const list = M.eligibilityRules(rules, options()), x = outcome(list, u), diff = x.change.filter((y) => y.differs), off = diff.filter((y) => y.e.eligible), on = diff.filter((y) => y.to.eligible), c = S().cycle, t = T();
  if (x.after <= Number(x.you)) fail(400, 'These rules leave nobody in the review');
  const moved = [...off, ...on], entries = off.filter((y) => S().inputs[y.e.id]).length, sheets = new Set(moved.map((y) => y.e.managerId).filter((id) => ['submitted', 'approved'].includes(S().nodes[id]?.status))), pool = (p) => Math.round((p * (c.meritPoolPct + c.promoPoolPct)) / 100);
  const out = { eligible: x.after, off: off.length, on: on.length, entries, reopened: sheets.size, matched: x.by, you: x.you, poolBefore: pool(x.was), poolAfter: pool(x.payroll), people: moved.slice(0, 50).map((y) => ({ id: y.e.id, name: y.e.name, nameAr: y.e.nameAr, title: y.e.title, manager: t.byId.get(y.e.managerId)?.name || '', eligible: y.to.eligible, reason: y.to.reason || y.e.ineligibleReason })) };
  if (!apply) return out;
  if (!expect || expect.off !== out.off || expect.on !== out.on || expect.entries !== out.entries || expect.reopened !== out.reopened) conflict('The figures changed after the preview. Preview the rules again before applying them.');
  for (const id of sheets) { reopenForEdit(id, u, { action: 'eligibility' }); store.putRow('notices', { to: id, kind: 'eligibility', mgrId: id, by: u.name, at: now() }); }
  for (const { e, to, ev, out: ruledOut, differs } of x.change) {
    if (ev) store.putRow('job_events', { ...ev, wasEligible: !ruledOut });
    if (!differs) continue; if (e.eligible && !to.eligible && S().inputs[e.id]) store.putInput(e.id); store.putEmp(e, { eligible: to.eligible, ineligibleReason: to.reason });
  }
  c.eligibilityRules = list; store.audit(u, 'ELIGIBILITY', { rules: list.length, off: out.off, on: out.on, entries, reopened: out.reopened }); store.save(); return { ...out, applied: true };
}
