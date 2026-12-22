/**
 * REAL scenarios 2026-12-22 — Area 5: Grain / Zoom / recordings mirror.
 * Realistic teacher week only (no synthetic edge forms):
 *  Thu 17:30 Bana, Arwa, Lojain, Fairoz und Layan (60-min online, Zoom free
 *  45-min cut => two Grain parts), a parallel Thu 17:30 group, next week's
 *  identical standardized title, a rescheduled lesson keeping its Zoom link,
 *  Grain sync paging over a busy week, full-localStorage Dexie storage,
 *  disconnect tombstone sync, mirror queue/report links, Telegram summary.
 * Unwired (not in package.json test chain). No real uploads/sends: all
 * network/provider seams are fakes.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

// --- browser-ish globals BEFORE importing services (full localStorage) ---
const KEY = 'glueck_grain_discovered_recordings_v1';
const store = new Map<string, string>();
let localStorageFull = false;
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => (store.has(k) ? store.get(k)! : null),
  setItem: (k: string, v: string) => {
    if (localStorageFull && k === KEY) {
      const e: any = new Error('quota'); e.name = 'QuotaExceededError'; throw e;
    }
    store.set(k, String(v));
  },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear()
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

let checks = 0;
const eq = (a: any, b: any, msg: string) => { checks++; assert.equal(a, b, msg); };
const ok = (v: any, msg: string) => { checks++; assert.ok(v, msg); };

const GROUP = 'Bana, Arwa, Lojain, Fairoz und Layan';
const TITLE = `Thursday - 17:30 - ${GROUP}`;
const ZOOM_URL = 'https://us05web.zoom.us/j/81234567890?pwd=joinpass&zak=hosttoken';
const group: any = { id: 'g-bana', name: GROUP, grade: 'Grade 5', lessonDurationMinutes: 60 };
const parallelGroup: any = { id: 'g-k10', name: 'Klasse 10', grade: 'Grade 10', lessonDurationMinutes: 60 };
const students: any[] = ['Bana', 'Arwa', 'Lojain', 'Fairoz', 'Layan'].map((n, i) => ({
  id: `stu-${i}`, name: n, groupId: 'g-bana'
}));
const lesson = (id: string, date: string, extra: any = {}): any => ({
  id, title: GROUP, groupId: 'g-bana', groupName: GROUP, type: 'online',
  grade: 'Grade 5', date, time: '17:30', durationMinutes: 60,
  zoomMeetingLink: ZOOM_URL, status: 'scheduled',
  attendance: {}, paymentStatus: 'unpaid', ...extra
});
// 2026-12-17 and 2026-12-24 are Thursdays; Cairo is UTC+2 in December.
const thu17 = lesson('lesson-thu17', '2026-12-17');
const thu24 = lesson('lesson-thu24', '2026-12-24');
const parallelThu17 = lesson('lesson-k10-thu17', '2026-12-17', {
  groupId: 'g-k10', groupName: 'Klasse 10', title: 'Klasse 10',
  zoomMeetingLink: 'https://zoom.us/j/89998887777'
});
const session: any = {
  id: 'sess-bana-thu', groupId: 'g-bana', weekday: 4, weekdayName: 'Thursday',
  startTime: '17:30', durationMinutes: 60, timezone: 'Africa/Cairo',
  recurrence: 'weekly', sessionCode: 'BANA-THU-1730', standardizedTitle: TITLE,
  zoomMeetingId: '81234567890', zoomJoinUrl: ZOOM_URL,
  meetingSource: 'zoom', syncState: 'synced',
  calendarEventUid: 'gluck-session-sess-bana-thu@glueck.app',
  googleCalendarIcalUid: 'ical-bana-thu@google.com'
};
const rec = (id: string, startZ: string, durSec: number, extra: any = {}): any => ({
  id, title: TITLE, startDatetime: startZ, durationSeconds: durSec,
  recordingUrl: `https://grain.com/share/recording/${id}`,
  sourcePlatform: 'zoom', zoomMeetingUrl: ZOOM_URL,
  participantNames: ['Bana', 'Arwa'], ...extra
});

async function main(): Promise<void> {
  const grain = await import('../services/grainService');
  const zoomStd = await import('../services/zoomSessionStandardizer');
  const mirrors = await import('../shared/recordingMirrors');
  const integration = await import('../services/integrationSyncState');
  // @ts-ignore - plain .mjs mirror helpers shared with the runners
  const common = await import('../../scripts/grainMirrorCommon.mjs');

  // ============ 1. Standardized title is the programmatic identifier ====
  eq(zoomStd.formatStandardizedZoomTopic('Thursday', '17:30', GROUP), TITLE,
    'app mints exactly {Weekday} - {HH:mm} - {Group}');
  const parsed = zoomStd.parseStandardizedZoomTopic(TITLE);
  eq(parsed?.groupName, GROUP, 'standardized title round-trips the group');
  eq(parsed?.startTime, '17:30', 'standardized title round-trips the time');
  eq(zoomStd.parseStandardizedZoomTopic(GROUP), null, 'bare group name is not standardized');
  eq(zoomStd.parseStandardizedZoomTopic('Klasse10'), null, 'bare class name is not standardized');

  // ============ 2. Two parts of one 60-min lesson (45-min Zoom cut) =====
  // Part 1 joins 17:32 Cairo (15:32Z) for 44m; part 2 rejoins 18:17 (16:17Z) 14m.
  const part1 = rec('rec-thu17-p1', '2026-12-17T15:32:00.000Z', 44 * 60);
  const part2 = rec('rec-thu17-p2', '2026-12-17T16:17:00.000Z', 14 * 60);
  const applied = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [part2, part1], // Grain may surface part 2 first
    lessons: [thu17, thu24, parallelThu17],
    groups: [group, parallelGroup], students,
    learningRecords: [], weeklySessions: [session]
  });
  const patched = applied.lessonPatches['lesson-thu17'];
  ok(patched, 'Thu 17 lesson gets an automatic patch');
  eq(patched?.recordingLink, part1.recordingUrl, 'part 1 lands in recordingLink');
  eq(patched?.recordingLink2, part2.recordingUrl, 'part 2 lands in recordingLink2');
  eq(applied.lessonPatches['lesson-thu24'], undefined,
    'next week identical title does NOT steal this week recording');
  eq(applied.lessonPatches['lesson-k10-thu17'], undefined,
    'parallel same-time group does NOT steal the recording');
  const ev1 = applied.recordings.find((r: any) => r.id === 'rec-thu17-p1');
  ok((ev1?.confidenceScore ?? 0) >= 75, `strong match score >=75 (got ${ev1?.confidenceScore})`);
  eq(ev1?.suggestedLessonId ?? ev1?.confirmedLessonId, 'lesson-thu17', 'part 1 bound to Thu 17');

  // ============ 3. Date/time + participants alone never auto-match =======
  const bare = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-bare', '2026-12-17T15:31:00.000Z', 45 * 60, {
      title: GROUP, zoomMeetingUrl: undefined, participantNames: ['Bana', 'Arwa', 'Lojain']
    }),
    [thu17], [group], students, [], undefined, [session]
  );
  ok(bare.matchStatus !== 'automatically_matched' && bare.matchStatus !== 'strong_match',
    `bare title at exact date/time is not auto/strong (got ${bare.matchStatus})`);
  ok((bare.confidenceScore ?? 0) < 75, `date/time alone scores <75 (got ${bare.confidenceScore})`);

  // Standardized title of ANOTHER group at the same slot must not match Bana.
  const wrongGroup = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-wrong-group', '2026-12-17T15:31:00.000Z', 45 * 60, {
      title: 'Thursday - 17:30 - Klasse 10', zoomMeetingUrl: undefined
    }),
    [thu17], [group], students, [], undefined, [session]
  );
  ok(wrongGroup.suggestedLessonId !== 'lesson-thu17' || wrongGroup.matchStatus === 'unmatched',
    'another group standardized title does not match the Bana lesson');

  // ============ 4. Reschedule keeps the same Zoom link ===================
  // Thu 17:30 lesson moved to Friday 18:00 (exam week); the weekly session
  // (and its Zoom meeting) is unchanged, so the link must resolve to it.
  const moved = lesson('lesson-moved', '2026-12-18', { time: '18:00' });
  const link = zoomStd.resolveActiveZoomLinkForLesson({
    group, lesson: moved, groupWeeklySessions: [session],
    targetDay: 'Friday', targetTime: '18:00'
  });
  ok(link.includes('81234567890'), `rescheduled lesson keeps Zoom meeting id (got ${link})`);
  ok(!link.includes('hosttoken'), 'resolved parent link carries no host zak token');
  ok(link.includes('pwd=joinpass'), 'participant passcode stays so parents can join');
  // Recording of the moved lesson still carries the OLD standardized title
  // (Zoom topic unchanged) but starts Fri 18:02 — identifier + new slot.
  const movedRec = rec('rec-moved', '2026-12-18T16:02:00.000Z', 45 * 60);
  const movedEval = grain.evaluateRecordingMatchAgainstLessons(
    movedRec, [moved], [group], students, [], undefined, [session]
  );
  eq(movedEval.suggestedLessonId ?? movedEval.confirmedLessonId, 'lesson-moved',
    'rescheduled lesson recording matches via Zoom id + new date/time');

  // ============ 5. Mirror queue: nonstandard titles terminally ignored ===
  const queue = common.partitionStandardizedMirrorQueue([
    { id: 'q1', title: TITLE },
    { id: 'q2', title: 'Klasse10' },
    { id: 'q3', title: 'Asser Samie' },
    { id: 'q4', title: GROUP },
    { id: 'q5', title: 'Thursday - 17:30 - Klasse 10' }
  ]);
  eq(queue.eligible.map((r: any) => r.id).join(','), 'q1,q5',
    'only standardized titles enter the mirror queue');
  eq(queue.ignored.length, 3, 'bare titles are ignored, not held for retry');
  eq(common.parseGroupNameFromTitle(TITLE), GROUP, 'playlist/group parsed from title');
  eq(common.buildPlaylistTitle(GROUP), GROUP, 'one playlist per group, named as the group');

  // Two parts in the mirror: same title, starts 45m apart => part 1 / part 2,
  // distinct video titles with Arabic part suffixes, same playlist.
  const m1 = common.normalizeRecording({
    id: 'rec-thu17-p1', title: TITLE,
    start_datetime: '2026-12-17T17:32:00+02:00', duration_seconds: 2640
  });
  const m2 = common.normalizeRecording({
    id: 'rec-thu17-p2', title: TITLE,
    start_datetime: '2026-12-17T18:17:00+02:00', duration_seconds: 840
  });
  const sibs = common.findSiblings(m1, [m1, m2]);
  eq(common.detectPart(m1, sibs), 1, 'earlier segment is part 1');
  eq(common.detectPart(m2, common.findSiblings(m2, [m1, m2])), 2, 'later segment is part 2');
  const vt1 = common.buildVideoTitle(m1, 1);
  const vt2 = common.buildVideoTitle(m2, 2);
  ok(vt1 !== vt2 && vt1.includes('الجزء الأول') && vt2.includes('الجزء الثاني'),
    'part video titles are distinct with part suffixes');
  ok(vt1.includes('2026-12-17'), 'video title carries the Cairo lesson date');

  // Never re-upload: a fresh uploading marker blocks a second run; a stale
  // one (crashed runner) may resume. Processing failures go terminal.
  const now = Date.parse('2026-12-17T20:00:00Z');
  eq(common.isFreshUploadingMarker(
    { status: 'uploading', uploadStartedAt: '2026-12-17T19:50:00Z' }, now), true,
    'fresh uploading marker prevents double upload');
  eq(common.isFreshUploadingMarker(
    { status: 'uploading', uploadStartedAt: '2026-12-17T18:00:00Z' }, now), false,
    'stale uploading marker may resume after a crash');
  let entry: any = { status: 'processing', processingAttempts: 0 };
  for (let i = 0; i < 3; i++) entry = common.nextProcessingFailureState(entry);
  eq(common.isTerminalProcessingFailure(entry), true,
    'corrupt file stops retrying at the attempt cap instead of re-uploading forever');

  // Daily upload quota rolls over on the Pacific day, not Cairo midnight.
  const rolled = common.rolloverDailyBudget({
    budgetDay: '2026-12-17', used: 6, today: '2026-12-18',
    storedDay: '2026-12-17', storedUsed: 6
  });
  eq(rolled.used ?? rolled.count ?? 0, 0, 'new Pacific day resets the daily upload budget');

  // ============ 6. Report link: YouTube mirror, else Grain fallback ======
  const grainUrl = part1.recordingUrl;
  const ytUrl = 'https://www.youtube.com/watch?v=abc123XYZ09';
  const mirrorMap = new Map([['rec-thu17-p1', {
    grainRecordingId: 'rec-thu17-p1', status: 'complete', youtubeUrl: ytUrl,
    providers: { youtube: { status: 'complete', url: ytUrl, videoId: 'abc123XYZ09' } }
  } as any]]);
  eq(mirrors.resolveRecordingUrlWithMirror({
    currentUrl: grainUrl, grainRecordingUrl: grainUrl,
    grainRecordingId: 'rec-thu17-p1', mirrors: mirrorMap
  }), ytUrl, 'parent report carries the YouTube link once mirrored');
  eq(mirrors.resolveRecordingUrlWithMirror({
    currentUrl: grainUrl, grainRecordingUrl: grainUrl,
    grainRecordingId: 'rec-thu17-p1', mirrors: new Map()
  }), grainUrl, 'no mirror yet => Grain link fallback in the report');
  eq(mirrors.resolveRecordingUrlWithMirror({
    currentUrl: 'https://www.youtube.com/watch?v=teacherPicked1',
    grainRecordingUrl: grainUrl, grainRecordingId: 'rec-thu17-p1', mirrors: mirrorMap
  }), 'https://www.youtube.com/watch?v=teacherPicked1',
    'teacher-pasted YouTube link is never swapped');

  // ============ 7. Grain sync: pagination + dedup + transcript privacy ===
  let storedSecret: string | null = null;
  let listCalls = 0;
  let quotaMode = false;
  let loopCursorMode = false;
  const pageItem = (id: string, start: string, extra: any = {}) => ({
    id, title: TITLE, start_datetime: start, duration_seconds: 2640,
    public_url: `https://grain.com/share/recording/${id}`,
    participants: [{ name: 'Bana' }], ...extra
  });
  grain.__setGrainServiceTestAdapter({
    runtime: 'electron', secureStorageAvailable: true,
    getStatus: async () => ({
      supported: true, secureStorageAvailable: true,
      hasToken: Boolean(storedSecret), maskedToken: storedSecret ? 'grain_pat_••••' : null
    }),
    saveToken: async (t: string) => {
      storedSecret = `ENC(${t})`;
      return { saved: true, hasToken: true, maskedToken: 'grain_pat_••••', secureStorageAvailable: true };
    },
    disconnect: async () => { storedSecret = null; return { disconnected: true, hasToken: false }; },
    executeOperation: async ({ operation, payload, payloadJson }: any) => {
      if (!storedSecret) return { httpStatus: 401, bodyText: '{"error":"Not connected"}' };
      if (operation === 'token_info') {
        return { httpStatus: 200, bodyText: JSON.stringify({ valid: true, user_id: 'usr_1' }) };
      }
      if (operation === 'list_recordings') {
        listCalls++;
        if (quotaMode) {
          return { httpStatus: 429, bodyText: JSON.stringify({ error: 'rate_limited' }) };
        }
        if (loopCursorMode) {
          return { httpStatus: 200, bodyText: JSON.stringify({
            recordings: [pageItem('rec-loop', '2026-12-17T15:32:00.000Z')],
            cursor: 'same-cursor-forever'
          }) };
        }
        let cursor = '';
        try {
          const p = payload ?? (payloadJson ? JSON.parse(payloadJson) : {});
          cursor = String(p?.cursor ?? p?.body?.cursor ?? '');
        } catch { /* first page */ }
        if (!cursor) {
          return { httpStatus: 200, bodyText: JSON.stringify({
            recordings: [
              pageItem('rec-thu17-p1', '2026-12-17T15:32:00.000Z',
                { transcript: 'SECRET TRANSCRIPT TEXT bana said hello' }),
              pageItem('rec-thu17-p2', '2026-12-17T16:17:00.000Z', { duration_seconds: 840 })
            ],
            cursor: 'page-2'
          }) };
        }
        // Page 2 overlaps page 1 (rec-thu17-p2 again) + one older recording.
        return { httpStatus: 200, bodyText: JSON.stringify({
          recordings: [
            pageItem('rec-thu17-p2', '2026-12-17T16:17:00.000Z', { duration_seconds: 840 }),
            pageItem('rec-dec10-p1', '2026-12-10T15:31:00.000Z')
          ],
          cursor: null
        }) };
      }
      return { httpStatus: 404, bodyText: '{"error":"Not found"}' };
    }
  } as any);
  const saveRes = await grain.saveGrainPersonalToken('grain_pat_RealScenarioToken1234567890');
  eq(saveRes.success, true, 'Grain token saves through the secure seam');
  const syncRes: any = await grain.syncGrainRecordingsIncrementally({
    lessons: [thu17, thu24], groups: [group], students,
    weeklySessions: [session]
  } as any);
  eq(syncRes.success, true, 'paged Grain sync succeeds');
  ok(listCalls >= 2, `sync followed the cursor (list calls=${listCalls})`);
  const ids = syncRes.recordings.map((r: any) => r.id);
  eq(new Set(ids).size, ids.length, 'overlapping pages dedup by recording id');
  ok(ids.includes('rec-thu17-p1') && ids.includes('rec-dec10-p1'),
    'both pages present after sync');
  ok(!JSON.stringify(syncRes.recordings).includes('SECRET TRANSCRIPT'),
    'transcript text is never persisted on synced recordings');
  const metaAfterSync: any = grain.loadGrainIntegrationMeta();
  const watermark = metaAfterSync.lastSuccessfulSyncAt || metaAfterSync.lastSyncAt;
  ok(Boolean(watermark), 'successful complete sync stamps the watermark');

  // Quota / rate-limit: a 429 sync fails honestly, keeps existing
  // recordings, and must NOT advance the watermark (next sync retries
  // the same window instead of skipping recordings past the limit).
  quotaMode = true;
  const quotaRes: any = await grain.syncGrainRecordingsIncrementally({
    lessons: [thu17], groups: [group], students, weeklySessions: [session]
  } as any);
  eq(quotaRes.success, false, '429 sync reports failure, not fake success');
  ok(quotaRes.recordings.length >= 3, 'existing recordings survive a quota failure');
  const metaAfterQuota: any = grain.loadGrainIntegrationMeta();
  eq(metaAfterQuota.lastSuccessfulSyncAt || metaAfterQuota.lastSyncAt, watermark,
    'quota failure does not advance the sync watermark');
  quotaMode = false;
  eq(grain.grainSyncMayAdvanceWatermark(
    { truncated: true, truncationReason: 'page-cap' } as any), false,
    'page-cap truncated sweep never advances the watermark');
  eq(grain.resolveGrainSyncMaxPages(false), grain.GRAIN_INCREMENTAL_MAX_PAGES,
    'incremental sync page cap is bounded');

  // ============ 8. Dexie storage + migration read-back (full LS) =========
  const dexie = new Map<string, unknown>();
  grain.__setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k: string) => (dexie.has(k) ? dexie.get(k) : null),
    put: async (k: string, v: any) => { dexie.set(k, JSON.parse(JSON.stringify(v))); return true; },
    delete: async (k: string) => dexie.delete(k)
  } as any);
  const legacy = [part1, part2].map((r) => ({
    ...r, matchStatus: 'automatically_matched', importedAt: r.startDatetime
  }));
  store.set(KEY, JSON.stringify(legacy));
  localStorageFull = true; // Abdo's ~5MB-full localStorage
  grain.__resetGrainDiscoveredMemoryForTesting();
  eq(grain.loadDiscoveredGrainRecordings().length, 2, 'legacy list paints first');
  await grain.__flushGrainDiscoveredPersistForTesting();
  ok(dexie.has(KEY), 'legacy recordings migrate to Dexie');
  eq(store.has(KEY), false, 'localStorage copy freed only after verified Dexie write');
  const withTranscript: any = {
    ...part1, id: 'rec-new', startDatetime: '2026-12-18T16:02:00.000Z',
    transcript: 'SECRET TRANSCRIPT TEXT', matchStatus: 'needs_teacher_confirmation'
  };
  eq(await grain.saveDiscoveredGrainRecordingsAsync([withTranscript, ...legacy]), true,
    'save succeeds via Dexie despite full localStorage');
  ok(!JSON.stringify(dexie.get(KEY)).includes('SECRET TRANSCRIPT'),
    'transcript never reaches Dexie storage');
  grain.__resetGrainDiscoveredMemoryForTesting();
  grain.loadDiscoveredGrainRecordings();
  await grain.__flushGrainDiscoveredPersistForTesting();
  const readBack = grain.loadDiscoveredGrainRecordings({ includeRemoved: true });
  eq(readBack.length, 3, 'read-back after restart returns all recordings');
  eq(readBack[0].id, 'rec-new', 'read-back newest first');
  localStorageFull = false;

  // ============ 9. Disconnect tombstone wins over stale connected ========
  const merged: any = integration.mergeIntegrationSyncState(
    { grain: { enabled: true, connected: true, updatedAt: 1000 } } as any,
    { grain: { enabled: false, connected: false, disconnectedAt: 2000, updatedAt: 2000 } } as any
  );
  eq(merged.grain.connected, false, 'newer disconnect tombstone beats stale connected state');
  eq(merged.grain.disconnectedAt, 2000, 'tombstone timestamp travels with the merge');
  const mergedReverse: any = integration.mergeIntegrationSyncState(
    { grain: { enabled: false, connected: false, disconnectedAt: 2000, updatedAt: 2000 } } as any,
    { grain: { enabled: true, connected: true, updatedAt: 1000 } } as any
  );
  eq(mergedReverse.grain.connected, false,
    'stale device cannot resurrect a disconnected Grain account');

  // ============ 10. Telegram summary: explained + homework ONLY ==========
  const py = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("telegram_mirror", "scripts/telegram-mirror.py")
