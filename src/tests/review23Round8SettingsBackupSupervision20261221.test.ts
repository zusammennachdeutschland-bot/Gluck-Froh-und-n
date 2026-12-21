import assert from 'node:assert/strict';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
  authenticateMcpRequest,
  isMcpAuthConfigured,
} from '../api/mcpServer';
import {
  dataUrlApproxBytes,
  isCertificateBackgroundStoredSizeValid,
  probeImageDimensions,
  scaledDimensions,
  CERTIFICATE_BACKGROUND_MAX_STORED_BYTES,
} from '../utils/fileImportGuards';
import {
  getSchoolSettings,
  sanitizeImportedTeacherSchedules,
} from '../utils/schoolUtils';
import { mergeComplaintSources } from '../utils/complaintMerge';
import { mergeHodVisitMigration } from '../utils/hodVisitMigration';
import { isUsableAutoBackupSnapshotData } from '../services/autoBackupSnapshots';
import { pickNewerRestorePoint } from '../utils/restorePointUtils';
import { matchesSettingsSearch, normalizeSettingsSearchText } from '../utils/settingsSearch';
import { escapeCsvCell } from '../utils/exportUtils';
import { generateStageManagerReportPrint } from '../utils/printComplaintUtils';
import { extractWeeksFromVisits, parseWeekNumFromKey } from '../utils/termVisitPrintUtils';

