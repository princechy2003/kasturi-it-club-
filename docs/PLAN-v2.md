# Platform Plan v2 — one system the club runs on

Status: **plan only, nothing built**. Written 2026-12-09 after the full
test run (see `docs/STATUS.md` for what exists today).

Goal: one platform that replaces the separate tools a club uses — the
WhatsApp notice group, the Excel fee sheet, the Google Form for
registration, the paper attendance list, the letter templates — and that
runs both in a browser and as an Android app.

---

## 1. The app question, answered first

**The database and Node.js do not belong in the APK. They never will.**

The tried APK failed for two separate reasons, and both come from the
same mistake — trying to put the *server* on the phone:

1. **No MySQL in an APK.** Android has no MySQL server. A phone also
   cannot hold the club's live data: two phones would each have their own
   copy and the fee sheet would disagree with itself.
2. **No Node.js in an APK.** Capacitor ships a WebView, not a Node
   runtime. The only "server" inside the app is the bundle of HTML, CSS
   and JavaScript from `npm run build`.

So the right shape is this:

```
Phone app (Capacitor)  ─┐
                        ├──> HTTPS ──> Node + Express ──> MySQL
Browser (same site)    ─┘                (on the host)
```

- The APK is a **thin shell**: it loads the same React build that the
  website serves, and it calls the same API address.
- The phone stores **no data of its own**. It shows what the server
  sends and caches the last screen so the app opens instantly.
- One server, one database, one truth. Web and app always agree.

This design also fixes the specific failure from last time. Today the
client asks for `/api` with a relative path (`client/src/api/client.js`):

```js
const BASE = '/api';
```

In a browser on the club's site, `/api` means "the same server". Inside
an APK there is no club server — `/api` points at `https://localhost`,
which is the app itself, so every call fails. That single line is why
the app looked like "Node is not working". The fix is to point the app
at the real server address:

```js
const BASE = import.meta.env.VITE_API_BASE || '/api';
```

**Decision: build and finish the website first. The APK is the last
phase, because it is only a shell around the finished website.** Building
the app early means building it twice.

---

## 2. What is missing before the club can run on this

These are trust and hygiene items. None of them is a feature the club
will see, but each one can hurt badly at the wrong moment.

| Step | Work | Why |
|---|---|---|
| A1 | Nightly `mysqldump` to a second location, plus one full restore test | Nothing backs up the database today. A bad migration loses fees, votes and points with no way back |
| A2 | Audit logging for fee collected/accepted, expenses, election open/close, officer changes | Cash changes hands between officers. Today the audit table records logins only |
| A3 | CI on every push: `npm ci`, `npm test`, client build and lint | The 24 tests exist but nothing runs them |
| A4 | Fix the setup path: the demo seed crashes on a duplicate `admin`, and the Registration Fee type is `0` | Every fresh install hits both |
| A5 | Revocable session (a token version on the user row) | A 30-day token cannot be cancelled. A lost phone keeps access |
| A6 | Paging on admin lists (members, fees, points, treasury) | Rows past 300–500 vanish with no warning |
| A7 | Refuse to start in production without SMTP | With mail unset, a password reset link is printed in the server log |

---

## 3. What to add so the club uses it for everything

Ordered by how much it replaces an outside tool.

### B1. Notice board as the front door (replaces the WhatsApp notice group)

Today an announcement is a line of text on a page. To replace WhatsApp it
needs to be the first thing a member sees, and it needs to reach them.

- Categories (urgent, event, fee, general) and pinning.
- A pinned notice card at the top of the dashboard, not buried in a menu.
- Attachments: one PDF or image per notice (the letters module already
  does file upload and serving, so the pattern exists).
- "Read by" count for officers, so they know a notice landed.
- Local notification on the phone when a new notice appears while the app
  is open — this works with `@capacitor/local-notifications`, already
  installed. Remote push stays out of scope until the server has an
  email/push sender.

### B2. Forms the club actually runs on (replaces Google Forms)

Surveys exist. They need the two ways a club really uses them:
anonymous mode (for feedback that people will not sign) and one response
per member.

### B3. Records the club must be able to hand over

- **Fee receipt PDF** for each paid fee, using the letters/signature
  machinery that already exists.
- **CSV export** for members, fees, attendance and election turnout.
- **Attendance per member** across events — the number officers are asked
  for at the end of a term, and today nobody can produce it.

### B4. Time savers for officers

- Bulk approve registrations (30 pending members = 30 clicks today).
- Bulk fee "collected" for a registration desk.
- A single recognition page instead of four separate screens
  (points, ranks, badges, skills).

### B5. Events that work at the door

- QR check-in that the app can scan with the camera (the server already
  issues `event_qr_tokens`; the client needs the scan path).
- Add-to-calendar (`.ics`) link on every event.

### B6. One search box

A single search across notices, events, documents and members. A club
site with 60 pages needs this more than any new page.

### B7. Membership that looks after itself

Grace periods and renewals only change when an admin presses
"Recalculate". Compute the status when it is read, or run a nightly job.
A member showing "active" two months after expiry makes the whole system
look wrong.

---

## 4. Communication (after launch)

- **Community channel** only, as already decided — no direct messages, no
  custom groups, no websockets in the first version.
- **Notification feed**: today one unread number for announcements.
  Polls, events and points changes are invisible.
- **Scheduled notices**: write on Sunday, publish on Monday.

---

## 5. Android app, phase by phase

Do this only after phases 2–3 are live on the web.

| Step | Work | Note |
|---|---|---|
| D1 | `VITE_API_BASE` in `client.js`; build with the live HTTPS address | One line plus an env file |
| D2 | CORS: allow the app origins (`https://localhost`, `capacitor://localhost`) | `server/src/app.js` reads one origin today |
| D3 | Decide how the login cookie travels. The cookie is `SameSite=Lax`, which a WebView will not send to another site | Either set `SameSite=None; Secure` when the app is in use, or add Capacitor's `CapacitorHttp` plugin so requests go through the native layer with cookies |
| D4 | `npx cap add android`, app icon, splash screen, app name | `android/` has never been generated. `capacitor.config.js` already has the app id |
| D5 | Build a signed release APK, test on a real phone with real data | First real proof the shell works |
| D6 | Offline shell: cache the last notices and events, queue RSVPs made without signal | Turns a website wrapper into an app that feels native |
| D7 | Play Store internal testing track, then a wider rollout | An APK file sent over WhatsApp is how phones get malware; use the store |

**What the app will not do:** store the club database, run Node, or work
fully offline. The moment it needs fresh data it needs the server.

---

## 6. Order of work

1. **Phase A** (trust and hygiene) — a week of small changes.
2. **Phase B**, in this order: B1 notices → B7 membership → B3 records →
   B4 time savers → B5 events → B6 search → B2 surveys.
3. **Deploy the website for real**, with backups proven and mail working.
4. **Phase D** (app) once the web is stable for a month.
5. **Phase C** (communication) after the club is comfortable with the web.

---

## 7. Decisions still to make

- **Host**: cPanel shared hosting (cheap, but Node support is limited) or
  a small VPS. The plan needs a stable HTTPS domain either way.
- **Domain name** for both the website and the app.
- **Who owns the phone number / store account** for the Play Store.
- **Notice policy**: who may post urgent notices, and how often. A
  channel that pings too much gets muted, and then it is WhatsApp again.

---

## 8. One sentence summary

Finish the website, make it trustworthy (backups, audit, tests, sessions),
turn notices and records into the reasons people open it daily, then wrap
the finished website in a thin Android shell that talks to the same
server — never put the database or Node inside the app.
