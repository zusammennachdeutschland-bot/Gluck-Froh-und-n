import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  cleanGrainTitleLine,
  isGrainContentDump,
  formatExtractedLessonContentSummary,
  extractStructuredGermanLessonContentDeterministically,
  applyExtractedLessonContentToLesson
} from '../services/grainService.js';

// Asser 2026-12-10: Behandelter Stoff filled with raw Grain dump;
// Abdo wants a few short title lines, title only.
const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');

assert.equal(cleanGrainTitleLine('**Thema der Stunde: Akkusativ**\n• „Ich bin jetzt in Klasse vier.“'), 'Akkusativ');
assert.equal(cleanGrainTitleLine('Übungen und Aktivitäten:'), '');
assert.ok(cleanGrainTitleLine('x '.repeat(100)).length <= 80);
assert.equal(isGrainContentDump('Übungen und Aktivitäten:\n• a\nOffene Punkte:\n• b'), true);
assert.equal(isGrainContentDump('Akkusativ + Wortschatz'), false);

const core: any = {
  themaDerStunde: 'Akkusativ und Wortschatz',
  behandelteInhalte: ['„Ich habe immer eine Eins in Mathe.“'],
  neueWoerterUndRedemittel: [{ german: 'Nummer', article: 'die' }],
  grammatik: [{ topic: 'Akkusativ', explanationDe: 'x' }],
  beispiele: ['Ich bin jetzt in Klasse vier.'],
  uebungenUndAktivitaeten: ['Dialog'],
  offenePunkte: ['Wie geht es dir?']
};
const formatted = formatExtractedLessonContentSummary(core);
assert.equal(formatted, 'Akkusativ und Wortschatz');
assert.ok(!/Übungen|Offene|Ich bin/.test(formatted));

const extracted = extractStructuredGermanLessonContentDeterministically({
  lessonTitle: 'Asser_Samy Lektion',
  part1Text: 'Thema der Stunde: Lieblingsfach und Verben. Ich habe immer eine Eins in Mathe. Übung: Dialog. Wie geht es dir?'
});
assert.ok(extracted.formattedLessonSummaryDe.length <= 80);
assert.ok(!/Übungen|Offene Punkte/.test(extracted.formattedLessonSummaryDe));

// Old dump migrates to title only even with same fingerprint.
const dump = 'Behandelte Inhalte:\n• „Ich bin jetzt in Klasse vier.“\n\nÜbungen und Aktivitäten:\n• Dialog\n\nOffene Punkte:\n• Wie geht es dir?';
const lesson: any = {
  id: 'les_asser', title: 'Asser_Samy Lektion', duration: 60,
  whatWasTaught: dump,
  grainMeta: {
    recordingId: 'rec1', recordingTitle: 'Asser', startTimestamp: '2026-12-10T19:00:00Z',
    durationMinutes: 60, recordingUrl: 'https://grain.com/share/recording/rec1',
    source: 'zoom', matchingStatus: 'confirmed', confirmedLessonId: 'les_asser',
    lastSyncedAt: '2026-12-10T20:00:00Z',
    extractedLessonContent: {
      ...core, formattedLessonSummaryDe: dump,
      sourceRecordingIds: ['rec1'], sourceContentFingerprint: 'fp1',
      extractedAt: '2026-12-10T20:00:00Z', transcriptStatus: 'complete', partCount: 1
    }
  }
};
const res = applyExtractedLessonContentToLesson(lesson, {
  ...core, formattedLessonSummaryDe: core.themaDerStunde,
  sourceRecordingIds: ['rec1'], sourceContentFingerprint: 'fp1',
  extractedAt: '2026-12-10T20:00:00Z', transcriptStatus: 'complete', partCount: 1
} as any);
assert.equal(res.lessonPatch.whatWasTaught, 'Akkusativ und Wortschatz');

// Picker (title picker 2026-12-11 17:02 EET; homework picker + card
// declutter 2026-12-11 19:40 EET): the AI lecture options are the only
// Grain text that goes into the report — one tap writes ONLY the chosen
// German title into "Behandelter Stoff", one tap writes ONLY the chosen
// Arabic homework into "Nächste Hausaufgabe", never auto-applied. The
// long summary paragraph is GONE from the card (no explanation, no
// "Hausaufgabe: ..." line) and the personalize re-run went with it.
// The picker only fetches the recording, fills the recording link, and
// shows the title + homework option lists.
const picker = read('src/components/GrainTitlePicker.tsx');
assert.ok(!picker.includes('summaryOptions'), 'no old title-choice list remains');
assert.ok(!picker.includes('handlePick'), 'no old title-pick handler remains');
assert.ok(picker.includes('onApplyLectureTitle'), 'one-tap German title apply');
assert.ok(!picker.includes('onApplyLectureSummary'), 'no long-summary apply remains');
assert.ok(picker.includes('onApplyLectureHomework'), 'one-tap Arabic homework apply');
assert.ok(picker.includes('لم يُذكر واجب في المحاضرة'), 'honest no-homework line on the card');
assert.ok(!picker.includes('handlePersonalize'), 'no personalize re-run — the paragraph it re-worded is gone');
assert.ok(!picker.includes('{composed.explainedAr}'), 'no long explanation paragraph rendered on the card');
const modal = read('src/components/LessonControlModal.tsx');
assert.ok(modal.includes('handleApplyLectureTitle'), 'modal applies the chosen German title only');
assert.ok(!modal.includes('isGrainContentDump'), 'no Grain-dump rewriting on load');
assert.ok(!modal.includes('ReportPresetPicker'), 'no preset chips in the report');

// WhatsApp direct: file:// -> content:// via FileProvider + grant.
const plugin = read('android/app/src/main/java/com/glueck/app/WhatsAppDirectSharePlugin.java');
assert.ok(plugin.includes('FileProvider.getUriForFile'), 'content URI conversion');
assert.ok(plugin.includes('grantUriPermission'), 'explicit grant to WhatsApp package');
assert.ok(plugin.includes('@s.whatsapp.net'), 'jid for parent chat');
const share = read('src/utils/reportCardShare.ts');
assert.ok(share.includes('which WhatsApp app holds the group'), 'group: WhatsApp-targeted via invite link, not random sheet');
assert.ok(share.includes('console.warn'), 'direct failure reason logged, not silent');
assert.ok(read('android/app/src/main/res/xml/file_paths.xml').includes('files-path'), 'internal files shareable');

console.log('grainTitleOnly20261210 PASS');
