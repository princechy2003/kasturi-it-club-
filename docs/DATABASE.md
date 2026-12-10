# DATABASE.md — Phase 0 Audit

Database: MySQL/MariaDB, name `it_core` for a fresh dev install (production
uses whatever your cPanel database is actually named). Schema is shared,
unmodified-at-the-core between the legacy PHP app and this React/Node
app — both read/write the same tables. This document is a snapshot as
of the Club OS V1 kickoff (Phase 0), before any Phase 1+ work began.

## Load order

As of 2026-09-01, the entire schema (61 tables) lives in one file,
**`database/sql.sql`** — every `phaseN_*.sql` migration file that used to
sit in `database/migrations/` has been folded into it, since every
environment (including production) had already applied them. It's fully
idempotent: safe to run against a brand-new database (after
`database/fresh_install.sql`) or directly against an existing,
already-populated one (it only adds what's missing). See the header of
`sql.sql` and `README.md` §1 for exact usage, and
`database/migrations/README.md` for the convention new phases follow going
forward (their own file there until merged the same way).

## Table inventory (52 tables as of Phase 0, +3 as of Phase 1)

### Identity & access
- `users` — login credentials, status (`pending`/`active`/`inactive`/`alumni`), lockout counters
- `user_profiles` — 1:1 with `users`; the actual member record (name, member_id, academic info, points cache, subgroup, QR token)
- `roles`, `user_roles` — many-to-many role assignment (`admin`, `officer`, `member`, `teacher`, `principal`, `group_leader`, `president`, `vice_president`, `secretary`, `treasurer`, `public_relations_head`, plus the four co- roles `co_vice_president`, `co_secretary`, `co_treasurer`, `co_public_relations_head` added in `migrations/phase20_01_co_roles.sql`). The co- roles copy the permissions of the seat they support; they are roles, not seats, so they have no holder slot in `officers`
- `officer_assistants` — delegated access: an assistant inherits their officer's system access without holding the role
- **New in Phase 1:** `permissions`, `role_permissions` — fine-grained `resource.action` grants layered on top of `roles`/`user_roles` (additive; existing role checks are unaffected)
- **New in Phase 1:** `password_resets` — hashed, time-limited self-service/admin-triggered reset tokens
- `profile_options` — admin-managed dropdown choices used during registration (class, semester, section, skill/interest)
- `code_of_conduct` — versioned; each user's agreed version + timestamp recorded on `users`

### Elections (kept isolated — see ELECTION_ARCHITECTURE.md)
`elections`, `election_positions`, `election_voters`, `candidates`,
`candidate_statements`, `ballots`, `votes`, `evaluation_templates`,
`evaluation_criteria`, `evaluation_assignments`, `candidate_evaluations`,
`candidate_evaluation_scores`, `portfolio_leaders`, `portfolio_events`

### Events & attendance
`events`, `event_rsvps`, `event_checkins`, `event_checkin_sessions`, `event_qr_tokens`

### Teams
`subgroups`, `subgroup_members`

### Tasks & letters
`tasks`, `letters`, `officer_signatures`

### Finance
`fee_types`, `member_fees`, `club_expenses`

### Communication
`announcements`, `suggestions`, `polls`, `poll_votes`

> **Correction (2026-12-07):** earlier versions of this inventory listed
> `chat_groups`, `chat_group_members`, `chat_messages` and `chat_read_state`.
> Those tables are **not** in `database/sql.sql` and no chat module exists in
> the repository. See `docs/STATUS.md`.

### Surveys
`surveys`, `survey_questions`, `survey_responses`, `survey_answers`

### Recognition
`ranks`, `member_ranks`, `badges`, `member_badges`, `skills`, `member_skills`, `point_transactions`

### Governance / ops
`meeting_minutes`, `audit_logs` (extended in Phase 1 with `details` JSON and `actor_role`), `club_settings`

## Notable design decisions to preserve going forward

- **Anonymous ballots**: `ballots`/`votes` carry no column linking back to
  the voter. Only `election_voters.has_voted` flips. Do not add a
  voter-identity column to these tables in any future phase.
- **Registration fee custody chain**: `member_fees` status flows
  `pending → collected → paid` (or `waived`), gating Secretary approval
  and auto-activating the member on `paid`/`waived`.
- **`badges.icon` / `ranks.icon`** were widened to `VARCHAR(32)` (from
  `VARCHAR(10)`) to fix a real import bug with multi-codepoint emoji
  seed data — don't narrow these back.
- MariaDB 10.0.2+ / MySQL 8.0.29+ is required for the `ADD COLUMN IF
  NOT EXISTS` syntax used by `phase12` and `phase14`. Older hosts need
  the clause stripped and the migration re-run once.

## Phase 1 additions (this round)

| Table | Purpose |
|---|---|
| `permissions` | Master list of `resource.action` permission strings (seeded from the Club OS implementation plan's RBAC list) |
| `role_permissions` | Maps each existing role to its granted permissions |
| `password_resets` | Hashed reset tokens for `/auth/forgot-password`, `/auth/reset-password`, and admin-triggered resets |
| `audit_logs.details` (JSON, new column) | Structured before/after context for a logged action |
| `audit_logs.actor_role` (new column) | The actor's role at the time of the action, so the log stays meaningful after roles change later |

### New in Phase 2
- `membership_types` — admin-configurable membership plans (cadence, duration, grace period, renewal fee)
- `membership_renewals` — full renewal history per member
- `user_profiles.membership_type_id` / `membership_start_date` / `membership_expiry_date` / `membership_status` — new nullable columns

No table was dropped, renamed, or had a column removed in Phase 2 either.
