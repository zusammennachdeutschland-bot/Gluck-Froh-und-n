/**
 * Review13 server/security/MCP batch: problems 9-15, 35-45.
 * Run: NODE_ENV=test ./node_modules/.bin/tsx src/tests/review13Server.test.ts
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import expressApp, {
  __gradeServerHomeworkResponsesForTesting,
  __setCheckAnswerAttemptCapForTesting,
  clampClientTimestamp,
  clientErrorMessage,
  pickClientSubmissionFields,
  sanitizeHomeworkResponse
} from '../api/expressApp';
import { redactPendingCommandDetails } from '../api/mcpServer';
import { buildTeacherCommandDetailLines } from '../components/TeacherCommandConfirmModal';
import {
  InMemoryAdminFirestore,
  __resetDuplicateConflictThrottleForTesting,
  recordDuplicateAttemptConflict,
  setAdminFirestoreOverrideForTesting
} from '../server/firebaseAdmin';
import { writeFileAtomicSync } from '../server/grainServerProxy';
import { TeacherCommandInbox } from '../services/teacherCommandListener';
import {
  findDenylistHitInText,
  validateLearningSetInput,
  validateSetWordsInput
} from '../services/teacherCommandExecutors';
import { isValidMeetingLink, validateTeacherCommand } from '../shared/teacherCommands';

const read = (p: string) => readFileSync(p, 'utf8');
let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const future = () => new Date(Date.now() + 60 * 60 * 1000).toISOString();
const past = () => new Date(Date.now() - 60 * 1000).toISOString();
function cmd(type: string, payload: any): any {
  return {
    id: 'cmd_r13', type, payload, status: 'pending',
    ownerUid: 'teacher_r13', createdBy: 'muse',
    createdAt: past(), expiresAt: future()
  };
}

const VOCAB_HW: any = {
  id: 'hw_r13_vocab', ownerUid: 'teacher_r13', targetQuestionCount: 20,
  questionTypes: ['choice_2', 'full_word'],
  setSnapshot: {
    id: 'set_r13',
    items: [{ id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der' }],
    grammarContent: { exercises: [{ id: 'ex1', question: 'Ich ___ hier.', correctAnswer: 'bin' }] }
  }
};

async function main(): Promise<void> {
  // ---- #9 meeting-link validation + card shows destination/performance
  await check('#9 zoom/meet links must be https on the platform host', () => {
    assert.equal(isValidMeetingLink('https://us02web.zoom.us/j/123?pwd=x', 'zoom'), true);
    assert.equal(isValidMeetingLink('https://zoom.us.evil.com/j/123', 'zoom'), false);
    assert.equal(isValidMeetingLink('http://zoom.us/j/123', 'zoom'), false);
    assert.equal(isValidMeetingLink('https://meet.google.com/abc-defg-hij', 'meet'), true);
    assert.equal(isValidMeetingLink('https://meet.google.com.evil.com/x', 'meet'), false);
    assert.equal(isValidMeetingLink('click here', 'zoom'), false);
    assert.equal(isValidMeetingLink('', 'zoom'), true, 'empty clears the link');
    assert.equal(validateTeacherCommand(cmd('edit_group', { groupId: 'g1', zoomLink: 'https://evil.example/x' })).ok, false);
    assert.equal(validateTeacherCommand(cmd('edit_group', { groupId: 'g1', zoomLink: 'https://zoom.us/j/1' })).ok, true);
    assert.equal(validateTeacherCommand(cmd('complete_lesson', {
      lessonId: 'l1', attendance: { s1: 'present' }, recordingLink: 'javascript:alert(1)'
    })).ok, false);
  });

  await check('#9 card shows full link destination, performance, untruncated text', () => {
    const longNote = 'x'.repeat(200);
    const lines = buildTeacherCommandDetailLines(
      cmd('edit_group', { groupId: 'g1', zoomLink: 'https://zoom.us/j/999?pwd=secret' }),
      { students: [], groups: [{ id: 'g1', name: 'G', zoomLink: 'https://zoom.us/j/111' }], lessons: [], payments: [] } as any
    );
    assert.ok(lines.some((l) => l.value.includes('https://zoom.us/j/999?pwd=secret')), 'destination visible');
    const lessonLines = buildTeacherCommandDetailLines(
      cmd('complete_lesson', {
        lessonId: 'l1', attendance: { s1: 'present' }, taught: longNote,
        performance: { s1: { level: 'excellent' } }
      }),
      {
        students: [{ id: 's1', name: 'Kid', groupId: 'g1' }],
        groups: [], lessons: [{ id: 'l1', groupId: 'g1', date: '2026-12-16', time: '10:00' }], payments: []
      } as any
    );
    assert.ok(lessonLines.some((l) => l.value.includes('ممتاز')), 'performance level shown');
    assert.ok(lessonLines.some((l) => l.value === longNote), 'taught text not truncated at 60');
  });

  // ---- #15 payload caps + scrollable card + MCP schema caps
  await check('#15 oversize payload rejected; card scrolls; schemas capped', () => {
    const big = cmd('update_student', { studentId: 's1', notes: 'x'.repeat(100 * 1024) });
    assert.equal(validateTeacherCommand(big).reason, 'payload_too_large');
    const modal = read('src/components/TeacherCommandConfirmModal.tsx');
    assert.match(modal, /max-h-\[88dvh\][^"]*flex flex-col/);
    assert.match(modal, /overflow-y-auto min-h-0/);
    const mcp = read('src/api/mcpServer.ts');
    assert.ok(!/notes: z\.string\(\)\.optional/.test(mcp), 'no unbounded notes schema');
    assert.match(mcp, /notes: z\.string\(\)\.max\(2000\)\.optional/);
    assert.match(mcp, /taught: z\.string\(\)\.max\(2000\)\.optional/);
  });

  // ---- #10 atomic claim: second device cannot execute
  await check('#10 claim loser does not execute', async () => {
    let executed = 0;
    let claimedByOther = true;
    const store: any = {
      subscribe: (fn: any) => { fn([cmd('record_payment', { studentId: 's1', amount: 10 })]); return () => {}; },
      updateStatus: async () => {},
      getCommand: async () => cmd('record_payment', { studentId: 's1', amount: 10 }),
      claimCommand: async () => (claimedByOther ? null : cmd('record_payment', { studentId: 's1', amount: 10 }))
    };
    const inbox = new TeacherCommandInbox({} as any, {
      store,
      executor: async () => { executed += 1; return { ok: true, message: 'done' }; },
      decidedStore: { load: () => ({}), save: () => {} }
    });
    inbox.start();
    await new Promise((r) => setTimeout(r, 10));
    await inbox.approve();
    assert.equal(executed, 0, 'claim loser must not execute');
    claimedByOther = false;
    const inbox2 = new TeacherCommandInbox({} as any, {
      store: { ...store, subscribe: (fn: any) => { fn([cmd('record_payment', { studentId: 's1', amount: 10 })]); return () => {}; } },
      executor: async () => { executed += 1; return { ok: true, message: 'done' }; },
      decidedStore: { load: () => ({}), save: () => {} }
    });
    inbox2.start();
    await new Promise((r) => setTimeout(r, 10));
    await inbox2.approve();
    assert.equal(executed, 1, 'claim winner executes once');
    const rules = read('firestore.rules');
    assert.match(rules, /existingData\.status == 'claimed'/, 'rules allow claimed -> terminal');
  });

  // ---- #11 unassigned question types do not count
  await check('#11 verb/grammar answers rejected in vocab-only homework', async () => {
    const verb = await __gradeServerHomeworkResponsesForTesting(VOCAB_HW, [{
      questionId: 'v1', questionType: 'verb_conjugation', isVerbQuestion: true,
      infinitive: 'sein', subject: 'ich', selectedAnswer: 'bin'
    }], { requireKnownQuestion: true });
    assert.equal(verb.valid, false, 'verb conjugation not assigned');
    const grammar = await __gradeServerHomeworkResponsesForTesting(VOCAB_HW, [{
      questionId: 'g1', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bin'
    }], { requireKnownQuestion: true });
    assert.equal(grammar.valid, false, 'grammar exercise not assigned');
    const vocab = await __gradeServerHomeworkResponsesForTesting(VOCAB_HW, [{
      questionId: 'a1', itemId: 'it1', questionType: 'choice_2', selectedAnswer: 'der Hund'
    }], { requireKnownQuestion: true });
    assert.equal(vocab.valid, true);
    assert.equal(vocab.verifiedResponses[0].isCorrect, true);
  });

  await check('#11 declared per-type counts cap verified correct', async () => {
    const hw = {
      ...VOCAB_HW, questionTypes: ['choice_2', 'full_word'],
      questionTypeCounts: { choice_2: 1, full_word: 19 },
      setSnapshot: {
        id: 's', grammarContent: { exercises: [] },
        items: [1, 2, 3].map((i) => ({ id: `it${i}`, german: `Wort${i}`, arabic: 'x' }))
      }
    };
    const graded = await __gradeServerHomeworkResponsesForTesting(hw, [1, 2, 3].map((i) => ({
      questionId: `q${i}`, itemId: `it${i}`, questionType: 'choice_2', selectedAnswer: `Wort${i}`
    })), { requireKnownQuestion: true });
    assert.equal(graded.verifiedResponses.filter((r: any) => r.isCorrect).length, 1);
  });

  // ---- #42 selected-ID restriction fails closed
  await check('#42 selection matching nothing gradeable = nothing gradeable', async () => {
    const hw = { ...VOCAB_HW, selectedItemIds: ['does-not-exist'] };
    const graded = await __gradeServerHomeworkResponsesForTesting(hw, [{
      questionId: 'a1', itemId: 'it1', questionType: 'choice_2', selectedAnswer: 'der Hund'
    }], { requireKnownQuestion: true });
    assert.equal(graded.valid, false);
    const hwGrammar = {
      ...VOCAB_HW, questionTypes: ['grammar_exercise'], selectedGrammarExerciseIds: ['nope']
    };
    const graded2 = await __gradeServerHomeworkResponsesForTesting(hwGrammar, [{
      questionId: 'g1', exerciseId: 'ex1', questionType: 'grammar_exercise', selectedAnswer: 'bin'
    }], { requireKnownQuestion: true });
    assert.equal(graded2.valid, false);
  });

  // ---- #12/#13 allowlist + clamp
  await check('#12/#13 submission fields allowlisted, future completedAt clamped', () => {
    const picked = pickClientSubmissionFields({
      id: 'sub1', assignmentId: 'hw1', evil: 'x'.repeat(500000),
      assignmentFallback: { big: true }, completedAt: '2999-01-01T00:00:00.000Z',
      startedAt: '2999-01-01T00:00:00.000Z',
      gamification: { points: 5, evil: 'y'.repeat(100000) }
    }, false);
    assert.equal('evil' in picked, false);
    assert.equal('assignmentFallback' in picked, false);
    assert.ok(Date.parse(picked.completedAt) <= Date.now() + 5 * 60 * 1000 + 1000);
    assert.ok(Date.parse(picked.startedAt) <= Date.now() + 5 * 60 * 1000 + 1000);
    assert.equal(picked.gamification.points, 5);
    assert.equal('evil' in picked.gamification, false);
    const resp = sanitizeHomeworkResponse({ questionId: 'q', selectedAnswer: 'a', evil: 'z'.repeat(100000) });
    assert.equal('evil' in resp, false);
    assert.ok(Date.parse(clampClientTimestamp('2999-01-01T00:00:00.000Z')) < Date.parse('2100-01-01'));
    const src = read('src/api/expressApp.ts');
    assert.ok(!src.includes('...body,\n      // Review12 #9'), 'no body spread into stored submission');
  });

  // ---- #14 answer cap + body/rate order (static pins)
  await check('#14 answer cap; submissions off 25mb parser; limit before parse', async () => {
    const many = Array.from({ length: 1001 }, (_, i) => ({
      questionId: `q${i}`, itemId: 'it1', questionType: 'choice_2', selectedAnswer: `x${i}`
    }));
    const graded = await __gradeServerHomeworkResponsesForTesting(VOCAB_HW, many, { requireKnownQuestion: true });
    assert.equal(graded.valid, false);
    assert.equal(graded.status, 413);
    const src = read('src/api/expressApp.ts');
    const largeBlock = src.slice(src.indexOf('const LARGE_BODY_PATHS'), src.indexOf('const smallJsonParser'));
    assert.ok(!largeBlock.includes('/api/homework/submissions'), 'submissions not large-body');
    assert.ok(src.indexOf('checkHomeworkRateLimit(ip)') < src.indexOf('(large ? largeJsonParser'), 'rate limit before parse');
    assert.match(src, /exerciseById = new Map/, 'indexed exercise lookup');
    assert.match(src, /itemByWord = new Map/, 'indexed item lookup');
  });

  // ---- #35/#43/#44 zoom/grain
  await check('#35/#43/#44 zoom patch limited, atomic vault, disconnect revokes', () => {
    const zoom = read('src/server/zoomServerProxy.ts');
    const patch = zoom.slice(zoom.indexOf("app.patch('/api/zoom/meetings/:meetingId'"));
    assert.match(patch.slice(0, 600), /zoomRateLimited\(res, authResult\.uid, 'meetings-patch'\)/);
    assert.match(zoom, /revokeZoomSessionsForUser\(authResult\.uid\)/);
    assert.ok(!zoom.includes('fs.writeFileSync(filePath'), 'zoom vault atomic');
    const grain = read('src/server/grainServerProxy.ts');
    assert.ok(!grain.includes('fs.writeFileSync(filePath'), 'grain vault atomic');
    const dir = mkdtempSync(path.join(tmpdir(), 'vault-'));
    const file = path.join(dir, 'v.json');
    writeFileAtomicSync(file, '{"a":1}');
    writeFileAtomicSync(file, '{"a":2}');
    assert.equal(readFileSync(file, 'utf8'), '{"a":2}');
    assert.deepEqual(readdirSync(dir), ['v.json'], 'no tmp leftovers');
  });

  // ---- #36 workspace pagination/rate (static; route needs auth)
  await check('#36 workspace GET rate-limited + paginated', () => {
    const src = read('src/api/expressApp.ts');
    assert.match(src, /`get:\$\{authenticatedUid\}`/);
    assert.match(src, /nextCursor/);
  });

  // ---- #38/#39 firebaseAdmin
  await check('#38 duplicate conflict writes throttled; #39 bounded rescan', async () => {
    const db = new InMemoryAdminFirestore();
    setAdminFirestoreOverrideForTesting(db as any);
    __resetDuplicateConflictThrottleForTesting();
    const conflict = {
      ownerUid: 'teacher_r13', assignmentId: 'hw1', studentId: 's1',
      studentName: 'Kid', attemptNumber: 1, conflictingSubmissionId: 'sub_x'
    };
    for (let i = 0; i < 5; i += 1) await recordDuplicateAttemptConflict(conflict);
    const docs = (db as any).getCollectionMap?.('homework_submission_conflicts');
    if (docs) {
      const rows = [...docs.values()];
      assert.equal(rows.length, 1);
      assert.equal(rows[0].rejectionCount, 1, 'five rejections, one write');
    }
    const src = read('src/server/firebaseAdmin.ts');
    assert.ok(!src.includes('priorSnap = await t.get(buildPriorQuery(false));'), 'no unbounded rescan');
    assert.match(src, /where\('status', '==', 'completed'\)/);
  });

  // ---- #40 denylist covers grammar/sentences; card shows them
  await check('#40 grammar/sentence/title denylist + card lines', () => {
    assert.ok(findDenylistHitInText('Das ist Scheiße.'));
    const badGrammar = validateLearningSetInput({
      title: 'Test', type: 'grammar', level: 'A1',
      words: [{ de: 'Hund', ar: 'كلب' }],
      grammar: { explanation: 'Erklärung', exercises: [{ question: 'Fick dich?', correctAnswer: 'x' }] }
    } as any);
    assert.equal(badGrammar.ok, false);
    const badSentence = validateSetWordsInput([{ german: 'Hund', arabic: 'كلب', sentence: 'Scheiße ist hier.' }]);
    assert.equal(badSentence.ok, false);
    const clean = validateLearningSetInput({
      title: 'Familie', type: 'grammar', level: 'A1',
      words: [{ de: 'Hund', ar: 'كلب' }],
      grammar: { explanation: 'Der Artikel', exercises: [{ question: '___ Hund', correctAnswer: 'der' }] }
    } as any);
    assert.equal(clean.ok, true);
    const lines = buildTeacherCommandDetailLines(cmd('create_learning_set', {
      title: 'T', type: 'grammar', level: 'A1', words: [{ de: 'Hund' }],
      grammar: { explanation: 'Artikel-Regel', exercises: [{ question: '___ Hund', correctAnswer: 'der' }] }
    }), null);
    assert.ok(lines.some((l) => l.value.includes('Artikel-Regel')));
    assert.ok(lines.some((l) => l.value.includes('___ Hund')));
  });

  // ---- #41 pending redaction
  await check('#41 pending details redacted/minimised', () => {
    const out: any = redactPendingCommandDetails({
      zoomLink: 'https://zoom.us/j/1?pwd=secret', notes: 'n'.repeat(500),
      nested: { parentPhone: '0100', recordingUrl: 'https://x/y' },
      words: Array.from({ length: 30 }, (_, i) => ({ de: `w${i}` }))
    });
    assert.equal(out.zoomLink, '[redacted]');
    assert.equal(out.nested.recordingUrl, '[redacted]');
    assert.ok(out.notes.length <= 201);
    assert.ok(out.words.length <= 21);
  });

  // ---- #45 generic errors
  await check('#45 raw internal errors not returned', () => {
    assert.equal(clientErrorMessage(new Error('firestore: PERMISSION_DENIED at /x'), 'Failed'), 'Failed');
    assert.equal(clientErrorMessage({ status: 409, message: 'Conflict: duplicate' }, 'Failed'), 'Conflict: duplicate');
    const src = read('src/api/expressApp.ts');
    assert.ok(!/error: err\?\.\message/.test(src), 'no raw err.message responses');
  });

  // ---- #37 check-answer empty/invalid do not burn limit (live route)
  const db = new InMemoryAdminFirestore();
  setAdminFirestoreOverrideForTesting(db as any);
  const server = expressApp.listen(0);
  const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;
  try {
    await check('#37 empty/invalid probes refunded, valid probes capped', async () => {
      __setCheckAnswerAttemptCapForTesting(300, 60 * 60 * 1000, 3);
      await (db as any).collection('homework_assignments').doc('hw_r13_vocab').set({
        ...VOCAB_HW, isActive: true, status: 'active', audienceMode: 'open',
        createdAt: new Date().toISOString()
      });
      const post = (body: any) => fetch(`${baseUrl}/api/homework/check-answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      for (let i = 0; i < 10; i += 1) {
        const res = await post({ assignmentId: 'hw_r13_vocab', itemId: 'it1', questionType: 'choice_2', selectedAnswer: '' });
        assert.equal(res.status, 400);
      }
      for (let i = 0; i < 10; i += 1) {
        const res = await post({ assignmentId: 'hw_r13_vocab', itemId: 'nope', questionType: 'choice_2', selectedAnswer: 'x' });
        assert.equal(res.status, 400, 'invalid probe rejected');
      }
      let ok = 0;
      for (let i = 0; i < 6; i += 1) {
        const res = await post({ assignmentId: 'hw_r13_vocab', itemId: 'it1', questionType: 'choice_2', selectedAnswer: `guess${i}` });
        if (res.status === 200) ok += 1;
      }
      assert.equal(ok, 3, 'only valid probes burn the per-question cap');
    });
  } finally {
    server.close();
  }

  console.log(`review13Server: ${passed} checks passed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
