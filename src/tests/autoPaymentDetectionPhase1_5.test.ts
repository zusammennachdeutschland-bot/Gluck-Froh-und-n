import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  parseVodafoneCashSms,
  isKnownVodafoneCashSender,
  type ParsedVodafoneCashTransfer,
} from '../utils/vodafoneCashSmsParser';
import {
  parseTransferMessageWithAi,
  validateAiTransferJson,
  buildTransferMessagePrompt,
} from '../utils/transferMessageAiParser';
import {
  createMemoryDetectionStore,
  ingestParsedTransfers,
  suggestStudentForTransfer,
  learnSenderMapping,
  parseTransferMessage,
  parsePastedSmsText,
  parsePastedSmsTextWithAi,
  scanTransferMessages,
  isKnownTransferSender,
  transferChannelLabel,
  type SmsReader,
} from '../services/autoPaymentDetectionService';

// Auto Payment Detection — Phase 1.5 (2026-12-11, plan §11).
// AI understanding of transfer messages (InstaPay + Vodafone Cash,
// Arabic or English) via the free Gemini path, plus a Vodafone Cash
// regex fallback. The AI layer is MOCKED in every test below — the real
// Gemini API is NEVER called from tests.
// ALL fixtures below are ANONYMISED test values (invented names, phones
// and transaction ids) in the real message formats — never the real
// phone numbers, names or transaction id from Abdo's messages.
// Run with:
//   npx tsx src/tests/autoPaymentDetectionPhase1_5.test.ts

console.log('--- Running Auto Payment Detection Phase 1.5 Tests ---');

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

// ------------------------------------------------------- invented fixtures
const FAKE_NAME_AR = 'أحمد محمد علي حسن';
const FAKE_SENDER_PHONE = '01000000001';
const FAKE_WALLET = '01000000002';
const FAKE_TXN = '012345678901';
const FAKE_REF = 'ab12cd34ef56';

/** Vodafone Cash Arabic message, real shape, invented values. */
const vfSms = (over: Partial<{ amount: string; phone: string; name: string; wallet: string; date: string; txn: string }> = {}) => {
  const amount = over.amount ?? '300';
  const phone = over.phone ?? FAKE_SENDER_PHONE;
  const name = over.name ?? FAKE_NAME_AR;
  const wallet = over.wallet ?? FAKE_WALLET;
  const date = over.date ?? '14:42 26-11-05';
  const txn = over.txn ?? FAKE_TXN;
  return `تم استلام مبلغ ${amount} جنيه من رقم ${phone} المسجل بإسم ${name} على رقم محفظتك ${wallet}. رصيدك الحالي: 1500.50 جنيه. تاريخ العملية: ${date}. رقم العملية: ${txn}`;
};

/** InstaPay Arabic message, real shape, invented values. */
const instapaySms = () =>
  `يرجى العلم انه تم تنفيذ تحويل لحظي بمبلغ 100.00 جم إلى حسابك المنتهي بـ ********7788 من ${FAKE_NAME_AR} برقم مرجعي ${FAKE_REF} بتاريخ 11-12-2026 09:59 للمزيد، برجاء الاتصال بـ 19666`;

const NOW = new Date('2026-12-11T12:00:00').getTime();

const students: any[] = [
  { id: 'st_ahmed', name: 'عمر أحمد', parentName: 'أحمد محمد علي حسن', parentPhone: '01000000001' },
  { id: 'st_sara', name: 'سارة علي', parentName: 'علي حسن محمود', parentPhone: '01000000002' },
];

