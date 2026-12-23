/**
 * Team 6/12 2026-12-22 — Grain/Zoom/mirror REAL scenarios only.
 * Thu 17:30 Bana group (60m, Zoom free 45m cut), same-evening makeup
 * reusing the same Zoom link/standardized title, delayed-start whole
 * lesson, renamed-to-standardized title after terminal ignore, Dexie
 * quota with full localStorage. Unwired (integrator wires package.json).
 * No network: provider seams are fakes.
 */
process.env.TZ = 'Africa/Cairo';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const store = new Map<string, string>();
let lsFull = false;
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (lsFull) throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
    store.set(k, String(v));
  },
  removeItem: (k: string) => { store.delete(k); },
  clear: () => store.clear()
};
(globalThis as any).window.dispatchEvent = () => true;
(globalThis as any).CustomEvent = class { constructor(public type: string) {} };

let checks = 0;
const eq = (a: any, b: any, m: string) => { checks++; assert.equal(a, b, m); };
const ok = (v: any, m: string) => { checks++; assert.ok(v, m); };

const GROUP = 'Bana, Arwa, Lojain, Fairoz und Layan';
const TITLE = `Thursday - 17:30 - ${GROUP}`;
const ZOOM = 'https://us05web.zoom.us/j/81234567890?pwd=joinpass';
const group: any = { id: 'g-bana', name: GROUP, grade: 'Grade 5', lessonDurationMinutes: 60 };
const students: any[] = ['Bana', 'Arwa', 'Lojain', 'Fairoz', 'Layan']
  .map((n, i) => ({ id: `stu-${i}`, name: n, groupId: 'g-bana' }));
const lesson = (id: string, time: string, extra: any = {}): any => ({
  id, title: GROUP, groupId: 'g-bana', groupName: GROUP, type: 'online',
  grade: 'Grade 5', date: '2026-12-17', time, durationMinutes: 60,
  zoomMeetingLink: ZOOM, status: 'scheduled', attendance: {},
  paymentStatus: 'unpaid', ...extra
});
const session: any = {
  id: 'sess-bana', groupId: 'g-bana', weekday: 4, weekdayName: 'Thursday',
  startTime: '17:30', durationMinutes: 60, timezone: 'Africa/Cairo',
  recurrence: 'weekly', sessionCode: 'BANA-THU-1730', standardizedTitle: TITLE,
  zoomMeetingId: '81234567890', zoomJoinUrl: ZOOM, meetingSource: 'zoom',
  syncState: 'synced', calendarEventUid: 'uid-bana',
  googleCalendarIcalUid: 'ical-bana@google.com'
};
const rec = (id: string, startZ: string, durSec: number, extra: any = {}): any => ({
  id, title: TITLE, startDatetime: startZ, durationSeconds: durSec,
  recordingUrl: `https://grain.com/share/recording/${id}`,
  sourcePlatform: 'zoom', zoomMeetingUrl: ZOOM,
  participantNames: ['Bana', 'Arwa'], ...extra
});

