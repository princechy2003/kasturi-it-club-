import dotenv from 'dotenv';
dotenv.config();

import app from './app.js';
import { pool } from './db.js';

// A production server that cannot do its job should not start quietly.
// The two failures this catches are the ones that hurt in real use:
//   - a default or missing JWT_SECRET means anyone can forge a login;
//   - no SMTP means a password reset link is printed into the server log
//     instead of being emailed, which either locks members out or leaks
//     a live reset link to whoever can read the log.
if (process.env.NODE_ENV === 'production') {
  const missing = [];
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'dev-secret-change-me') {
    missing.push('JWT_SECRET (must be a long random string, not the default)');
  }
  if (!process.env.QR_SECRET) missing.push('QR_SECRET');
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER) {
    missing.push('SMTP_HOST and SMTP_USER (password reset emails)');
  }
  if (!process.env.CLIENT_ORIGIN) missing.push('CLIENT_ORIGIN');

  if (missing.length) {
    console.error('Refusing to start: NODE_ENV=production but these are not set:');
    for (const item of missing) console.error(`  - ${item}`);
    console.error('Set them in server/.env (see server/.env.example), then start again.');
    process.exit(1);
  }
}

const PORT = Number(process.env.PORT || 4000);
const HOST = process.env.HOST || '0.0.0.0';
app.listen(PORT, HOST, () => {
  console.log(`Kasturi IT Club Platform API listening on http://${HOST}:${PORT}`);
});

// A registration fee with no amount is a silent trap: every new member
// would owe Rs 0 and the custody chain would move no money. The club
// decides the amount, so this only warns — it never guesses one.
pool
  .query("SELECT default_amount FROM fee_types WHERE name = 'Registration Fee' LIMIT 1")
  .then(([rows]) => {
    if (!rows[0]) {
      console.warn('[setup] No "Registration Fee" fee type exists. Add one in Admin → Fees.');
    } else if (rows[0].default_amount === null || Number(rows[0].default_amount) === 0) {
      console.warn(
        '[setup] Registration Fee has no amount set. New members will owe Rs 0 until you set it in Admin → Fees → Fee Types.'
      );
    }
  })
  .catch(() => {
    /* database not reachable yet — the first real request will report it */
  });
