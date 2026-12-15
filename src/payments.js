'use strict';
// Stripe Checkout (embedded form). Orders are created ONLY after server-side
// verification that the session is paid for exactly PRICE_CENTS.
const Stripe = require('stripe');
const config = require('./config');

let stripe = null;
function client() {
  if (!config.STRIPE_SECRET_KEY) throw new Error('STRIPE_SECRET_KEY is not configured');
  if (!stripe) stripe = new Stripe(config.STRIPE_SECRET_KEY);
  return stripe;
}

async function createCheckoutSession(attempt) {
  const s = client();
  const params = {
    ui_mode: 'form',
    mode: 'payment',
    billing_address_collection: 'auto',
    phone_number_collection: { enabled: false },
    automatic_tax: { enabled: false },
    line_items: [{ price: config.STRIPE_PRICE_ID, quantity: 1 }],
    metadata: { integration_identifier: 'custom_embedded_web_0002', attempt_id: String(attempt.id) },
    return_url: `${config.PUBLIC_BASE_URL}/order/return?session_id={CHECKOUT_SESSION_ID}`,
  };
  try {
    return await s.checkout.sessions.create(params);
  } catch (e) {
    // Older API versions name the embedded mode differently; fall back so the
    // store keeps working if the account's API version predates ui_mode=form.
    if (String(e.message || '').toLowerCase().includes('ui_mode')) {
      return s.checkout.sessions.create({ ...params, ui_mode: 'embedded' });
    }
    throw e;
  }
}

async function retrieveSession(sessionId) {
  return client().checkout.sessions.retrieve(sessionId);
}

// The one and only paid check used before an order may be created.
function isVerifiedPaid(session) {
  return session
    && session.payment_status === 'paid'
    && session.amount_total === config.PRICE_CENTS
    && session.currency === 'usd';
}

module.exports = { createCheckoutSession, retrieveSession, isVerifiedPaid };
