// Application state: held in memory for speed, written to the database (db.js) as one transaction per request, before the reply is sent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generate, FX, SALARY_BASIS_ID } from './seed.js';
import { openDb, DataError } from './db.js';
import { HttpError } from './errors.js';
import { matrixError } from './validate.js';
import { DEFAULT_MATRIX, buildTree, autoAllocate, fitFactor } from './engine.js';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data');
const GIVEN = process.env.COMPFLOW_DATA || path.join(DIR, 'state.json');   // a .json name means: import it into the .db beside it
const LEGACY = /\.json$/i.test(GIVEN) ? GIVEN : null;
const FILE = process.env.COMPFLOW_DATA ? GIVEN.replace(/\.json$/i, '.db') : path.join(DIR, 'compflow.db');

export const STATES = ['draft', 'planning', 'calibration', 'approval', 'finalized', 'published'];
const DEFAULT_FX = { ...FX };   // local units per 1 base-currency unit (AED base)

const EQUITY_POOL = 0.3;   // % of payroll kept centrally for pay equity adjustments

export function freshCycle() {
  return {
    id: 'FY27-MERIT', name: 'FY27 Annual Compensation Review', state: 'draft',
    effectiveDate: '2027-01-01', currency: 'AED', allowanceLinked: false, fx: { ...DEFAULT_FX },
    meritPoolPct: 3.5, promoPoolPct: 0.8, equityPoolPct: EQUITY_POOL, holdbackPct: 10, holdbackLevels: 1, allocMethod: 'matrix',
    maxMeritPct: 10, minMonthsSinceIncrease: 9,
    budgetEnforcement: 'soft',        // soft = warn & escalate, hard = block submit
    guidelineEnforcement: 'warn',     // 'warn' | 'error'
    matrix: structuredClone(DEFAULT_MATRIX),
    execSignedOff: null, signoffs: [], requiredSignoffs: 2, rootApprovers: [],
    timeline: { planningOpens: '2026-11-02', managersDue: '2026-11-20', calibration: '2026-12-04', approvalsDue: '2026-12-11', payrollCutoff: '2026-12-18' },
  };
}

/** Data problems need a person: say what is wrong and stop, instead of starting with something else. */
const stop = (e) => { if (!(e instanceof DataError)) throw e; console.error(e.message); process.exit(1); };
let state, db;
let saved;   // what the database holds, to find what changed and to undo a change that was not kept
/** Stamp each employee with its currency and FX rate (local units per 1 base unit). */
export function stampFx(s = state) { for (const e of s.emps) { e.currency ||= s.cycle.currency; e.fx = s.cycle.fx?.[e.currency] ?? 1; } }

function build() {
  const emps = generate(42, Number(process.env.COMPFLOW_EMPLOYEES) || 26000);
  const tree = buildTree(emps);
  const cycle = freshCycle();
  for (const e of emps) { e.currency ||= cycle.currency; e.fx = cycle.fx[e.currency] ?? 1; }
  const payroll = emps.filter((e) => e.eligible).reduce((s, e) => s + e.salary / e.fx, 0);
  const total = Math.round((payroll * (cycle.meritPoolPct + cycle.promoPoolPct)) / 100);
  return { cycle, emps, inputs: {}, budgets: autoAllocate(emps, tree, total, cycle), nodes: {}, audit: [], fusionLog: [], lines: new Map(), seq: 1, ...emptyRows() };
}
/** Smaller tables: each is a Map of rows by id, changed only through putRow() and dropRow(). */
const ROWS = ['delegations', 'notices', 'worksheet_comments', 'saved_models', 'calibration_sessions', 'calibration_moves', 'market_surveys', 'pay_ranges', 'reward_plans', 'job_events', 'lti_awards', 'pay_requests'];
const emptyRows = () => Object.fromEntries(ROWS.map((t) => [t, new Map()]));

