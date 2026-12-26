-- Phase 4: equity adjustments, calibration sessions, market surveys, pay ranges.
ALTER TABLE pay_inputs ADD COLUMN equity_pct NUMERIC(18,8);
CREATE TABLE calibration_sessions (
  session_id INTEGER NOT NULL PRIMARY KEY, session_name VARCHAR(120) NOT NULL, scope_id VARCHAR(40) NOT NULL, min_grade INTEGER NOT NULL, max_grade INTEGER NOT NULL, target_json CLOB NOT NULL,
  created_by_id VARCHAR(40) NOT NULL, created_by VARCHAR(500) NOT NULL, created_at VARCHAR(30) NOT NULL, closed_at VARCHAR(30), closed_by VARCHAR(500), result_json CLOB
);
CREATE TABLE calibration_moves (
  move_id INTEGER NOT NULL PRIMARY KEY, session_id INTEGER NOT NULL, employee_id VARCHAR(40) NOT NULL, from_rating INTEGER NOT NULL, from_potential VARCHAR(20) NOT NULL, rating INTEGER NOT NULL, potential VARCHAR(20) NOT NULL,
  reason VARCHAR(500) NOT NULL, moved_by_id VARCHAR(40) NOT NULL, moved_by VARCHAR(500) NOT NULL, moved_at VARCHAR(30) NOT NULL
);
CREATE TABLE market_surveys (
  survey_id INTEGER NOT NULL PRIMARY KEY, survey_name VARCHAR(120) NOT NULL, survey_date VARCHAR(10) NOT NULL, yearly_movement_pct NUMERIC(18,8) NOT NULL, is_active INTEGER NOT NULL, rates_json CLOB NOT NULL,
  uploaded_by VARCHAR(500) NOT NULL, uploaded_at VARCHAR(30) NOT NULL
);
CREATE TABLE pay_ranges (
  range_key VARCHAR(120) NOT NULL PRIMARY KEY, range_min NUMERIC(18,3) NOT NULL, range_mid NUMERIC(18,3) NOT NULL, range_max NUMERIC(18,3) NOT NULL, set_by VARCHAR(500) NOT NULL, set_at VARCHAR(30) NOT NULL
);
