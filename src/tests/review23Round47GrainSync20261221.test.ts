import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R47 Grain/Zoom/sync/OTA/storage — NEW beyond R46:
 * (1) composer: 'الواجب: لا شيء/لا يوجد' tappable, bullet/numbered
 *     options kept markers, Thema:/Übung:/Wortschatz: label titles,
 *     score 8/10 + ٨/١٠ + 80% dropped, homework 'done' dropped,
 *     duplicate/numeric participants, explainedAr array comma-joined.
 * (2) delta: padded existing watermark buckets duplicated (never
 *     advanced), entity-key case split Lessons/lessons buckets.
 * (3) OTA: future-dated GitHub hit beat sane Vercel hit, percent
 *     decimal-comma, size bytes suffix.
 * (4) Grain: nested aiSummary object + ai_summary key empty,
 *     shared_link unknown, scheme-less grain.com link rejected.
 * (5) storage: grain discovered-recordings key not heavy.
 * (6) mirror JS+Python: Arabic-weekday / en-dash / dot-time /
 *     seconds standardized titles terminally ignored; Python
 *     refresh_token/client_secret leaked in sanitize.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round47GrainSync20261221.test.ts */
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
const now = Date.now();
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// (1) composer
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureHomeworkOptions(['الواجب: لا شيء', 'الواجب لا يوجد', 'لا واجب اليوم',
  'الواجب: -', '- حل صفحة 5', '1. اكتب الكلمات']).join('|'), 'حل صفحة 5|اكتب الكلمات',
  'composer no-homework variants + bullet/number strip');
eq(comp.parseLectureTitleOptions(['Thema: Das Wetter heute', 'Übung: Die Verben lernen',
  'Wortschatz: Berufe lernen', '1. Die Schule besuchen']).join('|'),
  'Das Wetter heute|Die Verben lernen|Berufe lernen|Die Schule besuchen',
  'composer label/number title strip');
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '8/10' }, null, 'done')
  ?.includes('المشاركة 8/10'), 'composer score fraction');
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '٨/١٠' }, null, null)
  ?.includes('المشاركة 8/10'), 'composer score Arabic fraction');
ok(comp.formatStudentEvaluationAr({ level: 'good', participationScore: '80%' }, null, null)
  ?.includes('المشاركة 8/10'), 'composer score percent');
ok(comp.formatStudentEvaluationAr({ level: 'good' }, null, 'done')?.includes('تم'),
  'composer homework done');
eq(comp.resolveLectureParticipantNames({ groupId: 'g1' },
  [{ id: '1', name: 'A', groupId: 'g1' }, { id: '2', name: ' a ', groupId: 'g1' },
   { id: '3', name: 123, groupId: 'g1' }, { id: '4', name: 'B', groupId: 'g1' }]).join(','),
  'A,B', 'composer participants dedupe + numeric dropped');
const composed = await comp.composeLectureSummary({ transcript: 'Die Schule' },
  { generateText: async () => JSON.stringify({ title: 't',
    explainedAr: ['شرحنا المدرسة والأفعال', 'وتدربنا على الحوار في الحصة'],
    homeworkOptionsAr: [], titlesDe: ['Die Schule lernen', 'Die Verben üben', 'Das Wetter beschreiben'] }) });
ok(composed.summary?.explainedAr.includes('الأفعال وتدربنا')
  && !composed.summary?.explainedAr.includes(','), 'composer explained array space-joined');

// (2) delta
const delta: any = await import('../services/sync/deltaBuilder');
const wm = delta.updateWatermarks({ ' peer ': { ' dev ': 5 } }, 'peer',
  [{ id: 'l', originDeviceId: 'dev', originRevision: '9' }]);
eq(wm.peer?.dev, 9, 'delta padded watermark bucket advances');
eq(Object.keys(wm).length, 1, 'delta padded watermark bucket not duplicated');
const split = delta.splitDeltaByEntityType({ records: { Lessons: [{ id: 'a' }], lessons: [{ id: 'b' }],
  FinanceAccounts: [{ id: 'c' }] }, metadata: {} });
