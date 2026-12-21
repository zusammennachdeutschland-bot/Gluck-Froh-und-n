/**
 * Review 14 stream D — games/UI/report-card: problems 56–68.
 * Behavioral where a pure seam exists; source pins for React wiring.
 * Run: npx tsx src/tests/review14Ui.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  capUltimateTicTacToeScore,
  computeSpaceDefenseMaxScore,
  handleGameKeyActivate,
  pickGameText,
  resolveMemoryPairCount,
  ULTIMATE_TICTACTOE_MAX_SCORE
} from '../shared/components/games/useTemplateGameQuestions';
import { isQuestionTimerSupported } from '../shared/components/LernstudioGameSetupScreen';
import { validateCertificateForm } from '../utils/certificateUtils';
import { uniqueStorageFileName } from '../services/downloadedFilesService';
import { graphemeClusters, loadReportCardFontCss, wrapCardText } from '../utils/reportCardImage';
import { buildWhatsAppUrl } from '../utils/phoneUtils';
import { normalizeSearchText } from '../utils/nameUtils';
import { filterLernstudioSetsByQuery } from '../shared/lernstudioTranslations';
import { filterGrainLibraryEntries } from '../services/grainRecordingStatus';

(globalThis as any).__TEST_ENV__ = true;
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// 56 — scores never pass the declared maximum
check('56 Space Defense max = true attainable streak total', () => {
  assert.equal(computeSpaceDefenseMaxScore(0), 0);
  assert.equal(computeSpaceDefenseMaxScore(1), 130);
  // 10 targets, perfect streak: sum(100+30k, k=1..10) = 2650 (old cap 1500)
  assert.equal(computeSpaceDefenseMaxScore(10), 2650);
  assert.ok(computeSpaceDefenseMaxScore(10) > 10 * 150);
  const src = read('src/shared/components/games/LernstudioSpaceDefenseGame.tsx');
  assert.ok(src.includes('maxScore: computeSpaceDefenseMaxScore(total)'));
});
check('56 Ultimate TicTacToe score capped at declared 400', () => {
  assert.equal(ULTIMATE_TICTACTOE_MAX_SCORE, 400);
  assert.equal(capUltimateTicTacToeScore(200 + 20 * 25), 400);
  assert.equal(capUltimateTicTacToeScore(200 + 20 * 5), 300);
  assert.equal(capUltimateTicTacToeScore(-5), 0);
  const src = read('src/shared/components/games/LernstudioUltimateTicTacToeGame.tsx');
  assert.ok(src.includes('capUltimateTicTacToeScore('));
  assert.ok(src.includes('maxScore: ULTIMATE_TICTACTOE_MAX_SCORE'));
});

// 57 — Memory pairs follow the chosen question count
check('57 memory pairs = question count, difficulty only as fallback', () => {
  assert.equal(resolveMemoryPairCount(5, 'medium'), 5);
  assert.equal(resolveMemoryPairCount(10, 'easy'), 10);
  assert.equal(resolveMemoryPairCount(15, 'hard'), 15);
  assert.equal(resolveMemoryPairCount(40, 'medium'), 20); // board cap
  assert.equal(resolveMemoryPairCount(undefined, 'easy'), 4);
  assert.equal(resolveMemoryPairCount(undefined, 'medium'), 6);
  assert.equal(resolveMemoryPairCount(0, 'hard'), 8);
  const src = read('src/shared/components/games/LernstudioMemoryGame.tsx');
  assert.ok(src.includes('resolveMemoryPairCount(gameConfig?.questionCount, difficulty)'));
});

// 58 — timer only offered to timer-consuming games
check('58 question timer supported only by template-session games', () => {
  for (const m of ['bridge_builder', 'word_wash', 'team_auction', 'submarine_explore']) {
    assert.equal(isQuestionTimerSupported(m), true, m);
  }
  for (const m of ['memory', 'space_defense', 'ultimate_tictactoe', 'balloon_pop', 'wheel', 'tictactoe']) {
    assert.equal(isQuestionTimerSupported(m), false, m);
  }
  const src = read('src/shared/components/LernstudioGameSetupScreen.tsx');
  assert.ok(src.includes('timerSeconds: isQuestionTimerSupported(gameModeId) ? timerSeconds : 0'));
  assert.ok(src.includes('{isQuestionTimerSupported(gameModeId) && ('));
});

// 59 — certificate form validation
check('59 certificate validation: arabic name / date / archived', () => {
  const base = { language: 'de' as const, student: { status: 'active' }, recipientName: 'Ahmed Ali', issueDate: '2026-12-01', today: '2026-12-16' };
  assert.equal(validateCertificateForm(base), null);
  assert.equal(validateCertificateForm({ ...base, recipientName: 'أحمد علي' }), 'arabic_name_in_latin_certificate');
  // Integrator: a blank name is now 'recipient_name_required' in any
  // language; 'latin_name_required' is only for a non-Latin name on a
  // Latin-script certificate.
  assert.equal(validateCertificateForm({ ...base, recipientName: '  ' }), 'recipient_name_required');
  assert.equal(validateCertificateForm({ ...base, language: 'ar', recipientName: 'أحمد علي' }), null);
  assert.equal(validateCertificateForm({ ...base, issueDate: '' }), 'issue_date_required');
  assert.equal(validateCertificateForm({ ...base, issueDate: '2026-02-31' }), 'issue_date_invalid');
  assert.equal(validateCertificateForm({ ...base, issueDate: '2027-01-01' }), 'issue_date_future');
  assert.equal(validateCertificateForm({ ...base, student: { status: 'archived' } }), 'student_archived');
  assert.equal(validateCertificateForm({ ...base, student: { status: 'archived' }, isEditingExisting: true }), null);
  assert.equal(validateCertificateForm({ ...base, student: null }), 'student_missing');
  const src = read('src/components/certificates/CreateCertificateModal.tsx');
  assert.ok(src.includes('validateCertificateForm({'));
});

// 60 — filename collisions uniquified, never overwrite
check('60 unique storage file name suffixes past taken names', () => {
  assert.equal(uniqueStorageFileName('Cert_Ahmed.pdf', []), 'Cert_Ahmed.pdf');
  assert.equal(uniqueStorageFileName('Cert_Ahmed.pdf', ['Cert_Ahmed.pdf']), 'Cert_Ahmed (2).pdf');
  assert.equal(
    uniqueStorageFileName('Cert_Ahmed.pdf', ['cert_ahmed.pdf', 'Cert_Ahmed (2).pdf']),
    'Cert_Ahmed (3).pdf'
  );
  assert.equal(uniqueStorageFileName('Report_Card.png', ['Report_Card.png', 'Report_Card (2).png']), 'Report_Card (3).png');
  const src = read('src/services/downloadedFilesService.ts');
  assert.ok(src.includes('uniqueStorageFileName('));
  assert.ok(src.includes('Filesystem.stat({'));
});

// 62 — stage-manager WhatsApp link normalizes local/Eastern-Arabic numbers
check('62 WhatsApp url: local, +20 011, Eastern Arabic digits', () => {
  assert.equal(buildWhatsAppUrl('01120980854'), 'https://wa.me/201120980854');
  assert.equal(buildWhatsAppUrl('+20 011 2098 0854'), 'https://wa.me/201120980854');
  assert.equal(buildWhatsAppUrl('٠١١٢٠٩٨٠٨٥٤'), 'https://wa.me/201120980854');
  assert.equal(buildWhatsAppUrl('1120980854'), 'https://wa.me/201120980854');
  for (const f of ['StageCommunicationView', 'HodHubView']) {
    assert.ok(read(`src/components/${f}.tsx`).includes('buildWhatsAppUrl('), f);
  }
  assert.ok(!read('src/components/StageCommunicationView.tsx').includes("replace(/\\D/g, '')"));
});

// 63 — search folds German/Arabic letter variants
check('63 search normalization: schon/schön, ة/ه, ß', () => {
  assert.equal(normalizeSearchText('schön'), normalizeSearchText('schon'));
  assert.equal(normalizeSearchText('Schön'), 'schon');
  assert.equal(normalizeSearchText('مدرسة'), normalizeSearchText('مدرسه'));
  assert.equal(normalizeSearchText('Straße'), 'strasse');
  assert.equal(normalizeSearchText('مؤمن'), normalizeSearchText('مومن'));
  const sets = [{ title: 'Wohnen', items: [{ german: 'schön', arabic: 'جميل' }] }] as any[];
  assert.equal(filterLernstudioSetsByQuery(sets, 'schon').length, 1);
  assert.equal(filterLernstudioSetsByQuery(sets, 'جميل').length, 1);
  assert.equal(filterLernstudioSetsByQuery(sets, 'xyz').length, 0);
});

// 64 — Grain filter: segment titles + historical membership
check('64 grain filter finds segment titles and moved students', () => {
  const entry: any = {
    id: 'e1',
    title: 'Adam Group Teil 1',
    startDatetime: '2026-12-10T15:00:00.000Z',
    dateYmd: '2026-12-10',
    segments: [
      { slot: 'part1', recordingId: 'r1', title: 'Adam Group Teil 1', zoomMeetingId: '111' },
      { slot: 'part2', recordingId: 'r2', title: 'Wohnen Wiederholung', zoomMeetingId: '222' }
    ],
    lifecycleStatus: 'lesson_extraction_completed',
    participantNames: ['Adam'],
    recognition: {
      group: { id: 'g_old', name: 'Adam Group' },
      groupName: 'Adam Group',
      lesson: {
        id: 'l1', groupId: 'g_old', groupName: 'Adam Group', title: 'Adam Group',
        report: { studentAttendance: { stu_moved: 'present' } }
      }
    }
  };
  const moved: any = {
    id: 'stu_moved', name: 'Moved', groupId: 'g_new',
    previousGroupIds: ['g_old'], groupHistory: [{ groupId: 'g_old' }]
  };
  assert.equal(filterGrainLibraryEntries([entry], { searchQuery: 'Wiederholung' }).length, 1);
  assert.equal(filterGrainLibraryEntries([entry], { searchQuery: '222' }).length, 1);
  assert.equal(filterGrainLibraryEntries([entry], { searchQuery: 'adam group' }).length, 1);
  assert.equal(
    filterGrainLibraryEntries([entry], { studentFilter: 'stu_moved', students: [moved] }).length, 1
  );
  const stranger: any = { id: 'stu_x', name: 'X', groupId: 'g_other' };
  assert.equal(
    filterGrainLibraryEntries([entry], { studentFilter: 'stu_x', students: [stranger] }).length, 0
  );
});

// 65 — back arrow points right in RTL, left in LTR (no reversed pattern left)
check('65 no reversed ArrowLeft back pattern in games/setup/portal', () => {
  const dir = join(root, 'src/shared/components/games');
  const files = readdirSync(dir).filter((f) => f.endsWith('.tsx'))
    .map((f) => `src/shared/components/games/${f}`);
  files.push('src/shared/components/LernstudioGameSetupScreen.tsx');
  files.push('src/shared/components/LernstudioGamesPortalView.tsx');
  let arrows = 0;
  for (const f of files) {
    const src = read(f);
    assert.ok(!/<ArrowLeft[^>]*isRtl \? '' : 'rotate-180'/.test(src), f);
    arrows += (src.match(/<ArrowLeft[^>]*isRtl \? 'rotate-180' : ''/g) || []).length;
  }
  assert.ok(arrows >= 33, `expected >=33 corrected arrows, got ${arrows}`);
});

// 66 — keyboard/screen-reader access + 44px targets
check('66 key activation helper + accessible game elements', () => {
  let n = 0;
  const ev = (key: string) => ({ key, preventDefault: () => { n += 100; } });
  handleGameKeyActivate(ev('Enter'), () => { n += 1; });
  handleGameKeyActivate(ev(' '), () => { n += 1; });
  handleGameKeyActivate(ev('Tab'), () => { n += 1; });
  assert.equal(n, 202);
  const pins: Array<[string, string]> = [
    ['LernstudioBalloonPopGame', 'aria-label={isArticleMode && balloon.article'],
    ['LernstudioMemoryGame', "aria-label={isShown ? card.content"],
    ['LernstudioSpaceDefenseGame', 'aria-label={ship.item.german}'],
    ['LernstudioWhackAMoleGame', 'aria-label={hole.item.german}'],
    ['LernstudioWordNinjaGame', 'aria-label={fruit.text}'],
    ['LernstudioWheelGame', 'aria-label={chunk}']
  ];
  for (const [f, pin] of pins) {
    const src = read(`src/shared/components/games/${f}.tsx`);
    assert.ok(src.includes('role="button"') && src.includes(pin) && src.includes('handleGameKeyActivate'), f);
  }
  // template speak buttons + back buttons carry 44px targets
  const bridge = read('src/shared/components/games/LernstudioBridgeBuilderGame.tsx');
  assert.ok(bridge.includes("aria-label={isRtl ? 'نطق الكلمة'"));
  assert.ok(bridge.includes('min-w-[44px] min-h-[44px]'));
});

// 67 — template games follow app language
check('67 template games localized via pickGameText', () => {
  assert.equal(pickGameText('ar', 'أ', 'A', 'Ä'), 'أ');
  assert.equal(pickGameText('de', 'أ', 'A', 'Ä'), 'Ä');
  assert.equal(pickGameText('en', 'أ', 'A', 'Ä'), 'A');
  assert.equal(pickGameText(undefined, 'أ', 'A', 'Ä'), 'A');
  const tpl = ['BridgeBuilder','ColorMaster','FactoryMachine','FollowClues','IslandCrossing',
    'PitStop','PuzzleMasters','RobotRepair','RocketCountdown','SpaceFleet','Submarine',
    'TargetAttack','TeamAuction','TowerArchitects','VendingMachine','WordRhythm','WordWash'];
  for (const f of tpl) {
    const src = read(`src/shared/components/games/Lernstudio${f}Game.tsx`);
    assert.ok(src.includes('const tr ='), f);
    assert.ok(!src.includes('النقاط: {score}'), f);
    assert.ok(!/>إعادة اللعب/.test(src), f);
    assert.ok(!src.includes('هذه المجموعة تحتاج إلى كلمات إضافية للعب.</p>'), f);
  }
});

// 68 — report-card wrapping never splits emoji/surrogate pairs
check('68 grapheme-safe wrap and truncation', () => {
  const family = '👨‍👩‍👧‍👦';
  assert.equal(graphemeClusters(family).length, 1);
  const lines = wrapCardText(family.repeat(10), 4, 3);
  for (const line of lines) {
    assert.ok(!/[\uD800-\uDBFF](?![\uDC00-\uDFFF])/.test(line), 'lone high surrogate');
    assert.ok(graphemeClusters(line.replace(/…$/, '')).length <= 4);
  }
  assert.equal(wrapCardText('x'.repeat(100), 30, 3).length, 3);
  assert.deepEqual(wrapCardText('eins zwei drei', 30, 3), ['eins zwei drei']);
});

// 61 — font load retries after a failed first attempt (async, last)
async function fontRetry(): Promise<void> {
  let calls = 0;
  const css = "/* arabic */ @font-face { font-family: 'Cairo'; font-weight: 400; src: url(https://fonts.example/cairo.woff2) format('woff2'); }";
  (globalThis as any).fetch = async (url: string) => {
    calls += 1;
    if (calls === 1) throw new Error('offline');
    if (String(url).includes('css2')) return { ok: true, text: async () => css };
    return { ok: true, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  };
  assert.equal(await loadReportCardFontCss(), '');
  const second = await loadReportCardFontCss();
  assert.ok(second.includes('@font-face'), 'retry after failure loads the font');
  const callsAfterSuccess = calls;
  assert.equal(await loadReportCardFontCss(), second);
  assert.equal(calls, callsAfterSuccess, 'successful load stays cached');
  passed += 1;
  console.log('  ✓ 61 report-card font retries after failure, caches success');
}

fontRetry()
  .then(() => console.log(`\nreview14Ui: ${passed} checks passed`))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
