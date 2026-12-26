// Unusual entries for the organization a person may see, and drafted notes. Nothing here changes data, and gender and nationality are never read.
import * as store from './store.js';
import * as svc from './service.js';
import * as E from './engine.js';
import * as M from './rules-math.js';

const { S, T, known, fail, canView, row, own } = svc.shared;
const brief = (e) => ({ id: e.id, name: e.name, nameAr: e.nameAr, title: e.title });
let memoV = -1, memo = new Map();
/** Compared inside `scope` only, so a manager's result never depends on people they cannot see. */
function inside(scope) {
  if (memoV !== store.version()) { memoV = store.version(); memo = new Map(); } if (memo.has(scope)) return memo.get(scope);
  const t = T(), rowsOf = (id) => t.reports(id).map((x) => row(t.byId.get(x))), all = [scope, ...t.subtree(scope).filter((x) => t.isMgr(x))].map((id) => ({ id, rows: rowsOf(id), mgr: row(t.byId.get(id)) }));
  const planned = all.reduce((a, x) => a + x.rows.filter((r) => r.e.eligible && r.input.merit !== undefined).length, 0);
  const v = { found: M.findUnusual(all), planned }; memo.set(scope, v); return v;
}
/** Findings about the viewer, or that name them, are left out. */
export function unusual({ scope }, u) {
  const id = scope || u.scope; known(id); if (!T().isMgr(id)) fail(404, 'This person has no team'); if (!canView(u, id)) fail(403, 'Outside your organization');
  const { found, planned } = inside(id), t = T(), items = found.filter((x) => !(x.empId && own(x.empId, u)) && !(x.otherId && own(x.otherId, u)) && !(x.code === 'ABOVE_MANAGER' && u.role === 'manager' && !t.chain(x.mgrId).includes(u.id)));
  const teams = {}, codes = {}; for (const x of items) { teams[x.mgrId] = (teams[x.mgrId] || 0) + 1; codes[x.code] = (codes[x.code] || 0) + 1; }
  return { scope: brief(t.byId.get(id)), planned, total: items.length, teams, codes, limits: M.UNUSUAL, items: items.slice(0, 200).map(({ code, empId, mgrId, p }) => ({ code, p, mgr: brief(t.byId.get(mgrId)), emp: empId ? brief(t.byId.get(empId)) : null })) };
}

/* ---------------- drafted notes ---------------- */
const n1 = (n) => String(Math.round(n * 10) / 10), LABEL_AR = { 1: 'غير مُرضٍ', 2: 'يحتاج إلى تحسين', 3: 'يلبي التوقعات', 4: 'يتجاوز التوقعات', 5: 'متميز' };
/** Facts only. The reason itself has to come from the manager. */
export function draftText(e, input, r, guide, months, lang = 'en') {
  const ar = lang === 'ar', out = [], say = (en, a) => out.push(ar ? a : en), pct = (x, y) => Math.round((x / y) * 100), more = r.merit > guide[2] || r.merit < guide[0];
  say(`Rated ${e.perf} (${E.PERF_LABELS[e.perf]}).`, `التقييم ${e.perf} (${LABEL_AR[e.perf]}).`);
  if (input.merit !== undefined) say(`Merit ${n1(r.merit)}% ${more ? 'against' : 'within'} a guideline of ${guide[0]}–${guide[2]}%.`, `زيادة الاستحقاق ${n1(r.merit)}% ${more ? 'مقابل' : 'ضمن'} نطاق إرشادي من ${guide[0]}% إلى ${guide[2]}%.`);
  if (r.promoAmt > 0) say(`Promotion from G${e.grade} to G${r.newGrade}.`, `ترقية من G${e.grade} إلى G${r.newGrade}.`);
  if (r.lump > 0) say(`One-time payment of ${n1((r.lump / e.salary) * 100)}% of yearly basic pay.`, `دفعة لمرة واحدة بنسبة ${n1((r.lump / e.salary) * 100)}% من الراتب الأساسي السنوي.`);
  const market = e.marketP50 > 0; say(`Paid at ${pct(e.salary, e.mid)}% of the range midpoint${market ? ` and ${pct(e.salary, e.marketP50)}% of the market median` : ''}.`, `الراتب الحالي ${pct(e.salary, e.mid)}% من منتصف النطاق${market ? ` و${pct(e.salary, e.marketP50)}% من وسيط السوق` : ''}.`);
  if (months >= 0) say(`Last increase ${months} months before the effective date.`, `آخر زيادة قبل ${months} شهرًا من تاريخ السريان.`);
  return out.join(' ');
}
export function draft(mgrId, empId, lang, u) {
  known(mgrId); if (!canView(u, mgrId)) fail(403, 'Outside your organization'); if (!T().reports(mgrId).includes(empId)) fail(404, 'Employee does not report to this manager');
  if (own(empId, u)) fail(403, 'Conflict of interest: this is about your own pay'); const e = T().byId.get(empId); if (!e.eligible) fail(400, `Not eligible: ${e.ineligibleReason}`);
  const { r, input } = row(e); return { text: draftText(e, input, r, E.guidelineFor(S().cycle.matrix, e), e.lastIncreaseDate ? M.fullMonths(e.lastIncreaseDate, S().cycle.effectiveDate) : -1, lang === 'ar' ? 'ar' : 'en') };
}
