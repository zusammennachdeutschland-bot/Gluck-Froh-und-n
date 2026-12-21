import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND30 — Grain/Zoom/Sync/OTA/Storage.
 * Lead: oldGradesNudge pin vs Grain panel normalized offline guard
 * (behavior correct/stronger; pin updated there, guard widened here).
 * Fresh parity, next layers after R25 mode casing / R26 status casing
 * / R28-29 stamp shapes:
 * 1) Mode/status SYNONYM + SEPARATOR spellings: backupEngine already
 *    canonicalizes in_person/onsite/حضوري->offline, أونلاين->online,
 *    canceled->cancelled, but live P2P/imported records bypass it —
 *    normalizeModeToken/normStatusTok only trimmed/lowercased, so an
 *    'in_person' session warned as expiring Zoom, a 'canceled' lesson
 *    matched Grain, 'needs-update'/'zoom-api' lost approval, and the
 *    Grain panel/picker/action-sheet compared type/status exactly.
 * 2) Integration meta boolean-string/plan/stamp parity: integration
 *    sync read enabled:'false' as disabled (R14) while the Grain and
 *    Zoom meta loaders Boolean('false')=true (disabled Grain shown
 *    enabled+connected, Zoom connected with credentials, basic-plan
 *    warning on), planType ' Licensed ' read unknown, calendar
 *    status ' Connected ' skipped the needs_verification downgrade
 *    with scopeVerified:'false' true, and numeric/Arabic/Firestore
 *    stamps dropped (Grain sync watermark, Zoom tested/migration,
 *    integration updatedAt/disconnectedAt tombstone, Zoom expiry).
 * 3) Grain learning sanitizer destroyed the shapes R29's reader
 *    learned: numeric confirmedAt/correctedAt/updatedAt stripped to
 *    '', teacherConfirmed/ruleEnabled/obsoleteGroup 'false' flipped
 *    true, Arabic-digit duration/weekday read 0/Sunday, boolean
 *    duration/weekday invented 1/Monday.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round30GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};

const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);
const ar = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const now = Date.now();
const ms = now - 60_000;
const sec = Math.floor(ms / 1000);

// Calendar meta is read at module load: seed BEFORE first import.
mem.set('glueck_google_calendar_connection_meta_v1', JSON.stringify({
  status: ' Connected ', scopeVerified: 'false', accountEmail: 'a@example.com',
}));
const cal = await import('../services/calendarSyncService');
eq(cal.getGoogleCalendarConnectionState().status, 'needs_verification',
  'calendar meta: padded Connected downgrades to needs_verification');
eq(cal.getGoogleCalendarConnectionState().scopeVerified, false,
  'calendar meta: scopeVerified false-string is false');
mem.clear();

// --- 1) mode/status synonym + separator tokens ---
const { normalizeModeToken, isOfflineWeeklySession } =
  await import('../services/zoomSessionStandardizer');
for (const [raw, want] of [
  ['in_person', 'offline'], ['in-person', 'offline'], [' In Person ', 'offline'],
  ['off-line', 'offline'], ['off_line', 'offline'], ['onsite', 'offline'],
  ['حضوري', 'offline'], ['on-line', 'online'], ['on_line', 'online'],
  ['أونلاين', 'online'], ['اونلاين', 'online'],
  ['needs-update', 'needs_update'], ['zoom-api', 'zoom_api'],
  ['legacy migrated', 'legacy_migrated'], ['canceled', 'cancelled'],
  ['offline', 'offline'], [' Online ', 'online'], ['synced', 'synced'],
] as const) {
  eq(normalizeModeToken(raw), want, `normalizeModeToken ${JSON.stringify(raw)}`);
}
eq(isOfflineWeeklySession({ sessionMode: 'in_person' } as any), true, 'offline session: in_person');
eq(isOfflineWeeklySession({ sessionMode: 'حضوري' } as any), true, 'offline session: حضوري');
eq(isOfflineWeeklySession({ sessionMode: 'on-line' } as any), false, 'offline session: on-line is online');