/* ---------------- reading ---------------- */
const AUDIT_KEPT = 2000;   // in memory; the database keeps every entry
const byKey = (rows, val) => Object.fromEntries(rows.map(({ id, ...r }) => [id, val ? val(r) : r]));
function read() {
  const c = db.all('cycles')[0]; if (!c) return null;
  const { settings, ...own } = c, a = db.recentAudit(AUDIT_KEPT);
  return {
    cycle: { equityPoolPct: EQUITY_POOL, ...settings, ...own }, emps: db.all('employees', 'sort_order').map(({ order, ...e }) => e), inputs: byKey(db.all('pay_inputs')), budgets: byKey(db.all('budgets'), (r) => r.amount), nodes: byKey(db.all('review_nodes')),
    audit: a.rows, seq: a.top + 1, fusionLog: db.all('fusion_loads', 'load_id DESC'), lines: new Map(db.all('fusion_lines').map((l) => [l.key, l])),
    ...Object.fromEntries(ROWS.map((t) => [t, new Map(db.all(t).map((r) => [r.id, r]))])),
  };
}
/** First start after the move from the old JSON file: copy it in and leave the file itself alone. */
function legacy() {
  if (!LEGACY || !fs.existsSync(LEGACY)) return null;
  let s; try { s = JSON.parse(fs.readFileSync(LEGACY, 'utf8')); if (!Array.isArray(s.emps) || !s.emps.length || !s.cycle?.id) throw new Error('not CompFlow data'); }
  catch (e) { return stop(new DataError(`${LEGACY} holds your earlier data but cannot be read (${e.message}). Nothing was changed. Restore a backup copy, or move it to another folder to start again with sample data.`)); }
  for (const e of s.emps) if (e.fusion) e.fusion.salaryBasisId ??= SALARY_BASIS_ID[e.country];
  s.inputs ||= {}; s.budgets ||= {}; s.nodes ||= {}; s.audit ||= []; s.cycle.fx ||= { ...DEFAULT_FX }; s.cycle.equityPoolPct ??= EQUITY_POOL;
  s.seq = Math.max(s.seq || 1, 1 + s.audit.reduce((m, a) => Math.max(m, a.id), 0));
  s.fusionLog = (s.fusionLog || []).map((l, i, all) => ({ id: all.length - i, at: l.at, by: l.by, mode: l.mode, status: 'completed', sent: l.sent, accepted: l.sent - l.failed - l.needsHdl, failed: l.failed, needsHdl: l.needsHdl }));
  s.lines = new Map(); Object.assign(s, emptyRows()); console.log(`Copied your data from ${LEGACY} into ${FILE}. The old file is unchanged.`); return s;
}
export function load() {
  if (state) return state;
  const found = read(); state = found || legacy() || build(); stampFx(state);
  if (found) saved = snapshot(state); else replaceAll(state);
  if (matrixError(state.cycle.matrix)) { console.warn('Saved matrix invalid - restoring default:', matrixError(state.cycle.matrix)); state.cycle.matrix = structuredClone(DEFAULT_MATRIX); save(); }
  return state;
}

