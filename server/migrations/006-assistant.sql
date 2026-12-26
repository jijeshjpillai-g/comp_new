-- Phase 6: which approvals a submitted worksheet needs, and who has given them. Rules themselves are cycle settings.
ALTER TABLE review_nodes ADD COLUMN route_json CLOB;
