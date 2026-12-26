// The only file that talks SQL. Moving to Oracle Database means rewriting openDb() and checking the migrations; callers stay as they are.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** A problem with the data file that a person has to fix. The message is shown as is, without a stack trace. */
export class DataError extends Error {}
const MIGRATIONS = path.join(path.dirname(fileURLToPath(import.meta.url)), 'migrations');

/* column, property, kind: s text · e text that reads back as '' · n number · b true/false · j JSON · x file content. The first column is the key. */
export const TABLES = {
  employees: [['employee_id', 'id', 's'], ['sort_order', 'order', 'n'], ['full_name', 'name', 'e'], ['full_name_ar', 'nameAr', 's'], ['job_title', 'title', 'e'], ['job_family', 'family', 'e'], ['grade', 'grade', 'n'], ['country', 'country', 'e'], ['legislation', 'legislation', 's'], ['currency', 'currency', 's'],
    ['gender', 'gender', 's'], ['nationality', 'nationality', 's'], ['manager_id', 'managerId', 'z'], ['division', 'division', 's'], ['brand', 'brand', 'e'], ['site', 'site', 'e'], ['range_mid', 'mid', 'n'], ['range_min', 'min', 'n'], ['range_max', 'max', 'n'], ['basic_salary', 'salary', 'n'], ['housing', 'housing', 'n'], ['transport', 'transport', 'n'], ['accommodation_provided', 'accommodationProvided', 'b'],
    ['rating', 'perf', 'n'], ['potential', 'potential', 's'], ['hire_date', 'hireDate', 's'], ['last_increase_date', 'lastIncreaseDate', 's'], ['market_p50', 'marketP50', 'n'], ['eligible', 'eligible', 'b'], ['ineligible_reason', 'ineligibleReason', 's'],
    ['fusion_person_id', 'fusion.personId', 'n'], ['fusion_person_number', 'fusion.personNumber', 's'], ['fusion_assignment_id', 'fusion.assignmentId', 'n'], ['fusion_assignment_number', 'fusion.assignmentNumber', 's'], ['fusion_basis_id', 'fusion.salaryBasisId', 'n'], ['fusion_basis_name', 'fusion.salaryBasisName', 's']],
  pay_inputs: [['employee_id', 'id', 's'], ['merit_pct', 'merit', 'n'], ['promo_grade', 'promoTo', 'n'], ['promo_pct', 'promoPct', 'n'], ['lump_sum', 'lump', 'n'], ['input_note', 'note', 's'], ['equity_pct', 'equity', 'n'], ['bonus_pct', 'bonus', 'n'], ['grant_pct', 'grant', 'n']],
  budgets: [['manager_id', 'id', 's'], ['amount', 'amount', 'n']],
  review_nodes: [['manager_id', 'id', 's'], ['status', 'status', 's'], ['return_note', 'comment', 's'], ['submitted_at', 'submittedAt', 's'], ['submitted_by', 'submittedBy', 's'], ['over_budget', 'overBudget', 'b'], ['approved_at', 'approvedAt', 's'], ['approved_by', 'approvedBy', 's'], ['route_json', 'route', 'j']],
  cycles: [['cycle_id', 'id', 's'], ['cycle_name', 'name', 's'], ['cycle_state', 'state', 's'], ['effective_date', 'effectiveDate', 's'], ['settings_json', 'settings', 'j']],
  audit_log: [['audit_id', 'id', 'n'], ['logged_at', 'at', 's'], ['user_id', 'byId', 's'], ['user_name', 'by', 's'], ['action_code', 'action', 's'], ['detail_json', 'detail', 'j']],
  fusion_loads: [['load_id', 'id', 'n'], ['started_at', 'at', 's'], ['started_by', 'by', 's'], ['load_mode', 'mode', 's'], ['load_status', 'status', 's'], ['sent', 'sent', 'n'], ['accepted', 'accepted', 'n'], ['rejected', 'failed', 'n'], ['needs_file', 'needsHdl', 'n']],
  fusion_lines: [['line_key', 'key', 's'], ['employee_id', 'employeeId', 's'], ['change_type', 'type', 's'], ['line_status', 'status', 's'], ['error_text', 'error', 's'], ['payload_json', 'payload', 'j'], ['attempts', 'attempts', 'n'], ['sent_at', 'sentAt', 's'], ['fusion_ref', 'ref', 's']],
  delegations: [['delegation_id', 'id', 'n'], ['from_id', 'from', 's'], ['to_id', 'to', 's'], ['starts_on', 'start', 's'], ['ends_on', 'end', 's'], ['created_at', 'at', 's'], ['ended_at', 'endedAt', 's']],
  notices: [['notice_id', 'id', 'n'], ['recipient_id', 'to', 's'], ['notice_kind', 'kind', 's'], ['manager_id', 'mgrId', 's'], ['sent_by', 'by', 's'], ['sent_at', 'at', 's'], ['read_at', 'readAt', 's']],
  worksheet_comments: [['comment_id', 'id', 'n'], ['manager_id', 'mgrId', 's'], ['employee_id', 'empId', 's'], ['author_id', 'byId', 's'], ['author_name', 'by', 's'], ['comment_text', 'text', 's'], ['written_at', 'at', 's'], ['file_name', 'file', 's'], ['file_bytes', 'size', 'n']],
  comment_files: [['comment_id', 'id', 'n'], ['content', 'content', 'x']],
  saved_models: [['model_id', 'id', 'n'], ['owner_id', 'owner', 's'], ['model_name', 'name', 's'], ['is_shared', 'shared', 'b'], ['definition_json', 'def', 'j'], ['created_at', 'at', 's']],
  calibration_sessions: [['session_id', 'id', 'n'], ['session_name', 'name', 's'], ['scope_id', 'scope', 's'], ['min_grade', 'minGrade', 'n'], ['max_grade', 'maxGrade', 'n'], ['target_json', 'target', 'j'], ['created_by_id', 'byId', 's'], ['created_by', 'by', 's'], ['created_at', 'at', 's'], ['closed_at', 'closedAt', 's'], ['closed_by', 'closedBy', 's'], ['result_json', 'result', 'j']],
  calibration_moves: [['move_id', 'id', 'n'], ['session_id', 'sid', 'n'], ['employee_id', 'empId', 's'], ['from_rating', 'fromPerf', 'n'], ['from_potential', 'fromPotential', 's'], ['rating', 'perf', 'n'], ['potential', 'potential', 's'], ['reason', 'reason', 's'], ['moved_by_id', 'byId', 's'], ['moved_by', 'by', 's'], ['moved_at', 'at', 's']],
  market_surveys: [['survey_id', 'id', 'n'], ['survey_name', 'name', 's'], ['survey_date', 'asOf', 's'], ['yearly_movement_pct', 'ageing', 'n'], ['is_active', 'active', 'b'], ['rates_json', 'rows', 'j'], ['uploaded_by', 'by', 's'], ['uploaded_at', 'at', 's']],
  reward_plans: [['plan_id', 'id', 'n'], ['plan_kind', 'kind', 's'], ['plan_name', 'name', 's'], ['is_active', 'active', 'b'], ['definition_json', 'def', 'j'], ['changed_by', 'by', 's'], ['changed_at', 'at', 's']],
  job_events: [['event_id', 'id', 'n'], ['employee_id', 'empId', 's'], ['event_kind', 'kind', 's'], ['event_date', 'date', 's'], ['good_terms', 'good', 'b'], ['from_grade', 'fromGrade', 'n'], ['from_division', 'fromDivision', 's'], ['was_eligible', 'wasEligible', 'b'], ['recorded_by', 'by', 's'], ['recorded_at', 'at', 's']],
  lti_awards: [['award_id', 'id', 'n'], ['employee_id', 'empId', 's'], ['award_name', 'name', 's'], ['award_type', 'type', 's'], ['granted_on', 'granted', 's'], ['tranches_json', 'tranches', 'j'], ['uploaded_by', 'by', 's'], ['uploaded_at', 'at', 's']],
  pay_requests: [['request_id', 'id', 'n'], ['employee_id', 'empId', 's'], ['change_kind', 'kind', 's'], ['request_status', 'status', 's'], ['effective_date', 'date', 's'], ['terms_json', 'terms', 'j'], ['reason', 'reason', 's'], ['requested_by_id', 'byId', 's'], ['requested_by', 'by', 's'], ['requested_at', 'at', 's'], ['decisions_json', 'decisions', 'j'], ['changes_json', 'changes', 'j']],
  pay_ranges: [['range_key', 'id', 's'], ['range_min', 'min', 'n'], ['range_mid', 'mid', 'n'], ['range_max', 'max', 'n'], ['set_by', 'by', 's'], ['set_at', 'at', 's']],
};
const pack = (v, kind) => (v === undefined || v === null || v === '' ? null : kind === 'b' ? Number(v) : kind === 'j' ? JSON.stringify(v) : kind === 'n' || kind === 'x' ? v : String(v));
const values = (cols, o) => cols.map(([, prop, kind]) => { const i = prop.indexOf('.'); return pack(i < 0 ? o[prop] : o[prop.slice(0, i)]?.[prop.slice(i + 1)], kind); });
function unpack(cols, row) {
  const o = {};
  for (const [col, prop, kind] of cols) {
    let v = row[col]; if (v === null) { if (kind === 'e') v = ''; else if (kind !== 'z') continue; }
    else if (kind === 'b') v = v === 1; else if (kind === 'j') v = JSON.parse(v);
    const i = prop.indexOf('.'); if (i < 0) o[prop] = v; else (o[prop.slice(0, i)] ||= {})[prop.slice(i + 1)] = v;
  }
  return o;
}

