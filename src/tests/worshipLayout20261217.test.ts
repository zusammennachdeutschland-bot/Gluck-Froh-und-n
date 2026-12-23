import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  EVENING_AZKAR, HISN_CATEGORIES, MORNING_AZKAR, getHisnCategory,
} from '../services/worship/azkarData';
import {
  TASBIH_PHRASES, TASBIH_RACE_THRESHOLD, TASBIH_TARGETS, emptyTasbih,
  isTasbihRoundDone, loadTasbih, normalizeTasbih, resetTasbihRound,
  saveTasbih, setTasbihPhrase, setTasbihTarget, tapTasbih, tasbihFeedsRace,
} from '../services/worship/tasbih';
import { patchRaceDay, raceDayScore } from '../services/worship/raceTracker';

let n = 0;
const check = (name: string, fn: () => void) => {
  fn(); n += 1; console.log(`ok ${n} - ${name}`);
};
const read = (p: string) => readFileSync(p, 'utf8');
const view = read('src/components/WorshipView.tsx');

// --- tasbih logic ------------------------------------------------------------
check('tasbih: the six phrases, targets 33/100/free', () => {
  assert.deepEqual(TASBIH_PHRASES.map((p) => p.text.replace(/[ً-ٰٟ]/g, '')), [
    'سبحان الله', 'الحمد لله', 'الله أكبر',
    'لا إله إلا الله', 'أستغفر الله', 'اللهم صل على محمد',
  ]);
  assert.deepEqual([...TASBIH_TARGETS], [33, 100, 0]);
});

check('tasbih: tap completes at 33, next tap starts a new round, total keeps counting', () => {
  let s = emptyTasbih('2026-12-17');
  for (let i = 0; i < 32; i++) s = tapTasbih(s).state;
  assert.equal(isTasbihRoundDone(s), false);
  const done = tapTasbih(s);
  assert.equal(done.completed, true);
  assert.equal(done.state.count, 33);
  assert.equal(done.state.total, 33);
  assert.equal(tasbihFeedsRace(done.state), true);
  assert.equal(TASBIH_RACE_THRESHOLD, 33);
  const again = tapTasbih(done.state);
  assert.equal(again.state.count, 1);
  assert.equal(again.state.total, 34);
  assert.equal(again.completed, false);
});

check('tasbih: free mode never completes a round; phrase/target switch restarts round only', () => {
  let s = setTasbihTarget(emptyTasbih('2026-12-17'), 0);
  for (let i = 0; i < 40; i++) {
    const r = tapTasbih(s);
    assert.equal(r.completed, false);
    s = r.state;
  }
  assert.equal(s.count, 40);
  const switched = setTasbihPhrase(s, 'astaghfirullah');
  assert.equal(switched.count, 0);
  assert.equal(switched.total, 40);
  assert.equal(resetTasbihRound(s).count, 0);
  assert.equal(resetTasbihRound(s).total, 40);
});

check('tasbih: tiny storage round-trip, day rollover keeps phrase/target, garbage sanitized', () => {
  const mem = new Map<string, string>();
  const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => { mem.set(k, v); },
  };
  const s = { date: '2026-12-17', phraseId: 'salawat', target: 100 as const, count: 7, total: 41 };
  assert.equal(saveTasbih(s, storage), true);
  assert.deepEqual(loadTasbih(storage, '2026-12-17'), s);
  assert.deepEqual(loadTasbih(storage, '2026-12-18'),
    { date: '2026-12-18', phraseId: 'salawat', target: 100, count: 0, total: 0 });
  const junk = normalizeTasbih({ date: '2026-12-17', phraseId: 'nope', target: 55, count: -3, total: 'x' }, '2026-12-17');
  assert.equal(junk.phraseId, TASBIH_PHRASES[0].id);
  assert.equal(junk.target, 33);
  assert.equal(junk.count, 0);
  assert.equal(junk.total, 0);
});

check('tasbih completion feeds the race tasbih bit (shared tracker store)', () => {
  const store = patchRaceDay({}, '2026-12-17', (d) => ({ ...d, t: 1 }));
  assert.equal(raceDayScore(store['2026-12-17'], '2026-12-17'), 1);
  assert.match(view, /tasbihFeedsRace\(next\)\) onRaceBit\(\)/);
  assert.match(view, /patchRaceDay\(raceStoreRef\.current, dayKey, \(d\) => \(\{ \.\.\.d, t: 1 \}\)\)/, 'R20: ref, not stale closure store');
});

