import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseInstaPaySms,
  parseInstaPaySmsBody,
  isInstaPayTransferBody,
  hasInstaPayEnglishMarkers,
} from '../utils/instapaySmsParser';
import {
  createMemoryDetectionStore,
  scanTransferMessages,
  parseTransferMessage,
  parsePastedSmsText,
  learnSenderMapping,
  suggestStudentForTransfer,
  type SmsReader,
} from '../services/autoPaymentDetectionService';

// InstaPay content-based detection — CIB fix (2026-12-11).
// Root cause: there is NO sender named "InstaPay" on the teacher's
// phone — every InstaPay notice arrives from his bank (CIB). The old
// sender-ID whitelist dropped all of them (Java bridge + JS parser),
// so InstaPay scans returned zero while Vodafone Cash worked.
// Detection is now purely content-based: the BODY must match the strict
// instant-transfer shape, whatever the sender ID is.
// ALL fixtures below are ANONYMISED invented values in the real CIB
// message shape — never the real names/references/account digits from
// the teacher's screenshot.
// Run with:
//   npx tsx src/tests/instapayContentDetection20261211.test.ts

console.log('--- Running InstaPay Content Detection (CIB fix) Tests ---');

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

// Anonymised CIB-format fixture (invented values, real shape).
const FAKE_NAME = 'ياسمين حسن أحمد مرسي';
const FAKE_REF = 'c9de81ab02f4';
const FAKE_LAST4 = '4455';
const cibSms = (over: Partial<{ amount: string; name: string; ref: string; date: string; last4: string }> = {}) => {
  const amount = over.amount ?? '200.00';
  const name = over.name ?? FAKE_NAME;
  const ref = over.ref ?? FAKE_REF;
  const date = over.date ?? '11-12-2026 14:21';
  const last4 = over.last4 ?? FAKE_LAST4;
  return `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ ${amount} جم إلى حسابك المنتهي بـ ********${last4} من ${name} برقم مرجعي ${ref} بتاريخ ${date} للمزيد، برجاء الاتصال بـ 19666`;
};

const ENGLISH_SMS =
  'You have received an instant transfer of EGP 200.00 to your account ending ****4455 from Yasmin Hassan Ahmed Morsi. Reference: c9de81ab02f4. Date: 11-12-2026 14:21.';

const NOW = new Date('2026-12-11T20:00:00').getTime();

const students: any[] = [
  { id: 'st_yasmin', name: 'ليان ياسمين', parentName: 'ياسمين حسن أحمد مرسي', parentPhone: '01000000003' },
];

// ------------------------------------------------------- parser: CIB body
check('parser: CIB sender + real-format body parses every field', () => {
  const res = parseInstaPaySms('CIB', cibSms(), NOW);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.transfer.amount, 200);
  assert.equal(res.transfer.senderName, FAKE_NAME);
  assert.equal(res.transfer.reference, FAKE_REF);
  assert.equal(res.transfer.accountLast4, FAKE_LAST4);
  assert.equal(res.transfer.transferDateIso, '2026-12-11T14:21:00');
  assert.equal(res.transfer.source, 'instapay');
  assert.equal(res.transfer.senderId, 'CIB');
});

