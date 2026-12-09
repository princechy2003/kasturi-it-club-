# Kasturi IT Club Platform

This is a full rewrite of the club's earlier PHP-based system as a React
single-page app, backed by a new Node.js + Express API — covering both the
member portal **and** a full in-app admin panel. It is not, and never was, a
standalone "voting" app — elections are one module among many (membership,
events, tasks, teams, fees, and more).

The database schema is **unchanged in spirit** from the original PHP app
(same core identity/election/event tables), so switching over doesn't
require a data migration. phpMyAdmin/cPanel is still usable as a fallback
(nothing here prevents that), but the admin panel now covers day-to-day
operations directly in the app.

---

## 1. What's included

```
kasturi-it-club-platform/
  server/     Node.js + Express API (talks to your existing MySQL database)
  client/     React (Vite) frontend — the member portal UI
```

The database schema lives entirely in **`database/sql.sql`** — one file,
covering everything the platform uses (identity, elections, events, tasks,
fees, teams, RBAC/audit, membership tracking, and more). It used to be
spread across a base file plus seven separate `database/migrations/phaseN_*.sql`
files; those have all been folded into `sql.sql` (2026-09-01) since every
environment, including production, had already applied them. See
`database/migrations/README.md` for the convention going forward (new phases
get their own file there until they're merged the same way).

**`sql.sql` is safe to run against either a brand-new database or an
existing, already-populated one** — every `CREATE TABLE` uses
`IF NOT EXISTS`, every `ALTER TABLE` uses `ADD COLUMN IF NOT EXISTS`, and
every seed row is guarded (`INSERT IGNORE` / `WHERE NOT EXISTS`). Re-running
it only adds whatever's actually missing; it never touches existing rows,
overwrites customized settings, or drops anything. This was verified by
importing it into a real MariaDB 10.11 instance from empty, then re-running
it twice more back-to-back with zero errors — and separately, by simulating
an "already has data" database (like a real cPanel install) and confirming
a re-run doesn't clobber an admin's existing settings.

**Fresh local/dev install:**
```
mysql -u root -p < database/fresh_install.sql   # creates an empty `it_core` database
mysql -u root -p it_core < database/sql.sql     # loads the schema
mysql -u root -p it_core < database/seed_demo_data.sql   # optional: bootstrap admin + sample election
```

**Existing, already-populated database (including your live cPanel
database):** skip `fresh_install.sql` and `seed_demo_data.sql` entirely —
those are dev-only (the first drops/creates a database named exactly
`it_core`, which almost certainly isn't your real database name; the second
creates a demo admin account and fake election data you don't want in
production). Just select your real database (phpMyAdmin's picker, or
`mysql -u USER -p YOUR_DB_NAME < database/sql.sql`) and run `sql.sql`
directly — it will safely add whatever tables/columns your install is
missing and leave everything else untouched.

**Club OS V1, Phase 1 (Foundation & Security):** see `docs/MIGRATION.md`
for the full rollout checklist. Summary:
- Self-service "forgot password" / "reset password" flow, plus an
  admin-triggered reset button on the Members page.
- A fine-grained `resource.action` permission layer (`permissions` /
  `role_permissions` tables) alongside the existing role system —
  nothing that already worked was changed to use it yet, it's additive.
- The previously unused `audit_logs` table is now wired up: member
  status/profile/role changes, deletions, staff logins, and password
  resets are all logged, viewable at `/admin/audit-logs`.
- Security hardening: `helmet` + rate limiting (global API limiter, and
  a tighter one on `/auth/*`) on top of the existing per-account
  lockout.
- New optional `SMTP_*` env vars for actually delivering reset emails
  (see `server/.env.example`) — without them, reset links are logged
  to the server console instead, which is fine for local setup/testing
  but should be configured before going live.

**Club OS V1, Phase 2 (Member & Membership Core):**
- Membership *type* (annual/semester/custom, admin-configurable),
  start/expiry dates, a grace period, and a `active`/`grace`/`lapsed`
  status — separate from `users.status` (login access), same way a
  gym membership is separate from a login account.
- A member gets their first membership period automatically the moment
  they're actually activated (registration fee paid/waived, or granted
  the admin role) — nothing changes for members created before this
  update until an admin assigns them a type.
- Full renewal history (`membership_renewals`) and an optional renewal
  fee that flows through the existing `member_fees` ledger — same
  pending/paid/waived states the registration fee already uses.
- Member-facing "My Membership" page (status, dates, renewal history)
  and an admin "Membership" page (type management, filterable member
  list, one-click renewal, and a "Recalculate Statuses" button that
  substitutes for a cron job in an environment without a scheduler).