/* ---------------- writing ---------------- */
let _version = 0;   // bumped on every change; calculation caches key off it
export const version = () => _version;
const nodeJson = (n) => (n.status === 'not_started' ? undefined : JSON.stringify(n));   // reading a node can create an empty one; it is not data
const snapshot = (s) => ({ emps: s.emps, budgets: new Map(Object.entries(s.budgets)), nodes: new Map(Object.entries(s.nodes).map(([k, n]) => [k, nodeJson(n)]).filter(([, j]) => j)), cycle: JSON.stringify(s.cycle), seq: s.seq });
const cycleRow = ({ id, name, state: st, effectiveDate, ...settings }) => ({ id, name, state: st, effectiveDate, settings });
const touched = new Map();   // employee id -> pay entry before this request. With 22,000 entries, comparing them all on every save is too slow.
/** The only way to change a pay entry; leave `val` out to remove it. Entries are replaced, never edited in place. */
export function putInput(id, val) { if (!touched.has(id)) touched.set(id, state.inputs[id]); if (val === undefined) delete state.inputs[id]; else state.inputs[id] = val; }
const touchedEmps = new Map();   // employee -> the fields before this request
/** The only way to change someone's record (rating, potential, range, market pay). The object stays the same, so the org tree stays valid. */
export function putEmp(e, patch) { const was = touchedEmps.get(e) || {}; for (const k of Object.keys(patch)) if (!(k in was)) was[k] = e[k]; touchedEmps.set(e, was); Object.assign(e, patch); }
function changes() {
  const out = [];
  for (const [id, was] of touched) { const val = state.inputs[id]; if (val !== was) out.push(val ? { table: 'pay_inputs', id, row: { id, ...val } } : { table: 'pay_inputs', id }); }
  const diff = (table, now, was, row) => {   // `was` is a Map, and removals are only looked for when the counts disagree
    let kept = 0;
    for (const id of Object.keys(now)) { const v = now[id]; if (v === undefined) continue; const w = was.get(id); if (w !== undefined) kept++; if (v !== w) out.push({ table, id, row: row(id), val: v }); }
    if (kept < was.size) for (const id of was.keys()) if (now[id] === undefined) out.push({ table, id });
  };
  diff('budgets', state.budgets, saved.budgets, (id) => ({ id, amount: state.budgets[id] }));
  const nodes = {}; for (const id in state.nodes) nodes[id] = nodeJson(state.nodes[id]);
  diff('review_nodes', nodes, saved.nodes, (id) => ({ id, ...state.nodes[id] }));
  return out;
}
const MEM = { budgets: 'budgets', review_nodes: 'nodes' };
const putEmployees = (h, emps) => { h.clear('employees'); emps.forEach((e, order) => h.insert('employees', { ...e, order })); };
const touchedRows = new Map(ROWS.map((t) => [t, new Map()]));   // table -> id -> row before this request
let newFiles = [];
const remember = (t, id) => { const m = touchedRows.get(t); if (!m.has(id)) m.set(id, state[t].get(id)); };
/** Add or replace a row. Rows are replaced, never edited in place. A row without an id gets the next one. */
export function putRow(t, r) { let row = r; if (!r.id) { let top = 0; for (const id of state[t].keys()) if (id > top) top = id; row = { ...r, id: top + 1 }; } remember(t, row.id); state[t].set(row.id, row); return row; }
export function dropRow(t, id) { remember(t, id); state[t].delete(id); }
/** File content goes straight to the database with the rest of the request; it is not kept in memory. */
export const putFile = (id, content) => newFiles.push({ id, content });
export const getFile = (id) => db.file(id);
const rowChanges = () => ROWS.flatMap((t) => [...touchedRows.get(t)].filter(([id, was]) => state[t].get(id) !== was).map(([id]) => ({ t, id, row: state[t].get(id) })));
function settled() { touched.clear(); touchedEmps.clear(); newFiles = []; for (const m of touchedRows.values()) m.clear(); }
/** Everything not on disk yet, or null. */
function pending() {
  const list = changes(), rows = rowChanges(), files = newFiles, cycle = JSON.stringify(state.cycle), fresh = state.audit.filter((a) => a.id >= saved.seq).reverse(), emps = state.emps !== saved.emps, people = emps ? [] : [...touchedEmps].filter(([e, was]) => Object.keys(was).some((k) => e[k] !== was[k])).map(([e]) => e);
  return people.length || list.length || rows.length || files.length || cycle !== saved.cycle || fresh.length || emps ? { list, rows, files, cycle, fresh, emps, people } : null;
}
function commit() {
  const todo = pending(); if (!todo) return settled(); const { list, rows, files, cycle, fresh, emps, people } = todo;
  db.write((h) => {
    if (emps) putEmployees(h, state.emps);
    if (people.length) { const at = new Map(state.emps.map((e, i) => [e, i])); for (const e of people) h.put('employees', { ...e, order: at.get(e) }); }
    for (const c of list) c.row ? h.put(c.table, c.row) : h.remove(c.table, c.id);
    for (const c of rows) c.row ? h.put(c.t, c.row) : h.remove(c.t, c.id);
    for (const f of files) h.insert('comment_files', f);
    if (cycle !== saved.cycle) h.put('cycles', cycleRow(state.cycle));
    for (const a of fresh) h.insert('audit_log', a);
  });
  for (const c of list) { const m = saved[MEM[c.table]]; if (!m) continue; if (c.row) m.set(c.id, c.val); else m.delete(c.id); }
  Object.assign(saved, { cycle, seq: state.seq, emps: state.emps }); settled();
}
/** Put memory back to what the database holds. */
function revert() {
  if (!pending()) return settled();   // a refused request usually changed nothing: keep the calculation caches
  for (const [id, was] of touched) if (was === undefined) delete state.inputs[id]; else state.inputs[id] = was;
  for (const [e, was] of touchedEmps) Object.assign(e, was);
  for (const [t, m] of touchedRows) for (const [id, was] of m) if (was === undefined) state[t].delete(id); else state[t].set(id, was);
  settled();
  state.budgets = Object.fromEntries(saved.budgets); state.nodes = Object.fromEntries([...saved.nodes].map(([k, j]) => [k, JSON.parse(j)]));
  const fx = JSON.stringify(state.cycle.fx), emps = state.emps; state.cycle = JSON.parse(saved.cycle); state.emps = saved.emps; state.audit = state.audit.filter((a) => a.id < saved.seq); state.seq = saved.seq; if (emps !== saved.emps || fx !== JSON.stringify(state.cycle.fx)) stampFx(); _version++;
}
const notSaved = (e) => { console.error('Saving failed:', e.message); return new HttpError(503, 'Your change could not be saved, so it was undone. Try again, and tell your administrator if this continues.'); };
function commitOrUndo() { try { commit(); } catch (e) { revert(); throw notSaved(e); } }

