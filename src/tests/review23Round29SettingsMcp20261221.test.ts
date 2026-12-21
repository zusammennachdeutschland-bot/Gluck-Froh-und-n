import assert from 'node:assert/strict';
import {
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
  validateAndSanitizeBackupPayload,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell } from '../utils/exportUtils';

/** Review23 ROUND29 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round29SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const T = 'TOK' + 'ENVALUE9abcdef';

// 1) homeworkAssignments was dedupe-only raw (R28 lead): object
// title, 'Closed'/'Group' spellings, padded groupId, deleted:'false'
// (truthy — live row dropped by Boolean consumers), archived:'true'
// with status active (resurrected open), deletedAt:'undefined'
// junk tombstone, Arabic-digit maxAttempts, boolean questionCount
// and id-less rows all restored verbatim.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    homeworkAssignments: [
      { id: ' hw1 ', title: { x: 1 }, status: 'Closed',
        isActive: 'false', audienceMode: 'Group', groupId: ' g1 ',
        deleted: 'false', deadline: '22/12/2026', maxAttempts: '٣',
        allowReplay: 'false', questionCount: true,
        contentSource: 'verbs', selectedItemIds: [' a ', 42, 'a'] },
      { id: 'hw2', status: 'deleted', deleted: 'yes', isActive: true },
      { id: 'hw3', archived: 'true', status: 'active', isActive: true },
      { id: 'hw4', deletedAt: 'undefined', status: 'active',
        isActive: true },
      { title: 'noid1' }, { title: 'noid2' },
      { id: 'hw5', status: 'مغلق', audienceMode: 'مجموعة',
        assignedStudents: [{ id: ' s1 ', deleted: 'false' },
          { id: 's2', deleted: 'yes' }] },
    ],
  });
  const [hw1, hw2, hw3, hw4, n1, n2, hw5] = v.data.homeworkAssignments;
  assert.equal(hw1.id, 'hw1');
  assert.equal(hw1.title, '');
  assert.equal(hw1.status, 'closed');
  assert.equal(hw1.isActive, false);
  assert.equal(hw1.audienceMode, 'group');
  assert.equal(hw1.groupId, 'g1');
  assert.equal(hw1.deleted, false, "deleted:'false' stays live");
  assert.equal(hw1.deadline, '2026-12-22');
  assert.equal(hw1.maxAttempts, 3);
  assert.equal(hw1.allowReplay, false);
  assert.equal(hw1.questionCount, undefined, 'boolean never invents 1');
  assert.equal(hw1.contentSource, 'verb');
  assert.deepEqual(hw1.selectedItemIds, ['a']);
  assert.equal(hw2.deleted, true);
  assert.equal(hw2.status, 'deleted');
  assert.equal(hw2.isActive, false);
  assert.equal(hw3.archived, true);
  assert.equal(hw3.isActive, false, 'archived never resurrects open');
  assert.equal(hw3.status, 'closed');
  assert.equal(hw4.deleted, false, "deletedAt:'undefined' is no tombstone");
  assert.ok(n1.id && n2.id && n1.id !== n2.id, 'id-less rows get ids');
  assert.equal(hw5.status, 'closed');
  assert.equal(hw5.audienceMode, 'group');
  assert.deepEqual(
    hw5.assignedStudents.map((s: any) => [s.id, s.deleted]),
    [['s1', false], ['s2', true]]);
}

// 2) homeworkSubmissions raw: padded reference ids, 'Completed',
// Arabic-digit scorePercentage, boolean score (invented 1),
// string counts and deleted:'yes' restored verbatim.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    homeworkSubmissions: [
      { id: ' sub1 ', assignmentId: ' hw1 ', studentId: ' s1 ',
        status: 'Completed', scorePercentage: '٨٥', score: true,
        correctAnswersCount: '4', totalQuestions: 5,
        attemptNumber: '2', deleted: 'false', studentName: { x: 1 },
        responses: [{ questionId: ' q1 ', isCorrect: 'false' }, 'junk'] },
      { id: 'sub2', deleted: 'yes', status: 'completed' },
      { id: 'sub3', status: 'قيد التنفيذ', scorePercentage: 140 },
    ],
  });
  const [s1, s2, s3] = v.data.homeworkSubmissions;
  assert.equal(s1.id, 'sub1');
  assert.equal(s1.assignmentId, 'hw1');
  assert.equal(s1.studentId, 's1');
  assert.equal(s1.status, 'completed');
  assert.equal(s1.scorePercentage, 85);
  assert.equal(s1.score, undefined, 'boolean score never invents 1');
  assert.equal(s1.correctAnswersCount, 4);
  assert.equal(s1.attemptNumber, 2);
  assert.equal(s1.deleted, false);
  assert.equal(s1.studentName, '');
  assert.deepEqual(s1.responses.map((r: any) => [r.questionId, r.isCorrect]),
    [['q1', false]]);
  assert.equal(s2.deleted, true);
  assert.equal(s3.status, 'in_progress');
  assert.equal(s3.scorePercentage, 100);
}

// 3) groupWeeklySessions raw: Arabic weekday, lowercase weekdayName,
// '5:00 PM' startTime, string duration, 'Biweekly_B' recurrence,
// 'Offline' sessionMode, 'Synced'/'Zoom_API' spellings, a
// javascript: join URL, junk timezone and deleted variants.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    groupWeeklySessions: [
      { id: ' gws1 ', groupId: ' g1 ', weekday: 'الاثنين',
        weekdayName: 'monday', startTime: '5:00 PM',
        durationMinutes: '60', recurrence: 'Biweekly_B',
        sessionMode: 'Offline', syncState: 'Synced',
        meetingSource: 'Zoom_API', zoomJoinUrl: 'javascript:alert(1)',
        deleted: 'false', timezone: 'junk/zone' },
      { id: 'gws2', weekday: 2, weekdayName: 'Monday',
        startTime: '17:00', deleted: 'yes' },
    ],
  });
  const [g1, g2] = v.data.groupWeeklySessions;
  assert.equal(g1.id, 'gws1');
  assert.equal(g1.groupId, 'g1');
  assert.equal(g1.weekday, 1);
  assert.equal(g1.weekdayName, 'Monday');
  assert.equal(g1.startTime, '17:00');
  assert.equal(g1.durationMinutes, 60);
  assert.equal(g1.recurrence, 'biweekly_b');
  assert.equal(g1.sessionMode, 'offline');
  assert.equal(g1.syncState, 'synced');
  assert.equal(g1.meetingSource, 'zoom_api');
  assert.equal(g1.zoomJoinUrl, undefined);
  assert.equal(g1.deleted, false);
  assert.equal(g1.timezone, undefined);
  assert.equal(g2.weekdayName, 'Tuesday', 'weekday wins over stale name');
  assert.equal(g2.deleted, true);
}

// 4) zoomMeetingRecords/History raw: 'Deleted'/'ACTIVE' statuses,
// javascript: joinUrl, boolean duration, string recurrence day,
// 'Cleanup_Archived' action and deleted variants.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    zoomMeetingRecords: [
      { id: ' zmr1 ', sessionId: ' gws1 ', groupId: ' g1 ',
        status: 'Deleted', joinUrl: 'https://zoom.us/j/123',
        durationMinutes: true, recurrenceWeeklyDay: '2',
        recurrenceRepeatInterval: '2', deleted: 'false' },
      { id: 'zmr2', status: 'ACTIVE', joinUrl: 'javascript:x',
        startTime: '6pm', timezone: 'africa/cairo' },
    ],
    zoomMeetingHistory: [
      { id: ' zmh1 ', sessionId: ' gws1 ', action: 'Cleanup_Archived',
        previousJoinUrl: 'javascript:x', deleted: 'yes' },
    ],
  });
  const [r1, r2] = v.data.zoomMeetingRecords;
  assert.equal(r1.id, 'zmr1');
  assert.equal(r1.sessionId, 'gws1');
  assert.equal(r1.status, 'deleted');
  assert.equal(r1.deleted, true, 'status deleted is a tombstone');
  assert.equal(r1.durationMinutes, undefined);
  assert.equal(r1.recurrenceWeeklyDay, 2);
  assert.equal(r1.recurrenceRepeatInterval, 2);
  assert.equal(r2.status, 'active');
  assert.equal(r2.joinUrl, undefined);
  assert.equal(r2.startTime, '18:00');
  assert.equal(r2.timezone, 'Africa/Cairo');
  const h = v.data.zoomMeetingHistory[0];
  assert.equal(h.action, 'cleanup_archived');
  assert.equal(h.previousJoinUrl, undefined);
  assert.equal(h.deleted, true);
}

// 5) grainRecordingMatches raw: 'Confirmed'/'Zoom_Meeting_Id'/'HIGH'
// spellings, string confidenceScore, non-array reasons,
// javascript: recording URL, padded reference ids, deleted variants.
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    grainRecordingMatches: [
      { id: ' grm1 ', lessonId: ' l1 ', groupId: ' g1 ',
        status: 'Confirmed', matchTier: 'Zoom_Meeting_Id',
        confidenceLevel: 'HIGH', confidenceScore: '96',
        reasons: 'x', grainRecordingUrl: 'javascript:x',
        deleted: 'false' },
      { id: 'grm2', status: 'مرفوض', deleted: 'yes',
        confidenceScore: 140, reasons: [' a ', 42] },
    ],
  });
  const [m1, m2] = v.data.grainRecordingMatches;
  assert.equal(m1.lessonId, 'l1');
  assert.equal(m1.status, 'confirmed');
  assert.equal(m1.matchTier, 'zoom_meeting_id');
  assert.equal(m1.confidenceLevel, 'high');
  assert.equal(m1.confidenceScore, 96);
  assert.deepEqual(m1.reasons, []);
  assert.equal(m1.grainRecordingUrl, undefined);
  assert.equal(m1.deleted, false);
  assert.equal(m2.status, 'rejected');
  assert.equal(m2.deleted, true);
  assert.equal(m2.confidenceScore, 100);
  assert.deepEqual(m2.reasons, ['a']);
}

// 6) Sweep of the remaining raw sections: dashboardPrefs junk,
// padded/duplicate dismissed/picker/pruned/nav ids, a numeric-id
// purged tombstone (dropped whole — the record resurrects),
// duplicate trash entries and a numeric financeNotifications id
// (regenerated — references break).
{
  const v: any = validateAndSanitizeBackupPayload({
    version: 2,
    dashboardPrefs: 'junk',
    dismissedDashboardLessons: [' l1 ', 'l1', 42, 'l2'],
    pickerNames: [' Ahmed ', 'Ahmed', 'Sara'],
    prunedLessonIds: [' l9 ', 'l9'],
    mobileBottomNavOrder: [' home ', 'home', 'students'],
    sidebarNavOrder: [' home ', 'home'],
    financeNotifications: [{ id: 42, title: 'x' }],
    recentlyDeleted: {
      students: [
        { item: { id: ' s1 ', name: 'old' }, deletedAt: '2026-12-01' },
        { item: { id: 's1', name: 'newer' }, deletedAt: '2026-12-02' },
      ],
      purgedRecords: [
        { id: 777, type: 'student', updatedAt: 1766000000000 },
        { id: ' p1 ', type: 'group', updatedAt: 1766000000000 },
      ],
    },
  });
  assert.equal(v.data.dashboardPrefs, undefined);
  // R23R30: numeric dismissed id kept as '42' (was dropped).
  assert.deepEqual(v.data.dismissedDashboardLessons, ['l1', '42', 'l2']);
  assert.deepEqual(v.data.pickerNames, ['Ahmed', 'Sara']);
  assert.deepEqual(v.data.prunedLessonIds, ['l9']);
  assert.deepEqual(v.data.mobileBottomNavOrder, ['home', 'students']);
  assert.deepEqual(v.data.sidebarNavOrder, ['home']);
  assert.equal(v.data.financeNotifications[0].id, '42');
  const trash = v.data.recentlyDeleted.students;
  assert.equal(trash.length, 1, 'duplicate trash entry collapsed');
  assert.equal(trash[0].item.name, 'newer');
  assert.deepEqual(
    v.data.recentlyDeleted.purgedRecords.map((p: any) => p.id).sort(),
    ['777', 'p1']);
}

// 7) Supervision: booklet جارٍ العمل/قيد المراجعة restored
// not_completed, weekly متأخر restored not_sent, stage-report
// تم الاعتماد/معتمد restored draft (re-send risk).
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'جارٍ العمل' },
      { status: 'قيد المراجعة' }, { status: 'قيد التنفيذ' }],
    weeklyPlanStatuses: [{ status: 'متأخر' }, { status: 'متأخرة' }],
    stageReports: [{ status: 'تم الاعتماد' }, { status: 'معتمد' }],
  });
  assert.deepEqual(school.bookletObservations.map((x: any) => x.status),
    ['partially_completed', 'partially_completed', 'partially_completed']);
  assert.deepEqual(school.weeklyPlanStatuses.map((x: any) => x.status),
    ['issue', 'issue']);
  assert.deepEqual(school.stageReports.map((x: any) => x.status),
    ['sent', 'sent']);
}

// 8) MCP keys: bare phone/tel and prefixed tel, zak/hostStartUrl/
// start_url/join_url, uid/userId/firebaseUid, walletId, cardLast4/
// cvvCode, privateNoteText/teacherCommentText, gradingRubric/
// solutionSteps/workedExample/modelAnswerSteps, facebookUrl/
// youtubeChannel, device installation/advertising/serial/bluetooth/
// wifi identifiers, payment routingCode/swiftBic/bic/branchCode and
// national-id family (passportExpiry/visa/emiratesId/civilId/iqama)
// survived. Address/DOB/medical/salary stay — product call.
{
  const out: any = stripCreds({
    phone: 'x', tel: 'x', contactPhone: 'x', parentTel: 'x',
    guardianTel: 'x', zak: 'x', zoomZak: 'x', hostStartUrl: 'x',
    start_url: 'x', join_url: 'x', uid: 'x', userId: 'x',
    firebaseUid: 'x', walletId: 'x', cardLast4: 'x', cvvCode: 'x',
    privateNoteText: 'x', teacherCommentText: 'x',
    gradingRubric: 'x', solutionSteps: 'x', workedExample: 'x',
    modelAnswerSteps: 'x', facebookUrl: 'x', youtubeChannel: 'x',
    installationId: 'x', advertisingId: 'x', serialNumber: 'x',
    bluetoothAddress: 'x', wifiSsid: 'x', ssid: 'x',
    routingCode: 'x', swiftBic: 'x', bic: 'x', branchCode: 'x',
    passportExpiry: 'x', visaNumber: 'x', emiratesId: 'x',
    civilId: 'x', iqamaNumber: 'x',
    name: 'keep', phoneEnabled: true, startTime: 'keep',
    walletName: 'keep', solutionCount: 3,
    facebookEnabled: true, serialCount: 2,
  });
  assert.deepEqual(out, {
    name: 'keep', phoneEnabled: true, startTime: 'keep',
    walletName: 'keep', solutionCount: 3,
    facebookEnabled: true, serialCount: 2,
  }, 'phone/zak/uid/device/payment/id keys stripped, innocents kept');
  const pending: any = redactPendingCommandDetails({ phone: 'x', zak: 'x' });
  assert.equal(pending.phone, '[redacted]');
  assert.equal(pending.zak, '[redacted]');
}

// 9) MCP free text: Arabic link labels beyond R28 (رابط الواجب/
// التسجيل/الفيديو/المحاضرة/الفصل/الطالب/المجموعة/الكورس/الشهادة/
// التقرير), possessive كود/رمز/رقم المحفظة بتاعي, حساب بنكي/رقم
// حسابي/الآيبان, German Zugangsdaten/Anmeldedaten/Benutzername and
// English username/login/credentials/pass phrase/recovery phrase/
// seed phrase/ssh key labels leaked whole.
{
  for (const s of [
    `رابط الواجب ${T}`, `رابط التسجيل ${T}`, `رابط الفيديو ${T}`,
    `رابط المحاضرة ${T}`, `رابط الفصل ${T}`, `رابط الطالب ${T}`,
    `رابط المجموعة ${T}`, `رابط الكورس ${T}`, `رابط الشهادة ${T}`,
    `رابط التقرير ${T}`,
    `كود الزوم بتاعي ${T}`, `رمز الاجتماع بتاعي ${T}`,
    `رقم المحفظة بتاعي ${T}`, `حساب بنكي ${T}`, `رقم حسابي ${T}`,
    `الآيبان ${T}`, `ايبان ${T}`,
    `Zugangsdaten ${T}`, `Anmeldedaten ${T}`, `Benutzername ${T}`,
    `Nutzername ${T}`,
    `username ${T}`, `user name ${T}`, `login ${T}`,
    `credentials ${T}`, `pass phrase ${T}`, `recovery phrase ${T}`,
    `seed phrase ${T}`, `ssh key ${T}`,
  ]) {
    assert.ok(!redactLinks(s).includes(T), `label redacted: ${s.slice(0, 40)}`);
  }
  assert.equal(redactLinks('username required'), 'username required');
  assert.equal(redactLinks('login required'), 'login required');
}

// 10) MCP free text: plural anyone-with-link token paths
// (/assignments/ /submissions/ /recordings/ /lessons/ /students/
// /groups/ /parents/ /certificates/ /reports/ /invoices/
// /payments/ /tokens/ /keys/ /secrets/ /credentials/ /accounts/
// /users/ /profiles/ /admin/ /dashboard/ /export/ /backup/
// /restore/ /verify-email/ /password-reset/ /forgot-password/
// /two-factor/ /mfa/ /otp/ /pin/) and Azure SAS signed-URL params
// (?st=/?se=/?sp=/?sv=/?sr=/?sk=/?spr=/?srt=/?ss=/?sip=/?expires=)
// leaked whole.
{
  for (const path of ['assignments', 'submissions', 'recordings',
    'lessons', 'students', 'groups', 'parents', 'certificates',
    'reports', 'invoices', 'payments', 'tokens', 'keys', 'secrets',
    'credentials', 'accounts', 'users', 'profiles', 'admin',
    'dashboard', 'export', 'backup', 'restore', 'verify-email',
    'password-reset', 'forgot-password', 'two-factor', 'mfa',
    'otp', 'pin']) {
    const s = `https://example.com/${path}/${T}`;
    assert.ok(!redactLinks(s).includes(T), `path redacted: /${path}/`);
  }
  for (const q of ['st', 'se', 'sp', 'sv', 'sr', 'sk', 'spr', 'srt',
    'ss', 'sip', 'expires', 'exp']) {
    const s = `https://example.com/x?${q}=${T}`;
    assert.ok(!redactLinks(s).includes(T), `query redacted: ?${q}=`);
  }
  assert.equal(redactLinks('https://example.com/lessons/monday'),
    'https://example.com/lessons/monday', 'digit-less slug stays');
}

// 11) Settings search: Arabic transliterations of the remaining
// Latin names in the real keywords (اكسبورت/امبورت, سيرتيفيكيت,
// فاينانس/ترانسفير, تمبلت/ديسكتوب, ميتنج/ريكوردنج, ابيرنس/اكسنت,
// اليرت/ريمايندر, تيشر/كرنسي, بيريود, كونتاكتس/اندرويد,
// ويزارد/ديفلوبر, مينتنانس, ايريز, ديفايس/كيو ار) never matched.
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['backup restore export import', 'اكسبورت'],
    ['backup restore export import', 'امبورت'],
    ['files downloads pdf certificates worksheets archive', 'سيرتيفيكيت'],
    ['payment finance bank transfer', 'فاينانس'],
    ['payment finance bank transfer', 'ترانسفير'],
    ['messages templates desktop', 'تمبلت'],
    ['messages templates desktop', 'ديسكتوب'],
    ['zoom meetings recordings', 'ميتنج'],
    ['zoom meetings recordings', 'ريكوردنج'],
    ['theme appearance color accent light', 'ابيرنس'],
    ['theme appearance color accent light', 'اكسنت'],
    ['notifications alerts sound reminder bell', 'اليرت'],
    ['notifications alerts sound reminder bell', 'ريمايندر'],
    ['profile teacher schedule currency', 'تيشر'],
    ['profile teacher schedule currency', 'كرنسي'],
    ['school hod periods', 'بيريود'],
    ['contacts android unify phone', 'كونتاكتس'],
    ['contacts android unify phone', 'اندرويد'],
    ['about build wizard developer', 'ويزارد'],
    ['about build wizard developer', 'ديفلوبر'],
    ['repair maintenance duplicate', 'مينتنانس'],
    ['danger erase wipe clear', 'ايريز'],
    ['sync devices pair pin qr', 'ديفايس'],
    ['sync devices pair pin qr', 'كيو ار'],
  ];
  for (const [keywords, q] of cases) {
    assert.equal(matchesSettingsSearch(item(keywords), q), true,
      `search matches: ${q}`);
  }
  assert.equal(matchesSettingsSearch(item('zoom زووم'), 'اكسبورت'), false);
}

// 12) CSV: C0/C1 control prefixes (NUL/SOH/DEL/U+0080/U+009F) hid
// the formula starter from the guard.
{
  for (const s of ['\u0000=x', '\u0001=x', '\u007F=x', '\u0080=x',
    '\u009F=x', '\u0000\u0001@x']) {
    assert.ok(escapeCsvCell(s).startsWith("'"),
      `csv guarded: ${JSON.stringify(s)}`);
  }
  assert.equal(escapeCsvCell('Ahmed'), 'Ahmed');
  assert.equal(escapeCsvCell(-5), '-5');
}

// 13) Backup password typed with ة/ه + ي/ى keyboard variants, ß/ss
// and combined tatweel+spaces+fullwidth+Arabic digits read as
// wrong password.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'مدرسة123');
  assert.deepEqual(
    await decryptBackupData(enc, 'مدرسه123'),
    { students: [] }, 'ة/ه variant decrypts');
  const enc2 = await encryptBackupData({ students: [] }, 'straße9');
  assert.deepEqual(
    await decryptBackupData(enc2, 'strasse9'),
    { students: [] }, 'ß/ss variant decrypts');
  const enc3 = await encryptBackupData({ students: [] }, 'كلمة123456');
  assert.deepEqual(
    await decryptBackupData(enc3, '  كلمــة１２３４５６  '),
    { students: [] }, 'combined-mangled password decrypts');
  console.log('review23Round29SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
