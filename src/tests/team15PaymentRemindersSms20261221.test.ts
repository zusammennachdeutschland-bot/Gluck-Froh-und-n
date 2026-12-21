/**
 * Team 15/40 (2026-12-21) — payment reminders / methods / SMS
 * confirm-before-record.
 *
 * Pins the fixes for:
 * 1. AI picking the post-transaction BALANCE as the amount when the
 *    strict regex shape parses (AI must agree on amount+reference).
 * 2. Double-tap confirm double-recording (synchronous ref guard;
 *    dismiss/learn blocked while recording; confirm errors surfaced).
 * 3. Regex SMS dates far from receive time becoming the paidDate.
 * 4. Vodafone amount with Arabic ٬/٫ separators failing to parse.
 * 5. InstaPay amount in «جنيه» (not only «جم») failing to parse.
 * 6. Payment reminder omitting the configured payment methods.
 * 7. Ambiguous / single-token parent-name suggestion first-match-wins.
 * 8. Vodafone sender whitelist substring spoof («NotVodafone»).
 * 9. Both-directions messages (own-account / sent+received) parsing
 *    as inbound parent payments.
 * 10. Settings share printing «غير محدد» placeholders + «أ. أ.» and
 *     saving untrimmed destinations.
 * All fixtures are invented values in the real message shapes.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseVodafoneCashSms, isKnownVodafoneCashSender } from '../utils/vodafoneCashSmsParser.js';
import { parseInstaPaySmsBody } from '../utils/instapaySmsParser.js';
import {
  parseTransferMessage,
  parsePastedSmsTextWithAi,
  suggestStudentForTransfer,
} from '../services/autoPaymentDetectionService.js';
import { buildPaymentMethodLines, hasConfiguredPaymentMethod } from '../utils/paymentMethodsUtils.js';
import { buildPaymentReminderBody } from '../utils/whatsappQueueUtils.js';

console.log('--- Team15 payment reminders/methods/SMS ---');

const NOW = new Date('2026-12-21T10:00:00').getTime();
const VF = 'تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه. تاريخ العملية: 14:42 26-12-20. رقم العملية: 012345678901';
const IP = 'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي بـ ********7788 من أحمد محمد علي حسن برقم مرجعي ab12cd34ef56 بتاريخ 20-12-2026 09:59 للمزيد، برجاء الاتصال بـ 19666';

// --- 4/5: amount shapes -------------------------------------------------
const vfArabicSep = parseVodafoneCashSms('VF-Cash', VF.replace('300', '١٬٢٠٠'), NOW);
assert.ok(vfArabicSep.ok && vfArabicSep.transfer.amount === 1200, 'VF Arabic thousands separator parses');
const ipGineih = parseInstaPaySmsBody(IP.replace('جم', 'جنيه'), NOW);
assert.ok(ipGineih.ok && ipGineih.transfer.amount === 100, 'InstaPay جنيه amount parses');

// --- 3: date proximity ---------------------------------------------------
const vfOld = parseVodafoneCashSms('VF-Cash', VF.replace('26-12-20', '20-01-15'), NOW);
assert.ok(vfOld.ok && vfOld.transfer.transferDateIso.startsWith('2026-12-21'), 'VF far-past date falls back to receive time');
const ipFuture = parseInstaPaySmsBody(IP.replace('20-12-2026', '20-12-2030'), NOW);
assert.ok(ipFuture.ok && ipFuture.transfer.transferDateIso.startsWith('2026-12-21'), 'InstaPay far-future date falls back');
// Arabic-Indic date digits still read the real date.
const vfArabicDate = parseVodafoneCashSms('VF-Cash', VF.replace('14:42 26-12-20', '١٤:٤٢ ٢٦-١٢-٢٠'), NOW);
assert.ok(vfArabicDate.ok && vfArabicDate.transfer.transferDateIso === '2026-12-20T14:42:00', 'VF Arabic-digit date parses');

// --- 8: sender whitelist -------------------------------------------------
assert.equal(isKnownVodafoneCashSender('VF-Cash'), true);
assert.equal(isKnownVodafoneCashSender('VFCASH'), true);
assert.equal(isKnownVodafoneCashSender('Vodafone'), true);
assert.equal(isKnownVodafoneCashSender('NotVodafone'), false, 'substring spoof rejected');
assert.equal(isKnownVodafoneCashSender('VodafoneEgyptPromo'), false, 'promo sender rejected');

// --- 9: both directions --------------------------------------------------
assert.equal(parseVodafoneCashSms('VF-Cash', `تم تحويل مبلغ 300 جنيه ${VF}`, NOW).ok, false, 'VF sent+received rejected');
assert.equal(
  parseInstaPaySmsBody(IP.replace('من أحمد محمد علي حسن', 'من حسابك إلى حسابك الآخر من أحمد محمد علي حسن'), NOW).ok,
  false,
  'InstaPay own-account transfer rejected'
);

// --- 1: AI must agree with strict regex ----------------------------------
const aiBalancePick = async () => JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 1500.5, currency: 'EGP',
  senderName: 'أحمد محمد علي حسن', senderPhone: '01000000001', walletNumber: '01000000002',
  accountLast4: null, reference: '012345678901', dateTime: '14:42 26-12-20',
});
const vfAi = await parseTransferMessage('VF-Cash', VF, NOW, { generateText: aiBalancePick });
assert.ok(vfAi && vfAi.amount === 300 && vfAi.parsedBy === 'regex', 'AI balance pick loses to regex amount');
const pastedAi = await parsePastedSmsTextWithAi(VF, { generateText: aiBalancePick });
assert.ok(pastedAi.ok && pastedAi.transfer.amount === 300, 'pasted-text AI balance pick loses to regex');
// Agreeing AI still wins (parsedBy ai preserved).
const aiAgree = async () => JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
  senderName: 'أحمد محمد علي حسن', senderPhone: '01000000001', walletNumber: '01000000002',
  accountLast4: null, reference: '012345678901', dateTime: '14:42 26-12-20',
});
const vfAiAgree = await parseTransferMessage('VF-Cash', VF, NOW, { generateText: aiAgree });
assert.ok(vfAiAgree && vfAiAgree.amount === 300 && vfAiAgree.parsedBy === 'ai', 'agreeing AI answer kept');

// --- 7: suggestion ambiguity ---------------------------------------------
const mkStudent = (id: string, parentName: string, parentPhone: string) =>
  ({ id, name: `Kid ${id}`, parentName, parentPhone, status: 'active' }) as never;
const transfer = {
  source: 'instapay', amount: 100, senderName: 'أحمد محمد علي حسن',
  senderNameNormalized: 'احمد محمد علي حسن', reference: 'ab12cd34ef56',
  transferDateIso: '2026-12-20T09:59:00', senderId: 'CIB',
} as never;
assert.deepEqual(
  suggestStudentForTransfer(transfer, [
    mkStudent('s1', 'أحمد محمد', '01000000011'),
    mkStudent('s2', 'أحمد محمد', '01000000022'),
  ], []),
  { confidence: 'unknown' },
  'same parent name in two families = no suggestion'
);
assert.deepEqual(
  suggestStudentForTransfer(transfer, [mkStudent('s3', 'أحمد', '01000000033')], []),
  { confidence: 'unknown' },
  'single-token parent name never suggests'
);
const siblings = suggestStudentForTransfer(transfer, [
  mkStudent('s1', 'أحمد محمد', '01000000011'),
  mkStudent('s2', 'أحمد محمد', '+201000000011'),
], []);
assert.equal(siblings.confidence, 'suggested', 'siblings (one family) still suggest');
const unique = suggestStudentForTransfer(transfer, [mkStudent('s1', 'أحمد محمد', '01000000011')], []);
assert.deepEqual(unique, { studentId: 's1', confidence: 'suggested' }, 'unique family still suggests');

// --- 6: payment methods in reminder --------------------------------------
const cycle = {
  studentId: 's1', studentName: 'Bana', groupName: 'G', amountDue: 800,
  cycleLength: 4, completedLessonDates: ['a', 'b', 'c', 'd'], lessonIds: ['1', '2', '3', '4'],
} as never;
const profile = {
  displayName: 'Abdo', displayNameAr: 'عبد الرحمن', instaPayId: ' abdo@instapay ',
  vodafoneCashNumber: '01000000002', bankAccount: '', paymentLink: 'غير محدد', phone: '01000000002',
} as never;
const arReminder = buildPaymentReminderBody(cycle, profile, { language: 'ar' });
assert.ok(arReminder.includes('بيانات التحويل'), 'reminder carries payment details block');
assert.ok(arReminder.includes('InstaPay: abdo@instapay'), 'reminder lists trimmed InstaPay');
assert.ok(arReminder.includes('فودافون كاش: 01000000002'), 'reminder lists Vodafone Cash');
assert.ok(!arReminder.includes('غير محدد'), 'reminder never prints placeholders');
assert.ok(!arReminder.includes('رقم الهاتف'), 'phone not duplicated beside wallet/InstaPay');
const bareReminder = buildPaymentReminderBody(cycle, { displayName: 'Abdo' } as never, { language: 'ar' });
assert.ok(!bareReminder.includes('بيانات التحويل'), 'no methods configured = no block');
const deReminder = buildPaymentReminderBody(cycle, profile, { language: 'de' });
assert.ok(deReminder.includes('Zahlungsdetails') && deReminder.includes('Vodafone Cash: 01000000002'), 'German reminder lists methods');
assert.deepEqual(buildPaymentMethodLines({ phone: ' 01000000009 ' }), ['📱 رقم الهاتف: 01000000009'], 'phone-only profile lists phone');
assert.equal(hasConfiguredPaymentMethod({ instaPayId: 'غير محدد' }), false, 'placeholder is not a method');

// --- 2/10: source pins ----------------------------------------------------
const card = readFileSync(new URL('../components/finance/AutoPaymentDetectionCard.tsx', import.meta.url), 'utf8');
assert.ok(card.includes('recordingRef'), 'card has synchronous recording guard');
assert.ok(card.includes('if (recordingRef.current.has(transfer.id)) return;'), 'confirm/dismiss/learn check the guard');
assert.ok(card.includes('disabled={confirmingRef === transfer.id}'), 'dismiss disabled while recording');
assert.ok(card.includes('Auto-payment confirm failed'), 'confirm errors are surfaced, not unhandled');

const settings = readFileSync(new URL('../components/SettingsView.tsx', import.meta.url), 'utf8');
assert.ok(settings.includes('buildPaymentMethodLines'), 'Settings share uses the shared methods builder');
assert.ok(!settings.includes("${phone || 'غير محدد'}"), 'Settings share prints no placeholder');
assert.ok(settings.includes('vodafoneCashNumber: vodafoneCashNumber.trim()'), 'Settings saves trimmed destinations');

console.log('Team15 payment reminders/methods/SMS: all assertions passed');
