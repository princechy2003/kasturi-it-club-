# CURRENT_ARCHITECTURE.md — Phase 0 Audit

## Stack

```
React (Vite, client/)  ──HTTP (JSON, cookie auth)──▶  Node/Express (server/)  ──mysql2──▶  MySQL (it_core)
```

- **Client**: React 19 + Vite + React Router 7. Plain CSS (no
  Tailwind/component library except `shadcn`-free custom classes).
  Capacitor is wired in for an Android shell build.
- **Server**: Node.js (ESM, `"type": "module"`) + Express 4. `mysql2/promise`
  connection pool, no ORM — raw parameterized SQL throughout.
- **Auth**: JWT in an httpOnly cookie (`itclub_session`), bcrypt password
  hashes compatible with PHP's `password_hash`/`password_verify` (no
  migration needed for existing passwords).
- **File storage**: local disk under `../server-uploads/` (candidate
  photos, profile photos, officer signatures, branding), served via
  `express.static`.

## Directory layout

```
server/src/
  app.js            Express app wiring — all routers mounted here
  index.js          HTTP listener bootstrap
  db.js             mysql2 pool + withTransaction() helper
  middleware/
    auth.js         requireLogin, requireRole, session cookie helpers
    permissions.js  (Phase 1) requirePermission, role→permission cache
    security.js     (Phase 1) rate limiters
  utils/
    helpers.js      profile field metadata, member-ID assignment, lockout check
    kitc.js / adminKitc.js   Club-OS-specific business logic (fee custody chain, etc.)
    audit.js        (Phase 1) logAudit()
    email.js        (Phase 1) sendMail() with SMTP + console-log dev fallback
  routes/
    auth.js, dashboard.js, elections.js, events.js, kitc.js, tasks.js,
    fees.js, announcements.js, surveys.js, evaluate.js, letters.js,
    conduct.js, chat.js, polls.js, notifications.js
    admin/    18 admin-only routers (members, elections, events, fees, …)
    officer/  4 officer-scoped routers (treasury, minutes, registration-fees, directory)

client/src/
  api/client.js     fetch wrapper (credentials: include, JSON in/out)
  context/AuthContext.jsx   member session state
  components/       RequireAuth, RequireStaff route guards; shared UI
  layout/           Layout.jsx (member shell), AdminLayout.jsx (staff shell)
  pages/            member-facing pages
  pages/admin/      staff-facing pages
  native/           Capacitor permission/notification shims (no-op in browser)
```

## Request lifecycle (typical authenticated request)

```
Browser fetch (credentials: include)
   ↓
Express: helmet → cors → cookieParser → json/urlencoded → apiLimiter   [Phase 1 additions in bold below]
   ↓
Route-level requireLogin  → verifies JWT, loads user+profile+roles (+ officer_assistants inherited roles)
   ↓
Route-level requireRole([...]) and/or **requirePermission('resource.action')**
   ↓
Handler (parameterized SQL via pool.query / withTransaction)
   ↓
**logAudit() fire-and-forget for sensitive actions**
   ↓
JSON response
   ↓
Centralized error handler (app.js) — never leaks stack traces to the client
```

## Authorization model (as of Phase 0)

Role-based only: `requireRole(['admin', 'secretary'])` etc., checked
against `req.member.roles` (union of `user_roles` + inherited
`officer_assistants` roles). No resource-level permission table existed;
every access rule was a hardcoded role list at the top of each route
file.

**Phase 1 change**: a parallel `requirePermission('members.edit')` path
now exists (see `middleware/permissions.js`, backed by the new
`permissions`/`role_permissions` tables), but no existing `requireRole`
call site was changed — this audit found zero regressions introduced,
since permission checks were added as new middleware, not substitutions.

## Security posture (Phase 0 findings → Phase 1 response)

| Area | Phase 0 state | Phase 1 change |
|---|---|---|
| Rate limiting | None | `express-rate-limit`: global `/api` limiter + a tighter limiter on `/auth/*` |
| HTTP headers | None (bare Express defaults) | `helmet()` (CORP set to `cross-origin` so `/uploads/*` images keep loading cross-origin) |
| Password reset | Not implemented | `/auth/forgot-password`, `/auth/reset-password`, admin-triggered reset |
| Audit trail | `audit_logs` table existed, unused | Wired into member status/profile/role/delete, login (staff only), password reset events |
| RBAC granularity | Role-list-only | Added `permissions`/`role_permissions`, `requirePermission()` |
| Account lockout | 5 attempts → 10 min lock (per-account) | Unchanged; now complemented by per-endpoint rate limiting (network-level) |
| Input validation | Manual per-route checks | Unchanged in this pass — flagged for a follow-up pass per route |
| CORS | `cors()` with explicit `CLIENT_ORIGIN` + credentials | Unchanged, already correct |
| Cookies | httpOnly, `sameSite: lax`, `secure` in production | Unchanged, already correct |

## Election isolation

See `ELECTION_ARCHITECTURE.md` — the election subsystem is intentionally
left as-is per the implementation plan ("do not rebuild the election
system during initial Club OS development").
