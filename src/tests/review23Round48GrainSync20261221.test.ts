import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R48 Grain/Zoom/sync/OTA/storage — NEW beyond R47:
 * (1) mirror parity: runner (grainMirrorCommon+Python, R47) accepts
 *     Arabic-weekday / en-em-dash / dot-time / seconds / Arabic-digit
 *     standardized titles, but recordingMirrorCore.isStandardized-
 *     MirrorTitle rejected them — library never queued what the
 *     runner would upload.
 * (2) redact: Grain 'client_secret: v' colon-space + zak= leaked
 *     (Zoom/common already clean); Python 'zak: v' leaked.
 * (3) privacy: transcriptText/transcriptSegments/grainTranscript
 *     survived sanitizeEntityForGrainPrivacy into sync/backup.
 * (4) composer: 'الواجب: حل…' label, Lesson:/Stunde: title labels,
 *     (1)/[1] markers kept; score 4/5 + 16/20 dropped.
 * (5) Grain token paste 'token: x' / 'API key: x' kept the label.
 * (6) OTA size '5.242.880' / '5_242_880' read null.
 * (7) storage: Zoom records/history + Grain matches keys not heavy
 *     (mirrored into full localStorage).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round48GrainSync20261221.test.ts */
const mem = new Map<string, string>();
const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' } };
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
let n = 0; const ok = (c: any, m: string) => { assert.ok(c, m); n++; };
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
const SECRET = 'ZZSECRETZZ9';

// (1) mirror parity core vs runner
const mirror: any = await import('../shared/recordingMirrorCore');
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
for (const t of ['الاثنين - 19:00 - Grade 8', 'Monday – 19:00 – Grade 8',
  'Monday — 19:00 — Grade 8', 'Monday - 19.00 - Grade 8',
  'Monday - 19:00:30 - Grade 8', 'الاثنين - ٧:٠٠ - Grade 8',
  'Monday - 19:00 - Grade 8']) {
  eq(mirror.isStandardizedMirrorTitle(t), common.isStandardizedMirrorTitle(t),
    `mirror core/runner parity: ${t}`);
  eq(mirror.isStandardizedMirrorTitle(t), true, `mirror standardized accepted: ${t}`);
}
for (const t of ['Monday - 19:00:99 - Grade 8', 'Monday - 25:00 - Grade 8',
  'Random title', 'Monday - 19:00 - ']) {
  eq(mirror.isStandardizedMirrorTitle(t), false, `mirror nonstandard rejected: ${t}`);
}

// (2) redaction
const grain: any = await import('../services/grainService');
for (const tpl of ['client_secret: ', 'refresh_token: ', 'api-key: ',
  'password: ', 'access_token: ', 'x-api-key: ', 'zak=', 'zak: ']) {
  ok(!grain.redactGrainSecrets(tpl + SECRET).includes(SECRET),
    `grain redact colon/zak: ${tpl.trim()}`);
}
const pySrc = src('../../scripts/telegram-mirror.py');
ok(/zak\|pwd/.test(pySrc) && pySrc.includes('[:=]'),
  'py zak colon sanitize pin');

// (3) transcript privacy
const clean = grain.sanitizeEntityForGrainPrivacy({ id: '1',
  transcriptText: 'T', transcriptSegments: ['T'], grainTranscript: 'T',
  providedTranscript: 'T', transcripts: ['T'],
  hasTranscript: true, transcriptStatus: 'ready',
  nested: { transcriptText: 'T', keep: 1 }, note: 'keep' });
eq(clean.transcriptText, undefined, 'privacy transcriptText stripped');
eq(clean.transcriptSegments, undefined, 'privacy transcriptSegments stripped');
eq(clean.grainTranscript, undefined, 'privacy grainTranscript stripped');
eq(clean.providedTranscript, undefined, 'privacy providedTranscript stripped');
eq(clean.transcripts, undefined, 'privacy transcripts stripped');
eq(clean.hasTranscript, true, 'privacy hasTranscript boolean kept');
eq(clean.transcriptStatus, 'ready', 'privacy transcriptStatus kept');
eq(clean.nested.transcriptText, undefined, 'privacy nested transcriptText stripped');
eq(clean.nested.keep, 1, 'privacy nested keep');
eq(clean.note, 'keep', 'privacy note kept');

// (4) composer
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureHomeworkOptions(['الواجب: حل صفحة 5', '(1) اكتب الكلمات',
  '[2] اقرأ النص']).join('|'), 'حل صفحة 5|اكتب الكلمات|اقرأ النص',
  'composer homework label + paren/bracket markers');
eq(comp.parseLectureTitleOptions(['Lesson: Die Schule lernen',
  'Stunde: Die Verben üben', '(1) Das Wetter beschreiben',
  '[2] Die Berufe lernen']).join('|'),
  'Die Schule lernen|Die Verben üben|Das Wetter beschreiben|Die Berufe lernen',
  'composer title labels + markers');
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '4/5' }, null, null)
  ?.includes('المشاركة 8/10'), 'composer score 4/5 normalized');
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '16/20' }, null, null)
  ?.includes('المشاركة 8/10'), 'composer score 16/20 normalized');
ok(!comp.formatStudentEvaluationAr({ level: 'good', participationScore: '12/10' }, null, null)
  ?.includes('12/10'), 'composer score over-max not printed raw');

// (5) Grain token label paste
eq(grain.normalizeGrainPersonalTokenInput('token: abc123'), 'abc123', 'grain token label strip');
eq(grain.normalizeGrainPersonalTokenInput('API key: abc123'), 'abc123', 'grain api-key label strip');
eq(grain.normalizeGrainPersonalTokenInput('Personal Access Token: abc123'), 'abc123', 'grain PAT label strip');

// (6) OTA size grouping
const ota: any = await import('../shared/otaUpdate');
eq(ota.otaManifestSizeBytes('5.242.880'), 5242880, 'ota size dot thousands');
eq(ota.otaManifestSizeBytes('5_242_880'), 5242880, 'ota size underscore thousands');
eq(ota.otaManifestSizeBytes('5.5'), 5, 'ota size decimal not thousands');

// (7) storage heavy keys
const stor: any = await import('../services/storageService');
for (const k of ['glueck_zoom_meeting_records_v1', 'glueck_zoom_meeting_history_v1',
  'glueck_grain_recording_matches_v1', 'glueck_group_weekly_sessions_v1']) {
  eq(stor.isHeavyStorageKey(k), true, `storage heavy: ${k}`);
}

console.log(`review23Round48GrainSync20261221: ${n} checks passed`);
