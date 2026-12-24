// Makes the tab icon: one housing box hanging on a line between two poles, in the game's colours. Run with Node from the
// project root: node assets/make-icon.js. No packages: the PNG is written with Node's zlib.
//
//   assets/icon.svg      what browsers use, drawn on a 16 x 16 grid so every edge is sharp at 16, 32 and 128 px
//   assets/icon-32.png   the same at 32 x 32, for browsers without SVG icons
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');

const UNITS = 16;
// [x, y, width, height, colour], back to front; whole units only.
const PARTS = [
  [0, 0, 16, 16, '#1B1729'],  // the sheet
  [1, 4, 14, 1, '#D6CEF5'],   // the line
  [2, 2, 1, 13, '#B79BFF'], [13, 2, 1, 13, '#B79BFF'], // the poles
  [4, 5, 8, 7, '#F2EEFF'], [5, 6, 6, 5, '#7C5CFF']     // the box
];

function svg() {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges">' +
    PARTS.map(([x, y, w, h, c]) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + c + '"/>').join('') + '</svg>\n';
}
function crc(buf) {
  let c = 0xffffffff;
  for (const b of buf) { c ^= b; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; }
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}
function png(size) {
  const k = size / UNITS, rows = Buffer.alloc(size * (size * 3 + 1)); // each row starts with filter type 0
  PARTS.forEach(([x, y, w, h, c]) => {
    const rgb = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (let py = y * k; py < (y + h) * k; py++) for (let px = x * k; px < (x + w) * k; px++) rgb.forEach((v, i) => { rows[py * (size * 3 + 1) + 1 + px * 3 + i] = v; });
  });
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2; // 8 bits, RGB
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(__dirname, 'icon.svg'), svg());
fs.writeFileSync(path.join(__dirname, 'icon-32.png'), png(32));
console.log('assets/icon.svg, assets/icon-32.png');
