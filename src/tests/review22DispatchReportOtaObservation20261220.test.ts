/**
 * Review22 dispatch/report-modal/OTA/firebase-legacy/observation.
 * - Biweekly off-week students leaked into morning/dispatch/portal
 *   next-lesson (explicit attendance snapshot members must stay).
 * - Report modal showed/sent a leftover portal link for archived
 *   students (creation was blocked, display/send were not).
 * - Observation WhatsApp bypassed ZapFast via api.whatsapp.com and
 *   opened WhatsApp even when the share sheet was cancelled.
 * - Stale/malformed OTA manifests claimed "latest"; Wi-Fi-only was
 *   bypassed by apply's freshness fetch for verified bundles.
 * - Legacy cloud download re-uploaded the whole workspace (incl.
 *   teacher sets) to Firestore as a "migration".
 * Run: TZ=Africa/Cairo npx tsx src/tests/review22DispatchReportOtaObservation20261220.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

if (typeof localStorage === 'undefined') {
  const store: Record<string, string> = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store[k] || null,
    setItem: (k: string, v: string) => { store[k] = v; },
    removeItem: (k: string) => { delete store[k]; },
  };
}

const { getMorningRemainingCount } = await import('../utils/whatsappQueueUtils.js');
const { isStudentMatchingLessonWeek } = await import('../utils/scheduleUtils.js');
const { buildParentPortalSnapshotForStudent } = await import('../services/parentPortalSnapshotPublisher.js');
const { isOtaUpToDateVerdictTrusted } = await import('../shared/otaUpdate.js');
const { partitionBackupPayload } = await import('../services/firebaseWorkspaceSync.js');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void) => { fn(); passed += 1; console.log(`  ✓ ${name}`); };

// 2026-01-05 is the reference Monday of week A; +7d is week B.
const mkStudent = (id: string, phone: string, recurrence: string) => ({
  id, name: id, groupId: 'grp_1', grade: 'Grade 10', parentName: 'ولي أمر',
  parentPhone: phone, studentPhone: '', joinedDate: '2025-09-01', documents: [],
  scheduleRecurrence: recurrence, status: 'active',
}) as any;
const weekly = mkStudent('st_weekly', '01011111111', 'weekly');
const biA = mkStudent('st_a', '01022222222', 'biweekly_a');
const biB = mkStudent('st_b', '01033333333', 'biweekly_b');
const groupLesson = (date: string, extra: any = {}) => ({
  id: `les_${date}`, title: 'مجموعة', groupId: 'grp_1', date, time: '16:00',
  type: 'offline', status: 'scheduled', ...extra,
}) as any;

check('morning: biweekly off-week parent not counted, on-week counted', () => {
  assert.equal(isStudentMatchingLessonWeek('biweekly_a', '2026-01-05'), true);
  assert.equal(isStudentMatchingLessonWeek('biweekly_b', '2026-01-05'), false);
  assert.equal(getMorningRemainingCount([groupLesson('2026-01-05')], [weekly, biA, biB], {}), 2);
  assert.equal(getMorningRemainingCount([groupLesson('2026-01-12')], [weekly, biA, biB], {}), 2);
});

check('morning: explicit attendance snapshot keeps off-week member', () => {
  const lesson = groupLesson('2026-01-05', { report: { studentAttendance: { st_b: 'present' } } });
  assert.equal(getMorningRemainingCount([lesson], [weekly, biA, biB], {}), 3);
  const lesson2 = groupLesson('2026-01-05', { attendance: { st_b: 'present' } });
  assert.equal(getMorningRemainingCount([lesson2], [weekly, biA, biB], {}), 3);
});

check('dispatch expansion applies same recurrence+snapshot filter (pin)', () => {
  const src = read('src/components/WhatsAppDispatchQueueModal.tsx');
  // Stale pin 2026-12-21: snapshot lookup now trims ids (stronger).
  assert.ok(src.includes('snapshotIdSet.has(trimId26(s.id)) || !ls.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, ls.date)'));
});

function datePlusDays(days: number): string {
  const d = new Date(); d.setDate(d.getDate() + days);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

check('portal next lesson skips biweekly off-week projected lesson', () => {
  let off = '';
  for (let i = 1; i <= 14; i++) {
    if (!isStudentMatchingLessonWeek('biweekly_b', datePlusDays(i))) { off = datePlusDays(i); break; }
  }
  assert.ok(off, 'found an off-week date');
  const onDate = (() => { const d = new Date(`${off}T00:00:00`); d.setDate(d.getDate() + 7); return datePlusDays(Math.round((d.getTime() - new Date(`${datePlusDays(0)}T00:00:00`).getTime()) / 86400000)); })();
  const student = { ...biB, joinedDate: '2025-09-01' };
  const group = { id: 'grp_1', name: 'مجموعة', grade: 'Grade 10', type: 'offline', sessionCount: 4 } as any;
  const lessons = [groupLesson(off), groupLesson(onDate)];
  const snap = buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], []);
  assert.equal(snap.nextLesson?.date, onDate, `next=${snap.nextLesson?.date} off=${off}`);
  assert.ok(!(snap.nextLessons || []).some((l: any) => l.date === off), 'off-week not in nextLessons');

  // Explicit attendance on the off-week lesson keeps it.
  const withAttendance = [groupLesson(off, { report: { studentAttendance: { st_b: 'present' } } }), groupLesson(onDate)];
  const snap2 = buildParentPortalSnapshotForStudent(student, group, withAttendance, [group], [], []);
  assert.equal(snap2.nextLesson?.date, off);

  // Own 1:1 lesson on the off week counts.
  const priv = { ...groupLesson(off), id: 'les_priv', studentId: 'st_b' };
  const snap3 = buildParentPortalSnapshotForStudent(student, group, [priv, groupLesson(onDate)], [group], [], []);
  assert.equal(snap3.nextLesson?.date, off);
});

check('report modal: archived/deleted portal link nulled at resolver + UI (pin)', () => {
  const src = read('src/components/ArabicParentReportModal.tsx');
  // Review23 round10: legacy archived:true nulled too.
  // Integrator: effective-archived helper isArchived21 (legacy too).
  // Stale pins 2026-12-21: isGone21 covers deleted+archived flag/stamp/
  // status variants, stronger than known.deleted || isArchived21.
  assert.ok(src.includes('if (known && isGone21(known)) return null;'));
  assert.ok(src.includes('(isGone21(activeStudent))'), 'archived UI branch hides link/create');
  assert.ok(src.includes('رابط متابعة ولي الأمر ملغى ولن يُضاف للتقرير'), 'revoked copy shown');
  // Both send paths resolve through the guarded resolver.
  assert.equal(src.split('portalTokenForStudent(activeStudent.id)').length - 1, 2);
});

check('observation: ZapFast route, no api.whatsapp, no open on cancel (pin)', () => {
  const src = read('src/utils/printObservationUtils.ts');
  assert.ok(!src.includes('api.whatsapp.com'));
  assert.equal(src.split("openWhatsAppUrl(buildWhatsAppUrl('', textSummary))").length - 1, 6);
  assert.equal(src.split("name === 'AbortError'").length - 1, 2);
});

check('OTA up-to-date verdict only for trusted/fresh shape-valid manifest', () => {
  const sum = 'a'.repeat(64);
  const running = 'abc123';
  const floor = Date.parse('2026-12-19T00:00:00Z');
  const now = Date.parse('2026-12-20T00:00:00Z');
  // Trusted GitHub, shape-valid, naming running.
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum }, 'github', running, null, null, now), true);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2026-12-19T12:00:00Z' }, 'github', running, floor, floor, now), true);
  // Malformed checksum / different version / malformed or future builtAt.
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: 'nope' }, 'github', running, null, null, now), false);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: 'other', checksum: sum }, 'github', running, null, null, now), false);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: 'junk' }, 'github', running, null, null, now), false);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2027-06-01T00:00:00Z' }, 'github', running, null, null, now), false);
  // Stale/downgrade copy naming running (built before known newest).
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2026-12-18T00:00:00Z' }, 'github', running, floor, null, now), false);
  // Vercel must prove freshness against a floor.
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum }, 'vercel', running, floor, floor, now), false);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2026-12-19T12:00:00Z' }, 'vercel', running, null, null, now), false, 'no floor = unprovable');
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2026-12-19T12:00:00Z' }, 'vercel', running, floor, null, now), true);
  assert.equal(isOtaUpToDateVerdictTrusted({ version: running, checksum: sum, builtAt: '2026-12-18T00:00:00Z' }, 'vercel', running, floor, null, now), false);
});

check('OTA flow: unverifiable verdicts are errors; wifi-only skips apply fetch (pin)', () => {
  const src = read('src/shared/otaUpdate.ts');
  assert.ok(src.includes('isOtaUpToDateVerdictTrusted(manifest, fetched.source, running'));
  assert.ok(src.includes('مش قادر أتأكد إن دي أحدث نسخة'));
  assert.ok(!src.includes("return 'downgrade-ignored'"), 'downgrade no longer claims latest');
  assert.ok(!src.includes("phase: manifest.version === running ? 'up-to-date'"), 'shouldApply fail no longer up-to-date');
  assert.ok(src.includes('const fetchedRaw = wifiOnlyWait ? null : await fetchOtaManifest();'), 'verified bundle: no cellular fetch');
  assert.ok(src.includes('if (!pending.verified && wifiOnlyWait)'), 'unverified waits for wifi');
});

check('firebase: teacher sets never partitioned for Firestore; legacy download does not re-upload', () => {
  const parts = partitionBackupPayload({
    lernstudioSets: [{ id: 'teacher_custom_1', title: 'Custom', items: [{ de: 'Arzt', ar: 'طبيب' }] }],
    homeworkAssignments: [{ id: 'hw_1' }],
    students: [], groups: [], lessons: [], payments: [],
  } as any);
  assert.deepEqual(parts.lernstudio_data.lernstudioSets, []);
  assert.equal(parts.lernstudio_data.homeworkAssignments.length, 1, 'homework stays');
  const src = read('src/services/firebaseWorkspaceSync.ts');
  assert.ok(!src.includes('uploadWorkspaceToGoogleCloud(JSON.stringify(reassembled)'), 'no legacy migration re-upload');
  assert.ok(src.includes('delete mergedDelta.lernstudioSets;'));
  assert.ok(src.includes("if (colKey === 'lernstudioSets') continue;"), 'delta compute skips sets');
});

console.log(`review22DispatchReportOtaObservation20261220: ${passed} checks passed`);
