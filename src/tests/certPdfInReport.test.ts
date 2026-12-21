import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Lesson } from '../types';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import { buildOneTapCertificatePrefill } from '../components/certificates/CreateCertificateModal';

// CERTIFICATE PDF WITH THE PARENT REPORT (2026-12-01, Abdo: "الشهادة PDF
// باللوجو تتبعت مع التقرير"): the certificate PDF — with his logo — is sent
// with the parent report. Two parts: (1) the teacher crest is rendered on
// every certificate (inside the element html2canvas captures), and (2) the
// send-to-parent screen has an attach-PDF action: latest certificate record
// for the student is shared as PDF via the native share sheet, or the
// one-tap create flow opens when the student has no certificate yet. The
// wa.me text flow is untouched.
//
// PORTAL LINK IN THE REPORT (2026-12-01, Abdo: "عايزين ندخل لينك البوابة
// في التقرير"): the fixed portal link is appended at send time to the
// individual parent/student messages; the combined group message carries
// NO per-student links (it goes to the shared group chat — passwordless
// links would leak to all parents); token-less students get a visible
// create-link action instead of silently losing the link; and the preview
// shows what will actually be sent. Run with:
//   npx tsx src/tests/certPdfInReport.test.ts

console.log('--- Running Certificate-PDF-in-Report Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => void): void {
  fn();
  process.stdout.write(`✓ ${name}\n`);
}

// --- Part 1: the crest on the certificate (structural) -------------------
const rendererSrc = read('src/components/certificates/templates/CertificateRenderer.tsx');
check('renderer renders the teacher crest', () => {
  assert.ok(rendererSrc.includes('TeacherCrestLogo'), 'CertificateRenderer must render TeacherCrestLogo');
  assert.ok(
    rendererSrc.includes("from '../../../shared/components/TeacherCrestLogo'"),
    'Crest must come from the shared TeacherCrestLogo component'
  );
});
check('crest sits inside the captured element, solid medallion', () => {
  // The crest div must be inside the #elementId container (the node
  // html2canvas captures) and before the template switch — i.e. above the
  // isCustomBg branch in source order.
  const crestAt = rendererSrc.indexOf('TeacherCrestLogo size=');
  const branchAt = rendererSrc.indexOf('{isCustomBg ? (');
  assert.ok(crestAt > 0 && branchAt > 0 && crestAt < branchAt, 'Crest must render inside the capture container, above the templates');
  assert.ok(rendererSrc.includes('showFrameRing={false}'), 'Solid dark medallion (no radial gradient) so the white crest stays crisp in the html2canvas export');
  // P2-3 (review 2026-12-02): the crest is a top-RIGHT corner seal below
  // the corner ornaments (top-16 clears the tallest top-7 + 32px
  // ornament), at size md (96–112px) — the old top-centre spot sat exactly
  // on the Classic gold Award circle, and the old card size (56–64px) was
  // under 5% of the 1200px export and looked tiny on A4.
  assert.ok(rendererSrc.includes('absolute top-16 right-6'), 'Crest is a top-right corner seal, clear of the centred emblem and the corner ornaments');
  assert.ok(rendererSrc.includes('TeacherCrestLogo size="md"'), 'Crest is size md (96–112px) so the seal reads on A4');
  assert.ok(!rendererSrc.includes('absolute top-2 left-1/2'), 'Crest must NOT sit top-centre over the template emblem anymore');
});
check('no certificate template bypasses the renderer crest', () => {
  // Every template renders through CertificateRenderer (the only export
  // path renders CertificateRenderer into the offscreen container).
  const exportSrc = read('src/utils/certificateExportUtils.ts');
  assert.ok(exportSrc.includes('React.createElement(CertificateRenderer'), 'PDF/PNG export renders through CertificateRenderer, so the crest is always in the file');
});

