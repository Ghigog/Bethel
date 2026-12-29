import Database from "better-sqlite3";
import path from "node:path";
import { dataDir } from "./paths";

let db: Database.Database | null = null;

const MIGRATIONS = [
  `CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS events (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL,
     type TEXT NOT NULL,
     course TEXT,
     lesson TEXT,
     xp INTEGER NOT NULL DEFAULT 0,
     meta TEXT
   );
   CREATE INDEX IF NOT EXISTS events_lesson ON events(lesson);
   CREATE TABLE IF NOT EXISTS viva_sessions (
     id TEXT PRIMARY KEY,
     lesson TEXT NOT NULL,
     state TEXT NOT NULL,
     status TEXT NOT NULL,
     created TEXT NOT NULL,
     updated TEXT NOT NULL
   );
   CREATE TABLE IF NOT EXISTS read_progress (lesson TEXT PRIMARY KEY, pct REAL NOT NULL, updated TEXT NOT NULL);`,
  // books a lesson quotes beyond its module's References: those are ticked in the syllabus, these here
  `CREATE TABLE IF NOT EXISTS quoted_books (course TEXT NOT NULL, module INTEGER NOT NULL, book TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (course, module, book));`,
  // tokens used by each request to Claude; place is the lesson, module or course it was made for (see usage.ts)
  `CREATE TABLE IF NOT EXISTS usage (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     ts TEXT NOT NULL,
     place TEXT,
     step TEXT NOT NULL,
     model TEXT NOT NULL,
     input INTEGER NOT NULL,
     cache_read INTEGER NOT NULL,
     cache_write INTEGER NOT NULL,
     output INTEGER NOT NULL
   );
   CREATE INDEX IF NOT EXISTS usage_place ON usage(place);`,
  // active time on each part of a lesson (see times.ts); again = 1 once the lesson is passed. whole = measured from its beginning
  `CREATE TABLE IF NOT EXISTS times (
     lesson TEXT NOT NULL,
     part TEXT NOT NULL,
     again INTEGER NOT NULL,
     kind TEXT NOT NULL,
     title TEXT NOT NULL,
     seconds REAL NOT NULL,
     first TEXT NOT NULL,
     last TEXT NOT NULL,
     PRIMARY KEY (lesson, part, again)
   );
   CREATE TABLE IF NOT EXISTS timed_lessons (lesson TEXT PRIMARY KEY, whole INTEGER NOT NULL);`,
  // problems students report (see reports.ts); slips is the errors that came just before, as JSON
  `CREATE TABLE IF NOT EXISTS reports (
     id INTEGER PRIMARY KEY AUTOINCREMENT,
     at TEXT NOT NULL,
     text TEXT NOT NULL,
     page TEXT NOT NULL,
     view TEXT NOT NULL,
     lesson TEXT,
     place TEXT NOT NULL,
     slips TEXT NOT NULL,
     browser TEXT NOT NULL,
     done INTEGER NOT NULL DEFAULT 0
   );`,
];

export function getDb(): Database.Database {
  if (db) return db;
  db = new Database(path.join(dataDir(), "app.db"));
  db.pragma("journal_mode = WAL");
  db.exec(`CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)`);
  const done = new Set((db.prepare(`SELECT n FROM _migrations`).all() as { n: number }[]).map((r) => r.n));
  MIGRATIONS.forEach((sql, i) => {
    if (done.has(i)) return;
    db!.exec(sql);
    db!.prepare(`INSERT INTO _migrations (n) VALUES (?)`).run(i);
  });
  return db;
}

/** Close and forget the connection (used by tests that swap DATA_DIR). */
export function resetDb() {
  db?.close();
  db = null;
}