**Club OS V1, Phase 3 (Teams & Organization):** apply
`database/migrations/phase16_01_teams_organization.sql` (select your real
database first, same as always). Adds temporary *project teams* (e.g. a
Hackathon Organizing Team) alongside your existing permanent sub-groups —
team creation, leader/assistant leader, roster, start/end dates,
  team-scoped tasks, and a report view. See `docs/MIGRATION.md`
for what's deferred (a full "Projects" entity — milestones/progress
tracking — is priority SHOULD in the plan, not MUST, so it's left for a
follow-up pass).

**Executive System — Co-Leaders & Delegation Engine:** apply
`database/migrations/phase17_01_executive_delegation.sql`. Generalizes the
old "one assistant per officer" system into a proper delegation engine:
any number of co-leaders per position (configurable in Club Settings, up
to a club-wide max), plus a fully-audited, time-boxed "Acting President"
grant. Manage it at Admin → Officers. See `docs/MIGRATION.md` for what's
deferred (module-scoped delegations and an approval-queue UI exist in the
data model but aren't exposed yet).

**Event Operating System:** apply
`database/migrations/phase18_01_event_operating_system.sql`. Adds event
categories, physical/online/hybrid format, a registration deadline,
registration fees, an optional proposal-approval workflow (event-level
and per-registration), and post-event feedback. Attendance itself needed
no changes — the existing multi-level QR check-in system already covered
it. See `docs/MIGRATION.md` for what's deferred (speakers/documents/
gallery, reminders, and certificates are later-phase items in both plan
documents).

See `docs/` for the full Phase 0 audit (current architecture, database,
API surface, election isolation rules) that this update was built on top of.

**Compatibility note:** `sql.sql` uses `ADD COLUMN IF NOT EXISTS`, supported
on MariaDB 10.0.2+ and MySQL 8.0.29+. If your host runs an older MySQL,
strip the `IF NOT EXISTS` clauses before running it once.

---

## 2. Backend setup (`server/`)

```bash
cd server
npm install
cp .env.example .env
```

Edit `.env`:

```
DB_HOST=localhost          # or your cPanel MySQL host
DB_PORT=3306
DB_NAME=it_core             # same database your PHP app used
DB_USER=your_db_user
DB_PASS=your_db_password

JWT_SECRET=<generate a long random string>
QR_SECRET=<generate a different long random string>

PORT=4000
CLIENT_ORIGIN=https://your-member-portal.yourdomain.com
NODE_ENV=production
```

Generate the two secrets with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Run it:

```bash
npm start
```

The API listens on `PORT` (default 4000) and exposes everything under `/api/*`.
Uploaded photos (candidate applications, profile photos, officer signatures)
are stored on disk under `../server-uploads/` next to the `server/` folder,
and served back at `/uploads/candidates/...` and `/uploads/branding/...`.

### Backups and migrations

```bash
npm run migrate          # apply any new file in database/migrations
npm run migrate:status   # show what has run and what is pending
npm run backup           # dump the database to ../backups, keep the last 14
```

`npm run backup` needs `mysqldump` on PATH. On Windows with XAMPP it is not,
so point at it once:

```bash
MYSQLDUMP_BIN="C:/xampp/mysql/bin/mysqldump.exe" npm run backup
```

Restore is a plain import into an empty database:

```bash
mysql -u USER -p SCRATCH_DB < backups/it_core-2026-12-09-16-06-00.sql
```

Test a restore at least once before you rely on it. A backup nobody has
restored is not a backup.

**On cPanel specifically:** use the "Setup Node.js App" tool, point the
application root at `server/`, application startup file at `src/index.js`,
and set the environment variables above in the cPanel Node app's variables
screen instead of a `.env` file (cPanel injects them for you). Make sure the
Node app's assigned port matches what you proxy to from your domain, and that
`server-uploads/` is writable by the app.

---

## 3. Frontend setup (`client/`)

For local development, the frontend proxies `/api` and `/uploads` requests to
`http://localhost:4000` (see `client/vite.config.js`), so you can just run:

```bash
cd client
npm install
npm run dev
```

For production, build static files and serve them from any static host
(cPanel file manager, Nginx, Apache, Netlify, etc.) — just make sure requests
to `/api/*` and `/uploads/*` are proxied or reverse-proxied to the Node API
server, since the built app calls those relative paths directly:

```bash
cd client
npm run build
# → outputs client/dist — upload this to your web root
```

If your API is on a different subdomain (e.g. `api.yourclub.com`) rather than
reverse-proxied under the same domain, update the API base path: open
`client/src/api/client.js` and change `const BASE = '/api';` to your full API
URL (e.g. `https://api.yourclub.com/api`), and set `CLIENT_ORIGIN` in the
server's `.env` to your frontend's domain so CORS + cookies work.