// --- Part 2: the attach-PDF action on the send screen (structural) ------
const reportSrc = read('src/components/ArabicParentReportModal.tsx');
check('send screen imports the certificate flow', () => {
  assert.ok(reportSrc.includes('shareCertificate'), 'Report modal must use shareCertificate for the PDF');
  assert.ok(reportSrc.includes('CreateCertificateModal'), 'Report modal must open the one-tap create flow when there is no certificate');
  assert.ok(reportSrc.includes('buildOneTapCertificatePrefill'), 'Prefill must be reused (Idea 6), not duplicated');
  assert.ok(reportSrc.includes('countStudentAttendanceForCertificate'), 'Attendance counts must be reused from certificateUtils');
});
check('send screen picks the latest certificate for the active student', () => {
  assert.ok(reportSrc.includes('latestStudentCertificate'), 'Latest-certificate lookup must exist');
  // F2: lookup moved to pickLatestStudentCertificate (deleted
  // certificates are never shared with a parent).
  assert.ok(reportSrc.includes('pickLatestStudentCertificate(certificates, activeStudent?.id)'), 'Lookup must match the active student and skip deleted');
});
check('PDF share is an additional action, wa.me flow untouched', () => {
  assert.ok(reportSrc.includes('handleWhatsAppSend'), 'The wa.me send handler must still exist');
  assert.ok(reportSrc.includes('buildWhatsAppUrl'), 'The wa.me URL flow must still exist');
  assert.ok(reportSrc.includes('handleShareCertificatePdf'), 'The separate PDF-share handler must exist');
  // The PDF handler must never call the wa.me send itself.
  const handlerAt = reportSrc.indexOf('const handleShareCertificatePdf');
  const nextHandlerAt = reportSrc.indexOf('const handleWhatsAppSend', handlerAt);
  const handlerBody = reportSrc.slice(handlerAt, nextHandlerAt);
  assert.ok(!handlerBody.includes('handleWhatsAppSend'), 'PDF share must not trigger the wa.me send');
  assert.ok(!handlerBody.includes('buildWhatsAppUrl'), 'PDF share must not build a wa.me URL');
});
check('create flow auto-shares the fresh PDF on save', () => {
  assert.ok(reportSrc.includes('onCertificateSaved'), 'Create modal must report the saved certificate back');
  const savedAt = reportSrc.indexOf('onCertificateSaved={(cert)');
  assert.ok(savedAt > 0, 'onCertificateSaved handler must exist on the report screen');
  // P2-2 (review 2026-12-02): the handler now captures shareCertificate's
  // boolean and toasts on failure, so the share call sits ~150 chars
  // further down than the old bare `void shareCertificate(` form — the
  // window is 600, still inside this one handler.
  const savedBody = reportSrc.slice(savedAt, savedAt + 600);
  assert.ok(savedBody.includes("shareCertificate("), 'Fresh certificate must be shared as PDF right after save');
  assert.ok(savedBody.includes("'pdf'"), 'Fresh certificate must be shared as PDF, not PNG');
});

// --- Part 3: the moved helper still counts correctly (behavioural) -------
const baseLessons = (overrides: Partial<Lesson>[]): Lesson[] =>
  overrides.map((o, i) => ({
    id: `l${i + 1}`,
    title: `Lesson ${i + 1}`,
    date: '2026-12-01',
    time: '15:00',
    status: 'completed',
    ...o
  })) as Lesson[];

check('helper moved to certificateUtils counts present/late/absent', () => {
  const lessons = baseLessons([
    { groupId: 'g1', report: { studentAttendance: { s1: 'present' } } },
    { groupId: 'g1', report: { studentAttendance: { s1: 'late' } } },
    { groupId: 'g1', report: { studentAttendance: { s1: 'absent' } } }
  ]);
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', 'g1', null, null),
    { presentCount: 1, lateCount: 1, absentCount: 1 },
    '1 present + 1 late + 1 absent'
  );
});
check('current lesson counted once with its fresh attendance', () => {
  const lessons = baseLessons([
    { id: 'cur', groupId: 'g1', report: { studentAttendance: { s1: 'absent' } } }
  ]);
  assert.deepEqual(
    countStudentAttendanceForCertificate(lessons, 's1', 'g1', 'cur', 'present'),
    { presentCount: 1, lateCount: 0, absentCount: 0 },
    'Stale report says absent, fresh attendance says present — present wins, counted once'
  );
});
check('prefill from those counts picks the right certificate type', () => {
  const prefill = buildOneTapCertificatePrefill({
    level: 'A1.2',
    grade: 'Grade 10',
    presentCount: 9,
    lateCount: 1,
    absentCount: 0
  });
  assert.equal(prefill.type, 'perfect_attendance', '9 present + 1 late is 100%');
  assert.equal(prefill.courseOrLevelTitle, 'Deutschkurs A1.2', 'Title uses the group level');
});

