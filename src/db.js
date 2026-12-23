'use strict';
const fs = require('fs');
const { DatabaseSync } = require('node:sqlite');
const config = require('./config');

fs.mkdirSync(config.DATA_DIR, { recursive: true });
fs.mkdirSync(config.BLOB_DIR, { recursive: true });

const db = new DatabaseSync(config.DB_PATH);
db.exec(`
CREATE TABLE IF NOT EXISTS generations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  task_id TEXT,
  status TEXT NOT NULL DEFAULT 'generating',  -- generating | ready | failed
  brief_json TEXT NOT NULL,
  title TEXT,
  style TEXT,
  lyrics TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS takes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  generation_id INTEGER NOT NULL,
  idx INTEGER NOT NULL,
  title TEXT,
  duration REAL,
  blob_path TEXT,
  UNIQUE(generation_id, idx)
);
CREATE TABLE IF NOT EXISTS unlocks (
  session_id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS checkout_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL,
  generation_id INTEGER NOT NULL,
  take_id INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  stripe_session_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'creating',  -- creating | ready | paid | failed
  order_id INTEGER,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pageviews (
  day TEXT PRIMARY KEY,  -- YYYY-MM-DD in the owner's timezone (see config)
  count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS ctataps (
  day TEXT PRIMARY KEY,  -- YYYY-MM-DD in the owner's timezone (see config)
  count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS auto_themes (
  key TEXT PRIMARY KEY,        -- interest key, e.g. 'skateboarding'
  aliases_json TEXT NOT NULL DEFAULT '[]',
  theme_json TEXT NOT NULL,    -- theme object in the exact src/lyrics.js shape
  created_at INTEGER NOT NULL,
  uses INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS theme_misses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  extra TEXT,                  -- what the buyer typed, for the owner's backlog
  interests_json TEXT NOT NULL DEFAULT '[]',
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  generation_id INTEGER NOT NULL,
  take_id INTEGER NOT NULL,
  stripe_session_id TEXT UNIQUE,
  price_cents INTEGER NOT NULL,
  payload_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'song_ready',  -- song_ready | printing | mailed | delivered
  lob_letter_id TEXT,
  lob_status TEXT,
  lob_expected_delivery TEXT,
  lob_url TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
`);

module.exports = db;
