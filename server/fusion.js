// Oracle Fusion HCM integration adapter.
//   FUSION_MODE=mock (default)  -> uses the synthetic workforce; push is logged, not sent.
//   FUSION_MODE=live            -> calls the Fusion REST API (basic auth or bearer token).
// Env: FUSION_BASE_URL (https://<pod>.fa.<dc>.oraclecloud.com), FUSION_USER, FUSION_PASSWORD | FUSION_TOKEN
//      FUSION_GRADE_NAME_FORMAT (default "G{n}"), FUSION_LUMP_ELEMENT (default "Merit Lump Sum")
// NOTE: field names follow Oracle's published REST resources (workers, salaries) for 11.13.18.05 but have NOT
// been exercised against a live tenant - validate with your pod's REST describe endpoints before go-live.
// The Assignment/ElementEntry HDL attribute lists are likewise UNVERIFIED.
import { decimals, roundAmt } from './engine.js';

const MODE = process.env.FUSION_MODE || 'mock';
const BASE = process.env.FUSION_BASE_URL || '';
const API = '/hcmRestApi/resources/11.13.18.05';

function headers() {
  const h = { 'Content-Type': 'application/vnd.oracle.adf.resourceitem+json', Accept: 'application/json' };
  if (process.env.FUSION_TOKEN) h.Authorization = 'Bearer ' + process.env.FUSION_TOKEN;
  else if (process.env.FUSION_USER) h.Authorization = 'Basic ' + Buffer.from(`${process.env.FUSION_USER}:${process.env.FUSION_PASSWORD}`).toString('base64');
  return h;
}
async function call(method, p, body) {
  const res = await fetch(BASE + API + p, { method, headers: headers(), body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`Fusion ${method} ${p} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : {};
}
export const mode = () => MODE;

/** Pull workers+assignments+salary into CompFlow employee shape (live mode). */
export async function pullWorkers(limit = 500) {
  const out = []; let offset = 0, more = true;
  while (more) {
    const page = await call('GET', `/workers?expand=assignments&onlyData=true&limit=${limit}&offset=${offset}`);
    for (const w of page.items || []) {
      const a = (w.assignments || [])[0]; if (!a) continue;
      const sal = await call('GET', `/salaries?q=AssignmentId=${a.AssignmentId}&orderBy=DateFrom:desc&limit=1&onlyData=true`).then((r) => r.items?.[0]).catch(() => null);
      out.push({
        id: String(w.PersonNumber), name: w.DisplayName, title: a.JobName || a.AssignmentName, family: a.JobFamilyName || '', grade: Number(String(a.GradeName || '').replace(/\D/g, '')) || 1,
        country: a.LegislationCode || '', gender: w.Gender || 'U', managerId: a.ManagerPersonNumber || null, salary: sal?.SalaryAmount || 0,
        mid: 0, min: 0, max: 0, perf: 3, potential: 'Medium', hireDate: w.DateOfBirth && a.ProjectedStartDate, lastIncreaseDate: sal?.DateFrom || '2000-01-01',
        marketP50: 0, eligible: true, currency: sal?.CurrencyCode,
        fusion: { personId: w.PersonId, personNumber: w.PersonNumber, assignmentId: a.AssignmentId, assignmentNumber: a.AssignmentNumber, salaryBasisId: sal?.SalaryBasisId, salaryBasisName: sal?.SalaryBasisName },
      });
    }
    more = !!page.hasMore; offset += limit;
  }
  return out; // grade ranges (min/mid/max) come from /gradeRates or your market-data load - map per tenant
}

const gradeName = (n) => (process.env.FUSION_GRADE_NAME_FORMAT || 'G{n}').replace('{n}', n);
const LUMP_ELEMENT = process.env.FUSION_LUMP_ELEMENT || 'Merit Lump Sum';

/**
 * Build the change set for approved outcomes. Per employee, in the order Fusion needs them:
 *   ASSIGNMENT (grade change on promotion) -> SALARY (recurring) -> LUMP_SUM (one-time element entry)
 */
export function buildChanges(emps, results, cycle) {
  const out = [];
  const byId = new Map(emps.map((x) => [x.id, x]));   // O(1) lookup – a linear find here is O(n²) at 26k employees
  for (const r of results) {
    const e = byId.get(r.id); if (!e) continue;
    const base = { employeeId: e.id, name: e.name, dateFrom: cycle.effectiveDate, assignmentNumber: e.fusion.assignmentNumber, assignmentId: e.fusion.assignmentId, currency: e.currency || cycle.currency, legislation: e.legislation || e.country || '' };
    if (r.newGrade !== e.grade) out.push({ ...base, type: 'ASSIGNMENT', actionCode: 'PROMOTION', oldGrade: gradeName(e.grade), newGrade: gradeName(r.newGrade) });
    if (r.recurring > 0) out.push({ ...base, type: 'SALARY', actionCode: r.newGrade !== e.grade ? 'PROMOTION' : 'CHANGE_SALARY', oldSalary: e.salary, newSalary: r.newSalary, salaryBasisName: e.fusion.salaryBasisName, salaryBasisId: e.fusion.salaryBasisId, components: { basic: r.newSalary, ...allowances(e, r) } });
    if (r.lump > 0) out.push({ ...base, type: 'LUMP_SUM', element: LUMP_ELEMENT, amount: r.lump });
  }
  return out;
}

const d = (s) => s.replaceAll('-', '/');
/** Allowances after the cycle. When linked to basic, the approved increase (allowDelta) is split by size and transport takes the remainder, so the parts always add up to the approved cost. */
function allowances(e, r) {
  const h = e.housing || 0, tr = e.transport || 0, up = r.allowDelta || 0; if (!up) return { housing: h, transport: tr };
  const toHousing = tr ? roundAmt((up * h) / (h + tr), e.currency) : up;
  return { housing: roundAmt(h + toHousing, e.currency), transport: roundAmt(tr + up - toHousing, e.currency) };
}
const amt = (x, cur) => roundAmt(Number(x), cur).toFixed(decimals(cur));
const COMPONENTS = (process.env.FUSION_SALARY_COMPONENTS || 'Y') !== 'N';
/**
 * HCM Data Loader files (bulk, asynchronous). Zip and upload via Data Exchange > Import and Load Data.
 * Attribute lists follow Oracle's HDL business-object docs but are UNVERIFIED against a tenant.
 */
export function buildHdlFiles(changes, legislation) {
  const files = {}; if (legislation) changes = changes.filter((c) => c.legislation === legislation);
  const add = (name, header, rows) => { if (rows.length) files[name] = [header, ...rows].join('\n') + '\n'; };
  const sal = changes.filter((c) => c.type === 'SALARY');
  add('Assignment.dat', 'METADATA|Assignment|AssignmentNumber|EffectiveStartDate|ActionCode|GradeCode',
    changes.filter((c) => c.type === 'ASSIGNMENT').map((c) => `MERGE|Assignment|${c.assignmentNumber}|${d(c.dateFrom)}|${c.actionCode}|${c.newGrade}`));
  // With components, SalaryAmount is the total (basic + allowances) and each component is its own line.
  add('Salary.dat', 'METADATA|Salary|AssignmentNumber|DateFrom|ActionCode|SalaryBasisName|SalaryAmount|MultipleComponents|CurrencyCode',
    sal.map((c) => `MERGE|Salary|${c.assignmentNumber}|${d(c.dateFrom)}|${c.actionCode}|${c.salaryBasisName}|${amt(COMPONENTS ? c.components.basic + c.components.housing + c.components.transport : c.newSalary, c.currency)}|${COMPONENTS ? 'Y' : 'N'}|${c.currency}`));
  if (COMPONENTS) add('SalaryComponent.dat', 'METADATA|SalaryComponent|AssignmentNumber|DateFrom|SalaryBasisName|ComponentCode|ComponentAmount',
    sal.flatMap((c) => [['BASIC', c.components.basic], ['HOUSING', c.components.housing], ['TRANSPORT', c.components.transport]].filter(([, v]) => v > 0).map(([k, v]) => `MERGE|SalaryComponent|${c.assignmentNumber}|${d(c.dateFrom)}|${c.salaryBasisName}|${k}|${amt(v, c.currency)}`)));
  add('ElementEntry.dat', 'METADATA|ElementEntry|AssignmentNumber|ElementName|EffectiveStartDate|EntryValue',
    changes.filter((c) => c.type === 'LUMP_SUM').map((c) => `MERGE|ElementEntry|${c.assignmentNumber}|${c.element}|${d(c.dateFrom)}|${amt(c.amount, c.currency)}`));
  return files;
}
export const buildHdl = (changes) => buildHdlFiles(changes)['Salary.dat'] || '';

/** REST write-back. SALARY goes to /salaries; ASSIGNMENT and LUMP_SUM need HDL (their REST keys are tenant-specific). */
export async function pushChanges(changes) {
  const results = [];
  for (const c of changes) {
    if (c.type !== 'SALARY') {
      results.push(MODE !== 'live' ? { employeeId: c.employeeId, type: c.type, status: 'MOCK_OK', request: { file: c.type === 'ASSIGNMENT' ? 'Assignment.dat' : 'ElementEntry.dat' } } : { employeeId: c.employeeId, type: c.type, status: 'SKIPPED_USE_HDL' });
      continue;
    }
    const body = { AssignmentId: c.assignmentId, SalaryBasisId: c.salaryBasisId, DateFrom: c.dateFrom, SalaryAmount: c.newSalary, ActionCode: c.actionCode };
    if (MODE !== 'live') { results.push({ employeeId: c.employeeId, type: c.type, status: 'MOCK_OK', request: { method: 'POST', path: API + '/salaries', body } }); continue; }
    try { const r = await call('POST', '/salaries', body); results.push({ employeeId: c.employeeId, type: c.type, status: 'OK', salaryId: r.SalaryId }); }
    catch (e) { results.push({ employeeId: c.employeeId, type: c.type, status: 'ERROR', error: e.message }); }
  }
  return results;
}
