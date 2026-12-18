/**
 * Publishes the OTA web bundle for the Android app (see src/shared/otaUpdate.ts).
 * Runs after `vite build` on Vercel only (VERCEL env), so the APK build never
 * embeds a copy of itself. Writes dist/ota/bundle.zip (the web bundle) and
 * dist/ota/manifest.json { version, url, checksum } where version is the git
 * commit SHA — the same value vite bakes in as __OTA_VERSION__.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

if (!process.env.VERCEL && !process.env.GITHUB_ACTIONS && !process.env.OTA_FORCE) {
  console.log('[ota] skipped (not a Vercel/GitHub build)');
  process.exit(0);
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');
const version =
  process.env.OTA_VERSION ||
  process.env.VERCEL_GIT_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  'bundled';

const SKIP = (rel) =>
  rel.startsWith('ota/') || rel === 'server.cjs' || rel.startsWith('server.cjs.') || rel.endsWith('.map') ||
  // Unused on Android (pruned from the APK too) — smaller OTA = fewer
  // dropouts. pwa-192x192.png is KEPT: MediaSession artwork references it.
  rel === 'logo.svg' || rel === 'logo.png' || rel === 'alsunLogo.svg' ||
  rel === 'assets/games/asset_provenance.json' ||
  rel === 'pwa-maskable-512x512.png' || rel === 'apple-touch-icon.png' ||
  // FIX165-F (review25 P3): Windows Electron icon — unused on Android
  // (pruned from the APK / gradle-ignored too), keep it out of OTA.
  rel === 'icon.ico';

function walk(dir, base = '') {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...walk(path.join(dir, entry.name), rel));
    else if (!SKIP(rel)) out.push(rel);
  }
  return out;
}

// Minimal zip writer (deflate) — no extra dependency.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const files = walk(dist).sort();
const chunks = [];
const central = [];
let offset = 0;
for (const rel of files) {
  const data = fs.readFileSync(path.join(dist, rel));
  const compressed = zlib.deflateRawSync(data, { level: 9 });
  const name = Buffer.from(rel, 'utf8');
  const crc = crc32(data);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6); // UTF-8 names
  local.writeUInt16LE(8, 8); // deflate
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(compressed.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  chunks.push(local, name, compressed);

  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0);
  cen.writeUInt16LE(20, 4);
  cen.writeUInt16LE(20, 6);
  cen.writeUInt16LE(0x800, 8);
  cen.writeUInt16LE(8, 10);
  cen.writeUInt32LE(crc, 16);
  cen.writeUInt32LE(compressed.length, 20);
  cen.writeUInt32LE(data.length, 24);
  cen.writeUInt16LE(name.length, 28);
  cen.writeUInt32LE(offset, 42);
  central.push(cen, name);
  offset += local.length + name.length + compressed.length;
}
const centralBuf = Buffer.concat(central);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(files.length, 8);
end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(centralBuf.length, 12);
end.writeUInt32LE(offset, 16);
const zip = Buffer.concat([...chunks, centralBuf, end]);

const otaDir = path.join(dist, 'ota');
fs.mkdirSync(otaDir, { recursive: true });
fs.writeFileSync(path.join(otaDir, 'bundle.zip'), zip);
const manifest = {
  version,
  url: 'https://github.com/zusammennachdeutschland-bot/Gluck-Froh-und-n/releases/download/ota-latest/bundle.zip',
  checksum: crypto.createHash('sha256').update(zip).digest('hex'),
  size: zip.length,
  builtAt: new Date().toISOString(),
};
fs.writeFileSync(path.join(otaDir, 'manifest.json'), JSON.stringify(manifest));
console.log(`[ota] bundle ${version.slice(0, 8)} ${(zip.length / 1048576).toFixed(1)}MB, ${files.length} files`);
