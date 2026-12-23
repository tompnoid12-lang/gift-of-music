'use strict';
// Self-growing song themes.
//
// Built-in themes (src/lyrics.js) cover the interests we have hand-written.
// When a buyer's words match none of them, this module — in order:
//   1. checks the auto_themes table for a theme a previous buyer taught us
//      (matched on the interest key or an alias appearing in her text), then
//   2. asks an OpenAI-compatible chat model to name the interest and write a
//      theme in the EXACT built-in shape, validates it hard, saves it, and
//      uses it — so each new interest is only ever invented once.
// Any failure (no key configured, timeout, bad output) returns null and the
// caller falls back to the generic song, exactly as before this existed. A
// miss is logged to theme_misses so the owner can see what buyers asked for.
// resolveTheme must never throw: it sits in the /api/generate path and a
// theme must never cost a sale.
const config = require('./config');

const MAX_AUTO_THEMES = 500;
const MAX_MISSES_KEPT = 200;
const LLM_TIMEOUT_MS = 8000;

// Words that must never appear in an auto-written theme: basic profanity
// plus this product's own leak guards (the example song's name/world).
const BLOCKLIST = [
  'bonnie', 'galaxy', 'damn', 'hell ', 'shit', 'fuck', 'bitch', 'bastard',
  'stupid', 'dumb', 'hate', 'kill', 'dead', 'death', 'sexy', 'drunk',
  'beer', 'wine', 'gun ', 'blood', 'http', 'www.', '.com',
];

function cleanText(s) {
  return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function hasBlocked(text) {
  const t = ' ' + cleanText(text) + ' ';
  return BLOCKLIST.some((w) => t.includes(w));
}

function validInterestKey(raw) {
  const key = cleanText(raw);
  if (!/^[a-z0-9][a-z0-9 '&-]{1,29}$/.test(key)) return null;
  if (hasBlocked(key)) return null;
  return key;
}

function validLine(raw, max) {
  if (typeof raw !== 'string') return null;
  const s = raw.replace(/\s+/g, ' ').trim();
  if (s.length < 2 || s.length > max) return null;
  if (/[{}<>\\/"@#$%^*_=+|~`]/.test(s)) return null; // no markup/placeholder debris
  if (hasBlocked(s)) return null;
  return s;
}

// Validate an LLM-written theme into the exact shape lyrics.js consumes.
// Returns the normalized theme or null. The child's name must appear
// nowhere: the templates add it themselves.
function validateTheme(obj, childName) {
  if (!obj || typeof obj !== 'object') return null;
  const name = cleanText(childName);
  const line = (v, max) => {
    const s = validLine(v, max);
    if (s === null) return null;
    if (name && cleanText(s).includes(name)) return null;
    return s;
  };
  const list = (v, n, max) => {
    if (!Array.isArray(v) || v.length !== n) return null;
    const out = v.map((x) => line(x, max));
    return out.some((x) => x === null) ? null : out;
  };
  const titles = list(obj.titles, 4, 40);
  const chant = list(obj.chant, 4, 60);
  const hook = line(obj.hook, 40);
  const intro = line(obj.intro, 40);
  const outro = line(obj.outro, 70);
  // hairLine/eyeLine must carry their {placeholder}; validate the text
  // around it (validLine itself bans braces as debris).
  const phLine = (v, max, ph) => {
    if (typeof v !== 'string' || !v.includes(ph)) return null;
    const cleaned = v.replace(/\s+/g, ' ').trim();
    if (cleaned.length > max + ph.length) return null;
    // Validate with the placeholder swapped for a plain word (validLine
    // bans braces as debris); line() also re-checks the child's-name ban.
    if (line(cleaned.split(ph).join('brown'), max) === null) return null;
    return cleaned;
  };
  const hairLine = phLine(obj.hairLine, 80, '{hair}');
  const hairAlt = line(obj.hairAlt, 80);
  const eyeLine = phLine(obj.eyeLine, 80, '{eyes}');
  const eyeAlt = line(obj.eyeAlt, 80);
  if (!titles || !chant || !hook || !intro || !outro || !hairLine || !hairAlt || !eyeLine || !eyeAlt) return null;
  if (!hairLine.includes('{hair}') || !eyeLine.includes('{eyes}')) return null;
  return { titles, intro, chant, outro, hook, hairLine, hairAlt, eyeLine, eyeAlt };
}

function wordIn(text, phrase) {
  const p = cleanText(phrase).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!p) return false;
  return new RegExp(`(^|[^a-z0-9])${p}([^a-z0-9]|$)`).test(text);
}

// A stored theme matches when its key or one of its aliases shows up in the
// buyer's typed text or in the interests list the page sent.
function findStoredTheme(db, brief) {
  let rows;
  try {
    rows = db.prepare('SELECT key, aliases_json, theme_json FROM auto_themes').all();
  } catch (_) { return null; }
  const text = cleanText(brief.extraDetails);
  const interests = (brief.interests || []).map(cleanText);
  for (const row of rows) {
    let aliases = [];
    try { aliases = JSON.parse(row.aliases_json || '[]'); } catch (_) { aliases = []; }
    const needles = [row.key, ...aliases.map(cleanText)];
    const hit = needles.some((n) => n && (interests.includes(n) || wordIn(text, n)));
    if (hit) {
      try {
        const theme = JSON.parse(row.theme_json);
        db.prepare('UPDATE auto_themes SET uses = uses + 1 WHERE key = ?').run(row.key);
        return { key: row.key, theme };
      } catch (_) { return null; }
    }
  }
  return null;
}

const SYSTEM_PROMPT = [
  'You create song themes for personalized children\'s songs. A parent or',
  'grandparent typed a free-text description of a child. Identify the single',
  'most concrete, song-worthy interest in it (an activity, object, animal,',
  'place or game — not a feeling or a trait). Prefer a plain generic word',
  'over a brand name ("video games", not "Minecraft"). Then write a theme',
  'for that interest in the exact JSON shape below, in the same warm, simple,',
  'singable style as the example. Rules: titles are 4 short song-title cores',
  'with no child name in them; chant lines are 4 short rhyming lines a child',
  'can sing, with NO name in them (the song template adds the name); hook is',
  'a 2-5 word chant fragment; intro is a short present-tense phrase; outro',
  'is one warm line ending in "tonight"; hairLine must contain {hair} and',
  'eyeLine must contain {eyes}; hairAlt and eyeAlt are the same lines',
  'without the placeholders. Keep every line wholesome and concrete.',
  'If the text names no concrete interest, answer {"interest": null}.',
  'Answer with JSON only, no commentary.',
].join(' ');

const EXAMPLE = {
  interest: 'trains',
  aliases: ['train', 'railroad', 'locomotive'],
  theme: {
    titles: ['Train Adventure', 'Little Engineer', 'All Aboard Day', 'Train Ride Day'],
    intro: 'rolling down the track',
    chant: ['chugga chugga, choo choo train', 'rolling down the railway line', 'all aboard and wave hello', 'you are our engineer'],
    outro: 'We love you down every track tonight',
    hook: 'choo choo, all aboard',
    hairLine: 'With {hair} hair under an engineer cap',
    hairAlt: 'With an engineer cap and a whistle smile',
    eyeLine: 'And {eyes} eyes watching the countryside',
    eyeAlt: 'And bright eyes watching the countryside',
  },
};

async function createThemeViaLLM(db, brief, fetchImpl) {
  if (!config.LLM_API_KEY) return null;
  const doFetch = fetchImpl || fetch;
  const user = [
    `The buyer wrote: "${String(brief.extraDetails || '').slice(0, 400)}"`,
    `Interests already extracted: ${JSON.stringify(brief.interests || [])}`,
    `Example of the exact output shape: ${JSON.stringify(EXAMPLE)}`,
    'Answer with one JSON object: {"interest": string, "aliases": string[], "theme": {titles, intro, chant, outro, hook, hairLine, hairAlt, eyeLine, eyeAlt}} or {"interest": null}.',
  ].join('\n');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), LLM_TIMEOUT_MS);
  let data;
  try {
    const res = await doFetch(`${config.LLM_BASE_URL}/chat/completions`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.LLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: config.LLM_MODEL,
        temperature: 0.7,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: user },
        ],
      }),
    });
    if (!res.ok) return null;
    data = await res.json();
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
  let parsed;
  try {
    const content = data.choices[0].message.content;
    parsed = JSON.parse(content);
  } catch (_) { return null; }
  if (!parsed || !parsed.interest) return null;
  const key = validInterestKey(parsed.interest);
  if (!key) return null;
  const theme = validateTheme(parsed.theme, brief.childName);
  if (!theme) return null;
  const aliases = Array.isArray(parsed.aliases)
    ? parsed.aliases.map(validInterestKey).filter(Boolean).slice(0, 6)
    : [];
  try {
    const n = db.prepare('SELECT COUNT(*) AS n FROM auto_themes').get().n;
    if (n >= MAX_AUTO_THEMES) return null;
    db.prepare('INSERT OR REPLACE INTO auto_themes (key, aliases_json, theme_json, created_at, uses) VALUES (?, ?, ?, ?, 1)')
      .run(key, JSON.stringify(aliases), JSON.stringify(theme), Date.now());
  } catch (_) { return null; }
  return { key, theme };
}

