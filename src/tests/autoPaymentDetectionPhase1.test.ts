import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseInstaPaySms,
  parseAmountText,
  normalizeArabicIndicDigits,
  isKnownInstaPaySender,
  type ParsedInstaPayTransfer,
} from '../utils/instapaySmsParser';
import {
  createMemoryDetectionStore,
  ingestParsedTransfers,
  suggestStudentForTransfer,
  learnSenderMapping,
  deleteSenderMapping,
  clearAllSenderMappings,
  findExactDueCycle,
  purgeOldDetected,
  scanTransferMessages,
  parsePastedSmsText,
  buildSenderKey,
  SCAN_WINDOW_DAYS,
  DETECTED_RETENTION_DAYS,
  type SmsReader,
} from '../services/autoPaymentDetectionService';

// Auto Payment Detection — Phase 1 (2026-12-11, plan §2/§5/§6/§7/§11).
// ALL fixtures below are ANONYMISED test values (invented names,
// references and account digits) in the real InstaPay message format —
// never the real reference / account numbers from the plan.
// Run with:
//   npx tsx src/tests/autoPaymentDetectionPhase1.test.ts

console.log('--- Running Auto Payment Detection Phase 1 Tests ---');

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function read(rel: string): string {
  return readFileSync(join(root, rel), 'utf8');
}

function check(name: string, fn: () => unknown): Promise<void> | void {
  const out = fn();
  if (out && typeof (out as any).then === 'function') {
    return (out as Promise<unknown>).then(() => {
      process.stdout.write(`✓ ${name}\n`);
    });
  }
  process.stdout.write(`✓ ${name}\n`);
}

// Anonymised real-format fixture (plan §2 shape, invented values).
const FAKE_NAME = 'أحمد محمد علي حسن';
const FAKE_REF = 'ab12cd34ef56';
const FAKE_LAST4 = '7788';
const sms = (over: Partial<{ amount: string; name: string; ref: string; date: string; last4: string }> = {}) => {
  const amount = over.amount ?? '100.00';
  const name = over.name ?? FAKE_NAME;
  const ref = over.ref ?? FAKE_REF;
  const date = over.date ?? '11-12-2026 09:59';
  const last4 = over.last4 ?? FAKE_LAST4;
  return `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ${amount} جم إلى حسابك المنتهي بـ ********${last4} من ${name} برقم مرجعي ${ref} بتاريخ ${date} للمزيد، برجاء الاتصال بـ 19666`;
};

const NOW = new Date('2026-12-11T12:00:00').getTime();

const students: any[] = [
  { id: 'st_ahmed', name: 'عمر أحمد', parentName: 'أحمد محمد علي حسن', parentPhone: '01000000001' },
  { id: 'st_sara', name: 'سارة علي', parentName: 'علي حسن محمود', parentPhone: '01000000002' },
];

// ------------------------------------------------------- parser: happy path
check('parser: anonymised real-format InstaPay SMS parses every field', () => {
  const res = parseInstaPaySms('InstaPay', sms(), NOW);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.transfer.amount, 100);
  assert.equal(res.transfer.senderName, FAKE_NAME);
  assert.equal(res.transfer.reference, FAKE_REF);
  assert.equal(res.transfer.accountLast4, FAKE_LAST4);
  assert.equal(res.transfer.transferDateIso, '2026-12-11T09:59:00');
  assert.equal(res.transfer.source, 'instapay');
  assert.equal(res.transfer.senderNameNormalized, 'احمد محمد علي حسن');
});