async function main(): Promise<void> {
  const grain = await import('../services/grainService');
  // @ts-ignore plain .mjs mirror helpers
  const common = await import('../../scripts/grainMirrorCommon.mjs');
  // @ts-ignore plain .mjs runner (exports only; main is guarded)
  const yt = await import('../../scripts/grain-youtube-mirror.mjs');

  // Cairo = UTC+2 in December: 17:32 Cairo = 15:32Z.
  const p1 = rec('p1', '2026-12-17T15:32:00.000Z', 44 * 60);
  const p2 = rec('p2', '2026-12-17T16:17:00.000Z', 14 * 60);
  const mk = rec('mk', '2026-12-17T17:02:00.000Z', 44 * 60); // makeup 19:02, same link/title
  const norm = (r: any) => common.normalizeRecording({
    id: r.id, title: r.title, start_datetime: r.startDatetime,
    duration_seconds: r.durationSeconds
  });
  const partsOf = (rs: any[]) => {
    const ns = rs.map(norm);
    return ns.map((n: any) => common.detectPart(n, common.findSiblings(n, ns)));
  };

  // 1. Same-link makeup: app binds makeup lesson part 1; mirror must
  //    number 1/2/1, never 1/2/3.
  const applied = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [p1, p2, mk],
    lessons: [lesson('regular', '17:30'), lesson('makeup', '19:00')],
    groups: [group], students, learningRecords: [], weeklySessions: [session]
  });
  eq(applied.lessonPatches['regular']?.recordingLink, p1.recordingUrl, 'regular part 1');
  eq(applied.lessonPatches['regular']?.recordingLink2, p2.recordingUrl, 'regular part 2');
  eq(applied.lessonPatches['makeup']?.recordingLink, mk.recordingUrl,
    'makeup recording is makeup lesson part 1');
  eq(applied.lessonPatches['makeup']?.recordingLink2, undefined, 'makeup has no phantom part 2');
  eq(partsOf([p1, p2, mk]).join(','), '1,2,1', 'mirror parts: makeup is part 1, not part 3');
  ok(common.buildVideoTitle(norm(mk), 1).includes('الجزء الأول'),
    'makeup video titled part 1');

  // Makeup with its own part 2 (19:02+44, 19:47+14): 1,2,1,2.
  const mk2 = rec('mk2', '2026-12-17T17:47:00.000Z', 14 * 60);
  eq(partsOf([p1, p2, mk, mk2]).join(','), '1,2,1,2', 'makeup pair numbers 1,2 after regular pair');

  // Back-to-back makeup 18:42 (11m after part 2 ended): still new lesson.
  const mkEarly = rec('mk-early', '2026-12-17T16:42:00.000Z', 44 * 60);
  eq(partsOf([p1, p2, mkEarly]).join(','), '1,2,1', 'back-to-back makeup is part 1');

  // Lone makeup (regular cancelled, only makeup recording exists):
  // offset +92 from title slot is its own part 1, in app and mirror.
  const loneMk = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [mk],
    lessons: [lesson('regular', '17:30', { status: 'cancelled' }), lesson('makeup', '19:00')],
    groups: [group], students, learningRecords: [], weeklySessions: [session]
  });
  eq(loneMk.lessonPatches['makeup']?.recordingLink, mk.recordingUrl, 'lone makeup binds makeup lesson');
  eq(partsOf([mk]).join(','), '1', 'lone makeup mirror part 1 (was part 2)');

  // Guards: normal pair, 3-segment long lesson, break-then-rejoin.
  eq(partsOf([p1, p2]).join(','), '1,2', 'normal pair unchanged');
  const seg3 = rec('seg3', '2026-12-17T17:02:00.000Z', 14 * 60);
  const longP2 = rec('long-p2', '2026-12-17T16:17:00.000Z', 44 * 60);
  eq(partsOf([p1, longP2, seg3]).join(','), '1,2,3', '3-segment lesson still numbers 1,2,3');
  const breakP2 = rec('break-p2', '2026-12-17T16:42:00.000Z', 14 * 60); // rejoin after 25m break
  eq(partsOf([p1, breakP2]).join(','), '1,2', 'part 2 after a break stays part 2');
  eq(partsOf([p2]).join(','), '2', 'lone part 2 (part 1 missing) stays part 2');
  eq(partsOf([p2, mk]).join(','), '2,1', 'lone part 2 beside later makeup: 2,1');

  // 2. Delayed-start whole lesson 18:10-19:08 (58m): part 1 everywhere.
  const late = rec('late', '2026-12-17T16:10:00.000Z', 58 * 60);
  const lateApplied = grain.applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: [late], lessons: [lesson('regular', '17:30')],
    groups: [group], students, learningRecords: [], weeklySessions: [session]
  });
  eq(lateApplied.lessonPatches['regular']?.recordingLink, late.recordingUrl,
    'delayed whole lesson lands in recordingLink (was link2 only)');
  eq(lateApplied.lessonPatches['regular']?.recordingLink2, undefined,
    'delayed whole lesson invents no part 2');
  eq(partsOf([late]).join(','), '1', 'mirror: delayed whole lesson is part 1');

  // 3. Strong match gate: identifier-backed >=75 auto; bare title at
  //    exact time with participants never auto/strong.
  const strong = grain.evaluateRecordingMatchAgainstLessons(
    p1, [lesson('regular', '17:30')], [group], students, [], undefined, [session]);
  ok(strong.confidenceScore >= 75 && strong.matchStatus === 'automatically_matched',
    `standardized+ZoomID strong auto (got ${strong.confidenceScore}/${strong.matchStatus})`);
  const bare = grain.evaluateRecordingMatchAgainstLessons(
    rec('bare', '2026-12-17T15:31:00.000Z', 45 * 60,
      { title: GROUP, zoomMeetingUrl: undefined, participantNames: ['Bana', 'Arwa', 'Lojain'] }),
    [lesson('regular', '17:30')], [group], students, [], undefined, [session]);
  ok(bare.confidenceScore < 75 && bare.matchStatus !== 'automatically_matched',
    `bare title date/time+participants <75, no auto (got ${bare.confidenceScore})`);
  eq(common.isStandardizedMirrorTitle(GROUP), false, 'bare group title never enters mirror queue');
  eq(common.isStandardizedMirrorTitle(TITLE), true, 'standardized title enters mirror queue');

  // 4. Renamed to standardized after terminal ignore: seed re-enters
  //    (YouTube), bare ignored seed stays out, complete never re-seeds.
  const seedDoc = (id: string, title: string, status: string) => ({
    id,
    data: {
      grainRecordingId: id, title, grainTitle: title,
      startDatetime: new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString(),
      durationSeconds: 2640, mediaType: 'video',
      providers: {
        youtube: status === 'complete'
          ? { status, videoId: 'abc123XYZ09', url: 'https://www.youtube.com/watch?v=abc123XYZ09' }
          : { status, reason: 'nonstandard-title' },
        dailymotion: { status: 'ignored', reason: 'nonstandard-title' },
        telegram: { status, reason: 'nonstandard-title' }
      }
    }
  });
  const seeded = yt.selectSeededRecordings([
    seedDoc('renamed', TITLE, 'ignored'),
    seedDoc('still-bare', GROUP, 'ignored'),
    seedDoc('done', TITLE, 'complete')
  ], { nowMs: Date.now(), alreadyQueuedIds: new Set() });
  eq(seeded.map((r: any) => r.id).join(','), 'renamed',
    'renamed-to-standardized ignored doc re-seeds; bare/complete never re-seed or re-upload');

  // 5. Dexie quota + full localStorage: slim retry persists.
  const big: any = {
    ...p1, id: 'big1', matchStatus: 'automatically_matched',
    confirmedLessonId: 'regular', importedAt: p1.startDatetime,
    candidates: Array.from({ length: 12 }, (_, i) => ({
      lessonId: `l${i}`, confidenceScore: 90, evidence: { reasons: ['x'.repeat(400)] }
    })),
    matchReasons: Array.from({ length: 12 }, () => 'y'.repeat(400)),
    aiSummaryExcerpt: 'z'.repeat(450)
  };
  const dexie = new Map<string, any>();
  let putCalls = 0;
  grain.__setGrainDiscoveredStoreForTesting({
    available: () => true,
    get: async (k: string) => dexie.get(k) ?? null,
    put: async (k: string, v: any) => {
      putCalls++;
      // Quota: only a slimmed envelope fits.
      if (JSON.stringify(v).length > 4000) {
        throw Object.assign(new Error('quota'), { name: 'QuotaExceededError' });
      }
      dexie.set(k, JSON.parse(JSON.stringify(v)));
      return true;
    },
    delete: async (k: string) => dexie.delete(k)
  } as any);
  lsFull = true;
  grain.__resetGrainDiscoveredMemoryForTesting();
  eq(await grain.saveDiscoveredGrainRecordingsAsync([big]), true,
    'Dexie quota: slimmed retry persists despite full localStorage');
  ok(putCalls > 1, `Dexie retried slimmer (puts=${putCalls})`);
  grain.__resetGrainDiscoveredMemoryForTesting();
  grain.loadDiscoveredGrainRecordings();
  await grain.__flushGrainDiscoveredPersistForTesting();
  eq(grain.loadDiscoveredGrainRecordings().map((r: any) => r.id).join(','), 'big1',
    'recording survives restart after Dexie-quota slim save');
  lsFull = false;
  grain.__setGrainDiscoveredStoreForTesting(null);

  // 6. Telegram parity + summary rules (python).
  const py = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("telegram_mirror", "scripts/telegram-mirror.py")
