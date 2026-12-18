/**
 * CROSS165 X10: neighbours of FIX165-J (MCP/API/security/contacts/SMS).
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Cross165X10.test.ts
 * Not wired into package.json (parallel-team rule).
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import expressApp, { setGooglePublicCertsCacheForTesting } from '../api/expressApp';
import { __stripCredentialKeysForTesting } from '../api/mcpServer';
import {
  InMemoryAdminFirestore,
  setAdminFirestoreOverrideForTesting,
} from '../server/firebaseAdmin';
import { contactsSyncService } from '../services/contactsSyncService';
import {
  buildSenderKey,
  createMemoryDetectionStore,
  ingestParsedTransfers,
  scanTransferMessages,
} from '../services/autoPaymentDetectionService';
import { parseVodafoneCashSms } from '../utils/vodafoneCashSmsParser';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');
let passed = 0;
const check = (name: string, fn: () => void | Promise<void>) => Promise.resolve()
  .then(fn)
  .then(() => { passed += 1; console.log(`  ✓ ${name}`); });

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
setGooglePublicCertsCacheForTesting(
  { test_kid: publicKey.export({ type: 'spki', format: 'pem' }).toString() },
  Date.now() + 3600_000
);
function jwtFor(uid: string): string {
  const now = Math.floor(Date.now() / 1000);
  const head = Buffer.from(JSON.stringify({ alg: 'RS256', kid: 'test_kid', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({
    aud: 'glueck-c8621',
    iss: 'https://securetoken.google.com/glueck-c8621',
    sub: uid, exp: now + 3600, iat: now, auth_time: now,
  })).toString('base64url');
  const sig = crypto.createSign('RSA-SHA256').update(`${head}.${body}`).sign(privateKey, 'base64url');
  return `${head}.${body}.${sig}`;
}

// X10-1 (P2): J teacher-pinned lernstudio_sets drafts in Firestore rules,
// but POST /api/homework/sets still let any self-registered account save
// an unpublished draft through the Admin SDK (rules bypass) — unbounded
// 500k-char drafts burning the shared quota, exactly the J finding.
await check('X10-1: set draft POST via API is teacher-only (Admin SDK bypass closed)', async () => {
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  const prev = process.env.MCP_TEACHER_UID;
  process.env.MCP_TEACHER_UID = 'teacher_x10';
  try {
    const post = (uid: string, set: any) => fetch(`${baseUrl}/api/homework/sets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwtFor(uid)}` },
      body: JSON.stringify({ set }),
    });
    const draft = { id: 'set_x10_draft', title: 'Draft', items: [], published: false };
    assert.equal((await post('attacker_x10', draft)).status, 403, 'stranger draft rejected');
    assert.equal((await post('teacher_x10', draft)).status, 200, 'teacher draft still saves');
  } finally {
    if (prev === undefined) delete process.env.MCP_TEACHER_UID;
    else process.env.MCP_TEACHER_UID = prev;
    server.close();
  }
});

// X10-2 (P3): J namespaced ingest dedup by channel, but the scan's
// known-reference AI-skip still compared BARE references — a Vodafone
// transfer whose txn id equals an existing InstaPay reference was
// skipped as a duplicate and never ingested.
await check('X10-2: scan known-reference skip is channel-namespaced', async () => {
  const NOW = new Date('2026-12-18T12:00:00').getTime();
  const store = createMemoryDetectionStore();
  await ingestParsedTransfers(store, [{
    source: 'instapay', amount: 300, senderName: 'Ahmed Ali',
    senderNameNormalized: 'ahmed ali', reference: '012345678901',
    transferDateIso: '2026-12-18T10:00:00', senderId: 'CIB',
  } as any], [], [], NOW);
  const body = 'تم استلام مبلغ 300 جنيه من رقم 01000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 01000000002. تاريخ العملية: 14:42 26-12-18. رقم العملية: 012345678901';
  const reader: any = {
    isAvailable: () => true,
    checkPermission: async () => ({ granted: true }),
    requestPermission: async () => ({ granted: true }),
    listMessages: async () => [{ sender: 'VF-Cash', body, receivedAtMs: NOW }],
  };
  const summary = await scanTransferMessages(reader, store, [], [], { nowMs: NOW, ai: null });
  assert.equal(summary.added, 1, 'cross-channel same reference is a new transfer');
  const detected = await store.loadDetected();
  assert.equal(detected.length, 2);
  assert.ok(detected.some((d) => d.id === 'vodafonecash:012345678901'));
});

// X10-3 (P3): AI parser folds +20/0020 wallet phones, regex fallback did
// not — offline (AI unavailable) a Vodafone SMS written with +20 sender
// or wallet numbers never parsed.
await check('X10-3: Vodafone regex fallback folds +20/0020 phones', () => {
  const now = new Date('2026-12-18T12:00:00').getTime();
  const body = 'تم استلام مبلغ 300 جنيه من رقم +201000000001 المسجل بإسم أحمد محمد علي حسن على رقم محفظتك 00201000000002. تاريخ العملية: 14:42 26-12-18. رقم العملية: 012345678901';
  const parsed: any = parseVodafoneCashSms('VF-Cash', body, now);
  assert.equal(parsed.ok, true, `+20/0020 phones parse (got ${parsed.reason || 'ok'})`);
  assert.equal(parsed.transfer.senderPhone, '01000000001');
  assert.equal(parsed.transfer.walletNumber, '01000000002');
});

// X10-4 (P3): learned sender key used raw digits — same wallet sender
// seen as +2010… vs 010… produced two sender keys, so the learned
// sender→student link missed. Canonical key must stay the local form
// (existing learned mappings keep matching).
await check('X10-4: sender key folds +20/0020 to the local form', () => {
  const local = buildSenderKey('vodafonecash', 'ahmed', undefined, '01000000001');
  assert.equal(buildSenderKey('vodafonecash', 'ahmed', undefined, '+201000000001'), local);
  assert.equal(buildSenderKey('vodafonecash', 'ahmed', undefined, '00201000000001'), local);
  assert.equal(local, 'vodafonecash:01000000001', 'existing local keys unchanged');
});

// X10-5 (P3): J widened credential stripping to token/secret/password
// substrings; auth/cookie/session/*Key variants and credential values
// nested in arrays still leaked (key stripped, bare copy elsewhere not
// collected for redaction).
await check('X10-5: export stripping covers auth/cookie/session/key variants + array values', () => {
  const stripped: any = __stripCredentialKeysForTesting({
    authorization: 'authvalue123456',
    cookie: 'cookievalue1234',
    sessionId: 'sessionvalue123',
    authKey: 'authkeyvalue123',
    encryptionKey: 'enckeyvalue1234',
    signingKey: 'signkeyvalue123',
    accessKey: 'accesskeyvalue1',
    pinCode: 'pincodevalue123',
    otpCode: 'otpcodevalue123',
    tokensList: undefined,
    nested: { refreshTokens: ['arraysecret12345'], keep: 'visible' },
    note: 'authorization: authvalue123456 cookie=cookievalue1234 bearer: bearervalue1234 copy arraysecret12345 end',
    author: 'Herr Ahmed',
    keyboard: 'qwerty',
  });
  for (const k of ['authorization', 'cookie', 'sessionId', 'authKey', 'encryptionKey', 'signingKey', 'accessKey', 'pinCode', 'otpCode']) {
    assert.equal(stripped[k], undefined, `${k} stripped`);
  }
  assert.deepEqual(Object.keys(stripped.nested), ['keep']);
  for (const v of ['authvalue123456', 'cookievalue1234', 'bearervalue1234', 'arraysecret12345']) {
    assert.ok(!stripped.note.includes(v), `${v} redacted from free text`);
  }
  assert.equal(stripped.author, 'Herr Ahmed', 'author is not a credential');
  assert.equal(stripped.keyboard, 'qwerty', 'keyboard is not a credential');
});

// X10-6 (P3): VCF generation interpolated name/note/phone raw — a
// newline in an edited contact name (or note) injected extra vCard
// lines (e.g. a second TEL) into the exported file.
await check('X10-6: VCF fields are escaped (no line injection)', () => {
  const vcf = contactsSyncService.generateVcf([{
    displayName: 'Ahmed; Ali, Jr\nTEL;TYPE=CELL:01099999999',
    phoneNumber: '+201000000001',
    note: 'line1\nFN:Injected',
  }]);
  const lines = vcf.split('\r\n');
  assert.equal(lines.filter((l) => l.startsWith('TEL')).length, 1, 'exactly one TEL line');
  assert.equal(lines.filter((l) => l.startsWith('FN:')).length, 1, 'exactly one FN line');
  assert.ok(vcf.includes('Ahmed\\; Ali\\, Jr\\nTEL'), 'name escaped');
  assert.ok(vcf.includes('line1\\nFN:Injected'), 'note escaped');
});

// X10-7 (P3): batch-create native fallback re-ran createContact with the
// STALE pre-batch contact list — contacts the native batch had already
// inserted before throwing were blind-recreated as duplicates (the J
// P2-3 dedup defeated on the fallback path). Source pin: fallback must
// re-read the phone book (no stale existingContacts passed).
await check('X10-7: batch fallback dedups against a fresh phone-book read', () => {
  const src = read('src/services/contactsSyncService.ts');
  const at = src.indexOf('Fallback to loop if batch plugin call fails');
  assert.ok(at > 0, 'fallback exists');
  const slice = src.slice(at, at + 600);
  assert.ok(!slice.includes('{ existingContacts }'), 'fallback does not pass stale list');
  assert.ok(slice.includes('this.createContact(c)'), 'fallback re-reads via createContact default');
});

console.log(`review20Cross165X10: ${passed}/7 checks passed`);
