/**
 * db.js – sql.js database wrapper with a better-sqlite3-compatible API.
 *
 * sql.js is synchronous once initialised; only the initialisation step is async.
 * We export a promise (dbReady) that resolves to the wrapped db object so that
 * server.js can await it before starting the HTTP server.
 *
 * The wrapper provides:
 *   db.prepare(sql)  → statement object with .get(...params), .all(...params), .run(...params)
 *   db.exec(sql)     → execute DDL / multi-statement SQL (no params)
 *   db.run(sql, params) → execute a single statement with positional params
 *   db.transaction(fn) → run fn inside a BEGIN/COMMIT block; returns its result
 */

const initSqlJs = require('sql.js');

// ── helpers ───────────────────────────────────────────────────────────────────

/**
 * Convert sql.js exec() result (array of {columns, values}) to an array of
 * plain row objects.  Returns [] when there are no rows.
 */
function toRows(results) {
  if (!results || results.length === 0) return [];
  const { columns, values } = results[0];
  return values.map((row) => {
    const obj = {};
    columns.forEach((col, i) => { obj[col] = row[i]; });
    return obj;
  });
}

/**
 * Flatten named parameters (@name) or positional (?) into a positional array
 * that sql.js understands.
 *
 * sql.js accepts:
 *   positional  – plain array  [val, val, …]
 *   named       – object       { $name: val, … }  ($ prefix required)
 *
 * better-sqlite3 supported:
 *   positional  – spread args  stmt.run(a, b, c)
 *   named       – plain object { name: val }   (no $ prefix)
 *
 * We handle all three calling conventions here.
 */
function normaliseParams(sql, args) {
  if (args.length === 0) return { sql, params: [] };

  // Single plain object with no $ prefix → named params for sql.js
  if (args.length === 1 && args[0] !== null && typeof args[0] === 'object' && !Array.isArray(args[0])) {
    const obj = args[0];
    // sql.js needs $ prefix for named params
    const named = {};
    for (const key of Object.keys(obj)) {
      named[key.startsWith('$') ? key : `$${key}`] = obj[key];
    }
    return { sql, params: named };
  }

  // Already an array passed as first arg (our internal usage)
  if (args.length === 1 && Array.isArray(args[0])) {
    return { sql, params: args[0] };
  }

  // Multiple positional args spread out
  return { sql, params: args };
}

// ── wrapper factory ───────────────────────────────────────────────────────────

function wrapDatabase(sqlJsDb) {
  /**
   * Execute DDL or multi-statement SQL (no parameters).
   */
  function exec(sql) {
    sqlJsDb.run(sql);
  }

  /**
   * Run a single statement with optional positional parameters.
   * Returns { lastInsertRowid, changes }.
   */
  function run(sql, params = []) {
    sqlJsDb.run(sql, params);
    const lastInsertRowid = sqlJsDb.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] ?? null;
    const changes = sqlJsDb.exec('SELECT changes() AS n')[0]?.values[0][0] ?? 0;
    return { lastInsertRowid, changes };
  }

  /**
   * Prepare a statement – returns an object with .get(), .all(), .run().
   */
  function prepare(sql) {
    return {
      /**
       * Execute and return the first row (or undefined).
       * Args can be: spread positional, single array, or single named object.
       */
      get(...args) {
        const { sql: s, params } = normaliseParams(sql, args);
        const results = sqlJsDb.exec(s, params);
        const rows = toRows(results);
        return rows.length > 0 ? rows[0] : undefined;
      },

      /**
       * Execute and return all rows as an array of objects.
       */
      all(...args) {
        const { sql: s, params } = normaliseParams(sql, args);
        const results = sqlJsDb.exec(s, params);
        return toRows(results);
      },

      /**
       * Execute a write statement and return { lastInsertRowid, changes }.
       */
      run(...args) {
        const { sql: s, params } = normaliseParams(sql, args);
        sqlJsDb.run(s, params);
        const lastInsertRowid = sqlJsDb.exec('SELECT last_insert_rowid() AS id')[0]?.values[0][0] ?? null;
        const changes = sqlJsDb.exec('SELECT changes() AS n')[0]?.values[0][0] ?? 0;
        return { lastInsertRowid, changes };
      },
    };
  }

  /**
   * Transaction helper.  Wraps fn() in BEGIN / COMMIT, ROLLBACK on error.
   * Returns whatever fn() returns.
   */
  function transaction(fn) {
    return function (...args) {
      sqlJsDb.run('BEGIN');
      try {
        const result = fn(...args);
        sqlJsDb.run('COMMIT');
        return result;
      } catch (err) {
        sqlJsDb.run('ROLLBACK');
        throw err;
      }
    };
  }

  // Expose a no-op pragma (better-sqlite3 compat shim – sql.js ignores WAL)
  function pragma() {}

  return { exec, run, prepare, transaction, pragma, _raw: sqlJsDb };
}