tm = importlib.util.module_from_spec(spec); sys.modules["telegram_mirror"] = tm
spec.loader.exec_module(tm)
snap = {
  "groupName": ${JSON.stringify(GROUP)},
  "taught": "Perfekt mit haben und sein",
  "openHomework": [{"date": "2026-12-17", "writtenText": "Seite 42, Übung 3"}],
  "recordings": [
    {"date": "2026-12-17", "grainRecordingId": "rec-thu17-p1", "title": "x"},
    {"date": "2026-12-17", "grainRecordingId": "rec-thu17-p2", "title": "x — الجزء الثاني"},
    {"date": "2026-12-17", "grainRecordingId": "rec-older-sameday", "title": "y"}
  ],
  "attendance": "Bana present, Arwa absent", "payment": "200 EGP due",
  "grades": "Lojain 9/10"
}
out = {}
out["p2"] = tm.find_lesson_summary(snap, "2026-12-17", "rec-thu17-p2")
out["older"] = tm.find_lesson_summary(snap, "2026-12-17", "rec-older-sameday")
out["wrongDate"] = tm.find_lesson_summary(snap, "2026-12-24", "rec-thu17-p1")
msg = tm.build_summary_message(${JSON.stringify(GROUP)}, "2026-12-17",
  "Perfekt mit haben und sein", "Seite 42, Übung 3")