check('parser: any bank sender / numeric sender / no sender parses — body decides', () => {
  assert.equal(parseInstaPaySms('NBE', cibSms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('Banque Misr', cibSms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('01001234567', cibSms(), NOW).ok, true);
  assert.equal(parseInstaPaySms('', cibSms(), NOW).ok, true);
  assert.equal(parseInstaPaySms(null, cibSms(), NOW).ok, true);
  assert.equal(parseInstaPaySmsBody(cibSms(), NOW).ok, true);
  assert.equal(isInstaPayTransferBody(cibSms()), true);
});

check('parser: CIB OTP / ad / promo without transfer wording is rejected', () => {
  assert.equal(parseInstaPaySms('CIB', 'رمز التحقق الخاص بك هو 123456', NOW).ok, false);
  assert.equal(parseInstaPaySms('CIB', 'عرض خاص من CIB: قرض بفائدة 10%', NOW).ok, false);
  assert.equal(parseInstaPaySms('CIB', 'تم خصم 50 جم من حسابك', NOW).ok, false);
  assert.equal(isInstaPayTransferBody('رمز التحقق الخاص بك هو 123456'), false);
  const rejected: any = parseInstaPaySms('CIB', 'رمز التحقق الخاص بك هو 123456', NOW);
  assert.equal(rejected.reason, 'not_a_transfer');
});

check('parser: outbound / missing reference / zero amount still rejected', () => {
  const outbound =
    'يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 200.00 جم من حسابك المنتهي بـ ********4455 إلى ياسمين حسن أحمد مرسي برقم مرجعي c9de81ab02f4 بتاريخ 11-12-2026 14:21';
  const out: any = parseInstaPaySms('CIB', outbound, NOW);
  assert.equal(out.ok, false);
  assert.equal(out.reason, 'outbound');
  const noRef: any = parseInstaPaySms('CIB', cibSms().replace(/برقم مرجعي \S+/, 'برقم مرجعي '), NOW);
  assert.equal(noRef.ok, false);
  assert.equal(noRef.reason, 'missing_reference');
  const zero: any = parseInstaPaySms('CIB', cibSms({ amount: '0.00' }), NOW);
  assert.equal(zero.ok, false);
  assert.equal(zero.reason, 'zero_amount');
});

// ------------------------------------------------------- English markers + AI
check('english markers: instant-transfer wording detected, OTP/ad not', () => {
  assert.equal(hasInstaPayEnglishMarkers(ENGLISH_SMS), true);
  assert.equal(hasInstaPayEnglishMarkers('Your OTP is 123456'), false);
  assert.equal(hasInstaPayEnglishMarkers(cibSms()), false);
  assert.equal(isInstaPayTransferBody(ENGLISH_SMS), true);
  // English has no regex shape — the Arabic parser must not claim it.
  assert.equal(parseInstaPaySmsBody(ENGLISH_SMS, NOW).ok, false);
});

const aiEnglishJson = JSON.stringify({
  channel: 'instapay',
  direction: 'inbound',
  amount: 200,
  currency: 'EGP',
  senderName: 'Yasmin Hassan Ahmed Morsi',
  senderPhone: null,
  walletNumber: null,
  accountLast4: '4455',
  reference: 'c9de81ab02f4',
  dateTime: '11-12-2026 14:21',
});

await check('service: English CIB message parses via mocked AI, AI failure means null', async () => {
  const viaAi = await parseTransferMessage('CIB', ENGLISH_SMS, NOW, {
    generateText: async () => aiEnglishJson,
  });
  assert.ok(viaAi);
  assert.equal(viaAi?.source, 'instapay');
  assert.equal(viaAi?.amount, 200);
  assert.equal(viaAi?.parsedBy, 'ai');
  assert.equal(viaAi?.senderId, 'CIB');
  const aiDown = await parseTransferMessage('CIB', ENGLISH_SMS, NOW, {
    generateText: async () => {
      throw new Error('offline');
    },
  });
  assert.equal(aiDown, null);
});

await check('service: CIB Arabic message — mocked AI first, channel mismatch falls back to regex', async () => {
  const viaAi = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () =>
      JSON.stringify({
        channel: 'instapay',
        direction: 'inbound',
        amount: 200,
        currency: 'EGP',
        senderName: FAKE_NAME,
        senderPhone: null,
        walletNumber: null,
        accountLast4: FAKE_LAST4,
        reference: FAKE_REF,
        dateTime: '11-12-2026 14:21',
      }),
  });
  assert.ok(viaAi);
  assert.equal(viaAi?.parsedBy, 'ai');
  assert.equal(viaAi?.senderId, 'CIB');
  // AI calls it a bank transfer → rejected, regex fallback still parses.
  const mismatch = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () =>
      JSON.stringify({
        channel: 'bank',
        direction: 'inbound',
        amount: 200,
        currency: 'EGP',
        senderName: FAKE_NAME,
        senderPhone: null,
        walletNumber: null,
        accountLast4: FAKE_LAST4,
        reference: FAKE_REF,
        dateTime: '11-12-2026 14:21',
      }),
  });
  assert.ok(mismatch);
  assert.equal(mismatch?.parsedBy, 'regex');
  // AI disabled entirely → regex only.
  const regexOnly = await parseTransferMessage('CIB', cibSms(), NOW, { enabled: false });
  assert.ok(regexOnly);
  assert.equal(regexOnly?.parsedBy, 'regex');
  assert.equal(regexOnly?.amount, 200);
});