/** Review23 round8 settings/backup/supervision+MCP/security.
 *  Run: npx tsx src/tests/review23Round8SettingsBackupSupervision20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) MCP free-text redaction: bare provider API keys (no label) leaked.
for (const secret of [
  'ghp_' + 'A'.repeat(36),
  'github_pat_' + 'B'.repeat(30),
  'AIza' + 'C'.repeat(35),
  'gsk_' + 'D'.repeat(40),
  'xoxb-' + '1'.repeat(20),
  'AKIA' + 'E'.repeat(16),
  'sk-proj-' + 'F'.repeat(30),
]) {
  const out = redactLinks(`note ${secret} end`);
  assert.ok(!out.includes(secret), `bare provider key redacted: ${secret.slice(0, 12)}…`);
}
// Quoted labelled value containing spaces: only the first word was cut.
assert.ok(!redactLinks('"password": "my secret phrase"').includes('secret phrase'),
  'quoted spaced password fully redacted');
// Credential key spellings that survived the strip.
{
  const out: any = stripCreds({
    userPin: '1234', totp: '999888', connectionString: 'postgres://u:p@h/db',
    databaseUrl: 'postgres://u:p@h/db', seedPhrase: 'alpha beta gamma',
    keepMe: 'visible',
  });
  for (const k of ['userPin', 'totp', 'connectionString', 'databaseUrl', 'seedPhrase']) {
    assert.equal(out[k], undefined, `${k} stripped`);
  }
  assert.equal(out.keepMe, 'visible');
}
// Env token pasted with a trailing newline must still authenticate;
// whitespace-only env is NOT configured.
{
  const prev = process.env.MCP_TOKEN_MUSE;
  process.env.MCP_TOKEN_MUSE = 'tok-abc\n';
  assert.equal(authenticateMcpRequest({ headers: { authorization: 'Bearer tok-abc' } }), 'muse');
  process.env.MCP_TOKEN_MUSE = '   ';
  delete process.env.MCP_TOKEN_GEMINI; delete process.env.MCP_TOKEN_INSTINCT;
  assert.equal(isMcpAuthConfigured(), false, 'whitespace-only token not configured');
  if (prev === undefined) delete process.env.MCP_TOKEN_MUSE; else process.env.MCP_TOKEN_MUSE = prev;
}

// 2) fileImportGuards: DATA: scheme is case-insensitive; non-base64
// payloads were undercounted by 25%; Infinity dims produced NaN.
{
  const big = 'DATA:image/png;base64,' + 'A'.repeat(CERTIFICATE_BACKGROUND_MAX_STORED_BYTES * 2);
  assert.equal(isCertificateBackgroundStoredSizeValid(big), false, 'uppercase DATA: capped');
  const plain = 'data:image/svg+xml,' + 'x'.repeat(4000);
  assert.ok(dataUrlApproxBytes(plain) >= 4000, 'non-base64 data URL not undercounted');
  const sd = scaledDimensions(Infinity, 100, 1600);
  assert.ok(Number.isFinite(sd.width) && Number.isFinite(sd.height), 'Infinity dims finite');
  // BMP BITMAPCOREHEADER (DIB size 12): u16 width/height at 18/20.
  const bmp = new Uint8Array(26);
  bmp[0] = 0x42; bmp[1] = 0x4d; // BM
  bmp[14] = 12; // DIB header size
  bmp[18] = 0x40; bmp[19] = 0x1f; // width 8000 LE u16
  bmp[20] = 0xd0; bmp[21] = 0x07; // height 2000
  assert.deepEqual(probeImageDimensions(bmp), { width: 8000, height: 2000 }, 'BMP core header dims');
}

// 3) schoolUtils: __proto__ teacher id in AI import; corrupt settings shapes.
{
  const raw = JSON.parse('{"__proto__":{"0":[{"periodNumber":1,"subjectName":"Deutsch"}]},"t1":{"0":[{"periodNumber":1,"subjectName":"Deutsch"}]}}');
  const { schedules } = sanitizeImportedTeacherSchedules(raw, 7);
  assert.ok(Object.prototype.hasOwnProperty.call(schedules, '__proto__'), '__proto__ teacher kept as own key');
  assert.equal(({} as any).polluted, undefined);
  const s = getSchoolSettings({
    schoolSettings: {
      presence: 'corrupt', periodSettings: 'corrupt',
      schedule: { '0': ['junk-row', { periodNumber: 1, subjectName: 'Deutsch' }] },
      customTimedSessions: 'corrupt',
    },
  } as any);
  assert.equal(typeof s.presence['0'], 'object', 'corrupt presence falls back');
  assert.equal(s.periodSettings.periodsCount, 7, 'corrupt periodSettings falls back');
  assert.equal(s.schedule['0'].length, 1, 'non-object schedule row dropped');
  assert.deepEqual(s.customTimedSessions, []);
  const s2 = getSchoolSettings({
    schoolSettings: { periodSettings: { periodsCount: 7, customDurations: 'corrupt' } },
  } as any);
  assert.deepEqual(s2.periodSettings.customDurations, {}, 'corrupt customDurations falls back');
}

// 4) complaintMerge / hodVisitMigration: numeric-vs-string ids and
// variant (DD.MM.YYYY) dates.
{
  const merged = mergeComplaintSources(
    [{ id: '5', weeklyReportSent: false }] as any,
    [{ id: 5, weeklyReportSent: true, weeklyReportDate: '06.10.2026' }] as any,
  );
  assert.equal(merged.length, 1, 'numeric/string complaint id merged');
  assert.equal(merged[0].weeklyReportSent, true);
  const merged2 = mergeComplaintSources(
    [{ id: 'a', weeklyReportSent: true, weeklyReportDate: '2026-10-06T00:00:00.000Z' }] as any,
    [{ id: 'a', weeklyReportSent: true, weeklyReportDate: '05.10.2026' }] as any,
  );
  assert.ok(String(merged2[0].weeklyReportDate).startsWith('2026-10-06'), 'latest sent date wins across formats');
  const visits = mergeHodVisitMigration(
    [{ id: 'v1', teacherId: 't1', className: '5A', visitedDate: '2026-12-21', periodNumber: 2 }] as any,
    [{ id: 'v2', teacherId: 't1', className: '5a', visitedDate: '21.12.2026', periodNumber: '02' }] as any,
  );
  assert.equal(visits.length, 1, 'variant-date mirror visit deduped');
}

// 5) auto-backup usability: section present but junk-typed is not usable.
assert.equal(isUsableAutoBackupSnapshotData('{"students":"junk"}'), false);
assert.equal(isUsableAutoBackupSnapshotData('{"profile":null}'), false);
assert.equal(isUsableAutoBackupSnapshotData('{"students":[]}'), true);

// 6) restore point: an array snapshot is corrupt, not a restore point.
assert.equal(pickNewerRestorePoint([] as any, null), null);
assert.equal(pickNewerRestorePoint(null, [] as any), null);

// 7) settings search: tatweel + Arabic-Indic digits + missing fields.
assert.equal(normalizeSettingsSearchText('الإعــدادات ٣'), 'الاعدادات 3');
assert.equal(matchesSettingsSearch(
  { title: 'الإعدادات', description: undefined as any, keywords: undefined as any },
  'undefined'), false, 'missing fields do not match "undefined"');

// 8) CSV formula guard: BOM / zero-width prefix before '='.
assert.ok(escapeCsvCell('\uFEFF=2+2').startsWith("'"), 'BOM-prefixed formula neutralised');
assert.ok(escapeCsvCell('\u200B=2+2').startsWith("'"), 'ZWSP-prefixed formula neutralised');

// 9) complaint print: DD.MM.YYYY must not swap day/month or print Invalid Date.
{
  let html = '';
  (globalThis as any).window = {
    open: () => ({
      document: { write: (h: string) => { html = h; }, close: () => {}, readyState: 'complete', querySelectorAll: () => [] },
      focus: () => {}, print: () => {}, close: () => {},
    }),
  };
  generateStageManagerReportPrint({
    stageManagerName: 'Mgr', term: 'Term 1', reportDate: '2026-12-21', hodName: 'Hod',
    reportType: 'termly',
    complaints: [{
      id: 'c1', direction: 'TEACHER_TO_STUDENT', teacherName: 'T',
      studentNameAr: 'طالب', gradeClass: '5A', reason: 'r', actionTaken: 'a',
      timestamp: '06.10.2026', weeklyReportSent: true, weeklyReportDate: 'junk',
    }] as any,
  });
  assert.ok(!html.includes('Invalid Date'), 'no Invalid Date in complaint print');
  // 6 Oct 2026, not 10 Jun: Arabic month name for October is أكتوبر.
  assert.ok(html.includes('أكتوبر'), 'DD.MM.YYYY read as 6 October');
}

// 10) term visits: Arabic-Indic week number; absurd term range bounded.
assert.equal(parseWeekNumFromKey('الأسبوع ٤١'), 41);
{
  const weeks = extractWeeksFromVisits([], true, '0001-01-01', '9999-12-31');
  assert.ok(weeks.length <= 260, `term range capped, got ${weeks.length}`);
}

console.log('review23 round8 settings/backup/supervision+MCP/security: all ok');
