'use strict';
// What a picture file is and how many pixels it has, read from its first bytes: a PNG or a JPEG, which is what a cover is made of.
// Anything else is `null`: Press does not guess at it. The file comes from outside, so every length is checked.

function imageInfo(data) {
  const bytes = Buffer.isBuffer(data) ? data : Buffer.from(data ?? []);
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && bytes.toString('latin1', 12, 16) === 'IHDR') {
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    // A PNG has transparency if its colour type has an alpha channel (4 or 6) or it carries a tRNS chunk.
    let alpha = [4, 6].includes(bytes[25]);
    for (let at = 8; !alpha && at + 12 <= bytes.length;) {
      const kind = bytes.toString('latin1', at + 4, at + 8);
      if (kind === 'tRNS') alpha = true;
      if (kind === 'IDAT' || kind === 'IEND') break;
      at += 12 + bytes.readUInt32BE(at);
    }
    return width > 0 && height > 0 ? { type: 'png', width, height, alpha } : null;
  }
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let at = 2;
    while (at + 4 <= bytes.length) {
      if (bytes[at] !== 0xff) return null;
      const marker = bytes[at + 1];
      if (marker === 0xff) { at += 1; continue; }
      if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) { at += 2; continue; }
      const length = bytes.readUInt16BE(at + 2);
      if (length < 2) return null;
      // The start-of-frame markers hold the size; 0xc4, 0xc8 and 0xcc are not frames.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (at + 9 > bytes.length) return null;
        const height = bytes.readUInt16BE(at + 5);
        const width = bytes.readUInt16BE(at + 7);
        return width > 0 && height > 0 ? { type: 'jpeg', width, height, alpha: false } : null;
      }
      at += 2 + length;
    }
  }
  return null;
}

module.exports = { imageInfo };