// --- Hisn al-Muslim ----------------------------------------------------------
check('hisn: morning/evening unchanged + daily dua categories present', () => {
  assert.deepEqual(getHisnCategory('morning')?.items.map((z) => z.id),
    MORNING_AZKAR.map((z) => z.id));
  assert.deepEqual(getHisnCategory('evening')?.items.map((z) => z.id),
    EVENING_AZKAR.map((z) => z.id));
  const ids = HISN_CATEGORIES.map((c) => c.id);
  for (const id of ['waking', 'sleep', 'leaving-home', 'entering-home',
    'mosque', 'food', 'travel', 'distress', 'istighfar']) {
    assert.ok(ids.includes(id), `missing hisn category ${id}`);
  }
});

check('hisn: every category has texts, unique ids, sane repeats, spot-check wording', () => {
  const allIds = new Set<string>();
  for (const c of HISN_CATEGORIES) {
    assert.ok(c.items.length >= 2, `${c.id} too small`);
    for (const z of c.items) {
      assert.ok(!allIds.has(z.id), `duplicate id ${z.id}`);
      allIds.add(z.id);
      assert.ok(z.text.length > 10 && z.title && z.virtue, `${z.id} incomplete`);
      assert.ok(z.repeat >= 1 && z.repeat <= 100, `${z.id} repeat`);
    }
  }
  const texts = HISN_CATEGORIES.flatMap((c) => c.items.map((z) => z.text)).join('\n');
  for (const frag of ['تَوَكَّلْتُ عَلَى اللَّهِ', 'بِاسْمِكَ اللَّهُمَّ أَمُوتُ وَأَحْيَا',
    'اللَّهُمَّ افْتَحْ لِي أَبْوَابَ رَحْمَتِكَ', 'سُبْحَانَ الَّذِي سَخَّرَ لَنَا هَذَا',
    'لَا إِلَهَ إِلَّا أَنْتَ سُبْحَانَكَ', 'أَسْتَغْفِرُ اللَّهَ الْعَظِيمَ']) {
    assert.ok(texts.includes(frag), `missing dua: ${frag}`);
  }
});