check('parser: content-based — CIB / any bank / numeric sender parses, sender ID is not a gate', () => {
  assert.equal(isKnownInstaPaySender('InstaPay'), true);
  assert.equal(isKnownInstaPaySender('INSTAPAY'), true);
  assert.equal(isKnownInstaPaySender('IPAY'), true);
  assert.equal(isKnownInstaPaySender(''), false);
  assert.equal(isKnownInstaPaySender(null), false);
  // No "InstaPay" sender exists on the teacher's phone: notices arrive
  // from his bank (CIB). The body decides, whatever the sender is.
  assert.equal(parseInstaPaySms('CIB', sms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('NBE', sms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('01001234567', sms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('InstaPay', sms(), NOW).ok, true);
  const cib: any = parseInstaPaySms('CIB', sms(), NOW);
  assert.equal(cib.transfer.senderId, 'CIB');
});

check('parser: Arabic-Indic digits — ١٢٠٠ جم parses as 1200', () => {
  const res = parseInstaPaySms('InstaPay', sms({ amount: '١٢٠٠' }), NOW);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.transfer.amount, 1200);
  assert.equal(normalizeArabicIndicDigits('١٢٠٠.٥٠'), '1200.50');
});

check('parser: comma amounts — 1,200.00 → 1200, 100,50 → 100.5', () => {
  assert.equal(parseAmountText('1,200.00'), 1200);
  assert.equal(parseAmountText('1,200'), 1200);
  assert.equal(parseAmountText('100,50'), 100.5);
  assert.equal(parseAmountText('100.00'), 100);
  assert.equal(parseAmountText('١٬٢٠٠'), 1200);
  const res = parseInstaPaySms('InstaPay', sms({ amount: '1,200.00' }), NOW);
  assert.equal(res.ok, true);
  if (res.ok) assert.equal(res.transfer.amount, 1200);
});

// ------------------------------------------------------- parser: rejections
check('parser: outbound transfer ("من حسابك") is rejected', () => {
  const outbound =
    'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم من حسابك المنتهي بـ ********7788 إلى أحمد محمد علي حسن برقم مرجعي ab12cd34ef56 بتاريخ 11-12-2026 09:59';
  const res: any = parseInstaPaySms('InstaPay', outbound, NOW);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'outbound');
});

check('parser: 0-amount transfer is rejected (0 never matches)', () => {
  const res: any = parseInstaPaySms('InstaPay', sms({ amount: '0.00' }), NOW);
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'zero_amount');
});

check('parser: missing reference / missing amount / OTP text are rejected', () => {
  const noRef =
    'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي بـ ********7788 من أحمد محمد علي حسن برقم مرجعي بتاريخ 11-12-2026 09:59';
  assert.equal((parseInstaPaySms('InstaPay', noRef, NOW) as any).reason, 'missing_reference');
  const noAmount =
    'يرجى العلم انه تم تنفيذ تحويل لحظي إلى حسابك المنتهي بـ ********7788 من أحمد محمد علي حسن برقم مرجعي ab12cd34ef56 بتاريخ 11-12-2026 09:59';
  assert.equal((parseInstaPaySms('InstaPay', noAmount, NOW) as any).reason, 'missing_amount');
  const otp = 'رمز التحقق الخاص بك هو 123456، لا تشاركه مع أحد.';
  assert.equal((parseInstaPaySms('InstaPay', otp, NOW) as any).reason, 'not_a_transfer');
  const noDirection =
    'تم تنفيذ تحويل لحظي بمبلغ 100.00 جم من أحمد محمد علي حسن برقم مرجعي ab12cd34ef56 بتاريخ 11-12-2026 09:59';
  assert.equal((parseInstaPaySms('InstaPay', noDirection, NOW) as any).reason, 'unknown_direction');
});

check('parser: web paste fallback parses the same text from any sender, rejects non-transfer text', () => {
  const res = parsePastedSmsText(sms());
  assert.equal(res.ok, true);
  // CIB fix: paste is content-based too — a valid transfer body parses
  // even from a phone-number sender; only non-transfer text fails.
  const fromPhone = parsePastedSmsText(sms(), '01001234567');
  assert.equal(fromPhone.ok, true);
  const bad = parsePastedSmsText('رمز التحقق الخاص بك هو 123456', '01001234567');
  assert.equal(bad.ok, false);
});