// --- Part 4: portal link in the report (structural) -----------------------
check('individual parent + student sends insert the portal link at the student-data header', () => {
  const callSites = reportSrc.split('insertParentPortalLinkLineAtStudentData(').length - 1;
  assert.equal(callSites, 2, `Expected exactly 2 send call sites (parent + student), found ${callSites}`);
  // Both sends pass the docs-first token so the link is appended even when
  // the local token map is empty (2026-12-03: Youssef false "no link").
  assert.ok(
    reportSrc.includes('portalTokenForStudent(activeStudent.id)'),
    'Student + parent sends pass the docs-first token'
  );
  const studentSend = reportSrc.split('const studentTextToSend')[1].split('const url')[0];
  assert.ok(studentSend.includes('insertParentPortalLinkLineAtStudentData('), 'Student send must append the link');
  assert.ok(studentSend.includes('studentReportText'), 'Student send appends to the student text');
  const parentSend = reportSrc.split('const parentTextToSend')[1].split('const fallbackUrl')[0];
  assert.ok(parentSend.includes('insertParentPortalLinkLineAtStudentData('), 'Parent send must append the link');
  assert.ok(parentSend.includes('finalGeneratedText'), 'Parent send appends to the parent text');
});
check('link-appended text goes ONLY to the wa.me URL, never to the saved copy or clipboard', () => {
  // parentTextToSend / studentTextToSend must each appear exactly 3x:
  // definition + buildWhatsAppUrl + report-card caption (same recipient
  // message). If either leaked into a save/clipboard, count higher.
  const parentUses = reportSrc.split('parentTextToSend').length - 1;
  const studentUses = reportSrc.split('studentTextToSend').length - 1;
  assert.equal(parentUses, 3, `parentTextToSend must appear exactly 3x (define + wa.me + caption), found ${parentUses}`);
  assert.equal(studentUses, 3, `studentTextToSend must appear exactly 3x (define + wa.me + caption), found ${studentUses}`);
});
check('combined group message carries NO per-student portal links (privacy)', () => {
  const groupStart = reportSrc.indexOf("if (target === 'group'");
  const parentStart = reportSrc.indexOf("// Send to student's parent", groupStart);
  assert.ok(groupStart > 0 && parentStart > groupStart, 'Group branch anchors must exist');
  const groupBlock = reportSrc.slice(groupStart, parentStart);
  assert.ok(!groupBlock.includes('PortalLinkLine'), 'Group message must NOT append any portal link — it goes to the shared group chat');
  assert.ok(!groupBlock.includes('buildParentPortalLinkForStudent'), 'Group message must not look up any student link');
  assert.ok(
    groupBlock.includes('passwordless') || groupBlock.includes('shared WhatsApp group'),
    'The group branch must carry the comment explaining why links are excluded'
  );
});
check('token-less students get a visible create-link action, never a blocked send', () => {
  assert.ok(reportSrc.includes('getLocalParentPortalToken'), 'Preview must read the token (docs-first, local fallback) to show the link status');
  assert.ok(reportSrc.includes('portalLinkForStudent'), 'Preview link status must come from the docs-first resolver');
  assert.ok(reportSrc.includes('createParentPortalToken'), 'Create-link action must exist');
  assert.ok(reportSrc.includes('handleCreatePortalLink'), 'Create-link handler must exist');
  assert.ok(reportSrc.includes('إنشاء رابط البوابة'), 'Create-link button label must exist');
  // The send handler must never call token creation — a slow/offline
  // Firestore call must never block or fail a send.
  const sendStart = reportSrc.indexOf('const handleWhatsAppSend');
  const sendEnd = reportSrc.indexOf('const handleConfirmSent', sendStart);
  const sendBody = reportSrc.slice(sendStart, sendEnd);
  assert.ok(!sendBody.includes('createParentPortalToken'), 'handleWhatsAppSend must never create a token');
});
check('preview shows the portal-link status before sending', () => {
  assert.ok(reportSrc.includes('activeStudentPortalLink'), 'Individual preview must show the link that will be added');
  assert.ok(reportSrc.includes('bulkPortalCoverage'), 'Bulk preview must show how many students have a link');
  assert.ok(reportSrc.includes('سيُضاف عند الإرسال'), 'Preview must state the link is added at send time');
  assert.ok(reportSrc.includes('ليس لديه رابط بوابة بعد'), 'Preview must warn when the student has no link yet');
});

