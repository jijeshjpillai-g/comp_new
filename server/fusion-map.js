// Every Oracle Fusion field CompFlow relies on, in one place. The adapter builds its requests and files from this list,
// so correcting a name here corrects it everywhere.
//   source: 'docs'    = the name was read in Oracle's public REST documentation (11.13.18.05) on 2026-12-26
//           'assumed' = our best understanding, not found in what we read
//   verified: false until checked against your own tenant (Phase 7). Being in the docs is not the same as verified.
const f = (ours, fusion, source = 'assumed', extra) => ({ ours, fusion, source, verified: false, ...extra });
export const API = '/hcmRestApi/resources/11.13.18.05';

export const MAP = {
  /* ---- read ---- */
  worker: { via: 'GET /workers?expand=names,legislativeInfo,workRelationships.assignments.managers', fields: [
    f('fusion.personId', 'PersonId', 'docs'), f('id', 'PersonNumber', 'docs'), f('name', 'names.0.DisplayName'), f('gender', 'legislativeInfo.0.Gender'),
    f('country', 'workRelationships.0.LegislationCode'), f('hireDate', 'workRelationships.0.StartDate'),
    f('fusion.assignmentId', 'workRelationships.0.assignments.0.AssignmentId'), f('fusion.assignmentNumber', 'workRelationships.0.assignments.0.AssignmentNumber'), f('title', 'workRelationships.0.assignments.0.AssignmentName'),
    f('gradeCode', 'workRelationships.0.assignments.0.GradeCode'), f('managerId', 'workRelationships.0.assignments.0.managers.0.ManagerPersonNumber'),
  ] },
  salary: { via: 'GET /salaries?expand=salarySimpleComponents', fields: [
    f('salaryId', 'SalaryId', 'docs'), f('basisId', 'SalaryBasisId', 'docs'), f('basisName', 'SalaryBasisName', 'docs'), f('dateFrom', 'DateFrom', 'docs'), f('amount', 'SalaryAmount', 'docs'), f('currency', 'CurrencyCode', 'docs'), f('components', 'salarySimpleComponents', 'docs'), f('action', 'ActionCode', 'docs'),
  ] },
  /* ---- write: REST ---- */
  salaryPost: { via: 'POST /salaries', fields: [
    f('assignmentId', 'AssignmentId', 'docs'), f('salaryBasisId', 'SalaryBasisId', 'docs'), f('dateFrom', 'DateFrom', 'docs'), f('dateTo', 'DateTo', 'docs'), f('salaryAmount', 'SalaryAmount', 'docs'),
    f('multiple', 'MultipleComponents', 'docs'), f('currency', 'CurrencyCode', 'docs'), f('parts', 'salarySimpleComponents', 'docs'),
  ] },
  component: { via: 'inside salarySimpleComponents', fields: [f('code', 'ComponentCode'), f('amount', 'Amount', 'docs')] },
  /* ---- write: HCM Data Loader files ---- */
  hdlAssignment: { via: 'Assignment.dat', object: 'Assignment', fields: [f('assignmentNumber', 'AssignmentNumber'), f('dateFrom', 'EffectiveStartDate', 'assumed', { as: 'date' }), f('actionCode', 'ActionCode'), f('newGrade', 'GradeCode')] },
  hdlSalary: { via: 'Salary.dat', object: 'Salary', fields: [f('assignmentNumber', 'AssignmentNumber'), f('dateFrom', 'DateFrom', 'assumed', { as: 'date' }), f('actionCode', 'ActionCode'), f('salaryBasisName', 'SalaryBasisName'), f('salaryAmount', 'SalaryAmount', 'assumed', { as: 'amount' }), f('multiple', 'MultipleComponents'), f('currency', 'CurrencyCode')] },
  hdlComponent: { via: 'SalaryComponent.dat', object: 'SalaryComponent', fields: [f('assignmentNumber', 'AssignmentNumber'), f('dateFrom', 'DateFrom', 'assumed', { as: 'date' }), f('salaryBasisName', 'SalaryBasisName'), f('code', 'ComponentCode'), f('amount', 'ComponentAmount', 'assumed', { as: 'amount' })] },
  hdlElement: { via: 'ElementEntry.dat', object: 'ElementEntry', fields: [f('assignmentNumber', 'AssignmentNumber'), f('element', 'ElementName'), f('dateFrom', 'EffectiveStartDate', 'assumed', { as: 'date' }), f('amount', 'EntryValue', 'assumed', { as: 'amount' })] },
};
/** Values, not field names, that also have to be confirmed in the tenant. */
export const VALUES = [f('Action for a promotion', 'PROMOTION'), f('Action for a salary change', 'CHANGE_SALARY'), f('Open-ended date', '4712-12-31'), f('Component codes', 'BASIC, HOUSING, TRANSPORT'), f('Grade code format', 'G{n}'), f('Lump sum element', 'Merit Lump Sum'), f('Bonus element', 'Annual Bonus')];

const at = (o, path) => path.split('.').reduce((x, k) => x?.[k], o);
/** Fusion record -> flat object with our names (dots kept). */
export const fromFusion = (spec, rec) => Object.fromEntries(spec.fields.map((x) => [x.ours, at(rec, x.fusion)]));
/** Our record -> request body with Fusion names. */
export const toFusion = (spec, rec) => Object.fromEntries(spec.fields.filter((x) => rec[x.ours] !== undefined).map((x) => [x.fusion, rec[x.ours]]));
export const hdlHeader = (spec) => `METADATA|${spec.object}|${spec.fields.map((x) => x.fusion).join('|')}`;
export const hdlRow = (spec, rec, format) => `MERGE|${spec.object}|${spec.fields.map((x) => format(rec[x.ours], x.as, rec)).join('|')}`;
export const mappingCount = () => { const all = [...Object.values(MAP).flatMap((s) => s.fields), ...VALUES]; return { total: all.length, verified: all.filter((x) => x.verified).length }; };