await check('service: AI down → regex fallback still parses the CIB message', async () => {
  const fallback = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () => {
      throw new Error('offline');
    },
  });
  assert.ok(fallback);
  assert.equal(fallback?.parsedBy, 'regex');
  assert.equal(fallback?.amount, 200);
  assert.equal(fallback?.senderId, 'CIB');
  // Invalid AI answer → same regex fallback, never null.
  const aiInvalid = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () => 'not json at all',
  });
  assert.ok(aiInvalid);
  assert.equal(aiInvalid?.parsedBy, 'regex');
});

await check('service: AI is PRIMARY for CIB — mocked AI answer wins over regex', async () => {
  const viaAi = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () =>
      JSON.stringify({
        channel: 'instapay',
        direction: 'inbound',
        amount: 200,
        currency: 'EGP',
        senderName: FAKE_NAME,
        senderPhone: null,
        walletNumber: null,
        accountLast4: FAKE_LAST4,
        reference: FAKE_REF,
        dateTime: '11-12-2026 14:21',
      }),
  });
  assert.ok(viaAi);
  assert.equal(viaAi?.parsedBy, 'ai');
});

await check('learning: confirm once for a CIB sender → next CIB transfer auto-fills the student', async () => {
  const store = createMemoryDetectionStore();
  // First CIB transfer, understood by the AI path (mocked).
  const first = await parseTransferMessage('CIB', cibSms(), NOW, {
    generateText: async () =>
      JSON.stringify({
        channel: 'instapay',
        direction: 'inbound',
        amount: 200,
        currency: 'EGP',
        senderName: FAKE_NAME,
        senderPhone: null,
        walletNumber: null,
        accountLast4: FAKE_LAST4,
        reference: FAKE_REF,
        dateTime: '11-12-2026 14:21',
      }),
  });
  assert.ok(first);
  assert.equal(first?.parsedBy, 'ai');
  // Abdo confirms it is st_yasmin's parent → the map learns the sender.
  await learnSenderMapping(store, first!, 'st_yasmin', NOW);
  // Second transfer from the SAME CIB sender (new reference, new amount).
  const second = await parseTransferMessage(
    'CIB',
    cibSms({ ref: 'd4e5f6a7b8c9', amount: '300.00', date: '11-12-2026 18:02' }),
    NOW,
    { enabled: false }
  );
  assert.ok(second);
  const suggestion = suggestStudentForTransfer(second!, students, await store.loadMappings());
  assert.equal(suggestion.studentId, 'st_yasmin');
  assert.equal(suggestion.confidence, 'learned');
});

await check('service: OTP/ad never reaches the AI layer (mock call count stays 0)', async () => {
  let calls = 0;
  const counting = async () => {
    calls += 1;
    return '{}';
  };
  assert.equal(await parseTransferMessage('CIB', 'رمز التحقق الخاص بك هو 123456', NOW, { generateText: counting }), null);
  assert.equal(await parseTransferMessage('CIB', 'عرض خاص من CIB: قرض بفائدة 10%', NOW, { generateText: counting }), null);
  assert.equal(await parseTransferMessage('01001234567', 'hello', NOW, { generateText: counting }), null);
  assert.equal(calls, 0);
});

