# STATUS.md — what is actually in this build

Single source of truth for module status. If any other document disagrees
with this table, **this table wins** — the phase documents in `docs/` are
historical build records, not current descriptions.

Last verified: **2026-12-09**, after Phase A of `docs/PLAN-v2.md` (tag
`baseline-2026-12` marks the pre-Phase-0 state).

**Status values**

| Value | Meaning |
|---|---|
| **LIVE** | Reachable in the UI, wired to a mounted API route. |
| **HIDDEN** | Code and data exist, but the UI is switched off behind a flag. |
| **DEFERRED** | Not built; planned for a later phase. No code, no tables. |
| **MISSING** | Documented elsewhere as existing, but absent from this repository. |

> **HIDDEN is currently used by nothing.** No feature flag exists yet; the
> "Scheduled to hide" notes are the Phase 3 plan, not the present state. Do
> not mark something HIDDEN until its UI is actually off.

---

## Member-facing modules

| Module | Route | Status | Notes |
|---|---|---|---|
| Login / logout / session | `/login` | LIVE | JWT in httpOnly cookie; 5-attempt lockout |
| Registration + approval | `/register` | LIVE | Creates pending user + registration fee |
| Forgot / reset password | `/forgot-password` | LIVE | Emails only if `SMTP_*` set, otherwise logs to console |
| Dashboard | `/` | LIVE | |
| Elections — browse, vote, candidacy | `/elections` | LIVE | Anonymous ballots — never add a voter column |
| Evaluations (teacher/principal scoring) | `/evaluate` | LIVE | Scheduled to hide in Phase 3 |
| Events — RSVP, waitlist, QR check-in, feedback | `/events` | LIVE | Strongest existing module |
| Points | `/points` | LIVE | |
| Rank / progress | `/rank` | LIVE | |
| Badges | `/badges` | LIVE | |
| Skills | `/skills` | LIVE | Visible only to the member who owns them |
| Subgroup roster + meeting link | `/subgroup` | LIVE | Permanent org unit |
| Teams (temporary project teams) | `/teams` | LIVE | Second org model — scheduled to hide in Phase 3 |
| Tasks | `/tasks` | LIVE | |
| Membership (types, renewals, grace) | `/membership` | LIVE | Status only refreshes when an admin clicks "Recalculate" |
| Fees ledger (member view) | `/fees` | LIVE | |
| My profile / change password | `/profile` | LIVE | |
| Announcements | `/announcements` | LIVE | |
| Suggestions box | `/suggestions` | LIVE | Private inbox; member never sees a reply |
| Surveys | `/surveys` | LIVE | |
| Polls | `/polls` | LIVE | Buried in the drawer menu |
| Notifications | `/notifications/summary` | LIVE | **Partial** — announcements unread count only. Polled every 60s, only while the tab is visible, and refreshed when it comes back into view. The count is a `COUNT(*)` in the database, not a full list filtered in JavaScript |
| Letters (draft / finalise) | `/letters` | LIVE | Scheduled to hide in Phase 3 |
| Officer signatures | `/signatures` | LIVE | Scheduled to hide in Phase 3 |
| **Chat** | — | **MISSING** | No route, no page, no tables. Removed from scope 2026-12-07; community and group channels are planned for after launch |

## Staff modules (`/admin`)

| Module | Route | Status | Notes |
|---|---|---|---|
| Dashboard | `/admin` | LIVE | |
| Members | `/admin/members` | LIVE | Admin only (Secretary read-only) |
| Membership admin | `/admin/membership` | LIVE | |
| Subgroups | `/admin/subgroups` | LIVE | |
| Teams admin | `/teams` (member UI) | LIVE | No dedicated admin screen |
| Elections | `/admin/elections` | LIVE | |
| Evaluations | `/admin/evaluations` | LIVE | Scheduled to hide in Phase 3 |
| Events | `/admin/events` | LIVE | Categories, approval, report modal |
| Announcements | `/admin/announcements` | LIVE | |
| Suggestions inbox | `/admin/suggestions` | LIVE | |
| Points / Ranks / Badges / Skills | `/admin/*` | LIVE | Four screens for one question — merge planned |
| Fees | `/admin/fees` | LIVE | |
| Registration fees (custody chain) | `/admin/registration-fees` | LIVE | Auto-activates member on `paid`/`waived` |
| Treasury (expenses) | `/admin/treasury` | LIVE | |
| Meeting minutes | `/admin/minutes` | LIVE | |
| Surveys | `/admin/surveys` | LIVE | |
| Officers + co-leaders + Acting President | `/admin/officers` | LIVE | Delegation engine scheduled to hide in Phase 3 |
| Profile lists | `/admin/profile-options` | LIVE | Setup-time config; scheduled to hide |
| Club settings | `/admin/settings` | LIVE | |
| Audit logs (viewer) | `/admin/audit-logs` | LIVE | Logging covers logins, members, events, teams, membership, officers, **registration fees (collect/accept/force-paid), expenses, meeting minutes and election create/edit/status/delete**. Viewer scheduled to hide in Phase 3 |

