/** Review23 round29 LESSONS/MONEY.
 * Fresh surfaces: SMS/AI transfer parsers (dedup reference truncation,
 * variant direction/currency/channel tokens, numeric JSON fields,
 * foreign-currency booking, phone truncation, amount-token confusion),
 * auto-payment suggestion/coverage variant flags + grouped money +
 * duplicate cycles, payment-method destinations, grades-nudge
 * fingerprint/queue, lesson-deletion audit.
 * Missing/boolean money is 0 — never paid, never a notice.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review23Round29LessonsMoney20261221.test.ts
 * Deliberately NOT wired into package.json (collector wires). */
import assert from 'node:assert/strict';
import { parseInstaPaySmsBody, parseAmountText, hasInstaPayArabicMarkers, hasInstaPayEnglishMarkers } from '../utils/instapaySmsParser';
import { parseVodafoneCashSms, hasVodafoneCashTransferMarkers } from '../utils/vodafoneCashSmsParser';
import { validateAiTransferJson, normalizeAiDateTime, foldEgyptianPhone } from '../utils/transferMessageAiParser';
import { suggestTransferAccountId, suggestStudentForTransfer, findExactDueCycle, findCycleCoverage, splitAmountAcrossCycles, dueCyclesForStudent } from '../services/autoPaymentDetectionService';
import { buildPaymentMethodLines, hasConfiguredPaymentMethod } from '../utils/paymentMethodsUtils';
import { stableStringify, createPendingPersistQueue } from '../utils/gradesNudge';
import { appendLessonDeletionAudit, lessonDeletionReasonLabel } from '../utils/lessonDeletionAudit';

let n = 0;
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const deep = (a: any, b: any, m: string) => { assert.deepEqual(a, b, m); n++; };
const NOW = new Date(2026, 11, 21, 12, 0).getTime();

// 1. InstaPay regex: reference truncation collided dedup keys; variant
// direction/amount spellings dropped real inbound transfers.
const ip = (body: string) => parseInstaPaySmsBody(body, NOW);
const ipBase = (ref: string, amount = '300.00 جم', dir = 'إلى حسابك') =>
  `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ${amount} ${dir} المنتهي بـ ********7788 من أحمد محمد علي حسن برقم مرجعي ${ref} بتاريخ 21-12-2026 09:59`;
eq(ip(ipBase('AB-123456')).ok && (ip(ipBase('AB-123456')) as any).transfer.reference, 'ab123456',
  'instapay: hyphenated reference is whole dedup key, not "ab"');
eq(ip(ipBase('AB_999999')).ok && (ip(ipBase('AB_999999')) as any).transfer.reference, 'ab999999',
  'instapay: underscored reference distinct from hyphenated twin prefix');
eq(ip(ipBase('ref123456', '1 200 جم')).ok && (ip(ipBase('ref123456', '1 200 جم')) as any).transfer.amount, 1200,
  'instapay: space-grouped amount');
eq(ip(ipBase('ref123456', '300. جم')).ok && (ip(ipBase('ref123456', '300. جم')) as any).transfer.amount, 300,
  'instapay: trailing-dot amount');
eq(ip(ipBase('ref123456', '300 ج.م.')).ok, true, 'instapay: ج.م. currency');
eq(ip(ipBase('ref123456', '300.00 جم', 'إلى حسابكم')).ok, true, 'instapay: إلى حسابكم inbound');
eq(ip('تم تنفيذ تحويل لحظي بمبلغ: 300 جنيه إلى حسابك من أحمد محمد برقم مرجعي: ref123456').ok, true,
  'instapay: colon after بمبلغ/مرجعي');
eq(ip('تم تنفيذ تحويـل لحظي بمبلغ 300 جنيه إلى حسـابك من أحمد محمد برقم مرجعي ref123456').ok, true,
  'instapay: tatweel wording');
eq(ip(ipBase('ref123456', '300.00 جم', 'من حسابكم')).ok, false, 'instapay: من حسابكم outbound rejected');
eq(hasInstaPayArabicMarkers('تحويل لحظي من حسابك إلى حسابك الآخر'), false,
  'instapay markers: own-account outbound never reaches AI as inbound');
