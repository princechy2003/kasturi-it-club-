#!/usr/bin/env node
/**
 * Database backup.
 *
 * Runs mysqldump against the database in server/.env, writes a
 * timestamped .sql file, and deletes old copies so the folder does not
 * grow forever.
 *
 * Usage:
 *   npm run backup                 # keep the last 14 files
 *   npm run backup -- --keep 30    # keep the last 30
 *   npm run backup -- --dir D:/backups
 *
 * If mysqldump is not on PATH (common on Windows with XAMPP), point at
 * it once:
 *   MYSQLDUMP_BIN="C:/xampp/mysql/bin/mysqldump.exe" npm run backup
 *
 * Restore (test this at least once, on a scratch database):
 *   mysql -u USER -p SCRATCH_DB < backups/it_core-2026-12-09.sql
 */
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);
function argValue(name, fallback) {
  const i = args.indexOf(name);
  return i !== -1 && args[i + 1] ? args[i + 1] : fallback;
}

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Usage: node scripts/backup.js [--keep N] [--dir PATH]

  --keep N     how many backup files to keep (default 14)
  --dir PATH   where to write them (default ../backups)

Environment: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASS from server/.env,
and MYSQLDUMP_BIN if mysqldump is not on PATH.`);
  process.exit(0);
}

const DB_NAME = process.env.DB_NAME;
const DB_USER = process.env.DB_USER;
if (!DB_NAME || !DB_USER) {
  console.error('Backup failed: DB_NAME and DB_USER not set. Copy server/.env.example to server/.env first.');
  process.exit(1);
}

const keep = Math.max(1, Number(argValue('--keep', '14')) || 14);
const outDir = path.resolve(process.cwd(), argValue('--dir', '../backups'));
const dumpBin = process.env.MYSQLDUMP_BIN || 'mysqldump';

const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const fileName = `${DB_NAME}-${stamp}.sql`;
const filePath = path.join(outDir, fileName);

await fs.mkdir(outDir, { recursive: true });

const dumpArgs = [
  '--host', process.env.DB_HOST || 'localhost',
  '--port', String(process.env.DB_PORT || 3306),
  '--user', DB_USER,
  '--single-transaction', // consistent snapshot without locking the tables
  '--routines',
  '--events',
  '--default-character-set=utf8mb4',
  DB_NAME,
];

console.log(`Backing up ${DB_NAME} to ${filePath} …`);

const child = spawn(dumpBin, dumpArgs, {
  env: { ...process.env, MYSQL_PWD: process.env.DB_PASS || '' }, // keeps the password out of the process list
  windowsHide: true,
});

const out = createWriteStream(filePath);
let stderr = '';

child.stdout.pipe(out);
child.stderr.on('data', (chunk) => {
  stderr += chunk.toString();
});

child.on('error', async (err) => {
  out.close();
  await fs.rm(filePath, { force: true });
  if (err.code === 'ENOENT') {
    console.error(`Backup failed: could not find "${dumpBin}".`);
    console.error('Set MYSQLDUMP_BIN to the full path of mysqldump, for example:');
    console.error('  MYSQLDUMP_BIN="C:/xampp/mysql/bin/mysqldump.exe" npm run backup');
  } else {
    console.error('Backup failed:', err.message);
  }
  process.exit(1);
});

child.on('close', async (code) => {
  out.end();
  if (code !== 0) {
    await fs.rm(filePath, { force: true });
    console.error(`Backup failed (mysqldump exit ${code}).`);
    if (stderr.trim()) console.error(stderr.trim());
    process.exit(1);
  }

  const { size } = await fs.stat(filePath);
  if (size < 1024) {
    console.error(`Backup failed: ${fileName} is only ${size} bytes, which is not a real dump.`);
    process.exit(1);
  }

  // Keep the newest `keep` files, delete the rest.
  const files = (await fs.readdir(outDir))
    .filter((f) => f.startsWith(`${DB_NAME}-`) && f.endsWith('.sql'))
    .sort()
    .reverse();
  const old = files.slice(keep);
  for (const f of old) await fs.rm(path.join(outDir, f), { force: true });

  console.log(`Backup written: ${fileName} (${(size / 1024).toFixed(0)} KB)`);
  if (old.length) console.log(`Removed ${old.length} old backup(s), keeping the newest ${keep}.`);
});
