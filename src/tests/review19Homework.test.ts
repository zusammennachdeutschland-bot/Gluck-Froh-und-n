/**
 * Review19 homework/Grain/MCP/portal-homework batch: items
 * 12, 13, 14, 15, 16, 38, 39, 40, 41, 42.
 * Run from a scratch cwd so Grain/Zoom vault files land in /tmp:
 *   (cd /tmp && TZ=Africa/Cairo NODE_ENV=test \
 *     <repo>/node_modules/.bin/tsx <repo>/src/tests/review19Homework.test.ts)
 */
import assert from 'node:assert/strict';

process.env.MCP_TEACHER_UID = 'teacher_r19';
(globalThis as any).__TEST_ENV__ = true;

const expressApp = (await import('../api/expressApp')).default;
const {
  __buildParentPortalDtoForTesting,
  __gradeServerHomeworkResponsesForTesting,
  toPublicAssignmentDto
} = await import('../api/expressApp');
const { __queueTeacherCommandForTesting } = await import('../api/mcpServer');
const {
  InMemoryAdminFirestore,
  deleteAuthoritativeSubmissionsForStudent,
  getAuthoritativeShortLink,
  listAuthoritativePublishedSets,
  saveAuthoritativeAssignment,
  setAdminFirestoreOverrideForTesting
} = await import('../server/firebaseAdmin');
const { detectGrainTwoPartRecordingPairs } = await import('../services/grainService');
const { isHomeworkClosedByDate } = await import('../shared/homeworkDeadline');

