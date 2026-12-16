/**
 * Audit fixes — Top 20 items 4, 5 and 19 (2026-11-29).
 *  - Item 4 (P0-4 / BUG-04 / V1): the SERVER writer of the public short-link
 *    document must sanitize exactly like the client writer — no answer key.
 *  - Item 5 (P0-5 / BUG-05 + BUG-06): parentPortal reachable on desktop
 *    (ALL_NAV_IDS) with a real header title instead of the raw id.
 *  - Item 19 (P1-15 / V4 / V3): security headers in vercel.json + rate
 *    limiter trusts only the real proxy (last X-Forwarded-For entry via
 *    req.ip), so a spoofed first XFF entry cannot buy a fresh bucket.
 *
 * Run: npx tsx src/tests/auditSecurityNavFixes.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
process.env.TRUST_PROXY = '1'; // R14-30: simulate the Vercel proxy hop before app creation
const { default: expressApp } = await import('../api/expressApp');
import {
  InMemoryAdminFirestore,
  setAdminFirestoreOverrideForTesting,
  resetAdminFirestoreForTesting,
  saveAuthoritativeAssignment
} from '../server/firebaseAdmin';
import { sanitizeShortLinkAssignmentSnapshot } from '../shared/firebaseCloudSync';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

const ANSWER_KEY_STRINGS = [
  '"correctAnswer"',
  '"acceptedAnswers"',
  '"explanation"',
  '"explanationAr"',
  '"explanationDe"',
  '"explanationEn"',
  '"teacherNotes"',
  '"answerKey"',
  '"shareToken"',
  '"ownerEmail"',
  '"uploadedImagesBase64"',
  '"rawImages"'
];

function collectKeysDeep(value: any, out = new Set<string>()): Set<string> {
  if (Array.isArray(value)) {
    for (const item of value) collectKeysDeep(item, out);
  } else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      out.add(key);
      collectKeysDeep(child, out);
    }
  }
  return out;
}

async function testServerShortLinkHasNoAnswerKey(): Promise<void> {
  console.log('--- [ITEM 4] server-encoded short-link document has no answer key ---');
  const memoryDb = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(memoryDb);

  const assignment: any = {
    id: 'hw_audit_fix_04',
    shortId: 'AbC1234',
    title: 'Audit fix 4 test',
    createdAt: new Date().toISOString(),
    isActive: true,
    status: 'active',
    shareToken: 'test-share-token-must-never-leak',
    ownerEmail: 'teacher@example.com',
    ownerUid: 'teacher_A',
    groupId: 'grp_audit',
    assignedStudents: [
      { id: 'stu_1', name: 'Judy', code: 'SECRET-CODE', phone: '+201000000000', groupId: 'grp_audit' },
      { id: 'stu_2', name: 'Kinda', groupId: 'grp_audit' }
    ],
    verbSnapshot: [{ infinitive: 'spielen', praesens: { ich: 'spiele' } }],
    setSnapshot: {
      id: 'set_audit',
      ownerEmail: 'teacher@example.com',
      customExercises: [
        {
          id: 'ex_vocab',
          type: 'vocab',
          german: 'Haus',
          correctAnswer: 'house',
          acceptedAnswers: ['house', 'home'],
          explanation: 'Das Haus ist groß.',
          explanationAr: 'البيت كبير.',
          explanationDe: 'Das Haus ist groß.',
          explanationEn: 'The house is big.',
          teacherNotes: 'Weak student — drill this.',
          answerKey: 'house'
        },
        {
          id: 'ex_order',
          type: 'sentence_ordering',
          tokens: ['Ich', 'spiele', 'Fußball'],
          correctAnswer: 'Ich spiele Fußball',
          teacherNotes: 'Ordering answer must not leak either.'
        }
      ],
      grammarContent: {
        topic: 'Präsens',
        uploadedImagesBase64: ['data:image/png;base64,SECRET'],
        rawImages: ['raw-image-bytes'],
        exercises: [
          {
            id: 'ex_grammar',
            type: 'grammar',
            prompt: 'Konjugiere spielen (ich)',
            correctAnswer: 'spiele',
            acceptedAnswers: ['spiele'],
            explanation: 'Präsens ich-Form.',
            teacherNotes: 'Grammar key must not leak either.'
          }
        ]
      }
    }
  };

  await saveAuthoritativeAssignment(assignment, 'teacher_A');

  const shortDoc = memoryDb.getShortLinksMap().get('AbC1234');
  assert.ok(shortDoc, 'short-link document must exist after server save');
  assert.equal(typeof shortDoc.payloadJson, 'string', 'short-link document must carry payloadJson');
  const publicPayload = JSON.parse(shortDoc.payloadJson);

  // 1. No answer-key (or secret) key anywhere in the public payload.
  const payloadKeys = collectKeysDeep(publicPayload);
  for (const forbidden of ['correctAnswer', 'acceptedAnswers', 'explanation', 'explanationAr', 'explanationDe', 'explanationEn', 'teacherNotes', 'answerKey', 'shareToken', 'ownerEmail', 'uploadedImagesBase64', 'rawImages']) {
    assert.ok(!payloadKeys.has(forbidden), `public short-link payload must not contain key "${forbidden}"`);
  }
  for (const needle of ANSWER_KEY_STRINGS) {
    assert.ok(!shortDoc.payloadJson.includes(needle), `public payloadJson string must not contain ${needle}`);
  }

  // 2. Assigned students reduced to { id, name, groupId } — no codes/phones.
  assert.ok(Array.isArray(publicPayload.assignedStudents), 'assignedStudents must survive in reduced form');
  assert.deepEqual(
    publicPayload.assignedStudents.map((st: any) => Object.keys(st).sort()),
    [['groupId', 'id', 'name'], ['groupId', 'id', 'name']],
    'assignedStudents entries must carry only id/name/groupId'
  );
  assert.ok(!shortDoc.payloadJson.includes('SECRET-CODE'), 'student code must not leak');
  assert.ok(!shortDoc.payloadJson.includes('+201000000000'), 'student phone must not leak');

  // 3. Question content survives (the player needs it): words, prompts, tokens.
  assert.equal(publicPayload.setSnapshot.customExercises[0].german, 'Haus');
  assert.equal(publicPayload.setSnapshot.grammarContent.exercises[0].prompt, 'Konjugiere spielen (ich)');
  const orderTokens = publicPayload.setSnapshot.customExercises[1].tokens;
  assert.deepEqual([...orderTokens].sort(), ['Fußball', 'Ich', 'spiele'], 'sentence-ordering tokens must survive as a scrambled set');

  // 4. Server writer == client writer (one source of truth): same sanitizer
  //    applied to the same input must produce the same setSnapshot/students.
  const clientSanitized = sanitizeShortLinkAssignmentSnapshot({ ...assignment, isActive: true }, 'teacher_A');
  assert.deepEqual(publicPayload.setSnapshot, JSON.parse(JSON.stringify(clientSanitized.setSnapshot)), 'server setSnapshot must equal client-sanitized setSnapshot');
  assert.deepEqual(publicPayload.assignedStudents, JSON.parse(JSON.stringify(clientSanitized.assignedStudents)), 'server assignedStudents must equal client-sanitized assignedStudents');

  // 5. The OWNER-ONLY assignment document still keeps the full answer key
  //    (server-side grading reads it from there) — we sanitized the public
  //    copy, not the authoritative one.
  const ownerDoc = memoryDb.getAssignmentsMap().get('hw_audit_fix_04');
  assert.ok(ownerDoc, 'owner assignment document must exist');
  const ownerPayload = JSON.parse(ownerDoc.payloadJson);
  assert.equal(ownerPayload.setSnapshot.customExercises[0].correctAnswer, 'house', 'owner doc must keep correctAnswer for server grading');
  assert.equal(ownerPayload.setSnapshot.grammarContent.exercises[0].correctAnswer, 'spiele');
  assert.equal(ownerPayload.shareToken, 'test-share-token-must-never-leak', 'owner doc must keep shareToken');

  console.log('✓ [ITEM 4] server short-link payload: no answer key, reduced students, question content intact, owner doc untouched');
}

function testDesktopNavContainsParentPortal(): void {
  console.log('--- [ITEM 5] parentPortal in desktop nav + real header titles ---');
  const sidebarSrc = readFileSync(join(repoRoot, 'src', 'components', 'desktop', 'DesktopSidebar.tsx'), 'utf8');
  const headerSrc = readFileSync(join(repoRoot, 'src', 'components', 'Header.tsx'), 'utf8');
  const topBarSrc = readFileSync(join(repoRoot, 'src', 'components', 'desktop', 'DesktopTopBar.tsx'), 'utf8');

  const navIdsMatch = sidebarSrc.match(/const ALL_NAV_IDS = \[([\s\S]*?)\];/);
  assert.ok(navIdsMatch, 'ALL_NAV_IDS must be declared in DesktopSidebar.tsx');
  const navIds = [...navIdsMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(navIds.includes('parentPortal'), `ALL_NAV_IDS must contain parentPortal (got: ${navIds.join(', ')})`);
  assert.ok(navIds.indexOf('parentPortal') > navIds.indexOf('students'), 'parentPortal must sit after students in ALL_NAV_IDS');
  assert.ok(/parentPortal:\s*\{[^}]*label:\s*_t\('بوابة أولياء الأمور'/.test(sidebarSrc), 'navItemMap must still define the parentPortal label');

  assert.ok(/activeTab === 'parentPortal'\s*\?\s*_t\('بوابة أولياء الأمور'/.test(headerSrc), 'Header.tsx must have a parentPortal title branch (not the raw id fallback)');

  for (const tab of ['parentPortal', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings']) {
    assert.ok(topBarSrc.includes(`case '${tab}':`), `DesktopTopBar getTabTitle must have a case for '${tab}'`);
  }
  assert.ok(!/default:\s*return 'Glück Cockpit'/.test(topBarSrc) || topBarSrc.includes("case 'parentPortal':"), 'DesktopTopBar must not fall back to generic title for parentPortal');

  console.log('✓ [ITEM 5] ALL_NAV_IDS contains parentPortal; Header + DesktopTopBar title branches present');
}

function testVercelSecurityHeaders(): void {
  console.log('--- [ITEM 19a] security headers in vercel.json ---');
  const vercelJson = JSON.parse(readFileSync(join(repoRoot, 'vercel.json'), 'utf8'));
  assert.ok(Array.isArray(vercelJson.headers) && vercelJson.headers.length > 0, 'vercel.json must define headers');
  const allHeaders = vercelJson.headers.flatMap((entry: any) => entry.headers || []);
  const byKey = new Map(allHeaders.map((h: any) => [h.key, h.value]));
  const csp = String(byKey.get('Content-Security-Policy') || '');
  assert.ok(csp.includes("default-src 'self'"), 'CSP must start from default-src self');
  assert.ok(csp.includes('https://firestore.googleapis.com'), 'CSP connect-src must allow Firestore');
  assert.ok(csp.includes('https://fonts.googleapis.com'), 'CSP style-src must allow Google Fonts');
  assert.ok(csp.includes("frame-ancestors 'self'"), 'CSP must forbid cross-origin framing');
  assert.equal(byKey.get('X-Frame-Options'), 'SAMEORIGIN', 'X-Frame-Options must be SAMEORIGIN');
  assert.ok(String(byKey.get('Strict-Transport-Security') || '').startsWith('max-age=63072000'), 'HSTS must be present');
  assert.equal(byKey.get('X-Content-Type-Options'), 'nosniff', 'X-Content-Type-Options must be nosniff');
  assert.ok(byKey.get('Referrer-Policy'), 'Referrer-Policy must be present');
  console.log('✓ [ITEM 19a] vercel.json carries CSP + X-Frame-Options + HSTS + nosniff + Referrer-Policy');
}

async function testRateLimiterIgnoresSpoofedFirstXff(): Promise<void> {
  console.log('--- [ITEM 19b] rate limiter trusts only the real (last) XFF entry ---');
  const server = expressApp.listen(0);
  const address = server.address() as any;
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    const resolve = (xff?: string) =>
      fetch(`${baseUrl}/api/parent/resolve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(xff ? { 'X-Forwarded-For': xff } : {})
        },
        body: JSON.stringify({ token: 'QWERTYUPASDF' })
      }).then((r) => r.status);

    // 60 requests from "spoofed-first, real-last" share ONE bucket (limit 60/min).
    for (let i = 0; i < 60; i++) {
      const status = await resolve('203.0.113.1, 198.51.100.7');
      assert.equal(status, 404, `request ${i + 1} with spoofed first XFF must be allowed (unknown token -> 404), got ${status}`);
    }
    // 61st request with a DIFFERENT spoofed first entry but the SAME real
    // last entry must still hit the same bucket -> 429. (Before the fix the
    // first entry keyed the bucket, so rotating it bought a fresh bucket.)
    assert.equal(await resolve('203.0.113.99, 198.51.100.7'), 429, 'rotating the spoofed first XFF entry must NOT buy a fresh bucket');
    assert.equal(await resolve('203.0.113.55, 198.51.100.7'), 429, 'another rotated first entry must still be limited');
    // A different REAL (last) entry is a different client -> allowed.
    assert.equal(await resolve('203.0.113.1, 198.51.100.8'), 404, 'a different last XFF entry must be a separate bucket');
    // No XFF at all (socket IP bucket) -> allowed.
    assert.equal(await resolve(), 404, 'requests without XFF must still be allowed');
    console.log('✓ [ITEM 19b] spoofed first XFF entry no longer resets the parent-portal bucket');
  } finally {
    server.close();
  }
}

async function run(): Promise<void> {
  const previousNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'test';
  try {
    await testServerShortLinkHasNoAnswerKey();
    testDesktopNavContainsParentPortal();
    testVercelSecurityHeaders();
    await testRateLimiterIgnoresSpoofedFirstXff();
    process.stdout.write('✓ auditSecurityNavFixes: all checks passed (items 4, 5, 19)\n');
  } finally {
    resetAdminFirestoreForTesting();
    if (previousNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousNodeEnv;
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
