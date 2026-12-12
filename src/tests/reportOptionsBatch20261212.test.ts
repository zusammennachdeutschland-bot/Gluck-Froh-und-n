/**
 * Abdo's comment batch 2026-12-12:
 *  1. AI homework options written in Egyptian Arabic.
 *  2. More homework options (up to 8, like the title options).
 *  3. More explanation/title options (8 asked, up to 8 kept).
 *  4. Multi-select in BOTH homework and what-was-explained — selected
 *     items combine into the report field in option order.
 *  5. One build number only (Build # = versionCode number) everywhere
 *     version/build is displayed; no v3.0.0, no run-number Build #.
 *  6. Update banner: simple card, short line, theme colours (no amber).
 *  7. Morning dispatch button: smaller (32px), hollow/outline, theme.
 * Honesty rules kept: homework only if actually assigned, never
 * invented; grammar title only for genuine grammar lessons.
 */
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildLectureSummaryPrompt,
  parseLectureTitleOptions,
  parseLectureHomeworkOptions,
  combineLectureTitleSelection,
  combineLectureHomeworkSelection
} from '../services/grainSummaryComposer';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readSrc = (rel: string): string => readFileSync(join(root, rel), 'utf8');

// 1+2+3: prompt asks Egyptian-Arabic homework, up to 8 of each.
const prompt = buildLectureSummaryPrompt({
  title: 'Test',
  aiSummary: 'summary',
  transcript: 'transcript',
  participants: ['A', 'B']
});
assert.ok(prompt.includes('العربية المصرية'), 'homework options must be Egyptian Arabic');
assert.ok(prompt.includes('مش بالفصحى'), 'prompt must forbid formal Arabic for homework');
assert.ok(prompt.includes('8 عناوين'), 'prompt asks for 8 title options');
assert.ok(prompt.includes('حتى 8 خيارات'), 'prompt asks for up to 8 homework options');
assert.ok(
  prompt.includes('حصة قواعد فعلاً'),
  'grammar title only for genuine grammar lessons'
);
assert.ok(prompt.includes('ضع []'), 'no homework assigned -> [] (never invented)');

// Parsers keep up to 8.
const titles = parseLectureTitleOptions(
  Array.from({ length: 10 }, (_, i) => `Titel Nummer ${i} hier`)
);
assert.equal(titles.length, 8, 'title parser keeps up to 8 options');
const homework = parseLectureHomeworkOptions(
  Array.from({ length: 10 }, (_, i) => `حلّ تمرين رقم ${i} في الكتاب`)
);
assert.equal(homework.length, 8, 'homework parser keeps up to 8 options');

// 4: multi-select combine, option order, empty selection clears.
assert.equal(
  combineLectureTitleSelection(['A B', 'C D', 'E F'], ['E F', 'A B']),
  'A B + E F',
  'titles combine in option order'
);
assert.equal(combineLectureTitleSelection(['A B'], []), '', 'empty title selection -> empty');
assert.equal(
  combineLectureHomeworkSelection(['حلّ صفحة 12', 'احفظ الكلمات', 'اكتب الجمل'], ['اكتب الجمل', 'حلّ صفحة 12']),
  'حلّ صفحة 12؛ اكتب الجمل',
  'homework combines in option order'
);
assert.equal(combineLectureHomeworkSelection(['حلّ صفحة 12'], []), '', 'empty homework selection -> empty');

// Picker wiring: toggle handlers + multi-select labels, no disabled lock.
const picker = readSrc('src/components/GrainTitlePicker.tsx');
assert.ok(picker.includes('handleToggleLectureTitle'), 'picker toggles titles');
assert.ok(picker.includes('handleToggleLectureHomework'), 'picker toggles homework');
assert.ok(picker.includes('اختر واحداً أو أكثر'), 'picker says pick one or more');
assert.ok(!picker.includes('disabled={applied}'), 'selected options stay tappable (deselect)');