// ── initialise and export ─────────────────────────────────────────────────────

const dbReady = initSqlJs().then((SQL) => {
  const sqlJsDb = new SQL.Database();

  // Enable foreign keys (sql.js supports this pragma via run())
  sqlJsDb.run('PRAGMA foreign_keys = ON');

  const db = wrapDatabase(sqlJsDb);

  // ── Schema ──────────────────────────────────────────────────────────────────
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      name          TEXT    NOT NULL,
      email         TEXT    UNIQUE NOT NULL,
      password_hash TEXT    NOT NULL,
      role          TEXT    NOT NULL CHECK(role IN ('patient','doctor','admin')),
      phone         TEXT,
      dob           TEXT,
      created_at    DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at    DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS doctors (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id       INTEGER NOT NULL UNIQUE,
      specialty     TEXT    NOT NULL,
      rating        REAL    DEFAULT 5.0,
      reviews_count INTEGER DEFAULT 0,
      is_available  INTEGER DEFAULT 1,
      wait_time     TEXT    DEFAULT '< 5 min',
      fee           INTEGER DEFAULT 50,
      avatar        TEXT    NOT NULL,
      color         TEXT    DEFAULT 'bg-blue-500',
      bio           TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS appointments (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id   INTEGER NOT NULL,
      doctor_id    INTEGER NOT NULL,
      scheduled_at DATETIME NOT NULL,
      reason       TEXT,
      status       TEXT DEFAULT 'scheduled' CHECK(status IN ('scheduled','in_progress','completed','cancelled')),
      notes        TEXT,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES users(id)   ON DELETE CASCADE,
      FOREIGN KEY (doctor_id)  REFERENCES doctors(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS consultations (
      id               INTEGER PRIMARY KEY AUTOINCREMENT,
      appointment_id   INTEGER,
      patient_id       INTEGER NOT NULL,
      doctor_id        INTEGER NOT NULL,
      started_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at         DATETIME,
      duration_seconds INTEGER,
      status           TEXT DEFAULT 'active' CHECK(status IN ('active','completed')),
      doctor_notes     TEXT,
      FOREIGN KEY (appointment_id) REFERENCES appointments(id),
      FOREIGN KEY (patient_id)     REFERENCES users(id),
      FOREIGN KEY (doctor_id)      REFERENCES doctors(id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      consultation_id INTEGER NOT NULL,
      sender_id       INTEGER NOT NULL,
      content         TEXT    NOT NULL,
      sent_at         DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consultation_id) REFERENCES consultations(id) ON DELETE CASCADE,
      FOREIGN KEY (sender_id)       REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS prescriptions (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      consultation_id INTEGER,
      patient_id      INTEGER NOT NULL,
      doctor_id       INTEGER NOT NULL,
      medication      TEXT    NOT NULL,
      dosage          TEXT    NOT NULL,
      frequency       TEXT    NOT NULL,
      duration        TEXT    NOT NULL,
      instructions    TEXT,
      issued_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (consultation_id) REFERENCES consultations(id),
      FOREIGN KEY (patient_id)      REFERENCES users(id),
      FOREIGN KEY (doctor_id)       REFERENCES doctors(id)
    );

    CREATE TABLE IF NOT EXISTS medical_records (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      patient_id   INTEGER NOT NULL,
      doctor_id    INTEGER,
      record_type  TEXT    NOT NULL,
      title        TEXT    NOT NULL,
      content      TEXT,
      created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (patient_id) REFERENCES users(id),
      FOREIGN KEY (doctor_id)  REFERENCES users(id)
    );
  `);

  return db;
});

module.exports = dbReady;
