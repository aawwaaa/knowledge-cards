import { getDb } from './connection.js';

export interface ServerConfigRow {
  id: number;
  private_key: string;
  public_key: string;
  created_at: string;
}

export interface CardRow {
  public_key: string;
  private_key: string;
  title: string;
  content: string;
  byline: string;
  uploader_identity: string;
  is_public: number;
  created_at: string;
}

export interface DrawChanceRow {
  identity: string;
  server_signature: string;
  owner_identity: string;
  is_claimed: number;
  consumed_at: string | null;
  created_at: string;
}

export interface CommentRow {
  comment_id: string;
  card_public_key: string;
  comment_identity: string;
  nickname: string;
  content: string;
  reply_comment_id: string | null;
  created_at: string;
}

export interface BlacklistRow {
  identity: string;
  reason: string;
  created_at: string;
}

export function initSchema(): void {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS server_config (
        id          INTEGER PRIMARY KEY CHECK (id = 1),
        private_key TEXT    NOT NULL,
        public_key  TEXT    NOT NULL,
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS cards (
        public_key         TEXT    PRIMARY KEY,
        private_key        TEXT    NOT NULL,
        title              TEXT    NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
        content            TEXT    NOT NULL CHECK (length(content) BETWEEN 1 AND 100000),
        byline             TEXT    NOT NULL DEFAULT '',
        uploader_identity  TEXT    NOT NULL,
        is_public          INTEGER NOT NULL DEFAULT 0,
        created_at         TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );

    CREATE TABLE IF NOT EXISTS draw_chances (
        identity          TEXT    PRIMARY KEY,
        server_signature  TEXT    NOT NULL,
        owner_identity    TEXT    NOT NULL,
        is_claimed        INTEGER NOT NULL DEFAULT 0,
        consumed_at       TEXT,
        created_at        TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_chances_owner ON draw_chances(owner_identity);
    CREATE INDEX IF NOT EXISTS idx_chances_claimed ON draw_chances(is_claimed, consumed_at);

    CREATE TABLE IF NOT EXISTS comments (
        comment_id       TEXT    PRIMARY KEY,
        card_public_key  TEXT    NOT NULL REFERENCES cards(public_key) ON DELETE CASCADE,
        comment_identity TEXT    NOT NULL,
        nickname         TEXT    NOT NULL CHECK (length(nickname) BETWEEN 0 AND 50),
        content          TEXT    NOT NULL CHECK (length(content) BETWEEN 1 AND 5000),
        reply_comment_id TEXT,
        created_at       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS idx_comments_card ON comments(card_public_key, created_at);

    CREATE TABLE IF NOT EXISTS blacklist (
        identity    TEXT    PRIMARY KEY,
        reason      TEXT    NOT NULL DEFAULT '',
        created_at  TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);
}
