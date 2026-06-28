#!/usr/bin/env node
import Database from 'better-sqlite3';

const dbPath = process.env.DB_PATH || './data/knowledgecards.db';
const db = new Database(dbPath);
db.pragma('journal_mode = WAL');

const publicKey = process.argv[2];
if (!publicKey || publicKey.length !== 44) {
  console.error('Usage: node scripts/make-public.mjs <44-char-publicKey>');
  process.exit(1);
}

const result = db.prepare('UPDATE cards SET is_public = 1 WHERE public_key = ?').run(publicKey);
if (result.changes === 0) {
  console.error('Card not found:', publicKey);
  process.exit(1);
}

console.log(`Card ${publicKey} is now public`);
db.close();