eq(split.filter((c: any) => c.records.lessons).length, 1, 'delta split entity case one bucket');
eq(split.find((c: any) => c.records.lessons)?.records.lessons.length, 2,
  'delta split entity case merged records');
ok(split.some((c: any) => c.records.financeAccounts), 'delta split camel entity canonical');
const merged = delta.mergeResponseDeltas([
  { records: { Lessons: [{ id: 'a', updatedAt: now }] }, metadata: {} },
  { records: { lessons: [{ id: 'b', updatedAt: now }] }, metadata: {} }]);
eq(merged.records.lessons?.length, 2, 'delta merge entity case one bucket');
eq(merged.records.Lessons, undefined, 'delta merge no capital bucket');

// (3) OTA
const ota: any = await import('../shared/otaUpdate');
const cs = 'a'.repeat(64);
eq(ota.chooseOtaManifestHit([
  { manifest: { version: 'future1', checksum: cs, builtAt: new Date(now + 86400000 * 30).toISOString() }, source: 'github', bundleUrl: 'u', sizeBytes: 1 },
  { manifest: { version: 'fresh22', checksum: cs, builtAt: new Date(now).toISOString() }, source: 'vercel', bundleUrl: 'u', sizeBytes: 1 }],
  'run999', now)?.manifest.version, 'fresh22', 'ota future GitHub hit does not beat sane Vercel');
eq(ota.clampOtaPercent('50,5'), 51, 'ota percent decimal comma');
eq(ota.otaManifestSizeBytes('5,242,880 bytes'), 5242880, 'ota size bytes suffix');

// (4) Grain
const grain: any = await import('../services/grainService');
eq(grain.extractGrainAiSummaryText({ aiSummary: { text: 'hi' } }), 'hi', 'grain summary nested aiSummary');
eq(grain.extractGrainAiSummaryText({ summary: { text: 'hi2' } }), 'hi2', 'grain summary nested summary');
eq(grain.extractGrainAiSummaryText({ ai_summary: 'hi3' }), 'hi3', 'grain summary ai_summary key');
eq(grain.classifyGrainRecordingShareAccess(
  { url: 'https://grain.com/app/recordings/abc', share_state: 'shared_link' }).classification,
  'public_access_verified', 'grain shared_link public');
eq(grain.isGrainRecordingUrl('grain.com/app/recordings/abc'), true, 'grain scheme-less recording url');
eq(grain.isGrainRecordingUrl('grain.com.evil.com/app/recordings/abc'), false, 'grain scheme-less evil host');

// (5) storage
const stor: any = await import('../services/storageService');
eq(stor.isHeavyStorageKey('glueck_grain_discovered_recordings_v1'), true,
  'storage grain discovered recordings heavy');

// (6) mirror JS + Python pins
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
eq(common.parseStandardizedMirrorTitle('الاثنين - 19:00 - Grade 8')?.weekday, 'Monday',
  'mirror Arabic weekday canonical');
eq(common.parseStandardizedMirrorTitle('Monday – 19:00 – Grade 8')?.time, '19:00',
  'mirror en-dash standardized');
eq(common.parseStandardizedMirrorTitle('Monday - 19.00 - Grade 8')?.time, '19:00',
  'mirror dot-time standardized');
eq(common.parseStandardizedMirrorTitle('Monday - 19:00:30 - Grade 8')?.time, '19:00',
  'mirror seconds standardized');
eq(common.parseStandardizedMirrorTitle('Monday - 19:00:99 - Grade 8'), null,
  'mirror bad seconds rejected');
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _standardized_weekday47'), 'py Arabic weekday standardized');
ok(pySrc.includes('refresh[_\\s-]?token'), 'py refresh_token sanitize');

console.log(`review23Round47GrainSync20261221: ${n} checks passed`);
