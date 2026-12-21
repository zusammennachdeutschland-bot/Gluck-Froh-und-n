import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/**
 * Review23 ROUND35 — Grain/Zoom/sync/portal fresh layer.
 * Dedupe vs R20-34 checklist + review23 tests: R34 fixed the
 * extractor's grammar-evidence patterns (real ä/ü) but left the
 * OUTPUT strings mojibake (EXTENDED explanations, KNOWN topics/
 * explanations/difficulty, draft homework/summary/follow-up text,
 * storage banner, summary export, masked token bullets) and the
 * title/dump guards matching ONLY mojibake, so real UTF-8
 * "Übungen und Aktivitäten:" / "ملخص" / "•" / "؟" slipped through.
 * Draft grammar still invented topics from loose corpus hits
 * (den/dem/im + ordinary verbs) despite strong-evidence rule, and
 * explicit homework regex only knew mojibake واجب/übung.
 * Lead R34: firebaseCloudSync homework tombstone readers used raw
 * deleted===true / truthy deleted — variant-deleted homework stayed
 * live for kids, deleted:'false' hid live homework.
 * Fresh: mergeEngine variant tombstone kinds (' Group ',
 * 'homework-assignment') own-purged but never cascaded to
 * students/lessons/homework/submissions.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round35GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
const eq = (a: any, b: any, m: string) => assert.equal(a, b, m);
const MOJI = /[ÃØÙâðŸ]/;
const noMoji = (s: string, m: string) => assert.ok(!MOJI.test(s), `${m}: ${s}`);

const grain: any = await import('../services/grainService');

// --- 1) title/dump guards: real UTF-8 + legacy mojibake both ---
eq(grain.cleanGrainTitleLine('Übungen und Aktivitäten'), '', 'real übungen dump title rejected');
eq(grain.cleanGrainTitleLine('ملخص'), '', 'real ملخص rejected');
eq(grain.cleanGrainTitleLine('Neue Wörter und Redemittel'), '', 'real neue wörter rejected');
eq(grain.cleanGrainTitleLine('• Der Bahnhof'), 'Der Bahnhof', 'real bullet stripped');
eq(grain.cleanGrainTitleLine('„Der Bahnhof“'), 'Der Bahnhof', 'real German quotes stripped');
eq(grain.cleanGrainTitleLine('«Der Bahnhof»'), 'Der Bahnhof', 'real «» stripped');
eq(grain.cleanGrainTitleLine('هل فهمت؟ نعم فهمت'), 'هل فهمت', 'arabic ؟ splits sentence');
eq(grain.isGrainContentDump('Übungen und Aktivitäten: Seite 5'), true, 'real dump detected');
eq(grain.isGrainContentDump('Neue Wörter und Redemittel: der Zug'), true, 'real dump 2');
// legacy mojibake still harmless
eq(grain.cleanGrainTitleLine('Ã¼bungen und aktivitÃ¤ten'), '', 'legacy mojibake title still rejected');
eq(grain.isGrainContentDump('Ã¼bungen und aktivitÃ¤ten: x'), true, 'legacy dump still detected');

// --- 2) EXTENDED explanations are real UTF-8 output ---
const ext = grain.extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Lehrer: Heute Akkusativ und Dativ. Wechselpräpositionen üben wir. Präteritum war gestern. Nebensätze mit weil. Modalverben auch. Trennbare Verben und Imperativ. Das Perfekt mit Partizip II.',
});
assert.ok(ext.grammatik.length >= 6, `grammar topics: ${ext.grammatik.length}`);
for (const g of ext.grammatik) {
  noMoji(g.topic, 'topic real utf8');
  noMoji(g.explanationDe, 'explanationDe real utf8');
  if (g.explanationAr) {
    noMoji(g.explanationAr, 'explanationAr real utf8');
    assert.match(g.explanationAr, /[\u0600-\u06FF]/, 'explanationAr is Arabic');
  }
}
assert.ok(ext.grammatik.some((g: any) => /verändern|Präpositionen|Präteritum|für/.test(g.explanationDe)),
  'german umlauts real in explanations');
// negation still not evidence; ordinary usage still not grammar
const neg = grain.extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Lehrer: Kein Akkusativ heute, wir spielen ein Spiel. Ich kann den Zug sehen, weil ich krank war.',
});
eq(neg.grammatik.length, 0, 'negated/ordinary usage invents no grammar');

const offeneAr = grain.extractStructuredGermanLessonContentDeterministically({
  part1Text: 'Lehrer: الجزء دا غير واضح وهنعمل مراجعة الحصة القادمة.',
});
assert.ok(offeneAr.offenePunkte.length >= 1, `arabic offene cues: ${JSON.stringify(offeneAr.offenePunkte)}`);

// --- 3) draft path: KNOWN topics real, strong evidence only, hw real ---
const rec = (title: string, excerpt: string): any => ({
  id: 'rec35', title, aiSummaryExcerpt: excerpt,
  startDatetime: '2026-12-20T10:00:00.000Z', durationMinutes: 40, durationSeconds: 2400,
});
const loose = await grain.generateEducationalDraftForRecording(
  rec('Hobbys und Freizeit', 'Wir sprechen über Hobbys. Ich sehe den Mann und spiele mit dem Ball im Park. Wir können morgen kommen und wollen spielen.'),
  { includeTranscriptAnalysis: false, composeSummary: false, students: [{ id: 's1', name: 'Kid' }] },
);
eq(loose.success, true, 'loose draft generated');
eq(loose.draft.grammar.length, 0, 'loose corpus hits (den/dem/im/können) invent no draft grammar');
noMoji(JSON.stringify(loose.draft), 'loose draft no mojibake anywhere');

const strong = await grain.generateEducationalDraftForRecording(
  rec('Akkusativ und Wechselpräpositionen', 'Heute Akkusativ geübt. Wechselpräpositionen erklärt. الواجب: حل صفحة ٥ في الكتاب.'),
  { includeTranscriptAnalysis: false, composeSummary: false, students: [{ id: 's1', name: 'Kid' }] },
);
eq(strong.success, true, 'strong draft generated');
assert.ok(strong.draft.grammar.length >= 2, `named grammar kept: ${strong.draft.grammar.map((g: any) => g.topic)}`);
for (const g of strong.draft.grammar) {
  eq(g.explicit, true, 'draft grammar explicit');
  noMoji(g.topic + g.explanationAr + g.explanationDe + (g.possibleLearnerDifficulties || []).join(' '), 'KNOWN strings real');
  assert.match(g.explanationAr, /[\u0600-\u06FF]/, 'KNOWN explanationAr Arabic');
}
assert.ok(strong.draft.homework.some((h: any) => h.assignmentKind === 'explicitly_assigned_in_lesson'),
  'real Arabic واجب/حل صفحة homework detected explicit');
noMoji(JSON.stringify(strong.draft), 'strong draft no mojibake anywhere');
assert.match(strong.draft.whatWasCoveredAr, /ملخص|تمت|حصة/, 'summary Ar real');
assert.match(strong.draft.studentFollowUps.s1.cautiousObservationAr, /موضوع/, 'follow-up Ar real');

// negated named grammar in summary is not evidence
const negDraft = await grain.generateEducationalDraftForRecording(
  rec('Spiele', 'Kein Akkusativ heute, nur Spiele und Lieder.'),
  { includeTranscriptAnalysis: false, composeSummary: false },
);
eq(negDraft.draft.grammar.length, 0, 'negated Akkusativ not draft grammar');

// --- 4) source sweep: no mojibake in output-string sections ---
const src = readFileSync(new URL('../services/grainService.ts', import.meta.url), 'utf8');
for (const needle of ['grain_pat_â', 'ØªØ¹Ø°Ø± Ø­ÙØ¸', 'ðŸ“š', 'ÙŠØ±Ø¬Ù‰ Ø¥Ø¯Ø®Ø§Ù„', 'Ø§ÙØªØ¨ Ø¬Ù…Ù„Ø©']) {
  assert.ok(!src.includes(needle), `output mojibake gone: ${needle}`);
}
assert.ok(src.includes('grain_pat_••••••••'), 'masked token real bullets');
assert.ok(src.includes('تعذر حفظ التسجيلات'), 'storage banner real Arabic');

// --- 5) firebaseCloudSync homework tombstone readers ---
// (parallel R35 team landed isHomeworkDocGone in this file; collect
// and pin its behavior + that no raw readers remain)
const fb: any = await import('../shared/firebaseCloudSync');
eq(typeof fb.isHomeworkDocGone, 'function', 'helper exported');
for (const gone of [
  { deleted: true }, { deleted: 'true' }, { deleted: 'yes' }, { deleted: 1 },
  { deleted: 'نعم' }, { isDeleted: 'نعم' }, { status: ' Deleted ' }, { status: 'محذوف' },
  { deletedAt: '2026-12-01' }, { revoked: true }, { revoked: 'true' },
  { isActive: 'false', status: 'open' }, { isActive: false },
  { status: ' Closed ' }, { status: 'مغلق' }, { archived: 'yes' },
]) eq(fb.isHomeworkDocGone(gone), true, `gone ${JSON.stringify(gone)}`);
for (const live of [
  {}, { deleted: false }, { deleted: 'false' }, { deleted: 'لا' },
  { status: 'open' }, { deletedAt: 'لا' }, { revoked: 'false' },
  { isActive: true, deleted: 'false', status: 'open' }, null, undefined,
]) eq(fb.isHomeworkDocGone(live), false, `live ${JSON.stringify(live)}`);
const fbSrc = readFileSync(new URL('../shared/firebaseCloudSync.ts', import.meta.url), 'utf8');
assert.ok(!/(parsed|assignment|rawData|existingData|fields)( as any)?\)?\.deleted === true/.test(fbSrc),
  'no raw deleted===true homework readers left');
assert.ok(!/!\(parsed as any\)\.deleted|!parsed\.deleted/.test(fbSrc), 'no truthy deleted readers left');

// --- 6) mergeEngine variant tombstone cascade ---
const merge: any = await import('../services/sync/mergeEngine');
const ws: any = {
  groups: [{ id: 'g1', name: 'G' }, { id: 'g2', name: 'Live' }],
  students: [{ id: 's1', groupId: 'g1' }, { id: 's2', groupId: 'g2' }],
  lessons: [{ id: 'l1', groupId: 'g1' }, { id: 'l2', groupId: 'g2' }],
  homeworkAssignments: [
    { id: 'hw1', groupId: 'g1' }, { id: 'hw2', groupId: 'g2' }, { id: 'hw3', groupId: 'g2' },
  ],
  homeworkSubmissions: [
    { id: 'sub1', assignmentId: 'hw3' }, { id: 'sub2', assignmentId: 'hw2' },
  ],
  recentlyDeleted: {
    students: [], groups: [], lessons: [],
    purgedRecords: [
      { id: ' g1 ', type: ' Group ', purgedAt: '2026-12-01T00:00:00.000Z', originRevision: '٧' },
      { id: 'hw3', type: 'homework-assignment', purgedAt: '2026-12-01T00:00:00.000Z' },
    ],
  },
};
merge.enforcePurgedTombstonesOnWorkspace(ws);
eq(ws.groups.map((g: any) => g.id).join(','), 'g2', 'variant group tombstone purges group');
eq(ws.students.map((s: any) => s.id).join(','), 's2', 'variant group cascades to students');
eq(ws.lessons.map((l: any) => l.id).join(','), 'l2', 'variant group cascades to lessons');
eq(ws.homeworkAssignments.map((h: any) => h.id).join(','), 'hw2', 'variant group+assignment cascade homework');
eq(ws.homeworkSubmissions.map((s: any) => s.id).join(','), 'sub2', 'variant assignment cascades submissions');

const merged = merge.mergeEntities(
  [{ id: 'hw9', groupId: 'g9', updatedAt: 1 }, { id: 'hw10', groupId: 'g2', updatedAt: 1 }],
  [],
  { entityTypeName: 'homeworkAssignments', purgedRecords: [{ id: 'g9', type: 'groups', purgedAt: '2026-12-01T00:00:00.000Z' }] },
);
eq(merged.merged.map((h: any) => h.id).join(','), 'hw10', 'mergeEntities plural group tombstone cascades homework');

console.log('review23Round35GrainSync: all checks passed');
