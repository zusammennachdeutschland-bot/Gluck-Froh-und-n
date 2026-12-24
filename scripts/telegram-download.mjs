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

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--grain-id' && argv[i + 1]) out.grainId = argv[++i];
    else if (argv[i] === '--out' && argv[i + 1]) out.out = argv[++i];
  }
  return out;
}

const { grainId, out } = parseArgs(process.argv.slice(2));
if (!grainId || !out) {
  console.error('Usage: node scripts/telegram-download.mjs --grain-id <id> --out <path>');
  process.exit(1);
}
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
  console.error(`telegram-download failed for ${grainId}: ${sanitizeLogText(err?.message || String(err))}`);
  process.exit(1);
}