// --- Part 5: double-send guards (structural) -----------------------------
const queueSrc = read('src/components/WhatsAppDispatchQueueModal.tsx');
check('report send has a double-tap guard (ref only — pending confirms never gate the next send)', () => {
  assert.ok(reportSrc.includes('isReportSendingRef'), 'Report modal must have the sending ref');
  assert.ok(reportSrc.includes('handleWhatsAppSendInner'), 'Inner send handler must exist behind the guard wrapper');
  const wrapperAt = reportSrc.indexOf('const handleWhatsAppSend = async');
  const innerAt = reportSrc.indexOf('const handleWhatsAppSendInner = async', wrapperAt);
  const wrapperBody = reportSrc.slice(wrapperAt, innerAt);
  assert.ok(wrapperBody.includes('isReportSendingRef.current'), 'Wrapper must check the ref');
  // 2026-12-04 (Abdo): a pending "did you send it?" card must NEVER block
  // the next send — the old per-target guard shared one 'parent' slot for
  // every student, so Tim's pending card silently blocked Youssef's send.
  assert.ok(!wrapperBody.includes('pendingSendConfirm'), 'Wrapper must NOT consult pending confirmations at all');
  assert.ok(wrapperBody.includes('await handleWhatsAppSendInner(target)'), 'Wrapper must delegate to the inner handler');
  assert.ok(wrapperBody.includes('finally'), 'Wrapper must release the guard in finally');
});
check('all three report send buttons disable while sending', () => {
  const disabledCount = reportSrc.split('disabled={isSendingReport}').length - 1;
  assert.equal(disabledCount, 3, `Group + parent + student send buttons must disable while sending, found ${disabledCount}`);
});
check('X-P1-9 confirmation flow survives the guard', () => {
  assert.ok(reportSrc.includes('const handleConfirmSent'), 'Confirm-sent handler must still exist');
  // Per-send confirmations (2026-12-04): confirming/dismissing clears
  // ONLY that card's entry — a group confirmation is never lost when an
  // individual send is confirmed, and vice versa.
  assert.ok(reportSrc.includes('delete next[key]'), 'Confirm/dismiss must clear only its own card entry');
  // The guard wrapper must not record anything as sent itself.
  const wrapperAt = reportSrc.indexOf('const handleWhatsAppSend = async');
  const innerAt = reportSrc.indexOf('const handleWhatsAppSendInner = async', wrapperAt);
  const wrapperBody = reportSrc.slice(wrapperAt, innerAt);
  assert.ok(!wrapperBody.includes('recordStudentReportDispatched'), 'Guard wrapper must not record a dispatch');
});
check('payment reminder send has a busy guard', () => {
  assert.ok(queueSrc.includes('paymentReminderSendingRef'), 'Queue must have the reminder sending ref');
  assert.ok(queueSrc.includes('isSendingPaymentReminder'), 'Queue must have the reminder sending state');
  const handlerAt = queueSrc.indexOf('const handleSendPaymentReminder = async');
  const nextFnAt = queueSrc.indexOf('const handleConfirmPaymentReminderSent', handlerAt);
  const handlerBody = queueSrc.slice(handlerAt, nextFnAt);
  assert.ok(handlerBody.includes('paymentReminderSendingRef.current'), 'Reminder handler must check the ref');
  // Review20 queue: unified anySendBusy() guard (includes
  // pendingPaymentConfirm + send/group confirms) blocks the handler.
  assert.ok(handlerBody.includes('if (anySendBusy()) return;'), 'Reminder handler must block while any send/confirmation is pending');
  assert.ok(queueSrc.includes('pendingConfirmRef.current.payment'), 'anySendBusy includes the payment confirmation');
  assert.ok(handlerBody.includes('finally'), 'Reminder handler must release the guard in finally');
  assert.ok(handlerBody.includes("openWhatsAppUrl(buildWhatsAppUrl(phoneToUse, textToSend))"), 'Reminder must still open exactly one wa.me tab');
  assert.equal(
    handlerBody.split("openWhatsAppUrl(buildWhatsAppUrl(phoneToUse, textToSend))").length - 1,
    1,
    'Exactly one wa.me open per reminder send'
  );
});
check('reminder buttons disable while sending or confirming', () => {
  assert.ok(queueSrc.includes('disabled={!cycleContact.hasContact || isPending || isSending || isSendingPaymentReminder || Boolean(pendingPaymentConfirm) || Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm)}'), 'Reminder button must disable while sending or while any confirmation is pending');
});
check('reminder is still recorded ONLY after the teacher confirms it', () => {
  assert.ok(queueSrc.includes('recordPaymentReminderSent'), 'Confirm handler must record the reminder');
  const confirmAt = queueSrc.indexOf('const handleConfirmPaymentReminderSent');
  const confirmBody = queueSrc.slice(confirmAt, confirmAt + 600);
  assert.ok(confirmBody.includes('recordPaymentReminderSent('), 'Recording must happen in the confirm handler, not in the send handler');
  assert.ok(confirmBody.includes('setPendingPaymentConfirm(null)'), 'Confirm must clear the pending confirmation (releasing the guard)');
  const handlerAt = queueSrc.indexOf('const handleSendPaymentReminder = async');
  const nextFnAt = queueSrc.indexOf('const handleConfirmPaymentReminderSent', handlerAt);
  const handlerBody = queueSrc.slice(handlerAt, nextFnAt);
  assert.ok(!handlerBody.includes('recordPaymentReminderSent'), 'Send handler must never record a reminder as sent');
});