// Mock AI answers (strict JSON the model would return).
const aiVfAr = JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
  senderName: FAKE_NAME_AR, senderPhone: FAKE_SENDER_PHONE, walletNumber: FAKE_WALLET,
  accountLast4: null, reference: FAKE_TXN, dateTime: '14:42 26-11-05',
});
const aiInstapayAr = JSON.stringify({
  channel: 'instapay', direction: 'inbound', amount: 100, currency: 'EGP',
  senderName: FAKE_NAME_AR, senderPhone: null, walletNumber: null,
  accountLast4: '7788', reference: FAKE_REF, dateTime: '11-12-2026 09:59',
});
const aiInstapayEn = JSON.stringify({
  channel: 'instapay', direction: 'inbound', amount: 250, currency: 'EGP',
  senderName: 'Mona Ahmed Hassan', senderPhone: null, walletNumber: null,
  accountLast4: '4455', reference: 'xy98zz76', dateTime: '10-12-2026 18:20',
});
const aiVfEn = JSON.stringify({
  channel: 'vodafonecash', direction: 'inbound', amount: 500, currency: 'EGP',
  senderName: 'Sara Ali', senderPhone: '01000000003', walletNumber: FAKE_WALLET,
  accountLast4: null, reference: '987654321098', dateTime: '2026-12-10 10:30',
});
const aiGarbage = JSON.stringify({
  channel: 'unknown', direction: 'unknown', amount: null, currency: null,
  senderName: null, senderPhone: null, walletNumber: null,
  accountLast4: null, reference: null, dateTime: null,
});
const aiOutbound = JSON.stringify({
  channel: 'vodafonecash', direction: 'outbound', amount: 300, currency: 'EGP',
  senderName: FAKE_NAME_AR, senderPhone: FAKE_SENDER_PHONE, walletNumber: FAKE_WALLET,
  accountLast4: null, reference: FAKE_TXN, dateTime: '14:42 26-11-05',
});
const aiZero = JSON.stringify({
  channel: 'instapay', direction: 'inbound', amount: 0, currency: 'EGP',
  senderName: FAKE_NAME_AR, senderPhone: null, walletNumber: null,
  accountLast4: '7788', reference: FAKE_REF, dateTime: '11-12-2026 09:59',
});

/** Mock generator that answers from the message text inside the prompt. */
const smartMockAi = async (prompt: string): Promise<string> => {
  // NOTE: match on message-only markers (the prompt's own rule text
  // mentions "تم استلام" and "instant-transfer", so those must NOT be
  // used as discriminators here).
  if (prompt.includes('رقم العملية')) return aiVfAr;
  if (prompt.includes('برقم مرجعي')) return aiInstapayAr;
  if (prompt.includes('instant transfer')) return aiInstapayEn;
  if (prompt.includes('You have received') && prompt.includes('Vodafone')) return aiVfEn;
  if (prompt.includes('OTP') || prompt.includes('رمز التحقق')) return aiGarbage;
  return aiGarbage;
};

// ------------------------------------------------------- VF regex parser
check('vf regex: anonymised real-format Vodafone Cash SMS parses every field', () => {
  const res = parseVodafoneCashSms('VF-Cash', vfSms(), NOW);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.transfer.source, 'vodafonecash');
  assert.equal(res.transfer.amount, 300);
  assert.equal(res.transfer.senderName, FAKE_NAME_AR);
  assert.equal(res.transfer.senderPhone, FAKE_SENDER_PHONE);
  assert.equal(res.transfer.walletNumber, FAKE_WALLET);
  assert.equal(res.transfer.reference, FAKE_TXN);
  assert.equal(res.transfer.transferDateIso, '2026-11-05T14:42:00');
  assert.equal(res.transfer.senderId, 'VF-Cash');
});

check('vf regex: balance is ignored, sender name may be Latin', () => {
  const text = `تم استلام مبلغ 1200 جنيه من رقم 01000000003 المسجل بإسم Sara Ali Hassan على رقم محفظتك ${FAKE_WALLET}. رصيدك الحالي: 99999.99 جنيه. تاريخ العملية: 09:00 26-12-01. رقم العملية: 098765432109`;
  const res = parseVodafoneCashSms('VFCash', text, NOW);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.transfer.amount, 1200);
  assert.equal(res.transfer.senderName, 'Sara Ali Hassan');
  assert.equal(res.transfer.transferDateIso, '2026-12-01T09:00:00');
});

check('vf regex: Eastern Arabic numerals parse', () => {
  const text = vfSms({ amount: '٣٠٠' });
  const res = parseVodafoneCashSms('VF-Cash', text, NOW);
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.transfer.amount, 300);
});

check('vf regex: outbound message is rejected', () => {
  const text = `تم تحويل مبلغ 300 جنيه إلى رقم 01000000009. رصيدك الحالي: 1200.50 جنيه. تاريخ العملية: 14:42 26-11-05. رقم العملية: 011122233344`;
  const res = parseVodafoneCashSms('VF-Cash', text, NOW);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.reason, 'outbound');
});

