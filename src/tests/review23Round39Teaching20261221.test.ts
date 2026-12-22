// Review23 ROUND39 teaching/games/homework/worship — 2026-12-21.
// Fresh beyond R38: checkpoint Arabic status/isCorrect, gamification
// Arabic-digit ids, cert tatweel name + digit ids + fullwidth date,
// fullwidth article/wordType, worship settings fullwidth toggles,
// race seen/send stamps, German DMY deadline, archived-guard
// fullwidth/tatweel, feminine difficulty, adhan native flags,
// teacher-command set level/wordType variants. ß never folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round39Teaching20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildInProgressCheckpointSubmission, sendExitProgressCheckpointKeepalive } from '../shared/homeworkCheckpointSync';
import { restoreGamificationStateFromSnapshot, toGamificationSnapshot } from '../shared/homeworkGamification';
import { validateCertificateForm, resolveCertificateRecipientName } from '../utils/certificateUtils';
import { extractGermanArticle, resolveItemArticle, extractSortingItems, cleanGermanNoun } from '../shared/lernstudioQuestionAdapter';
import { getSetVocabularyItems } from '../shared/lernstudioVocabularyAdapter';
import { normalizeWorshipSettings } from '../services/worship/worshipSettings';
import { getCityById } from '../services/worship/prayerTimes';
import { validateBoardResponse, shouldSendRaceBody } from '../services/worship/raceTracker';
import { parseHomeworkDateMs, homeworkDeadlineToCairoDateInput } from '../shared/homeworkDeadline';
import { isLiveActiveRecord, isArchivedRecord } from '../utils/studentGroupGuards';
import { sanitizeLernstudioGameResult } from '../shared/lernstudioGameResults';
import { validateTeacherCommand } from '../shared/teacherCommands';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

check('checkpoint: Arabic/fullwidth completed never downgraded, نعم scores', async () => {
  for (const st of ['مكتملة', 'ｃｏｍｐｌｅｔｅｄ', 'abgeschlossen']) {
    const sent = await sendExitProgressCheckpointKeepalive({
      id: 's1', assignmentId: 'a1', status: st, totalQuestions: 4,
      responses: [{ questionId: 'q1', isCorrect: true }],
    } as any);
    assert.equal(sent, false, `status:${st} exit checkpoint downgraded completion`);
  }
  // completedAt:'لا' is unset — an in-progress checkpoint still sends.
  const built: any = buildInProgressCheckpointSubmission({
    id: '٤٢', assignmentId: 'ａ１', status: 'in_progress', totalQuestions: 4,
    responses: [
      { questionId: 'q1', isCorrect: 'نعم' },
      { questionId: 'q2', isCorrect: 'ｔｒｕｅ' },
      { questionId: 'q3', isCorrect: '١' },
      { questionId: 'q4', isCorrect: 'لا' },
    ],
  } as any);
  assert.equal(built.correctAnswersCount, 3, 'variant isCorrect under-scored in checkpoint');
  assert.equal(built.id, '42', 'Arabic-digit submission id split from clean twin');
  assert.equal(built.assignmentId, 'a1', 'fullwidth assignment id split');
});

check('gamification: Arabic-digit processed ids dedupe, ١ double-points', () => {
  const restored: any = restoreGamificationStateFromSnapshot({
    points: 10, doublePointsActive: '١',
    processedQuestionIds: ['٤٢', '42', 'ｑ１', 'q1'],
    appliedBonusRoundIds: ['٣', 3],
  } as any, 10);
  assert.equal(restored.doublePointsActive, true, "doublePointsActive:'١' restored off");
  assert.deepEqual(restored.processedQuestionIds, ['42', 'q1'],
    'Arabic/fullwidth processed ids re-scored');
  assert.deepEqual(restored.appliedBonusRoundIds, ['3']);
  const snap: any = toGamificationSnapshot(restored);
  assert.deepEqual(snap.processedQuestionIds, ['42', 'q1']);
});

