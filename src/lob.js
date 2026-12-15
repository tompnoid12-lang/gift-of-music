'use strict';
// Lob letters: POST https://api.lob.com/v1/letters (Basic auth, key as
// username), color First Class, use_type "operational". Letter HTML must stay
// under 10,000 characters — the QR is the compact run-length SVG from qr.js
// and it encodes a short payload: {PUBLIC_BASE_URL}/song/{code}.
const config = require('./config');
const { qrRunLengthSvg } = require('./qr');

function authHeader() {
  return 'Basic ' + Buffer.from(`${config.LOB_API_KEY}:`).toString('base64');
}

// Lob expects multi-unit streets split: "1951 Lenox St Apt D" ->
// line1 "1951 Lenox St", line2 "Apt D".
function splitStreet(street) {
  const m = String(street || '').match(/^(.*?)\s+((?:apt|apartment|ste|suite|unit|#)\s*\S+)$/i);
  if (m) return { line1: m[1], line2: m[2] };
  return { line1: String(street || ''), line2: undefined };
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function letterHtml(order, payload) {
  const url = `${config.PUBLIC_BASE_URL}/song/${order.code}`;
  const qr = qrRunLengthSvg(url);
  // Sender signature, formatted exactly like the song page (redeem.html):
  // "With love, from {senderName} ({relationship})" — relationship optional,
  // and the whole line is omitted when no sender name was given.
  const sender = String(payload.senderName || '').trim();
  const fromLine = sender
    ? `<div class="from">With love, from ${esc(sender)}${payload.relationship ? ` (${esc(payload.relationship)})` : ''}</div>`
    : '';
  // Lob overlays its address block (sender, recipient, barcode) across
  // roughly the top 3.3in of the page, so ALL letter content is pushed below
  // it: body margin 0 and the wrapper reserves the top 3.6in.
  const html = `<html><head><meta charset="utf-8"><style>
body{font-family:Georgia,serif;color:#2b2150;margin:0}
.wrap{padding:3.6in .75in 0}
h1{color:#4026a1;font-size:26px;margin:0 0 4px}
.sub{color:#d55995;font-size:14px;letter-spacing:2px;text-transform:uppercase}
.msg{font-size:16px;line-height:1.55;margin:26px 0 12px;white-space:pre-wrap}
.from{font-size:16px;margin:0 0 26px}
.song{font-size:15px;font-style:italic;color:#4026a1}
.qr{margin-top:30px;text-align:center}
.code{font-size:20px;letter-spacing:3px;text-align:center;margin-top:8px}
.small{font-size:12px;color:#666;text-align:center}
</style></head><body>
<div class="wrap">
<div class="sub">The Gift of Music</div>
<h1>For ${esc(payload.recipientName || payload.childName)}</h1>
<div class="msg">${esc(payload.message)}</div>
${fromLine}<div class="song">&ldquo;${esc(payload.songTitle || 'Your song')}&rdquo; was made just for you.</div>
<div class="qr">${qr}</div>
<div class="code">${esc(order.code)}</div>
<p class="small">Scan the code with a phone camera to hear the song,<br>or type the code at ${esc(config.PUBLIC_BASE_URL.replace(/^https?:\/\//, ''))}</p>
</div>
</body></html>`;
  if (html.length >= 10000) throw new Error(`Letter HTML too long: ${html.length}`);
  return html;
}

async function createLetter(order, payload) {
  if (!config.LOB_API_KEY) throw new Error('LOB_API_KEY is not configured');
  const to = splitStreet(payload.street);
  const from = splitStreet(config.RETURN_STREET);
  const body = {
    description: `Gift of Music letter ${order.code}`,
    to: {
      name: payload.recipientName,
      address_line1: to.line1, address_line2: to.line2,
      address_city: payload.city, address_state: payload.state, address_zip: payload.zip,
    },
    from: {
      name: config.RETURN_NAME,
      address_line1: from.line1, address_line2: from.line2,
      address_city: config.RETURN_CITY, address_state: config.RETURN_STATE, address_zip: config.RETURN_ZIP,
    },
    file: letterHtml(order, payload),
    color: true,
    mail_type: 'usps_first_class',
    use_type: 'operational',
  };
  const res = await fetch(`${config.LOB_BASE}/letters`, {
    method: 'POST',
    headers: { Authorization: authHeader(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data && data.error && data.error.message ? data.error.message : `HTTP ${res.status}`;
    throw new Error(`Lob rejected the letter: ${msg}`);
  }
  return data;
}

// Map Lob's letter state onto the store's tracking states.
function mapLobStatus(letter) {
  const events = Array.isArray(letter.tracking_events) ? letter.tracking_events : [];
  const last = events.length ? String(events[events.length - 1].name || '').toLowerCase() : '';
  if (last.includes('delivered')) return 'delivered';
  if (events.length || ['in_transit', 'in_local_area', 'processed_for_delivery'].includes(letter.status || '')) return 'mailed';
  return 'printing';
}

async function fetchLetter(letterId) {
  const res = await fetch(`${config.LOB_BASE}/letters/${letterId}`, {
    headers: { Authorization: authHeader() },
  });
  if (!res.ok) throw new Error(`Lob read failed (${res.status})`);
  return res.json();
}

module.exports = { createLetter, fetchLetter, mapLobStatus, letterHtml };
