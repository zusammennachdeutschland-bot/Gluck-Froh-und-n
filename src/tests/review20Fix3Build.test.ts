import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildTutoringLessonIcsEvent } from '../components/ScheduleView';
import { complaintTermForMonth } from '../components/ComplaintsSystemView';

// Review20 fix3 BUILD-DELTA + CERTS partial: broad-build #4/#5/#6/#9,
// army32 #7 (config-only split), certs P2-2 icon guard.
// Run: npx tsx src/tests/review20Fix3Build.test.ts
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');
let passed = 0;
function check(name: string, fn: () => void) {
  fn();
  passed++;
  console.log(`ok - ${name}`);
}

// broad #5 behavioral: non-numeric updatedAt must not emit SEQUENCE:NaN.
check('#5 ICS SEQUENCE finite (ScheduleView behavioral)', () => {
  const base: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-05', time: '17:00',
    durationMinutes: 60, status: 'scheduled', sessionNumber: 1, totalSessionsInPackage: 4,
  };
  const mk = (updatedAt: any) => (buildTutoringLessonIcsEvent({
    lesson: { ...base, updatedAt }, groupName: 'G', grade: '5', location: '',
  }) || []).join('\n');
  const bad = mk('not-a-number');
  assert.ok(bad.includes('SEQUENCE:0'), `expected SEQUENCE:0, got: ${bad.split('\n').find(l => l.startsWith('SEQUENCE'))}`);
  assert.ok(!bad.includes('NaN'), 'no NaN anywhere');
  assert.ok(mk(1700000000000).includes('SEQUENCE:1700000000'), 'numeric updatedAt still advances SEQUENCE');
});

check('#5 monthly + calendar-sync SEQUENCE guarded', () => {
  const monthly = read('src/components/ExportMonthlyCalendarModal.tsx');
  assert.ok(monthly.includes('Number.isFinite(seqUpdatedAt)'), 'monthly finite guard');
  assert.ok(!monthly.includes('SEQUENCE:${Math.max(0, Math.floor(Number('), 'monthly NaN shape gone');
  const sync = read('src/services/calendarSyncService.ts');
  assert.ok(sync.includes('Number.isFinite(seqUpdatedAt)') && sync.includes('Number.isFinite(seqVersion)'), 'sync finite guards');
});

// broad #4: close timer generation + processing guard, cancelled on new work.
check('#4 SchoolScheduleExport close-timer ignores new work', () => {
  const s = read('src/components/SchoolScheduleExportModal.tsx');
  assert.ok(s.includes('exportGenRef') && s.includes('cancelPendingClose'), 'generation + cancel helper');
  assert.ok((s.match(/cancelPendingClose\(\);/g) || []).length >= 3, 'save/print/share cancel pending close');
  assert.ok(s.includes('if (!processingRef.current && exportGenRef.current === successGen) onClose();'), 'timer callback re-checks');
  assert.ok(!s.includes('setTimeout(onClose, 1500)'), 'bare onClose timer gone');
});

// broad #6: dimension pre-check before read, reader.onerror, gen race guard.
check('#6 logo upload validation/reader-error/rapid race', () => {
  const s = read('src/components/SchoolSettingsSection.tsx');
  const dimIdx = s.indexOf('await validateSchoolLogoDimensions(file)');
  const readIdx = s.indexOf('reader.readAsDataURL(file)');
  assert.ok(dimIdx > 0 && readIdx > dimIdx, 'dimension pre-check before FileReader read');
  assert.ok(s.includes('reader.onerror'), 'reader error surfaced');
  assert.ok(s.includes('logoUploadGenRef'), 'generation guard present');
  assert.ok((s.match(/uploadGen !== logoUploadGenRef\.current/g) || []).length >= 4, 'stale upload dropped at every await');
});

// broad #9: comment matches code (Sep-Jan T1, Feb-May T2).
check('#9 complaint term comment/code match', () => {
  assert.equal(complaintTermForMonth('January'), 'Term 1');
  assert.equal(complaintTermForMonth('May'), 'Term 2');
  assert.equal(complaintTermForMonth('August'), 'Term 3');
  const s = read('src/components/ComplaintsSystemView.tsx');
  assert.ok(s.includes('Sep-Jan T1, Feb-May T2'), 'comment corrected');
  assert.ok(!s.includes('Sep-Dec T1, Jan-Apr T2'), 'stale comment gone');
});

// army32 #7: config-only build split; full build unchanged in effect.
check('#7 build artifact split (config only)', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.scripts['build:web'], 'tsc --noEmit && vite build');
  assert.equal(pkg.scripts['build:ota'], 'node scripts/make-ota-bundle.mjs');
  assert.ok(pkg.scripts['build:server'].includes('esbuild server.ts'), 'server split');
  assert.equal(pkg.scripts.build, 'npm run build:web && npm run build:ota && npm run build:server', 'full build = all three');
  assert.ok(pkg.scripts['build:deb'].includes('npm run build:web') && !pkg.scripts['build:deb'].includes('npm run build &&'), 'electron deb skips ota/server');
  assert.ok(pkg.scripts['build:linux'].includes('npm run build:web'), 'electron linux skips ota/server');
  const vercel = JSON.parse(read('vercel.json'));
  assert.equal(vercel.buildCommand, 'npm run build:web && npm run build:ota', 'vercel skips server.cjs, keeps OTA bundle');
});

// certs P2-2: icon guard busy/feedback/catch on both surfaces.
check('certs P2-2 icon busy/feedback guard', () => {
  const hook = read('src/components/certificates/useCertificateExportGuard.ts');
  assert.ok(hook.includes('busyRef') && hook.includes('catch') && hook.includes('showToast(errorMessage)'), 'guard: ref busy + catch + feedback');
  const center = read('src/components/certificates/CertificateCenter.tsx');
  assert.ok((center.match(/runCertExport\(/g) || []).length >= 10, 'center: all 10 icons guarded');
  assert.ok(!/onClick=\{\(\) => downloadCertificatePDF\(cert\)\}/.test(center), 'center: no fire-and-forget left');
  assert.ok(center.includes('animate-spin'), 'center: busy spinner');
  const profile = read('src/components/StudentProfileModal.tsx');
  assert.ok((profile.match(/runCertExport\(/g) || []).length >= 2, 'profile: both icons guarded');
  assert.ok(!profile.includes('onClick={() => downloadCertificatePDF(cert)}'), 'profile: no fire-and-forget left');
  assert.ok(profile.includes('certExportFeedback'), 'profile: feedback rendered');
});

console.log(`\nreview20Fix3Build: ${passed} checks passed`);