## Platform / infrastructure

| Item | Status | Notes |
|---|---|---|
| Permission layer (`requirePermission`) | **DEFERRED** | Tables + middleware exist, but no route uses them; all routes use `requireRole` |
| Migration ledger (`schema_migrations`) | LIVE | Runner at `server/scripts/migrate.js` (`npm run migrate`, `npm run migrate:status`, `--baseline` for an existing database). Records filename + SHA-256 so an edited-after-apply file is an error, not a silent re-run. Phases 16–18 are still standalone files, now tracked by it |
| Automated tests | LIVE | `npm test` (Vitest, `server/test/`), 24 tests. **Scope is deliberately narrow:** fee custody chain + ballot atomicity only. Nothing else is covered yet |
| CI (lint + test on push) | LIVE | `.github/workflows/ci.yml` — server `npm ci` + `npm test`, client `npm ci` + `build` + `lint` |
| Backups | LIVE | `npm run backup` (`server/scripts/backup.js`): `mysqldump` snapshot, keeps the newest 14, refuses to keep a dump under 1 KB. A restore into a scratch database was tested 2026-12-09. **Nothing schedules it yet** — add a cron or cPanel job |
| Session cache | LIVE | `loadMember` (3 queries) is cached in memory for 30s per member. Invalidated on: password change or reset, member status change, role change, profile edit, delete, officer holder change (clears all, because the previous holder loses the role too), delegation create/revoke, membership assign/renew/recalculate, subgroup add/remove, points award/void, rank approve, rank sync for all, auto-activation on fee payment, and marking announcements as seen. Cuts the cost of every authenticated request, including the badge poll |
| Session revocation | LIVE | `users.token_version`. A password change, a self-service reset, or an admin-forced reset bumps it, which ends every other session. The device that made the change gets a fresh cookie |
| Production startup guard | LIVE | `server/src/index.js` refuses to start with `NODE_ENV=production` when `JWT_SECRET` is missing or default, or `QR_SECRET`, `SMTP_HOST`/`SMTP_USER`, or `CLIENT_ORIGIN` is unset |
| `.env.example` | LIVE | Added 2026-12-07 |
| Root `.gitignore` | LIVE | Added 2026-12-07 |
| Remote push notifications | **DEFERRED** | `@capacitor/push-notifications` removed 2026-12-07 (never wired to a server); re-add the plugin together with a server-side sender |
| Android APK build | **DEFERRED** | Capacitor configured; no `android/` project generated |
| Activity feed | **DEFERRED** | Phase 4 |
| Notification feed (tappable inbox) | **DEFERRED** | Phase 4 — today it is one unread number |
| Projects / milestones | **DEFERRED** | Explicitly deferred out of Phase 3 |
| Chat — community + group channels | **DEFERRED** | Post-launch; see decision note below |

---

## Decisions recorded

**2026-12-07 — Chat removed from scope.** The module was documented in
`README.md` and `docs/MIGRATION.md` but never existed in the repository.
All claims have been removed. Chat returns after launch, scoped to a
**community channel** and **group channels** — not DMs, not custom groups,
not websockets, for the first version.

**2026-12-09 — Phase A of PLAN-v2.** Backups, CI, session revocation,
audit coverage for money and elections, a production startup guard, and an
idempotent demo seed. Admin list paging (A6) is **not** done yet.

**2026-12-09 — The registration fee has no default amount.** The club sets
its own amount in Admin → Fees → Fee Types. The server prints a warning at
startup and the Registration Fees page shows a banner until it is set, so
a new member never quietly owes Rs 0.

**2026-12-07 — Dead dependencies removed.** `axios` (the client uses the
`fetch` wrapper in `client/src/api/client.js`; axios was imported nowhere)
and `@capacitor/push-notifications` (remote push was never wired to a
server, so it only asked for a permission it could not use). Local
notifications remain.

---

## How to keep this file honest

Update the relevant row in the same pull request that changes a module. A
module moves to **LIVE** only when it is reachable in the UI *and* its API
route is mounted in `server/src/app.js`. A module is **HIDDEN** only when a
flag actually turns its UI off.