const zoom = await import('../services/zoomService');
const sess = (extra: any): any => ({
  id: 'ws1', groupId: 'g1', dayOfWeek: 6, startTime: '12:00', durationMinutes: 60,
  type: 'online', zoomMeetingId: '123456789', ...extra,
});
const expIso = new Date(now + 86400_000).toISOString();
eq(zoom.findExpiringZoomSeries([sess({ sessionMode: 'in_person', zoomSeriesExpiresAt: expIso })], now).length,
  0, 'zoom expiry: in_person session never warns');
eq(zoom.findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: now + 86400_000 })], now).length,
  1, 'zoom expiry: numeric epoch expiry warns');
eq(zoom.findExpiringZoomSeries([sess({ zoomSeriesExpiresAt: ar(String(Math.floor((now + 86400_000) / 1000))) })], now).length,
  1, 'zoom expiry: arabic seconds-string expiry warns');

// Grain components: no exact type/status compares left (source pins,
// same style as oldGradesNudge LRC-2).
for (const [file, needles] of [
  ['../components/GrainLessonMatcherPanel.tsx', [
    "normalizeModeToken(selectedLesson.type) === 'offline'",
    "normalizeModeToken(selectedLesson.status) === 'cancelled'",
  ]],
  ['../components/GrainTitlePicker.tsx', [
    "normalizeModeToken(selectedLesson.status) === 'cancelled'",
  ]],
  ['../components/GrainRecordingActionSheets.tsx', [
    "normalizeModeToken(l.status) !== 'cancelled'",
    "normalizeModeToken(l.type) !== 'offline'",
  ]],
] as const) {
  const src = readFileSync(new URL(file, import.meta.url), 'utf8');
  for (const needle of needles) assert.ok(src.includes(needle), `${file} uses ${needle}`);
  assert.ok(!/\.status [!=]== 'cancelled'/.test(src), `${file}: no exact cancelled compare`);
}

// --- 2) integration meta parity ---
const grain = await import('../services/grainService');
mem.set('glueck_grain_integration_meta_v1', JSON.stringify({
  enabled: 'false', connected: 'false', hasToken: 'false',
  lastSuccessfulSyncAt: String(ms), lastProbeRecordingsCount: ar('81'),
}));
let gm = grain.loadGrainIntegrationMeta();
eq(gm.enabled, false, 'grain meta: enabled false-string disabled');
eq(gm.connected, false, 'grain meta: connected false-string');
eq(gm.hasToken, false, 'grain meta: hasToken false-string');
eq(gm.lastSuccessfulSyncAt, new Date(ms).toISOString(), 'grain meta: numeric-string watermark kept as ISO');
eq(gm.lastProbeRecordingsCount, 81, 'grain meta: arabic-digit probe count');
mem.set('glueck_grain_integration_meta_v1', JSON.stringify({
  enabled: true, connected: true, hasToken: true,
  lastSuccessfulSyncAt: { seconds: String(sec), nanoseconds: 0 },
}));
gm = grain.loadGrainIntegrationMeta();
eq(gm.lastSuccessfulSyncAt, new Date(sec * 1000).toISOString(), 'grain meta: firestore watermark kept');
mem.set('glueck_grain_integration_meta_v1', JSON.stringify({
  lastSuccessfulSyncAt: String(now + 86400_000 * 365),
}));
eq(grain.loadGrainIntegrationMeta().lastSuccessfulSyncAt, null, 'grain meta: far-future watermark still dropped');
mem.clear();