eq(hasInstaPayEnglishMarkers('Instant transfer from your account to your account holder, reference abc123456, 300 EGP'), false,
  'instapay EN markers: from-your-account outbound rejected');
eq(hasInstaPayEnglishMarkers('Instant transfer to your account failed, reference abc123456, 300 EGP'), false,
  'instapay EN markers: failed transfer rejected');
eq(ip(ipBase('ref123456')).ok && (ip(ipBase('ref123456')) as any).transfer.accountLast4, '7788',
  'instapay: account last4 survives tatweel strip (بـ)');
eq(parseAmountText('300.'), 300, 'amount text: trailing dot');
eq(parseAmountText('1 200'), 1200, 'amount text: space grouped');

// 2. Vodafone regex: spaced txn id truncated; extra-digit phone
// truncated into a different valid-looking sender.
const vf = (body: string) => parseVodafoneCashSms('VF-Cash', body, NOW);
const vfBase = (txn: string, phone = '01000000001') =>
  `تم استلام مبلغ 300 جنيه من رقم ${phone} المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه. تاريخ العملية: 11:42 26-12-21. رقم العملية: ${txn}`;
eq(vf(vfBase('0123 4567 8901')).ok && (vf(vfBase('0123 4567 8901')) as any).transfer.reference, '012345678901',
  'vodafone: space-grouped txn id is whole dedup key');
eq(vf(vfBase('012345678901').replace('رقم العملية: ', 'رقم العملية ')).ok, true,
  'vodafone: txn id without colon');
eq(vf(vfBase('012345678901', '010000000012')).ok, false,
  'vodafone: 12-digit sender phone not truncated to a valid sender');
eq(vf('تم استلام مبلغ: 300 جنيه من رقم 01000000001 المسجل باسم أحمد محمد على محفظتك 01000000002 رقم العملية: 012345678901').ok, true,
  'vodafone: colon amount + على محفظتك wallet');
eq(vf('تم الاستلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد على رقم محفظتك 01000000002 رقم العملية: 012345678901').ok, true,
  'vodafone: تم الاستلام inbound');
eq(hasVodafoneCashTransferMarkers('You sent 300 EGP, recipient received it in their wallet'), false,
  'vodafone markers: English outbound does not pass as inbound');

// 3. AI transfer validation: variant tokens / numeric JSON fields were
// rejected (real payment lost); foreign currency + amount-token
// confusion + phone truncation booked wrong money.
const aiMsg = 'تم استلام مبلغ 300 جنيه من أحمد محمد علي حسن رقم العملية 012345678901 على محفظتك 01000000002';
const aiJson = (over: any = {}) => JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
  senderName: 'أحمد محمد علي حسن', senderPhone: '01000000001', walletNumber: '01000000002',
  accountLast4: null, reference: '012345678901', dateTime: '21-12-2026 11:42', ...over,
});
const aiMsgPhone = aiMsg.replace('من أحمد', 'من رقم 01000000001 أحمد');
eq(validateAiTransferJson(aiJson({ channel: 'Vodafone_Cash', direction: ' Inbound ', currency: 'جنيه مصري' }), 'VF-Cash', NOW, aiMsgPhone)?.amount, 300,
  'ai: channel/direction/currency variants accepted');
eq(validateAiTransferJson(aiJson({ reference: 12345678901, senderPhone: 1000000001 }), 'VF-Cash', NOW,
  'تم استلام مبلغ 300 جنيه من رقم 01000000001 أحمد محمد علي حسن رقم العملية 12345678901')?.reference, '12345678901',
  'ai: numeric reference/phone JSON fields accepted');
eq(validateAiTransferJson(aiJson({ amount: '٣٠٠ جنيه' }), 'VF-Cash', NOW, aiMsgPhone)?.amount, 300,
  'ai: Arabic-digit amount string with currency word');
eq(validateAiTransferJson(aiJson({ amount: '1.200,50' }), 'VF-Cash', NOW,
  aiMsgPhone.replace('300 جنيه', '1.200,50 جنيه'))?.amount, 1200.5,
  'ai: EU-grouped amount string');
eq(validateAiTransferJson(aiJson({ amount: 0.004 }), 'VF-Cash', NOW, aiMsgPhone), null,
  'ai: amount rounding to 0.00 is zero, never a transfer');
