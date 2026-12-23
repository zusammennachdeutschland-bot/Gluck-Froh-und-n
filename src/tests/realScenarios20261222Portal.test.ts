/**
 * REAL scenario testing 2026-12-22 — Area 4: parent portal / homework /
 * games / certificates. Gap tests only (existing suites cover the rest).
 * Real-life shapes: siblings Kinda+Judy in one group, one family link,
 * archiving one sibling, online homework assigned to a group with a
 * Cairo deadline, a game finished at 59/60/61%, a certificate issued in
 * German vs Arabic, report title picker fed more options than the cap.
 * Nothing is sent anywhere; Firestore paths are pinned via the pure
 * planners + source pins. Unwired (not in package.json test chain).
 * Run: TZ=Africa/Cairo TMPDIR=~/workspace/.tmp npx tsx src/tests/realScenarios20261222Portal.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

// Storage mock first: homework identity/storage helpers read localStorage.
class MockStorage {
  store = new Map<string, string>();
  get length() { return this.store.size; }
  clear() { this.store.clear(); }
  getItem(k: string) { return this.store.has(k) ? this.store.get(k)! : null; }
  key(i: number) { return Array.from(this.store.keys())[i] ?? null; }
  removeItem(k: string) { this.store.delete(k); }
  setItem(k: string, v: string) { this.store.set(k, String(v)); }
}
const mockStorage = new MockStorage();
(globalThis as any).localStorage = mockStorage;
(globalThis as any).window = {
  localStorage: mockStorage,
  location: { origin: 'https://glueck.example.com', search: '', pathname: '/' },
  dispatchEvent: () => true,
  addEventListener: () => {},
  removeEventListener: () => {}
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

async function run(): Promise<void> {
  const { buildParentPortalSnapshotForStudent, buildPortalCertificateEntries } =
    await import('../services/parentPortalSnapshotPublisher');
  const token = await import('../shared/parentPortalToken');
  const { normalizeParentPortalDto } = await import('../shared/parentPortalTypes');
  const { assertPortalStudentNotArchived } = await import('../shared/parentPortalService');
  const hw = await import('../shared/homeworkStorageSync');
  const api = await import('../api/expressApp');
  const games = await import('../shared/components/games/useTemplateGameQuestions');
  const { sanitizeLernstudioGameResult } = await import('../shared/lernstudioGameResults');
  const cert = await import('../utils/certificateUtils');
  const teacher = await import('../utils/teacherUtils');
  const grain = await import('../services/grainSummaryComposer');

  // ---- Fixture: Kinda + Judy, same group, two reported lessons + next ----
  const group: any = {
    id: 'g_kj', name: 'Kinda and Judy', type: 'online',
    sessionCount: 4, startingSessionNumber: 1, pricePerSession: 100
  };
  const kinda: any = {
    id: 'stu_kinda', name: 'Kinda Mohamed Sayed', nameAr: 'كيندا محمد سيد',
    certificateName: 'Kinda Mohamed Sayed', groupId: 'g_kj', status: 'active',
    grade: 'Grade 5', parentPhone: '01112345678'
  };
  const judy: any = {
    id: 'stu_judy', name: 'Judy Mohamed Sayed', nameAr: 'جودي محمد سيد',
    certificateName: 'Judy Mohamed Sayed', groupId: 'g_kj', status: 'active',
    grade: 'Grade 5', parentPhone: '+20 111 234 5678'
  };
  const lessons: any[] = [
    {
      id: 'l1', date: '2026-12-12', time: '17:00', groupId: 'g_kj',
      title: 'Präteritum', type: 'online', status: 'completed',
      report: {
        studentAttendance: { stu_kinda: 'present', stu_judy: 'absent' },
        arabicTopicsExplained: 'الماضي البسيط مع haben و sein',
        arabicHomeworkRequired: 'اكتب خمس جمل في الماضي',
        homeworkTitle: 'Präteritum',
        teacherNotes: 'PRIVATE: Judy family travelling, do not publish',
        recordingLink: 'https://www.youtube.com/watch?v=abc123XYZ09',
        zoomLink: 'https://zoom.us/j/123456789?pwd=secretpass',
        studentPerformance: {
          stu_kinda: { generatedFeedback: { parent: 'كيندا شاركت كويس جدًا النهاردة' } },
          stu_judy: { generatedFeedback: { parent: 'جودي غابت النهاردة' } }
        }
      }
    },
    {
      id: 'l2', date: '2026-12-19', time: '17:00', groupId: 'g_kj',
      title: 'Wohnen', type: 'online', status: 'completed',
      report: {
        studentAttendance: { stu_kinda: 'present', stu_judy: 'present' },
        arabicTopicsExplained: 'السكن وأسماء الغرف',
        studentHomeworkDone: { stu_kinda: 'yes', stu_judy: 'no' },
        studentHomeworkGrade: { stu_kinda: 9, stu_judy: 4 },
        arabicHomeworkRequired: 'صفحة ٤٥ تمرين ٣'
      }
    },
    {
      id: 'l3', date: '2026-12-26', time: '17:00', groupId: 'g_kj',
      title: 'Wohnen Teil 2', type: 'online', status: 'scheduled'
    },
    // Another child's private lesson must never enter either snapshot.
    {
      id: 'l_priv', date: '2026-12-18', time: '20:00', groupId: 'g_other',
      studentId: 'stu_other', title: 'Private Other', type: 'online', status: 'completed',
      report: {
        studentAttendance: { stu_other: 'present' },
        arabicHomeworkRequired: 'واجب طالب تاني خالص',
        arabicTopicsExplained: 'موضوع خاص بطالب تاني'
      }
    }
  ];
  const snapK: any = buildParentPortalSnapshotForStudent(kinda, group, lessons, [group], []);
  const snapJ: any = buildParentPortalSnapshotForStudent(judy, group, lessons, [group], []);

  await check('portal snapshot is per-student: attendance/homework grade/feedback never cross siblings', () => {
    assert.equal(snapK.studentId, 'stu_kinda');
    assert.equal(snapJ.studentId, 'stu_judy');
    assert.deepEqual(
      [snapK.attendance.present, snapK.attendance.absent], [2, 0], 'Kinda attended both');
    assert.deepEqual(
      [snapJ.attendance.present, snapJ.attendance.absent], [1, 1], 'Judy missed the first');
    const hwK = snapK.openHomework.find((r: any) => r.date === '2026-12-12');
    const hwJ = snapJ.openHomework.find((r: any) => r.date === '2026-12-12');
    assert.equal(hwK.done, true); assert.equal(hwK.grade, 9);
    assert.equal(hwJ.done, false); assert.equal(hwJ.grade, 4);
    assert.ok(JSON.stringify(snapK).includes('كيندا شاركت'));
    assert.ok(!JSON.stringify(snapK).includes('جودي غابت'), "sibling feedback not in Kinda's snapshot");
    assert.ok(!JSON.stringify(snapJ).includes('كيندا شاركت'), "sibling feedback not in Judy's snapshot");
  });

  await check('portal shows lessons/reports/homework/recordings/next lesson; no private notes or Zoom join link', () => {
    for (const snap of [snapK, snapJ]) {
      assert.equal(snap.nextLesson.date, '2026-12-26', 'next lesson shown');
      assert.ok(snap.openHomework.some((r: any) => r.writtenText.includes('صفحة ٤٥')),
        'latest homework shown as upcoming');
      assert.ok(snap.recordings.some((r: any) => r.url.includes('youtube.com/watch')),
        'past recording shown');
      const blob = JSON.stringify(snap);
      assert.ok(!blob.includes('PRIVATE'), 'teacher-private notes never publish');
      assert.ok(!blob.includes('zoom.us/j/'), 'live Zoom join link never publishes');
      assert.ok(!blob.includes('secretpass'), 'Zoom password never publishes');
      assert.ok(!blob.includes('واجب طالب تاني'), "another child's homework never publishes");
      assert.ok(!blob.includes('موضوع خاص بطالب تاني'), "another child's taught topic never publishes");
    }
    assert.ok(JSON.stringify(snapK.taughtHistory || snapK.taught || '').includes('السكن')
      || JSON.stringify(snapK).includes('السكن'), 'what was explained is shown');
  });

  await check('siblings share ONE family link (phone formats collapse); archived sibling drops out', () => {
    const groups = token.findSiblingGroups([kinda, judy,
      { id: 'stu_solo', name: 'Solo Kid', parentPhone: '01098765432', status: 'active' }]);
    assert.equal(groups.length, 1, 'one sibling group');
    assert.deepEqual(groups[0].students.map((s: any) => s.id).sort(), ['stu_judy', 'stu_kinda']);
    const archived = token.findSiblingGroups([kinda, { ...judy, status: 'archived' }]);
    assert.equal(archived.length, 0, 'archived student is not a sibling candidate');
    const familyDoc: any = {
      token: 'AbC123xYz789', studentId: 'stu_kinda',
      studentIds: ['stu_kinda', 'stu_judy'], ownerUid: 'teacher1',
      createdAt: '2026-12-01T10:00:00.000Z', revoked: false, lastSnapshotAt: null
    };
    assert.deepEqual(token.getFamilyStudentIds(familyDoc), ['stu_kinda', 'stu_judy']);
    assert.equal(token.isLivePortalTokenDocForStudent(familyDoc, 'stu_judy'), true);
  });

  await check('archiving one sibling detaches only her; solo archive revokes; snapshot delete is part of revoke', () => {
    const familyDoc: any = {
      token: 'AbC123xYz789', studentId: 'stu_kinda',
      studentIds: ['stu_kinda', 'stu_judy'], ownerUid: 'teacher1',
      createdAt: '2026-12-01T10:00:00.000Z', revoked: false, lastSnapshotAt: null
    };
    assert.deepEqual(token.planArchivedStudentTokenCleanup(familyDoc, 'stu_judy'),
      { action: 'remove-from-family', remainingIds: ['stu_kinda'] },
      'sibling keeps the family link');
    assert.deepEqual(token.planArchivedStudentTokenCleanup(familyDoc, 'stu_other'),
      { action: 'none', remainingIds: ['stu_kinda', 'stu_judy'] });
    const soloDoc: any = { ...familyDoc, studentIds: undefined };
    assert.deepEqual(token.planArchivedStudentTokenCleanup(soloDoc, 'stu_kinda'),
      { action: 'revoke', remainingIds: [] }, 'solo link fully revoked on archive');
    // After detach, the archived child is no longer covered by the link.
    const after: any = { ...familyDoc, studentIds: ['stu_kinda'] };
    assert.equal(token.isLivePortalTokenDocForStudent(after, 'stu_judy'), false);
    assert.equal(token.isLivePortalTokenDocForStudent(after, 'stu_kinda'), true);
    // Service: revoke = detach + local map removal + snapshot deletion.
    const svc = read('src/shared/parentPortalService.ts');
    const fn = svc.slice(svc.indexOf('export async function revokePortalAccessForArchivedStudent'));
    assert.ok(fn.slice(0, 1600).includes('deleteParentPortalSnapshot(cleanId)'),
      'archive revoke deletes the snapshot');
    assert.ok(fn.slice(0, 1600).includes('removeLocalParentPortalToken(cleanId)'));
    assert.throws(() => assertPortalStudentNotArchived('archived', true),
      'creating a link for an archived student is refused');
  });

  await check('restore does NOT revive the old link: revoked doc is never reusable, restore re-revokes', () => {
    const revokedDoc: any = {
      token: 'AbC123xYz789', studentId: 'stu_judy', ownerUid: 'teacher1',
      createdAt: '2026-12-01T10:00:00.000Z', revoked: true, lastSnapshotAt: null
    };
    assert.equal(token.pickReusableParentPortalToken([revokedDoc], 'stu_judy'), null,
      'a restored student gets no reusable old token — a fresh link must be created');
    assert.equal(token.isLivePortalTokenDocForStudent(revokedDoc, 'stu_judy'), false);
    const ctx = read('src/context/AppContext.tsx');
    assert.ok(ctx.includes('archived->active restore revokes any surviving'),
      'restore path revokes any surviving token so the old link never revives');
  });

  await check('course guest key: stable per student, differs per sibling, never the raw token', () => {
    const keyK = (api as any).derivePortalCourseGuestKey('teacher1', 'stu_kinda');
    const keyK2 = (api as any).derivePortalCourseGuestKey('teacher1', 'stu_kinda');
    const keyJ = (api as any).derivePortalCourseGuestKey('teacher1', 'stu_judy');
    assert.equal(keyK, keyK2, 'same student = same course profile across visits/token rotation');
    assert.notEqual(keyK, keyJ, 'siblings get separate course profiles');
    assert.ok(!keyK.includes('stu_kinda') && !keyK.includes('teacher1'), 'key reveals no ids');
    assert.equal((api as any).derivePortalCourseGuestKey('', 'stu_kinda'), '', 'no owner = no shared key');
    // DTO boundary: a guest key echoing/containing the raw token is dropped.
    const rawToken = 'AbC123xYz789';
    const poisoned = normalizeParentPortalDto(
      { student: { name: 'Kinda' }, courseGuestKey: `x${rawToken}y` }, rawToken);
    assert.equal((poisoned as any)?.courseGuestKey, undefined, 'token-bearing guest key dropped');
    const clean = normalizeParentPortalDto(
      { student: { name: 'Kinda' }, courseGuestKey: keyK }, rawToken);
    assert.equal((clean as any)?.courseGuestKey, keyK, 'opaque guest key passes through');
  });

  // ---- Online homework: create for the group, assign, submit, grade, close ----
  const roster = [
    { id: 'stu_kinda', name: 'Kinda Mohamed Sayed', groupId: 'g_kj', status: 'active' },
    { id: 'stu_judy', name: 'Judy Mohamed Sayed', groupId: 'g_kj', status: 'active' },
    { id: 'stu_arch', name: 'Archived Kid', groupId: 'g_kj', status: 'archived' },
    { id: 'stu_other', name: 'Other Group Kid', groupId: 'g_other', status: 'active' }
  ];
  const assignment: any = {
    id: 'hw_wohnen_1', title: 'Wohnen — Zimmer', isActive: true, status: 'active',
    audienceMode: 'group', groupId: 'g_kj', groupName: 'Kinda and Judy',
    assignedStudents: roster.filter((s) => s.groupId === 'g_kj')
      .map((s) => ({ id: s.id, name: s.name, groupId: s.groupId })),
    questionTypes: ['mc_de_ar', 'article_quiz'], questionCount: 2, targetQuestionCount: 2,
    maxAttempts: 1, allowReplay: false, deadline: '2026-12-24',
    createdAt: '2026-12-19T18:00:00.000Z', createdBy: 'Herr Abdul-rahman Ghareeb',
    setSnapshot: {
      id: 'set_wohnen',
      items: [
        { id: 'it1', german: 'das Zimmer', arabic: 'الغرفة', article: 'das' },
        { id: 'it2', german: 'die Küche', arabic: 'المطبخ', article: 'die' }
      ]
    }
  };

  await check('homework assigned to the group: only its active students are authorized', () => {
    const authorized = hw.getAuthorizedGroupStudentsForAssignment(assignment, roster as any);
    assert.deepEqual(authorized.map((s: any) => s.id).sort(), ['stu_judy', 'stu_kinda'],
      'archived + other-group students are not authorized');
    const normalized = hw.normalizeHomeworkAssignment({ ...assignment });
    assert.equal(normalized.audienceMode, 'group');
    // Assignment was created while stu_arch was active (snapshot holds
    // her); she was archived afterwards. Follow-up roster already
    // excluded her; authorization with a roster now does too.
    const followUp = hw.getHomeworkFollowUpRoster(assignment, roster as any);
    assert.deepEqual(followUp.map((s: any) => s.id).sort(), ['stu_judy', 'stu_kinda'],
      'follow-up roster drops the since-archived student');
    // Open homework never leaks a roster.
    const open = hw.normalizeHomeworkAssignment(
      { ...assignment, id: 'hw_open', audienceMode: 'open', groupId: 'all' });
    assert.deepEqual(hw.getAuthorizedGroupStudentsForAssignment(open, roster as any), []);
  });

  await check('homework deadline is Cairo end-of-day; dueDate gets the 14-day grace', () => {
    // 2026-12-24 23:30 Cairo = 21:30 UTC (winter, UTC+2): still open.
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(
      assignment, Date.parse('2026-12-24T21:30:00.000Z')), true, 'open on deadline evening Cairo');
    // 2026-12-25 00:30 Cairo = 22:30 UTC on the 24th: closed.
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(
      assignment, Date.parse('2026-12-24T22:30:00.000Z')), false, 'closed after Cairo midnight');
    const dueOnly = { ...assignment, deadline: undefined, dueDate: '2026-12-24' };
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(
      dueOnly, Date.parse('2027-01-05T12:00:00.000Z')), true, 'dueDate grace keeps it open');
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(
      dueOnly, Date.parse('2027-01-09T12:00:00.000Z')), false, 'auto-closes 14 days after dueDate');
  });

  await check('submit + grade: server re-grades, a claimed-correct wrong answer does not count', async () => {
    const graded = await (api as any).__gradeServerHomeworkResponsesForTesting(assignment, [
      { questionId: 'q1', itemId: 'it1', questionType: 'mc_de_ar', selectedAnswer: 'الغرفة', isCorrect: true },
      { questionId: 'q2', itemId: 'it2', questionType: 'article_quiz', selectedAnswer: 'der', isCorrect: true }
    ], { requireKnownQuestion: true });
    assert.equal(graded.valid, true);
    assert.equal(graded.verifiedResponses.filter((r: any) => r.isCorrect).length, 1,
      'die Küche answered "der" is wrong despite the client claiming correct');
    assert.equal(hw.isHomeworkSubmissionCompleted(
      { status: 'completed', completedAt: '2026-12-20T19:00:00.000Z' } as any), true);
    assert.equal(hw.isHomeworkSubmissionCompleted({ status: 'in_progress' } as any), false);
  });

  await check('close then reopen: closed homework refuses students, reopen sticks past deadline', async () => {
    const key = hw.getAssignmentsStorageKey(null);
    mockStorage.setItem(key, JSON.stringify([{ ...assignment, deadline: '2020-01-01' }]));
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(
      { ...assignment, deadline: '2020-01-01' }), false, 'long-past deadline = closed');
    const closed = await hw.setHomeworkAssignmentActiveStatus('hw_wohnen_1', false);
    assert.equal(closed.assignment?.status, 'closed');
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(closed.assignment as any), false);
    const reopened = await hw.setHomeworkAssignmentActiveStatus('hw_wohnen_1', true);
    assert.equal(reopened.assignment?.status, 'active');
    assert.equal(hw.isHomeworkAssignmentOpenForStudents(reopened.assignment as any), true,
      'manual reopen after the deadline stays open (manualReopenedAt)');
  });

  // ---- Games victory boundary 59/60/61 ----
  await check('games victory boundary: 59% fails, 60% and 61% win (accuracy + stored result)', () => {
    assert.equal(games.computeTemplateGameAccuracy(59, 100), 59);
    assert.equal(games.computeTemplateGameAccuracy(60, 100), 60);
    assert.equal(games.computeTemplateGameAccuracy(61, 100), 61);
    assert.deepEqual(games.decideTemplateGameEnd(59), { passed: false, showVictory: false });
    assert.deepEqual(games.decideTemplateGameEnd(60), { passed: true, showVictory: true });
    assert.deepEqual(games.decideTemplateGameEnd(61), { passed: true, showVictory: true });
    // Real deck shapes: 17/29 = 58.6% floors to 58 (no rounding into a win),
    // 3/5 is exactly 60 and wins.
    assert.equal(games.isTemplateGamePassed(17, 29), false);
    assert.equal(games.isTemplateGamePassed(3, 5), true);
    for (const [acc, expected] of [[59, false], [60, true], [61, true]] as const) {
      const stored = sanitizeLernstudioGameResult({
        id: `r${acc}`, setId: 'set_wohnen', gameMode: 'quiz',
        score: acc, maxScore: 100, accuracy: acc, passed: true, playedAt: 1
      } as any)!;
      assert.equal(stored.passed, expected, `stored result at ${acc}% passed=${expected}`);
    }
  });

  // ---- Certificates: name/language + branding always visible ----
  await check('certificate name follows language: Latin for de/en, Arabic for ar', () => {
    assert.equal(cert.resolveCertificateRecipientName('de', kinda).name, 'Kinda Mohamed Sayed');
    assert.equal(cert.resolveCertificateRecipientName('en', kinda).name, 'Kinda Mohamed Sayed');
    assert.equal(cert.resolveCertificateRecipientName('ar', kinda).name, 'Kinda Mohamed Sayed',
      'Arabic cert falls back to the student name field');
    const arabicNamed: any = { ...kinda, name: 'كيندا محمد سيد' };
    assert.equal(cert.resolveCertificateRecipientName('ar', arabicNamed).name, 'كيندا محمد سيد');
    const noLatin: any = { id: 'x', name: 'كيندا محمد سيد', certificateName: '' };
    assert.equal(cert.resolveCertificateRecipientName('de', noLatin).isMissing, true,
      'German certificate without a Latin name is flagged, never prints Arabic');
    assert.equal(cert.validateCertificateForm({
      language: 'de', student: kinda, recipientName: 'كيندا محمد سيد',
      issueDate: '2026-12-20', today: '2026-12-22'
    }), 'arabic_name_in_latin_certificate');
    assert.equal(cert.validateCertificateForm({
      language: 'de', student: kinda, recipientName: 'Kinda Mohamed Sayed',
      issueDate: '2026-12-20', today: '2026-12-22'
    }), null, 'valid German certificate passes');
    assert.equal(cert.validateCertificateForm({
      language: 'ar', student: { status: 'archived' }, recipientName: 'كيندا',
      issueDate: '2026-12-20', today: '2026-12-22'
    }), 'student_archived', 'no new certificate for an archived student');
    assert.equal(cert.validateCertificateForm({
      language: 'ar', student: kinda, recipientName: 'كيندا محمد سيد',
      issueDate: '2027-01-01', today: '2026-12-22'
    }), 'issue_date_future');
  });

  await check('certificate branding always visible: blank/generic teacher name resolves to the brand', () => {
    assert.equal(teacher.resolveCertificateTeacherName({}, 'de'), teacher.TEACHER_BRAND_NAME);
    assert.equal(teacher.resolveCertificateTeacherName({ teacherName: 'Teacher' }, 'en'),
      teacher.TEACHER_BRAND_NAME);
    assert.equal(teacher.resolveCertificateTeacherName({}, 'ar'), teacher.TEACHER_BRAND_NAME_AR);
    const renderer = read('src/components/certificates/templates/CertificateRenderer.tsx');
    assert.ok(renderer.includes('TeacherCrestLogo'), 'crest/logo always rendered');
    assert.ok(!renderer.includes('hideTeacherBranding'), 'no branding-hide option exists');
  });

  await check('portal certificates: only own, newest first, capped, no download link', () => {
    const certs: any[] = [
      { id: 'c1', studentId: 'stu_kinda', title: 'Wohnen abgeschlossen', certificateType: 'course', issueDate: '2026-11-01', score: 'A1' },
      { id: 'c2', studentId: 'stu_kinda', title: 'Präteritum Meister', certificateType: 'achievement', issueDate: '2026-12-20', score: '95%' },
      { id: 'c3', studentId: 'stu_judy', title: 'Judy Cert', certificateType: 'course', issueDate: '2026-12-21' },
      { id: 'c4', studentId: 'stu_kinda', title: 'Deleted Cert', certificateType: 'course', issueDate: '2026-12-22', deleted: true }
    ];
    const entries = buildPortalCertificateEntries(certs, 'stu_kinda');
    assert.deepEqual(entries.map((e: any) => e.title),
      ['Präteritum Meister', 'Wohnen abgeschlossen'], 'own certs only, newest first, deleted excluded');
    assert.ok(!JSON.stringify(entries).includes('http'), 'list only — no download link');
  });

  // ---- Report titles picker ≤8 German + ≤8 Arabic homework ----
  await check('report picker caps at 8 German titles + 8 Arabic homework options; only chosen enter report', () => {
    const germanTitles = [
      'Das Wetter heute', 'Die vier Jahreszeiten', 'Im Supermarkt einkaufen',
      'Mein Zimmer beschreiben', 'Die Familie vorstellen', 'Berufe und Arbeit',
      'In der Schule lernen', 'Freizeit und Hobbys', 'Essen und Trinken',
      'Die Stadt erkunden', 'Reisen mit dem Zug', 'Gesundheit und Körper'
    ];
    const parsedTitles = grain.parseLectureTitleOptions(germanTitles);
    assert.equal(parsedTitles.length, 8, `12 German titles capped to 8, got ${parsedTitles.length}`);
    const arabicHomework = [
      'اكتب خمس جمل عن غرفتك', 'احفظ كلمات السكن الجديدة', 'حل تمرين صفحة خمسة وأربعين',
      'استمع إلى التسجيل مرتين', 'اكتب براجراف عن عائلتك', 'راجع تصريف فعل يكون',
      'حل أسئلة الفهم في الكتاب', 'اكتب عشر جمل في الماضي', 'احفظ أسماء الغرف كلها',
      'صف بيتك في فقرة قصيرة', 'حل تمرين الأدوات المعرفة', 'اقرأ النص بصوت عال'
    ];
    const parsedHomework = grain.parseLectureHomeworkOptions(arabicHomework);
    assert.equal(parsedHomework.length, 8, `12 homework options capped to 8, got ${parsedHomework.length}`);
    // Multi-select: only the chosen titles/homework enter the report text.
    const chosenTitles = grain.combineLectureTitleSelection(
      parsedTitles, [parsedTitles[0], parsedTitles[2]]);
    assert.ok(chosenTitles.includes(parsedTitles[0]) && chosenTitles.includes(parsedTitles[2]));
    assert.ok(!chosenTitles.includes(parsedTitles[1]), 'unchosen title stays out of the report');
    const chosenHomework = grain.combineLectureHomeworkSelection(
      parsedHomework, [parsedHomework[1]]);
    assert.equal(chosenHomework, parsedHomework[1], 'only the chosen homework enters the report');
  });

  // ---- Team5: portal management page archived variants ----
  await check('management page uses canonical archived/deleted guard (no hand-rolled ===true checks)', async () => {
    const src = readFileSync(join(process.cwd(), 'src/pages/ParentPortalManagementPage.tsx'), 'utf8');
    assert.ok(src.includes("from '../utils/studentGroupGuards'"), 'canonical guard imported');
    assert.ok(!/status !== 'archived'|status === 'archived'|archived === true|archived !== true/.test(src),
      'no hand-rolled archived check left (synced variants read as active)');
    const guards = await import('../utils/studentGroupGuards');
    // The exact shapes the old page listed as active + bulk-created links for.
    for (const st of [
      { id: 'a', status: 'active', archived: 'true' },
      { id: 'b', status: 'Archived' },
      { id: 'c', status: 'active', isArchived: true },
      { id: 'd', status: 'active', archivedAt: '2026-12-01T00:00:00.000Z' },
    ]) {
      assert.equal(guards.isLiveActiveRecord(st), false, `${st.id} is not active`);
      assert.equal(guards.isArchivedRecord(st), true, `${st.id} is archived`);
    }
    assert.equal(guards.isLiveActiveRecord({ id: 'e', status: 'active' }), true, 'live student stays active');
    assert.equal(guards.isDeletedRecord({ id: 'f', deleted: 'true' }), true, 'deleted variant is deleted (orphan-link list)');
  });

  console.log(`\nrealScenarios20261222Portal: ${passed} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