tm = importlib.util.module_from_spec(spec); sys.modules["telegram_mirror"] = tm
spec.loader.exec_module(tm)
TITLE = ${JSON.stringify(TITLE)}
def R(rid, start, dur):
    return tm.Recording(id=rid, title=TITLE, group_name=${JSON.stringify(GROUP)},
                        start_datetime=start, duration_seconds=dur)
p1 = R("p1", "2026-12-17T17:32:00+02:00", 2640)
p2 = R("p2", "2026-12-17T18:17:00+02:00", 840)
mk = R("mk", "2026-12-17T19:02:00+02:00", 2640)
late = R("late", "2026-12-17T18:10:00+02:00", 3480)
allr = [p1, p2, mk]
out = {
  "parts": [tm.detect_part(r, tm.find_siblings(r, allr)) for r in allr],
  "loneMk": tm.detect_part(mk, []),
  "loneP2": tm.detect_part(p2, []),
  "late": tm.detect_part(late, []),
  "renamedStd": tm.is_standardized_title(TITLE),
  "bareStd": tm.is_standardized_title(${JSON.stringify(GROUP)}),
}
snap = {
  "groupName": ${JSON.stringify(GROUP)},
  "taught": "Perfekt mit haben und sein",
  "openHomework": [{"date": "2026-12-17", "writtenText": "Seite 42, Uebung 3"}],
  "recordings": [
    {"date": "2026-12-17", "grainRecordingId": "mk", "title": "x"},
    {"date": "2026-12-17", "grainRecordingId": "p1", "title": "y"},
    {"date": "2026-12-17", "grainRecordingId": "p2", "title": "y - الجزء الثاني"}
  ],
  "attendance": "Bana present", "payment": "200 EGP due", "grades": "9/10"
}
out["mkSummary"] = tm.find_lesson_summary(snap, "2026-12-17", "mk")
out["olderSummary"] = tm.find_lesson_summary(snap, "2026-12-17", "p1")
msg = tm.build_summary_message(${JSON.stringify(GROUP)}, "2026-12-17",
  "Perfekt mit haben und sein", "Seite 42, Uebung 3")
out["msg"] = msg
print(json.dumps(out, ensure_ascii=False))
`;
  const pyOut = JSON.parse(execFileSync('python3', ['-c', py], {
    cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, TZ: 'Africa/Cairo' }
  }));
  eq(pyOut.parts.join(','), '1,2,1', 'Telegram parts parity: makeup part 1');
  eq(pyOut.loneMk, 1, 'Telegram lone makeup part 1');
  eq(pyOut.loneP2, 2, 'Telegram lone part 2 stays part 2');
  eq(pyOut.late, 1, 'Telegram delayed whole lesson part 1');
  eq(pyOut.renamedStd, true, 'Telegram standardized gate accepts renamed title');
  eq(pyOut.bareStd, false, 'Telegram standardized gate rejects bare title');
  ok(pyOut.mkSummary?.[0]?.includes('Perfekt'), 'newest (makeup) summary binds by recording id');
  eq(pyOut.olderSummary, null,
    'older same-day lesson never borrows newest summary (partial: no summary, never wrong one)');
  ok(!/present|EGP|9\/10/.test(pyOut.msg), 'Telegram summary: explained+homework only');

  console.log(`team6GrainZoomMirror20261222: PASS (${checks} checks)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
