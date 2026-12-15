'use strict';
// Suno v6 via BeatAPI — mirrors the custom.beatapi connector helpers:
//   POST https://api.beatapi.io/v1/audios/tasks   (Bearer key)
//   GET  https://api.beatapi.io/v1/tasks/{task_id}
// Tracks land at data.output.tracks[].audio_url (MP3, hosted >= 72h), so we
// download finished takes into our own blob storage immediately.
const fs = require('fs');
const path = require('path');
const config = require('./config');
const db = require('./db');

const STUCK_MS = 20 * 60 * 1000; // honest failed state after 20 minutes

function headers() {
  return {
    Authorization: `Bearer ${config.BEATAPI_API_KEY}`,
    'Content-Type': 'application/json',
  };
}

async function submitGeneration(genId, song) {
  if (!config.BEATAPI_API_KEY) throw new Error('BEATAPI_API_KEY is not configured');
  const payload = {
    action: 'generate',
    custom_mode: true,
    duration: 150,
    model: 'suno-v6',
    negative_tags: song.negativeTags,
    prompt: song.lyrics,
    style: song.style,
    title: song.title,
    vocal_gender: song.vocalGender,
  };
  const res = await fetch(`${config.BEATAPI_BASE}/v1/audios/tasks`, {
    method: 'POST',
    headers: headers(),
    body: JSON.stringify(payload),
    redirect: 'manual',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`BeatAPI submit failed (${res.status})`);
  const taskId = findTaskId(body);
  if (!taskId) throw new Error('BeatAPI did not return a task id');
  db.prepare('UPDATE generations SET task_id = ?, updated_at = ? WHERE id = ?')
    .run(taskId, Date.now(), genId);
  return taskId;
}

function findTaskId(obj) {
  if (!obj || typeof obj !== 'object') return null;
  for (const k of ['task_id', 'taskId']) if (typeof obj[k] === 'string') return obj[k];
  if (obj.data && typeof obj.data.id === 'string') return obj.data.id;
  if (typeof obj.id === 'string' && obj.id.startsWith('task_')) return obj.id;
  for (const v of Object.values(obj)) { const r = findTaskId(v); if (r) return r; }
  return null;
}

function statusOf(obj) {
  if (!obj || typeof obj !== 'object') return null;
  const s = obj.status || obj.state || (obj.data && (obj.data.status || obj.data.stage));
  return typeof s === 'string' ? s.toLowerCase() : null;
}

function extractTracks(obj) {
  const tracks = obj && obj.data && obj.data.output && Array.isArray(obj.data.output.tracks)
    ? obj.data.output.tracks : [];
  return tracks
    .filter((t) => t && typeof t.audio_url === 'string' && t.audio_url.includes('.mp3'))
    .slice(0, 2)
    .map((t) => ({ url: t.audio_url, title: t.title || null, duration: t.duration || null }));
}

async function downloadTrack(url, dest) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new Error(`download HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 100 * 1024) throw new Error('download suspiciously small');
      fs.writeFileSync(dest, buf);
      return buf.length;
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error('download failed');
}

// Poll one generation's BeatAPI task once and advance its state.
// Idempotent: a ready generation is never rewritten.
async function pollGeneration(gen) {
  if (gen.status !== 'generating' || !gen.task_id) return gen;
  let task;
  try {
    const res = await fetch(`${config.BEATAPI_BASE}/v1/tasks/${gen.task_id}`, {
      headers: headers(), redirect: 'manual',
    });
    if (!res.ok) throw new Error(`poll HTTP ${res.status}`);
    task = await res.json();
  } catch (e) {
    // Transient poll failure: leave it generating unless it is truly stuck.
    if (Date.now() - gen.created_at > STUCK_MS) markFailed(gen.id, 'Generation timed out');
    return getGeneration(gen.id);
  }
  const st = statusOf(task);
  const tracks = extractTracks(task);
  if (tracks.length && ['succeeded', 'success', 'completed', 'complete', 'finished', 'done'].includes(st || '')) {
    try {
      const dir = path.join(config.BLOB_DIR, `gen-${gen.id}`);
      fs.mkdirSync(dir, { recursive: true });
      const ins = db.prepare(
        'INSERT OR REPLACE INTO takes (generation_id, idx, title, duration, blob_path) VALUES (?, ?, ?, ?, ?)');
      for (let i = 0; i < tracks.length; i++) {
        const dest = path.join(dir, `take-${i + 1}.mp3`);
        await downloadTrack(tracks[i].url, dest);
        ins.run(gen.id, i, tracks[i].title, tracks[i].duration, dest);
      }
      db.prepare("UPDATE generations SET status = 'ready', updated_at = ? WHERE id = ? AND status = 'generating'")
        .run(Date.now(), gen.id);
    } catch (e) {
      // Download broke: leave generating so the next read retries (self-heal),
      // unless the generation is past the honest-failure deadline.
      if (Date.now() - gen.created_at > STUCK_MS) markFailed(gen.id, 'Download failed');
    }
  } else if (['failed', 'error', 'cancelled', 'canceled'].includes(st || '')) {
    markFailed(gen.id, 'The song service could not finish this one');
  } else if (Date.now() - gen.created_at > STUCK_MS) {
    markFailed(gen.id, 'Generation timed out');
  }
  return getGeneration(gen.id);
}

function markFailed(id, error) {
  db.prepare("UPDATE generations SET status = 'failed', error = ?, updated_at = ? WHERE id = ? AND status = 'generating'")
    .run(error, Date.now(), id);
}

function getGeneration(id) {
  const gen = db.prepare('SELECT * FROM generations WHERE id = ?').get(id);
  if (!gen) return null;
  gen.takes = db.prepare('SELECT * FROM takes WHERE generation_id = ? ORDER BY idx').all(id);
  return gen;
}

// Self-healing sweep: called on reads and on a timer. Any generation still
// 'generating' gets one poll; finished tasks complete, dead ones fail honestly.
async function sweepStuck() {
  const rows = db.prepare("SELECT * FROM generations WHERE status = 'generating'").all();
  for (const row of rows) {
    try { await pollGeneration(row); } catch (_) { /* next sweep retries */ }
  }
}

module.exports = { submitGeneration, pollGeneration, getGeneration, sweepStuck };
