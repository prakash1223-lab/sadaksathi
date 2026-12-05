-- severity-migration.sql
-- Normalize legacy severity values to the v2 vocabulary.
--
-- Root cause: old reports created via the original /report/new form use
-- SeverityEnum values ('high', 'medium', 'low'). The v2 wizard stores
-- plain strings ('dangerous', 'serious', 'minor') into the same
-- String(20) column. Frontend code that counted or filtered on
-- 'dangerous/serious/minor' found 0 matches for all old reports,
-- making the map appear empty when any severity filter was active and
-- making severity counts show 0 even when filters were set to 'all'.
--
-- Run this once against the production database (SQLite or PostgreSQL).
-- Safe to re-run: WHERE clause matches only the old values.
--
-- After running, verify with:
--   SELECT severity, COUNT(*) FROM reports GROUP BY severity;
-- Expected output: only 'minor', 'serious', 'dangerous' rows.

UPDATE reports SET severity = 'dangerous' WHERE severity = 'high';
UPDATE reports SET severity = 'serious'   WHERE severity = 'medium';
UPDATE reports SET severity = 'minor'     WHERE severity = 'low';
