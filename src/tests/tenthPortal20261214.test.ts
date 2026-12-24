/**
 * Tenth review stream E (2026-12-14): portal / reports / UI.
 * Run: tsx src/tests/tenthPortal20261214.test.ts
 * NOTE: parent must add this file to package.json "test" before push
 * (Build #980 lesson: a test file missing from the list broke publish).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store: Record<string, string> = {};
(globalThis as any).localStorage = {
  getItem: (k: string) => store[k] ?? null,
  setItem: (k: string, v: string) => { store[k] = String(v); },
  removeItem: (k: string) => { delete store[k]; },
};
(globalThis as any).window = globalThis;
(globalThis as any).addEventListener = () => {};
(globalThis as any).removeEventListener = () => {};
(globalThis as any).dispatchEvent = () => true;

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

async function run() {
  // ---- P2: portalToken stamp vs hash dedupe ----
  const { hashParentPortalSnapshot } = await import('../shared/parentPortalService');
  const base: any = {
    studentId: 'st1', ownerUid: 'u1', groupId: 'g1',
    student: { name: 'Kid', groupName: 'G' },
    openHomework: [], attendance: { present: 1, absent: 0, late: 0, cancelled: 0, last: [] },
    nextLesson: null, payment: { status: 'paid', amountDue: 0 }, feedback: null,
    lastUpdatedAt: '2026-12-14T00:00:00.000Z', portalToken: 'AbCdEfGhJkMn',
  };
  assert.notEqual(
    hashParentPortalSnapshot(base),
    hashParentPortalSnapshot({ ...base, portalToken: 'PqRsTuVwXyZz' }),
    'regenerated token must change the hash (dedupe cannot skip re-stamp)'
  );
  assert.equal(
    hashParentPortalSnapshot(base),
    hashParentPortalSnapshot({ ...base, lastUpdatedAt: '2026-12-15T00:00:00.000Z' }),
    'lastUpdatedAt stays out of the hash'
  );
  const hook = src('../hooks/useParentPortalSnapshotPublisher.ts');
  assert.ok(
    hook.indexOf('snapshot.portalToken = token;') < hook.indexOf('const hash = hashParentPortalSnapshot(snapshot)'),
    'publisher hook stamps portalToken BEFORE hashing'
  );
  const svc = src('../shared/parentPortalService.ts');
  assert.equal((svc.match(/requestPortalRepublish\(\);/g) || []).length, 4,
    'create + regenerate + merge + duplicate-revoke each request a publish pass');

  // ---- P3: snapshot clamp name/groupName (rules: name 1..200, group <=200) ----
  const { clampSnapshotToRules } = await import('../services/parentPortalSnapshotPublisher');
  const clamped = clampSnapshotToRules({
    ...base,
    student: { name: 'x'.repeat(300), groupName: 'y'.repeat(300) },
  } as any);
  assert.equal(clamped.student.name.length, 200);
  assert.equal(clamped.student.groupName.length, 200);
  assert.equal(
    clampSnapshotToRules({ ...base, student: { name: '  ', groupName: '' } } as any).student.name,
    '—', 'blank name must not reject the whole publish'
  );

  // ---- P3: recording href sanitizing (portal) ----
  const { safePortalHttpUrl, resolveRecordingServerButtons } =
    await import('../pages/ParentPortalPage');
  assert.equal(safePortalHttpUrl('javascript:alert(1)'), '');
  assert.equal(safePortalHttpUrl('data:text/html,x'), '');
  assert.equal(safePortalHttpUrl(' https://grain.com/rec/x '), 'https://grain.com/rec/x');
  const evil = resolveRecordingServerButtons({
    date: '2026-12-14', title: 'L', url: 'javascript:alert(1)',
    youtubeUrl: 'javascript:alert(1)', grainUrl: 'javascript:alert(1)',
    dailymotionEmbedUrl: 'javascript:alert(1)',
  } as any);
  assert.equal(evil.showYoutube, false);
  assert.equal(evil.showGrain, false);
  assert.equal(evil.dailymotionEmbedUrl, null);
  assert.equal(evil.grainUrl, '');

  // ---- P2: dispatch queue docs-first portal tokens (local map empty) ----
  const { buildMorningReminderMessage, buildQueueMessageForStudent } =
    await import('../utils/whatsappQueueUtils');
  const student: any = { id: 'st9', name: 'Kid Nine', groupId: 'g1', parentName: 'P', parentPhone: '01' };
  const lesson: any = {
    id: 'l1', title: 'L', groupId: 'g1', date: '2026-12-14', time: '16:00',
    type: 'offline', status: 'completed', report: {},
  };
  const profile: any = { displayName: 'Teacher' };
  const morning = buildMorningReminderMessage(
    [{ student, lesson, meetingLink: '' }], profile,
    { language: 'ar', portalTokensByStudent: { st9: 'AbCdEfGhJkMn' } }
  );
  assert.ok(morning.includes('AbCdEfGhJkMn'), 'docs-first token reaches the 1:1 dispatch message');
  const groupMorning = buildMorningReminderMessage(
    [{ student, lesson, meetingLink: '' }], profile,
    { language: 'ar', includePortalLinks: false, portalTokensByStudent: { st9: 'AbCdEfGhJkMn' } }
  );
  assert.ok(!groupMorning.includes('AbCdEfGhJkMn'), 'group send never carries a portal link');
  const queue = buildQueueMessageForStudent(student, lesson, profile, {
    templateType: 'egyptian', portalToken: 'AbCdEfGhJkMn',
  });
  assert.ok(queue.includes('رابط المتابعة:') && queue.includes('AbCdEfGhJkMn'),
    'queue report carries the docs-first portal link');
  const queueReminder = buildQueueMessageForStudent(student, lesson, profile, {
    templateType: 'reminder', portalToken: 'AbCdEfGhJkMn',
  });
  assert.ok(queueReminder.includes('AbCdEfGhJkMn'), 'reminder template threads the token through');

  // ---- Source pins: report modal double-wrap + test-link + create publish ----
  const modal = src('../components/ArabicParentReportModal.tsx');
  assert.ok(modal.includes('getLocalParentPortalToken(studentId)'),
    'report modal fallback returns the token, not a built link');
  assert.ok(!modal.includes('buildParentPortalLinkForStudent(studentId)'),
    'no double-wrapped portal link in report modal');
  assert.ok(modal.includes("safeRecordingTestHref") && modal.includes('/^https?:\\/\\//i'),
    'recording test links are http(s)-only');
  assert.ok(!modal.includes('href={recordingLink.trim()}') && !modal.includes('href={recordingLink2.trim()}'),
    'raw recording hrefs gone');

  // ---- Source pins: management create/regenerate publish + search label ----
  const mgmt = src('../pages/ParentPortalManagementPage.tsx');
  // Integrator: create/regenerate pass status + isDeletedRecord /
  // isArchivedRecord (covers deleted/archived variants, stronger than
  // raw .deleted / .archived===true) so a gone student cannot get a
  // link, and publish immediately (ok checked, republish on failure).
  assert.ok(mgmt.includes('const token = await createFor(studentId, currentStudent(studentId)?.status, isDeletedRecord(currentStudent(studentId)), isArchivedRecord(currentStudent(studentId)));') &&
    mgmt.includes('const { ok } = await publishNow(studentId, token);'),
    'creating a link publishes the snapshot immediately');
  assert.ok(mgmt.includes('const token = await regenerateFor(studentId, currentStudent(studentId)?.status, isDeletedRecord(currentStudent(studentId)), isArchivedRecord(currentStudent(studentId)));') &&
    mgmt.includes('const { ok } = await publishNow(studentId, token);'),
    'regenerate re-stamps via publish');
  assert.ok(mgmt.includes('aria-label={t(\'search\')'), 'search input has a label, not placeholder-only');

  // ---- Source pins: bg-primary hover + Header white-on-white + font + date ----
  const css = src('../index.css');
  assert.ok(!css.includes('background-color: var(--primary) !important'),
    '.bg-primary background no longer kills hover');
  assert.ok(css.includes('@layer utilities {\n  .bg-primary {'),
    '.bg-primary background lives in the utilities layer');
  assert.ok(css.includes("--font-sans: 'Alexandria', 'Cairo'"),
    'app font is the loaded UI font (no certificate-visit switch)');
  assert.ok(css.includes("input[type='date'].bg-primary::-webkit-calendar-picker-indicator"),
    'date indicator visible on white primary in dark');
  const header = src('../components/Header.tsx');
  assert.ok(header.includes('hover:bg-primary hover:text-primary-fg'),
    'Header reorder hover uses primary-fg (not white-on-white)');
  assert.ok(!header.includes('group-hover:text-white') && !header.includes('group-hover:bg-white/20'),
    'no white-on-white group hover left in Header reorder');

  // ---- Source pins: index.html zoom pushState + theme metas/custom hex ----
  const html = src('../../index.html');
  assert.ok(html.includes("'pushState', 'replaceState'"), 'zoom fix covers pushState routes');
  assert.ok(html.includes('meta[name="theme-color"]') && html.includes("dark ? '#000000' : '#FFFFFF'"),
    'pre-paint theme-color matches dark mode');
  assert.ok(html.includes("setProperty('--primary-text'") && html.includes("setProperty('--primary-fg'"),
    'custom hex sets the full primary var set pre-paint');

  // ---- Source pins: portal child-switch reset + a11y ----
  const portal = src('../pages/ParentPortalPage.tsx');
  assert.ok(portal.includes('resetPerChildUi') && portal.includes('setExpandedDmIdx(null)'),
    'child switch resets expanded player / show-all');
  assert.ok(portal.includes('.pp-dot { width:44px; height:44px;'), 'accent dots are 44px targets');
  assert.ok(portal.includes('aria-pressed={uiLang === \'ar\'}') && portal.includes('aria-controls="pp-palette-panel"'),
    'language/palette semantics present');

  console.log('✓ tenthPortal20261214 all checks passed');
}

run().catch((err) => { console.error(err); process.exit(1); });