mem.set('glueck_zoom_ui_meta_v1', JSON.stringify({
  connected: 'false', hasCredentials: 'false', isBasicPlan: 'false',
  planType: ' Licensed ', lastTestedAt: ms, lastMigrationAt: ar(String(sec)),
  maxMeetingMinutes: ar('40'),
}));
const zm = zoom.loadZoomUiMeta();
eq(zm.connected, false, 'zoom meta: connected false-string');
eq(zm.hasCredentials, false, 'zoom meta: hasCredentials false-string');
eq(zm.isBasicPlan, false, 'zoom meta: isBasicPlan false-string');
eq(zm.planType, 'licensed', 'zoom meta: padded planType canonical');
eq(zm.lastTestedAt, new Date(ms).toISOString(), 'zoom meta: numeric lastTestedAt ISO');
eq(zm.lastMigrationAt, new Date(sec * 1000).toISOString(), 'zoom meta: arabic seconds lastMigrationAt ISO');
eq(zm.maxMeetingMinutes, 40, 'zoom meta: arabic-digit maxMeetingMinutes');
mem.clear();

const integ = await import('../services/integrationSyncState');
const sanitized: any = integ.sanitizeIntegrationSyncState({
  zoom: {
    connected: false, disconnectedAt: String(ms), updatedAt: ar(String(ms)),
    hostEmail: 'host@example.com',
  },
  grain: { enabled: 'false', connected: true, hasToken: true, updatedAt: { seconds: String(sec) } },
});
eq(sanitized?.zoom?.connected, false, 'integration: string-stamp disconnect tombstone survives');
eq(sanitized?.zoom?.disconnectedAt, ms, 'integration: numeric-string disconnectedAt');
eq(sanitized?.zoom?.updatedAt, ms, 'integration: arabic numeric-string updatedAt');
eq(sanitized?.zoom?.hostEmail, undefined, 'integration: tombstone identity still cleared');
eq(sanitized?.grain?.updatedAt, sec * 1000, 'integration: firestore updatedAt');
eq(sanitized?.grain?.enabled, false, 'integration: enabled false-string');

// --- 3) Grain learning sanitizer shapes ---
const learn = grain.sanitizeGrainGroupLearningRecord({
  id: 'lr1', grainRecordingId: 'gr1', lessonId: 'l1', groupId: 'g1',
  recordingDayOfWeek: ar('2'), lessonWeekday: ar('3'),
  recordingStartTime: '18:00', lessonScheduledStartTime: '18:00',
  recordingDuration: ar('60'),
  teacherConfirmed: 'false', ruleEnabled: 'false', obsoleteGroup: 'false',
  confirmedAt: String(ms), updatedAt: ms,
  correctionHistory: [{ correctedAt: String(ms - 1000), chosenGroupId: 'g2' }],
}, [{ id: 'g1', name: 'G1' }] as any);
assert.ok(learn, 'learning record sanitizes');
eq(learn!.teacherConfirmed, false, 'learning: teacherConfirmed false-string');
eq(learn!.ruleEnabled, false, 'learning: ruleEnabled false-string');
eq(learn!.obsoleteGroup, undefined, 'learning: obsoleteGroup false-string not obsolete');
eq(learn!.confirmedAt, new Date(ms).toISOString(), 'learning: numeric-string confirmedAt kept ISO');
eq(learn!.updatedAt, new Date(ms).toISOString(), 'learning: numeric updatedAt kept ISO');
eq(learn!.correctionHistory?.[0]?.correctedAt, new Date(ms - 1000).toISOString(),
  'learning: numeric-string correctedAt kept ISO');
eq(learn!.recordingDuration, 60, 'learning: arabic-digit duration');
eq(learn!.recordingDayOfWeek, 2, 'learning: arabic-digit recording weekday');
eq(learn!.lessonWeekday, 3, 'learning: arabic-digit lesson weekday');
const learnBool = grain.sanitizeGrainGroupLearningRecord({
  id: 'lr2', grainRecordingId: 'gr2', lessonId: 'l2', groupId: 'g1',
  recordingDayOfWeek: true, lessonWeekday: true, recordingDuration: true,
  teacherConfirmed: true, confirmedAt: new Date(ms).toISOString(),
}, [{ id: 'g1', name: 'G1' }] as any);
eq(learnBool!.recordingDuration, 0, 'learning: boolean duration never invents 1');
eq(learnBool!.recordingDayOfWeek, 0, 'learning: boolean weekday falls back, not Monday');

console.log('review23Round30GrainSync: all checks passed');
