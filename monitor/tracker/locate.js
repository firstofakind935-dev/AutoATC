#!/usr/bin/env node
// Where is this aircraft? Reads the in-game PTFS minimap from a screenshot and gives the position on the world-map
// grid (mapGrid.js: origin at the map's centre, 1 unit = 0.02 px, x right, y up) plus the nearest named places.
//
//   node monitor/tracker/locate.js screenshot.jpg            a whole screen: the minimap is found on it
//   node monitor/tracker/locate.js minimap.png --minimap     just the minimap
//   ... --out where.png                                      also save the world map with the position marked
//   ... --json                                               print JSON only
const fs = require('fs');
const path = require('path');
const jpeg = require('jpeg-js');
const { PNG } = require('pngjs');
const { findMinimap, blankButtons } = require('./lib/minimapFinder');
const { fixFromMinimap } = require('./lib/mapFix');
const { createLocator } = require('./lib/featureLocator');
const grid = require('./mapGrid');

function readImage(file) {
  const buf = fs.readFileSync(file);
  if (buf[0] === 0x89 && buf[1] === 0x50) {
    const p = PNG.sync.read(buf);
    return { width: p.width, height: p.height, data: new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.length) };
  }
  const j = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 512 });
  return { width: j.width, height: j.height, data: new Uint8ClampedArray(j.data.buffer, j.data.byteOffset, j.data.length) };
}

function crop(img, { x, y, w, h }) {
  const out = new Uint8ClampedArray(w * h * 4);
  for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4);
  return { width: w, height: h, data: out };
}

function shrink(img, maxWidth) {
  if (img.width <= maxWidth) return img;
  const s = maxWidth / img.width, w = Math.round(img.width * s), h = Math.round(img.height * s), out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (Math.min(img.height - 1, Math.floor(y / s)) * img.width + Math.min(img.width - 1, Math.floor(x / s))) * 4;
    out.set(img.data.subarray(i, i + 4), (y * w + x) * 4);
  }
  return { width: w, height: h, data: out };
}

/** Screenshot (or minimap) -> {ok, x, y, px, py, island, nearest, score, method, minimap} | {ok:false, reason}. */
async function locate(image, { minimapOnly = false, locator = createLocator() } = {}) {
  let mini = image, rect = null;
  if (!minimapOnly) {
    rect = findMinimap(image);
    if (!rect) return { ok: false, reason: 'no minimap found on the screenshot (keep the PTFS minimap open)' };
    mini = crop(image, rect);
  }
  const fix = await fixFromMinimap(blankButtons(shrink(mini, 1100)), { locator });
  if (fix.error) return { ok: false, reason: fix.error, minimap: rect };
  // below the position filter's trust level (positionFilter.js TRUST_SCORE) - e.g. a coastline-only guess - it's not a fix
  if (fix.score < 0.75) return { ok: false, reason: `only a weak match (${Math.round(fix.score * 100)}%, ${fix.method}) - not trusted`, minimap: rect };
  const g = grid.pictureNmToGrid(fix.xNm, fix.yNm); // the raw match on the world-map picture: no game frame involved
  return { ok: true, ...grid.describe(g.x, g.y), score: +fix.score.toFixed(2), method: fix.method, minimap: rect };
}

/** The world map with the position marked (a red ring and cross). */
function drawOn(result, file) {
  const map = PNG.sync.read(fs.readFileSync(path.join(__dirname, '..', 'public', '365radar', 'public', 'assets', 'world-map.png')));
  const put = (x, y) => {
    if (x < 0 || y < 0 || x >= map.width || y >= map.height) return;
    const i = (y * map.width + x) * 4;
    map.data[i] = 255; map.data[i + 1] = 40; map.data[i + 2] = 40; map.data[i + 3] = 255;
  };
  const cx = Math.round(result.px), cy = Math.round(result.py);
  for (let a = 0; a < 360; a += 0.5) for (const r of [13, 14, 15]) put(Math.round(cx + r * Math.cos(a * Math.PI / 180)), Math.round(cy + r * Math.sin(a * Math.PI / 180)));
  for (let d = -22; d <= 22; d++) for (const t of [-1, 0, 1]) { put(cx + d, cy + t); put(cx + t, cy + d); }
  fs.writeFileSync(file, PNG.sync.write(map));
}

if (require.main === module) {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--out');
  if (!file) { console.error('usage: node monitor/tracker/locate.js <screenshot.jpg|png> [--minimap] [--out marked.png] [--json]'); process.exit(2); }
  const out = args.includes('--out') ? args[args.indexOf('--out') + 1] : null;
  locate(readImage(file), { minimapOnly: args.includes('--minimap') }).then((r) => {
    if (args.includes('--json')) console.log(JSON.stringify(r, null, 1));
    else if (!r.ok) console.log(`Not found: ${r.reason}`);
    else {
      console.log(`Grid x ${r.x}, y ${r.y}  (picture pixel ${r.px}, ${r.py})  match ${Math.round(r.score * 100)}% (${r.method})`);
      console.log(`On: ${r.island || 'open water'}`);
      for (const n of r.nearest) console.log(`  ${n.where}  (${n.type})`);
    }
    if (out && r.ok) { drawOn(r, out); if (!args.includes('--json')) console.log(`Marked map: ${out}`); }
    process.exit(r.ok ? 0 : 1);
  }).catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { locate, readImage };
