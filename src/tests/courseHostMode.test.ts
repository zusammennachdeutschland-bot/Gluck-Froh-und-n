/**
 * Course host-mode tests (Phase 1, 2026-12-02).
 *
 * Pure-function tests (node:assert, tsx) for src/course/hostGate.ts plus
 * structural pins on the adapted course files:
 * - CH-01: level gate — A1/A2 always open, B1/B2 closed unless the host
 *   opens them (b1b2Open, always false in Phase 1); capLevel clamps any
 *   level (including an old saved B1/B2 level) to the highest open level.
 * - CH-02: placement cap — a placement result never exceeds A2 while
 *   B1/B2 are closed.
 * - CH-03: deep links — host initialLesson wins, then ?lesson= inside
 *   location.hash (Gluck routes in the hash, location.search is empty),
 *   then ?lesson= in location.search; unknown ids and closed-level
 *   lessons are refused.
 * - CH-04: host-config reading — readEr4Host validates the raw
 *   window.__ER4_COURSE value (studentId required, lang must be
 *   ar/de/en, initialLesson/b1b2Open pass through).
 * - CH-05: structural pins — no update-check / Service Worker code left
 *   in the course; voices.json is fetched absolute; the course root
 *   carries the theme attributes (never documentElement); videos/games
 *   are embedded iframes (no external links); style.css has no global
 *   html/body selectors; the verb browser is level-capped; CourseApp
 *   is the lazy entry.
 *
 * Run: ./node_modules/.bin/tsx src/tests/courseHostMode.test.ts
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  capLevel,
  capPlacementLevel,
  isLevelOpen,
  openLevels,
  openVerbLevels,
  parseHashLessonId,
  parseSearchLessonId,
  readEr4Host,
  resolveDeepLessonId,
  validHostLang,
} from '../course/hostGate';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(repoRoot, p), 'utf8');

async function runCourseHostModeTests() {
  // ---- CH-01: level gate ----
  assert.equal(isLevelOpen('A1'), true);
  assert.equal(isLevelOpen('A2'), true);
  assert.equal(isLevelOpen('B1'), false);
  assert.equal(isLevelOpen('B2'), false);
  assert.equal(isLevelOpen('B1', true), true);
  assert.equal(isLevelOpen('B2', true), true);
  assert.equal(isLevelOpen(undefined), false);
  assert.equal(isLevelOpen('C1'), false);
  assert.deepEqual(openLevels(), ['A1', 'A2']);
  assert.deepEqual(openLevels(false), ['A1', 'A2']);
  assert.deepEqual(openLevels(true), ['A1', 'A2', 'B1', 'B2']);
  assert.equal(capLevel('A1'), 'A1');
  assert.equal(capLevel('A2'), 'A2');
  assert.equal(capLevel('B1'), 'A2');
  assert.equal(capLevel('B2'), 'A2');
  assert.equal(capLevel('B1', true), 'B1');
  assert.equal(capLevel('B2', true), 'B2');
  assert.equal(capLevel(undefined), 'A1');
  assert.equal(capLevel('nonsense'), 'A1');

  // ---- CH-02: placement cap ----
  assert.equal(capPlacementLevel('A1'), 'A1');
  assert.equal(capPlacementLevel('A2'), 'A2');
  assert.equal(capPlacementLevel('B1'), 'A2');
  assert.equal(capPlacementLevel('B2'), 'A2');
  assert.equal(capPlacementLevel('B2', true), 'B2');

  // ---- CH-03: deep links ----
  assert.equal(parseSearchLessonId('?lesson=l351'), 'l351');
  assert.equal(parseSearchLessonId('lesson=l351'), 'l351');
  assert.equal(parseSearchLessonId(''), null);
  assert.equal(parseSearchLessonId(null), null);
  assert.equal(parseSearchLessonId('?foo=1'), null);
  assert.equal(parseHashLessonId('#/parent/abc123/learn?lesson=l351'), 'l351');
  assert.equal(parseHashLessonId('#/parent/abc123/learn'), null);
  assert.equal(parseHashLessonId('#/parent/abc123/learn?lesson='), null);
  assert.equal(parseHashLessonId(''), null);
  assert.equal(parseHashLessonId(null), null);

  const lessons = new Map([['l1', 'A1'], ['l200', 'A2'], ['l300', 'B1'], ['l351', 'B2']]);
  const lookup = {
    lessonExists: (id: string) => lessons.has(id),
    lessonLevel: (id: string) => lessons.get(id),
  };
  // Host initialLesson wins over the hash.
  assert.equal(resolveDeepLessonId({ initialLesson: 'l200', hash: '#/parent/x/learn?lesson=l1', search: '', ...lookup }), 'l200');
  // Hash beats search.
  assert.equal(resolveDeepLessonId({ hash: '#/parent/x/learn?lesson=l1', search: '?lesson=l200', ...lookup }), 'l1');
  // Search only.
  assert.equal(resolveDeepLessonId({ search: '?lesson=l200', ...lookup }), 'l200');
  // Unknown id is refused, and the next candidate is tried.
  assert.equal(resolveDeepLessonId({ initialLesson: 'l999', hash: '#/parent/x/learn?lesson=l1', ...lookup }), 'l1');
  assert.equal(resolveDeepLessonId({ initialLesson: 'l999', ...lookup }), null);
  // Closed-level lesson is refused, even from the host.
  assert.equal(resolveDeepLessonId({ initialLesson: 'l300', hash: '#/parent/x/learn?lesson=l200', ...lookup }), 'l200');
  assert.equal(resolveDeepLessonId({ initialLesson: 'l351', ...lookup }), null);
  // Closed levels open when the host opens them.
  assert.equal(resolveDeepLessonId({ initialLesson: 'l351', b1b2Open: true, ...lookup }), 'l351');
  assert.equal(resolveDeepLessonId({ hash: '#/parent/x/learn?lesson=l300', b1b2Open: true, ...lookup }), 'l300');

  // ---- CH-04: host-config reading ----
  assert.equal(readEr4Host(null), null);
  assert.equal(readEr4Host(undefined), null);
  assert.equal(readEr4Host('x'), null);
  assert.equal(readEr4Host({}), null);
  assert.equal(readEr4Host({ studentId: '' }), null);
  assert.equal(readEr4Host({ studentId: 42 }), null);
  const host = readEr4Host({
    studentId: 'stu-1', studentName: 'Omar', hideIdentityUi: true,
    initialLesson: 'l351', b1b2Open: false,
    theme: { accent: '#ffce00', lang: 'ar', theme: 'dark' },
  });
  assert.ok(host);
  assert.equal(host?.studentId, 'stu-1');
  assert.equal(host?.studentName, 'Omar');
  assert.equal(host?.hideIdentityUi, true);
  assert.equal(host?.initialLesson, 'l351');
  assert.equal(host?.b1b2Open, false);
  assert.equal(host?.theme?.accent, '#ffce00');
  assert.equal(host?.theme?.lang, 'ar');
  assert.equal(host?.theme?.theme, 'dark');
  // Invalid lang is dropped, not trusted.
  assert.equal(readEr4Host({ studentId: 's', theme: { lang: 'fr' } })?.theme?.lang, undefined);
  assert.equal(validHostLang('ar'), 'ar');
  assert.equal(validHostLang('de'), 'de');
  assert.equal(validHostLang('en'), 'en');
  assert.equal(validHostLang('fr'), null);
  assert.equal(validHostLang(undefined), null);

  // Verb browser levels follow the same gate.
  assert.deepEqual(openVerbLevels(), ['A1', 'A2']);
  assert.deepEqual(openVerbLevels(true), ['A1', 'A2', 'B1', 'B2']);

  // ---- CH-05: structural pins ----
  const app = read('src/course/App.tsx');
  // Update check / Service Worker removed (Gluck owns updates).
  assert.ok(!app.includes('serviceWorker'), 'course must not reference serviceWorker');
  assert.ok(!app.includes("fetch('version.txt')"), 'course must not fetch version.txt');
  assert.ok(!app.includes('updReady'), 'updReady state/dot must be gone');
  assert.ok(!app.includes("ns('upd'"), 'update strings must be gone');
  assert.ok(!app.includes('getRegistration'), 'SW registration lookup must be gone');
  // Voices fetched absolute (works from any route).
  assert.ok(app.includes("fetch('/voices.json')"), 'voices.json must be fetched absolute');
  assert.ok(!app.includes("fetch('voices.json')"), 'relative voices.json fetch must be gone');
  // Host config is re-read on mount, not frozen at module scope.
  assert.ok(app.includes('refreshHost()'), 'App must call refreshHost()');
  assert.ok(app.includes('readEr4Host'), 'App must read the host via readEr4Host');
  assert.ok(app.includes('let HOST: ER4Host | null'), 'HOST must be a re-assignable let');
  // Theme lives on the course root element, never on documentElement in
  // host mode (Gluck owns html[data-theme]).
  assert.ok(app.includes('id="dg-root"'), 'course root must have id dg-root');
  assert.ok(app.includes('data-theme={effTheme}'), 'root must carry the theme attribute');
  assert.ok(app.includes('courseRootEl()'), 'theme must target the course root element');
  // Level gate wired in.
  assert.ok(app.includes('capLevel(raw, b1b2Open)'), 'saved level must be clamped to open levels');
  assert.ok(app.includes('resolveDeepLessonId({'), 'deep link must go through resolveDeepLessonId');
  assert.ok(app.includes('capPlacementLevel(placeLevel(sc), b1b2Open)'), 'placement result must be capped');
  assert.ok(app.includes('b1b2Open={b1b2Open}'), 'LevelPick must receive the gate');
  assert.ok(!app.includes('ns(\'b2none\''), 'B2 coming-soon placeholder must be gone');
  // Verb browser capped + absolute image base.
  assert.ok(app.includes('level={HOST ? \'A1\' : \'all\'}'), 'VerbsPage must never pass level all in host mode');
  assert.ok(app.includes('imageBase="/verb-img/"'), 'verb images must use the absolute base');
  // Phase 2 note at the completion/save path.
  assert.ok(app.includes('Phase 2'), 'completion path must note the Phase 2 Firestore sync');

  const portal = read('src/course/portal.tsx');
  assert.ok(portal.includes('https://www.youtube-nocookie.com/embed/'), 'videos must embed via youtube-nocookie');
  assert.ok(portal.includes('https://learningapps.org/watch?v='), 'games must embed via learningapps watch view');
  assert.ok(portal.includes('<iframe'), 'videos/games must use iframes');
  assert.ok(!portal.includes('target="_blank"'), 'no external-link targets must remain in portal.tsx');
  assert.ok(!portal.includes('https://www.youtube.com/watch?v='), 'no youtube watch links must remain');

  const css = read('src/course/style.css');
  assert.ok(!/(?:^|[\s,{])html[\[\.]/.test(css), 'style.css must not style the html element');
  assert.ok(!/(?:^|[\s,{])body\s*\{/.test(css), 'style.css must not style body');
  assert.ok(css.includes('.dg-app[data-theme=dark]'), 'dark mode must be scoped to .dg-app');
  assert.ok(css.includes('.dg-app[data-accent=ocean]'), 'accents must be scoped to .dg-app');
  assert.ok(css.includes('.dg-app[data-fs=s]'), 'font sizes must be scoped to .dg-app');

  const verbList = read('src/course/verbs/VerbList.tsx');
  assert.ok(verbList.includes('levels?: string[]'), 'VerbList must accept an allowed-levels list');
  assert.ok(verbList.includes("levels ?? ['all', 'A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'unrated']"), 'level switcher must be restricted to the allowed list');

  const courseApp = read('src/course/CourseApp.tsx');
  assert.ok(courseApp.includes('export default function CourseApp'), 'CourseApp must be the default export');
  assert.ok(courseApp.includes("import './style.css'"), 'CourseApp must load the course styles');
  assert.ok(courseApp.includes("import { App } from './App'"), 'CourseApp must render the course App');

  const shim = read('src/course/shim.ts');
  assert.ok(shim.includes('Phase 2'), 'save path must note the Phase 2 Firestore sync');

  // Assets copied in.
  assert.ok(existsSync(join(repoRoot, 'public', 'voices.json')), 'public/voices.json must exist');
  // Phase 1 note (2026-12-02): the 90 verb images are NOT in this push —
  // the snapshot-push connector accepts UTF-8 text only and rejects binary
  // webp, so they land later via AI Studio re-import / browser upload.
  // Until then the verb page falls back to emoji/letter tiles (VerbList
  // onError). If the folder exists it must hold all 90; if absent, pass.
  const verbImgDir = join(repoRoot, 'public', 'verb-img');
  if (existsSync(verbImgDir)) {
    assert.equal(readdirSync(verbImgDir).length, 90, 'public/verb-img must hold the 90 webp files');
  }
  assert.ok(existsSync(join(repoRoot, 'src', 'course', 'data.ts')), 'src/course/data.ts must exist');

  console.log('courseHostMode: all assertions passed');
}

runCourseHostModeTests().catch((err) => {
  console.error('Course host-mode test failed:', err);
  process.exit(1);
});