---

## 4. How auth works

- Login issues a JWT stored in an **httpOnly cookie** (not visible to JS,
  not localStorage) — this is why the frontend fetch calls use
  `credentials: 'include'`.
- Passwords are hashed with bcrypt, in the same format your PHP app used
  (`password_hash`/`password_verify`), so existing member passwords from your
  live database will keep working without a re-migration.
- Same failed-login lockout behavior as the PHP app (5 attempts → 10 minute
  lock).

---

## 5. What this app covers

### Member-facing
- Registration (pending admin approval) & login
- Dashboard summary
- Elections: browsing, anonymous voting, self-nomination for open positions
- Events: browse, RSVP/waitlist, QR check-in token generation
- Points, Rank/progress, Badges, Subgroup roster
- Skills (add/remove/level)
- Tasks (view assigned tasks; officers/group leaders can assign new ones)
- Fees ledger (view-only)
- Announcements, Suggestions box
- Surveys (list + fill out)
- Candidate self-application for open elections
- Teacher/Principal evaluation scoring flow
- Officer tools: letter drafting/finalizing (Secretary/President/Admin),
  signature upload

### Admin panel (`/admin`, requires the `admin` role)
A full in-app admin panel now exists — you're no longer required to use
phpMyAdmin day-to-day, though it's always there as a fallback since the
schema is unchanged:

- **Dashboard** — pending members, open elections, pending candidates,
  upcoming events, new suggestions, pending rank approvals, pending fees
- **Members** — search/filter, approve pending applications, edit profile
  fields, assign/remove roles, assign subgroup, change status
- **Subgroups** — create/edit, manage rosters, assign leaders
- **Elections** — create elections, manage positions (with per-position
  class eligibility), add/edit/deactivate candidates, review self-nominated
  candidate applications, open/close elections, initialize voter rolls,
  view live **results** (vote tally per position, combined with teacher
  evaluation scores per the election's configured weighting)
- **Events** — create/edit, view RSVP list, manual check-in
- **Announcements** — create/edit, pin, audience targeting, expiry
- **Suggestions** — inbox with status + internal response notes
- **Points** — award or deduct points to any member (auto-updates their
  cached total and re-checks rank eligibility), void a transaction, full
  transaction history
- **Ranks** — create/edit ranks (with auto-approve threshold), approve or
  reject pending rank-ups
- **Badges** — create/edit, award/revoke to specific members
- **Skills** — manage the master skill list
- **Fees** — manage fee types, record charges, mark paid/waived
- **Surveys** — build multi-question surveys (text, textarea, single/multi
  choice, rating), open/close, view response results
- **Evaluations** — create evaluation templates + scoring criteria per
  election, bulk-assign all teachers/principals to all candidates, track
  per-evaluator completion progress
- **Profile Lists** — manage the dropdown options members pick from during
  registration (Class, Semester, Section, Skill/Interest)
- **Club Settings** — club name, tagline, college name, primary color

An "🛠️ Officer / Admin Panel" link appears in the member drawer menu
automatically for any logged-in user with the `admin` role or one of the
five officer roles.

### Club OS layer — governance, communication, and delegation

- **Registration fee, compulsory & auto-approving** — every self-registration
  auto-creates a pending Registration Fee record. It moves through a custody
  chain: `pending` → **collected** (whoever takes the cash — any officer or
  admin) → **paid** (the Treasurer accepts it). The moment it reaches `paid`
  *or* `waived`, the member is **auto-activated** — no separate approval
  click needed. Admins are exempt entirely: granting the `admin` role
  activates the user immediately and waives any outstanding registration fee.
- **Secretary approval, fee-gated** — the Secretary can approve pending
  members, but only once their registration fee has reached the Treasurer
  (`paid` or `waived`). Admin has no such barrier and can set any status at
  any time.
- **Officers page** (`/admin/officers`) — assign who currently holds each of
  the five positions (single-holder per role), and give each of
  VP/Treasurer/Secretary/PR Head a **co-assistant**. An assistant
  automatically inherits that officer's system access (e.g. a treasurer's
  assistant can use the Treasury tools) so work can be delegated without
  sharing logins.
- **Registration Fees queue** (`/admin/registration-fees`) — the collect →
  accept workflow described above, in one place.
- **Treasury** (`/admin/treasury`) — real expense tracking (not just fee
  income): record expenses by category, see income vs. expenses vs. net
  balance, category breakdown chart.