check('certificates: tatweel-only name missing, digit ids same, fullwidth date', () => {
  const base: any = {
    language: 'ar', student: { status: 'active' }, issueDate: '2026-12-21', today: '2026-12-21',
  };
  assert.equal(validateCertificateForm({ ...base, recipientName: ' ــً ' }),
    'recipient_name_required', 'tatweel/diacritic-only recipient saved');
  assert.equal(resolveCertificateRecipientName('ar' as any, { name: 'ــ' } as any).isMissing, true);
  assert.equal(validateCertificateForm({
    ...base, recipientName: 'علي', isEditingExisting: true,
    originalStudentId: '٤٢', studentId: '42',
  }), null, 'Arabic-digit student id read as student_changed');
  assert.equal(validateCertificateForm({
    ...base, recipientName: 'علي', issueDate: '２０２６-１２-２１',
  }), null, 'fullwidth issue date invalid');
});

check('games: fullwidth article/wordType resolve, verb gains no article', () => {
  assert.equal(extractGermanArticle('ｄｅｒ Hund'), 'der');
  assert.equal(cleanGermanNoun('ｄｅｒ Hund'), 'Hund');
  assert.equal(resolveItemArticle({ german: 'Hund', article: 'ｄｅｒ' } as any), 'der');
  assert.equal(resolveItemArticle({ german: 'Hund', article: ' دير ' } as any), 'der');
  const items: any = getSetVocabularyItems({
    items: [
      { id: 'i1', german: 'ｄｉｅ Katze', arabic: 'قطة' },
      { id: 'i2', german: 'Hund', arabic: 'كلب', article: 'ｄｅｒ' },
      { id: 'i3', german: 'der laufen', arabic: 'يجري', wordType: 'فعل', article: 'der' },
      { id: 'i4', german: 'das spielen', arabic: 'يلعب', wordType: 'ｖｅｒｂ', article: 'das' },
    ],
  } as any, 'ar');
  assert.deepEqual(items.map((i: any) => i.article), ['die', 'der', undefined, undefined]);
  const sorting = extractSortingItems([
    { id: 's1', german: 'Hund', article: 'ｄｅｒ' },
    { id: 's2', german: 'ｄｉｅ Katze' },
  ] as any, () => 0);
  assert.equal(sorting.length, 2, 'fullwidth-article nouns dropped from sorting');
});

check('worship settings: fullwidth/١ toggles, numbers, asr, city', () => {
  const s: any = normalizeWorshipSettings({
    adhanEnabled: 'ｆａｌｓｅ', azkarEnabled: '٠', sahoorEnabled: '١',
    beforePrayerMinutes: '１５', azkarStartHour: '٥',
    asrMethod: 'ｈａｎａｆｉ', cityId: 'ａｌｅｘａｎｄｒｉａ',
  } as any);
  assert.equal(s.adhanEnabled, false, "adhanEnabled:'ｆａｌｓｅ' back ON");
  assert.equal(s.azkarEnabled, false, "azkarEnabled:'٠' back ON");
  assert.equal(s.sahoorEnabled, true);
  assert.equal(s.beforePrayerMinutes, 15);
  assert.equal(s.azkarStartHour, 5);
  assert.equal(s.asrMethod, 'hanafi');
  assert.equal(s.cityId, 'alexandria');
  assert.equal(getCityById('ａｌｅｘａｎｄｒｉａ').id, 'alexandria');
  assert.equal(normalizeWorshipSettings({ asrMethod: 'حنـفي' } as any).asrMethod, 'hanafi');
});

check('race: Arabic-digit seen + send stamps parse', () => {
  const now = Date.now();
  const arabic = String(now).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
  const board = validateBoardResponse({
    show: true,
    players: [{ pid: 'p1', name: 'بودا', today: 3, week: 3, total: 3, seen: arabic, days: {} }],
  });
  assert.equal(board.players[0]?.seen, now, 'Arabic-digit seen dropped to 0');
  // Identical body inside resend window: no resend, even Arabic stamps.
  assert.equal(shouldSendRaceBody('b', 'b', arabic as any, (now + 1000) as any), false,
    'Arabic last-send stamp forced resend');
  assert.equal(shouldSendRaceBody('b', 'b', String(now) as any,
    String(now + 6 * 60 * 1000).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]) as any), true);
});