// ------------------------------------------------------- scan + paste
const fakeReader = (messages: Array<{ sender: string; body: string; receivedAtMs: number }>): SmsReader => ({
  isAvailable: () => true,
  checkPermission: async () => ({ granted: true }),
  requestPermission: async () => ({ granted: true }),
  listMessages: async (sinceMs: number) => messages.filter((m) => m.receivedAtMs >= sinceMs),
});

await check('scan: CIB + NBE + phone-sender transfers all parse, OTP/ad ignored', async () => {
  const store = createMemoryDetectionStore();
  const reader = fakeReader([
    { sender: 'CIB', body: cibSms(), receivedAtMs: NOW - 1000 },
    { sender: 'NBE', body: cibSms({ ref: 'aa11bb22cc33', name: 'علي حسن محمود' }), receivedAtMs: NOW - 2000 },
    { sender: '01001234567', body: cibSms({ ref: 'zz99yy88xx77', name: 'منى أحمد علي' }), receivedAtMs: NOW - 3000 },
    { sender: 'CIB', body: 'رمز التحقق الخاص بك هو 123456', receivedAtMs: NOW - 4000 },
    { sender: 'CIB', body: 'عرض خاص من CIB: قرض بفائدة 10%', receivedAtMs: NOW - 5000 },
  ]);
  const summary = await scanTransferMessages(reader, store, students, [], { nowMs: NOW, ai: { enabled: false } });
  assert.equal(summary.scanned, 5);
  assert.equal(summary.parsed, 3);
  assert.equal(summary.added, 3);
  assert.equal(summary.ignoredSenders, 2);
  const kept = await store.loadDetected();
  assert.equal(kept.length, 3);
  assert.deepEqual(kept.map((d) => d.senderId).sort(), ['01001234567', 'CIB', 'NBE']);
  assert.ok(kept.every((d) => d.source === 'instapay'));
});

check('paste: CIB / phone sender paste parses by content', () => {
  const fromCib = parsePastedSmsText(cibSms(), 'CIB', NOW);
  assert.equal(fromCib.ok, true);
  if (fromCib.ok) assert.equal(fromCib.transfer.source, 'instapay');
  const fromPhone = parsePastedSmsText(cibSms(), '01001234567', NOW);
  assert.equal(fromPhone.ok, true);
  const otp = parsePastedSmsText('رمز التحقق الخاص بك هو 123456', 'CIB', NOW);
  assert.equal(otp.ok, false);
});

// ------------------------------------------------------- pins
check('guard: InstaPay sender gate is gone from parser + service + Java bridge', () => {
  const parser = read('src/utils/instapaySmsParser.ts');
  assert.ok(!parser.includes('if (!isKnownInstaPaySender'), 'parser must not gate on the sender ID');
  assert.ok(!parser.includes('unknown_sender'), 'no unknown_sender rejection left in the InstaPay parser');
  assert.ok(parser.includes('parseInstaPaySmsBody'), 'content-based body parser exists');
  const service = read('src/services/autoPaymentDetectionService.ts');
  assert.ok(!service.includes('if (!isInstapay && !isVfCash) return null'), 'service must not return null for unknown senders before the content check');
  assert.ok(service.includes('hasInstaPayEnglishMarkers'), 'service handles English InstaPay wording');
  const java = read('android/app/src/main/java/com/glueck/app/SmsReaderPlugin.java');
  assert.ok(java.includes('"cib"') || java.includes('cib'), 'Java whitelist includes CIB');
  assert.ok(java.includes('isInstaPayTransferBody'), 'Java bridge has the content gate');
  assert.ok(java.includes('تحويل لحظي'), 'Java content gate matches the Arabic instant-transfer wording');
});

check('guard: service still never records a payment', () => {
  const service = read('src/services/autoPaymentDetectionService.ts');
  assert.ok(!service.includes('markCyclePaymentPaid('), 'service must not call the payment path');
  assert.ok(!service.includes('addPaymentRecord('), 'service must not create payment records');
});
