import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { config } from '../config.js';

let db: Database.Database | null = null;

export function getDb(): Database.Database {
  if (!db) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return db;
}

export function initDatabase(): void {
  if (db) return;

  const dbPath = resolve(config.dbPath);
  const dbDir = dirname(dbPath);

  mkdirSync(dbDir, { recursive: true });

  db = new Database(dbPath);

  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
}

export function closeDatabase(): void {
  if (db) {
    db.close();
    db = null;
  }
}