out["msg"] = msg
print(json.dumps(out, ensure_ascii=False))
`;
  const pyOut = JSON.parse(execFileSync('python3', ['-c', py], {
    cwd: process.cwd(), encoding: 'utf8',
    env: { ...process.env, TZ: 'Africa/Cairo' }
  }));
  eq(pyOut.p2?.[0], 'Perfekt mit haben und sein',
    'part 2 upload gets the lesson explained text');
  ok(String(pyOut.p2?.[1]).includes('Seite 42'), 'summary carries the homework');
  eq(pyOut.older, null, 'older same-day lesson never borrows the newest summary');
  eq(pyOut.wrongDate, null, 'summary never posts under a different date recording');
  ok(pyOut.msg.includes('ما تم شرحه') && pyOut.msg.includes('الواجب'),
    'Telegram message has explained + homework lines');
  ok(!/present|absent|EGP|9\/10|due/.test(pyOut.msg),
    'no attendance/payment/grades leak into the Telegram summary');

  // ============ 11. More of a real week ==================================
  // Teacher opens Zoom 10 min early; Grain starts recording at 17:20.
  const early = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-early', '2026-12-17T15:20:00.000Z', 40 * 60),
    [thu17], [group], students, [], undefined, [session]
  );
  eq(early.suggestedLessonId ?? early.confirmedLessonId, 'lesson-thu17',
    'early-opened Zoom recording still matches its lesson');

  // Historical German-weekday title: same standardized shape everywhere.
  const germanTitle = `Donnerstag - 17:30 - ${GROUP}`;
  eq(zoomStd.parseStandardizedZoomTopic(germanTitle)?.weekdayName, 'Thursday',
    'German weekday title parses to Thursday');
  eq(common.isStandardizedMirrorTitle(germanTitle), true,
    'German weekday title is mirror-eligible, not terminally ignored');
  const germanEval = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-german-title', '2026-12-17T15:31:00.000Z', 44 * 60,
      { title: germanTitle, zoomMeetingUrl: undefined }),
    [thu17], [group], students, [], undefined, [session]
  );
  eq(germanEval.suggestedLessonId ?? germanEval.confirmedLessonId, 'lesson-thu17',
    'German-weekday standardized title matches the Thursday lesson');

  // Calendar-UID-only evidence (Grain exposes no Zoom id, bare title):
  // the iCalUID is programmatic, so this must still bind strongly.
  const uidEval = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-uid-only', '2026-12-17T15:31:00.000Z', 44 * 60, {
      title: GROUP, zoomMeetingUrl: undefined,
      calendarEventUid: 'ical-bana-thu@google.com'
    }),
    [thu17], [group], students, [], undefined, [session]
  );
  eq(uidEval.suggestedLessonId ?? uidEval.confirmedLessonId, 'lesson-thu17',
    'calendar iCalUID alone binds the recording to the lesson');
  ok((uidEval.confidenceScore ?? 0) >= 75,
    `UID evidence is strong >=75 (got ${uidEval.confidenceScore})`);

  // Egypt DST (UTC+3 from late April): 17:30 Cairo = 14:30Z in May.
  const mayLesson = lesson('lesson-may', '2026-05-01', { time: '17:30' }); // Friday
  const maySession = { ...session, weekday: 5, weekdayName: 'Friday',
    standardizedTitle: `Friday - 17:30 - ${GROUP}` };
  const dstEval = grain.evaluateRecordingMatchAgainstLessons(
    rec('rec-dst', '2026-05-01T14:32:00.000Z', 44 * 60,
      { title: `Friday - 17:30 - ${GROUP}` }),
    [mayLesson], [group], students, [], undefined, [maySession]
  );
  eq(dstEval.suggestedLessonId ?? dstEval.confirmedLessonId, 'lesson-may',
    'DST-season recording (UTC+3) matches the 17:30 Cairo lesson');

  // Grain free history is 30 days: a recording from 6 weeks ago no longer
  // appears in list results, but the local copy (and its mirror links)
  // must survive every later sync — never pruned by absence.
  const oldRec: any = {
    ...part1, id: 'rec-nov05', startDatetime: '2026-11-05T15:31:00.000Z',
    matchStatus: 'automatically_matched', importedAt: '2026-11-05T16:30:00.000Z'
  };
  grain.saveDiscoveredGrainRecordings([oldRec]);
  const windowRes: any = await grain.syncGrainRecordingsIncrementally({
    lessons: [thu17], groups: [group], students, weeklySessions: [session]
  } as any);
  eq(windowRes.success, true, 'sync inside the 30-day window succeeds');
  ok(windowRes.recordings.some((r: any) => r.id === 'rec-nov05'),
    'recording older than Grain free history survives sync (not pruned)');

  // Teacher removes a recording from the library; the next sync (Grain
  // still lists it) must not resurrect it.
  grain.removeGrainRecordingFromLocalLibrary('rec-thu17-p1');
  const resurrectRes: any = await grain.syncGrainRecordingsIncrementally({
    lessons: [thu17], groups: [group], students, weeklySessions: [session]
  } as any);
  ok(!resurrectRes.recordings.some((r: any) => r.id === 'rec-thu17-p1'),
    'removed recording stays removed after resync');

  // Makeup lesson same evening: Thu 17:30 regular + Thu 19:00 makeup for
  // the same group. Part 2 of the first (18:17) must not become part 1
  // of the makeup, and the makeup recording binds to the makeup lesson.
  const makeup = lesson('lesson-makeup', '2026-12-17', { time: '19:00' });
  const makeupSession = { ...session, id: 'sess-makeup', startTime: '19:00',
    standardizedTitle: `Thursday - 19:00 - ${GROUP}`,
    calendarEventUid: 'gluck-session-sess-makeup@glueck.app',
    googleCalendarIcalUid: 'ical-makeup@google.com' };
  const makeupRec = rec('rec-makeup-p1', '2026-12-17T17:02:00.000Z', 44 * 60,
    { title: `Thursday - 19:00 - ${GROUP}` });
  const makeupApplied = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [part1, part2, makeupRec],
    lessons: [makeup, thu17], groups: [group], students, // makeup first: no order luck
    learningRecords: [], weeklySessions: [session, makeupSession]
  });
  eq(makeupApplied.lessonPatches['lesson-thu17']?.recordingLink2, part2.recordingUrl,
    'regular lesson keeps its part 2 beside a same-evening makeup');
  eq(makeupApplied.lessonPatches['lesson-makeup']?.recordingLink, makeupRec.recordingUrl,
    'makeup recording binds to the makeup lesson');
  eq(makeupApplied.lessonPatches['lesson-makeup']?.recordingLink2, undefined,
    'makeup lesson gains no phantom part 2 from the regular lesson');

  // One uninterrupted 58-min recording (Meet / Zoom Pro): part 1 only.
  const single = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [rec('rec-single', '2026-12-17T15:31:00.000Z', 58 * 60)],
    lessons: [thu17], groups: [group], students,
    learningRecords: [], weeklySessions: [session]
  });
  ok(single.lessonPatches['lesson-thu17']?.recordingLink?.includes('rec-single'),
    'single long recording fills part 1');
  eq(single.lessonPatches['lesson-thu17']?.recordingLink2, undefined,
    'single long recording invents no part 2');

  // Multi-lesson parent report: part 1 mirrored to YouTube, part 2 not
  // yet — the report must carry YouTube for part 1 AND Grain for part 2.
  const reportLesson: any = {
    ...thu17,
    recordingLink: part1.recordingUrl, recordingLink2: part2.recordingUrl,
    report: {
      arabicTopicsExplained: 'Perfekt mit haben und sein',
      arabicHomeworkRequired: 'Seite 42, Übung 3',
      recordingLink: part1.recordingUrl, recordingLink2: part2.recordingUrl
    },
    grainMeta: {
      recordingId: 'rec-thu17-p1', recordingIdPart2: 'rec-thu17-p2',
      recordingUrl: part1.recordingUrl, recordingUrlPart2: part2.recordingUrl,
      matchingStatus: 'confirmed', confirmedLessonId: 'lesson-thu17',
      shareAccessClassification: 'public_access_verified',
      shareAccessClassificationPart2: 'public_access_verified',
      source: 'zoom', lastSyncedAt: '2026-12-17T20:00:00.000Z'
    }
  };
  const multi: any = grain.buildMultiLessonParentReportData({
    selectedLessons: [reportLesson],
    targetStudent: students[0], allGroupStudents: students,
    discoveredRecordings: [], language: 'ar', recordingMirrors: mirrorMap
  });
  ok(multi.formattedText.includes(ytUrl),
    'multi-lesson report carries the YouTube link for mirrored part 1');
  ok(multi.formattedText.includes(part2.recordingUrl),
    'multi-lesson report falls back to Grain for unmirrored part 2');

  // Grain API bug: the same cursor forever. Sync must terminate, report
  // the truncation honestly and keep the old watermark.
  const metaBeforeLoop: any = grain.loadGrainIntegrationMeta();
  const wmBeforeLoop = metaBeforeLoop.lastSuccessfulSyncAt || metaBeforeLoop.lastSyncAt;
  loopCursorMode = true;
  const loopRes: any = await grain.syncGrainRecordingsIncrementally({
    lessons: [thu17], groups: [group], students, weeklySessions: [session]
  } as any);
  loopCursorMode = false;
  ok(loopRes.success === false || loopRes.truncated === true,
    `repeating cursor is reported truncated/failed (success=${loopRes.success})`);
  const metaAfterLoop: any = grain.loadGrainIntegrationMeta();
  eq(metaAfterLoop.lastSuccessfulSyncAt || metaAfterLoop.lastSyncAt, wmBeforeLoop,
    'repeating-cursor sweep does not advance the watermark');

  grain.__setGrainServiceTestAdapter(null);
  grain.__setGrainDiscoveredStoreForTesting(null);
  console.log(`realScenarios20261222Grain: PASS (${checks} checks)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