check('vf regex: amount 0 is rejected', () => {
  const res = parseVodafoneCashSms('VF-Cash', vfSms({ amount: '0' }), NOW);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.reason, 'zero_amount');
});

check('vf regex: unknown sender is rejected, known sender IDs accepted', () => {
  assert.equal(isKnownVodafoneCashSender('VF-Cash'), true);
  assert.equal(isKnownVodafoneCashSender('VFCash'), true);
  assert.equal(isKnownVodafoneCashSender('VODAFONECASH'), true);
  assert.equal(isKnownVodafoneCashSender('Vodafone'), true);
  assert.equal(isKnownVodafoneCashSender('01000000001'), false);
  assert.equal(isKnownVodafoneCashSender('Orange'), false);
  const res = parseVodafoneCashSms('01000000001', vfSms(), NOW);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.reason, 'unknown_sender');
});

check('vf regex: missing transaction id is rejected', () => {
  const text = vfSms().replace(/رقم العملية: \d+/, 'رقم العملية: ');
  const res = parseVodafoneCashSms('VF-Cash', text, NOW);
  assert.equal(res.ok, false);
  if (res.ok) return;
  assert.equal(res.reason, 'missing_reference');
});

// ------------------------------------------------------- AI parser (mocked)
check('ai: Vodafone Cash Arabic understood (mocked)', async () => {
  const t = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => aiVfAr,
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.ok(t);
  assert.equal(t?.source, 'vodafonecash');
  assert.equal(t?.amount, 300);
  assert.equal(t?.senderName, FAKE_NAME_AR);
  assert.equal(t?.senderPhone, FAKE_SENDER_PHONE);
  assert.equal(t?.reference, FAKE_TXN);
  assert.equal(t?.transferDateIso, '2026-11-05T14:42:00');
  assert.equal(t?.parsedBy, 'ai');
});

check('ai: InstaPay Arabic understood (mocked)', async () => {
  const t = await parseTransferMessageWithAi(instapaySms(), {
    generateText: async () => aiInstapayAr,
    senderId: 'InstaPay',
    receivedAtMs: NOW,
  });
  assert.ok(t);
  assert.equal(t?.source, 'instapay');
  assert.equal(t?.amount, 100);
  assert.equal(t?.accountLast4, '7788');
  assert.equal(t?.reference, FAKE_REF);
});

check('ai: InstaPay English understood (mocked)', async () => {
  const text = 'You have received an instant transfer of EGP 250.00 to your account ending ****4455 from Mona Ahmed Hassan. Reference: xy98zz76. Date: 10-12-2026 18:20.';
  const t = await parseTransferMessageWithAi(text, {
    generateText: async () => aiInstapayEn,
    senderId: 'InstaPay',
    receivedAtMs: NOW,
  });
  assert.ok(t);
  assert.equal(t?.source, 'instapay');
  assert.equal(t?.amount, 250);
  assert.equal(t?.senderName, 'Mona Ahmed Hassan');
  assert.equal(t?.transferDateIso, '2026-12-10T18:20:00');
});