// 5: one build number everywhere.
const settings = readSrc('src/components/SettingsView.tsx');
assert.ok(!settings.includes('v{appVersionDisplay}'), 'Settings shows no v-version number');
assert.ok(settings.includes('Build #{appBuildNumberDisplay}'), 'Settings shows Build #');
const card = readSrc('src/components/AppUpdateCard.tsx');
assert.ok(!card.includes("v{version"), 'update card shows no v-version number');
assert.ok(card.includes('latest.versionCode'), 'update card Build # is the versionCode number');
assert.ok(!card.includes('latest.runNumber'), 'update card never shows run number as Build #');
const banner = readSrc('src/components/AppUpdateBanner.tsx');
assert.ok(banner.includes('pending.versionCode'), 'banner Build # is the versionCode number');
assert.ok(!banner.includes('runNumber'), 'banner never shows run number');
const alert = readSrc('src/shared/appUpdateAlert.ts');
assert.ok(!alert.includes('latest.runNumber'), 'notification never shows run number as Build #');

// 6: banner simple + theme colours, no amber/yellow.
assert.ok(!banner.includes('amber'), 'banner has no fixed amber/yellow');
assert.ok(banner.includes('bg-primary-soft'), 'banner uses theme primary-soft');
assert.ok(banner.includes('في تحديث جديد'), 'banner line is short');

// 7: dispatch button smaller, hollow/outline, theme.
const morning = readSrc('src/components/MorningConfirmButton.tsx');
assert.ok(morning.includes('w-8 h-8'), 'dispatch button is 32px');
assert.ok(
  morning.includes('bg-transparent') && morning.includes('border-primary'),
  'dispatch button is hollow/outline in theme colour'
);
assert.ok(!morning.includes("backgroundColor: 'var(--primary)'"), 'dispatch button is not filled');
// Dark-mode contrast: dark accents set --primary to #ffffff, so a filled
// primary button with a white icon is a white blob (Abdo screenshot
// 2026-12-12). Outline + primary icon stays visible in both themes, and
// the banner's filled update button uses --primary-fg text.
assert.ok(banner.includes('text-primary-fg'), 'banner update button text contrasts in dark mode');

// 8: Schüler & Gruppen top icon buttons follow the theme (Abdo
// 2026-12-12 screenshot): no fixed slate/indigo/emerald in the header
// row; surface + primary icon tokens instead.
const students = readSrc('src/components/StudentsView.tsx');
const headerRow = students.slice(
  students.indexOf('1. Add Student'),
  students.indexOf('Segment Switcher Tabs')
);
assert.ok(headerRow.length > 0, 'students header row found');
for (const fixed of ['slate-', 'indigo-', 'emerald-']) {
  assert.ok(!headerRow.includes(fixed), `students header buttons must not use fixed ${fixed} colours`);
}
assert.ok(headerRow.includes('text-primary'), 'students header icons use theme primary');
assert.ok(headerRow.includes('bg-surface'), 'students header buttons use theme surface');

// 9: dark-mode sheets (Abdo 2026-12-12 screenshots): sheet headers are
// surface + text-main (gradient-primary + white text was a white bar
// with invisible title under dark white/black accents), and the AMOLED
// primary glow is off for white/black accents (white-blob buttons).
for (const rel of [
  'src/components/AddGroupModal.tsx',
  'src/components/AddLessonModal.tsx',
  'src/components/AddStudentModal.tsx',
  'src/components/AiImportModal.tsx'
]) {
  const src = readSrc(rel);
  assert.ok(
    !src.includes('bg-gradient-to-r from-primary to-primary-hover px-3.5'),
    `${rel} sheet header must not be gradient-primary with white text`
  );
}
const css = readSrc('src/index.css');
assert.ok(
  css.includes('.amoled.accent-white .bg-primary'),
  'AMOLED glow disabled for white/black accents'
);

console.log('✅ reportOptionsBatch20261212: all assertions passed');
