'use strict';
const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const db = require('./db');
const { buildSong, matchedThemeKey } = require('./lyrics');
const autothemes = require('./autothemes');
const beatapi = require('./beatapi');
const payments = require('./payments');
const lob = require('./lob');

const app = express();
app.use(express.json({ limit: '256kb' }));

// --- visitor session cookie -------------------------------------------------
function sessionId(req, res) {
  const m = (req.headers.cookie || '').match(/(?:^|;\s*)gom_sid=([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  const id = crypto.randomBytes(18).toString('base64url');
  res.setHeader('Set-Cookie', `gom_sid=${id}; Path=/; Max-Age=2592000; SameSite=Lax`);
  return id;
}


// --- Meta pixel (optional, off unless META_PIXEL_ID is set in the host env) --
app.get('/pixel.js', (req, res) => {
  res.type('application/javascript').set('Cache-Control', 'no-store');
  if (!config.META_PIXEL_ID) return res.send('/* Meta pixel not configured */');
  return res.send(
    "!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?" +
    "n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;" +
    "n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;" +
    "t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window," +
    "document,'script','https://connect.facebook.net/en_US/fbevents.js');" +
    `fbq('init','${config.META_PIXEL_ID}');fbq('track','PageView');`
  );
});

// --- day bucketing (owner's timezone, so "today" matches his clock) ---------
const dayFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: config.STATS_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});
function dayKey(ts) { return dayFmt.format(new Date(ts)); } // YYYY-MM-DD
function prevDayKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return dayKey(Date.UTC(y, m - 1, d, 12) - 86400000);
}

// --- visit counting: homepage loads only (not assets, not API) ---------------
app.use((req, res, next) => {
  if (req.method === 'GET' && (req.path === '/' || req.path === '/index.html')) {
    try {
      db.prepare(`INSERT INTO pageviews (day, count) VALUES (?, 1)
                  ON CONFLICT(day) DO UPDATE SET count = count + 1`).run(dayKey(Date.now()));
    } catch (_) { /* a counter must never break the storefront */ }
  }
  next();
});

// --- hero CTA tap counting: anonymous per-day counter, no personal data -----
app.post('/api/cta-tap', (req, res) => {
  try {
    db.prepare(`INSERT INTO ctataps (day, count) VALUES (?, 1)
                ON CONFLICT(day) DO UPDATE SET count = count + 1`).run(dayKey(Date.now()));
  } catch (_) { /* a counter must never break the storefront */ }
  res.status(204).end();
});

// --- static -----------------------------------------------------------------
app.use('/assets', express.static(path.join(__dirname, '..', 'assets'), { maxAge: '7d' }));
app.use(express.static(path.join(__dirname, '..', 'public'), { extensions: ['html'] }));

// Generated takes (also what letter QR codes ultimately play).
app.get('/takes/:takeId.mp3', (req, res) => {
  const take = db.prepare('SELECT * FROM takes WHERE id = ?').get(parseInt(req.params.takeId, 10));
  if (!take || !take.blob_path || !fs.existsSync(take.blob_path)) return res.status(404).send('Not found');
  res.type('audio/mpeg').sendFile(take.blob_path);
});

// --- generation -------------------------------------------------------------
function capState(sid) {
  const unlocked = !!db.prepare('SELECT 1 FROM unlocks WHERE session_id = ?').get(sid);
  // Failed generations never consume the allowance.
  const used = db.prepare(
    "SELECT COUNT(*) AS n FROM generations WHERE session_id = ? AND status != 'failed'").get(sid).n;
  return { unlocked, used, freeLeft: Math.max(0, config.FREE_GENERATION_CAP - used) };
}

function publicGeneration(gen) {
  return {
    id: gen.id,
    status: gen.status,
    title: gen.title,
    error: gen.status === 'failed' ? (gen.error || 'That generation did not finish') : null,
    takes: (gen.takes || []).map((t) => ({
      takeId: t.id, idx: t.idx, title: t.title, duration: t.duration,
      audioUrl: `/takes/${t.id}.mp3`,
    })),
  };
}