eq(validateAiTransferJson(aiJson({ currency: 'EGP' }), 'VF-Cash', NOW,
  aiMsgPhone.replace('300 جنيه', '300 USD')), null,
  'ai: model EGP cannot override a USD-stated message');
eq(validateAiTransferJson(aiJson({ amount: 2026 }), 'VF-Cash', NOW,
  `${aiMsgPhone} بتاريخ 21-12-2026`), null,
  'ai: amount matching only the year token is not the transfer amount');
eq(validateAiTransferJson(aiJson({ senderPhone: '010000000012' }), 'VF-Cash', NOW,
  aiMsgPhone.replace('01000000001', '010000000012')), null,
  'ai: extra-digit sender phone not truncated into sender identity');
eq(foldEgyptianPhone('010000000012'), '010000000012', 'ai phone fold: no silent truncation');
eq(normalizeAiDateTime('٢١-١٢-٢٠٢٦ ١١:٤٢', NOW), '2026-12-21T11:42:00',
  'ai date: Arabic-Indic digits');
eq(normalizeAiDateTime('2026/12/21 11:42', NOW), '2026-12-21T11:42:00', 'ai date: slash YMD');
eq(/NaN/.test(normalizeAiDateTime('junk', NaN)), false, 'ai date: NaN receive time never stamps NaN date');
eq(validateAiTransferJson('Here is the result:\n' + aiJson(), 'VF-Cash', NOW, aiMsgPhone)?.amount, 300,
  'ai: prose before JSON still validated, not dropped');

// 4. Auto-payment suggestion/coverage: variant flags hid live rows /
// suggested dead ones; grouped money read as no due; duplicate cycle
// rows double-counted coverage.
eq(suggestTransferAccountId({ source: 'bank', accountLast4: '7788' } as any, [
  { id: 'a1', type: 'bank', accountNumber: '1234567788', deleted: 'false', currency: 'EGP' },
] as any), 'a1', 'account suggest: deleted:false account is live');
eq(suggestTransferAccountId({ source: 'vodafonecash' } as any, [
  { id: 'w1', type: 'محفظة', currency: 'جنيه', isActive: true },
] as any), 'w1', 'account suggest: Arabic wallet type/currency');
eq(suggestTransferAccountId({ source: 'bank' } as any, [
  { id: 'b1', type: 'bank_account', currency: 'LE', isActive: 'true' },
] as any), 'b1', 'account suggest: bank_account type + LE currency');
eq(suggestTransferAccountId({ source: 'bank' } as any, [
  { id: 'b1', type: 'bank', currency: 'EGP', isActive: 'false' },
  { id: 'b2', type: 'bank', currency: 'EGP', isActive: true },
] as any), 'b2', 'account suggest: isActive:false string is suspended');
{
  const students: any[] = [
    { id: ' s1 ', name: 'A', parentName: 'أحمد محمد', parentPhone: '01000000001', deleted: 'false', archived: 'false' },
    { id: 's2', name: 'B', parentName: 'أحمد محمد', parentPhone: '01000000003', status: 'مؤرشف' },
  ];
  const transfer: any = { source: 'instapay', amount: 300, senderName: 'أحمد محمد', senderNameNormalized: 'احمد محمد', reference: 'r1', transferDateIso: '', senderId: '' };
  eq(suggestStudentForTransfer(transfer, students, [] as any).studentId, ' s1 ',
    'student suggest: deleted:false live, مؤرشف twin does not create ambiguity');
}
eq(findExactDueCycle({ amount: '1,600' } as any, [{ id: 'c1', studentId: 's1', amountDue: '١٦٠٠', needsPricingReview: 'false' }] as any)?.id, 'c1',
  'exact cycle: grouped/Arabic money, needsPricingReview:false not a block');
{
  const dup = [{ id: 'c1', studentId: 's1', amountDue: 400 }, { id: ' c1 ', studentId: 's1', amountDue: 400 }] as any;
  eq(findCycleCoverage(800, dup).kind, 'overpay', 'coverage: duplicate cycle row is not two cycles (400 due, 400 leftover)');
  deep(splitAmountAcrossCycles(800, dup).map((x: any) => x.amountPaid), [800],
    'split: duplicate cycle row paid once (leftover rides last)');
  eq(findCycleCoverage('٨٠٠' as any, [{ id: 'c1', studentId: 's1', amountDue: '٤٠٠' }, { id: 'c2', studentId: 's2', amountDue: '400' }] as any).kind,
    'siblings', 'coverage: Arabic amount/due');
}
deep(dueCyclesForStudent([{ id: 'c1', studentId: ' s1 ' }, { id: 'c2', studentId: 123 }] as any, 's1').map((c: any) => c.id), ['c1'],
  'due cycles: padded student id matches');