// ------------------------------------------------------- ingest / dedup
await check('ingest: duplicate reference is deduped, full text never stored', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms(), NOW) as { ok: true; transfer: ParsedInstaPayTransfer };
  const first = await ingestParsedTransfers(store, [parsed.transfer], students, [], NOW);
  assert.deepEqual([first.added, first.duplicates, first.rejectedZero], [1, 0, 0]);
  const second = await ingestParsedTransfers(store, [parsed.transfer], students, [], NOW);
  assert.deepEqual([second.added, second.duplicates], [0, 1]);
  const kept = await store.loadDetected();
  assert.equal(kept.length, 1);
  // Extracted fields only — no message body / full text anywhere.
  assert.equal('body' in kept[0], false);
  assert.equal('messageText' in kept[0], false);
  assert.equal('fullText' in kept[0], false);
  assert.deepEqual(Object.keys(kept[0]).sort(), [
    'accountLast4', 'amount', 'confidence', 'detectedAtMs', 'id', 'reference',
    'senderId', 'senderName', 'senderNameNormalized', 'source', 'status',
    'suggestedStudentId', 'transferDateIso',
  ]);
});

await check('ingest: 0-amount transfer is rejected at ingest too', async () => {
  const store = createMemoryDetectionStore();
  const zero: ParsedInstaPayTransfer = {
    source: 'instapay', amount: 0, senderName: FAKE_NAME,
    senderNameNormalized: 'احمد محمد علي حسن', reference: 'zz00',
    transferDateIso: '2026-12-11T09:59:00', senderId: 'InstaPay',
  };
  const summary = await ingestParsedTransfers(store, [zero], students, [], NOW);
  assert.equal(summary.rejectedZero, 1);
  assert.equal(summary.added, 0);
  assert.equal((await store.loadDetected()).length, 0);
});

await check('ingest: entries older than 90 days are purged', async () => {
  const old = {
    id: 'oldref', source: 'instapay' as const, amount: 100, senderName: FAKE_NAME,
    senderNameNormalized: 'احمد محمد علي حسن', reference: 'oldref',
    transferDateIso: '2026-08-01T09:59:00', senderId: 'InstaPay',
    detectedAtMs: NOW - (DETECTED_RETENTION_DAYS + 10) * 24 * 60 * 60 * 1000,
    status: 'pending' as const, confidence: 'unknown' as const,
  };
  const store = createMemoryDetectionStore({ detected: [old] });
  const parsed = parseInstaPaySms('InstaPay', sms(), NOW) as { ok: true; transfer: ParsedInstaPayTransfer };
  const summary = await ingestParsedTransfers(store, [parsed.transfer], students, [], NOW);
  assert.equal(summary.purged, 1);
  const kept = await store.loadDetected();
  assert.equal(kept.length, 1);
  assert.equal(kept[0].reference, FAKE_REF);
  const direct = purgeOldDetected([old], NOW);
  assert.equal(direct.purged, 1);
});

// ------------------------------------------------------- matching
await check('matching: parent-name suggestion, exact due-cycle match, partial never matches', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms(), NOW) as { ok: true; transfer: ParsedInstaPayTransfer };
  const suggestion = suggestStudentForTransfer(parsed.transfer, students, []);
  assert.equal(suggestion.studentId, 'st_ahmed');
  assert.equal(suggestion.confidence, 'suggested');
  const cycles: any[] = [
    { id: 'cyc_100', studentId: 'st_ahmed', amountDue: 100 },
    { id: 'cyc_1200', studentId: 'st_ahmed', amountDue: 1200 },
  ];
  assert.equal(findExactDueCycle(parsed.transfer, cycles)?.id, 'cyc_100');
  const partial: ParsedInstaPayTransfer = { ...parsed.transfer, amount: 50 };
  assert.equal(findExactDueCycle(partial, cycles), undefined);
  assert.equal(findExactDueCycle({ ...parsed.transfer, amount: 0 }, cycles), undefined);
  const summary = await ingestParsedTransfers(store, [parsed.transfer], students, cycles, NOW);
  assert.equal(summary.added, 1);
  const kept = await store.loadDetected();
  assert.equal(kept[0].suggestedStudentId, 'st_ahmed');
  assert.equal(kept[0].matchedCycleId, 'cyc_100');
});

