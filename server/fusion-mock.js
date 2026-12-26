// A stand-in for Oracle Fusion. It answers the same requests with records shaped like Fusion's, checks what it is sent, and can
// refuse some lines or stop half-way so those cases can be practised. It is not Fusion: messages and rules here are invented.
import { API, MAP } from './fusion-map.js';
import { SALARY_BASIS_ID } from './seed.js';
import { decimals, roundAmt } from './engine.js';

export const SIMULATIONS = ['accept', 'reject', 'interrupt'];
let emps = [], byAssignment = new Map(), byNumber = new Map();
let held = new Map();           // salaries this stand-in has accepted, by assignment id and start date
let run = { mode: 'accept', seen: 0, stopAt: Infinity };

export function connect(list) { if (emps === list) return; emps = list; byAssignment = new Map(list.map((e) => [e.fusion.assignmentId, e])); byNumber = new Map(list.map((e) => [e.fusion.assignmentNumber, e])); }
export function forget() { held = new Map(); }
/** Choose how the next load behaves. `lines` is how many it will send. */
export function simulate(mode, lines) { run = { mode, seen: 0, stopAt: mode === 'interrupt' ? Math.max(1, Math.ceil(lines * 0.4)) : Infinity }; }

const reply = (status, body) => ({ status, text: typeof body === 'string' ? body : JSON.stringify(body) });
const no = (m) => reply(400, m);
const component = (code, amount) => ({ ComponentCode: code, Amount: amount });
const salaryNow = (e) => { const parts = [['BASIC', e.salary], ['HOUSING', e.housing], ['TRANSPORT', e.transport]].filter(([, v]) => v > 0);
  return { SalaryId: 500000000000000 + Number(e.fusion.assignmentId % 1e9), AssignmentId: e.fusion.assignmentId, SalaryBasisId: SALARY_BASIS_ID[e.country], SalaryBasisName: `${e.country} Annual Salary`, DateFrom: e.lastIncreaseDate, DateTo: '4712-12-31', SalaryAmount: roundAmt(parts.reduce((a, [, v]) => a + v, 0), e.currency), CurrencyCode: e.currency, MultipleComponents: 'Y', salarySimpleComponents: parts.map(([c, v]) => component(c, v)) }; };