deep(dueCyclesForStudent([{ id: 'c2', studentId: 123 }] as any, '123').map((c: any) => c.id), ['c2'],
  'due cycles: numeric student id matches');

// 5. Payment-method lines: a 0 destination suppressed the real phone;
// includeWhatsapp:'false' included it; language variants fell to Arabic.
deep(buildPaymentMethodLines({ instaPayId: '0', phone: '01000000002' } as any), ['📱 رقم الهاتف: 01000000002'],
  'pay methods: 0 InstaPay id is no destination, phone fallback shows');
eq(hasConfiguredPaymentMethod({ bankAccount: 0 } as any), false, 'pay methods: numeric 0 bank account is none');
deep(buildPaymentMethodLines({ phone: '01000000002', whatsappNumber: '01000000002' } as any, 'ar', { includeWhatsapp: 'false' } as any),
  ['📱 رقم الهاتف: 01000000002'], 'pay methods: includeWhatsapp:false string excludes');
eq(buildPaymentMethodLines({ bankAccount: '123456' } as any, 'DE' as any)[0].includes('Bankkonto'), true,
  'pay methods: DE language variant');
eq(buildPaymentMethodLines({ bankAccount: '123456' } as any, 'de-DE' as any)[0].includes('Bankkonto'), true,
  'pay methods: de-DE language variant is German, not Arabic');
deep(buildPaymentMethodLines({ instaPayId: 'لا شيء', phone: '01000000002' } as any), ['📱 رقم الهاتف: 01000000002'],
  'pay methods: لا شيء placeholder suppressed');

// 6. Grades-nudge fingerprint/queue + deletion audit corrupt rows.
eq(stableStringify({ a: NaN }) === stableStringify({ a: null }), false,
  'fingerprint: NaN grade differs from null (change is noticed)');
eq(stableStringify({ a: new Map([['x', 1]]) }) === stableStringify({ a: new Map([['x', 2]]) }), false,
  'fingerprint: Map content differs');
{
  const q = createPendingPersistQueue();
  q.defer({ kind: 'Recordings' as any, r1: 'x' }, '5' as any);
  q.defer({ kind: 'attendance' as any }, 6);
  deep(q.drain(0).map((e) => String(e.kind).toLowerCase()), ['attendance', 'recordings'],
    'queue: kind variant still drains recordings last');
}
{
  const out = appendLessonDeletionAudit([], [
    { id: ' l1 ', groupName: 'G', isAutoGenerated: 'false', restoredAt: '123' },
    { id: 'l1', groupName: 'G' },
    { id: 'l2', groupName: { bad: true }, isAutoGenerated: 'true', restoredAt: NaN },
  ] as any, 'teacher-delete-lesson', new Date(NaN));
  eq(out.length, 2, 'audit: padded duplicate lesson id is one entry');
  eq(out[0].isAutoGenerated, false, 'audit: isAutoGenerated:false string is false');
  eq(out[1].isAutoGenerated, true, 'audit: isAutoGenerated:true string is true');
  eq(typeof out[0].groupName, 'string', 'audit: group name stays a string');
  eq(out[1].groupName, undefined, 'audit: object group name dropped, not rendered');
  eq(/NaN|Invalid/.test(out[0].at), false, 'audit: invalid now does not crash/stamp invalid');
}
eq(lessonDeletionReasonLabel('Teacher_Delete_Lesson', 'EN'), 'Manual: you deleted this lesson',
  'audit label: reason/language variants');

console.log(`review23Round29LessonsMoney: ${n} checks passed`);
