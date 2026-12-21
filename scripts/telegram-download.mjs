#!/usr/bin/env node
/**
 * telegram-download — download ONE Grain recording to a file.
 *
 * Thin driver around scripts/grainMirrorCommon.mjs: it reuses
 * fetchGrainRecordingDetails() + downloadRecording() — including the rule
 * that the Authorization header is NEVER forwarded to the signed-URL host
 * — so the Telegram mirror downloads exactly the way the YouTube /
 * Dailymotion mirrors do. The Python runner (scripts/telegram-mirror.py)
 * calls this per recording; it never downloads Grain files itself.
 *
 * Usage: node scripts/telegram-download.mjs --grain-id <id> --out <path>
 * Prints one JSON line on success: {"grainId","bytes","path"}.
 * Exit 1 with a sanitized message on stderr on failure (never prints the
 * signed download URL or the token).
 *
 * Env: GRAIN_API_TOKEN (same secret as the other mirrors).
 * Import-time dependency-free (grainMirrorCommon loads firebase-admin
 * only inside initFirestore(), which this driver never calls).
 */

import fs from 'node:fs';
import path from 'node:path';
import { downloadRecording, fetchGrainRecordingDetails, sanitizeLogText } from './grainMirrorCommon.mjs';

// Review23 round20: a flag was accepted as another flag's value
// (--grain-id --out --out x downloaded id "--out"), duplicate flags
// silently last-won, unknown args were ignored, and an unvalidated id
// (newline/control) was interpolated raw into the stderr log line —
// log forgery in public Actions logs. Strict parse + id charset, and
// the id is never echoed back on a parse failure.
const GRAIN_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const flag = argv[i];
    if (flag !== '--grain-id' && flag !== '--out') return null;
    const key = flag === '--grain-id' ? 'grainId' : 'out';
    const value = argv[i + 1];
    if (out[key] !== undefined) return null; // duplicate flag
    if (!value || value.startsWith('--')) return null; // missing / flag-as-value
    out[key] = value;
    i++;
  }
  if (!out.grainId || !out.out || !GRAIN_ID_RE.test(out.grainId)) return null;
  return out;
}

const parsed = parseArgs(process.argv.slice(2));
if (!parsed) {
  console.error('Usage: node scripts/telegram-download.mjs --grain-id <id> --out <path>');
  process.exit(1);
}
const { grainId, out } = parsed;
const token = (process.env.GRAIN_API_TOKEN || '').trim();
if (!token) {
  console.error('Missing GRAIN_API_TOKEN');
  process.exit(1);
}

try {
  // Resolve through the list endpoint first (same as the other mirrors):
  // it validates the id exists and gives the title for the log line.
  const rec = await fetchGrainRecordingDetails(token, grainId);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  const bytes = await downloadRecording(token, grainId, out);
  console.log(JSON.stringify({ grainId, bytes, path: out }));
} catch (err) {
  console.error(`telegram-download failed for ${sanitizeLogText(grainId)}: ${sanitizeLogText(err?.message || String(err))}`);
  process.exit(1);
}
