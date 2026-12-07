# ELECTION_ARCHITECTURE.md — Phase 0 Audit

## Plan requirement (Phase 17 of the implementation plan)

> Do not rebuild the election system during the initial Club OS
> development. Keep the existing election system isolated.

## Current state

The election system was **already migrated** from PHP into this
Node/React app (not left running as separate PHP), but it was built as
a **self-contained module** that the rest of Club OS treats as a black
box — which satisfies the spirit of the isolation requirement even
though the literal "PHP + Election Adapter" diagram in the plan doesn't
apply 1:1 here. Concretely:

- **Own tables**: `elections`, `election_positions`, `election_voters`,
  `candidates`, `candidate_statements`, `ballots`, `votes`,
  `evaluation_templates`, `evaluation_criteria`, `evaluation_assignments`,
  `candidate_evaluations`, `candidate_evaluation_scores`,
  `portfolio_leaders`, `portfolio_events`. None of these tables are
  written to by any non-election route.
- **Own routers**: `server/src/routes/elections.js` (member-facing),
  `server/src/routes/admin/elections.js` (admin CRUD + results),
  `server/src/routes/evaluate.js` (teacher/principal scoring). No other
  router imports from these files.
- **Anonymous ballot design preserved**: a vote is written as a
  `ballots` + `votes` row with **no column linking back to the voter**.
  Only `election_voters.has_voted` flips to prevent double-voting. This
  was verified end-to-end during the original build and must not
  change in any future phase — adding a `voter_id` column to `votes` or
  `ballots` would break the anonymity guarantee the club's members were
  promised.
- **Data-driven positions**: nothing hardcodes "President/VP/Secretary/…"
  — `election_positions` rows (with per-position class eligibility) are
  entirely admin-managed, so future elections don't need a code change.
- **Combined results**: `GET /api/admin/elections/:id/results` merges
  the raw vote tally with weighted teacher/principal evaluation scores
  per the election's configured weighting — this is the one place
  election data and evaluation data intentionally meet, and it's
  read-only/reporting, not a write path.

## What "isolation" means going forward

1. **Do not** add foreign keys from Club OS tables (tasks, events,
   points, etc.) into election tables, or vice versa, beyond the
   existing `evaluation_assignments.evaluator_id → users.id` and
   similar identity links that already exist and don't touch ballots.
2. **Do not** add a voter-identity column anywhere in the `ballots`/`votes`
   chain, for any reason (audit, analytics, fraud-checking) — if a
   future requirement seems to need this, treat it as a decision for
   club leadership, not a default engineering choice.
3. New Club OS modules (unified calendar, notifications, analytics) may
   **read** election data (e.g. "Election closes in 3 days" on the
   calendar, turnout % in analytics) but should do so through
   dedicated read endpoints, not direct joins from unrelated routers,
   so the election module's internals can still change independently.
4. If/when the plan's "Election Center" concept (Phase 17: Election
   2026, 2027, 2028 as distinct entities) is built, `elections` already
   supports multiple concurrent/historical elections — no schema change
   is anticipated for that, just new UI grouping by year.

## Phase 1 impact

None. No election table, route, or business rule was touched in this
round. The new audit-log/permission system does not currently gate any
election route differently than before (`elections.view`/`elections.manage`
permission rows were seeded per the plan's suggested list, but no
election route was switched from `requireRole` to `requirePermission`
in this pass — that's a deliberate, separate decision to make later so
the isolation boundary isn't touched incidentally).
