/**
 * Review16 security batch (#5 legacy homework claim, #15 legacy set read,
 * #14 mirror workflow hardening). Static pins on firestore.rules + the two
 * mirror workflows — rules/workflows have no local emulator in this repo,
 * so these assert the exact guard shapes the fixes rely on.
 * Run: ./node_modules/.bin/tsx src/tests/review16Security.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rules = readFileSync('firestore.rules', 'utf8');
const yt = readFileSync('.github/workflows/grain-youtube-mirror.yml', 'utf8');
const tg = readFileSync('.github/workflows/telegram-mirror.yml', 'utf8');
let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

// #5: ownerless homework claim must be teacher-pinned, not any signed-in user.
check('#5 legacy homework claim requires isTeacher()', () => {
  const hw = rules.slice(rules.indexOf('match /homework_assignments/'));
  const claim = hw.slice(hw.indexOf("!('ownerUid' in existing())") - 400, hw.indexOf("!('ownerUid' in existing())"));
  assert.match(claim, /isTeacher\(\)\s*&&\s*\($/, 'claim branch must start with isTeacher() &&');
  // Owner branch and email check unchanged.
  assert.match(hw, /existing\(\)\.ownerUid == request\.auth\.uid && incoming\(\)\.ownerUid == existing\(\)\.ownerUid/);
  assert.match(hw, /existing\(\)\.ownerEmail == request\.auth\.token\.email/);
  // Teacher pin is the Dec-15 helper (single literal, defined once).
  assert.equal(rules.match(/function isTeacher\(\)/g)?.length, 1);
});

// #15: missing 'published' must not make a set readable; owner still can.
// Review15 #5 superseded the published-read branch: raw sets contain
// correctAnswer, so raw reads are owner/teacher-only even when published.
check('#15 legacy set without published is not public', () => {
  assert.ok(!rules.includes("!('published' in resource.data)"), 'legacy missing-published read branch must be gone');
  const sets = rules.slice(rules.indexOf('match /lernstudio_sets/'), rules.indexOf('match /homework_assignments/'));
  assert.ok(!/allow (get|list)[^;]*published == true/.test(sets), 'published must not grant raw read (answer key)');
  assert.match(sets, /resource\.data\.get\('createdByUid', ''\) == request\.auth\.uid/);
  assert.match(sets, /allow list: if isTeacher\(\);/);
  // FIX165-J: list is teacher-only (own-draft listing was a quota surface).
  assert.ok(!/allow list: if isSignedIn/.test(sets), 'no signed-in list branch');
});

// #14: mirror workflows least-privilege + pinned deps, no floating refs.
for (const [name, wf] of [['grain-youtube-mirror', yt], ['telegram-mirror', tg]] as const) {
  check(`#14 ${name}: contents:read, no write, token not persisted`, () => {
    assert.match(wf, /^permissions:\n  contents: read$/m);
    assert.ok(!/contents: write/.test(wf));
    assert.match(wf, /persist-credentials: false/);
    assert.ok(!/uses: [^\n]*@(main|master|latest)\b/.test(wf), 'no floating action refs');
  });
}
check('#14 mirror deps exact-pinned', () => {
  assert.match(yt, /npm install --no-save googleapis@\d+\.\d+\.\d+ firebase-admin@\d+\.\d+\.\d+ @google-cloud\/firestore@\d+\.\d+\.\d+/);
  assert.match(tg, /pip install "telethon==[\d.]+" "google-cloud-firestore==[\d.]+"/);
});

console.log(`review16Security: ${passed} checks passed`);