// --- Report modes (2026-12-01, Abdo: "تقرير المجموعة يكون فيه كل حاجة
// إلا تقييم الطالب ولينك المتابعة والفردي فيه كل حاجة") -----------------
// GROUP/bulk report (shared group chat): everything EXCEPT per-student
// evaluations and portal links. INDIVIDUAL report (one parent, private):
// everything INCLUDING that student's evaluation + portal link. The
// stored report is untouched — only what each send mode includes in the
// message text differs. Structural pins on the message builders.
const reportModesSrc = read('src/components/ArabicParentReportModal.tsx');
const bulkStart = reportModesSrc.indexOf('const getBulkReportText = () => {');
const bulkEnd = reportModesSrc.indexOf('const getStudentCleanReportText = () => {', bulkStart);
assert.ok(bulkStart > 0 && bulkEnd > bulkStart, 'bulk builder must exist before the student builder');
const bulkSrc = reportModesSrc.slice(bulkStart, bulkEnd);
check('bulk/group text carries NO per-student evaluation', () => {
  for (const forbidden of ['perfFeedback', 'studentPerformance', 'dictationGrade', 'examGrade', 'hwCompletion', 'studentDictationGrade', 'studentExamGrade']) {
    assert.ok(!bulkSrc.includes(forbidden), `bulk text must not include ${forbidden}`);
  }
  assert.ok(!bulkSrc.includes('التقييم:'), 'bulk text must not include a per-student evaluation section');
  assert.ok(!bulkSrc.includes('مستوى وأداء'), 'bulk text must not include a performance section');
  assert.ok(!bulkSrc.includes('درجة الإملاء'), 'bulk text must not include dictation grades');
  assert.ok(!bulkSrc.includes('درجة الكويز'), 'bulk text must not include quiz grades');
});
check('bulk/group text still carries the shared content', () => {
  assert.ok(bulkSrc.includes('taughtToday'), 'bulk text keeps what was explained');
  assert.ok(bulkSrc.includes('nextHomework'), 'bulk text keeps the homework');
  assert.ok(bulkSrc.includes('formatRecordings'), 'bulk text keeps the recording links');
  assert.ok(bulkSrc.includes('absentsOrLates'), 'bulk text keeps the attendance notes');
});
check('bulk/group text carries NO portal link', () => {
  assert.ok(!bulkSrc.includes('PortalLinkLine'), 'bulk builder must never append a portal link');
  assert.ok(!bulkSrc.includes('رابط المتابعة'), 'bulk text must not include a follow-up link line');
});
check('individual text DOES include the student evaluation', () => {
  // The individual builder runs after the bulk tab branch in the same
  // effect: all three style formulas include dictation + exam + performance.
  const individualSrc = reportModesSrc.slice(bulkEnd);
  const dictationCount = individualSrc.split('dictationSection').length - 1;
  const perfCount = individualSrc.split('perfSection').length - 1;
  assert.ok(dictationCount >= 3, `individual text must build a dictation section per style (found ${dictationCount})`);
  assert.ok(perfCount >= 3, `individual text must build a performance section per style (found ${perfCount})`);
  assert.ok(individualSrc.includes('درجة الإملاء'), 'individual text includes dictation grades');
  assert.ok(individualSrc.includes('درجة الكويز') || individualSrc.includes('درجة الامتحان'), 'individual text includes quiz grades');
  assert.ok(individualSrc.includes('مستوى وأداء'), 'individual text includes the performance feedback');
});
check('individual send appends the portal link, group send never does', () => {
  const sendStart = reportModesSrc.indexOf("const handleWhatsAppSendInner = async");
  assert.ok(sendStart > 0, 'send handler must exist');
  const sendSrc = reportModesSrc.slice(sendStart);
  const studentBranchAt = sendSrc.indexOf("if (target === 'student')");
  const groupBranchAt = sendSrc.indexOf("if (target === 'group'");
  const parentBranchAt = sendSrc.indexOf("// Send to student's parent", groupBranchAt);
  assert.ok(studentBranchAt > 0 && groupBranchAt > studentBranchAt, 'student branch must precede the group branch');
  assert.ok(parentBranchAt > groupBranchAt, 'group branch must precede the parent branch');
  const studentBranch = sendSrc.slice(studentBranchAt, groupBranchAt);
  // Call sites are multi-line since 2026-12-03 (docs-first token override);
  // the pin is that the student send appends the link to the student text.
  assert.ok(studentBranch.includes('insertParentPortalLinkLineAtStudentData(') && studentBranch.includes('studentReportText'), 'student send appends the portal link');
  const groupBranch = sendSrc.slice(groupBranchAt, parentBranchAt);
  assert.ok(!groupBranch.includes('PortalLinkLine'), 'group send must never append a portal link');
  const parentBranch = sendSrc.slice(parentBranchAt);
  assert.ok(parentBranch.includes('insertParentPortalLinkLineAtStudentData(') && parentBranch.includes('finalGeneratedText'), 'individual parent send appends the portal link');
});
check('group send uses the bulk text, never the individual text', () => {
  const sendStart = reportModesSrc.indexOf("const handleWhatsAppSendInner = async");
  const sendSrc = reportModesSrc.slice(sendStart);
  const groupBranchAt = sendSrc.indexOf("if (target === 'group'");
  const parentBranchAt = sendSrc.indexOf("// Send to student's parent", groupBranchAt);
  const groupBranch = sendSrc.slice(groupBranchAt, parentBranchAt);
  assert.ok(groupBranch.includes('getBulkReportText()'), 'group send builds the bulk text');
  assert.ok(groupBranch.includes("activeTab === 'bulk' ? finalGeneratedText : getBulkReportText()"), 'bulk tab sends its own generated text');
});

