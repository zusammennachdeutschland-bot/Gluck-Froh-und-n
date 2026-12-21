/**
 * Cross-review round 2, Team R2-F (2026-12-21): games / certificates /
 * supervision / worship / notifications / MCP — new problems + safe
 * partials from teams 33-38.
 * Run: npx tsx src/tests/round2RestGamesCertsSupervisionWorshipNotifMcp20261221.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = v; },
  removeItem: (k: string) => { delete store[k]; },
  key: (i: number) => Object.keys(store)[i] ?? null,
  get length() { return Object.keys(store).length; },
};
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const ok = (name: string) => { passed++; console.log(`✓ ${name}`); };

// 1. Branding: generic stored profile name / generic fallback never signs.
const {
  getTeacherEnglishName, getTeacherArabicName,
  TEACHER_BRAND_NAME, TEACHER_BRAND_NAME_AR,
} = await import('../utils/teacherUtils.js');
assert.equal(getTeacherEnglishName({ displayNameEn: 'Teacher' } as any, TEACHER_BRAND_NAME), TEACHER_BRAND_NAME);
assert.equal(getTeacherEnglishName({ displayName: 'Lehrkraft' } as any, 'Teacher'), TEACHER_BRAND_NAME);
assert.equal(getTeacherEnglishName(null, 'Teacher'), TEACHER_BRAND_NAME);
assert.equal(getTeacherArabicName({ displayNameAr: 'المعلم' } as any, 'المعلم'), TEACHER_BRAND_NAME_AR);
assert.equal(getTeacherArabicName(null, 'المعلم'), TEACHER_BRAND_NAME_AR);
// Real names still win, in either script.
assert.equal(getTeacherEnglishName({ displayNameEn: 'Abdul-rahman Ghareeb' } as any), 'Abdul-rahman Ghareeb');
assert.equal(getTeacherArabicName({ displayNameAr: 'عبد الرحمن غريب' } as any), 'عبد الرحمن غريب');
assert.equal(getTeacherEnglishName(null, 'Real Fallback'), 'Real Fallback');
ok('branding: generic stored/fallback teacher name resolves to brand, real name preserved');

// 2. Games: Tug accuracy fail-closed (NaN stored accuracy), floor kept.
const { computeTugOfWarAccuracy } = await import('../shared/components/games/LernstudioTugOfWarGame.js');
assert.equal(computeTugOfWarAccuracy(NaN, 5), 0);
assert.equal(computeTugOfWarAccuracy(5, NaN), 0);
assert.equal(computeTugOfWarAccuracy(Infinity, 5), 0);
assert.equal(computeTugOfWarAccuracy(7, 5), 100); // clamped, never >100
assert.equal(computeTugOfWarAccuracy(-1, 5), 0);
assert.equal(computeTugOfWarAccuracy(25, 42), 59); // floor: no rounding into >=60
assert.equal(computeTugOfWarAccuracy(3, 5), 60);
ok('games: tug accuracy fail-closed, floor + exact-60 unchanged');

// 3. MCP claimed-stuck: only claimed + past-expiry sweeps; never pending.
const { isClaimedCommandExpired } = await import('../services/teacherCommandListener.js');
const now = Date.parse('2026-12-21T12:00:00.000Z');
assert.equal(isClaimedCommandExpired({ status: 'claimed', expiresAt: '2026-12-21T11:59:59.000Z' }, now), true);
assert.equal(isClaimedCommandExpired({ status: 'claimed', expiresAt: '2026-12-21T12:00:01.000Z' }, now), false);
assert.equal(isClaimedCommandExpired({ status: 'pending', expiresAt: '2020-01-01T00:00:00.000Z' }, now), false);
assert.equal(isClaimedCommandExpired({ status: 'applied', expiresAt: '2020-01-01T00:00:00.000Z' }, now), false);
assert.equal(isClaimedCommandExpired({ status: 'claimed', expiresAt: 'junk' }, now), false);
assert.equal(isClaimedCommandExpired(null, now), false);
const listener = read('src/services/teacherCommandListener.ts');
assert.ok(listener.includes("where('status', '==', 'claimed')"), 'claimed sweep query present');
assert.ok(listener.includes("'expired while claimed"), 'sweep writes terminal failed, never re-pending');
ok('mcp: expired claimed command reaches terminal failed, live/pending untouched');

// 4. Supervision: overallCategory renders in the surface language.
const { localizeOverallCategory, overallCategoryBandForScore } =
  await import('../utils/overallCategory.js');
assert.equal(localizeOverallCategory('ممتاز', undefined, 'en'), 'Excellent');
assert.equal(localizeOverallCategory('Excellent', undefined, 'ar'), 'ممتاز');
assert.equal(localizeOverallCategory('Sehr Gut', undefined, 'ar'), 'جيد جداً');
assert.equal(localizeOverallCategory('جيد', 70, 'en'), 'Excellent'); // score is source of truth
assert.equal(localizeOverallCategory('يحتاج تطوير', 39, 'de'), 'Verbesserungsbedürftig');
assert.equal(localizeOverallCategory('custom label', undefined, 'en'), 'custom label');
assert.equal(localizeOverallCategory('', NaN, 'ar'), '');
assert.equal(overallCategoryBandForScore(68), 'excellent');
assert.equal(overallCategoryBandForScore(67), 'very_good');
const print = read('src/utils/printObservationUtils.ts');
assert.ok(!print.includes('escapeHtml(v.overallCategory)'), 'stage table localizes category');
assert.ok(!print.includes('escapeHtml(visit.overallCategory'), 'observation PDF localizes category');
ok('supervision: overallCategory localized from score/band on print surfaces');

// 5. Supervision: tombstoned complaints hidden in HodStudents.
const hodStudents = read('src/components/HodStudentsView.tsx');
// Pin updated (R23R34): isHodRecordDeleted covers every deleted
// spelling, stronger than the exact !c.deleted check pinned before.
assert.ok(hodStudents.includes('storedComplaints.filter((c: any) => c && !isHodRecordDeleted(c))'),
  'deleted complaints filtered at load');
ok('supervision: tombstoned complaints do not show per-student');

// 6. Notifications (Team37 partials): Cairo 30-min alert + master gate,
//    inspiration quiet hours + before-first-lesson.
const app = read('src/context/AppContext.tsx');
const alertBlock = app.slice(app.indexOf('30-Minute Upcoming Lesson Alert'), app.indexOf('30-Minute Upcoming Lesson Alert') + 2600);
assert.ok(alertBlock.includes('getCairoNowParts()'), '30-min alert uses Cairo now');
assert.ok(alertBlock.includes('isValidTimeString'), '30-min alert rejects corrupt lesson time');
assert.ok(alertBlock.includes('parseTime(lesson.time)'), '30-min alert parses 12h/Arabic times');
assert.ok(!alertBlock.includes("lesson.time.split(':')"), 'no raw split parse left');
assert.ok(alertBlock.includes('notificationSettings.masterEnabled === false'), 'master off writes no claim/in-app');
const insp = app.slice(app.indexOf('checkAndTriggerInspirationReminder ='), app.indexOf('checkAndTriggerInspirationReminder =') + 2600);
assert.ok(insp.includes('cairoNow.minutes < 390 || cairoNow.minutes >= 1290'), 'inspiration quiet 21:30-06:30 Cairo');
assert.ok(insp.includes('cairoNow.minutes >= firstStart'), 'before_first_lesson only before first lesson');
ok('notifications: Cairo alert, master gate, inspiration quiet/before-first-lesson');

// 7. Worship invariants re-verified (race بودا forced, quiet suppresses azkar only).
const { RACE_NAME } = await import('../services/worship/raceTracker.js');
assert.equal(RACE_NAME, 'بودا');
const worshipNotif = read('src/services/worship/worshipNotifications.ts');
assert.ok(worshipNotif.includes('const quiet = settings.quietUntil > at.getTime()'), 'azkar slot quiet check');
ok('worship: race name forced بودا, azkar quiet suppression intact');

console.log(`\nround2Rest: ${passed} checks passed`);
