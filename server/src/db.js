import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const useSqlite = process.env.DB_DRIVER === 'sqlite' || !!process.env.DATA_DIR;

let pool;
let withTransaction;

if (useSqlite) {
  const Database = (await import('better-sqlite3')).default;
  const DATA_DIR = process.env.DATA_DIR || path.resolve(process.cwd(), 'data');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const DB_FILE = path.join(DATA_DIR, 'kasturi.db');
  const db = new Database(DB_FILE);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = OFF');

  const hasUsers = db.prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND name='users'").get().c;
  if (!hasUsers) {
    const candidates = [
      path.resolve(process.cwd(), '..', 'database', 'sqlite.sql'),
      path.resolve(process.cwd(), 'database', 'sqlite.sql'),
      path.resolve(process.cwd(), '..', '..', 'database', 'sqlite.sql'),
    ];
    const schemaPath = candidates.find((p) => fs.existsSync(p));
    if (schemaPath) {
      db.exec(fs.readFileSync(schemaPath, 'utf8'));
      console.log('[db] Loaded SQLite schema from', schemaPath);
    } else {
      console.warn('[db] No schema file found; database will be empty.');
    }
  }

  // Columns added after the first SQLite databases were created. ALTER TABLE
  // keeps an existing file up to date without a manual migration.
  try {
    const hasClubSettings = db
      .prepare("SELECT count(*) AS c FROM sqlite_master WHERE type='table' AND name='club_settings'")
      .get().c;
    if (hasClubSettings) {
      const existing = new Set(db.prepare('PRAGMA table_info(club_settings)').all().map((c) => c.name));
      const additions = {
        maintenance_mode: 'INTEGER NOT NULL DEFAULT 0',
        maintenance_title: 'TEXT NULL',
        maintenance_message: 'TEXT NULL',
        preview_code: 'TEXT NULL',
      };
      for (const [name, definition] of Object.entries(additions)) {
        if (!existing.has(name)) db.exec(`ALTER TABLE club_settings ADD COLUMN ${name} ${definition}`);
      }
    }
  } catch (err) {
    console.warn('[db] Could not check club_settings columns:', err.message);
  }

  function isWrite(sql) {
    return /^\s*(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|PRAGMA)\b/i.test(sql);
  }
  function runQuery(sql, params = []) {
    const stmt = db.prepare(sql);
    const args = Array.isArray(params) ? params : [params];
    if (isWrite(sql)) {
      const info = stmt.run(...args);
      return { insertId: Number(info.lastInsertRowid), affectedRows: info.changes };
    }
    return stmt.all(...args);
  }

  pool = {
    async query(sql, params) {
      const result = runQuery(sql, params);
      if (Array.isArray(result)) return [result, []];
      return [result, []];
    },
    async getConnection() {
      return {
        async query(sql, params) {
          const result = runQuery(sql, params);
          if (Array.isArray(result)) return [result, []];
          return [result, []];
        },
        async beginTransaction() { db.exec('BEGIN'); },
        async commit() { db.exec('COMMIT'); },
        async rollback() { db.exec('ROLLBACK'); },
        release() {},
      };
    },
  };
  withTransaction = async (fn) => {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try { await conn.rollback(); } catch { /* ignore */ }
      throw err;
    } finally {
      conn.release();
    }
  };
  console.log('[db] Using SQLite at', DB_FILE);
} else {
  const mysql = await import('mysql2/promise');
  const p = mysql.createPool({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASS || '',
    database: process.env.DB_NAME || 'it_core',
    waitForConnections: true,
    connectionLimit: 10,
    namedPlaceholders: false,
    dateStrings: true,
  });
  pool = p;
  try {
    const [colRows] = await p.query('SHOW COLUMNS FROM club_settings');
    const existing = new Set(colRows.map((c) => c.Field));
    const additions = {
      maintenance_mode: 'TINYINT(1) NOT NULL DEFAULT 0',
      maintenance_title: 'VARCHAR(150) NULL',
      maintenance_message: 'TEXT NULL',
      preview_code: 'VARCHAR(50) NULL',
    };
    for (const [name, definition] of Object.entries(additions)) {
      if (!existing.has(name)) await p.query(`ALTER TABLE club_settings ADD COLUMN ${name} ${definition}`);
    }
  } catch {
    /* table not created yet — nothing to update */
  }
  withTransaction = async (fn) => {
    const conn = await p.getConnection();
    try {
      await conn.beginTransaction();
      const result = await fn(conn);
      await conn.commit();
      return result;
    } catch (err) {
      try { await conn.rollback(); } catch { /* ignore */ }
      throw err;
    } finally {
      conn.release();
    }
  };
  console.log('[db] Using MySQL at', process.env.DB_HOST || 'localhost');
}

export { pool, withTransaction };
export default pool;