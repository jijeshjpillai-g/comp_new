-- Phase 3: delegation, notices, comments with files, saved models.
CREATE TABLE delegations (
  delegation_id INTEGER NOT NULL PRIMARY KEY, from_id VARCHAR(40) NOT NULL, to_id VARCHAR(40) NOT NULL,
  starts_on VARCHAR(10) NOT NULL, ends_on VARCHAR(10) NOT NULL, created_at VARCHAR(30) NOT NULL, ended_at VARCHAR(30)
);
CREATE TABLE notices (
  notice_id INTEGER NOT NULL PRIMARY KEY, recipient_id VARCHAR(40) NOT NULL, notice_kind VARCHAR(20) NOT NULL, manager_id VARCHAR(40), sent_by VARCHAR(500) NOT NULL,
  sent_at VARCHAR(30) NOT NULL, read_at VARCHAR(30)
);
CREATE TABLE worksheet_comments (
  comment_id INTEGER NOT NULL PRIMARY KEY, manager_id VARCHAR(40) NOT NULL, employee_id VARCHAR(40), author_id VARCHAR(40) NOT NULL, author_name VARCHAR(500) NOT NULL,
  comment_text VARCHAR(2000), written_at VARCHAR(30) NOT NULL, file_name VARCHAR(200), file_bytes INTEGER
);
CREATE TABLE comment_files (comment_id INTEGER NOT NULL PRIMARY KEY, content BLOB NOT NULL);
CREATE TABLE saved_models (
  model_id INTEGER NOT NULL PRIMARY KEY, owner_id VARCHAR(40) NOT NULL, model_name VARCHAR(120) NOT NULL, is_shared INTEGER NOT NULL, definition_json CLOB NOT NULL, created_at VARCHAR(30) NOT NULL
);