let inTx = false;
/** Mark the current change as complete. Inside tx() it is written once, at the end; otherwise straight away. */
export function save() { _version++; if (!inTx) commitOrUndo(); }
/** Run one request's changes as a unit: all are on disk when this returns, or none happened. `fn` must not be async. */
export function tx(fn) {
  load(); inTx = true; let out;
  try { out = fn(); if (typeof out?.then === 'function') throw new Error('store.tx() needs a synchronous function'); } catch (e) { revert(); throw e; } finally { inTx = false; }
  commitOrUndo(); return out;
}
function replaceAll(s) {
  db.write((h) => {
    for (const t of ['pay_inputs', 'budgets', 'review_nodes', 'cycles', 'fusion_loads', 'fusion_lines', 'comment_files', ...ROWS]) h.clear(t);
    putEmployees(h, s.emps); h.insert('cycles', cycleRow(s.cycle));
    for (const [id, i] of Object.entries(s.inputs)) h.insert('pay_inputs', { id, ...i });
    for (const [id, amount] of Object.entries(s.budgets)) h.insert('budgets', { id, amount });
    for (const [id, n] of Object.entries(s.nodes)) if (nodeJson(n)) h.insert('review_nodes', { id, ...n });
    for (const l of s.fusionLog) h.insert('fusion_loads', l);
    const from = saved?.seq ?? 0; for (const a of s.audit.filter((x) => x.id >= from).reverse()) h.insert('audit_log', a);
  });
  saved = snapshot(s); settled(); _version++;
}
/** Start again with sample data. The audit trail is kept, and records the reset. */
export function reset(user) {
  const old = load(), next = build(); next.seq = old.seq; next.audit = [...old.audit];
  const entry = { id: next.seq++, at: new Date().toISOString(), by: user?.name || 'system', byId: user?.id, action: 'RESET', detail: { employees: next.emps.length } }; next.audit.unshift(entry);
  try { replaceAll(next); } catch (e) { throw notSaved(e); }
  state = next; return state;
}
export function replaceEmployees(emps) { state.emps = emps; stampFx(); save(); }
export function audit(user, action, detail) {
  state.audit.unshift({ id: state.seq++, at: new Date().toISOString(), by: user?.name || 'system', byId: user?.actor || user?.id, action, detail });
  if (state.audit.length > AUDIT_KEPT) state.audit.length = AUDIT_KEPT;
}
/** Record how far a Fusion load has got. Written at once, so a crash part-way never hides what was already sent. */
export function saveLoad(loadRec, lines = []) {
  try { db.write((h) => { h.put('fusion_loads', loadRec); for (const l of lines) h.put('fusion_lines', l); }); } catch (e) { throw notSaved(e); }
  for (const l of lines) state.lines.set(l.key, l);
  const i = state.fusionLog.findIndex((x) => x.id === loadRec.id); if (i < 0) state.fusionLog.unshift({ ...loadRec }); else state.fusionLog[i] = { ...loadRec };
}
export const close = () => db?.close();
process.on('exit', close);
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => process.exit(0));
db = await openDb(FILE).catch(stop);
export { fitFactor };
