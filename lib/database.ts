import path from "path";
import { appConfig } from "@/lib/app-config";
import type DatabaseType from "better-sqlite3";

const dataDir = path.join(process.cwd(), "data");
const dbPath = appConfig.dbPath || path.join(dataDir, "learning-bridge.db");

let database: DatabaseType.Database | null = null;

function initializeSchema(db: DatabaseType.Database) {
  db.pragma("journal_mode = WAL");

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS learner_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      child_theme TEXT NOT NULL,
      last_role TEXT NOT NULL,
      active_lesson_id TEXT NOT NULL,
      last_updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      profile_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      completed_step_indexes TEXT NOT NULL,
      last_step_index INTEGER NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (profile_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS conversation_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS progress_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id TEXT NOT NULL,
      type TEXT NOT NULL,
      role TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      step_title TEXT NOT NULL,
      note TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      role TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_login_at TEXT
    );

    CREATE TABLE IF NOT EXISTS user_profile_access (
      user_id TEXT NOT NULL,
      profile_id TEXT NOT NULL,
      PRIMARY KEY (user_id, profile_id)
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
  `);
}

export function getDb() {
  if (database) {
    return database;
  }

  const Database = require("better-sqlite3") as typeof import("better-sqlite3");
  database = new Database(dbPath);
  initializeSchema(database);
  return database;
}

export { dbPath };
