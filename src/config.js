'use strict';
// All secrets/config come from environment variables only. Nothing secret is
// ever stored in code. See DEPLOY.md / .env.example for the full list.
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');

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
  STRIPE_PRICE_ID: process.env.STRIPE_PRICE_ID || 'price_1UmxyrHwm3T6HAJXbqYKx0k7',
  PRICE_CENTS: 1999,

  LOB_API_KEY: process.env.LOB_API_KEY || '',
  LOB_BASE: 'https://api.lob.com/v1',
  RETURN_NAME: process.env.RETURN_NAME || 'The Gift of Music',
  RETURN_STREET: process.env.RETURN_STREET || '',
  RETURN_CITY: process.env.RETURN_CITY || '',
  RETURN_STATE: process.env.RETURN_STATE || '',
  RETURN_ZIP: process.env.RETURN_ZIP || '',

  // Shared secret the owner types on the "My letters" page to see orders.
  OWNER_TOKEN: process.env.OWNER_TOKEN || '',

  // Optional Meta pixel/dataset ID for ad measurement. Empty = pixel off.
  META_PIXEL_ID: (process.env.META_PIXEL_ID || '').replace(/[^0-9]/g, ''),

  FREE_GENERATION_CAP: 3,
};
