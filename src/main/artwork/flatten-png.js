'use strict';
// A PNG with see-through parts, laid on white: print files keep no transparency, and a screenshot or a map often has some.
// Reads what such pictures usually are (8 or 16 bits, not interlaced; with an alpha channel, or a palette with tRNS) and
// gives null for anything else.
const zlib = require('node:zlib');

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const MAX_PIXELS = 40e6;

const TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc(bytes) {
  let c = 0xffffffff;
  for (const byte of bytes) c = TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc(body), body.length + 4);
  return out;
}

function unfiltered(raw, rows, rowBytes, step) {
  const out = Buffer.alloc(rows * rowBytes);
  for (let y = 0; y < rows; y += 1) {
    const filter = raw[y * (rowBytes + 1)];
    if (filter > 4) return null;
    for (let x = 0; x < rowBytes; x += 1) {
      const at = y * rowBytes + x;
      const left = x >= step ? out[at - step] : 0;
      const up = y ? out[at - rowBytes] : 0;
      const corner = y && x >= step ? out[at - rowBytes - step] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      out[at] = (raw[y * (rowBytes + 1) + 1 + x] + guess) & 0xff;
    }
  }
  return out;
}

function flattenPng(bytes) {
  try {
    if (!bytes.subarray(0, 8).equals(SIGNATURE)) return null;
    const parts = { IDAT: [] };
    for (let at = 8; at + 12 <= bytes.length;) {
      const length = bytes.readUInt32BE(at);
      const type = bytes.toString('latin1', at + 4, at + 8);
      const data = bytes.subarray(at + 8, at + 8 + length);
      if (type === 'IDAT') parts.IDAT.push(data);
      else parts[type] = data;
      at += 12 + length;
    }
    const head = parts.IHDR;
    const [width, height, depth, colour, interlace] = [head.readUInt32BE(0), head.readUInt32BE(4), head[8], head[9], head[12]];
    if (interlace || !width || !height || width * height > MAX_PIXELS) return null;
    const channels = { 3: 1, 4: 2, 6: 4 }[colour];
    if (!channels || !(depth === 8 || (colour !== 3 && depth === 16) || (colour === 3 && [1, 2, 4].includes(depth)))) return null;
    const rowBytes = Math.ceil((width * channels * depth) / 8);
    const raw = zlib.inflateSync(Buffer.concat(parts.IDAT), { maxOutputLength: height * (rowBytes + 1) });
    if (raw.length < height * (rowBytes + 1)) return null;
    const pixels = unfiltered(raw, height, rowBytes, Math.max(1, (channels * depth) / 8));
    if (!pixels) return null;
    const grey = colour === 4;
    const out = grey ? 1 : 3;
    const flat = Buffer.alloc(height * (width * out + 1));
    const over = (value, alpha) => Math.round((value * alpha + 255 * (255 - alpha)) / 255);
    const wide = depth === 16 ? 2 : 1;
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const to = y * (width * out + 1) + 1 + x * out;
        if (colour === 3) {
          const bit = x * depth;
          const index = (pixels[y * rowBytes + (bit >> 3)] >> (8 - depth - (bit % 8))) & ((1 << depth) - 1);
          const alpha = parts.tRNS && index < parts.tRNS.length ? parts.tRNS[index] : 255;
          for (let c = 0; c < 3; c += 1) flat[to + c] = over(parts.PLTE[index * 3 + c], alpha);
        } else {
          const from = y * rowBytes + x * channels * wide;
          const alpha = pixels[from + (channels - 1) * wide];
          for (let c = 0; c < out; c += 1) flat[to + c] = over(pixels[from + c * wide], alpha);
        }
      }
    }
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header[8] = 8;
    header[9] = grey ? 0 : 2;
    return Buffer.concat([SIGNATURE, chunk('IHDR', header), chunk('IDAT', zlib.deflateSync(flat)), chunk('IEND', Buffer.alloc(0))]);
  } catch {
    return null;
  }
}

module.exports = { flattenPng };
