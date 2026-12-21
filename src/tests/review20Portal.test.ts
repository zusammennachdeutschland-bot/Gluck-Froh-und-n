/**
 * Review 20 — Portal/Security/MCP fixes.
 * P2-1 guest-key HMAC (opt-in env secret, legacy fallback preserved),
 * P2-2 archived portal guards, P2-3 honest revoke failures,
 * P3-1 MCP payload caps, P3-2 avatar http(s) gate, P3-3 family merge
 * caps/outside-sibling, calendar #8 prepare reports (sent/archived/1:1),
 * calendar #16 executor-side stale payment reminder replacement,
 * visual refresh-button clipping.
 * Run: tsx src/tests/review20Portal.test.ts
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { derivePortalCourseGuestKey, sanitizePortalAvatarUrl } from '../api/expressApp';
import { teacherCommandPayloadWithinDeviceCaps } from '../api/mcpServer';
import { executeTeacherCommand, todayLocalDateStr } from '../services/teacherCommandExecutors';
import {
  assertPortalStudentNotArchived,
  isParentPortalPartialError,
  ParentPortalPartialError
} from '../shared/parentPortalService';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// --- P2-1 guest key -------------------------------------------------------
await check('P2-1: no secret → legacy v1 key byte-for-byte (progress preserved)', () => {
  const legacy =
    's' +
    crypto.createHash('sha256').update('gluck-course-guest-v1:owner1:stu1', 'utf8').digest('hex').slice(0, 32);
  assert.equal(derivePortalCourseGuestKey('owner1', 'stu1', ''), legacy);
});

await check('P2-1: with server secret → HMAC key, not computable from public ids', () => {
  const legacy = derivePortalCourseGuestKey('owner1', 'stu1', '');
  const hmac = derivePortalCourseGuestKey('owner1', 'stu1', 'a-long-random-server-secret-0123456789abcdef');
  assert.notEqual(hmac, legacy);
  assert.match(hmac, /^s[0-9a-f]{32}$/);
  assert.equal(hmac, derivePortalCourseGuestKey('owner1', 'stu1', 'a-long-random-server-secret-0123456789abcdef'));
  assert.notEqual(hmac, derivePortalCourseGuestKey('owner1', 'stu2', 'a-long-random-server-secret-0123456789abcdef'));
  assert.notEqual(hmac, derivePortalCourseGuestKey('owner1', 'stu1', 'another-long-random-secret-0123456789abcdef'));
  const src = read('src/api/expressApp.ts');
  assert.ok(src.includes('process.env.PORTAL_COURSE_GUEST_SECRET'));
  assert.ok(src.includes("crypto.createHmac('sha256', secret)"));
});

// --- P3-2 avatar ----------------------------------------------------------
await check('P3-2: avatar gate accepts http(s), rejects data:/relative/javascript:', () => {
  assert.equal(sanitizePortalAvatarUrl('https://example.com/p.jpg'), 'https://example.com/p.jpg');
  assert.equal(sanitizePortalAvatarUrl(' http://example.com/p.jpg '), 'http://example.com/p.jpg');
  assert.equal(sanitizePortalAvatarUrl('data:image/png;base64,AAAA'), '');
  assert.equal(sanitizePortalAvatarUrl('/local/p.jpg'), '');
  assert.equal(sanitizePortalAvatarUrl('javascript:alert(1)'), '');
  assert.equal(sanitizePortalAvatarUrl(undefined), '');
  const src = read('src/api/expressApp.ts');
  assert.ok(!src.includes('isSafePublicImageUrl(snapAvatar)'), 'DTO avatar must not use homework-image gate');
  assert.ok(!/isSafePublicImageUrl\(\(snap as any\)\.student\.avatarUrl\)/.test(src), 'picker avatar gate fixed');
  assert.ok(src.includes('isSafePublicImageUrl(item.imageUrl)'), 'homework images keep #38 gate');
});

// --- P3-1 MCP payload caps ------------------------------------------------
await check('P3-1: payload caps mirror device validator', () => {
  assert.equal(teacherCommandPayloadWithinDeviceCaps({ title: 'x', words: [{ de: 'die Katze' }] }), true);
  // 200 verb words with conjugations ≈720k chars (review repro)
  const big = {
    words: Array.from({ length: 200 }, () => ({
      de: 'x'.repeat(200),
      ar: 'y'.repeat(200),
      conjugation: Array.from({ length: 6 }, () => 'z'.repeat(200)),
    })),
  };
  assert.equal(teacherCommandPayloadWithinDeviceCaps(big), false);
  assert.equal(teacherCommandPayloadWithinDeviceCaps({ note: 'x'.repeat(10001) }), false);
  assert.equal(teacherCommandPayloadWithinDeviceCaps({ ids: Array.from({ length: 501 }, () => 'a') }), false);
  const src = read('src/api/mcpServer.ts');
  const queueAt = src.indexOf('async function queueTeacherCommand');
  const capAt = src.indexOf('teacherCommandPayloadWithinDeviceCaps(payload)', queueAt);
  const writeAt = src.indexOf('getAuthoritativeFirestore()', queueAt);
  assert.ok(capAt > queueAt && capAt < writeAt, 'cap checked before any Firestore write');
});

// --- executor harness -----------------------------------------------------
type AnyRec = Record<string, any>;
function makeCtx(opts: AnyRec = {}) {
  const enqueued: AnyRec[] = [];
  const cleared: string[] = [];
  const regen: string[] = [];
  const pending: AnyRec[] = opts.pending ?? [];
  const services: AnyRec = {
    buildQueueMessageForStudent: (student: AnyRec, lesson: AnyRec) => `report:${student.id}:${lesson.id}`,
    buildPaymentReminderMessage: (cycle: AnyRec) => `تذكير بالدفع: ${cycle.studentName} — ${cycle.amountDue} جنيه`,
    enqueuePendingDispatchMessage: (entry: AnyRec) => {
      enqueued.push(entry);
      return { ...entry, id: `pd_${enqueued.length}`, createdAt: '', status: 'pending' };
    },
    getPendingDispatchMessages: () => pending,
    clearPendingDispatchMessage: (id: string) => cleared.push(id),
    isPaymentReminderSent: opts.isPaymentReminderSent ?? (() => ({ isSent: false })),
    isStudentReportDispatched: opts.isStudentReportDispatched ?? (() => ({ isSent: false })),
    getLocalAssignments: () => [],
    getLocalSubmissions: () => [],
    getDuePaymentReminders: () => opts.cycles ?? [],
    regenerateParentPortalToken: async (id: string) => {
      regen.push(id);
      return 'tok';
    },
    getTeacherProfile: () => null,
  };
  const ctx: AnyRec = {
    students: opts.students ?? [],
    groups: opts.groups ?? [{ id: 'g1', name: 'Freitag' }],
    lessons: opts.lessons ?? [],
    payments: [],
    app: { teacherCommandServices: services },
  };
  return { ctx, enqueued, cleared, regen };
}
const cmd = (type: string, payload: AnyRec): AnyRec => ({
  id: `cmd_${type}`,
  type,
  payload,
  status: 'pending',
  createdAt: new Date().toISOString(),
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  createdBy: 'mcp',
  ownerUid: 'teacher1',
});
const student = (partial: AnyRec): AnyRec => ({
  name: partial.id,
  grade: 'Grade 6',
  groupId: 'g1',
  parentPhone: '01000000001',
  status: 'active',
  ...partial,
});
const lesson = (partial: AnyRec): AnyRec => ({
  groupId: 'g1',
  groupName: 'Freitag',
  title: 'حصة',
  date: '2026-12-04',
  time: '15:00',
  durationMinutes: 60,
  type: 'online',
  grade: 'Grade 6',
  sessionNumber: 1,
  totalSessionsInPackage: 4,
  status: 'scheduled',
  paymentStatus: 'pending',
  amountDue: 400,
  amountPaid: 0,
  ...partial,
});

// --- P2-2 archived regenerate ---------------------------------------------
await check('P2-2: MCP regenerate refuses archived student, mints nothing', async () => {
  const { ctx, regen } = makeCtx({ students: [student({ id: 's1', status: 'archived' })] });
  const res = await executeTeacherCommand(cmd('regenerate_portal_link', { studentId: 's1' }) as never, ctx as never);
  assert.equal(res.ok, false);
  assert.match(res.message, /مؤرشف/);
  assert.deepEqual(regen, []);
});

await check('P2-2: profile + publisher archived guards (source)', () => {
  const modal = read('src/components/StudentProfileModal.tsx');
  // Stale pin updated: guard widened further to
  // isStudentProfilePortalArchived = archived variants OR deleted
  // variants (isDeleted26), not just deleted===true — stronger.
  assert.ok(modal.includes('const portalArchived = isStudentProfilePortalArchived(currentStudent);'));
  assert.ok(modal.includes('isStudentProfileArchived(student) || isDeleted26(student)'));
  assert.ok(modal.includes('if (portalArchived) return false;'), 'publish guard');
  assert.ok((modal.match(/if \(portalArchived\) return;/g) || []).length >= 2, 'create+regenerate guards');
  assert.ok(modal.includes('portalArchived ? ('), 'archived section renders instead of create/link actions');
  const pub = read('src/services/parentPortalSnapshotPublisher.ts');
  const nowAt = pub.indexOf('export async function publishParentPortalSnapshotForStudentNow');
  // Stale pin updated: guard is archivedFlag34 || goneFlag34
  // (archived AND deleted variant spellings/flags, not just
  // status==='archived') — archived/deleted never publish, stronger.
  const guardAt = pub.indexOf('if (archivedFlag34(student) || goneFlag34(student))', nowAt);
  const buildAt = pub.indexOf('buildParentPortalSnapshotForStudentWithMirrors(', nowAt);
  assert.ok(guardAt > nowAt && guardAt < buildAt, 'publisher refuses before building snapshot');
});

// --- calendar #8 prepare reports ------------------------------------------
await check('#8: sent report is not re-prepared; archived excluded; 1:1 included', async () => {
  const { ctx, enqueued } = makeCtx({
    students: [
      student({ id: 's1' }), // already sent
      student({ id: 's2', status: 'archived' }), // archived in group
      student({ id: 's3' }), // normal
      student({ id: 's4', groupId: '' }), // 1:1 student
    ],
    lessons: [
      lesson({ id: 'l1' }),
      lesson({ id: 'l2', groupId: '', groupName: '', studentId: 's4' }),
    ],
    isStudentReportDispatched: (studentId: string) =>
      studentId === 's1' ? { isSent: true, target: 'parent' } : { isSent: false },
  });
  const res = await executeTeacherCommand(
    cmd('prepare_parent_reports', { date: '2026-12-04' }) as never,
    ctx as never
  );
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(
    enqueued.map((e) => `${e.studentId}:${e.lessonId}`).sort(),
    ['s3:l1', 's4:l2']
  );
  assert.match(res.message, /أُرسل لولي الأمر بالفعل/);
});

await check('#8: student-target send does not block the parent report', async () => {
  const { ctx, enqueued } = makeCtx({
    students: [student({ id: 's1' })],
    lessons: [lesson({ id: 'l1' })],
    isStudentReportDispatched: () => ({ isSent: true, target: 'student' }),
  });
  const res = await executeTeacherCommand(
    cmd('prepare_parent_reports', { date: '2026-12-04' }) as never,
    ctx as never
  );
  assert.equal(res.ok, true, res.message);
  assert.equal(enqueued.length, 1);
});

// --- calendar #16 payment reminder replacement ----------------------------
await check('#16: changed amount replaces stale pending reminder', async () => {
  const today = todayLocalDateStr();
  const { ctx, enqueued, cleared } = makeCtx({
    students: [student({ id: 's1', name: 'علي' })],
    cycles: [
      {
        id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag',
        cycleLength: 4, amountDue: 400, lessonDates: [], lessonIds: [], status: 'due',
      },
    ],
    pending: [
      { id: 'pd_old', kind: 'payment_reminder', studentId: 's1', dateStr: today, message: 'تذكير بالدفع: علي — 500 جنيه', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(cmd('send_payment_reminder', { studentId: 's1' }) as never, ctx as never);
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(cleared, ['pd_old'], 'old-amount reminder cleared');
  assert.equal(enqueued.length, 1);
  assert.match(String(enqueued[0].message), /400/);
  assert.match(res.message, /استبدال/);
});

await check('#16: identical pending reminder still dedupes (no churn)', async () => {
  const today = todayLocalDateStr();
  const { ctx, enqueued, cleared } = makeCtx({
    students: [student({ id: 's1', name: 'علي' })],
    cycles: [
      {
        id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag',
        cycleLength: 4, amountDue: 500, lessonDates: [], lessonIds: [], status: 'due',
      },
    ],
    pending: [
      { id: 'pd_old', kind: 'payment_reminder', studentId: 's1', dateStr: today, message: 'تذكير بالدفع: علي — 500 جنيه', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(cmd('send_payment_reminder', { studentId: 's1' }) as never, ctx as never);
  assert.equal(res.ok, false);
  assert.equal(enqueued.length, 0);
  assert.deepEqual(cleared, []);
});

// --- P2-3 / P3-3 merge + duplicate cleanup (source: Firestore-bound) ------
await check('P2-3/P3-3: merge caps, outside-sibling, re-point, honest throws', () => {
  const svc = read('src/shared/parentPortalService.ts');
  assert.ok(svc.includes('MAX_PARENT_PORTAL_FAMILY_STUDENTS = 8'));
  assert.ok(svc.includes('ids.length > MAX_PARENT_PORTAL_FAMILY_STUDENTS'));
  // Team30 (2026-12-21): the outside-sibling check moved INTO
  // verifyFamilyMergeTokens (pure, unit-tested) and merge runs in one
  // transaction re-verifying both docs; failure tracking is the
  // partial-error detach result.
  const tokenSrc = read('src/shared/parentPortalToken.ts');
  assert.ok(
    tokenSrc.includes('!getFamilyStudentIds(keepDoc).every((id) => ids.includes(id))'),
    'kept doc outside-sibling check inside verifyFamilyMergeTokens'
  );
  assert.ok(svc.includes('studentIds: ids,'), 'family ids written');
  assert.ok(svc.includes('studentId: ids[0]'), 'primary re-pointed');
  assert.ok(svc.includes('cleanupFailed'), 'merge/duplicate detach failure tracked');
  assert.ok(svc.includes('الرابط القديم لسه شغال'), 'honest message names live old link');
  // throws happen after local map/republish in merge
  const mergeAt = svc.indexOf('export async function mergeParentPortalTokensIntoFamily');
  const localAt = svc.indexOf('setLocalParentPortalToken(id, keepToken)', mergeAt);
  const throwAt = svc.indexOf('if (cleanupFailed)', mergeAt);
  assert.ok(localAt > mergeAt && throwAt > localAt);
  const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
  const confirmAt = mgmt.indexOf('const handleConfirmSiblings');
  const capAt = mgmt.indexOf('ids.length > 8', confirmAt);
  const createAt = mgmt.indexOf('await createFor(id,', confirmAt);
  assert.ok(capAt > confirmAt && capAt < createAt, '>8 refused before creating tokens');
});

// --- visual refresh clipping ----------------------------------------------
await check('visual: notices refresh button is icon-only (no clipped text in w-9)', () => {
  const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
  assert.ok(
    !/<RefreshCw className="w-3\.5 h-3\.5" \/>\s*\{_t\('تحديث', 'Refresh'/.test(mgmt),
    'no text inside btnIcon refresh button'
  );
  assert.ok(mgmt.includes("aria-label={_t('تحديث', 'Refresh', 'Aktualisieren')}"), 'label kept for a11y');
});


// --- Review20 pass2 -------------------------------------------------------
await check('pass2 #2 service archived guard + report-modal guard', () => {
  assert.throws(() => assertPortalStudentNotArchived('archived'), /مؤرشف/);
  assert.doesNotThrow(() => assertPortalStudentNotArchived('active'));
  assert.doesNotThrow(() => assertPortalStudentNotArchived(undefined));
  const svc = read('src/shared/parentPortalService.ts');
  assert.ok(
    (svc.match(/assertPortalStudentNotArchived\(opts\?\.studentStatus\)/g) || []).length >= 2,
    'create + regenerate both guard in the service'
  );
  const modal = read('src/components/ArabicParentReportModal.tsx');
  assert.ok(modal.includes("studentStatus: (activeStudent as { status?: string }).status"), 'modal passes status (Team30 also studentDeleted)');
  // Stale pin updated: modal refuses via isArchived21 || isGone21
  // (normalized/Arabic status, archived flags/stamps, deleted too)
  // before minting, and passes studentArchived/studentDeleted to the
  // service asserts — same refusal, stronger.
  assert.ok(modal.includes('if (isArchived21(activeStudent) || isGone21(activeStudent))'),
    'modal refuses archived before minting');
  assert.ok(modal.includes('studentArchived: isArchived21(activeStudent)'));
});

await check('pass2 #6 student-target send + lesson map does not block parent report', async () => {
  const { ctx, enqueued } = makeCtx({
    students: [student({ id: 's1' })],
    lessons: [lesson({ id: 'l1', whatsAppDispatchedStudents: { s1: '10:00' } })],
    isStudentReportDispatched: () => ({ isSent: true, target: 'student' }),
  });
  const res = await executeTeacherCommand(
    cmd('prepare_parent_reports', { date: '2026-12-04' }) as never,
    ctx as never
  );
  assert.equal(res.ok, true, res.message);
  assert.equal(enqueued.length, 1, 'parent report still prepared');
});

await check('pass2 #6 legacy lesson map with no record still counts as sent', async () => {
  const { ctx, enqueued } = makeCtx({
    students: [student({ id: 's1' })],
    lessons: [lesson({ id: 'l1', whatsAppDispatchedStudents: { s1: '10:00' } })],
    isStudentReportDispatched: () => ({ isSent: false }),
  });
  const res = await executeTeacherCommand(
    cmd('prepare_parent_reports', { date: '2026-12-04' }) as never,
    ctx as never
  );
  assert.equal(enqueued.length, 0);
  assert.match(res.message, /أُرسل لولي الأمر بالفعل/);
});

await check('pass2 #14 identical messages compared as multiset', async () => {
  const today = todayLocalDateStr();
  const cycle = (id: string) => ({
    id, studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag',
    cycleLength: 4, amountDue: 500, lessonDates: [], lessonIds: [], status: 'due',
  });
  const { ctx, enqueued, cleared } = makeCtx({
    students: [student({ id: 's1', name: 'علي' })],
    cycles: [cycle('cyc_1'), cycle('cyc_2')],
    pending: [
      { id: 'pd_a', kind: 'payment_reminder', studentId: 's1', dateStr: today, message: 'تذكير بالدفع: علي — 500 جنيه', status: 'pending' },
      { id: 'pd_b', kind: 'payment_reminder', studentId: 's1', dateStr: today, message: 'تذكير بالدفع: علي — 900 جنيه', status: 'pending' },
    ],
  });
  const res = await executeTeacherCommand(cmd('send_payment_reminder', { studentId: 's1' }) as never, ctx as never);
  assert.equal(res.ok, true, res.message);
  assert.deepEqual(cleared.sort(), ['pd_a', 'pd_b'], 'stale B cleared, not kept as "same"');
  assert.equal(enqueued.length, 2, 'both cycles queued');
});

await check('pass2 #14 already-sent clears stale pending reminder', async () => {
  const today = todayLocalDateStr();
  const { ctx, enqueued, cleared } = makeCtx({
    students: [student({ id: 's1', name: 'علي' })],
    cycles: [
      {
        id: 'cyc_1', studentId: 's1', studentName: 'علي', groupId: 'g1', groupName: 'Freitag',
        cycleLength: 4, amountDue: 400, lessonDates: [], lessonIds: [], status: 'due',
      },
    ],
    pending: [
      { id: 'pd_old', kind: 'payment_reminder', studentId: 's1', dateStr: today, message: 'تذكير بالدفع: علي — 500 جنيه', status: 'pending' },
    ],
    isPaymentReminderSent: () => ({ isSent: true }),
  });
  const res = await executeTeacherCommand(cmd('send_payment_reminder', { studentId: 's1' }) as never, ctx as never);
  assert.equal(res.ok, false);
  assert.deepEqual(cleared, ['pd_old'], 'old-amount pending cleared behind early return');
  assert.equal(enqueued.length, 0);
});

await check('pass2 #15 partial error carries live token; merge loop continues', () => {
  const err = new ParentPortalPartialError('old link still live', 'tok_live');
  assert.equal(isParentPortalPartialError(err), true);
  assert.equal(err.token, 'tok_live');
  assert.equal(isParentPortalPartialError(new Error('boom')), false);
  const svc = read('src/shared/parentPortalService.ts');
  assert.ok((svc.match(/new ParentPortalPartialError\(/g) || []).length >= 2, 'create + merge throw partial');
  const mgmt = read('src/pages/ParentPortalManagementPage.tsx');
  assert.ok(mgmt.includes('mergeWarnings'), 'per-sibling failures collected');
  assert.ok(mgmt.includes('isParentPortalPartialError(err)'), 'partial handled in mgmt');
  const confirmAt = mgmt.indexOf('const handleConfirmSiblings');
  const publishAt = mgmt.indexOf('publishParentPortalSnapshotForStudentNow', confirmAt);
  const mergeLoopAt = mgmt.indexOf('await mergeFamily(keepToken, mergeToken, ids)', confirmAt);
  assert.ok(mergeLoopAt > confirmAt && publishAt > mergeLoopAt, 'publish still runs after merge loop');
});

console.log(`\nreview20Portal: ${passed} checks passed`);
