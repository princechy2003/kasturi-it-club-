#!/usr/bin/env node
/**
 * Schema migration runner.
 *
 *   npm run migrate            apply every pending file in database/migrations/
 *   npm run migrate:status     show what is applied, pending, or drifted
 *   node scripts/migrate.js --baseline
 *                              record the current files as applied WITHOUT
 *                              running them — for a database that already has
 *                              them (e.g. one maintained through phpMyAdmin)
 *
 * Rules this enforces:
 *  - Every migration runs at most once: applied files are recorded in
 *    `schema_migrations` and skipped afterwards.
 *  - A file that changed after it was applied is an error, not a silent
 *    re-run — its checksum no longer matches what is recorded.
 *  - Files are applied in filename order, so name them `phaseNN_...` or
 *    `NNNN_...` and keep the zero padding consistent.
 *
 * `database/sql.sql` is the base schema and is intentionally NOT a migration:
 * run it once for a new database, then let this runner own every change after
 * that. For an existing database, run `--baseline` once.
 *
 * No dependencies beyond mysql2, which the server already has.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrationsDir = path.resolve(serverRoot, '../database/migrations');
const TABLE = 'schema_migrations';

const args = process.argv.slice(2);
const SHOW_STATUS = args.includes('--status');
const BASELINE = args.includes('--baseline');
const HELP = args.includes('--help') || args.includes('-h');

function usage() {
  console.log(`Usage: node scripts/migrate.js [--status | --baseline]

  (no flag)   apply pending migrations from database/migrations/
  --status    list applied and pending files without changing anything
  --baseline  record current files as applied without running them
  --help      show this message`);
}

function checksum(sql) {
  return crypto.createHash('sha256').update(sql, 'utf8').digest('hex');
}

function migrationFiles() {
  if (!fs.existsSync(migrationsDir)) return [];
  return fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
}

function connect() {
  const missing = ['DB_NAME', 'DB_USER'].filter((k) => !process.env[k]);
  if (missing.length) {
    throw new Error(`${missing.join(' and ')} not set. Copy server/.env.example to server/.env first.`);
  }
  return mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME,
    // One file may contain several statements; this lets a migration be sent
    // as a single batch instead of being split on ';' (which breaks on
    // semicolons inside strings, comments and triggers).
    multipleStatements: true,
    dateStrings: true,
  });
}

async function ensureTable(conn) {
  await conn.query(`CREATE TABLE IF NOT EXISTS ${TABLE} (
    filename VARCHAR(255) NOT NULL PRIMARY KEY,
    checksum CHAR(64) NOT NULL,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    execution_ms INT NOT NULL DEFAULT 0,
    baseline TINYINT(1) NOT NULL DEFAULT 0
  )`);
}

async function appliedMap(conn) {
  const [rows] = await conn.query(`SELECT filename, checksum FROM ${TABLE}`);
  return new Map(rows.map((r) => [r.filename, r.checksum]));
}

async function main() {
  if (HELP) return usage();

  const files = migrationFiles();
  if (!files.length) {
    console.log(`No .sql files found in ${migrationsDir}`);
    return;
  }

  const conn = await connect();
  try {
    await ensureTable(conn);
    const applied = await appliedMap(conn);

    if (SHOW_STATUS) {
      console.log(`Migrations in ${migrationsDir}:\n`);
      for (const file of files) {
        const recorded = applied.get(file);
        if (!recorded) {
          console.log(`  pending   ${file}`);
          continue;
        }
        const drift = recorded !== checksum(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
        console.log(`  applied   ${file}${drift ? '   !! file changed since it was applied' : ''}`);
      }
      if (applied.size > files.length) {
        console.log(`\n  ${applied.size - files.length} recorded migration(s) no longer present on disk.`);
      }
      return;
    }

    if (BASELINE) {
      let marked = 0;
      for (const file of files) {
        if (applied.has(file)) continue;
        const sum = checksum(fs.readFileSync(path.join(migrationsDir, file), 'utf8'));
        await conn.query(`INSERT INTO ${TABLE} (filename, checksum, baseline) VALUES (?, ?, 1)`, [file, sum]);
        marked += 1;
      }
      console.log(marked ? `Baselined ${marked} migration(s) without running them.` : 'Nothing to baseline.');
      return;
    }

    let ran = 0;
    for (const file of files) {
      const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
      const sum = checksum(sql);
      const recorded = applied.get(file);

      if (recorded) {
        if (recorded !== sum) {
          throw new Error(
            `${file} was applied earlier but its contents have changed since. ` +
              'Migrations are history: restore the file, or add a new migration instead of editing this one.'
          );
        }
        continue;
      }

      const started = Date.now();
      await conn.query(sql); // multipleStatements: the whole file in one round trip
      const elapsed = Date.now() - started;
      await conn.query(`INSERT INTO ${TABLE} (filename, checksum, execution_ms) VALUES (?, ?, ?)`, [
        file,
        sum,
        elapsed,
      ]);
      ran += 1;
      console.log(`  applied   ${file}  (${elapsed}ms)`);
    }
    console.log(ran ? `\n${ran} migration(s) applied.` : 'Already up to date.');
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(`\nMigration failed: ${err.message}`);
  process.exitCode = 1;
});