function logMiss(db, brief) {
  try {
    db.prepare('INSERT INTO theme_misses (extra, interests_json, created_at) VALUES (?, ?, ?)')
      .run(String(brief.extraDetails || '').slice(0, 400), JSON.stringify(brief.interests || []), Date.now());
    db.prepare('DELETE FROM theme_misses WHERE id NOT IN (SELECT id FROM theme_misses ORDER BY id DESC LIMIT ?)')
      .run(MAX_MISSES_KEPT);
  } catch (_) { /* a log must never break a generation */ }
}

// Main entry: a stored or freshly-written theme for this brief, or null.
// Never throws.
async function resolveTheme(db, brief, fetchImpl) {
  try {
    const stored = findStoredTheme(db, brief);
    if (stored) return stored;
    const created = await createThemeViaLLM(db, brief, fetchImpl);
    if (created) return created;
    logMiss(db, brief);
    return null;
  } catch (_) {
    return null;
  }
}

function listThemes(db) {
  try {
    return db.prepare('SELECT key, aliases_json, created_at, uses FROM auto_themes ORDER BY created_at DESC').all()
      .map((r) => ({ key: r.key, aliases: JSON.parse(r.aliases_json || '[]'), created_at: r.created_at, uses: r.uses }));
  } catch (_) { return []; }
}

function listMisses(db) {
  try {
    return db.prepare('SELECT extra, interests_json, created_at FROM theme_misses ORDER BY id DESC LIMIT 50').all()
      .map((r) => ({ extra: r.extra, interests: JSON.parse(r.interests_json || '[]'), created_at: r.created_at }));
  } catch (_) { return []; }
}

function deleteTheme(db, key) {
  try {
    const info = db.prepare('DELETE FROM auto_themes WHERE key = ?').run(cleanText(key));
    return Number(info.changes) > 0;
  } catch (_) { return false; }
}

module.exports = { resolveTheme, findStoredTheme, validateTheme, validInterestKey, listThemes, listMisses, deleteTheme };
