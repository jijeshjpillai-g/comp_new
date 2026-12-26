// Oracle Fusion HCM integration adapter.
//   FUSION_MODE=mock (default)  -> talks to fusion-mock.js. Nothing leaves this computer.
//   FUSION_MODE=live            -> calls the Fusion REST API (basic auth or bearer token).
// Env: FUSION_BASE_URL (https://<pod>.fa.<dc>.oraclecloud.com), FUSION_USER, FUSION_PASSWORD | FUSION_TOKEN
//      FUSION_GRADE_NAME_FORMAT (default "G{n}"), FUSION_LUMP_ELEMENT (default "Merit Lump Sum"), FUSION_BONUS_ELEMENT (default "Annual Bonus")
// Field names live in fusion-map.js. None has been checked against a live tenant.
import { decimals, roundAmt, round2 } from './engine.js';
import { API, MAP, fromFusion, toFusion, hdlHeader, hdlRow } from './fusion-map.js';
import * as mock from './fusion-mock.js';

const MODE = process.env.FUSION_MODE || 'mock';
const BASE = process.env.FUSION_BASE_URL || '';
export const mode = () => MODE;

function headers() {
  const h = { 'Content-Type': 'application/vnd.oracle.adf.resourceitem+json', Accept: 'application/json' };
  if (process.env.FUSION_TOKEN) h.Authorization = 'Bearer ' + process.env.FUSION_TOKEN;
  else if (process.env.FUSION_USER) h.Authorization = 'Basic ' + Buffer.from(`${process.env.FUSION_USER}:${process.env.FUSION_PASSWORD}`).toString('base64');
  return h;
}
const live = async (method, p, body) => { const res = await fetch(BASE + API + p, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000) }); return { status: res.status, text: await res.text() }; };
const request = MODE === 'live' ? live : mock.request;
async function get(p) { const r = await request('GET', p); if (r.status >= 300) throw new Error(`Fusion GET ${p} -> ${r.status}: ${r.text.slice(0, 300)}`); return JSON.parse(r.text); }

/** Read workers, assignments and salaries into CompFlow's employee shape. Pay ranges, ratings and market data are not in these resources. */
export async function pullWorkers(limit = 500) {
  const out = []; let offset = 0, more = true;
  while (more) {
    const page = await get(`/workers?expand=names,legislativeInfo,workRelationships.assignments.managers&onlyData=true&limit=${limit}&offset=${offset}`);
    for (const w of page.items || []) {
      const { gradeCode, ...p } = fromFusion(MAP.worker, w); if (!p['fusion.assignmentId']) continue;
      const rec = (await get(`/salaries?q=AssignmentId=${p['fusion.assignmentId']}&expand=salarySimpleComponents&orderBy=DateFrom:desc&limit=1&onlyData=true`)).items?.[0], s = rec ? fromFusion(MAP.salary, rec) : {};
      const part = Object.fromEntries((s.components || []).map((c) => { const x = fromFusion(MAP.component, c); return [x.code, x.amount]; }));
      out.push({
        id: String(p.id), name: p.name, title: p.title || '', family: '', grade: Number(String(gradeCode || '').replace(/\D/g, '')) || 1, country: p.country || '', legislation: p.country, gender: p.gender || 'U', managerId: p.managerId ? String(p.managerId) : null,
        salary: part.BASIC ?? s.amount ?? 0, housing: part.HOUSING || 0, transport: part.TRANSPORT || 0, currency: s.currency, mid: 0, min: 0, max: 0, marketP50: 0, perf: 3, potential: 'Medium', hireDate: p.hireDate, lastIncreaseDate: s.dateFrom || '2000-01-01', eligible: true,
        fusion: { personId: p['fusion.personId'], personNumber: String(p.id), assignmentId: p['fusion.assignmentId'], assignmentNumber: p['fusion.assignmentNumber'], salaryBasisId: s.basisId, salaryBasisName: s.basisName },
      });
    }
    more = !!page.hasMore; offset += limit; await new Promise(setImmediate);   // let other requests through between pages
  }
  return out;
}

/** Past and current salary of one person, newest first. */
export async function salaryHistory(e, emps) {
  if (MODE !== 'live') mock.connect(emps);
  const items = (await get(`/salaries?q=AssignmentId=${e.fusion.assignmentId}&expand=salarySimpleComponents&orderBy=DateFrom:desc&limit=10&onlyData=true`)).items || [];
  const list = items.map((x) => { const s = fromFusion(MAP.salary, x); return { from: s.dateFrom, action: s.action, currency: s.currency, basic: (s.components || []).map((c) => fromFusion(MAP.component, c)).find((c) => c.code === 'BASIC')?.amount ?? s.amount }; });
  return list.map((h, i) => ({ ...h, pct: list[i + 1]?.basic ? round2((h.basic / list[i + 1].basic - 1) * 100) : null }));
}