app.post('/api/generate', async (req, res) => {
  const sid = sessionId(req, res);
  const b = req.body || {};
  // Validation mirrors the tap-button flow: boy/girl, a name and a music
  // type are all required taps — boy/girl picks the singing voice, so it
  // must never default silently.
  if (!b.childName || typeof b.childName !== 'string' || !b.childName.trim()) {
    return res.status(400).json({ error: 'Please add the child\u2019s name.' });
  }
  if (!['boy', 'girl'].includes(b.gender)) {
    return res.status(400).json({ error: 'Please tap Boy or Girl.' });
  }
  if (!['rock', 'pop', 'hip_hop', 'punk_pop', 'folk', 'latin'].includes(b.style)) {
    return res.status(400).json({ error: 'Please pick a music type: Rock, Pop, Hip Hop, Punk Pop, Folk, or Latin.' });
  }
  const cap = capState(sid);
  if (!cap.unlocked && cap.freeLeft <= 0) {
    return res.status(402).json({ error: 'email_required', freeLeft: 0 });
  }
  const brief = {
    childName: String(b.childName).slice(0, 60),
    nickname: String(b.nickname || '').slice(0, 60),
    gender: b.gender === 'boy' ? 'boy' : 'girl',
    childAge: Number.isFinite(+b.childAge) ? Math.min(18, Math.max(0, +b.childAge)) : null,
    hairColor: String(b.hairColor || '').slice(0, 40),
    eyeColor: String(b.eyeColor || '').slice(0, 40),
    interests: Array.isArray(b.interests) ? b.interests.slice(0, 12).map((s) => String(s).slice(0, 40)) : [],
    special: Array.isArray(b.special) ? b.special.slice(0, 12).map((s) => String(s).slice(0, 40)) : [],
    extraDetails: String(b.extraDetails || '').slice(0, 400),
    style: b.style,
  };
  // Self-growing themes: when her words match no built-in theme, reuse a
  // theme a previous buyer taught us or have a new one written and saved.
  // Any failure returns null and the song falls back to the generic theme,
  // exactly as before — this must never block or break a generation.
  let themeOverride = null;
  if (!matchedThemeKey(brief)) {
    const auto = await autothemes.resolveTheme(db, brief).catch(() => null);
    if (auto) themeOverride = auto.theme;
  }
  const song = buildSong(brief, themeOverride);
  const now = Date.now();
  const info = db.prepare(
    `INSERT INTO generations (session_id, status, brief_json, title, style, lyrics, created_at, updated_at)
     VALUES (?, 'generating', ?, ?, ?, ?, ?, ?)`)
    .run(sid, JSON.stringify(brief), song.title, brief.style, song.lyrics, now, now);
  const genId = Number(info.lastInsertRowid);
  try {
    await beatapi.submitGeneration(genId, song);
  } catch (e) {
    db.prepare("UPDATE generations SET status = 'failed', error = ?, updated_at = ? WHERE id = ?")
      .run('The song service is unavailable right now', Date.now(), genId);
    return res.status(502).json({ error: 'The song service is unavailable right now. Please try again.', generationId: genId });
  }
  res.json({ generationId: genId, status: 'generating', freeLeft: capState(sid).freeLeft });
});

app.get('/api/generation/:id', async (req, res) => {
  const sid = sessionId(req, res);
  let gen = beatapi.getGeneration(parseInt(req.params.id, 10));
  if (!gen) return res.status(404).json({ error: 'Generation not found' });
  // Poll-on-read: a finished BeatAPI task completes here even if the
  // background sweep has not run yet (the self-healing path).
  if (gen.status === 'generating') gen = await beatapi.pollGeneration(gen);
  res.json({ ...publicGeneration(gen), freeLeft: capState(sid).freeLeft });
});

app.post('/api/unlock', (req, res) => {
  const sid = sessionId(req, res);
  const email = String((req.body || {}).email || '').trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(400).json({ error: 'Please enter a valid email.' });
  db.prepare('INSERT OR REPLACE INTO unlocks (session_id, email, created_at) VALUES (?, ?, ?)')
    .run(sid, email, Date.now());
  res.json({ ok: true });
});

