#!/usr/bin/env node
'use strict';
/**
 * Ensure public/icon.ico exists (Electron Windows icon).
 * The .ico is a binary asset that cannot ride the text-only connector
 * push, so it is generated deterministically from the tracked
 * public/icon.png: a single-entry ICO wrapping the PNG (valid for
 * 256px+ entries). Runs from `prepare` and from review20Build test.
 * An existing valid icon.ico is left untouched.
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const icoPath = path.join(root, 'public', 'icon.ico');
const pngPath = path.join(root, 'public', 'icon.png');

function isValidIco(buf) {
  return buf.length > 1000 && buf.readUInt16LE(0) === 0 &&
    buf.readUInt16LE(2) === 1 && buf.readUInt16LE(4) >= 1;
}

if (fs.existsSync(icoPath) && isValidIco(fs.readFileSync(icoPath))) {
  process.exit(0);
}
const png = fs.readFileSync(pngPath);
if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) {
  console.error('ensure_icon_ico: public/icon.png is not a PNG');
  process.exit(1);
}
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // one entry
const entry = Buffer.alloc(16);
entry[0] = 0; // width 256
entry[1] = 0; // height 256
entry[2] = 0; // palette
entry[3] = 0; // reserved
entry.writeUInt16LE(1, 4); // planes
entry.writeUInt16LE(32, 6); // bits per pixel
entry.writeUInt32LE(png.length, 8); // image size
entry.writeUInt32LE(6 + 16, 12); // image offset
fs.writeFileSync(icoPath, Buffer.concat([header, entry, png]));
console.log('ensure_icon_ico: generated public/icon.ico from icon.png');