const gradeName = (n) => (process.env.FUSION_GRADE_NAME_FORMAT || 'G{n}').replace('{n}', n);
const LUMP_ELEMENT = process.env.FUSION_LUMP_ELEMENT || 'Merit Lump Sum';
const BONUS_ELEMENT = process.env.FUSION_BONUS_ELEMENT || 'Annual Bonus';
const COMPONENTS = (process.env.FUSION_SALARY_COMPONENTS || 'Y') !== 'N';

/**
 * Build the change set for approved outcomes. Per employee, in the order Fusion needs them:
 *   ASSIGNMENT (grade change on promotion) -> SALARY (recurring) -> LUMP_SUM and BONUS (one-time element entries)
 */
export function buildChanges(emps, results, cycle) {
  const out = [];
  const byId = new Map(emps.map((x) => [x.id, x]));   // O(1) lookup – a linear find here is O(n²) at 26k employees
  for (const r of results) {
    const e = byId.get(r.id); if (!e) continue;
    const base = { employeeId: e.id, name: e.name, dateFrom: cycle.effectiveDate, assignmentNumber: e.fusion.assignmentNumber, assignmentId: e.fusion.assignmentId, currency: e.currency || cycle.currency, legislation: e.legislation || e.country || '', fx: e.fx || 1 };
    if (r.newGrade !== e.grade) out.push({ ...base, type: 'ASSIGNMENT', actionCode: 'PROMOTION', oldGrade: gradeName(e.grade), newGrade: gradeName(r.newGrade) });
    if (r.recurring > 0) out.push({ ...base, type: 'SALARY', actionCode: r.newGrade !== e.grade ? 'PROMOTION' : 'CHANGE_SALARY', oldSalary: e.salary, newSalary: r.newSalary, oldAmount: COMPONENTS ? roundAmt(e.salary + (e.housing || 0) + (e.transport || 0), e.currency) : e.salary, salaryBasisName: e.fusion.salaryBasisName, salaryBasisId: e.fusion.salaryBasisId, components: { basic: r.newSalary, ...allowances(e, r) } });
    if (r.lump > 0) out.push({ ...base, type: 'LUMP_SUM', element: LUMP_ELEMENT, amount: r.lump });
    if (r.bonus > 0) out.push({ ...base, type: 'BONUS', element: BONUS_ELEMENT, dateFrom: r.bonusDate || cycle.effectiveDate, amount: r.bonus });
  }
  return out;
}

/** Allowances after the cycle. When linked to basic, the approved increase (allowDelta) is split by size and transport takes the remainder, so the parts always add up to the approved cost. */
export function allowances(e, r) {
  const h = e.housing || 0, tr = e.transport || 0, up = r.allowDelta || 0; if (!up) return { housing: h, transport: tr };
  const toHousing = tr ? roundAmt((up * h) / (h + tr), e.currency) : up;
  return { housing: roundAmt(h + toHousing, e.currency), transport: roundAmt(tr + up - toHousing, e.currency) };
}
/** What Fusion stores as the salary: basic plus allowances when components are used, else basic. The REST call and the file both use this. */
export const salaryAmount = (c) => (COMPONENTS ? roundAmt(c.components.basic + c.components.housing + c.components.transport, c.currency) : c.newSalary);
const parts = (c) => [['BASIC', c.components.basic], ['HOUSING', c.components.housing], ['TRANSPORT', c.components.transport]].filter(([, v]) => v > 0).map(([code, amount]) => ({ code, amount }));

/** Totals per currency, plus their value in the base currency. Amounts in different currencies are never added together. */
export function totals(changes) {
  const by = new Map(), sum = { recurring: 0, lump: 0, bonus: 0 };
  for (const c of changes) {
    if (c.type === 'ASSIGNMENT') continue;
    const x = by.get(c.currency) || { currency: c.currency, recurring: 0, lump: 0, bonus: 0 }; by.set(c.currency, x);
    const k = c.type === 'SALARY' ? 'recurring' : c.type === 'BONUS' ? 'bonus' : 'lump', v = c.type === 'SALARY' ? salaryAmount(c) - c.oldAmount : c.amount;
    x[k] += v; sum[k] += v / c.fx;
  }
  return { byCurrency: [...by.values()].map((x) => ({ ...x, recurring: roundAmt(x.recurring, x.currency), lump: roundAmt(x.lump, x.currency), bonus: roundAmt(x.bonus, x.currency) })).sort((a, b) => a.currency.localeCompare(b.currency)), base: { recurring: round2(sum.recurring), lump: round2(sum.lump), bonus: round2(sum.bonus) } };
}