check('homework deadline: German DMY date closes, prefills ISO', () => {
  const iso = parseHomeworkDateMs('2026-12-21');
  assert.equal(parseHomeworkDateMs('21.12.2026'), iso, 'DMY dotted deadline never closed');
  assert.equal(parseHomeworkDateMs('٢١/١٢/٢٠٢٦'), iso, 'Arabic DMY deadline never closed');
  assert.equal(homeworkDeadlineToCairoDateInput('21.12.2026'), '2026-12-21');
  assert.ok(Number.isNaN(parseHomeworkDateMs('31.02.2026')), 'impossible DMY rolled over');
});

check('archived guard: fullwidth/tatweel/١ gone, off-stamp live', () => {
  for (const s of [
    { status: 'ａｒｃｈｉｖｅｄ' }, { status: 'مؤرشـفة' }, { archived: '١' },
    { isArchived: 'ｔｒｕｅ' }, { deleted: 'ｔｒｕｅ' }, { status: 'محذوفـة' },
  ]) assert.equal(isLiveActiveRecord(s), false, `${JSON.stringify(s)} assignable`);
  assert.equal(isArchivedRecord({ status: 'مؤرشـفة' }), true);
  for (const s of [
    { status: 'active', archivedAt: 'off' }, { status: 'نشط', deletedAt: '٠' },
    { archived: 'لا' },
  ]) assert.equal(isLiveActiveRecord(s), true, `${JSON.stringify(s)} wrongly gone`);
});

check('difficulty: feminine/tatweel spellings canonicalise everywhere', () => {
  for (const [d, want] of [['صعبة', 'hard'], ['سهلة', 'easy'], ['صـعب', 'hard'], ['متوسطة', 'medium']] as const) {
    const r: any = sanitizeLernstudioGameResult({
      id: 'r1', setId: 's1', gameMode: 'quiz', score: 5, accuracy: 50,
      passed: false, playedAt: Date.now(), difficulty: d,
    } as any);
    assert.equal(r.difficulty, want, `difficulty:${d} kept raw`);
  }
  const setup = readFileSync('src/shared/components/LernstudioGameSetupScreen.tsx', 'utf8');
  assert.ok(setup.includes('صعبة') && setup.includes('سهلة'),
    'setup difficulty feminine spellings reset to medium');
});

check('adhan native: opened/exact/granted variant flags not raw', () => {
  const src = readFileSync('src/services/worship/adhanNative.ts', 'utf8');
  assert.ok(!src.includes('opened !== false'), "opened:'لا' claimed settings opened");
  assert.ok(!src.includes('exactAllowed === true'), "exactAllowed:'نعم' read inexact");
  assert.ok(!src.includes("typeof res?.granted === 'boolean'"),
    "granted:'نعم' read unknown");
});

check('teacher set command: level/wordType variants, B1 cap reason', () => {
  const doc = (payload: any) => ({
    id: 'c1', type: 'create_learning_set', ownerUid: 'u1', createdBy: 'muse',
    status: 'pending', createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + 3600e3).toISOString(), payload,
  });
  const words = [{ de: 'der Hund', ar: 'كلب', wordType: 'ｎｏｕｎ' }];
  assert.equal(validateTeacherCommand(doc({ title: 'T', type: 'vocab', level: 'ａ２', words })).ok,
    true, "level:'ａ２' set refused");
  assert.equal(validateTeacherCommand(doc({ title: 'T', type: 'vocab', level: 'A٢', words })).ok, true);
  const b1: any = validateTeacherCommand(doc({ title: 'T', type: 'vocab', level: 'ｂ１', words }));
  assert.equal(b1.reason, 'level_above_a2', "level:'ｂ１' not refused as above A2");
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
