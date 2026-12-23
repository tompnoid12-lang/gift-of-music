'use strict';
// All secrets/config come from environment variables only. Nothing secret is
// ever stored in code. See DEPLOY.md / .env.example for the full list.
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

function numOr(v, fallback) {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
}

module.exports = {
  PORT: parseInt(process.env.PORT || '3000', 10),
  DATA_DIR,
  DB_PATH: process.env.DB_PATH || path.join(DATA_DIR, 'gift-of-music.db'),
  BLOB_DIR: process.env.BLOB_DIR || path.join(DATA_DIR, 'blobs'),
  // Public base URL of this deployment, e.g. https://sendgiftofmusic.com
  // Used for Stripe return URLs and the QR code printed on letters.
  PUBLIC_BASE_URL: (process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, ''),

  BEATAPI_API_KEY: process.env.BEATAPI_API_KEY || '',
  BEATAPI_BASE: 'https://api.beatapi.io',

  STRIPE_SECRET_KEY: process.env.STRIPE_SECRET_KEY || '',
  STRIPE_PUBLISHABLE_KEY: process.env.STRIPE_PUBLISHABLE_KEY || '',
  STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID || 'price_1UoDNOHwm3T6HAJXpHGbxVaK',
  PRICE_CENTS: 599,

  LOB_API_KEY: process.env.LOB_API_KEY || '',
  LOB_BASE: 'https://api.lob.com/v1',
  RETURN_NAME: process.env.RETURN_NAME || 'The Gift of Music',
  RETURN_STREET: process.env.RETURN_STREET || '',
  RETURN_CITY: process.env.RETURN_CITY || '',
  RETURN_STATE: process.env.RETURN_STATE || '',
  RETURN_ZIP: process.env.RETURN_ZIP || '',

  // Shared secret the owner types on the "My letters" page to see orders.
  OWNER_TOKEN: process.env.OWNER_TOKEN || '',

  // Optional second secret that can read /api/owner/stats (e.g. for a daily
  // report job) without being the full owner key. OWNER_TOKEN also works.
  STATS_TOKEN: process.env.STATS_TOKEN || '',

  // --- Stats / credit tracking ------------------------------------------------
  // Days are bucketed in the owner's timezone so "today" matches his clock.
  STATS_TIMEZONE: 'America/New_York',
  // Lob prepaid credits: balance when tracking started, minus the per-letter
  // cost for every letter actually created. ESTIMATE — set LOB_CREDIT_START
  // to the real balance whenever credits are topped up.
  LOB_CREDIT_START: numOr(process.env.LOB_CREDIT_START, 20.00),
  LOB_LETTER_COST: 1.22,
  // BeatAPI credits: balance as of BEATAPI_CREDIT_AS_OF (YYYY-MM-DD), minus
  // the per-generation cost for every generation submitted since that date.
  // ESTIMATE — update both values whenever credits are topped up.
  BEATAPI_CREDIT_START: numOr(process.env.BEATAPI_CREDIT_START, 30.60),
  BEATAPI_CREDIT_AS_OF: process.env.BEATAPI_CREDIT_AS_OF || '2026-12-15',
  BEATAPI_GENERATION_COST: 0.10,

  // Optional Meta pixel/dataset ID for ad measurement. Empty = pixel off.
  META_PIXEL_ID: (process.env.META_PIXEL_ID || '').replace(/[^0-9]/g, ''),

  FREE_GENERATION_CAP: 3,

  // --- Self-growing song themes (src/autothemes.js) ----------------------------
  // When a buyer's words match no built-in theme, an OpenAI-compatible chat
  // model writes a new theme in the built-in shape; it is validated, saved in
  // the auto_themes table and reused forever. Empty key = feature off, and
  // every failure falls back to today's generic song. Never blocks a sale.
  LLM_API_KEY: process.env.LLM_API_KEY || '',
  LLM_BASE_URL: (process.env.LLM_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
  LLM_MODEL: process.env.LLM_MODEL || 'gpt-4o-mini',
};