// --- Part 6: group mode sends to the WHOLE group, confirmations are
// scoped per send (2026-12-04, Abdo's screenshot: group mode still showed
// selectable student chips, and after a group send the yellow "did you
// really send it?" card blocked every individual send until answered).
// Follow-up 14:04–14:05: group mode still showed Tim's individual card
// under the group summary (RS-4), and a pending parent confirmation
// blocked the NEXT parent send — one shared 'parent' slot for every
// student (RS-2/RS-3 rewritten: confirmations never gate a send, one
// card per send keyed per student) ---
check('RS-1: group mode shows NO selectable student chips, only a group summary', () => {
  const chipsAt = reportModesSrc.indexOf('Student chips (group lessons)');
  const cardAt = reportModesSrc.indexOf('Student card: one row', chipsAt);
  assert.ok(chipsAt > 0 && cardAt > chipsAt, 'Chips section must exist before the student card');
  const section = reportModesSrc.slice(chipsAt, cardAt);
  const bulkAt = section.indexOf("activeTab === 'bulk' ? (");
  const singleAt = section.indexOf(') : groupStudents.length > 0 ? (', bulkAt);
  assert.ok(bulkAt > 0 && singleAt > bulkAt, 'Chips section must branch: bulk summary first, chips second');
  const bulkBranch = section.slice(bulkAt, singleAt);
  assert.ok(!bulkBranch.includes('<button'), 'Bulk summary must not be clickable — no per-student picking in group mode');
  assert.ok(!bulkBranch.includes('setSelectedStudentId'), 'Bulk summary must not change the selected student');
  assert.ok(bulkBranch.includes('groupStudents.length'), 'Bulk summary shows the member count');
  assert.ok(bulkBranch.includes('associatedGroup?.name') || bulkBranch.includes('lesson.groupName'), 'Bulk summary shows the group name');
  const singleBranch = section.slice(singleAt);
  assert.ok(singleBranch.includes('setSelectedStudentId(st.id)'), 'Individual mode keeps the selectable student chips');
});
check('RS-2: sends are never gated by pending confirmations — one pending card per send, keyed per student', () => {
  const wrapperAt = reportSrc.indexOf('const handleWhatsAppSend = async');
  const innerAt = reportSrc.indexOf('const handleWhatsAppSendInner = async', wrapperAt);
  const wrapperBody = reportSrc.slice(wrapperAt, innerAt);
  assert.ok(!wrapperBody.includes('pendingSendConfirm'), 'Guard must not consult pending confirmations — a pending card for Tim must not block the next send to Youssef');
  assert.ok(!reportSrc.includes('const resolveSendTarget'), 'Per-target resolver is gone with the per-target guard');
  // Per-send keys: the group send keeps the 'group' key; individual sends
  // key by student so several parent confirmations can wait at once.
  assert.ok(reportSrc.includes('const pendingConfirmKey'), 'Per-send key builder must exist');
  assert.ok(reportSrc.includes("pendingConfirmKey('parent'"), 'Parent send keys its confirmation per student');
  assert.ok(reportSrc.includes("pendingConfirmKey('student'"), 'Student send keys its confirmation per student');
  const sendStart = reportSrc.indexOf('const handleWhatsAppSendInner = async');
  const sendSrc = reportSrc.slice(sendStart);
  assert.ok(sendSrc.includes('group: {'), 'Group send records a group confirmation');
  assert.ok(sendSrc.includes("target: 'parent'"), 'Parent send records its own target on the card');
  assert.ok(sendSrc.includes("target: 'student'"), 'Student send records its own target on the card');
  assert.ok(sendSrc.includes('studentId: activeStudent?.id'), 'Individual sends store the student id on the card');
});
check('RS-3: one confirmation card per pending send; confirming one never loses the other', () => {
  assert.ok(reportSrc.includes('Object.entries(pendingSendConfirms).map'), 'Cards render one per pending send');
  const confirmAt = reportSrc.indexOf('const handleConfirmSent = (key: string)');
  assert.ok(confirmAt > 0, 'Confirm handler must take the pending card key');
  const confirmEnd = reportSrc.indexOf('const handleBackToReport', confirmAt);
  assert.ok(confirmEnd > confirmAt, 'Confirm handler must end before the back handler');
  const confirmBody = reportSrc.slice(confirmAt, confirmEnd);
  assert.ok(confirmBody.includes('delete next[key]'), 'Confirm clears only its own card entry');
  // Confirm marks the student STORED on the card — never the currently
  // selected one (the teacher may have switched to the next student
  // before answering an earlier card).
  assert.ok(confirmBody.includes('pending.studentId'), 'Confirm reads the student id from the pending card');
  assert.ok(confirmBody.includes('studentIdToMark'), 'Confirm marks the stored student id');
  // Group confirm still marks EVERY member sent (honest tracking preserved).
  assert.ok(confirmBody.includes('groupStudents.forEach'), 'Group confirm marks all group members as sent');
  assert.ok(confirmBody.includes("recordStudentReportDispatched(lesson.id, st.id, lesson.date, 'group'"), 'Group confirm records each member with the group channel');
  // Dismiss also clears only its own entry.
  const cardAt = reportSrc.indexOf('Object.entries(pendingSendConfirms).map');
  const cardBody = reportSrc.slice(cardAt, cardAt + 2500);
  assert.ok(cardBody.includes('delete next[key]'), 'Dismiss clears only its own card');
});
check('RS-4: group mode shows NO individual student card, only the group summary', () => {
  const cardAt = reportModesSrc.indexOf('Student card: one row');
  const hwAt = reportModesSrc.indexOf('Previous Homework Section', cardAt);
  assert.ok(cardAt > 0 && hwAt > cardAt, 'Student card section must exist before the previous-homework section');
  const cardSection = reportModesSrc.slice(cardAt, hwAt);
  assert.ok(cardSection.includes("activeTab === 'individual' && activeStudent && ("), 'Student card renders in individual mode only');
  assert.ok(!cardSection.includes('{activeStudent && ('), 'No unconditional student card in any mode');
  // The card carries the per-student attendance toggle + phone row, so
  // gating it removes both from group mode at once.
  assert.ok(cardSection.includes('handleStudentAttendanceChange'), 'Card still carries the attendance toggle (individual mode)');
  assert.ok(cardSection.includes('resolvedContact'), 'Card still carries the phone row (individual mode)');
});

console.log('--- All Certificate-PDF-in-Report Tests passed ---');