/* ---------------- HCM Data Loader files (bulk, asynchronous): zip and upload via Data Exchange > Import and Load Data ---------------- */
const cell = (v, as, c) => (as === 'date' ? v.replaceAll('-', '/') : as === 'amount' ? roundAmt(Number(v), c.currency).toFixed(decimals(c.currency)) : v);
const row = (spec, rec) => hdlRow(spec, rec, cell);
export function buildHdlFiles(changes, legislation) {
  const files = {}; if (legislation) changes = changes.filter((c) => c.legislation === legislation);
  const add = (spec, recs) => { if (recs.length) files[spec.via] = [hdlHeader(spec), ...recs.map((r) => row(spec, r))].join('\n') + '\n'; };
  const of = (t) => changes.filter((c) => c.type === t), sal = of('SALARY');
  add(MAP.hdlAssignment, of('ASSIGNMENT'));
  // With components, SalaryAmount is the total (basic + allowances) and each component is its own line.
  add(MAP.hdlSalary, sal.map((c) => ({ ...c, salaryAmount: salaryAmount(c), multiple: COMPONENTS ? 'Y' : 'N' })));
  if (COMPONENTS) add(MAP.hdlComponent, sal.flatMap((c) => parts(c).map((p) => ({ ...c, ...p }))));
  add(MAP.hdlElement, changes.filter((c) => ['LUMP_SUM', 'BONUS'].includes(c.type)));
  return files;
}

/* ---------------- sending ---------------- */
export const lineKey = (c) => `${c.employeeId}|${c.type}`;
/** Exactly what is sent for one change. */
export function payloadOf(c) {
  if (c.type === 'SALARY') return toFusion(MAP.salaryPost, { ...c, dateTo: '4712-12-31', salaryAmount: salaryAmount(c), multiple: COMPONENTS ? 'Y' : 'N', parts: COMPONENTS ? parts(c).map((p) => toFusion(MAP.component, p)) : undefined });
  const spec = c.type === 'ASSIGNMENT' ? MAP.hdlAssignment : MAP.hdlElement; return { file: spec.via, header: hdlHeader(spec), row: row(spec, c) };
}
export function prepare({ emps, simulate = 'accept', lines }) { if (MODE !== 'live') { mock.connect(emps); mock.simulate(simulate, lines); } }
export const forget = () => mock.forget();
export const SIMULATIONS = mock.SIMULATIONS;

/** Did Fusion keep a salary whose answer we never received? true, false, or 'different' when it holds another amount. */
async function alreadyThere(p) {
  const s = (await get(`/salaries?q=AssignmentId=${p.AssignmentId};DateFrom=${p.DateFrom}&limit=1&onlyData=true`)).items?.[0];
  return !s ? { found: false } : { found: true, same: s.SalaryAmount === p.SalaryAmount, ref: s.SalaryId };
}
/**
 * Send one line. Returns { status, error?, ref?, stop? }:
 *   accepted | rejected | needs_hdl   final for this attempt
 *   waiting                           Fusion did not take it; safe to send again
 *   sending                           no answer, so it may or may not be in Fusion; checked before it is sent again
 * `stop` is set when Fusion is unavailable and the rest of the load should wait.
 */
export async function sendLine(type, payload, wasUnanswered) {
  if (type !== 'SALARY' && MODE === 'live') return { status: 'needs_hdl' };   // these REST resources need tenant-specific keys
  try {
    if (type === 'SALARY' && wasUnanswered) {
      const x = await alreadyThere(payload);
      if (x.found) return x.same ? { status: 'accepted', ref: String(x.ref) } : { status: 'rejected', error: 'Fusion already holds a different salary from this date.' };
    }
  } catch (e) { return { status: 'sending', error: e.message, stop: true }; }
  let r;
  try { r = await request('POST', type === 'SALARY' ? '/salaries' : '/mock/file-line', payload); } catch (e) { return { status: 'sending', error: e.message, stop: true }; }
  if (r.status < 300) { let ref; try { ref = JSON.parse(r.text).SalaryId; } catch { /* no body */ } return { status: 'accepted', ref: ref === undefined ? undefined : String(ref) }; }
  if ([401, 403, 429, 503].includes(r.status)) return { status: 'waiting', error: `Fusion is not accepting changes (${r.status}).`, stop: true };
  if (r.status >= 500 || r.status === 408) return { status: 'sending', error: `Fusion failed while handling this line (${r.status}).`, stop: true };
  return { status: 'rejected', error: String(r.text).slice(0, 500) };
}
