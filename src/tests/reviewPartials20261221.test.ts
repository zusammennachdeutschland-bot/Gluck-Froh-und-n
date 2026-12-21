/**
 * Review22/21 safe partials (2026-12-21), team 3 retry:
 * 1. Race name FORCED «بودا» at every boundary (legacy name queues a
 *    prev-cleanup; empty still exits).
 * 2. About update card exists on Vercel PC/web (reload action, no
 *    fake APK/OTA verdict), tri-state platform (no flash).
 * 3. Guest-key HMAC code-ready: strong secret -> HMAC, weak secret
 *    ignored (legacy, never false protection), missing ids -> ''.
 * 4. Prayer widget code: 15-min countdown freshness cap, 48h payload
 *    horizon, no frozen stored countdown, Arabic count agreement.
 *    (APK build + device check still owed.)
 * 5. Old Firestore teacher sets: stripped+counted on download/delta,
 *    never imported, never deleted live.
 * 6. Sparse unnumbered lessons: settled+unpaid straddle with no
 *    numbering evidence is flagged needsPricingReview (not payable,
 *    amount math unchanged); anchored/full-history/all-unpaid are not.
 * Boody add_group follow-up is intentionally NOT here (aiAssistant
 * owned by another team — integration note in the team report).
 * Run: TZ=Africa/Cairo npx tsx src/tests/reviewPartials20261221.test.ts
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

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

const {
  RACE_NAME, forceRaceName, loadRaceName, saveRaceName,
  loadRacePrevNames, pushRaceBoard, fetchRaceBoard, emptyRaceDay,
} = await import('../services/worship/raceTracker.js');
const { derivePortalCourseGuestKey, PORTAL_COURSE_GUEST_SECRET_MIN_LENGTH } =
  await import('../api/expressApp.js');
const {
  stripLegacyFirestoreTeacherSets, applyDeltaOnWorkspace,
  reassembleWorkspaceSnapshot,
} = await import('../services/firebaseWorkspaceSync.js');
const { DEFAULT_LERNSTUDIO_SETS } = await import('../data/defaultLernstudioSets.js');
const { calculateDuePaymentCycles } = await import('../utils/paymentUtils.js');

// --- 1. Race name forced -------------------------------------------------
await check('race: any non-empty name coerces to بودا, empty exits', () => {
  assert.equal(RACE_NAME, 'بودا');
  assert.equal(forceRaceName('بودا٢'), 'بودا');
  assert.equal(forceRaceName('  Abdo  '), 'بودا');
  assert.equal(forceRaceName(''), '');
  assert.equal(forceRaceName('   '), '');
});

await check('race: legacy stored name coerces + queues prev cleanup + heals storage', () => {
  const mem = new Map<string, string>([['gluck.worship.raceName.v1', 'اسم قديم']]);
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  assert.equal(loadRaceName(storage), 'بودا');
  assert.deepEqual(loadRacePrevNames(storage), ['اسم قديم'],
    'old board row owed a prev-deletion');
  assert.equal(mem.get('gluck.worship.raceName.v1'), 'بودا', 'stored value healed');
  assert.equal(saveRaceName('أي اسم', storage), 'بودا');
  assert.equal(saveRaceName('', storage), '', 'clearing still exits');
  assert.equal(loadRaceName(storage), '');
});

await check('race: push/fetch wire name is forced, prev survives', async () => {
  const bodies: any[] = [];
  const urls: string[] = [];
  const fakeFetch = async (url: string, init?: any) => {
    urls.push(url);
    if (init?.body) bodies.push(JSON.parse(init.body));
    return { ok: true, json: async () => ({ players: [], show: false }) } as any;
  };
  assert.equal(await pushRaceBoard({ '2026-12-21': emptyRaceDay() }, 'غلط', 'اسم قديم', fakeFetch as any), true);
  assert.equal(bodies[0].name, 'بودا');
  assert.equal(bodies[0].prev, 'اسم قديم');
  await fetchRaceBoard('غلط تاني', fakeFetch as any);
  assert.ok(decodeURIComponent(urls[urls.length - 1]).includes('name=بودا'));
  const view = read('src/components/WorshipView.tsx');
  assert.ok(!view.includes('placeholder="بودا"'), 'no editable race-name field');
  assert.ok(view.includes('اخرج من السباق'), 'explicit exit remains');
  const parity = read('src/utils/boodyParity.ts');
  assert.ok(!parity.includes("loadRaceName() || 'بودا'"),
    'Boody must not re-join an exited race');
});

// --- 2. About card on Vercel PC ------------------------------------------
await check('about: web/PC card renders with reload, native unchanged, no flash', () => {
  const card = read('src/components/AppUpdateCard.tsx');
  assert.ok(card.includes('useState<boolean | null>(null)'), 'tri-state platform');
  assert.ok(card.includes('if (isNative === null) return null;'), 'no wrong-card flash');
  assert.ok(!card.includes('if (!isNative) return null;'), 'web no longer renders nothing');
  assert.ok(card.includes('window.location.reload()'), 'web action is a real reload');
  assert.ok(card.includes('نسخة الكمبيوتر (Vercel)'), 'PC copy present');
  assert.ok(card.includes('Online-Update') && card.includes('APK-Update'),
    'native two-button card preserved');
});

// --- 3. Guest-key HMAC ----------------------------------------------------
await check('guest key: strong secret HMAC, weak ignored, missing ids empty', () => {
  const legacy = derivePortalCourseGuestKey('owner1', 'stu1', '');
  assert.match(legacy, /^s[0-9a-f]{32}$/);
  const strong = 'x'.repeat(PORTAL_COURSE_GUEST_SECRET_MIN_LENGTH);
  const hmac = derivePortalCourseGuestKey('owner1', 'stu1', strong);
  assert.notEqual(hmac, legacy);
  assert.equal(hmac, derivePortalCourseGuestKey('owner1', 'stu1', strong), 'stable');
  assert.notEqual(hmac, derivePortalCourseGuestKey('owner1', 'stu2', strong), 'per student');
  // Weak secret must NOT produce a guessable HMAC key: legacy instead.
  assert.equal(derivePortalCourseGuestKey('owner1', 'stu1', 'short'), legacy);
  assert.equal(derivePortalCourseGuestKey('', 'stu1', strong), '');
  assert.equal(derivePortalCourseGuestKey('owner1', '  ', strong), '');
  assert.ok(read('.env.example').includes('PORTAL_COURSE_GUEST_SECRET='),
    'manual secret step documented where Abdo/integrator will find it');
});

// --- 4. Prayer widget code -------------------------------------------------
await check('widget: freshness cap, horizon, no frozen countdown, Arabic plurals', () => {
  const java = read('android/app/src/main/java/com/glueck/app/PrayerTimesWidget.java');
  assert.ok(java.includes('Math.min(at + 1000, now + 15L * 60 * 1000)'),
    'countdown re-render at least every 15 min, rollover on time');
  assert.ok(java.includes('48L * 60 * 60 * 1000'), 'far-future payload rejected');
  assert.ok(!java.includes('obj.optString("countdown"'), 'stored frozen countdown never shown');
  assert.ok(java.includes('"ساعتين"') && java.includes('"دقيقتين"'), 'Arabic count agreement');
  assert.ok(java.includes('private static String cap('), 'payload strings capped');
});

// --- 5. Old Firestore teacher sets -----------------------------------------
await check('firestore sets: strip+count, delta ignores, reassemble ignores', () => {
  const builtin = DEFAULT_LERNSTUDIO_SETS[0];
  const mixed = [
    builtin,
    { id: 'teacher_old_1', title: 'Old', items: [] },
    { id: 'teacher_old_2', title: 'Old2', items: [] },
    { id: 'teacher_old_deleted', title: 'Gone', deleted: true },
  ];
  const stripped = stripLegacyFirestoreTeacherSets(mixed);
  assert.deepEqual(stripped.kept.map((s: any) => s.id), [builtin.id]);
  assert.equal(stripped.ignoredTeacherSets, 2, 'deleted tombstone not counted as live set');

  const ws: any = { lernstudioSets: [{ id: 'local_p2p_set', title: 'Mine' }], students: [] };
  applyDeltaOnWorkspace(ws, {
    lernstudioSets: [{ id: 'teacher_old_1', title: 'Old', items: [] }],
    students: [{ id: 'st1', name: 'طالب' }],
  });
  assert.deepEqual(ws.lernstudioSets.map((s: any) => s.id), ['local_p2p_set'],
    'old delta teacher set never merges back; local P2P set untouched');
  assert.equal(ws._legacyFirestoreTeacherSetsIgnored, 1, 'delta ignore counted, not silent');
  assert.equal(ws.students.length, 1, 'other delta collections still apply');

  const chunk = (categoryKey: string, payload: any) => ({
    id: `${categoryKey}_chunk_0`, categoryKey, chunkIndex: 0, totalChunks: 1,
    payloadChunk: JSON.stringify(payload),
  });
  const docs = new Map<string, any[]>([
    ['profile_settings', [chunk('profile_settings', { recentlyDeleted: { students: [], groups: [], lessons: [], purgedRecords: [] } })]],
    ['lernstudio_data', [chunk('lernstudio_data', {
      lernstudioSets: mixed, homeworkAssignments: [], homeworkSubmissions: [], pickerNames: [],
    })]],
  ]);
  const { reassembled } = reassembleWorkspaceSnapshot(docs);
  assert.equal(reassembled._legacyFirestoreTeacherSetsIgnored, 2, 'ignored count reported');
  assert.ok(!reassembled.lernstudioSets.some((s: any) => s.id === 'teacher_old_1'),
    'teacher set not in download snapshot');
  assert.ok(reassembled.lernstudioSets.some((s: any) => s.id === builtin.id),
    'builtins still re-seeded');
});

// --- 6. Sparse unnumbered lessons ------------------------------------------
const group: any = { id: 'g1', name: 'مجموعة', sessionCount: 4, paymentCycle: 'monthly', monthlyPackagePrice: 600, pricePerSession: 150 };
const student: any = { id: 's1', name: 'طالب', groupId: 'g1', bundleSize: 4, paymentDueTiming: 'on_completion' };
const lesson = (id: string, date: string, sess?: number, paid = false): any => ({
  id, date, time: '18:00', groupId: 'g1', status: 'completed',
  ...(sess !== undefined ? { sessionNumber: sess } : {}),
  totalSessionsInPackage: 4,
  studentPayments: { s1: { paymentStatus: paid ? 'paid' : 'pending', ...(paid ? { amountPaid: 150 } : {}) } },
});

await check('unnumbered: sparse settled+unpaid straddle flagged, amount unchanged', () => {
  // Indistinguishable: settled 3-4 + new 1-2, OR half-paid 1-4.
  const lessons = [
    lesson('a', '2026-11-07', undefined, true),
    lesson('b', '2026-11-14', undefined, true),
    lesson('c', '2026-12-12', undefined),
    lesson('d', '2026-12-19', undefined),
  ];
  const due = calculateDuePaymentCycles([student], [group], lessons, []);
  assert.equal(due.length, 1);
  assert.equal(due[0].amountDue, 300, 'amount math unchanged — no pricing decision taken');
  assert.equal(due[0].needsPricingReview, true, 'guard flags it non-payable');
  assert.match(due[0].pricingReviewReason || '', /من غير رقم جلسة/);
});

await check('unnumbered: explicit anchor / full history / all-unpaid NOT flagged', () => {
  // Explicit current 1-2 anchors derivation (N1 shape): nothing due.
  const anchored = calculateDuePaymentCycles([student], [group], [
    lesson('a', '2026-11-07', undefined, true),
    lesson('b', '2026-11-14', undefined, true),
    lesson('c', '2026-12-12', 1),
    lesson('d', '2026-12-19', 2),
  ], []);
  assert.equal(anchored.length, 0, 'anchored straddle still bills nothing mid-package');

  // Explicit numbers everywhere, half-paid complete: payable as before.
  const explicit = calculateDuePaymentCycles([student], [group], [
    lesson('a', '2026-11-07', 1, true),
    lesson('b', '2026-11-14', 2, true),
    lesson('c', '2026-11-21', 3),
    lesson('d', '2026-11-28', 4),
  ], []);
  assert.equal(explicit.length, 1);
  assert.equal(explicit[0].amountDue, 300);
  assert.notEqual(explicit[0].needsPricingReview, true);

  // All-unpaid unnumbered complete cycle owes 600 either way: payable.
  const allUnpaid = calculateDuePaymentCycles([student], [group], [
    lesson('a', '2026-11-07', undefined),
    lesson('b', '2026-11-14', undefined),
    lesson('c', '2026-11-21', undefined),
    lesson('d', '2026-11-28', undefined),
  ], []);
  assert.equal(allUnpaid.length, 1);
  assert.equal(allUnpaid[0].amountDue, 600);
  assert.notEqual(allUnpaid[0].needsPricingReview, true);

  // Full history with absent sessions proving position (N3 shape):
  // segmentation is evidenced, nothing due mid-package, no flag.
  const absent = (id: string, date: string): any => ({
    ...lesson(id, date, undefined),
    report: { studentAttendance: { s1: 'absent' } },
  });
  const history = calculateDuePaymentCycles([student], [group], [
    absent('o1', '2026-10-24'), absent('o2', '2026-10-31'),
    lesson('a', '2026-11-07', undefined, true),
    lesson('b', '2026-11-14', undefined, true),
    lesson('c', '2026-12-12', undefined),
    lesson('d', '2026-12-19', undefined),
  ], []);
  assert.equal(history.length, 0, 'evidenced history still segments, no mid-package bill');
});

await check('unnumbered: parent portal withholds ambiguous amount, paid facts stay', async () => {
  const { buildParentPortalSnapshotForStudent } =
    await import('../services/parentPortalSnapshotPublisher.js');
  const lessons = [
    lesson('a', '2026-11-07', undefined, true),
    lesson('b', '2026-11-14', undefined, true),
    lesson('c', '2026-12-12', undefined),
    lesson('d', '2026-12-19', undefined),
  ];
  const snap: any = buildParentPortalSnapshotForStudent(
    { ...student, parentPhone: '01000000000', joinedDate: '2025-09-01' },
    group, lessons, [group], [], []);
  assert.equal(snap.payment.amountDue, 0,
    'ambiguous 300 never reaches the parent as due');
  assert.equal(snap.payment.cycleDue, false);
  assert.equal(snap.payment.cyclePaid, 300, 'settled share still shown truthfully');
  assert.equal(snap.payment.cycleTotal, 600);
});

console.log(`reviewPartials20261221: ${passed} checks passed`);