check('matching: unknown sender with no name match suggests nobody', () => {
  const parsed = parseInstaPaySms('InstaPay', sms({ name: 'خالد سعيد إبراهيم' }), NOW) as { ok: true; transfer: ParsedInstaPayTransfer };
  const suggestion = suggestStudentForTransfer(parsed.transfer, students, []);
  assert.equal(suggestion.studentId, undefined);
  assert.equal(suggestion.confidence, 'unknown');
});

// ------------------------------------------------------- learned map
await check('learned map: learn → reinforce → correct (resets count) → delete → clear all', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseInstaPaySms('InstaPay', sms(), NOW) as { ok: true; transfer: ParsedInstaPayTransfer };
  const key = buildSenderKey('instapay', parsed.transfer.senderNameNormalized, FAKE_LAST4);

  const first = await learnSenderMapping(store, parsed.transfer, 'st_ahmed', NOW);
  assert.equal(first.confirmCount, 1);
  assert.equal(first.senderKey, key);
  assert.equal((await store.loadMappings()).length, 1);

  // Second confirmation of the same sender→student reinforces.
  const second = await learnSenderMapping(store, parsed.transfer, 'st_ahmed', NOW + 1000);
  assert.equal(second.confirmCount, 2);

  // Learned map now auto-fills the student.
  const suggestion = suggestStudentForTransfer(parsed.transfer, students, await store.loadMappings());
  assert.equal(suggestion.studentId, 'st_ahmed');
  assert.equal(suggestion.confidence, 'learned');

  // Correction: a different student REPLACES the link and resets the count.
  const corrected = await learnSenderMapping(store, parsed.transfer, 'st_sara', NOW + 2000);
  assert.equal(corrected.studentId, 'st_sara');
  assert.equal(corrected.confirmCount, 1);
  assert.equal((await store.loadMappings()).length, 1);

  await deleteSenderMapping(store, key);
  assert.equal((await store.loadMappings()).length, 0);

  await learnSenderMapping(store, parsed.transfer, 'st_ahmed', NOW);
  await clearAllSenderMappings(store);
  assert.equal((await store.loadMappings()).length, 0);
});

// ------------------------------------------------------- scan (fake reader)
const fakeReader = (messages: Array<{ sender: string; body: string; receivedAtMs: number }>, granted = true): SmsReader => ({
  isAvailable: () => true,
  checkPermission: async () => ({ granted }),
  requestPermission: async () => ({ granted }),
  listMessages: async (sinceMs: number) => messages.filter((m) => m.receivedAtMs >= sinceMs),
});

await check('scan: last 7 days, content-based — bank/phone sender with a transfer body parses, OTP ignored', async () => {
  const store = createMemoryDetectionStore();
  const recent = NOW - 2 * 24 * 60 * 60 * 1000;
  const old = NOW - (SCAN_WINDOW_DAYS + 1) * 24 * 60 * 60 * 1000;
  const reader = fakeReader([
    { sender: 'InstaPay', body: sms(), receivedAtMs: recent },
    { sender: 'InstaPay', body: sms({ ref: 'oldref999' }), receivedAtMs: old },
    // CIB fix: same transfer body from a phone-number sender parses —
    // the sender ID is not a gate for InstaPay, the body decides.
    { sender: '01001234567', body: sms({ ref: 'phoneref1' }), receivedAtMs: recent },
    { sender: 'InstaPay', body: 'رمز التحقق الخاص بك هو 123456', receivedAtMs: recent },
  ]);
  const summary = await scanTransferMessages(reader, store, students, [], { nowMs: NOW });
  assert.equal(summary.scanned, 3); // the >7-day message never reaches the scan
  assert.equal(summary.ignoredSenders, 1); // the OTP only
  assert.equal(summary.parsed, 2);
  assert.equal(summary.added, 2);
  assert.equal((await store.loadDetected()).length, 2);
});

await check('scan: permission denied records nothing', async () => {
  const store = createMemoryDetectionStore();
  const reader = fakeReader([{ sender: 'InstaPay', body: sms(), receivedAtMs: NOW }], false);
  const summary = await scanTransferMessages(reader, store, students, [], { nowMs: NOW });
  assert.equal(summary.permissionGranted, false);
  assert.equal(summary.added, 0);
  assert.equal((await store.loadDetected()).length, 0);
});

