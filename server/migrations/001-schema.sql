-- Standard SQL (types, keys and names chosen so Oracle Database accepts the same definitions; no reserved words as columns).
-- Text columns use VARCHAR/CLOB, true/false is 1/0, dates are ISO text, and an absent value is NULL, never an empty string.
CREATE TABLE employees (
  employee_id VARCHAR(40) NOT NULL PRIMARY KEY, sort_order INTEGER NOT NULL,
  full_name VARCHAR(240) NOT NULL, full_name_ar VARCHAR(240), job_title VARCHAR(240), job_family VARCHAR(120), grade INTEGER NOT NULL,
  country VARCHAR(10), legislation VARCHAR(10), currency VARCHAR(3), gender VARCHAR(10), nationality VARCHAR(40), manager_id VARCHAR(40),
  division VARCHAR(120), brand VARCHAR(120), site VARCHAR(240),
  range_mid NUMERIC(18,3), range_min NUMERIC(18,3), range_max NUMERIC(18,3), basic_salary NUMERIC(18,3) NOT NULL,
  housing NUMERIC(18,3), transport NUMERIC(18,3), accommodation_provided INTEGER,
  rating INTEGER, potential VARCHAR(20), hire_date VARCHAR(10), last_increase_date VARCHAR(10), market_p50 NUMERIC(18,3),
  eligible INTEGER NOT NULL, ineligible_reason VARCHAR(240),
  fusion_person_id INTEGER, fusion_person_number VARCHAR(40), fusion_assignment_id INTEGER, fusion_assignment_number VARCHAR(80),
  fusion_basis_id INTEGER, fusion_basis_name VARCHAR(240)
);
CREATE TABLE pay_inputs (
  employee_id VARCHAR(40) NOT NULL PRIMARY KEY,
  merit_pct NUMERIC(18,8), promo_grade INTEGER, promo_pct NUMERIC(18,8), lump_sum NUMERIC(18,3), input_note VARCHAR(2000)
);
CREATE TABLE budgets (manager_id VARCHAR(40) NOT NULL PRIMARY KEY, amount NUMERIC(18,2) NOT NULL);
CREATE TABLE review_nodes (
  manager_id VARCHAR(40) NOT NULL PRIMARY KEY, status VARCHAR(20) NOT NULL, return_note CLOB,
  submitted_at VARCHAR(30), submitted_by VARCHAR(240), over_budget INTEGER, approved_at VARCHAR(30), approved_by VARCHAR(240)
);
CREATE TABLE cycles (cycle_id VARCHAR(40) NOT NULL PRIMARY KEY, cycle_name VARCHAR(240) NOT NULL, cycle_state VARCHAR(20) NOT NULL, effective_date VARCHAR(10) NOT NULL, settings_json CLOB NOT NULL);
CREATE TABLE audit_log (audit_id INTEGER NOT NULL PRIMARY KEY, logged_at VARCHAR(30) NOT NULL, user_id VARCHAR(40), user_name VARCHAR(240) NOT NULL, action_code VARCHAR(40) NOT NULL, detail_json CLOB);
CREATE TABLE fusion_loads (
  load_id INTEGER NOT NULL PRIMARY KEY, started_at VARCHAR(30) NOT NULL, started_by VARCHAR(240) NOT NULL, load_mode VARCHAR(10) NOT NULL, load_status VARCHAR(20) NOT NULL,
  sent INTEGER NOT NULL, accepted INTEGER NOT NULL, rejected INTEGER NOT NULL, needs_file INTEGER NOT NULL
);
CREATE TABLE fusion_lines (
  line_key VARCHAR(80) NOT NULL PRIMARY KEY, employee_id VARCHAR(40) NOT NULL, change_type VARCHAR(20) NOT NULL, line_status VARCHAR(20) NOT NULL,
  error_text VARCHAR(1000), payload_json CLOB NOT NULL, attempts INTEGER NOT NULL, sent_at VARCHAR(30), fusion_ref VARCHAR(80)
);
