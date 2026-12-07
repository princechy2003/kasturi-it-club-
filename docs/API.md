# API.md — Phase 0 Audit

Base path: `/api`. All authenticated routes expect the `itclub_session`
httpOnly cookie (`credentials: 'include'` on the client). Unless noted,
responses are JSON; errors are `{ error: "message" }` with a 4xx/5xx status.

## Auth — `/api/auth`

| Method | Path | Auth | Notes |
|---|---|---|---|
| POST | `/register` | none | rate-limited (Phase 1); creates `pending` user + registration fee |
| POST | `/login` | none | rate-limited (Phase 1); 5-attempt/10-min lockout |
| POST | `/logout` | any | clears session cookie |
| GET | `/me` | login | current member + roles |
| GET | `/profile-options/:listType` | none | dropdown choices for registration |
| GET | `/profile-fields` | none | profile field metadata |
| PUT | `/profile` | login | update own profile (+ optional photo) |
| POST | `/profile/photo` | login | replace profile photo |
| PUT | `/profile/password` | login | change own password |
| GET | `/profile/attendance` | login | own event check-in history |
| POST | `/forgot-password` | none | **Phase 1.** Sends/logs a reset link; always returns a generic message |
| POST | `/reset-password` | none | **Phase 1.** Consumes a reset token, sets new password |

## Member-facing modules

| Router | Base path | Highlights |
|---|---|---|
| `dashboard.js` | `/api/dashboard` | summary widgets |
| `elections.js` | `/api/elections` | browse, self-nominate, anonymous ballot/vote |
| `events.js` | `/api/events` | browse, RSVP |
| `kitc.js` | `/api/kitc` | skills, subgroup roster + meeting link, points, rank, badges |
| `tasks.js` | `/api/tasks` | view assigned tasks; officers/leaders can create |
| `fees.js` | `/api/fees` | view-only ledger |
| `announcements.js` | `/api/announcements` | list + suggestions inbox |
| `surveys.js` | `/api/surveys` | list, fill out |
| `evaluate.js` | `/api/evaluate` | teacher/principal scoring flow (`requireEvaluator`) |
| `letters.js` | `/api/letters` | Secretary/President/Admin letter drafting/signing |
| `conduct.js` | `/api/conduct` | code of conduct text (GET public, PUT admin/president) |
| `polls.js` | `/api/polls` | lightweight non-anonymous polls |
| `notifications.js` | `/api/notifications` | unread-count summary (announcements only) |

**No chat API exists.** An `/api/chat` router was described in earlier
versions of this document; there is no `routes/chat.js` and nothing is
mounted at `/api/chat`. See `docs/STATUS.md`.

## Admin — `/api/admin/*` (staff-role-gated per router)

`dashboard`, `members`, `officers`, `elections`, `events`,
`announcements`, `suggestions`, `badges`, `ranks`, `points`, `skills`,
`subgroups`, `fees`, `surveys`, `evaluations`, `profile-options`,
`settings`, and **`audit-logs`** (Phase 1, admin-only, paginated,
filterable by action/entity_type/user_id).

Key `members` endpoints (all admin, except read access also granted to
`secretary`):
- `GET /` list/search/filter
- `GET /roles` (admin only)
- `GET /:id` full profile
- `PUT /:id/status` — secretary limited to pending→active, fee-gated; admin unrestricted
- `PUT /:id/profile` (admin only)
- `PUT /:id/roles` (admin only) — admin role grant auto-activates + waives registration fee
- `DELETE /:id` (admin only)
- `POST /:id/reset-password` (admin only) — **Phase 1.** Admin-triggered password reset

## Officer — `/api/officer/*`

`treasury`, `minutes`, `registration-fees` (collect→accept custody
chain), `directory` (lightweight member picker any staff role can read
— fixes a Phase-0-era bug where several officer pages depended on the
secretary/admin-only `/admin/members` endpoint and silently 403'd for
other officers).

## Elections detail (`/api/elections`, `/api/admin/elections`)

Member-facing: list open/closed elections, check/apply for open-position
candidacy, fetch an anonymous ballot, cast a vote (one-shot, flips
`election_voters.has_voted`, no voter-identity column touched).

Admin-facing: full CRUD on elections/positions/candidates, candidate
review workflow, per-candidate statements, voter-roll initialization,
and a combined results endpoint (vote tally + weighted teacher/principal
evaluation scores).

## Conventions

- All mutating routes use parameterized queries (`pool.query(sql, params)`)
  or `withTransaction()` for multi-step writes — no string-concatenated SQL found in this audit.
- File uploads: `multer`, disk storage, 3MB cap, `jpeg|png|webp` only
  (`auth.js`, `letters.js`).
- Every router that needs a session begins with `requireLogin` (and, for
  staff routers, `requireRole([...])` applied at the router level via
  `router.use(...)`).
- **Phase 1**: `/api/*` now sits behind a global rate limiter; `/api/auth/*`
  sits behind a tighter one. Sensitive admin mutations now also call
  `logAudit()` (see `utils/audit.js`) — this appears inline in the route,
  not as a blanket middleware, so it can capture before/after details.