// --- checkout ---------------------------------------------------------------
app.post('/api/checkout', async (req, res) => {
  const sid = sessionId(req, res);
  const b = req.body || {};
  const gen = beatapi.getGeneration(parseInt(b.generationId, 10));
  if (!gen || gen.status !== 'ready') return res.status(400).json({ error: 'That song is not ready yet.' });
  const take = (gen.takes || []).find((t) => t.id === parseInt(b.takeId, 10));
  if (!take) return res.status(400).json({ error: 'Please choose one of the finished songs.' });
  const FIELD_PROMPTS = {
    senderName: 'Please add your name — it signs the letter.',
    message: 'Please write a message for the letter.',
    recipientName: 'Please add the name for the envelope.',
    street: 'Please add the street address.',
    city: 'Please add the city.',
    state: 'Please add the state.',
    zip: 'Please add the ZIP code.',
  };
  for (const f of Object.keys(FIELD_PROMPTS)) {
    if (!b[f] || !String(b[f]).trim()) return res.status(400).json({ error: FIELD_PROMPTS[f] });
  }
  const brief = JSON.parse(gen.brief_json);
  const payload = {
    ...brief,
    songTitle: gen.title,
    lines: gen.lyrics ? gen.lyrics.split('\n').filter((l) => l && !l.startsWith('[')) : [],
    message: String(b.message).slice(0, 600),
    senderName: String(b.senderName || '').slice(0, 60),
    relationship: String(b.relationship || '').slice(0, 40),
    recipientName: String(b.recipientName).slice(0, 80),
    street: String(b.street).slice(0, 120),
    city: String(b.city).slice(0, 60),
    state: String(b.state).slice(0, 40),
    zip: String(b.zip).slice(0, 12),
  };
  const info = db.prepare(
    `INSERT INTO checkout_attempts (session_id, generation_id, take_id, payload_json, created_at)
     VALUES (?, ?, ?, ?, ?)`)
    .run(sid, gen.id, take.id, JSON.stringify(payload), Date.now());
  const attemptId = Number(info.lastInsertRowid);
  try {
    const session = await payments.createCheckoutSession({ id: attemptId });
    db.prepare("UPDATE checkout_attempts SET stripe_session_id = ?, status = 'ready' WHERE id = ?")
      .run(session.id, attemptId);
    res.json({
      attemptId, clientSecret: session.client_secret,
      publishableKey: config.STRIPE_PUBLISHABLE_KEY,
    });
  } catch (e) {
    db.prepare("UPDATE checkout_attempts SET status = 'failed' WHERE id = ?").run(attemptId);
    res.status(502).json({ error: 'Payments are unavailable right now. Please try again.' });
  }
});

// --- order creation (only after verified payment) ---------------------------
function makeCode() {
  const letters = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const alnum = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code;
  do {
    code = Array.from({ length: 3 }, () => letters[crypto.randomInt(letters.length)]).join('')
      + '-' + Array.from({ length: 3 }, () => alnum[crypto.randomInt(alnum.length)]).join('');
  } while (db.prepare('SELECT 1 FROM orders WHERE code = ?').get(code));
  return code;
}

