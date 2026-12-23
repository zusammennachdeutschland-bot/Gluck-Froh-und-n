import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  interpolateTranslation,
  cleanLegacyPlaceholderText,
  cleanLegacyPlaceholderNote,
} from '../utils/translationParams.js';
import { translations } from '../i18n/translations.js';

// Review20 fix team DOCK/NAV + I18N/A11Y (army30 + army31 + army-ui,
// deduped against mobile12 shell). Functional checks for the
// placeholder fix + source pins for nav/a11y changes.

const here = dirname(fileURLToPath(import.meta.url));
const src = (rel: string) => readFileSync(join(here, '..', rel), 'utf8');

console.log('--- review20 fix dock/i18n tests ---');

// Army31 #1: no translation value carries literal ${...} code, in any locale.
for (const [lang, table] of Object.entries(translations)) {
  for (const [key, value] of Object.entries(table as Record<string, string>)) {
    assert.ok(!String(value).includes('${'), `${lang}.${key} still contains \${...}`);
  }
}
// Key parity preserved after the de translation pass.
const counts = Object.values(translations).map((t) => Object.keys(t as object).length);
assert.ok(counts.every((c) => c === counts[0]), `locale key parity: ${counts}`);

// Interpolation: params land, missing params never render raw.
assert.equal(interpolateTranslation('Keep Last {count}', { count: 10 }), 'Keep Last 10');
assert.equal(
  interpolateTranslation('Partial ({selected}/{total})', { selected: 3, total: 9 }),
  'Partial (3/9)',
);
assert.ok(!interpolateTranslation('Keep Last {count}').includes('{'));
assert.ok(!interpolateTranslation('Keep Last ${cnt}').includes('${'));

// Persisted payment notes: leaked code stripped, teacher text kept,
// unrelated ${...} untouched.
assert.equal(
  cleanLegacyPlaceholderText(
    'دفع جزئي مرن (${prorateModalItem.lessonDates.length}/${prorateModalItem.cycleLength} حصص)',
  ),
  'دفع جزئي مرن',
);
assert.equal(
  cleanLegacyPlaceholderText('Flexible prorated payment (${prorateModalItem.lessonDates.length}/8 lessons) — paid cash'),
  'Flexible prorated payment — paid cash',
);
assert.equal(cleanLegacyPlaceholderText('note with ${teacher} text'), 'note with ${teacher} text');
const rec = { id: 'p1', notes: 'Anteilige Zahlung (${prorateModalItem.lessonDates.length} Lektionen)' };
assert.equal(cleanLegacyPlaceholderNote(rec).notes, 'Anteilige Zahlung');
assert.equal(cleanLegacyPlaceholderNote({ id: 'p2', notes: 'ok' }).notes, 'ok');

// Call sites pass real values; load path migrates saved notes.
const backup = src('components/SmartBackupCenter.tsx');
assert.ok(backup.includes("t('auto_keep_last_cnt', { count: cnt })"), 'retention buttons show the count');
assert.ok(backup.includes('selected: selectedCategories.length'), 'partial selection counts passed');
const prorate = src('components/finance/FinanceStudentPayments.tsx');
assert.ok(prorate.includes("notes: t('auto_flexible_prorated_payment_p', { attended:"), 'saved note interpolated');
const ctx = src('context/AppContext.tsx');
assert.ok(ctx.includes('raw.map(cleanLegacyPlaceholderNote)'), 'saved notes migrated at load');
assert.ok(ctx.includes('interpolateTranslation(val, params)'), 't() interpolates');
assert.ok(ctx.includes('document.title ='), 'document title follows language');

// Army30 #2/#6/#7/#11 sidebar.
const sidebar = src('components/desktop/DesktopSidebar.tsx');
assert.ok(sidebar.includes('seenDueIds') && !sidebar.includes('seenDueCount'), 'sidebar due badge is identity-based');
assert.ok(sidebar.includes("aria-current={isActive ? 'page' : undefined}"), 'sidebar aria-current');
assert.ok(sidebar.includes('item.attention && isMinimized'), 'minimized dot only for attention badges');
assert.ok(sidebar.includes('border-e ') && !sidebar.includes('border-r '), 'RTL divider on logical edge');
assert.ok(!sidebar.includes('>Hauptmenü<') && sidebar.includes("'Hauptmenü')"), 'sidebar chrome translated');
assert.ok(sidebar.includes('role="dialog" aria-modal="true"'), 'customize modal is a dialog');
assert.ok(sidebar.includes("e.key === 'Escape'"), 'customize modal Escape closes');

// Army30 #3/#4/#5/#12 top bar.
const topbar = src('components/desktop/DesktopTopBar.tsx');
assert.ok(topbar.includes("case 'worship':"), 'PC worship title exists');
assert.ok(topbar.includes('nowTick') && topbar.includes('bestDiff'), 'urgent pill ticks + soonest lesson');
assert.ok(topbar.includes('w-36 lg:w-60'), 'search field shrinks below lg');
// Stale pin: min-h-[44px] min-w-0 joined the pill (44px target,
// truncates) — still hidden below lg, same intent.
assert.ok(topbar.includes('hidden lg:flex min-h-[44px] min-w-0 items-center gap-2 px-3 py-1.5 rounded-full bg-amber-500/15'), 'urgent pill lg+ only');
assert.ok(topbar.includes('min-w-4 h-4 px-1') && topbar.includes("'99+'"), 'top-bar badges grow/cap');

// Army-ui P3-6 dock landmark + announced badge (shrink depth untouched).
const dock = src('components/BottomNav.tsx');
assert.ok(dock.includes('<nav') && dock.includes('aria-label={_t('), 'dock is a nav landmark');
assert.ok(dock.includes('`${tab.label} (${(tab as any).badge})`'), 'dock badge count announced');

// Army31 #3/#4 sweeps landed.
const addStudent = src('components/AddStudentModal.tsx');
assert.ok(addStudent.includes('htmlFor="fld-addstudentmodal-'), 'labels associated in AddStudent');
assert.ok(addStudent.includes('role="dialog" aria-modal="true"'), 'AddStudent is a dialog');

// Army31 #8/#11 + army-ui P3-12/P3-14 CSS + date helper.
const css = src('index.css');
assert.ok(css.includes('.animate-pulse, .animate-ping { animation: none; }'), 'reduced motion covers pulse/ping');
assert.ok(css.includes('--text-muted: #4b5d75;'), 'muted token raised for AA');
assert.ok(css.includes('.text-text-muted\\/70'), 'opacity-muted text cancelled');
assert.ok(css.includes('div, li, td, th, label, a'), 'content text selectable');
const timeUtils = src('utils/timeUtils.ts');
assert.ok(timeUtils.includes('export const fmtDate') && timeUtils.includes("'ar-EG'"), 'language-aware fmtDate');
assert.ok(!src('components/finance/FinanceDashboard.tsx').includes('toLocaleDateString()'), 'finance dates use fmtDate');

// Global search: profile currency + live region (shell team did trilingual/dialog).
const gs = src('components/GlobalSearchModal.tsx');
assert.ok(!gs.includes('€'), 'global search no hardcoded euro');
assert.ok(gs.includes('aria-live="polite"'), 'global search announces result count');

console.log('review20 fix dock/i18n: all assertions passed');
