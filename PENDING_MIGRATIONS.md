# Pending SQL Migrations

These migrations have NOT been run. Review and run manually against your Supabase project.

---

## Migration 001 — Add display_name to users table

**Reason:** Settings page Profile section exposes a "Display name" field (optional). The column is nullable so existing rows are unaffected.

**Safe to run:** Yes — `IF NOT EXISTS` guard. No data is modified.

```sql
ALTER TABLE users ADD COLUMN IF NOT EXISTS display_name TEXT;
```

Run this in the Supabase SQL editor (or psql) before deploying the backend change that reads/writes `display_name`.
