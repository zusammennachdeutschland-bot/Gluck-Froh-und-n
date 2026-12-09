import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { normalizeSettingsSearchText, matchesSettingsSearch } from '../utils/settingsSearch';

let checks = 0;
const ok = (cond: unknown, msg: string) => { assert.ok(cond, msg); checks++; };

// Arabic normalization: ة/ه, ي/ى, إ/ا, diacritics
ok(normalizeSettingsSearchText('الإعدادات') === normalizeSettingsSearchText('الاعدادات'), 'hamza normalized');
ok(normalizeSettingsSearchText('مدرسة') === normalizeSettingsSearchText('مدرسه'), 'teh marbuta normalized');
ok(matchesSettingsSearch({ title: 'النسخة الاحتياطية', description: '', keywords: 'backup restore' }, 'backup'), 'keyword match');
ok(matchesSettingsSearch({ title: 'تسجيلات Grain والخوادم', description: '', keywords: 'يوتيوب' }, 'يوتيوب'), 'arabic keyword match');
ok(!matchesSettingsSearch({ title: 'المظهر', description: '', keywords: 'theme' }, 'zoom'), 'non-match excluded');
ok(matchesSettingsSearch({ title: 'المظهر', description: '', keywords: 'theme' }, '  '), 'empty query matches all');

const src = readFileSync(join(process.cwd(), 'src/components/SettingsView.tsx'), 'utf8');
const idx = (s: string) => { const i = src.indexOf(s); assert.ok(i >= 0, `missing: ${s}`); return i; };

// Group order: most used -> online -> appearance/language -> account/school (separate!) -> repair -> about -> danger last
const order = [
  "id: 'most_used'", "id: 'online'", "id: 'appearance'", "id: 'account_school'",
  "id: 'repair'", "id: 'about_group'", "id: 'danger_group'",
].map(idx);
ok(order.every((v, i) => i === 0 || v > order[i - 1]), 'settings groups in approved order');
ok(src.includes('المظهر واللغة والتنبيهات'), 'appearance/language own group');
ok(src.includes('حسابي والمدرسة'), 'profile/school own group, not merged with appearance');
ok(src.includes('الأكثر استخداماً') && src.includes('منطقة الخطر'), 'most-used first, danger zone present');

// Search wired to keyword index + status strip
ok(src.includes('matchesSettingsSearch'), 'search filters via keyword index');
ok(src.includes('دوّر على إعداد'), 'pinned search placeholder');
ok(src.includes('setSearchQuery'), 'search state wired');

// Sync entry inside Settings + update card first in About
ok(src.includes("id: 'sync'"), 'sync row in settings');
ok(src.indexOf('<AppUpdateCard />') < src.indexOf('auto_features'), 'update card before features in About');

// Icons-only 44px integration tabs; back clears search first; clear/data-health in back guard
ok(src.includes('min-h-[44px] min-w-[44px]'), '44px icon targets');
ok(src.includes('if (showClearConfirm)') && src.includes('setShowClearConfirm(false)') && src.includes('if (showDataHealthCenterModal)'), 'back guard covers clear + data health (S7-69 direct close)');
ok(/searchQuery[\s\S]{0,200}setSearchQuery\(''\)/.test(src), 'back clears search first');

console.log(`settingsRedesign20261209: ${checks} checks passed`);