// --- layout pins (screenshot structure, Gluck theme) -------------------------
check('layout: quiet card + settings row + 2-col grid in screenshot order', () => {
  const order = ['tracker', 'race', 'prayer', 'hisn', 'quran', 'tasbih']
    .map((id) => view.indexOf(`id: '${id}'`));
  assert.ok(order.every((i) => i >= 0), 'all six grid sections present');
  assert.deepEqual([...order].sort((a, b) => a - b), order, 'screenshot order');
  assert.match(view, /grid grid-cols-2/);
  for (const label of ['المتابعة', 'السباق', 'الصلاة', 'حصن المسلم', 'القرآن', 'التسبيح',
    'الصلاة · الأذكار · القرآن', 'نقاط النهاردة', 'أذكار · أدعية', 'الورد اليومي', 'العدّاد']) {
    assert.ok(view.includes(label), `missing card label ${label}`);
  }
  // Quiet card with toggle wired to the existing quiet helpers.
  assert.match(view, /وضع الهدوء/);
  assert.match(view, /setQuietForMinutes\(60\)/);
  assert.match(view, /clearQuiet\(\)/);
  assert.match(view, /isQuietNow\(settings\)/);
  // Settings row opens the settings section.
  assert.match(view, /إعدادات العبادة/);
  assert.match(view, /الإشعارات · المدينة · الأذان · الأذكار/);
  assert.match(view, /section === 'settings' && \(/);
  // Default section is the tracker, like the screenshot's selected card.
  assert.match(view, /consumeWorshipSection\(\) \?\? 'tracker'/);
});

check('theme: selected filled with Gluck primary tokens, no er4 green hardcoded', () => {
  assert.match(view, /bg-primary text-primary-fg border-primary/);
  const home = read('src/components/PrayerHomeCard.tsx');
  for (const src of [view, home]) {
    assert.doesNotMatch(src, /emerald|green-|teal-|lime-|#10b981|#059669|#16a34a/i);
  }
});

check('no qibla/compass anywhere in worship view or services', () => {
  const files = ['src/components/WorshipView.tsx', 'src/components/PrayerHomeCard.tsx',
    ...readdirSync('src/services/worship').map((f) => `src/services/worship/${f}`)];
  for (const f of files) {
    assert.doesNotMatch(read(f), /qibla|قبلة|compass/i, `${f} must not mention qibla`);
  }
});

check('tracker: last-8-day date chips + checklist on the shared race store', () => {
  assert.match(view, /Array\.from\(\{ length: 8 \}/);
  assert.match(view, /shiftDateKey\(todayKey, -i\)/);
  assert.match(view, /النهاردة/);
  assert.match(view, /إمبارح/);
  // One store: tracker and race both receive raceStore/applyRace; marking
  // patches that store and pushes the board.
  // CrossC P3-8: no midnight remount (selection preserved);
  // patches via ref on the shared store.
  assert.match(view, /<TrackerSection\s+store=\{raceStore\}\s+applyRacePatch=\{applyRacePatch\}/);
  assert.match(view, /<RaceSection store=\{raceStore\} adoptRace=\{adoptRace\}/); // Fix165 K: sync adopts merged, pushes latest
  assert.match(view, /saveRaceStore\(next\)/);
  assert.match(view, /pushRaceBoardMerged\(\(\) => raceStoreRef\.current, name/); // Fix165 K
  // Race keeps board/points.
  assert.match(view, /سباق العبادة/);
  assert.match(view, /fetchRaceBoard/);
});

check('settings complete: city/method/adhan/before/azkar/quiet/sahoor', () => {
  for (const label of ['المدينة', 'العصر', 'تنبيه الأذان', 'الأذان كامل بصوت مؤذن',
    'تنبيه قبل الصلاة', 'أذكار دورية', 'ساعات الأذكار', 'وضع الهدوء', 'منبه السحور (رمضان)']) {
    assert.ok(view.includes(label), `missing setting ${label}`);
  }
});

check('dashboard card: next prayer + countdown + hijri, themed, opens worship', () => {
  const home = read('src/components/PrayerHomeCard.tsx');
  assert.match(home, /getNextPrayer/);
  assert.match(home, /next\.labelAr/);
  // Perf 2026-12-22: seconds tick in the isolated PrayerCountdownText
  // child (target = next prayer instant), not the whole card.
  assert.match(home, /<PrayerCountdownText\s+targetMs=\{next\.time\.getTime\(\)\}/);
  assert.match(home, /formatCountdown\(Math\.max\(0, targetMs - Date\.now\(\)\)\)/);
  assert.match(home, /hijri\.formattedAr/);
  assert.match(home, /data-weather-scene=\{scene\}/); // v2 sky scene, not flat theme colour
  assert.match(home, /setActiveTab\('worship'\)/);
  const app = read('src/App.tsx');
  assert.match(app, /<PrayerHomeCard \/>/);
  // PC/Vercel uses the separate desktop layout: card + worship route there too.
  const desktop = read('src/components/desktop/DesktopDashboard.tsx');
  assert.match(desktop, /<PrayerHomeCard \/>/, 'desktop dashboard shows prayer card');
  assert.equal((app.match(/case 'worship': return <WorshipView \/>/g) || []).length, 1, 'R20-ui2: unified shell — one worship route serves mobile + desktop (keep-alive switch, 2026-12-23)');
});

check('overlay permission: no false adhan row, no dead permission (pass4 P3-5 + Fix165 K)', () => {
  // No code uses SYSTEM_ALERT_WINDOW (full-screen intent does the
  // job; lesson timer is a foreground service). Fix165 K removed
  // the dead manifest permission + check/open methods entirely.
  assert.ok(!view.includes('الظهور فوق التطبيقات'), 'false overlay row back');
  assert.ok(!view.includes('checkAdhanOverlayPermission'));
  assert.ok(view.includes('إذن شاشة الأذان الكاملة'), 'full-screen row is the real grant');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.doesNotMatch(manifest, /uses-permission android:name=\"android\.permission\.SYSTEM_ALERT_WINDOW\"/);
});

check('home card: tap expands inline, long-press opens worship page', () => {
  const home = read('src/components/PrayerHomeCard.tsx');
  assert.match(home, /setExpanded\(\(v\) => !v\)/, 'tap -> expand/collapse inline');
  assert.match(home, /aria-expanded=\{expanded\}/, 'todo-style expanded state');
  assert.match(home, /today\.list\.map/, 'expanded shows the rest of today prayer times');
  assert.match(home, /requestWorshipSection\('tracker'\)/, 'long-press -> worship page (tracker)');
  assert.match(home, /setTimeout\([\s\S]*?500\)/, 'long-press timer 500ms');
  assert.match(home, /longPressed\.current/, 'click after long-press suppressed');
  assert.match(home, /onContextMenu=\{\(e\) => e\.preventDefault\(\)\}/, 'no context menu on long-press');
  const nav = read('src/services/worship/worshipNav.ts');
  assert.match(nav, /sessionStorage/, 'one-shot intent, not full localStorage');
  assert.match(nav, /removeItem/, 'intent consumed once');
  assert.match(view, /consumeWorshipSection\(\) \?\? 'tracker'/, 'worship page honours intent, defaults tracker');
});

console.log(`worshipLayout20261217: ${n} checks passed`);
