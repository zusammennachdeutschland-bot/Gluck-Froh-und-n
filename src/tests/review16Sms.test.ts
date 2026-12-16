import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseTransferMessageWithAi } from '../utils/transferMessageAiParser';
import { hasVodafoneCashTransferMarkers } from '../utils/vodafoneCashSmsParser';
import { parseTransferMessage } from '../services/autoPaymentDetectionService';
import {
  computeSystemNotificationIdentity,
  lessonReminderNotificationId,
} from '../services/notificationService';

// Review16 SMS/notification fixes (#2, #3, #12, #8).
// AI is MOCKED everywhere; fixtures are invented values only.
// Run: npx tsx src/tests/review16Sms.test.ts

console.log('--- Running Review16 SMS Tests ---');
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string) => readFileSync(join(root, rel), 'utf8');

async function check(name: string, fn: () => unknown): Promise<void> {
  await fn();
  process.stdout.write(`✓ ${name}\n`);
}

const NOW = new Date('2026-12-16T12:00:00').getTime();
const NAME = 'أحمد محمد علي حسن';
const vfSms = (amount = '300') =>
  `تم استلام مبلغ ${amount} جنيه من رقم 01000000001 المسجل بإسم ${NAME} على رقم محفظتك 01000000002. رصيدك الحالي: 1500.50 جنيه. تاريخ العملية: 14:42 26-11-05. رقم العملية: 012345678901`;
const aiVf = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    channel: 'vodafonecash', direction: 'inbound', amount: 300, currency: 'EGP',
    senderName: NAME, senderPhone: '01000000001', walletNumber: '01000000002',
    accountLast4: null, reference: '012345678901', dateTime: '14:42 26-11-05',
    ...over,
  });

await check('#2 hallucinated amount/reference/name/phone rejected, real fields pass', async () => {
  const ok = await parseTransferMessageWithAi(vfSms(), { generateText: async () => aiVf(), senderId: 'VF-Cash', receivedAtMs: NOW });
  assert.equal(ok?.amount, 300);
  for (const over of [
    { amount: 777 },                       // not in message (balance is 1500.50)
    { reference: '999888777666' },         // not in message
    { senderName: 'شخص آخر تماما' },       // not in message
    { senderPhone: '01000000009' },        // not in message
  ]) {
    const t = await parseTransferMessageWithAi(vfSms(), {
      generateText: async () => aiVf(over), senderId: 'VF-Cash', receivedAtMs: NOW,
    });
    assert.equal(t, null, JSON.stringify(over));
  }
});

await check('#2 Arabic-Indic digits, thousands separators, name normalization pass', async () => {
  const arabicIndic = await parseTransferMessageWithAi(vfSms('٣٠٠'), {
    generateText: async () => aiVf(), senderId: 'VF-Cash', receivedAtMs: NOW,
  });
  assert.equal(arabicIndic?.amount, 300);
  const separated = await parseTransferMessageWithAi(vfSms('1,200.00'), {
    generateText: async () => aiVf({ amount: 1200 }), senderId: 'VF-Cash', receivedAtMs: NOW,
  });
  assert.equal(separated?.amount, 1200);
  // AI writes the name with plain alef; message has hamza form.
  const normalized = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => aiVf({ senderName: 'احمد محمد علي حسن' }),
    senderId: 'VF-Cash', receivedAtMs: NOW,
  });
  assert.ok(normalized);
});

await check('#2 optional wallet absent from message is dropped, not trusted', async () => {
  const t = await parseTransferMessageWithAi(vfSms(), {
    generateText: async () => aiVf({ walletNumber: '01000000007' }),
    senderId: 'VF-Cash', receivedAtMs: NOW,
  });
  assert.ok(t);
  assert.equal(t?.walletNumber, undefined);
});

await check('#2 hallucinated AI amount falls through to regex with the real amount', async () => {
  const t = await parseTransferMessage('VF-Cash', vfSms(), NOW, {
    generateText: async () => aiVf({ amount: 777 }),
  });
  assert.equal(t?.parsedBy, 'regex');
  assert.equal(t?.amount, 300);
});

await check('#3 Vodafone OTP/balance/promo/outbound never reach the AI', async () => {
  let calls = 0;
  const counting = async () => { calls += 1; return aiVf(); };
  for (const body of [
    'رمز التحقق الخاص بك صالح لمدة خمس دقائق. لا تشاركه مع أحد.',
    'رصيد محفظتك الحالي هو 1500.50 جنيه.',
    'عرض خاص من فودافون: اشحن الآن واحصل على ضعف الشحنة.',
    'تم تحويل مبلغ 300 جنيه إلى رقم 01000000009. رقم العملية: 011122233344',
  ]) {
    assert.equal(hasVodafoneCashTransferMarkers(body), false, body);
    assert.equal(await parseTransferMessage('Vodafone', body, NOW, { generateText: counting }), null);
  }
  assert.equal(calls, 0);
  // A real inbound transfer still reaches the AI (Arabic + English).
  assert.equal(hasVodafoneCashTransferMarkers(vfSms()), true);
  const t = await parseTransferMessage('VF-Cash', vfSms(), NOW, { generateText: counting });
  assert.equal(t?.parsedBy, 'ai');
  assert.equal(calls, 1);
  const en = 'You have received EGP 500.00 from 01000000003 via Vodafone Cash. Sender: Sara Ali. Transaction ID: 987654321098.';
  assert.equal(hasVodafoneCashTransferMarkers(en), true);
});

await check('#12 Java scan filters before the cap, bounded scan', () => {
  const java = read('android/app/src/main/java/com/glueck/app/SmsReaderPlugin.java');
  assert.ok(!java.includes('DESC LIMIT'), 'pre-filter LIMIT must be gone');
  assert.ok(java.includes('messages.length() >= MAX_MESSAGES'), 'cap counts matches only');
  assert.ok(java.includes('MAX_SCANNED'), 'total scanned rows bounded');
});

await check('#8 notification ids: disjoint purpose bands, stable, clear of fixed ids', () => {
  const fixed = new Set([9001, 9999, 40001, 50001, 777001, 987001]);
  const systemIds = new Set<number>();
  const reminderIds = new Set<number>();
  for (let i = 0; i < 3000; i += 1) {
    const sys = computeSystemNotificationIdentity('general', 't', 'b', { lessonId: `lesson_${i}` }).notifId;
    const rem = lessonReminderNotificationId(`lesson_${i}`);
    assert.ok(sys >= 1000000 && sys < 2000000, `system band ${sys}`);
    assert.ok(rem >= 2000000 && rem < 3000000, `reminder band ${rem}`);
    assert.ok(!fixed.has(sys) && !fixed.has(rem));
    systemIds.add(sys);
    reminderIds.add(rem);
  }
  for (const id of reminderIds) assert.ok(!systemIds.has(id), 'cross-purpose collision');
  // Stable per key (same lesson → same id, so replace/cancel targets it).
  assert.equal(lessonReminderNotificationId('lesson_42'), lessonReminderNotificationId('lesson_42'));
  // Other purposes use the same banded generator (source pin).
  const svc = read('src/services/notificationService.ts');
  assert.ok(svc.includes('band * 1000000'));
  for (const offset of [5000, 10000, 20000, 30000, 40000, 60000]) {
    assert.ok(svc.includes(`, ${offset})`), `offset ${offset} still routed through generator`);
  }
});

console.log('--- Review16 SMS Tests Passed ---');