/** Invented past salaries: a yearly review of 2–6% back to the hire date, always the same for the same person. */
function salaryPast(e) {
  const out = [], now = salaryNow(e); let from = e.lastIncreaseDate, f = 1;
  for (let i = 0; i < 5 && from > e.hireDate; i++) {
    f /= 1.02 + (hash(e.id, 17 + i) % 5) / 100; const d = new Date(from + 'T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 12); const next = d.toISOString().slice(0, 10); from = i === 4 || next < e.hireDate ? e.hireDate : next;
    const parts = now.salarySimpleComponents.map((c) => component(c.ComponentCode, roundAmt(c.Amount * f, e.currency)));
    out.push({ ...now, SalaryId: now.SalaryId + (i + 1) * 1e9, DateFrom: from, ActionCode: from === e.hireDate ? 'HIRE' : 'CHANGE_SALARY', SalaryAmount: roundAmt(parts.reduce((a, c) => a + c.Amount, 0), e.currency), salarySimpleComponents: parts });
  }
  return [{ ...now, ActionCode: e.lastIncreaseDate <= e.hireDate ? 'HIRE' : 'CHANGE_SALARY' }, ...out];
}
const workerRecord = (e) => ({
  PersonId: e.fusion.personId, PersonNumber: e.fusion.personNumber, names: [{ DisplayName: e.name, LegislationCode: e.country }], legislativeInfo: [{ LegislationCode: e.country, Gender: e.gender }],
  workRelationships: [{ LegislationCode: e.country, StartDate: e.hireDate, WorkerType: 'E', PrimaryFlag: true, assignments: [{ AssignmentId: e.fusion.assignmentId, AssignmentNumber: e.fusion.assignmentNumber, AssignmentName: e.title, GradeCode: 'G' + e.grade, PrimaryFlag: true, managers: e.managerId ? [{ ManagerPersonNumber: e.managerId.replace(/^E/, ''), ManagerType: 'LINE_MANAGER' }] : [] }] }],
});

/** About 1 line in 40, always the same ones, so a retry of the same case behaves the same way. */
const unlucky = (id, salt) => hash(id, salt) % 40 === 0;
function hash(id, salt) { let h = salt; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
/** Counts a write. Returns a function that delivers (or loses) the reply. */
function arrive() {
  run.seen++;
  if (run.seen > run.stopAt) return { refuse: reply(503, 'Service Unavailable') };
  const lost = run.seen === run.stopAt;   // the line is processed, but the connection drops before the answer arrives
  return { answer: (r) => { if (lost) throw new Error('The connection closed before Fusion answered'); return r; } };
}
function postSalary(b) {
  const missing = MAP.salaryPost.fields.map((x) => x.fusion).filter((k) => !['CurrencyCode', 'salarySimpleComponents'].includes(k) && (b[k] === undefined || b[k] === null)); if (missing.length) return no(`A value is required for ${missing.join(', ')}.`);
  const unknown = Object.keys(b).filter((k) => !MAP.salaryPost.fields.some((x) => x.fusion === k)); if (unknown.length) return no(`Unknown attribute ${unknown.join(', ')}.`);
  const e = byAssignment.get(b.AssignmentId); if (!e) return no('The assignment does not exist on this date.');
  if (b.SalaryBasisId !== SALARY_BASIS_ID[e.country]) return no('The salary basis is not valid for the legal employer.');
  if (b.CurrencyCode !== e.currency) return no(`The currency must be ${e.currency}.`);
  if (!(b.SalaryAmount > 0) || roundAmt(b.SalaryAmount, e.currency) !== b.SalaryAmount) return no(`The salary amount must be positive, with at most ${decimals(e.currency)} decimals.`);
  if (b.MultipleComponents === 'Y') { const sum = roundAmt((b.salarySimpleComponents || []).reduce((a, x) => a + x.Amount, 0), e.currency); if (sum !== b.SalaryAmount) return no(`The components add up to ${sum}, not ${b.SalaryAmount}.`); }
  if (b.DateFrom <= e.lastIncreaseDate || held.has(`${b.AssignmentId}|${b.DateFrom}`)) return no('A salary already exists on or after this date.');
  if (run.mode === 'reject' && unlucky(b.AssignmentId, 7)) return no('The salary basis is inactive on this date. (simulated)');
  const rec = { ...b, SalaryId: 600000000000000 + held.size }; held.set(`${b.AssignmentId}|${b.DateFrom}`, rec); return reply(201, rec);
}
const SPEC = { 'Assignment.dat': MAP.hdlAssignment, 'ElementEntry.dat': MAP.hdlElement };
function loadFileLine({ file, header, row }) {
  const spec = SPEC[file]; if (!spec) return no(`Unknown file ${file}.`);
  const names = header.split('|').slice(2), cells = row.split('|'), v = Object.fromEntries(names.map((n, i) => [n, cells[i + 2]]));
  if (cells[0] !== 'MERGE' || cells[1] !== spec.object || cells.length !== names.length + 2) return no('The line does not match its header.');
  const e = byNumber.get(v.AssignmentNumber); if (!e) return no('The assignment does not exist on this date.');
  if (!/^\d{4}\/\d{2}\/\d{2}$/.test(v.EffectiveStartDate)) return no('The date must be YYYY/MM/DD.');
  if (file === 'Assignment.dat') { if (!/\d$/.test(v.GradeCode)) return no(`The grade ${v.GradeCode} does not exist.`); if (run.mode === 'reject' && unlucky(v.AssignmentNumber, 11)) return no('The grade is not valid for the job on this date. (simulated)'); }
  else { if (!(Number(v.EntryValue) > 0)) return no('The entry value must be positive.'); if (run.mode === 'reject' && unlucky(v.AssignmentNumber, 13)) return no('The person is not eligible for this element. (simulated)'); }
  return reply(200, { ok: true });
}

/** Same signature as the live transport in fusion.js. Throws when no answer arrives. */
export async function request(method, path, body) {
  const url = new URL(API + path, 'http://mock'), q = url.searchParams, what = url.pathname.slice(API.length);
  if (method === 'GET' && what === '/workers') { const off = Number(q.get('offset') || 0), n = Number(q.get('limit') || 25); return reply(200, { items: emps.slice(off, off + n).map(workerRecord), count: n, hasMore: off + n < emps.length, limit: n, offset: off }); }
  if (method === 'GET' && what === '/salaries') {
    const id = Number(/AssignmentId=(\d+)/.exec(q.get('q'))?.[1]), from = /DateFrom=([\d-]+)/.exec(q.get('q'))?.[1], e = byAssignment.get(id);
    const all = e ? [...[...held].filter(([k]) => from && k === `${id}|${from}`).map(([, r]) => r), ...(from ? [] : salaryPast(e))].slice(0, Number(q.get('limit') || 25)) : []; return reply(200, { items: all, hasMore: false });
  }
  if (method !== 'POST') return reply(404, 'Not found');
  const a = arrive(); if (a.refuse) return a.refuse;
  return a.answer(what === '/salaries' ? postSalary(body) : what === '/mock/file-line' ? loadFileLine(body) : reply(404, 'Not found'));
}
