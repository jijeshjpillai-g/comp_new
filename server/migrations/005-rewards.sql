-- Phase 5: bonus and long-term incentive plans, leavers and transfers, existing awards, off-cycle changes.
ALTER TABLE pay_inputs ADD COLUMN bonus_pct NUMERIC(18,8);
ALTER TABLE pay_inputs ADD COLUMN grant_pct NUMERIC(18,8);
CREATE TABLE reward_plans (
  plan_id INTEGER NOT NULL PRIMARY KEY,
  plan_kind VARCHAR(10) NOT NULL,
  plan_name VARCHAR(80) NOT NULL,
  is_active INTEGER NOT NULL,
  definition_json CLOB NOT NULL,
  changed_by VARCHAR(500),
  changed_at VARCHAR(30) NOT NULL
);
CREATE TABLE job_events (
  event_id INTEGER NOT NULL PRIMARY KEY,
  employee_id VARCHAR(40) NOT NULL,
  event_kind VARCHAR(10) NOT NULL,
  event_date VARCHAR(10) NOT NULL,
  good_terms INTEGER,
  from_grade INTEGER,
  from_division VARCHAR(100),
  was_eligible INTEGER,
  recorded_by VARCHAR(500),
  recorded_at VARCHAR(30) NOT NULL
);
CREATE TABLE lti_awards (
  award_id INTEGER NOT NULL PRIMARY KEY,
  employee_id VARCHAR(40) NOT NULL,
  award_name VARCHAR(80) NOT NULL,
  award_type VARCHAR(10) NOT NULL,
  granted_on VARCHAR(10) NOT NULL,
  tranches_json CLOB NOT NULL,
  uploaded_by VARCHAR(500),
  uploaded_at VARCHAR(30) NOT NULL
);
CREATE TABLE pay_requests (
  request_id INTEGER NOT NULL PRIMARY KEY,
  employee_id VARCHAR(40) NOT NULL,
  change_kind VARCHAR(10) NOT NULL,
  request_status VARCHAR(10) NOT NULL,
  effective_date VARCHAR(10) NOT NULL,
  terms_json CLOB NOT NULL,
  reason VARCHAR(500) NOT NULL,
  requested_by_id VARCHAR(40) NOT NULL,
  requested_by VARCHAR(500) NOT NULL,
  requested_at VARCHAR(30) NOT NULL,
  decisions_json CLOB NOT NULL,
  changes_json CLOB
);
