import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND34 — Grain/Zoom/sync/portal fresh parity layer.
 * Dedupe vs R20-33 checklist + review23 tests: R33 swept raw .deleted
 * in Grain/Zoom/calendar/contacts/sync/portal-service/server files but
 * NOT parentPortalSnapshotPublisher (the snapshot parents actually
 * read), presenceRoom lastSeen shapes, or syncHistory stored shapes.
 *  1) Publisher: deleted:'false' hid live lessons, deleted:'true'/
 *     isDeleted resurrected gone ones; status ' Completed '/' Cancelled '
 *     dropped from attendance/homework/recordings/next-lesson;
 *     attendance ' Present '/حاضر and homework done ' YES '/grade '٨'
 *     read unknown; duplicate lesson ids double-counted attendance;
 *     padded studentId never matched; certificates same tombstone/
 *     padded-id/dup/timestamp-sort shapes; payment-history variant
 *     status/amount shapes; grainUrl carried a zak host link to
 *     parents; avatar zak query publishable.
 *  2) clampSnapshotToRules: Arabic/grouped amountDue/counts/cycle/
 *     grades read 0 (parents shown 0 due), recordings passed through
 *     RAW (zak url + secret extra fields into Firestore snapshot).
 *  3) Presence: lastSeen ISO/epoch-s/Arabic/Firestore shapes read
 *     NaN/1970 -> clamped to NOW, ghost peer fresh forever; platform
 *     ' Android ' dropped.
 *  4) Sync history stored rows: ISO/epoch-s/Arabic timestamps dropped
 *     by prune, counts string/Arabic/boolean zeroed/invented, status
 *     ' Failed ' read success, padded duplicate ids both kept.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round34GrainSync20261221.test.ts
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
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);
const ar = (s: string) => s.replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const day = (off: number) => {
  const d = new Date(); d.setDate(d.getDate() + off);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// --- 1) publisher variant/dup/tombstone parity ---
const pub: any = await import('../services/parentPortalSnapshotPublisher');
eq(pub.isLessonForStudent({ studentId: ' s1 ' }, { id: 's1' }), true, 'padded lesson studentId matches');
eq(pub.isLessonForStudent({ studentId: 's1' }, { id: ' s1 ' }), true, 'padded student id matches');
eq(pub.isPublishableAvatarUrl('https://example.com/a.png?zak=HOSTSECRET'), false, 'avatar zak never publishable');
eq(pub.isPublishableAvatarUrl('https://example.com/a.png'), true, 'plain avatar publishable');

const student: any = { id: 's1', name: 'Kid', groupId: 'g1', grade: 5, paymentStatus: 'pending' };
const group: any = { id: 'g1', name: 'Group', type: 'online' };
const L1: any = {
  id: 'l1', groupId: 'g1', date: day(-3), time: '10:00', title: 'L1',
  status: ' Completed ', deleted: 'false',
  report: {
    studentAttendance: { s1: ' Present ' },
    arabicHomeworkRequired: 'واجب صفحة ٥',
    recordingLink: 'https://www.youtube.com/watch?v=abc123XYZ_-',
  },
  grainMeta: { recordingId: 'gr1', recordingUrl: 'https://zoom.us/s/123456789?zak=HOSTSECRET' },
};
const lessons: any[] = [
  L1,
  { ...L1 }, // duplicate id: must not double-count
  {
    id: 'l2', groupId: 'g1', date: day(-1), time: '10:00', title: 'L2', status: 'completed',
    report: {
      studentAttendance: { s1: 'حاضر' },
      studentHomeworkDone: { s1: ' YES ' },
      studentHomeworkGrade: { s1: ar('8') },
    },
  },
  {
    id: 'l3', groupId: 'g1', date: day(-2), time: '10:00', title: 'L3', status: ' Cancelled ',
    report: { studentAttendance: { s1: 'present' } },
  },
  {
    id: 'l4', groupId: 'g1', date: day(-2), time: '11:00', title: 'L4', status: 'completed', deleted: 'true',
    report: { studentAttendance: { s1: 'present' }, arabicHomeworkRequired: 'سر محذوف' },
  },
  {
    id: 'l5', groupId: 'g1', date: day(-2), time: '12:00', title: 'L5', status: 'completed', isDeleted: 'yes',
    report: { studentAttendance: { s1: 'absent' } },
  },
  { id: 'l6', groupId: 'g1', date: day(2), time: '10:00', title: 'Next', status: ' Scheduled ' },
];
const payments: any[] = [
  { id: 'p1', studentId: ' s1 ', status: ' Paid ', amountPaid: ar('400'), paidDate: day(-1), lessonIds: ['l1'] },
  { id: 'p2', studentId: 's1', status: 'paid', deleted: 'true', amountPaid: 999, paidDate: day(-1), lessonIds: [] },
  { id: 'p3', studentId: 's1', status: ' Partial ', amountPaid: '1,600', paidDate: day(-2), lessonIds: [] },
  { id: 'p4', studentId: 's1', status: 'paid', amountPaid: true, paidDate: day(-1), lessonIds: [] },
];
const snap = pub.buildParentPortalSnapshotForStudent(student, group, lessons, [group], [], payments);
eq(snap.attendance.present, 2, 'variant completed/present + arabic حاضر counted, dup once');
eq(snap.attendance.absent, 0, 'isDeleted variant lesson never counts absent');
eq(snap.attendance.cancelled, 1, 'variant cancelled counted separately');
eq(snap.openHomework.length, 1, 'deleted variant homework never parents');
eq(snap.openHomework[0]?.done, true, "homework done ' YES ' variant kept");
eq(snap.openHomework[0]?.grade, 8, 'arabic homework grade kept');
eq(snap.nextLesson?.title, 'Next', 'variant scheduled is next lesson');
eq(snap.recordings.length, 1, 'variant completed recording published once');
assert.ok(!JSON.stringify(snap.recordings).includes('HOSTSECRET'), 'grainUrl zak never parents');
eq(snap.paymentHistory?.[0]?.amount, 400, 'payment history arabic amount + variant paid kept');
assert.ok(!(snap.paymentHistory || []).some((e: any) => e.amount === 999), 'deleted variant payment excluded');
assert.ok((snap.paymentHistory || []).some((e: any) => e.amount === 1600 && e.status === 'partial'),
  'grouped partial amount + canonical status kept');
assert.ok(!(snap.paymentHistory || []).some((e: any) => e.amount === 1), 'boolean amount never invents 1 EGP');
eq(snap.lastPayment?.amount, 400, 'last payment is variant paid record');

// certificates: tombstone / padded id / dup / timestamp sort shapes
const certs = pub.buildPortalCertificateEntries([
  { id: 'c1', studentId: ' s1 ', title: 'Old', deleted: 'false', issueDate: '2026-01-01', createdAt: Date.parse('2026-01-01T00:00:00Z') / 1000 },
  { id: 'c1', studentId: 's1', title: 'Old', issueDate: '2026-01-01', createdAt: Date.parse('2026-01-01T00:00:00Z') },
  { id: 'c2', studentId: 's1', title: 'Gone', deleted: 'true', issueDate: '2026-02-01' },
  { id: 'c3', studentId: 's1', title: 'New', isDeleted: 'false', issueDate: '2026-01-01', createdAt: '2026-03-01T00:00:00Z' },
], 's1');
eq(certs.map((c: any) => c.title).join(','), 'New,Old', 'cert tombstone/padded/dup/timestamp-sort parity');

// --- 2) clamp numeric + secret shapes ---
const clamped = pub.clampSnapshotToRules({
  studentId: 's1', ownerUid: 'u1', groupId: 'g1',
  student: { name: 'Kid', groupName: 'G' },
  openHomework: [],
  attendance: { present: ar('5'), absent: true, late: '1', cancelled: '2', last: [] },
  nextLesson: null,
  payment: { status: 'pending', amountDue: ar('400'), cycleTotal: '1,600', cyclePaid: true },
  feedback: null, lastUpdatedAt: '2026-12-20T08:00:00Z',
  cycle: { current: ar('2'), total: '8' },
  dictationGrades: [{ date: '2026-12-20', grade: ar('9') }],
  homeworkCompletion: { done: ar('3'), total: '4' },
  lastPayment: { date: '2026-12-20', amount: '1,600' },
  recordings: [
    { date: '2026-12-20', title: 'Zak', url: 'https://zoom.us/s/123456789?zak=HOSTSECRET', zak: 'HOSTSECRET' },
    { date: '2026-12-19', title: 'Ok', url: 'https://www.youtube.com/watch?v=abc123XYZ_-', grainUrl: 'https://zoom.us/j/123456789?pwd=abc', shareToken: 'SECRET' },
  ],
});
eq(clamped.payment.amountDue, 400, 'clamp arabic amountDue kept, not 0 due');
eq(clamped.payment.cycleTotal, 1600, 'clamp grouped cycleTotal kept');
eq(clamped.payment.cyclePaid, 0, 'clamp boolean cyclePaid never invents');
eq(clamped.attendance.present, 5, 'clamp arabic present kept');
eq(clamped.attendance.absent, 0, 'clamp boolean absent never invents');
eq(clamped.cycle?.current, 2, 'clamp arabic cycle current kept');
eq(clamped.cycle?.total, 8, 'clamp string cycle total kept');
eq(clamped.dictationGrades?.[0]?.grade, 9, 'clamp arabic grade kept');
eq(clamped.homeworkCompletion?.done, 3, 'clamp arabic homework done kept');
eq(clamped.lastPayment?.amount, 1600, 'clamp grouped lastPayment kept');
eq(clamped.recordings?.length, 1, 'clamp zak recording dropped');
assert.ok(!JSON.stringify(clamped.recordings).includes('HOSTSECRET'), 'clamp secret fields stripped');
assert.ok(!JSON.stringify(clamped.recordings).includes('pwd='), 'clamp join-link grainUrl dropped');

// --- 3) presence lastSeen shapes ---
const presence: any = await import('../services/sync/presenceRoom');
const oldMs = Date.now() - 2 * 24 * 3600 * 1000;
for (const [label, lastSeen] of [
  ['iso', new Date(oldMs).toISOString()],
  ['epoch-s', Math.floor(oldMs / 1000)],
  ['arabic', ar(String(oldMs))],
  ['firestore', { seconds: Math.floor(oldMs / 1000), nanoseconds: 0 }],
] as const) {
  const members = await presence.filterVerifiedPresenceMembers(
    [{ deviceId: ' self1 ', deviceName: 'Phone', lastSeen, platform: ' Android ' }], 'self1');
  eq(members.length, 1, `presence self kept (${label})`);
  assert.ok(Math.abs(members[0].lastSeen - oldMs) < 2000,
    `presence lastSeen ${label} parsed, not clamped to now (got ${members[0].lastSeen})`);
  eq(members[0].platform, 'android', `presence platform variant kept (${label})`);
}

// --- 4) sync history stored shapes ---
const { storage } = await import('../services/storageService');
const now = Date.now();
await storage.setItem('dl_sync_history_v2', [
  { id: ' h1 ', timestamp: new Date(now - 1000).toISOString(), peerId: ' p1 ', peerName: 'Phone', status: ' Failed ', durationMs: ar('120'), uploadedCount: '3', downloadedCount: true, conflictCount: ar('1'), transferredCount: '4', summary: 'x' },
  { id: 'h1', timestamp: now - 500, peerId: 'p1', peerName: 'Phone', status: 'success', summary: 'dup' },
  { id: 'h2', timestamp: Math.floor((now - 2000) / 1000), peerId: 'p2', peerName: 'PC', status: ' Partial ', summary: 'y' },
  { id: 'h3', timestamp: ar(String(now - 3000)), peerId: 'p3', peerName: 'Tab', status: 'success', summary: 'z' },
] as any);
await storage.flushPendingWrites();
const { syncHistoryService } = await import('../services/sync/syncHistoryService');
const hist = await syncHistoryService.getHistory();
eq(hist.map((h: any) => h.id).join(','), 'h1,h2,h3', 'history timestamp shapes kept, padded dup once');
eq(hist[0].status, 'failed', "history status ' Failed ' canonical, not success");
eq(hist[0].uploadedCount, 3, 'history string uploadedCount kept');
eq(hist[0].downloadedCount, 0, 'history boolean count never invents');
eq(hist[0].durationMs, 120, 'history arabic duration kept');
eq(hist[1].status, 'partial', "history status ' Partial ' canonical");
await syncHistoryService.clearHistory();

// --- 4b) zoom reminder diagnostics variant parity ---
const diag: any = await import('../utils/zoomReminderDiagnostics');
eq(diag.shouldShowZoomSyncWarning({ isOnline: 'true', resolvedZoomLink: '' }), true,
  "zoom warning isOnline 'true' variant kept");
eq(diag.shouldShowZoomSyncWarning({ isOnline: 'false', resolvedZoomLink: '' }), false,
  "zoom warning isOnline 'false' never online");
const d = diag.diagnoseZoomReminderResolution({
  targetGroup: { id: 'g1' },
  lesson: { groupId: 'g1', date: day(1), time: '10:00' },
  groupWeeklySessions: [{
    id: 'w1', groupId: ' g1 ', deleted: 'false', meetingSource: ' Zoom_API ',
    syncState: ' Synced ', weekday: ar('3'), startTime: '10:00', zoomJoinUrl: '',
  }],
});
eq(d.reasonCode, 'ACTIVE_API_ROWS_MISSING_URL', 'diagnostics variant row is active api synced');
eq(d.matchingGroupRows[0].deleted, false, "diagnostics deleted:'false' reported live");
eq(d.matchingGroupRows[0].weekday, 3, 'diagnostics arabic weekday kept');

// --- 5) raw-read zero sweep in owned files touched ---
for (const rel of ['../services/parentPortalSnapshotPublisher.ts']) {
  const src = readFileSync(new URL(rel, import.meta.url), 'utf8')
    .split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l) && !/goneFlag34|archivedFlag34|bool34\(item\.|tok34\(item\.|stamp34\(item\./.test(l)).join('\n');
  assert.ok(!/\.deleted\b(?!\s*[:=])/.test(src),
    `${rel}: no raw .deleted reads outside gone helper`);
  assert.ok(!/status === '(completed|cancelled|scheduled|paid|partial|exempted)'/.test(src),
    `${rel}: no raw status === variant-blind reads`);
}

console.log('review23Round34GrainSync20261221: all checks passed');
