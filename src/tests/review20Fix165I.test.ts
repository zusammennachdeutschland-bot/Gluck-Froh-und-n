/**
 * FIX165 team I — Grain matching/regenerate + AI import/Gemini.
 * Run: TZ=Africa/Cairo npx tsx src/tests/review20Fix165I.test.ts
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, String(v)),
  removeItem: (k: string) => store.delete(k)
};
import {
  findAllPairedGrainRecordings,
  findTrustedGrainRecordingForLesson,
  regenerateGrainCardOptions
} from '../components/GrainTitlePicker';
import {
  detectGrainTwoPartRecordingPairs,
  evaluateGroupLearningBoostForCandidate,
  evaluateRecordingMatchAgainstLessons,
  loadGrainGroupLearningRecords,
  recordConfirmedGrainGroupLearning,
  saveGrainGroupLearningRecords
} from '../services/grainService';
import { clearGrainCardCache, getCachedGrainCard, putCachedGrainCard } from '../services/grainCardCache';
import { buildLectureSummaryPrompt, parseLectureTitleOptions } from '../services/grainSummaryComposer';
import { classifyAiLogicError, extractLernstudioSetFromImages } from '../services/aiLogicService';
import { resolveSetKindFromContent, validateAndParseLernstudioJson } from '../shared/lernstudioAiUtils';

let passed = 0;
const check = async (name: string, fn: () => void | Promise<void>) => {
  await fn(); passed++; console.log(`ok - ${name}`);
};
const lesson: any = { id: 'l1', groupId: 'g1', date: '2026-12-18', time: '09:00' };
const rec = (id: string, slot: string, start: string, extra: any = {}): any => ({
  id, confirmedLessonId: 'l1', matchStatus: 'already_linked',
  detectedPartSlot: slot, startDatetime: start, recordingUrl: `https://grain.com/${id}`, ...extra
});
const draftWith = (titles: string[], homework: string[]): any => ({
  recordingId: 'p1', source: 'grain_ai_summary',
  composedSummary: { title: 'T', explainedAr: 'شرح كافي للحصة هنا', titlesDe: titles, homeworkOptionsAr: homework },
  lectureTitleOptionsDe: titles, lectureHomeworkOptionsAr: homework
});

async function main() {
  await check('13 P3-4 part3 kept when matched is part2; duplicate part2 dropped; trusted prefers part1', () => {
    const p1 = rec('p1', 'part1', '2026-12-18T09:00:00');
    const p2 = rec('p2', 'part2', '2026-12-18T09:45:00');
    const p2dup = rec('p2d', 'part2', '2026-12-18T09:45:30');
    const p3 = rec('p3', 'part2', '2026-12-18T10:30:00');
    assert.deepEqual(findAllPairedGrainRecordings([p2, p1, p3], p2, lesson).map((r: any) => r.id), ['p1', 'p3']);
    assert.deepEqual(findAllPairedGrainRecordings([p1, p2, p2dup], p1, lesson).map((r: any) => r.id), ['p2']);
    assert.equal(findTrustedGrainRecordingForLesson([p2, p1], lesson)?.id, 'p1');
  });

  await check('13 P2-2 regenerate zero-options is empty, cache untouched; cache refuses optionless overwrite', async () => {
    clearGrainCardCache();
    putCachedGrainCard({ lessonId: 'l1', recordingIds: ['p1'], draft: draftWith(['Die Schule'], ['حل صفحة 1']), complete: true });
    let cached = false;
    const outcome = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => [rec('p1', 'part1', '2026-12-18T09:00:00')],
      generateDraft: async () => ({ success: true, draft: draftWith([], []), pairedMaterialReady: true }),
      cacheCard: () => { cached = true; }
    });
    assert.equal(outcome.kind, 'empty');
    assert.equal(cached, false);
    putCachedGrainCard({ lessonId: 'l1', recordingIds: ['p1'], draft: draftWith([], []), complete: true });
    assert.deepEqual(getCachedGrainCard('l1', ['p1'])?.titlesDe, ['Die Schule']);
  });

  await check('13 P2-1 truncated sync regenerate caches incomplete + reports complete=false', async () => {
    let completeArg: boolean | undefined;
    const outcome = await regenerateGrainCardOptions({
      lesson,
      syncRecordings: async () => ({ recordings: [rec('p1', 'part1', '2026-12-18T09:00:00')], truncated: true }),
      generateDraft: async () => ({ success: true, draft: draftWith(['Die Schule'], []), pairedMaterialReady: true }),
      cacheCard: (_ids, _d, complete) => { completeArg = complete; }
    });
    assert.equal(outcome.kind, 'success');
    assert.equal((outcome as any).complete, false);
    assert.equal(completeArg, false);
    const picker = fs.readFileSync(path.resolve(process.cwd(), 'src/components/GrainTitlePicker.tsx'), 'utf8');
    assert.ok(picker.includes('knownPart2Missing'), 'main flow known-link2 clause');
    assert.ok(picker.includes('knownLink2 !== matched.recordingUrl'), 'regenerate known-link2 clause');
    assert.ok(picker.includes('!syncTruncated'), 'truncated never complete');
  });

  await check('13 P2-3 correction appends only to corrected slot; penalty deduped to -14', () => {
    const groups: any[] = [{ id: 'g1', name: 'G1' }, { id: 'g2', name: 'G2' }];
    saveGrainGroupLearningRecords([], groups);
    const mkLesson = (id: string, groupId: string, date: string, time: string): any => ({
      id, groupId, groupName: groupId, title: id, date, time, durationMinutes: 60,
      type: 'online', status: 'scheduled', attendance: {}
    });
    const mkRec = (id: string, dt: string): any => ({
      id, title: 'Unterricht', startDatetime: dt, durationMinutes: 60,
      recordingUrl: `https://grain.com/${id}`, sourcePlatform: 'zoom', participantNames: []
    });
    // 2026-12-21 Monday, 2026-12-23 Wednesday (Cairo)
    recordConfirmedGrainGroupLearning({ lesson: mkLesson('lm', 'g1', '2026-12-21', '17:00'), groups, students: [], recording: mkRec('rm', '2026-12-21T15:00:00.000Z') });
    recordConfirmedGrainGroupLearning({ lesson: mkLesson('lw', 'g1', '2026-12-23', '19:00'), groups, students: [], recording: mkRec('rw', '2026-12-23T17:00:00.000Z') });
    recordConfirmedGrainGroupLearning({
      lesson: mkLesson('lm2', 'g2', '2026-12-21', '17:00'), groups, students: [],
      recording: mkRec('rx', '2026-12-21T15:00:00.000Z'), previousSuggestedGroupId: 'g1'
    });
    const records = loadGrainGroupLearningRecords(groups).filter((r) => r.groupId === 'g1');
    const wed = records.find((r) => r.lessonScheduledStartTime === '19:00');
    const mon = records.find((r) => r.lessonScheduledStartTime === '17:00');
    assert.ok(mon?.correctionHistory?.length, 'Mon slot got correction');
    assert.equal(wed?.correctionHistory?.length ?? 0, 0, 'Wed slot untouched');
    const corr = { correctedAt: '2026-12-21T16:00:00Z', previousSuggestedGroupId: 'g1', chosenGroupId: 'g2', chosenLessonId: 'lm2' };
    const base: any = {
      groupId: 'g1', teacherConfirmed: true, lessonWeekday: 1, recordingDayOfWeek: 1,
      lessonScheduledStartTime: '17:00', recordingStartTime: '17:00',
      confirmedAt: '2026-12-20T00:00:00Z', correctionHistory: [corr]
    };
    const boost = evaluateGroupLearningBoostForCandidate({
      groupId: 'g1', recordingDayOfWeek: 1, recordingMinutesOfDay: 17 * 60,
      recordingDurationMinutes: 60, lessonWeekday: 1, lessonMinutesOfDay: 17 * 60,
      normalizedTitle: '', normalizedParticipants: [],
      learningRecords: [{ ...base, id: 'a' }, { ...base, id: 'b', groupId: 'g2' }],
      activeGroups: groups
    });
    assert.equal(boost.wasCorrectedAway, true);
    assert.equal(boost.boostPoints, -14);
  });

  await check('13 P3-5 report.grainMeta id/url-only links block re-match (active + cancelled)', () => {
    const mk = (extra: any): any => ({
      id: 'lx', groupId: 'g1', groupName: 'G1', title: 'x', date: '2026-12-18', time: '09:00',
      durationMinutes: 60, type: 'online', status: 'scheduled', attendance: {}, ...extra
    });
    const recording: any = {
      id: 'r9', title: 'Unterricht', startDatetime: '2026-12-18T07:00:00.000Z',
      durationSeconds: 3600, recordingUrl: 'https://grain.com/share/r9', sourcePlatform: 'zoom'
    };
    const active = evaluateRecordingMatchAgainstLessons(recording,
      [mk({ report: { grainMeta: { recordingId: 'r9' } } })], [{ id: 'g1', name: 'G1' } as any], [], []);
    assert.equal(active.matchStatus, 'already_linked');
    const cancelled = evaluateRecordingMatchAgainstLessons(recording,
      [mk({ status: 'cancelled', report: { grainMeta: { recordingUrlPart2: 'https://grain.com/share/r9' } } })],
      [{ id: 'g1', name: 'G1' } as any], [], []);
    assert.equal(cancelled.matchStatus, 'unmatched');
    assert.equal(cancelled.cancelledLessonId, 'lx');
  });

  await check('13 P3-6 archived group pairing does not promote part2', () => {
    const archLesson: any = { ...lesson, id: 'la', groupId: 'garch', groupName: 'Arch', title: 'a', durationMinutes: 60, type: 'online', status: 'scheduled', attendance: {} };
    const p1: any = { ...rec('a1', 'part1', '2026-12-18T09:00:00'), confirmedLessonId: 'la' };
    const p2: any = {
      id: 'a2', suggestedLessonId: 'la', matchStatus: 'strong_match', detectedPartSlot: 'part2',
      startDatetime: '2026-12-18T09:45:00', recordingUrl: 'https://grain.com/a2',
      candidates: [{ lessonId: 'la', confidenceScore: 80 }], workflowStatuses: []
    };
    const out = detectGrainTwoPartRecordingPairs({
      recordings: [p1, p2], lessons: [archLesson],
      groups: [{ id: 'garch', name: 'Arch', status: 'archived' } as any], students: []
    });
    const later = out.find((r) => r.id === 'a2')!;
    assert.notEqual(later.matchStatus, 'automatically_matched');
    assert.equal((later as any).pairedRecordingId, undefined);
  });

  await check('22 P2 auto setKind derived from content (extract + validator + helper)', async () => {
    assert.equal(resolveSetKindFromContent('grammar', [{ wordType: 'noun' }], false), 'vocab');
    assert.equal(resolveSetKindFromContent('vocab', [{ wordType: 'noun' }], true), 'mixed');
    assert.equal(resolveSetKindFromContent('verb_group', [{ wordType: 'verb', conjugation: { ich: 'gehe' } }], false), 'verb_group');
    assert.equal(resolveSetKindFromContent('verb_group', [{ wordType: 'noun' }], false), 'vocab');
    const parsed = validateAndParseLernstudioJson(JSON.stringify({
      title: 'T', topic: 'T', level: 'A1', setKind: 'grammar',
      items: [{ german: 'Haus', arabic: 'بيت', article: 'das', plural: 'Häuser', wordType: 'noun' }]
    }));
    assert.equal(parsed.success, true);
    assert.equal(parsed.data?.setKind, 'vocab');
    assert.ok(parsed.warnings?.some((w) => w.includes('المحتوى الفعلي')));
    const model: any = {
      generateContent: async () => ({
        response: { text: () => JSON.stringify({
          title: 'T', topic: 'T', level: 'A1', setKind: 'vocab',
          items: [{ german: 'Haus', arabic: 'بيت', article: 'das', plural: 'Häuser', wordType: 'noun' }],
          grammarContent: { explanationAr: 'شرح', rules: [], examples: [], exercises: [{ type: 'multiple_choice', question: 'q ___', options: ['a'], correctAnswer: 'a' }] }
        }) }
      })
    };
    const { draft, warnings } = await extractLernstudioSetFromImages(
      [{ base64Data: 'AAAA', mimeType: 'image/jpeg' } as any], 'prompt', {}, { model });
    assert.equal(draft.setKind, 'mixed');
    assert.ok(draft.grammarContent, 'grammar kept for mixed');
    assert.ok(warnings.some((w) => w.includes('المحتوى الفعلي')));
    const modal = fs.readFileSync(path.resolve(process.cwd(), 'src/shared/components/LernstudioAiModal.tsx'), 'utf8');
    assert.ok(modal.includes('extractedDraft.setKind') && modal.includes('validItems,'), 'save re-derives kind');
  });

  await check('22 P3 template sections capped; title guard rejects truncated/Arabic', () => {
    const prompt = buildLectureSummaryPrompt({
      title: 'x', transcript: '', aiSummary: '', participants: [],
      templateSections: [{ title: 's', content: 'a'.repeat(200000) }, { title: 't', content: 'b'.repeat(200000) }]
    } as any);
    assert.ok(prompt.length < 20000, `prompt bounded, got ${prompt.length}`);
    const titles = parseLectureTitleOptions([
      'Die Zusammensetzung der zusammengesetzten Hauptwörter und ihre Bedeutungserklärung heute',
      'عنوان عربي طويل هنا',
      'Die Schulfächer und Verben', 'Das Wohnen in der Stadt', 'Die Familie und Freunde'
    ]);
    assert.deepEqual(titles, ['Die Schulfächer und Verben', 'Das Wohnen in der Stadt', 'Die Familie und Freunde']);
  });

  await check('22 minors: bare not-found not model-not-found; timeoutMs honoured', async () => {
    assert.equal(classifyAiLogicError(new Error('API key not found')), 'unknown');
    assert.equal(classifyAiLogicError(new Error('model gemini-x is not found')), 'not-found');
    assert.equal(classifyAiLogicError(Object.assign(new Error('x'), { status: 404 })), 'not-found');
    const slow: any = { generateContent: () => new Promise(() => {}) };
    await assert.rejects(
      extractLernstudioSetFromImages([{ base64Data: 'AAAA', mimeType: 'image/jpeg' } as any], 'p', {}, { model: slow, timeoutMs: 20 }),
      /timeout|مهلة|timed/i
    );
  });

  console.log(`\n${passed} checks passed`);
}
main().catch((e) => { console.error(e); process.exit(1); });