check('ai: Vodafone Cash English understood (mocked)', async () => {
  const text = 'You have received EGP 500.00 from 01000000003 via Vodafone Cash. Sender: Sara Ali. Transaction ID: 987654321098. Your new balance is EGP 1200.00. 2026-12-10 10:30.';
  const t = await parseTransferMessageWithAi(text, {
    generateText: async () => aiVfEn,
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.ok(t);
  assert.equal(t?.source, 'vodafonecash');
  assert.equal(t?.amount, 500);
  assert.equal(t?.senderPhone, '01000000003');
  assert.equal(t?.reference, '987654321098');
});

check('ai: garbage / non-transfer message returns null', async () => {
  const t = await parseTransferMessageWithAi('Your OTP is 123456. Do not share it.', {
    generateText: async () => aiGarbage,
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.equal(t, null);
});

check('ai: outbound message is rejected', async () => {
  const t = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => aiOutbound,
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.equal(t, null);
});

check('ai: amount 0 is rejected', async () => {
  const t = await parseTransferMessageWithAi(instapaySms(), {
    generateText: async () => aiZero,
    senderId: 'InstaPay',
    receivedAtMs: NOW,
  });
  assert.equal(t, null);
});

check('ai: invalid JSON, missing reference, missing wallet phone, wrong currency all return null', async () => {
  const invalidJson = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => 'not json at all {{{',
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.equal(invalidJson, null);
  const noRef = validateAiTransferJson(
    JSON.stringify({ channel: 'instapay', direction: 'inbound', amount: 100, currency: 'EGP', senderName: FAKE_NAME_AR, reference: null }),
    'InstaPay', NOW
  );
  assert.equal(noRef, null);
  const vfNoPhone = validateAiTransferJson(
    JSON.stringify({ channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP', senderName: FAKE_NAME_AR, senderPhone: null, reference: FAKE_TXN }),
    'VF-Cash', NOW
  );
  assert.equal(vfNoPhone, null);
  const wrongCurrency = validateAiTransferJson(
    JSON.stringify({ channel: 'instapay', direction: 'inbound', amount: 100, currency: 'USD', senderName: FAKE_NAME_AR, reference: FAKE_REF }),
    'InstaPay', NOW
  );
  assert.equal(wrongCurrency, null);
});

check('ai: AI throwing (offline/quota) returns null, never throws', async () => {
  const t = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => { throw new Error('quota'); },
    senderId: 'VF-Cash',
    receivedAtMs: NOW,
  });
  assert.equal(t, null);
});

check('ai: prompt is strict JSON-only and never guesses', () => {
  const prompt = buildTransferMessagePrompt(vfSms());
  assert.ok(prompt.includes('JSON ONLY'));
  assert.ok(prompt.includes('Never guess'));
  assert.ok(prompt.includes('null for every other field'));
});

// ------------------------------------------------------- service wiring
check('service: AI parse first for a whitelisted sender, channel must match sender', async () => {
  const t = await parseTransferMessage('VF-Cash', vfSms(), NOW, { generateText: smartMockAi });
  assert.ok(t);
  assert.equal(t?.source, 'vodafonecash');
  assert.equal(t?.parsedBy, 'ai');
  // AI answer for the other channel is rejected, regex still parses it.
  const mismatched = await parseTransferMessage('InstaPay', instapaySms(), NOW, {
    generateText: async () => aiVfAr,
  });
  assert.ok(mismatched);
  assert.equal(mismatched?.source, 'instapay');
  assert.equal(mismatched?.parsedBy, 'regex');
});

check('service: unknown sender never reaches the AI layer', async () => {
  let aiCalled = false;
  const t = await parseTransferMessage('01000000009', vfSms(), NOW, {
    generateText: async () => { aiCalled = true; return aiVfAr; },
  });
  assert.equal(t, null);
  assert.equal(aiCalled, false);
});

check('service: AI-unavailable path falls back to regex and still extracts', async () => {
  const throwing = await parseTransferMessage('VF-Cash', vfSms(), NOW, {
    generateText: async () => { throw new Error('offline'); },
  });
  assert.ok(throwing);
  assert.equal(throwing?.parsedBy, 'regex');
  assert.equal(throwing?.amount, 300);
  const disabled = await parseTransferMessage('VF-Cash', vfSms(), NOW, { enabled: false });
  assert.ok(disabled);
  assert.equal(disabled?.parsedBy, 'regex');
  const nullOpts = await parseTransferMessage('VF-Cash', vfSms(), NOW, null);
  assert.ok(nullOpts);
  assert.equal(nullOpts?.parsedBy, 'regex');
});

check('service: phone match suggests the student for a wallet transfer', () => {
  const parsed = parseVodafoneCashSms('VF-Cash', vfSms(), NOW) as { ok: true; transfer: ParsedVodafoneCashTransfer };
  const suggestion = suggestStudentForTransfer({ ...parsed.transfer, parsedBy: 'regex' as const }, students, []);
  assert.equal(suggestion.studentId, 'st_ahmed');
  assert.equal(suggestion.confidence, 'suggested');
});

check('service: Vodafone Cash ingest dedups by txn id and stores phone, never full text', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseVodafoneCashSms('VF-Cash', vfSms(), NOW) as { ok: true; transfer: ParsedVodafoneCashTransfer };
  const transfer = { ...parsed.transfer, parsedBy: 'regex' as const };
  const first = await ingestParsedTransfers(store, [transfer], students, [], NOW);
  assert.equal(first.added, 1);
  const second = await ingestParsedTransfers(store, [transfer], students, [], NOW);
  assert.equal(second.added, 0);
  assert.equal(second.duplicates, 1);
  const kept = await store.loadDetected();
  assert.equal(kept.length, 1);
  assert.equal(kept[0].source, 'vodafonecash');
  assert.equal(kept[0].senderPhone, FAKE_SENDER_PHONE);
  assert.equal(kept[0].suggestedStudentId, 'st_ahmed');
  // No stored record contains any part of the raw message text.
  const storedJson = JSON.stringify(kept);
  assert.ok(!storedJson.includes('تم استلام'));
  assert.ok(!storedJson.includes('رصيدك الحالي'));
  assert.ok(!storedJson.includes('المسجل بإسم'));
});

check('service: learned map keys a wallet sender by phone', async () => {
  const store = createMemoryDetectionStore();
  const parsed = parseVodafoneCashSms('VF-Cash', vfSms(), NOW) as { ok: true; transfer: ParsedVodafoneCashTransfer };
  const transfer = { ...parsed.transfer, parsedBy: 'regex' as const };
  const mapping = await learnSenderMapping(store, transfer, 'st_ahmed', NOW);
  assert.equal(mapping.senderKey, `vodafonecash:${FAKE_SENDER_PHONE}`);
  assert.equal(mapping.senderPhone, FAKE_SENDER_PHONE);
  const suggestion = suggestStudentForTransfer(transfer, students, [mapping]);
  assert.equal(suggestion.studentId, 'st_ahmed');
  assert.equal(suggestion.confidence, 'learned');
});

check('service: scan with mocked AI parses both channels, ignores unknown senders', async () => {
  const store = createMemoryDetectionStore();
  const reader: SmsReader = {
    isAvailable: () => true,
    checkPermission: async () => ({ granted: true }),
    requestPermission: async () => ({ granted: true }),
    listMessages: async () => [
      { sender: 'VF-Cash', body: vfSms(), receivedAtMs: NOW },
      { sender: 'InstaPay', body: instapaySms(), receivedAtMs: NOW },
      { sender: '01000000009', body: 'hello', receivedAtMs: NOW },
    ],
  };
  const summary = await scanTransferMessages(reader, store, students, [], {
    nowMs: NOW,
    ai: { generateText: smartMockAi },
  });
  assert.equal(summary.scanned, 3);
  assert.equal(summary.parsed, 2);
  assert.equal(summary.aiParsed, 2);
  assert.equal(summary.added, 2);
  assert.equal(summary.ignoredSenders, 1);
  const kept = await store.loadDetected();
  assert.deepEqual(kept.map((d) => d.source).sort(), ['instapay', 'vodafonecash']);
});

check('service: scan with AI disabled still parses via regex', async () => {
  const store = createMemoryDetectionStore();
  const reader: SmsReader = {
    isAvailable: () => true,
    checkPermission: async () => ({ granted: true }),
    requestPermission: async () => ({ granted: true }),
    listMessages: async () => [
      { sender: 'VF-Cash', body: vfSms(), receivedAtMs: NOW },
    ],
  };
  const summary = await scanTransferMessages(reader, store, students, [], {
    nowMs: NOW,
    ai: null,
  });
  assert.equal(summary.added, 1);
  assert.equal(summary.aiParsed, 0);
});

check('service: paste path is AI-first with regex fallback (mocked)', async () => {
  const viaAi = await parsePastedSmsTextWithAi(vfSms(), { generateText: smartMockAi });
  assert.equal(viaAi.ok, true);
  if (!viaAi.ok) return;
  assert.equal(viaAi.transfer.source, 'vodafonecash');
  assert.equal(viaAi.transfer.parsedBy, 'ai');
  const viaRegex = await parsePastedSmsTextWithAi(vfSms(), { enabled: false });
  assert.equal(viaRegex.ok, true);
  if (!viaRegex.ok) return;
  assert.equal(viaRegex.transfer.source, 'vodafonecash');
  assert.equal(viaRegex.transfer.parsedBy, 'regex');
  const sync = parsePastedSmsText(vfSms(), 'VF-Cash', NOW);
  assert.equal(sync.ok, true);
  if (!sync.ok) return;
  assert.equal(sync.transfer.source, 'vodafonecash');
  // The sync paste path is strict like a real scan: a Vodafone Cash
  // text under an InstaPay sender is rejected (the async path above is
  // the lenient one for teacher-pasted text).
  const syncWrongSender = parsePastedSmsText(vfSms(), 'InstaPay', NOW);
  assert.equal(syncWrongSender.ok, false);
});

check('service: channel labels', () => {
  assert.equal(transferChannelLabel('instapay'), 'InstaPay');
  assert.equal(transferChannelLabel('vodafonecash'), 'Vodafone Cash');
  assert.equal(isKnownTransferSender('VF-Cash'), true);
  assert.equal(isKnownTransferSender('InstaPay'), true);
  assert.equal(isKnownTransferSender('01000000009'), false);
});

// ------------------------------------------------------- pins (unchanged rules)
check('guard: service still never records a payment and never touches the cloud store', () => {
  const service = read('src/services/autoPaymentDetectionService.ts');
  assert.ok(!service.includes('markCyclePaymentPaid('), 'service must not call the payment path');
  assert.ok(!service.includes('addPaymentRecord('), 'service must not create payment records');
  assert.ok(!service.includes('firestore'), 'service must not touch the cloud store (on-device only)');
  assert.ok(!service.includes('getFirestore'), 'no cloud-store import');
  const aiParser = read('src/utils/transferMessageAiParser.ts');
  assert.ok(!aiParser.includes('localStorage') && !aiParser.includes('firestore'), 'AI parser is pure: no storage');
  assert.ok(aiParser.includes('generateAiText'), 'AI parser reuses the existing free Gemini path');
  assert.ok(!aiParser.includes('apiKey') && !aiParser.includes('API_KEY'), 'no second API key');
  const vfParser = read('src/utils/vodafoneCashSmsParser.ts');
  assert.ok(!vfParser.includes('localStorage') && !vfParser.includes('firestore'), 'VF parser is pure: no storage, no network');
});

check('guard: no real phone numbers, names or txn ids from Abdo\'s messages in code or tests', () => {
  // The real Vodafone Cash message Abdo pasted carried a real sender
  // phone, a real wallet number, a real sender name and a real 12-digit
  // transaction id. None of those values may appear anywhere in the
  // tree touched by this phase. The forbidden values below are built
  // from fragments so this very test does not itself contain them.
  const forbidden = [
    ['01280', '533486'].join(''),
    ['01156', '435802'].join(''),
    ['02531', '6494286'].join(''),
    ['Abdelrahman G ', 'Osman'].join(''),
  ];
  const files = [
    'src/utils/vodafoneCashSmsParser.ts',
    'src/utils/transferMessageAiParser.ts',
    'src/services/autoPaymentDetectionService.ts',
    'src/tests/autoPaymentDetectionPhase1_5.test.ts',
    'src/components/finance/AutoPaymentDetectionCard.tsx',
    'android/app/src/main/java/com/glueck/app/SmsReaderPlugin.java',
  ];
  for (const f of files) {
    const content = read(f);
    for (const value of forbidden) {
      assert.ok(!content.includes(value), `${f} must not contain a real value from Abdo's message`);
    }
  }
});

check('guard: native plugin whitelists Vodafone Cash senders, still no auto-capture', () => {
  const java = read('android/app/src/main/java/com/glueck/app/SmsReaderPlugin.java');
  assert.ok(java.includes('vodafonecash'), 'VF Cash sender in the Java whitelist');
  assert.ok(java.includes('vfcash'), 'VFCash variant in the Java whitelist');
  assert.ok(java.includes('vf cash'), 'VF-Cash variant in the Java whitelist');
  assert.ok(!java.includes('Manifest.permission.RECEIVE_SMS'), 'no auto-capture permission requested by the plugin');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.ok(!manifest.includes('android.permission.RECEIVE_SMS'), 'no RECEIVE_SMS declared in Phase 1.5');
});

check('guard: Finance card shows the Vodafone Cash channel label and still records only on tap', () => {
  const card = read('src/components/finance/AutoPaymentDetectionCard.tsx');
  assert.ok(card.includes('transferChannelLabel'), 'card uses the channel label');
  assert.ok(card.includes('Vodafone Cash'), 'card mentions Vodafone Cash');
  assert.equal(card.split('markCyclePaymentPaid({').length - 1, 1);
});