let passed = 0;
async function check(name: string, fn: () => void | Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const db = new InMemoryAdminFirestore();
setAdminFirestoreOverrideForTesting(db as any);
const OWNER = 'teacher_r19';

async function main(): Promise<void> {
  // ---- #12 rotating ignored type/expectedField cannot mint identities
  await check('#12 one known word rotated through ignored fields counts once', async () => {
    const hw: any = {
      id: 'hw_r19_12', ownerUid: OWNER, targetQuestionCount: 8,
      questionTypes: ['full_word'], questionTypeCounts: { full_word: 8 },
      setSnapshot: {
        id: 'set_r19',
        items: [
          { id: 'it1', german: 'der Hund', arabic: 'كلب', article: 'der', syllables: ['Hund'] },
          { id: 'it2', german: 'die Katze', arabic: 'قطة', article: 'die', syllables: ['Kat', 'ze'] }
        ],
        grammarContent: { exercises: [] }
      }
    };
    const rotations = [
      ['article_quiz', 'article'],
      ['missing_letter', 'missingLetterWord'],
      ['mc_de_ar', 'arabic'],
      ['listen_choose', 'exampleSentenceGerman'],
      ['syllables', 'german'],
      ['true_false', 'article'],
      ['choice_2', 'arabic'],
      ['full_word', 'missingLetterWord']
    ];
    const graded = await __gradeServerHomeworkResponsesForTesting(
      hw,
      rotations.map(([questionType, expectedField], i) => ({
        questionId: `q${i}`, itemId: 'it1', type: 'full_word',
        questionType, expectedField, selectedAnswer: 'der Hund'
      })),
      { requireKnownQuestion: true }
    );
    assert.equal(graded.valid, true);
    assert.equal(
      graded.verifiedResponses.filter((r: any) => r.isCorrect).length,
      1,
      'rotating questionType/expectedField around one type+answer is one question'
    );
    // A genuinely different item still counts.
    const two = await __gradeServerHomeworkResponsesForTesting(
      hw,
      [
        { questionId: 'a', itemId: 'it1', type: 'full_word', selectedAnswer: 'der Hund' },
        { questionId: 'b', itemId: 'it2', type: 'full_word', selectedAnswer: 'die Katze' }
      ],
      { requireKnownQuestion: true }
    );
    assert.equal(two.verifiedResponses.filter((r: any) => r.isCorrect).length, 2);
  });

  // ---- #13 public DTO carries the reopen stamp
  await check('#13 reopened homework DTO is not closed by date on the player', () => {
    const deadline = new Date(Date.now() - 3 * 86400_000).toISOString();
    const dto = toPublicAssignmentDto({
      id: 'hw_r19_13', title: 'HW', isActive: true, status: 'open',
      deadline, dueDate: deadline, manualReopenedAt: Date.now() - 3600_000,
      setSnapshot: { id: 'set_r19', items: [], grammarContent: { exercises: [] } }
    });
    assert.equal(dto.manualReopenedAt > 0, true, 'manualReopenedAt survives the DTO');
    assert.equal(dto.dueDate, deadline);
    assert.equal(isHomeworkClosedByDate(dto), false, 'player rule sees it open');
    const notReopened = toPublicAssignmentDto({
      id: 'hw_r19_13b', title: 'HW', isActive: true, deadline,
      setSnapshot: { id: 'set_r19', items: [], grammarContent: { exercises: [] } }
    });
    assert.equal(isHomeworkClosedByDate(notReopened), true, 'unreopened past-deadline stays closed');
  });

  // ---- #14 ambiguous recording never auto-links as Part 2
  await check('#14 multiple_possible_lessons recording is not promoted to Part 2', () => {
    const lesson: any = {
      id: 'les_r19', title: 'Gruppe R19', groupId: 'grp_r19', groupName: 'Gruppe R19',
      date: '2026-12-17', time: '17:00', type: 'online', status: 'completed',
      grainMeta: {
        recordingId: 'grec_p1_r19',
        startTimestamp: new Date(2026, 11, 17, 17, 0).toISOString()
      }
    };
    const ambiguous: any = {
      id: 'grec_p2_r19', title: 'Zoom Session',
      startDatetime: new Date(2026, 11, 17, 17, 41).toISOString(),
      durationSeconds: 1200, durationMinutes: 20,
      recordingUrl: 'https://grain.com/share/grec_p2_r19',
      sourcePlatform: 'zoom',
      matchStatus: 'multiple_possible_lessons',
      suggestedLessonId: 'les_r19',
      candidates: [
        { lessonId: 'les_r19', confidenceScore: 90, matchTier: 'zoom_meeting_id', canAutoAssign: false },
        { lessonId: 'les_other', confidenceScore: 84, matchTier: 'zoom_meeting_id', canAutoAssign: false }
      ],
      matchReasons: [], workflowStatuses: ['needs_teacher_confirmation'],
      importedAt: new Date().toISOString()
    };
    const out = detectGrainTwoPartRecordingPairs({
      recordings: [ambiguous], lessons: [lesson],
      groups: [{ id: 'grp_r19', name: 'Gruppe R19' } as any], students: []
    });
    assert.equal(out[0].matchStatus, 'needs_confirmation');
    assert.ok(!out[0].workflowStatuses.includes('automatically_matched'));
    assert.ok(out[0].workflowStatuses.includes('needs_teacher_confirmation'));

    // Unambiguous strong candidate still promotes (feature intact).
    const clear: any = {
      ...ambiguous, id: 'grec_p2_clear', matchStatus: 'strong_match',
      candidates: [
        { lessonId: 'les_r19', confidenceScore: 90, matchTier: 'zoom_meeting_id', canAutoAssign: true, evidence: { reasons: [] } }
      ],
      workflowStatuses: []
    };
    const out2 = detectGrainTwoPartRecordingPairs({
      recordings: [clear], lessons: [lesson],
      groups: [{ id: 'grp_r19', name: 'Gruppe R19' } as any], students: []
    });
    assert.equal(out2[0].matchStatus, 'automatically_matched');
  });

  // ---- #15 + #38 MCP idempotency key bounded; expired claimed chains past
  await check('#15 repeated identical commands keep idempotencyKey within rules cap', async () => {
    db.clear();
    const payload = { studentId: 's1', amount: 100 };
    let lastId = '';
    for (let i = 0; i < 12; i += 1) {
      const res: any = await __queueTeacherCommandForTesting(
        'muse' as any, 'record_payment' as any, { ...payload }
      );
      const data = JSON.parse(res.content[0].text);
      assert.ok(data.commandId, `repeat ${i + 1} queues`);
      assert.notEqual(data.commandId, lastId);
      lastId = data.commandId;
      // Teacher decides it, so the next identical call is a legit repeat.
      db.getTeacherCommandsMap().get(data.commandId).status = 'applied';
    }
    for (const doc of db.getTeacherCommandsMap().values()) {
      assert.ok(
        String(doc.idempotencyKey).length <= 512,
        `key length ${String(doc.idempotencyKey).length} within firestore.rules cap`
      );
    }
    // Long client-supplied key is hashed to a bounded form too.
    const longKey = await __queueTeacherCommandForTesting(
      'muse' as any, 'record_payment' as any,
      { studentId: 's2', amount: 5, idempotencyKey: 'k'.repeat(900) }
    );
    const longData = JSON.parse((longKey as any).content[0].text);
    const longDoc = db.getTeacherCommandsMap().get(longData.commandId);
    assert.ok(String(longDoc.idempotencyKey).length <= 512);
  });

  await check('#38 expired claimed command does not dedupe forever', async () => {
    db.clear();
    const payload = { studentId: 's1', amount: 100, idempotencyKey: 'r19-claimed' };
    const first: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const firstData = JSON.parse(first.content[0].text);
    const map = db.getTeacherCommandsMap();
    // Device claimed it, then died; expiry passes.
    map.get(firstData.commandId).status = 'claimed';
    map.get(firstData.commandId).expiresAt = new Date(Date.now() - 1000).toISOString();
    const retry: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const retryData = JSON.parse(retry.content[0].text);
    assert.notEqual(retryData.commandId, firstData.commandId, 'fresh card queues past dead claim');
    assert.notEqual(retryData.duplicate, true);
    // A live (unexpired) claim still dedupes.
    map.get(retryData.commandId).status = 'claimed';
    const retry2: any = await __queueTeacherCommandForTesting('muse' as any, 'record_payment' as any, payload);
    const retry2Data = JSON.parse(retry2.content[0].text);
    assert.equal(retry2Data.duplicate, true);
    assert.equal(retry2Data.commandId, retryData.commandId);
  });

  // ---- #16 erasure after homework deletion
  await check('#16 student data erases after the assignment doc is gone', async () => {
    db.clear();
    // Assignment deleted (doc absent); submissions retained, owner-scoped.
    db.getSubmissionsMap().set('sub_r19_a', {
      id: 'sub_r19_a', ownerUid: OWNER, assignmentId: 'hw_gone_r19',
      studentId: 'stu_r19', status: 'completed',
      completedAt: '2026-12-10T10:00:00.000Z',
      payloadJson: JSON.stringify({
        id: 'sub_r19_a', ownerUid: OWNER, assignmentId: 'hw_gone_r19',
        studentId: 'stu_r19', status: 'completed', completedAt: '2026-12-10T10:00:00.000Z'
      })
    });
    db.getSubmissionsMap().set('sub_r19_b', {
      id: 'sub_r19_b', ownerUid: 'other_teacher', assignmentId: 'hw_gone_r19',
      studentId: 'stu_r19', status: 'completed',
      completedAt: '2026-12-10T11:00:00.000Z',
      payloadJson: JSON.stringify({
        id: 'sub_r19_b', ownerUid: 'other_teacher', assignmentId: 'hw_gone_r19',
        studentId: 'stu_r19', status: 'completed', completedAt: '2026-12-10T11:00:00.000Z'
      })
    });
    const result = await deleteAuthoritativeSubmissionsForStudent(OWNER, 'hw_gone_r19', {
      studentId: 'stu_r19'
    });
    assert.equal(result.deletedCount, 1);
    assert.equal(db.getSubmissionsMap().has('sub_r19_a'), false, 'own submission erased');
    assert.equal(db.getSubmissionsMap().has('sub_r19_b'), true, "another teacher's submission untouched");
  });

  // ---- #39 published sets paging past tombstones
  await check('#39 older live published sets reachable behind many deleted', async () => {
    db.clear();
    const sets = db.getSetsMap();
    // 80 recent deleted published sets fill the old limit+51 window.
    for (let i = 0; i < 80; i += 1) {
      const id = `set_dead_r19_${String(i).padStart(3, '0')}`;
      sets.set(id, {
        id, title: `Dead ${i}`, published: true, deleted: true,
        createdByUid: OWNER,
        updatedAtIso: `2026-12-17T10:${String(59 - Math.floor(i / 2)).padStart(2, '0')}:00.000Z`,
        payloadJson: JSON.stringify({ id, title: `Dead ${i}`, published: true, deleted: true })
      });
    }
    for (let i = 0; i < 3; i += 1) {
      const id = `set_live_r19_${i}`;
      sets.set(id, {
        id, title: `Live ${i}`, published: true, createdByUid: OWNER,
        updatedAtIso: `2026-12-10T10:0${i}:00.000Z`,
        payloadJson: JSON.stringify({ id, title: `Live ${i}`, published: true })
      });
    }
    const page = await listAuthoritativePublishedSets({ limit: 2 });
    assert.equal(page.sets.length, 2, 'page fills with live sets');
    assert.equal(page.hasMore, true, 'hasMore honest behind tombstones');
    assert.ok(page.nextCursor);
    const page2 = await listAuthoritativePublishedSets({ limit: 2, cursor: page.nextCursor! });
    assert.equal(page2.sets.length, 1);
    assert.equal(page2.hasMore, false);
    const allIds = [...page.sets, ...page2.sets].map((s: any) => s.id).sort();
    assert.deepEqual(allIds, ['set_live_r19_0', 'set_live_r19_1', 'set_live_r19_2']);
  });

  // ---- #40 locked-before-snapshot homework not shown undone in portal
  await check('#40 created+locked homework absent from portal rows; completed stays', async () => {
    db.clear();
    db.getPortalSnapshotsMap().set('stu_r19', {
      studentId: 'stu_r19', ownerUid: OWNER, groupId: 'grp_r19',
      student: { name: 'Stu', groupName: 'Gruppe R19' },
      attendance: {}, payment: {}, openHomework: [],
      lastUpdatedAt: new Date().toISOString()
    });
    const baseHw = {
      ownerUid: OWNER, groupId: 'grp_r19', audienceMode: 'group',
      assignedStudents: [{ id: 'stu_r19', name: 'Stu', groupId: 'grp_r19' }],
      createdAt: new Date().toISOString(),
      setSnapshot: { id: 'set_r19', items: [], grammarContent: { exercises: [] } }
    };
    db.getAssignmentsMap().set('hw_locked_r19', {
      ...baseHw, id: 'hw_locked_r19', title: 'Locked HW',
      isActive: false, status: 'closed', shortId: 'LockR19'
    });
    db.getAssignmentsMap().set('hw_open_r19', {
      ...baseHw, id: 'hw_open_r19', title: 'Open HW',
      isActive: true, status: 'open', shortId: 'OpenR19'
    });
    db.getAssignmentsMap().set('hw_done_locked_r19', {
      ...baseHw, id: 'hw_done_locked_r19', title: 'Done Locked HW',
      isActive: false, status: 'closed', shortId: 'DoneR19'
    });
    db.getSubmissionsMap().set('sub_done_r19', {
      id: 'sub_done_r19', ownerUid: OWNER, assignmentId: 'hw_done_locked_r19',
      studentId: 'stu_r19', status: 'completed', attemptNumber: 1,
      completedAt: new Date().toISOString(), accuracyPercent: 90,
      payloadJson: JSON.stringify({
        id: 'sub_done_r19', ownerUid: OWNER, assignmentId: 'hw_done_locked_r19',
        studentId: 'stu_r19', status: 'completed', attemptNumber: 1,
        completedAt: new Date().toISOString(), accuracyPercent: 90
      })
    });
    const dto: any = await __buildParentPortalDtoForTesting('stu_r19', OWNER);
    const titles = dto.homework.map((r: any) => r.title);
    assert.ok(!titles.includes('Locked HW'), 'locked undone row dropped');
    assert.ok(titles.includes('Open HW'), 'open row present');
    const doneRow = dto.homework.find((r: any) => r.title === 'Done Locked HW');
    assert.ok(doneRow && doneRow.done === true, 'completed-then-locked row kept as done');
  });

  // ---- #41 update without shortId preserves live link
  await check('#41 stale update without shortId keeps assignment id + live link', async () => {
    db.clear();
    const hw: any = {
      id: 'hw_r19_41', title: 'HW 41', isActive: true, status: 'open',
      shortId: 'KeepR19', createdAt: new Date().toISOString(),
      audienceMode: 'open',
      setSnapshot: { id: 'set_r19', items: [], grammarContent: { exercises: [] } }
    };
    await saveAuthoritativeAssignment(hw, OWNER);
    const stale = { ...hw, title: 'HW 41 edited on old device' };
    delete stale.shortId;
    const saved = await saveAuthoritativeAssignment(stale, OWNER);
    assert.equal(saved.shortId, 'KeepR19', 'shortId preserved on assignment');
    const link = await getAuthoritativeShortLink('KeepR19');
    assert.equal(link.status, 'resolved', 'live link not revoked');
    assert.equal(link.assignment?.title, 'HW 41 edited on old device');
  });

  // ---- #42 grammar check-answer via short link only
  await check('#42 grammar answer correct via short link alone', async () => {
    db.clear();
    const hw: any = {
      id: 'hw_r19_42', title: 'Grammar HW', isActive: true, status: 'open',
      shortId: 'GramR19', createdAt: new Date().toISOString(),
      audienceMode: 'open', questionTypes: ['grammar_exercise'],
      setSnapshot: {
        id: 'set_r19_42', items: [],
        grammarContent: {
          exercises: [
            { id: 'ex_r19', type: 'fill_blank', question: 'Ich ___ hier.', correctAnswer: 'bin' }
          ]
        }
      }
    };
    await saveAuthoritativeAssignment(hw, OWNER);
    const server = expressApp.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as any).port}`;
      const probe = (extra: any) => fetch(`${base}/api/homework/check-answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exerciseId: 'ex_r19', questionType: 'grammar_exercise',
          selectedAnswer: 'bin', ...extra
        })
      });
      const byShort = await probe({ shortId: 'GramR19' });
      assert.equal(byShort.status, 200);
      assert.equal((await byShort.json()).isCorrect, true, 'short-link-only grammar probe grades correct');
      const wrong = await fetch(`${base}/api/homework/check-answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shortId: 'GramR19', exerciseId: 'ex_r19',
          questionType: 'grammar_exercise', selectedAnswer: 'ist'
        })
      });
      assert.equal((await wrong.json()).isCorrect, false, 'wrong answer still wrong');
    } finally {
      server.close();
    }
  });

  console.log(`\nreview19Homework: ${passed} checks passed`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  }
);
