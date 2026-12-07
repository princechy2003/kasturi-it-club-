# database/migrations/

Holds only the schema changes that haven't been folded into
`database/sql.sql` yet — right now, that's Phase 16
(`phase16_01_teams_organization.sql`), Phase 17
(`phase17_01_executive_delegation.sql`), and Phase 18
(`phase18_01_event_operating_system.sql`). Everything through Phase 15
has already been merged into `sql.sql` (2026-09-01), since every
environment, including production, had already applied it.

## Running migrations

Use the runner. It applies every pending file in filename order and records
what ran in a `schema_migrations` table, so a file is never applied twice and
a file that changed after being applied is reported as an error instead of
being silently re-run:

```bash
cd server
npm run migrate:status   # applied / pending / drifted
npm run migrate          # apply everything pending
```

For a database that already has these files applied (for example one
maintained through phpMyAdmin), record them once without running anything:

```bash
node scripts/migrate.js --baseline
```

Manual application still works with no Node environment, but the ledger won't
know about it — run `--baseline` afterwards, or the runner will try to apply
the same file again. Select your real database first (no `USE <database>;`
line in these files on purpose) and apply in phase order.

## Going forward

New phases add a new file here, e.g. `phase16_01_teams_organization.sql`,
following the same rules as everything already in `sql.sql`:

- `CREATE TABLE IF NOT EXISTS ...`
- `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`
- Seed data guarded with `WHERE NOT EXISTS (SELECT 1 FROM ... WHERE ...)`
- No `USE <database>;` line — the person running it selects their own
  database first (phpMyAdmin's picker, or
  `mysql -u USER -p YOUR_DB_NAME < migrations/phaseN_....sql`).

Once a phase's migration file has been out for a while and every
environment (including production) has applied it, its contents get
folded into `sql.sql` (same way phases up through 15 were consolidated
on 2026-09-01) and the standalone file is deleted — so `sql.sql` never
drifts out of date as "the real current schema," and this folder only
ever holds the small set of *not-yet-merged* recent changes.