async function createOrderFromAttempt(attempt) {
  const existing = db.prepare('SELECT * FROM orders WHERE stripe_session_id = ?').get(attempt.stripe_session_id);
  if (existing) return existing;
  const payload = JSON.parse(attempt.payload_json);
  const code = makeCode();
  const now = Date.now();
  const info = db.prepare(
    `INSERT INTO orders (code, generation_id, take_id, stripe_session_id, price_cents, payload_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(code, attempt.generation_id, attempt.take_id, attempt.stripe_session_id,
      config.PRICE_CENTS, attempt.payload_json, now, now);
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(Number(info.lastInsertRowid));
  db.prepare("UPDATE checkout_attempts SET status = 'paid', order_id = ? WHERE id = ?").run(order.id, attempt.id);
  // Fire-and-forget: the letter is created with Lob right away; failures are
  // recorded on the order and can be retried from the owner view.
  mailOrder(order).catch(() => {});
  return order;
}

async function mailOrder(order) {
  const payload = JSON.parse(order.payload_json);
  try {
    const letter = await lob.createLetter(order, payload);
    db.prepare(`UPDATE orders SET lob_letter_id = ?, lob_status = 'created',
      lob_expected_delivery = ?, lob_url = ?, status = 'printing', updated_at = ? WHERE id = ?`)
      .run(letter.id, letter.expected_delivery_date || null, letter.url || null, Date.now(), order.id);
  } catch (e) {
    db.prepare("UPDATE orders SET lob_status = 'failed', updated_at = ? WHERE id = ?")
      .run(Date.now(), order.id);
    throw e;
  }
}

async function verifyAndPlaceOrder(sessionId) {
  const attempt = db.prepare('SELECT * FROM checkout_attempts WHERE stripe_session_id = ?').get(sessionId);
  if (!attempt) return null;
  if (attempt.order_id) return db.prepare('SELECT * FROM orders WHERE id = ?').get(attempt.order_id);
  const session = await payments.retrieveSession(sessionId);
  if (!payments.isVerifiedPaid(session)) return null; // unpaid or wrong amount: no order, ever
  return createOrderFromAttempt(attempt);
}

app.get('/order/return', async (req, res) => {
  const sessionIdParam = String(req.query.session_id || '');
  if (!sessionIdParam) return res.redirect('/');
  try {
    const order = await verifyAndPlaceOrder(sessionIdParam);
    if (order) return res.redirect(`/thanks.html?code=${encodeURIComponent(order.code)}`);
  } catch (_) { /* fall through to the pending page */ }
  res.redirect(`/thanks.html?pending=1&session_id=${encodeURIComponent(sessionIdParam)}`);
});

app.get('/api/checkout/verify', async (req, res) => {
  try {
    const order = await verifyAndPlaceOrder(String(req.query.session_id || ''));
    if (order) return res.json({ status: 'paid', code: order.code });
    res.json({ status: 'verifying' });
  } catch (e) {
    res.status(502).json({ status: 'error', error: 'Verification is unavailable right now.' });
  }
});

// --- redemption (the QR code flow) ------------------------------------------
app.get('/song/:code', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'redeem.html'));
});

app.get('/api/code/:code', (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE code = ?').get(String(req.params.code).toUpperCase());
  if (!order) return res.status(404).json({ error: 'not_found' });
  const payload = JSON.parse(order.payload_json);
  res.json({
    code: order.code,
    title: payload.songTitle,
    message: payload.message,
    senderName: payload.senderName,
    relationship: payload.relationship,
    childName: payload.childName,
    lines: payload.lines || [],
    audioUrl: `/takes/${order.take_id}.mp3`,
  });
});

// --- owner: My letters --------------------------------------------------------
function ownerAuth(req, res, next) {
  if (!config.OWNER_TOKEN) return res.status(503).json({ error: 'OWNER_TOKEN is not configured on the server.' });
  if (req.headers['x-owner-token'] !== config.OWNER_TOKEN) return res.status(401).json({ error: 'Wrong owner key.' });
  next();
}

async function refreshOrderMailing(order) {
  if (!order.lob_letter_id || order.status === 'delivered') return order;
  try {
    const letter = await lob.fetchLetter(order.lob_letter_id);
    const mapped = lob.mapLobStatus(letter);
    db.prepare('UPDATE orders SET lob_status = ?, lob_expected_delivery = ?, status = ?, updated_at = ? WHERE id = ?')
      .run(mapped, letter.expected_delivery_date || order.lob_expected_delivery, mapped, Date.now(), order.id);
    return db.prepare('SELECT * FROM orders WHERE id = ?').get(order.id);
  } catch (_) {
    return order; // tracking refresh is best-effort on read
  }
}

app.get('/api/owner/orders', ownerAuth, async (req, res) => {
  let orders = db.prepare('SELECT * FROM orders ORDER BY id DESC').all();
  orders = await Promise.all(orders.map(refreshOrderMailing));
  res.json({
    orders: orders.map((o) => {
      const p = JSON.parse(o.payload_json);
      return {
        id: o.id, code: o.code, title: p.songTitle, childName: p.childName,
        recipientName: p.recipientName, city: p.city, state: p.state,
        priceCents: o.price_cents, status: o.status,
        lobLetterId: o.lob_letter_id, lobStatus: o.lob_status,
        lobExpectedDelivery: o.lob_expected_delivery, lobUrl: o.lob_url,
        createdAt: o.created_at,
      };
    }),
  });
});

app.post('/api/owner/orders/:id/retry-letter', ownerAuth, async (req, res) => {
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(parseInt(req.params.id, 10));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.lob_letter_id) return res.json({ ok: true, note: 'Letter already created' });
  try {
    await mailOrder(order);
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// Owner-only: mail one physical proof letter to the return address so the
// printed layout can be checked in person (~$1.22 of Lob credit per proof).
// The payload is clearly sample data; it is NOT recorded as an order.
app.post('/api/owner/proof-letter', ownerAuth, async (req, res) => {
  if (!config.RETURN_STREET || !config.RETURN_CITY || !config.RETURN_STATE || !config.RETURN_ZIP) {
    return res.status(400).json({ error: 'The return address is not configured on the server, so there is nowhere to mail the proof.' });
  }
  const payload = {
    recipientName: 'Bon Bon (proof)',
    childName: 'Bon Bon (proof)',
    message: 'This is a proof of a Gift of Music letter. The heading, this message, the sender line, the song line and the code below should all sit well clear of the address block printed at the top of the page.',
    senderName: 'Dad (proof)',
    relationship: '',
    songTitle: 'Proof Song',
    street: config.RETURN_STREET,
    city: config.RETURN_CITY,
    state: config.RETURN_STATE,
    zip: config.RETURN_ZIP,
  };
  try {
    const letter = await lob.createLetter({ code: 'PROOF-1' }, payload);
    res.json({
      ok: true,
      letterId: letter.id,
      status: lob.mapLobStatus(letter),
      expectedDelivery: letter.expected_delivery_date || null,
      url: letter.url || null,
    });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

// --- owner: stats + credit countdowns -----------------------------------------
// Accepts the owner key OR the stats-only token, via header or ?token=.
function statsAuth(req, res, next) {
  const provided = req.headers['x-owner-token'] || req.query.token || '';
  const ok = (config.OWNER_TOKEN && provided === config.OWNER_TOKEN)
    || (config.STATS_TOKEN && provided === config.STATS_TOKEN);
  if (!config.OWNER_TOKEN && !config.STATS_TOKEN) {
    return res.status(503).json({ error: 'No owner/stats token is configured on the server.' });
  }
  if (!ok) return res.status(401).json({ error: 'Wrong owner key.' });
  next();
}

function computeStats() {
  const today = dayKey(Date.now());
  const yesterday = prevDayKey(today);
  const blank = () => ({ visits: 0, ctaTaps: 0, generations: 0, checkoutStarts: 0, orders: 0, revenue: 0 });
  const days = { [today]: { date: today, ...blank() }, [yesterday]: { date: yesterday, ...blank() } };
  const allTime = blank();
  const bucket = (key) => days[key] || null;

  for (const r of db.prepare('SELECT day, count FROM pageviews').all()) {
    allTime.visits += r.count;
    const b = bucket(r.day); if (b) b.visits += r.count;
  }
  for (const r of db.prepare('SELECT day, count FROM ctataps').all()) {
    allTime.ctaTaps += r.count;
    const b = bucket(r.day); if (b) b.ctaTaps += r.count;
  }
  // A generation counts once it actually went to BeatAPI: submitGeneration
  // sets task_id only after BeatAPI accepts the task (failed submits leave
  // it NULL), and each row is exactly one $0.10 generation call.
  let generationsSinceAsOf = 0;
  for (const r of db.prepare('SELECT created_at FROM generations WHERE task_id IS NOT NULL').all()) {
    const key = dayKey(r.created_at);
    allTime.generations += 1;
    const b = bucket(key); if (b) b.generations += 1;
    if (key >= config.BEATAPI_CREDIT_AS_OF) generationsSinceAsOf += 1;
  }
  // A checkout start = the Stripe payment form actually opened (a session was
  // created). Attempts that never got a session (validation/server errors)
  // don't count, so this is the honest "reached payment" funnel step between
  // songs made and orders paid.
  for (const r of db.prepare(
    'SELECT created_at FROM checkout_attempts WHERE stripe_session_id IS NOT NULL').all()) {
    const key = dayKey(r.created_at);
    allTime.checkoutStarts += 1;
    const b = bucket(key); if (b) b.checkoutStarts += 1;
  }
  // Orders exist only after verified payment, so every row is a paid order.
  let lettersMailed = 0;
  for (const r of db.prepare('SELECT created_at, price_cents, lob_letter_id FROM orders').all()) {
    const key = dayKey(r.created_at);
    const dollars = r.price_cents / 100;
    allTime.orders += 1; allTime.revenue += dollars;
    const b = bucket(key); if (b) { b.orders += 1; b.revenue += dollars; }
    if (r.lob_letter_id) lettersMailed += 1;
  }
  const money = (n) => Math.round(n * 100) / 100;
  for (const d of [...Object.values(days), allTime]) d.revenue = money(d.revenue);

  const lobBalance = money(config.LOB_CREDIT_START - config.LOB_LETTER_COST * lettersMailed);
  const beatBalance = money(config.BEATAPI_CREDIT_START
    - config.BEATAPI_GENERATION_COST * generationsSinceAsOf);
  return {
    generatedAt: Date.now(),
    timezone: config.STATS_TIMEZONE,
    today: days[today],
    yesterday: days[yesterday],
    allTime,
    credits: {
      note: 'Balances are estimates counted down from the starting figures below; update the start values in the host env when credits are topped up.',
      lob: {
        startBalance: config.LOB_CREDIT_START,
        costPerLetter: config.LOB_LETTER_COST,
        lettersMailed,
        estimatedBalance: lobBalance,
        approxLettersLeft: Math.max(0, Math.floor(lobBalance / config.LOB_LETTER_COST)),
      },
      beatapi: {
        startBalance: config.BEATAPI_CREDIT_START,
        asOf: config.BEATAPI_CREDIT_AS_OF,
        costPerGeneration: config.BEATAPI_GENERATION_COST,
        generationsSinceAsOf,
        estimatedBalance: beatBalance,
        approxGenerationsLeft: Math.max(0, Math.floor(beatBalance / config.BEATAPI_GENERATION_COST)),
      },
    },
  };
}

app.get('/api/owner/stats', statsAuth, (req, res) => res.json(computeStats()));

// --- owner: self-grown themes (inspect + kill switch) -------------------------
app.get('/api/owner/themes', ownerAuth, (req, res) => {
  res.json({ themes: autothemes.listThemes(db), misses: autothemes.listMisses(db) });
});
app.post('/api/owner/themes/delete', ownerAuth, (req, res) => {
  const key = String((req.body || {}).key || '');
  if (!key) return res.status(400).json({ error: 'Missing theme key.' });
  const removed = autothemes.deleteTheme(db, key);
  res.json({ ok: removed, removed });
});

// --- health + boot ------------------------------------------------------------
app.get('/healthz', (req, res) => res.json({ ok: true }));

setInterval(() => { beatapi.sweepStuck().catch(() => {}); }, 30 * 1000).unref();

app.listen(config.PORT, () => {
  console.log(`The Gift of Music listening on :${config.PORT}`);
  if (!config.PUBLIC_BASE_URL) console.warn('WARNING: PUBLIC_BASE_URL is not set — Stripe return URLs and letter QR codes need it.');
});
