'use strict';
// Compact QR -> SVG. Runs of dark modules are merged horizontally AND
// vertically into rectangles, then serialized as a single SVG <path>
// (M x y h w v h h-w Z per rectangle, ~19 chars each). This is what keeps
// the Lob letter HTML under Lob's 10,000-character limit: a naive
// per-module SVG of a QR code runs ~17k characters; this version is ~4-5k.
const QRCode = require('qrcode');

function qrRunLengthSvg(text, { displaySize = 180 } = {}) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'L' });
  const size = qr.modules.size;
  const data = qr.modules.data;
  const quiet = 4;
  const total = size + quiet * 2;

  // Horizontal runs per row: list of [x, width].
  const rowRuns = [];
  for (let y = 0; y < size; y++) {
    const runs = [];
    let start = -1;
    for (let x = 0; x <= size; x++) {
      const dark = x < size && data[y * size + x] === 1;
      if (dark && start < 0) start = x;
      if (!dark && start >= 0) { runs.push([start, x - start]); start = -1; }
    }
    rowRuns.push(runs);
  }
  // Merge identical runs on consecutive rows into taller rectangles.
  const rects = []; // [x, y, w, h]
  let active = new Map(); // key "x,w" -> rect
  for (let y = 0; y < size; y++) {
    const next = new Map();
    for (const [x, w] of rowRuns[y]) {
      const key = `${x},${w}`;
      if (active.has(key)) {
        const r = active.get(key); r[3] += 1; next.set(key, r);
      } else {
        const r = [x, y, w, 1]; rects.push(r); next.set(key, r);
      }
    }
    active = next;
  }
  let d = '';
  for (const [x, y, w, h] of rects) {
    d += `M${x + quiet} ${y + quiet}h${w}v${h}h${-w}Z`;
  }
  return `<svg width="${displaySize}" height="${displaySize}" viewBox="0 0 ${total} ${total}"><rect width="${total}" height="${total}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}

module.exports = { qrRunLengthSvg };