function explain(e, file) {
  if (e instanceof DataError) return e;
  if (e.errcode === 5 || e.errcode === 261) return new DataError(`${file} is already in use - another CompFlow is probably running. Stop it first, or set COMPFLOW_DATA to a different file.`);
  if (e.errcode === 26 || (e.errcode & 0xff) === 11) return new DataError(`${file} is damaged and cannot be read. Nothing was changed. Restore a backup copy, or move the file (with any -wal file) to another folder to start again with sample data.`);
  return new DataError(`Cannot open ${file}: ${e.message}`);
}

export async function openDb(file) {
  const { DatabaseSync } = await import('node:sqlite').catch(() => { throw new DataError(`CompFlow needs Node.js 22.13 or later; this is ${process.version}.`); });
  let db;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    db = new DatabaseSync(file);
    // One server per file: the lock is held until this process ends. FULL makes every commit reach the disk before we answer.
    db.exec('PRAGMA busy_timeout = 3000; PRAGMA locking_mode = EXCLUSIVE'); db.exec('PRAGMA journal_mode = WAL'); db.exec('PRAGMA synchronous = FULL; BEGIN EXCLUSIVE; COMMIT');
    if (db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Object.assign(new Error('quick_check failed'), { errcode: 11 });
    migrate(db, file);
  } catch (e) { try { db?.close(); } catch { /* already closed */ } throw explain(e, file); }

  const cache = new Map(), sql = (q) => { let s = cache.get(q); if (!s) cache.set(q, (s = db.prepare(q))); return s; };
  const names = (t) => TABLES[t].map(([c]) => c);
  const h = {
    insert(t, o) { sql(`INSERT INTO ${t} (${names(t).join(', ')}) VALUES (${names(t).map(() => '?').join(', ')})`).run(...values(TABLES[t], o)); },
    /** Update, then insert when there was no such row: works in any database. */
    put(t, o) {
      const [key, ...rest] = names(t), [id, ...v] = values(TABLES[t], o);
      if (!Number(sql(`UPDATE ${t} SET ${rest.map((c) => c + ' = ?').join(', ')} WHERE ${key} = ?`).run(...v, id).changes)) h.insert(t, o);
    },
    remove(t, id) { sql(`DELETE FROM ${t} WHERE ${names(t)[0]} = ?`).run(id); },
    clear(t) { sql(`DELETE FROM ${t}`).run(); },
  };
  return {
    all: (t, order) => sql(`SELECT * FROM ${t}${order ? ` ORDER BY ${order}` : ''}`).all().map((r) => unpack(TABLES[t], r)),
    file: (id) => { const r = sql('SELECT content FROM comment_files WHERE comment_id = ?').get(id); return r && Buffer.from(r.content); },
    recentAudit(n) { const top = sql('SELECT MAX(audit_id) AS top FROM audit_log').get().top || 0; return { top, rows: sql('SELECT * FROM audit_log WHERE audit_id > ? ORDER BY audit_id DESC').all(top - n).map((r) => unpack(TABLES.audit_log, r)) }; },
    /** All or nothing. */
    write(fn) { db.exec('BEGIN IMMEDIATE'); try { fn(h); db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch { /* already rolled back */ } throw e; } },
    close() { try { db.close(); } catch { /* already closed */ } },
  };
}

function migrate(db, file) {
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER NOT NULL PRIMARY KEY, migration_name VARCHAR(200) NOT NULL, applied_at VARCHAR(30) NOT NULL)');
  const done = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v || 0;
  const list = fs.readdirSync(MIGRATIONS).filter((f) => /^\d+-.*\.sql$/.test(f)).sort().map((f) => ({ v: parseInt(f, 10), f }));
  if (done > list.at(-1).v) throw new DataError(`${file} was written by a newer version of CompFlow. Update CompFlow, or use a different file.`);
  for (const { v, f } of list) {
    if (v <= done) continue;
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8')); db.prepare('INSERT INTO schema_migrations (version, migration_name, applied_at) VALUES (?, ?, ?)').run(v, f, new Date().toISOString()); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}