await check('scan: web reader (unavailable) records nothing and reports available=false', async () => {
  const store = createMemoryDetectionStore();
  const webReader: SmsReader = {
    isAvailable: () => false,
    checkPermission: async () => ({ granted: false }),
    requestPermission: async () => ({ granted: false }),
    listMessages: async () => { throw new Error('no SMS on web'); },
  };
  const summary = await scanTransferMessages(webReader, store, students, [], { nowMs: NOW });
  assert.equal(summary.available, false);
  assert.equal(summary.added, 0);
});

// ------------------------------------------------------- no-record-without-confirmation pins
check('guard: detection service never records a payment and never touches Firestore', () => {
  const service = read('src/services/autoPaymentDetectionService.ts');
  assert.ok(!service.includes('markCyclePaymentPaid('), 'service must not call the payment path');
  assert.ok(!service.includes('addPaymentRecord('), 'service must not create payment records');
  assert.ok(!service.includes('firestore'), 'service must not touch Firestore (on-device only)');
  assert.ok(!service.includes('getFirestore'), 'no Firestore import');
  assert.ok(service.includes("dl_detected_payments_v1"), 'detected store is a local dl_ key');
  assert.ok(service.includes("dl_sender_payment_map_v1"), 'learned map is a local dl_ key');
  const parser = read('src/utils/instapaySmsParser.ts');
  assert.ok(!parser.includes('localStorage') && !parser.includes('firestore'), 'parser is pure: no storage, no network');
});

// Integrator finisher: pin updated to sanitised/normalised form; rule unchanged.
check('guard: the card records a payment ONLY from the confirm tap', () => {
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  // Exactly one call site of the manual payment path, inside handleConfirm.
  assert.equal(card.split('markCyclePaymentPaid({').length - 1, 1);
  assert.ok(card.includes('const handleConfirm = async (transfer: DetectedTransfer)'));
  assert.ok(card.includes('if (money21(transfer.amount) <= 0 || money21(cycle.amountDue) <= 0) return;'));
  assert.ok(card.includes('learnSenderMapping(activeStore, transfer, student.id)'));
  // The learn step sits AFTER the successful recording, not before it.
  assert.ok(
    card.indexOf('await markCyclePaymentPaid({') < card.indexOf('await learnSenderMapping('),
    'mapping is learned only after a successful recording'
  );
  assert.ok(card.includes('AutoPaymentDetectionCard'), 'component is exported');
});

check('guard: card is wired into Finance (student payments) with the manual path', () => {
  const finance = read('src/components/finance/FinanceStudentPayments.tsx');
  assert.ok(finance.includes("import { AutoPaymentDetectionCard } from './AutoPaymentDetectionCard';"));
  assert.ok(finance.includes('<AutoPaymentDetectionCard'));
  assert.ok(finance.includes('markCyclePaymentPaid={markCyclePaymentPaid}'));
  assert.ok(finance.includes('dueCycles={dueCycles}'));
});

check('guard: native plugin whitelists senders in Java and declares READ_SMS (runtime only)', () => {
  const plugin = read('android/app/src/main/java/com/glueck/app/SmsReaderPlugin.java');
  assert.ok(plugin.includes('isWhitelistedSender'), 'Java must whitelist before crossing the bridge');
  assert.ok(plugin.includes('instapay'), 'whitelist covers instapay');
  assert.ok(plugin.includes('Manifest.permission.READ_SMS'), 'permission alias is READ_SMS');
  assert.ok(!plugin.includes('BroadcastReceiver') && !plugin.includes('Sms.Intents'), 'Phase 1 has no automatic capture listener');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(manifest.includes('android.permission.READ_SMS'), 'READ_SMS declared for runtime request');
  assert.ok(!manifest.includes('android.permission.RECEIVE_SMS'), 'no RECEIVE_SMS declared in Phase 1');
});

console.log('All auto-payment-detection Phase 1 tests passed.');
