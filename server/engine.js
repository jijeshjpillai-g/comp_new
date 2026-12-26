// Pure compensation logic: no I/O. Everything here is unit-tested.

export const PERF_LABELS = { 1: 'Unsatisfactory', 2: 'Needs Improvement', 3: 'Meets Expectations', 4: 'Exceeds Expectations', 5: 'Outstanding' };

export const COMPA_BANDS = [
  { id: 0, label: '< 0.90', lo: 0, hi: 0.9 },
  { id: 1, label: '0.90 – 0.99', lo: 0.9, hi: 1.0 },
  { id: 2, label: '1.00 – 1.09', lo: 1.0, hi: 1.1 },
  { id: 3, label: '≥ 1.10', lo: 1.1, hi: 99 },
];

// matrix[perf][band] = [min, target, max] merit %
export const DEFAULT_MATRIX = {
  5: [[5.0, 6.5, 8.0], [4.5, 6.0, 7.5], [4.0, 5.0, 6.5], [3.0, 4.0, 5.0]],
  4: [[4.0, 5.0, 6.0], [3.5, 4.5, 5.5], [3.0, 4.0, 5.0], [2.0, 3.0, 4.0]],
  3: [[2.5, 3.5, 4.5], [2.0, 3.0, 4.0], [1.5, 2.5, 3.5], [0.0, 1.5, 2.5]],
  2: [[0.0, 1.0, 2.0], [0.0, 1.0, 1.5], [0.0, 0.0, 1.0], [0.0, 0.0, 0.0]],
  1: [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
};

const DECIMALS = { KWD: 3, BHD: 3, OMR: 3 };
export const decimals = (cur) => DECIMALS[cur] ?? 2;
/** Round a pay amount to its currency's decimals, halves away from zero. toPrecision drops binary noise (4305 × 4.1% is stored as 176.50499…). */
export function roundAmt(n, cur) { const f = 10 ** decimals(cur); return (Math.sign(n) * Math.round(Number((Math.abs(n) * f).toPrecision(13)))) / f; }
/** Percentages, ratios and base-currency (AED) roll-ups. */
export const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Salary expressed in the cycle base currency (e.fx = local units per 1 base unit, stamped by the store). */
export const salB = (e) => e.salary / (e.fx || 1);
export const compaRatio = (e, salary = e.salary) => salary / e.mid;
export const rangePenetration = (e, salary = e.salary) => (salary - e.min) / (e.max - e.min);
export const bandOf = (c) => COMPA_BANDS.find((b) => c >= b.lo && c < b.hi) || COMPA_BANDS[3];

export function guidelineFor(matrix, e, factor = 1) {
  const g = matrix?.[e.perf]?.[bandOf(compaRatio(e)).id];
  if (!Array.isArray(g) || g.length < 3) return [0, 0, 0];
  return [g[0], round2(g[1] * factor), g[2]].map((x, i) => (i === 1 ? x : round2(x)));
}

/** Scale target % so matrix cost at target equals the money available. */
export function fitFactor(emps, matrix, budget) {
  const base = emps.filter((e) => e.eligible).reduce((s, e) => s + salB(e) * guidelineFor(matrix, e)[1] / 100, 0);
  return base > 0 ? budget / base : 1;
}

/**
 * Compute one employee's outcome from the manager's inputs.
 * input: { merit (%), promoTo (grade) , promoPct (%), lump ($), note, equity (% of basic, set by HR and paid from the central equity pool) }
 */
export function computeRow(e, input = {}, ctx) {
  const merit = Number(input.merit || 0);
  const amt = (n) => roundAmt(n, e.currency);
  const lump = amt(Number(input.lump || 0));
  const promoTo = input.promoTo ? Number(input.promoTo) : null;
  const meritAmt = amt((e.salary * merit) / 100);
  let salaryAfterMerit = e.salary + meritAmt;
  let promoAmt = 0, newMin = e.min, newMid = e.mid, newMax = e.max, newGrade = e.grade;
  if (promoTo && promoTo > e.grade && Number.isFinite(ctx.gradeMid(promoTo))) {
    const own = ctx.rangeFor?.(e, promoTo), r = ctx.gradeMid(promoTo) / ctx.gradeMid(e.grade);   // a range built by HR, else scaled from today's range
    newMin = own ? own.min : amt(e.min * r); newMid = own ? own.mid : amt(e.mid * r); newMax = own ? own.max : amt(e.max * r); newGrade = promoTo;
    const byPct = salaryAfterMerit * (1 + Number(input.promoPct || 0) / 100);
    const target = Math.max(byPct, newMin); // never below new range minimum
    promoAmt = amt(target - salaryAfterMerit);
  }
  const equityAmt = amt((e.salary * Number(input.equity || 0)) / 100);
  const newSalary = amt(salaryAfterMerit + promoAmt + equityAmt);
  const recurring = amt(meritAmt + promoAmt + equityAmt);
  // Merit/promotion apply to BASIC. When allowances are linked to basic (cycle.allowanceLinked) they rise proportionally.
  const allowTot = (e.housing || 0) + (e.transport || 0);
  const allowDelta = ctx.cycle?.allowanceLinked && allowTot && e.salary ? amt((recurring * allowTot) / e.salary) : 0;
  const costBase = round2((recurring + allowDelta + lump) / (e.fx || 1));
  // The manager's share is what the entry would cost without the equity adjustment, so adding one never moves their budget, not even by rounding.
  const own = amt(meritAmt + promoAmt), ownAllow = allowDelta ? amt((own * allowTot) / e.salary) : 0;
  const budgetBase = equityAmt ? round2((own + ownAllow + lump) / (e.fx || 1)) : costBase, equityBase = round2(costBase - budgetBase);
  return {
    merit, meritAmt, promoAmt, equityAmt, equityBase, budgetBase, lump, newGrade, newSalary, newMin, newMid, newMax,
    recurring, allowDelta, cost: amt(recurring + allowDelta + lump), recurringBase: round2((recurring + allowDelta) / (e.fx || 1)), costBase,
    totalPct: round2((recurring / e.salary) * 100),
    newCompa: round2(newSalary / newMid),
  };
}

/**
 * The same calculation as computeRow, step by step, for the "How this was calculated" view.
 * Each step is { k, r, ...values }: k names the sentence the screen shows and r is the step's result.
 */
export function explainRow(e, input = {}, ctx, factor = 1) {
  const r = computeRow(e, input, ctx), g = guidelineFor(ctx.matrix, e), out = [], allow = (e.housing || 0) + (e.transport || 0);
  out.push({ k: 'compa', salary: e.salary, mid: e.mid, r: round2(compaRatio(e)) });
  out.push({ k: 'guide', perf: e.perf, band: bandOf(compaRatio(e)).label, min: g[0], max: g[2], target: g[1], factor: round2(factor), r: round2(g[1] * factor) });
  if (r.merit) out.push({ k: 'merit', salary: e.salary, pct: r.merit, r: r.meritAmt });
  if (r.newGrade !== e.grade) {
    const after = roundAmt(e.salary + r.meritAmt, e.currency), pct = Number(input.promoPct || 0), byPct = after * (1 + pct / 100);
    out.push(byPct < r.newMin ? { k: 'promoMin', grade: r.newGrade, min: r.newMin, after, r: r.promoAmt } : { k: 'promo', after, pct, grade: r.newGrade, r: r.promoAmt });
  }
  if (r.equityAmt) out.push({ k: 'equity', salary: e.salary, pct: Number(input.equity), r: r.equityAmt });
  if (r.recurring) out.push({ k: 'basic', salary: e.salary, up: r.recurring, r: r.newSalary });
  if (r.allowDelta) out.push({ k: 'allow', up: r.recurring, allow, salary: e.salary, r: r.allowDelta });
  if (r.cost) out.push({ k: 'cost', recurring: r.recurring, allow: r.allowDelta, lump: r.lump, r: r.cost });
  if (r.cost && (e.fx || 1) !== 1) out.push({ k: 'base', cost: r.cost, fx: e.fx, r: r.costBase });
  return out;
}

/** Policy checks. Returns [{code, severity, msg, p}]; p holds the values in msg, so the screen can show it in another language. */
export function checkRow(e, input, row, ctx) {
  const flags = [];
  if (!e.eligible) {
    if (row.cost > 0) flags.push({ code: 'INELIGIBLE', severity: 'error', msg: `Not eligible: ${e.ineligibleReason}`, p: { why: e.ineligibleReason } });
    return flags;
  }
  const [gmin, , gmax] = guidelineFor(ctx.matrix, e);
  const m = Number(input?.merit || 0);
  const promo = row.promoAmt > 0;
  const hasNote = !!(input?.note && input.note.trim().length >= 5);
  if (m > ctx.cycle.maxMeritPct) flags.push({ code: 'CAP', severity: 'error', msg: `Merit ${m}% exceeds policy cap of ${ctx.cycle.maxMeritPct}%`, p: { m, cap: ctx.cycle.maxMeritPct } });
  if (m > gmax + 1e-9) flags.push({ code: 'ABOVE_MAX', severity: ctx.cycle.guidelineEnforcement, msg: `Above guideline max (${gmax}%)${hasNote ? '' : ' – justification required'}`, p: { max: gmax }, needsNote: !hasNote });
  if (m < gmin - 1e-9 && e.perf >= 4) flags.push({ code: 'BELOW_MIN_TOP', severity: 'warn', msg: `Top performer below guideline min (${gmin}%) – retention risk`, p: { min: gmin }, needsNote: !hasNote });
  if (e.perf === 1 && row.meritAmt > 0 && !promo) flags.push({ code: 'LOW_PERF_RAISE', severity: 'warn', msg: 'Raise for lowest performance rating', needsNote: !hasNote });
  if (row.newSalary > row.newMax + 0.5) flags.push({ code: 'OVER_RANGE', severity: 'warn', msg: `New salary exceeds range max by ${Math.round(row.newSalary - row.newMax).toLocaleString()} – consider lump sum`, p: { over: Math.round(row.newSalary - row.newMax) } });
  const months = monthsBetween(e.lastIncreaseDate, ctx.cycle.effectiveDate);
  if (months < ctx.cycle.minMonthsSinceIncrease && row.meritAmt + row.promoAmt > 0) flags.push({ code: 'FREQ', severity: 'warn', msg: `Last increase only ${months} months ago`, p: { months } });
  if (promo && !hasNote) flags.push({ code: 'PROMO_NOTE', severity: 'warn', msg: 'Promotion needs a business justification', needsNote: true });
  // Notes are mandatory for needsNote flags: escalate to error at submit time (see blockers)
  return flags;
}

export function monthsBetween(a, b) {
  const d1 = new Date(a), d2 = new Date(b);
  return (d2.getFullYear() - d1.getFullYear()) * 12 + (d2.getMonth() - d1.getMonth());
}

/* ---------- hierarchy & budget ---------- */

export function buildTree(emps) {
  const byId = new Map(emps.map((e) => [e.id, e]));
  const kids = new Map();
  for (const e of emps) if (e.managerId) { if (!kids.has(e.managerId)) kids.set(e.managerId, []); kids.get(e.managerId).push(e.id); }
  const isMgr = (id) => (kids.get(id) || []).length > 0;
  const childMgrs = (id) => (kids.get(id) || []).filter(isMgr);
  const reports = (id) => kids.get(id) || [];
  const subtree = (id, acc = []) => { for (const c of reports(id)) { acc.push(c); subtree(c, acc); } return acc; };
  const chain = (id) => { const out = []; let cur = byId.get(id); while (cur?.managerId) { out.push(cur.managerId); cur = byId.get(cur.managerId); } return out; };
  const root = emps.find((e) => !e.managerId)?.id;
  return { byId, reports, childMgrs, isMgr, subtree, chain, root };
}

/**
 * Auto-allocate the pool top-down (amounts in base currency). Returns {mgrId: orgBudget}.
 * The calibration holdback is retained by the top `holdbackLevels` levels only, so budgets do not
 * compound-shrink deeper in the hierarchy.
 */
export function autoAllocate(emps, tree, total, { method = 'matrix', holdbackPct = 10, holdbackLevels = 1, matrix = DEFAULT_MATRIX } = {}) {
  const wOf = (e) => (method === 'payroll' ? salB(e) : (salB(e) * guidelineFor(matrix, e)[1]) / 100);
  const weight = (id) => tree.subtree(id).map((x) => tree.byId.get(x)).filter((e) => e.eligible).reduce((s, e) => s + wOf(e), 0);
  const out = { [tree.root]: round2(total) };
  const walk = (id, depth = 0) => {
    const cms = tree.childMgrs(id);
    if (!cms.length) return;
    const dist = out[id] * (1 - (depth < holdbackLevels ? holdbackPct : 0) / 100);
    const ws = cms.map((c) => weight(c));
    // every direct report (managers included) is paid from `id`'s own budget; sub-managers' orgs are weighted by their subtrees
    const ownW = tree.reports(id).map((r) => tree.byId.get(r)).filter((e) => e.eligible).reduce((s, e) => s + wOf(e), 0);
    const sum = ws.reduce((a, b) => a + b, 0) + ownW;
    cms.forEach((c, i) => { out[c] = sum ? round2((dist * ws[i]) / sum) : 0; });
    cms.forEach((c) => walk(c, depth + 1));
  };
  walk(tree.root);
  return out;
}

/** Budget availability for a manager worksheet = org budget minus what was passed to sub-managers. */
export function directBudget(budgets, tree, id) {
  const passed = tree.childMgrs(id).reduce((s, c) => s + (budgets[c] || 0), 0);
  return round2((budgets[id] || 0) - passed);
}

export function validatePassDown(budgets, tree, id, newChildren) {
  const orgB = budgets[id] || 0;
  const sum = Object.values(newChildren).reduce((a, b) => a + Number(b), 0);
  if (Object.values(newChildren).some((v) => Number(v) < 0)) return 'Budgets cannot be negative';
  if (sum > orgB + 0.5) return `Allocation ${Math.round(sum).toLocaleString()} exceeds your org budget ${Math.round(orgB).toLocaleString()}`;
  return null;
}

/* ---------- analytics ---------- */

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

/** Pay equity: average compa-ratio gap (F vs M) controlled by job family & grade. */
export function equityGap(rows) {
  // rows: [{gender, family, grade, compa}]
  const groups = new Map();
  for (const r of rows) { const k = r.family + '|' + r.grade; if (!groups.has(k)) groups.set(k, { F: [], M: [] }); const g = groups.get(k); if (g[r.gender]) g[r.gender].push(r.compa); }
  let wsum = 0, n = 0;
  for (const g of groups.values()) if (g.F.length && g.M.length) { const w = Math.min(g.F.length, g.M.length); wsum += (avg(g.F) - avg(g.M)) * w; n += w; }
  return n ? round2((wsum / n) * 100) : 0; // in compa-ratio points (%)
}

export function summarize(emps, inputs, ctx) {
  let payroll = 0, cost = 0, n = 0, changed = 0;
  const byPerf = {};
  for (const e of emps) {
    if (!e.eligible) continue;
    const row = computeRow(e, inputs[e.id], ctx);
    payroll += e.salary; cost += row.cost; n++;
    if (row.cost > 0) changed++;
    const p = (byPerf[e.perf] ||= { n: 0, pay: 0, rec: 0 });
    p.n++; p.pay += e.salary; p.rec += row.recurring;
  }
  const perf = Object.entries(byPerf).map(([k, v]) => ({ perf: +k, n: v.n, avgPct: v.pay ? round2((v.rec / v.pay) * 100) : 0 })).sort((a, b) => a.perf - b.perf);
  return { headcount: n, payroll: round2(payroll), cost: round2(cost), pct: payroll ? round2((cost / payroll) * 100) : 0, changed, perf };
}
