// Makes the two static texture tiles of release 13.1 (design/design-system.md, "Textures"). Run once with Node from the
// project root: node assets/make-textures.js. No packages: PNG files are written with Node's zlib. The noise is seeded, so
// the same files come out every time, and it wraps at the tile's edges, so the tiles repeat without seams.
//
//   assets/grain.png  Vellum grain, 256 x 256: light speckles, at most 5% opaque, denser in some patches than others so it
//                     does not read as an even film (only the board sheet and the popup background; since the 13.1 follow-up).
//   assets/ink.png    Ink mask for stamps, 64 x 64: mostly solid with small gaps (alpha = -2.4 x noise + 2.1, as in the
//                     mockup's "ink" filter), used as a CSS mask so the stamp's fill breaks up while its edges stay straight.
//                     A CSS mask image is fetched with CORS, which a page opened from file:// cannot pass, so styles.css
//                     carries this tile inline: the script rewrites its --ink-mask line (a data: URL) to match.
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');

let SIZE = 256;

// A small seeded generator (mulberry32).
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Value noise on a lattice of `cell` pixels that wraps at SIZE: smooth (smoothstep) between random lattice values.
function valueNoise(cell, seed) {
  const n = SIZE / cell, r = rng(seed), lat = [];
  for (let i = 0; i < n * n; i++) lat.push(r());
  const at = function (x, y) { return lat[((y % n) + n) % n * n + ((x % n) + n) % n]; };
  const s = function (t) { return t * t * (3 - 2 * t); };
  const out = new Float64Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const gx = x / cell, gy = y / cell, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = s(gx - x0), fy = s(gy - y0);
      const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx, b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
      out[y * SIZE + x] = a + (b - a) * fy;
    }
  }
  return out;
}
// Octaves [cell, weight] summed, then stretched to mean 0.5 and the given spread (standard deviation).
function fractal(octaves, seed, spread) {
  const sum = new Float64Array(SIZE * SIZE);
  octaves.forEach(function (o, i) { const v = valueNoise(o[0], seed + i * 101); for (let k = 0; k < sum.length; k++) sum[k] += v[k] * o[1]; });
  let mean = 0, sq = 0;
  for (let k = 0; k < sum.length; k++) mean += sum[k];
  mean /= sum.length;
  for (let k = 0; k < sum.length; k++) sq += (sum[k] - mean) * (sum[k] - mean);
  const sd = Math.sqrt(sq / sum.length);
  for (let k = 0; k < sum.length; k++) sum[k] = 0.5 + (sum[k] - mean) / sd * spread;
  return sum;
}
const clamp01 = function (v) { return Math.max(0, Math.min(1, v)); };

// PNG (RGBA, 8 bits) with Node's zlib and a CRC-32 table.
const CRC = (function () { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
function crc32(buf) { let c = 0xFFFFFFFF; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
function chunk(type, data) {
  const len = Buffer.alloc(4), crc = Buffer.alloc(4), td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  len.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4); ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1));
  for (let y = 0; y < SIZE; y++) { raw[y * (SIZE * 4 + 1)] = 0; rgba.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4); }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
function write(name, alphaOf, rgb) {
  const buf = Buffer.alloc(SIZE * SIZE * 4);
  for (let k = 0; k < SIZE * SIZE; k++) {
    buf[k * 4] = rgb[0]; buf[k * 4 + 1] = rgb[1]; buf[k * 4 + 2] = rgb[2];
    buf[k * 4 + 3] = Math.round(clamp01(alphaOf(k)) * 255);
  }
  const file = path.join(__dirname, name);
  fs.writeFileSync(file, png(buf));
  return file;
}

// Vellum grain: fine speckle (1 and 2 pixel features) in the ink colour, alpha up to 5%, scaled by a slow density field
// (64 and 32 pixel cells) between a quarter and the full strength, so the paper has thicker and thinner patches.
SIZE = 256;
const grain = fractal([[1, 0.6], [2, 0.3], [4, 0.1]], 4, 0.18);
const density = fractal([[64, 0.6], [32, 0.4]], 7, 0.22);
write('grain.png', function (k) { return 0.05 * clamp01((grain[k] - 0.3) / 0.6) * (0.25 + 0.75 * clamp01((density[k] - 0.2) / 0.6)); }, [242, 238, 255]);

// Ink: the alpha of the stamp, -2.4 x noise + 2.1 (so most of it is solid ink and the highest noise leaves small gaps),
// in 9 steps so the inline copy stays small.
SIZE = 64;
// The noise sits a little below the mockup's (mean .44, spread .12): about two thirds of the tile is solid, and only the
// highest specks (1 to 2 percent) drop below half.
const ink = fractal([[1, 0.45], [2, 0.35], [8, 0.2]], 9, 0.12).map(function (v) { return v - 0.06; });
const inkFile = write('ink.png', function (k) { return Math.round(clamp01(-2.4 * ink[k] + 2.1) * 8) / 8; }, [0, 0, 0]);
const cssFile = path.join(__dirname, '..', 'styles.css'), css = fs.readFileSync(cssFile, 'utf8');
const line = /^(\s*--ink-mask: url\(")data:image\/png;base64,[A-Za-z0-9+/=]*("\);.*)$/m;
if (!line.test(css)) throw new Error('styles.css has no --ink-mask line to update');
fs.writeFileSync(cssFile, css.replace(line, function (m, a, b) { return a + 'data:image/png;base64,' + fs.readFileSync(inkFile).toString('base64') + b; }));

console.log('wrote assets/grain.png (256 x 256), assets/ink.png (64 x 64) and the --ink-mask line in styles.css');
