/**
 * Review12 server/security batch: problems 3, 7, 8, 9, 19, 20.
 * Run: NODE_ENV=test ./node_modules/.bin/tsx src/tests/review12Server.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import expressApp, {
  __gradeServerHomeworkResponsesForTesting,
  __setCheckAnswerAttemptCapForTesting,
  sanitizeWorkspaceRelayChunk
} from '../api/expressApp';
import { __queueTeacherCommandForTesting } from '../api/mcpServer';
import {
  InMemoryAdminFirestore,
  MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT,
  __getServerCacheSizesForTesting,
  getAuthoritativeAssignment,
  listAssignmentsByGroup,
  resetAdminFirestoreForTesting,
  saveAuthoritativeSubmission,
  setAdminFirestoreOverrideForTesting,
  setBoundedServerCacheEntry
} from '../server/firebaseAdmin';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const HW: any = {
  id: 'hw_r12',
  ownerUid: 'teacher_r12',
  targetQuestionCount: 40,
  // Review16 #12: claimed vocab stage must be listed — the legit-distinct
  // check below uses choice_2/article_quiz/mc_de_ar, so list them.
  questionTypes: ['grammar_exercise', 'missing_two_letters', 'choice_2', 'article_quiz', 'mc_de_ar', 'missing_letter'],
  setSnapshot: {
    id: 'set_r12',
    items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der' }],
    grammarContent: {
      exercises: [{ id: 'ex1', type: 'fill_blank', question: 'Ich ___ hier.', correctAnswer: 'bin' }]
    }
  }
};
const ROTATING_TYPES = [
  'grammar_exercise', 'article_quiz', 'missing_letter', 'missing_two_letters',
  'sentence_order', 'mc_de_ar', 'listen_choose', 'syllables', 'true_false', 'choice_2'
];

async function main(): Promise<void> {
  // ---- #3: one known answer + type/index rotation is ONE correct answer
  await check('#3 exercise type/index rotation dedupes to one', async () => {
    const resps = Array.from({ length: 40 }, (_, i) => ({
      questionId: `q${i}`,
      exerciseId: 'ex1',
      questionType: ROTATING_TYPES[i % ROTATING_TYPES.length],
      missingIndex: i,
      missingIndices: [i, i + 1],
      selectedAnswer: 'bin'
    }));
    const graded = await __gradeServerHomeworkResponsesForTesting(HW, resps, {
      requireKnownQuestion: true
    });
    assert.equal(graded.valid, true);
    assert.equal(graded.verifiedResponses.length, 1);
    assert.equal(graded.verifiedResponses[0].isCorrect, true);
  });

  await check('#3 missing_two index rotation with known word dedupes to one', async () => {
    const resps = Array.from({ length: 40 }, (_, i) => ({
      questionId: `m${i}`,
      itemId: 'it1',
      questionType: 'missing_two_letters',
      missingIndex: i,
      missingIndices: [i, i + 1],
      selectedAnswer: 'Hund'
    }));
    const graded = await __gradeServerHomeworkResponsesForTesting(HW, resps, {
      requireKnownQuestion: true
    });
    assert.equal(graded.verifiedResponses.length, 1);
    assert.equal(graded.verifiedResponses[0].isCorrect, true);
  });

  await check('#3 legit distinct answers/stages still count separately', async () => {
    const graded = await __gradeServerHomeworkResponsesForTesting(
      HW,
      [
        { questionId: 'a', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bin' },
        { questionId: 'b', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bist' },
        { questionId: 'c', itemId: 'it1', questionType: 'choice_2', selectedAnswer: 'der Hund' },
        { questionId: 'd', itemId: 'it1', questionType: 'article_quiz', selectedAnswer: 'der' },
        { questionId: 'e', itemId: 'it1', questionType: 'mc_de_ar', selectedAnswer: 'كلب' }
      ],
      { requireKnownQuestion: true }
    );
    assert.equal(graded.verifiedResponses.length, 5);
    assert.equal(graded.verifiedResponses.filter((r: any) => r.isCorrect).length, 4);
  });

  await check('#3 unverified cap cannot be reset by inventing type strings', async () => {
    const hwNoKey: any = {
      ...HW,
      questionTypes: ['grammar_exercise'],
      setSnapshot: {
        id: 'set_r12b',
        items: [],
        grammarContent: { exercises: [{ id: 'ex9', type: 'fill_blank', question: '___' }] }
      }
    };
    const resps = Array.from({ length: 40 }, (_, i) => ({
      questionId: `u${i}`,
      exerciseId: 'ex9',
      questionType: `missing_${i}`,
      missingIndex: i,
      selectedAnswer: `guess${i}`,
      isCorrect: true
    }));
    const graded = await __gradeServerHomeworkResponsesForTesting(hwNoKey, resps, {
      requireKnownQuestion: true
    });
    assert.equal(
      graded.verifiedResponses.filter((r: any) => r.isCorrect).length,
      0,
      'unlisted missing category gets zero unverified credit however the type is spelled'
    );
  });

  // ---- #8: relay chunk allowlist
  await check('#8 sanitizeWorkspaceRelayChunk strips uncounted extra fields', () => {
    const clean = sanitizeWorkspaceRelayChunk({
      id: 'c1', categoryKey: 'cat', chunkIndex: 0, totalChunks: 1,
      updatedAtMs: 1, updatedAtIso: '2026-12-16T00:00:00.000Z', deviceId: 'd1',
      payloadChunk: 'x', ownerUid: 'u1', ownerEmail: 'a@b.c',
      evil: 'y'.repeat(1024 * 1024), nested: { big: 'z'.repeat(1024) }
    });
    assert.ok(clean);
    assert.deepEqual(Object.keys(clean!).sort(), [
      'categoryKey', 'chunkIndex', 'deviceId', 'id', 'ownerEmail', 'ownerUid',
      'payloadChunk', 'totalChunks', 'updatedAtIso', 'updatedAtMs'
    ]);
    assert.ok(Buffer.byteLength(JSON.stringify(clean), 'utf8') < 1000);
    assert.equal(sanitizeWorkspaceRelayChunk(null), null);
    assert.equal(sanitizeWorkspaceRelayChunk([1, 2]), null);
    const src = read('src/api/expressApp.ts');
    assert.match(src, /const cleanChunk = sanitizeWorkspaceRelayChunk\(chunk\)/);
    assert.match(src, /bytes: Buffer\.byteLength\(JSON\.stringify\(cleanChunk\), 'utf8'\)/);
    assert.doesNotMatch(src, /bytes: Buffer\.byteLength\(String\(chunk\.payloadChunk/);
  });

  // ---- #20: bounded caches (unit)
  await check('#20 setBoundedServerCacheEntry sweeps expired, evicts oldest, refreshes recency', () => {
    const cache = new Map<string, { cachedAtMs: number }>();
    const now = 100000;
    setBoundedServerCacheEntry(cache, 'old-expired', { cachedAtMs: now - 10000 }, 1000, 3, now);
    setBoundedServerCacheEntry(cache, 'a', { cachedAtMs: now }, 1000, 3, now);
    setBoundedServerCacheEntry(cache, 'b', { cachedAtMs: now }, 1000, 3, now);
    assert.equal(cache.has('old-expired'), false, 'expired swept on insert');
    setBoundedServerCacheEntry(cache, 'a', { cachedAtMs: now }, 1000, 3, now); // refresh a
    setBoundedServerCacheEntry(cache, 'c', { cachedAtMs: now }, 1000, 3, now);
    setBoundedServerCacheEntry(cache, 'd', { cachedAtMs: now }, 1000, 3, now);
    assert.equal(cache.size, 3, 'size cap holds');
    assert.equal(cache.has('b'), false, 'oldest evicted');
    assert.equal(cache.has('a'), true, 'refreshed entry survives');
    const src = read('src/server/firebaseAdmin.ts');
    assert.doesNotMatch(src, /server(PublishedSet|AssignmentLookup|GroupAssignments)Cache\.set\(/,
      'every cache insert site goes through the bounded helper');
  });

  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    // ---- #7: per-question probe cap cannot be rotated away
    await check('#7 exercise probe type/index rotation hits the per-question cap', async () => {
      __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
      await (db as any).collection('homework_assignments').doc('hw_r12').set({
        ...HW, isActive: true, status: 'active', audienceMode: 'open',
        createdAt: new Date().toISOString()
      });
      let ok = 0;
      let blocked = 0;
      for (let i = 0; i < 40; i += 1) {
        const res = await fetch(`${baseUrl}/api/homework/check-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentId: 'hw_r12', exerciseId: 'ex1', questionId: `p${i}`,
            questionType: ROTATING_TYPES[i % ROTATING_TYPES.length],
            missingIndex: i, missingIndices: [i], selectedAnswer: `guess${i}`
          })
        });
        if (res.status === 200) ok += 1;
        else if (res.status === 429) blocked += 1;
        else assert.fail(`unexpected probe status ${res.status}`);
      }
      assert.equal(ok, 3, 'only the per-question cap worth of probes is graded');
      assert.equal(blocked, 37);
    });

    await check('#7 item missing-index rotation hits the per-question cap', async () => {
      __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
      let ok = 0;
      let blocked = 0;
      for (let i = 0; i < 12; i += 1) {
        const res = await fetch(`${baseUrl}/api/homework/check-answer`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            assignmentId: 'hw_r12', itemId: 'it1', questionId: `mp${i}`,
            questionType: i % 2 === 0 ? 'missing_letter' : 'missing_two_letters',
            missingIndex: i % 4, missingIndices: [i, i + 1], selectedAnswer: `guess${i}`
          })
        });
        // missing_letter and missing_two/german are two buckets max:
        // at most 2x the per-question cap can be graded.
        if (res.status === 200) ok += 1;
        else if (res.status === 429) blocked += 1;
        else assert.fail(`unexpected probe status ${res.status}`);
      }
      assert.ok(ok <= 6, `rotation graded ${ok} probes, expected <= 6`);
      assert.ok(blocked >= 6);
    });

    // ---- #9: completed cap per open assignment
    await check('#9 open assignment completed cap blocks rotating identities', async () => {
      const cap = MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT;
      const subs = db.getSubmissionsMap();
      for (let i = 0; i < cap; i += 1) {
        subs.set(`seed_open_${i}`, {
          id: `seed_open_${i}`, ownerUid: 'teacher_r12', assignmentId: 'hw_open_cap',
          status: 'completed', participantId: `p${i}`, studentName: `S${i}`,
          attemptNumber: 1, responses: [], completedAt: new Date().toISOString()
        });
      }
      const parent: any = {
        id: 'hw_open_cap', ownerUid: 'teacher_r12', audienceMode: 'open', isActive: true
      };
      await assert.rejects(
        saveAuthoritativeSubmission(
          {
            id: 'sub_rotated_new', assignmentId: 'hw_open_cap', participantId: 'brand_new_pid',
            studentName: 'Brand New', status: 'completed',
            completedAt: new Date().toISOString(), attemptNumber: 1, responses: []
          },
          parent
        ),
        (err: any) => err?.code === 'COMPLETED_LIMIT_REACHED' && err?.status === 429
      );
      assert.equal(subs.has('sub_rotated_new'), false, 'nothing stored past the cap');
    });

    await check('#9 under-cap open completion saves; status omitted is stored explicit', async () => {
      const parent: any = {
        id: 'hw_open_small', ownerUid: 'teacher_r12', audienceMode: 'open', isActive: true
      };
      const result = await saveAuthoritativeSubmission(
        {
          id: 'sub_no_status', assignmentId: 'hw_open_small', participantId: 'p1',
          studentName: 'Kid', completedAt: new Date().toISOString(),
          attemptNumber: 1, responses: []
        },
        parent
      );
      assert.equal(result.submission.status, 'completed');
      assert.equal(db.getSubmissionsMap().get('sub_no_status')?.status, 'completed');
    });

    await check('#9 group assignment is roster-bounded, not open-capped', async () => {
      const cap = MAX_COMPLETED_SUBMISSIONS_PER_OPEN_ASSIGNMENT;
      const subs = db.getSubmissionsMap();
      for (let i = 0; i < cap; i += 1) {
        subs.set(`seed_group_${i}`, {
          id: `seed_group_${i}`, ownerUid: 'teacher_r12', assignmentId: 'hw_group_cap',
          status: 'completed', studentId: `gs${i}`, studentName: `G${i}`,
          attemptNumber: 1, responses: [], completedAt: new Date().toISOString()
        });
      }
      const parent: any = {
        id: 'hw_group_cap', ownerUid: 'teacher_r12', audienceMode: 'group', isActive: true
      };
      const result = await saveAuthoritativeSubmission(
        {
          id: 'sub_group_new', assignmentId: 'hw_group_cap', studentId: 'gs_new',
          studentName: 'G New', status: 'completed',
          completedAt: new Date().toISOString(), attemptNumber: 1, responses: []
        },
        parent
      );
      assert.equal(result.submission.id, 'sub_group_new');
    });

    // ---- #19: MCP pending cap + expired cleanup
    await check('#19 expired pending commands neither block nor accumulate', async () => {
      process.env.MCP_TEACHER_UID = 'teacher_r12';
      const commands = db.getTeacherCommandsMap();
      commands.clear();
      const past = new Date(Date.now() - 60 * 1000).toISOString();
      for (let i = 0; i < 50; i += 1) {
        commands.set(`cmd_expired_${i}`, {
          id: `cmd_expired_${i}`, ownerUid: 'teacher_r12', status: 'pending',
          type: 'record_payment', payload: {}, createdAt: past, expiresAt: past,
          createdBy: 'muse', idempotencyKey: `k${i}`
        });
      }
      const result: any = await __queueTeacherCommandForTesting('muse', 'record_payment', {
        studentId: 's1', amount: 100
      });
      assert.notEqual(result.isError, true, result.content?.[0]?.text);
      assert.equal(commands.size, 51, 'expired docs do not block; new command queued');
      // Duplicate of the still-pending command dedupes.
      const dup: any = await __queueTeacherCommandForTesting('muse', 'record_payment', {
        studentId: 's1', amount: 100
      });
      assert.match(dup.content[0].text, /duplicate/);
      assert.equal(commands.size, 51);
      // A full scan window of expired docs is cleaned in batches so
      // total pending docs stay bounded even if the app never opens.
      commands.clear();
      for (let i = 0; i < 200; i += 1) {
        commands.set(`cmd_expired_big_${i}`, {
          id: `cmd_expired_big_${i}`, ownerUid: 'teacher_r12', status: 'pending',
          type: 'record_payment', payload: {}, createdAt: past, expiresAt: past,
          createdBy: 'muse', idempotencyKey: `kb${i}`
        });
      }
      const cleanup: any = await __queueTeacherCommandForTesting('muse', 'record_payment', {
        studentId: 's3', amount: 10
      });
      assert.equal(cleanup.isError, true);
      assert.match(cleanup.content[0].text, /cleaned up/);
      assert.equal(commands.size, 0, 'expired batch deleted');
      const retry: any = await __queueTeacherCommandForTesting('muse', 'record_payment', {
        studentId: 's3', amount: 10
      });
      assert.notEqual(retry.isError, true, retry.content?.[0]?.text);
      assert.equal(commands.size, 1);
    });

    await check('#19 unexpired pending cap still blocks at 50', async () => {
      const commands = db.getTeacherCommandsMap();
      commands.clear();
      const future = new Date(Date.now() + 60 * 60 * 1000).toISOString();
      for (let i = 0; i < 50; i += 1) {
        commands.set(`cmd_live_${i}`, {
          id: `cmd_live_${i}`, ownerUid: 'teacher_r12', status: 'pending',
          type: 'record_payment', payload: {}, createdAt: new Date().toISOString(),
          expiresAt: future, createdBy: 'muse', idempotencyKey: `k${i}`
        });
      }
      const result: any = await __queueTeacherCommandForTesting('muse', 'record_payment', {
        studentId: 's2', amount: 50
      });
      assert.equal(result.isError, true);
      assert.match(result.content[0].text, /already 50 commands waiting/);
      assert.equal(commands.size, 50, 'nothing queued past the cap');
      const src = read('src/api/mcpServer.ts');
      assert.match(src, /db\.runTransaction\(async \(t: any\) => \{/,
        'cap check + create are one transaction (concurrency race)');
      delete process.env.MCP_TEACHER_UID;
    });

    // ---- #20: cache caps hold through real insert sites
    await check('#20 assignment + group caches stay bounded through real reads', async () => {
      for (let i = 0; i < 205; i += 1) {
        await (db as any).collection('homework_assignments').doc(`hw_cache_${i}`).set({
          id: `hw_cache_${i}`, ownerUid: 'teacher_r12', title: `HW ${i}`,
          isActive: true, status: 'active', audienceMode: 'open',
          createdAt: new Date().toISOString()
        });
        await getAuthoritativeAssignment(`hw_cache_${i}`);
      }
      assert.ok(
        __getServerCacheSizesForTesting().assignments <= 200,
        `assignment cache size ${__getServerCacheSizesForTesting().assignments} exceeds cap`
      );
      for (let i = 0; i < 105; i += 1) {
        await listAssignmentsByGroup('teacher_r12', `group_cache_${i}`);
      }
      assert.ok(
        __getServerCacheSizesForTesting().groupAssignments <= 100,
        `group cache size ${__getServerCacheSizesForTesting().groupAssignments} exceeds cap`
      );
    });
  } finally {
    server.close();
    resetAdminFirestoreForTesting();
  }

  console.log(`\n${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
