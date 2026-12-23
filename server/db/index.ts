import { Database } from 'bun:sqlite'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import * as schema from './schema'

const DATA_DIR = process.env.JUMBALIAR_DATA_DIR || path.resolve(process.cwd(), 'data')
const DB_PATH = process.env.JUMBALIAR_DB_PATH || path.join(DATA_DIR, 'jumbaliar.db')
export const UPLOADS_DIR = path.join(DATA_DIR, 'uploads')

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null
let _sqlite: Database | null = null

function initSchema(sqlite: Database) {
  sqlite.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      first_name TEXT NOT NULL,
      last_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'editor',
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS invites (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'editor',
      token TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL,
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      used_at INTEGER,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS applications (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT NOT NULL UNIQUE,
      color_hex TEXT NOT NULL DEFAULT '#E85D2A',
      base_url TEXT NOT NULL DEFAULT '',
      allow_insecure_tls INTEGER NOT NULL DEFAULT 0,
      default_headers_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS types (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      description TEXT NOT NULL DEFAULT '',
      schema_json TEXT NOT NULL DEFAULT '[]',
      created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS type_records (
      id TEXT PRIMARY KEY,
      type_id TEXT NOT NULL REFERENCES types(id) ON DELETE CASCADE,
      data_json TEXT NOT NULL,
      created_by TEXT NOT NULL DEFAULT 'system',
      updated_by TEXT NOT NULL DEFAULT 'system',
      version_id TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_type_records_type_id ON type_records(type_id);

    CREATE TABLE IF NOT EXISTS endpoints (
      id TEXT PRIMARY KEY,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      enabled INTEGER NOT NULL DEFAULT 1,
      mode TEXT NOT NULL DEFAULT 'mock',
      proxy_app_id TEXT REFERENCES applications(id) ON DELETE SET NULL,
      proxy_path_rewrite TEXT NOT NULL DEFAULT '',
      type_id TEXT REFERENCES types(id) ON DELETE SET NULL,
      owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      used_by_app_ids_json TEXT NOT NULL DEFAULT '[]',
      validate_payload INTEGER NOT NULL DEFAULT 0,
      mock_auth_json TEXT NOT NULL DEFAULT '{"type":"none"}',
      latency_json TEXT NOT NULL DEFAULT '{"delayMs":0,"jitterMs":0,"failureRate":0,"failureStatus":500}',
      conditionals_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS media_assets (
      id TEXT PRIMARY KEY,
      filename TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      mime_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      width INTEGER,
      height INTEGER,
      uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS traffic_logs (
      id TEXT PRIMARY KEY,
      timestamp INTEGER NOT NULL,
      method TEXT NOT NULL,
      path TEXT NOT NULL,
      mode TEXT NOT NULL,
      endpoint_id TEXT,
      matched_rule TEXT,
      proxy_target TEXT,
      status INTEGER NOT NULL,
      duration_ms INTEGER NOT NULL,
      req_headers_json TEXT NOT NULL DEFAULT '{}',
      req_body_json TEXT,
      res_headers_json TEXT NOT NULL DEFAULT '{}',
      res_body_json TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_traffic_logs_ts ON traffic_logs(timestamp DESC);
  `)

  // Safe additive column migrations for existing local SQLite DBs
  const existingCols = sqlite.query(`PRAGMA table_info(type_records)`).all() as Array<{ name: string }>
  const colNames = new Set(existingCols.map((c) => c.name))
  if (!colNames.has('created_by')) {
    sqlite.exec(`ALTER TABLE type_records ADD COLUMN created_by TEXT NOT NULL DEFAULT 'system'`)
  }
  if (!colNames.has('updated_by')) {
    sqlite.exec(`ALTER TABLE type_records ADD COLUMN updated_by TEXT NOT NULL DEFAULT 'system'`)
  }
  if (!colNames.has('version_id')) {
    sqlite.exec(`ALTER TABLE type_records ADD COLUMN version_id TEXT NOT NULL DEFAULT ''`)
  }
}

export function getDb() {
  if (!_db) {
    mkdirSync(path.dirname(DB_PATH), { recursive: true })
    mkdirSync(UPLOADS_DIR, { recursive: true })
    _sqlite = new Database(DB_PATH, { create: true })
    initSchema(_sqlite)
    _db = drizzle(_sqlite, { schema })
  }
  return _db
}

export function getRawSqlite() {
  getDb()
  return _sqlite!
}

export function resetDbForTests(customPath?: string) {
  if (_sqlite) {
    _sqlite.close()
    _sqlite = null
    _db = null
  }
  const target = customPath || ':memory:'
  if (target !== ':memory:') {
    mkdirSync(path.dirname(target), { recursive: true })
  }
  _sqlite = new Database(target, { create: true })
  initSchema(_sqlite)
  _db = drizzle(_sqlite, { schema })
  return _db
}

export { schema }