- **Meeting Minutes** (`/admin/minutes`) — agenda, attendees, notes, and
  decisions per meeting, draft/publish workflow. Secretary-owned.
- **Subgroups now have real meeting infrastructure** — a Google Meet link +
  schedule per subgroup, editable by that group's leader/assistant leader
  directly from the member-side Subgroup page (not just admin). The Officer
  Hub also has a **Core Team meeting** link/schedule (set in Club Settings),
  visible to all officers.
- **Chat — not in this build.** There is no chat module in this repository
  (no `routes/chat.js`, no `pages/Chat.jsx`, no `chat_*` tables), so the app
  makes no claim to one. Community and group channels are planned for after
  launch; see `docs/STATUS.md` for the module's status.
- **Polls** (`/polls`) — lightweight, non-anonymous quick polls, distinct
  from the formal anonymous Elections system. Club-wide polls are
  leadership-only to create; subgroup polls can be created by that group's
  leader.
- **Code of Conduct gate** — stored in the database (`code_of_conduct`
  table, versioned), editable by Admin/President in Club Settings. The
  Register page requires scrolling to the bottom and checking "I agree"
  before the form can submit. Each user's agreed version + timestamp is
  recorded on their account.
- **In-app notifications** — an unread badge for Announcements, computed
  from lightweight read-state tracking (no heavy notification fan-out
  table). This is **in-app only** — see the Capacitor section below
  for what it would take to get real device push notifications.

---

## 6. Turning this into an Android APK (Capacitor)

The client already has Capacitor wired in (`capacitor.config.js`,
`@capacitor/core`, `@capacitor/filesystem`, `@capacitor/local-notifications`),
plus `src/native/permissions.js`, which requests the storage and notification
permissions the app needs — but only when actually running inside the
Capacitor Android shell (it's a complete no-op in the browser).

To produce an actual APK (this step needs the Android SDK, which isn't
available in this build environment, so you'll do it locally or in CI):

```bash
cd client
npm run build              # produces dist/
npx cap add android        # one-time: scaffolds the android/ project
npx cap sync android       # copies dist/ + plugins into the native project
npx cap open android       # opens Android Studio to build/sign the APK
```

Before building for real use, update `capacitor.config.js`'s `server` block
(or remove it) to point at your deployed HTTPS API domain rather than
localhost.

**What works today:** the permission prompts (storage, notifications) fire
correctly on first launch, and `notifyLocal()` in `src/native/permissions.js`
can fire genuine on-device notifications immediately, no extra setup.

**What's still a follow-up:** true *remote* push — so an announcement
posted by an officer shows up in the notification tray even when the app is
closed — needs the `@capacitor/push-notifications` plugin re-added (it was
removed on 2026-12-07 because nothing was wired to it), a Firebase Cloud
Messaging project, and a small server-side piece to call it when a new
announcement is posted. That's real infrastructure work (a Firebase project + service
account credentials) that couldn't be completed inside this development
environment; everything else here is functional as shipped.

---

## 7. Notes / things worth knowing

- **Fixed a real access-control bug**: several officer-facing pages
  (Officers, Registration Fees, Fees, Subgroups) depended on `GET
  /api/admin/members`, which is gated to Admin + Secretary only. President,
  VP, Treasurer, and PR Head would get silently 403'd fetching the member
  picker for those pages — the page would render, but core actions
  (assigning an officer, recording a fee, managing a roster) just wouldn't
  work, with no visible error. Fixed by adding a lightweight
  `/api/officer/directory` endpoint any staff role can read, and pointing
  every officer-facing member-picker at it instead.

- **Fixed a real bug in the original schema**: the badge seed data included
  a multi-codepoint emoji (👨‍🏫) that overflowed `icon VARCHAR(10)`, which
  aborts the *entire* `sql.sql` import on a fresh MySQL/MariaDB install
  (batch mode stops at the first error). Both `badges.icon` and
  `ranks.icon` are now `VARCHAR(32)` in the packaged `database/sql.sql`.
  If you're applying this against an existing database that already has
  these tables, run `ALTER TABLE badges MODIFY icon VARCHAR(32);` and the
  same for `ranks` to match.
- The voting endpoint faithfully reproduces the anonymous-ballot design from
  the PHP app: a vote is written as a `ballots` + `votes` row with no column
  linking back to the voter; only `election_voters.has_voted` is flipped to
  prevent a second vote. This was verified end-to-end against a live copy of
  your schema during development.
- File uploads (candidate photos, profile photos, officer signatures) are
  capped at 3MB and restricted to jpeg/png/webp, matching sensible defaults —
  adjust in `server/src/routes/auth.js` and `server/src/routes/letters.js`
  if you need different limits.
