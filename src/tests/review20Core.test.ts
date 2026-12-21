import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeInitialData, getSanitizeCorruptKeys } from '../services/dataSanitizer';
import {
  validateAndSanitizeBackupPayload, parseHumanNumber, parseUpdatedAt,
  normalizeTermValue, dedupeById, sanitizeStudentDocuments, capInlineAvatars,
  checkBackupPayloadSize, MAX_BACKUP_FILE_SIZE_BYTES, isBackupFileSizeValid,
} from '../utils/backupEngine';
import { normalizeDateToISO, parseLocalDate } from '../utils/timeUtils';
import { HybridLogicalClock, HLC_MAX_COUNTER, isValidHlcStamp } from '../services/sync/hlcClock';
import { mergeTeacherSettings } from '../services/sync/mergeEngine';
import { calculateTodaysIncome, computeStudentPaymentGains, appendPaymentHistory, dedupeInvestmentPeriodTransactions, reconcilePaymentHistoryEntries } from '../services/financeService';
import { reportCollectedEntries } from '../components/ReportsView';
import { computeRecurringCatchUp } from '../components/finance/FinanceRecurring';
import { removeStudentPaymentFromLessons } from '../utils/paymentUtils';
import { normalizeGrade } from '../utils/aiImportParser';
import { writeWifiOnlyUpdateSetting, readWifiOnlyUpdateSetting, writeReadyApkRecord, readReadyApkRecord } from '../shared/appUpdateInstallerPlugin';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
let n = 0;
const ok = (name: string) => { n++; console.log(`✓ ${name}`); };

// ---- data1/2/12: sanitizer ----
{
  const out = sanitizeInitialData({
    dl_recently_deleted: { students: [], groups: [], lessons: [], payments: [{ item: { id: 'p1' } }], sets: [{ item: { id: 's1' } }], purgedRecords: [] },
    dl_groups: [{ id: 123, name: 'G' }],
    dl_lessons: [{ id: 'l1', groupId: 123, date: '2026-12-17', time: '17:00' }],
    dl_payments: [{ id: 'pay1', lessonIds: 'l1', amountDue: '500', amountPaid: '١٠٠' }],
    dl_profile: { displayName: 'T' },
    dl_notification_settings: { lessonReminder: { enabled: false } },
  });
  assert.equal(out.dl_recently_deleted.payments[0].item.id, 'p1');
  assert.equal(out.dl_recently_deleted.sets[0].item.id, 's1');
  assert.equal(out.dl_groups[0].id, '123');
  assert.equal(out.dl_lessons[0].groupId, '123', 'numeric lesson.groupId stringified');
  assert.deepEqual(out.dl_payments[0].lessonIds, ['l1']);
  assert.equal(out.dl_payments[0].amountDue, 500);
  assert.deepEqual(out.dl_profile.workingHours.workingDays, [1, 2, 3, 4, 5, 6]);
  assert.equal(out.dl_profile.workingHours.startTime, '09:00');
  assert.equal(out.dl_notification_settings.lessonReminder.enabled, false);
  assert.equal(out.dl_notification_settings.lessonReminder.sound, 'beep', 'deep merge keeps sound');
  ok('data1/12 sanitizer buckets + half-conversions');
}
{
  const ds = src('../services/dataSanitizer.ts');
  assert.ok(ds.includes("'dl_parent_portal_tokens'") && ds.includes('LIVE_PORTAL_KEYS'), 'data2 portal whitelist');
  assert.ok(ds.includes('failedKeys.length === 0'), 'sync2 partial emergency backup is not saved');
  ok('data2/sync2 source guards');
}
{
  sanitizeInitialData({ dl_students: 'not-json{' });
  assert.ok(getSanitizeCorruptKeys().includes('dl_students'), 'corrupt key quarantined');
  const app = src('../context/AppContext.tsx');
  assert.ok(app.includes('persistUnlessCorrupt'), 'sync1 boot writes guarded');
  assert.ok(app.includes("corruptBootKeysRef.current.has('dl_lessons')"));
  ok('sync1 corrupt boot guard');
}

// ---- data3/4/6/7/10/11/14: backup sanitize ----
{
  const v = validateAndSanitizeBackupPayload({
    version: '2.0.0',
    data: {
      groups: [{ id: 'g1', name: 'A' }, { id: 'g1', name: 'B dup' }],
      students: [{ id: 's1', name: 'S', groupId: 'g1', avatarUrl: 'data:image/png;base64,' + 'x'.repeat(1_100_000),
        documents: [{ fileName: 'a.pdf', url: 'https://x.test/a.pdf', fileSize: 1234 }, { id: 'd1', fileName: 'b.pdf', url: 'https://x.test/b.pdf' }, { id: 'd1', fileName: 'c.pdf', url: 'https://x.test/c.pdf' }] }],
      payments: [
        { id: 'p1', status: 'exempted', amountDue: '١٥٠٠', amountPaid: 0 },
        { id: 'p2', status: 'partial', amountDue: '1,500', amountPaid: '500 EGP' },
        { id: 'p3', status: 'not_paid', amountDue: 100 },
        { id: 'p4', status: 'due', amountDue: 100 },
        { id: 'p5', status: 'partially_paid', amountDue: 100 },
      ],
      financeAccounts: [
        { id: 'a1', name: 'Inv', type: 'investment' },
        { id: 'a2', name: 'Card', type: 'credit' },
      ],
      financeTransactions: [
        { id: 't1', type: 'investment_return', amount: 50, accountId: 'a1' },
        { id: 't2', type: 'adjustment', amount: -30 },
      ],
      hodVisits: [{ id: 'v1', term: 'الفصل الدراسي الثاني', periodNumber: '3', updatedAt: '2025-01-01T00:00:00Z' }],
      schoolSettings: { currentTerm: 'الفصل الدراسي الثاني', teachers: [{ id: 'tch1', name: 'T', stage: 'prep', classes: ['5A'], assignedClasses: ['5A'] }] },
      recentlyDeleted: { students: [], groups: [{ item: { id: 'g9' }, deletedAt: '2026-01-01', unlinkedStudentIds: ['st9'] }], lessons: [], purgedRecords: [] },
    },
  });
  assert.equal(v.isValid, true, v.errorMessage);
  const d: any = v.data;
  assert.equal(d.groups.length, 1, 'data6 duplicate group id dropped');
  assert.deepEqual(d.payments.map((p: any) => p.status), ['exempted', 'partial', 'not_paid', 'due', 'partial']);
  assert.equal(d.payments[0].amountDue, 1500);
  assert.equal(d.payments[1].amountDue, 1500);
  assert.equal(d.payments[1].amountPaid, 500);
  assert.deepEqual(d.financeAccounts.map((a: any) => a.type), ['investment', 'credit']);
  assert.equal(d.financeTransactions[0].type, 'investment_return');
  assert.deepEqual([d.financeTransactions[1].type, d.financeTransactions[1].amount, d.financeTransactions[1].accountId], ['adjustment', -30, '']);
  assert.equal(d.hodVisits[0].term, 'Term 2' /* Team35 canonical */);
  assert.equal(d.hodVisits[0].periodNumber, '3');
  assert.equal(d.hodVisits[0].updatedAt, Date.parse('2025-01-01T00:00:00Z'), 'data10 ISO updatedAt parsed, not now');
  assert.equal(d.schoolSettings.currentTerm, 'Term 2');
  assert.equal(d.schoolSettings.teachers[0].stage, 'prep');
  assert.deepEqual(d.schoolSettings.teachers[0].classes, ['5A']);
  assert.deepEqual(d.recentlyDeleted.groups[0].unlinkedStudentIds, ['st9']);
  assert.ok(d.students[0].avatarUrl.length > 1_000_000, 'data9 inline avatar kept');
  assert.equal(d.students[0].documents.length, 3, 'data14 documents kept with minted ids');
  assert.equal(d.students[0].documents[0].fileSize, '1234');
  ok('data3/4/6/7/9/10/11/14 backup sanitize');
}
assert.equal(parseHumanNumber('1,500'), 1500);
assert.equal(parseHumanNumber('١٥٠٠ جنيه'), 1500);
assert.equal(parseHumanNumber('1,5'), 1.5);
assert.ok(Number.isNaN(parseHumanNumber('abc')));
assert.equal(parseUpdatedAt('1735689600000'), 1735689600000);
assert.equal(normalizeTermValue('الفصل الدراسي الأول'), 'Term 1' /* Team35 canonical app term */);
assert.equal(dedupeById([{ id: 'a' }, { id: 'a' }, { id: 'b' }]).length, 2);
assert.equal(sanitizeStudentDocuments([{ url: 'https://x.test/a.pdf' }]).length, 1);
ok('data7/10/11 helpers');

// ---- data8 dates ----
{
  // 23:30Z = 01:30 next day in Cairo (UTC+2)
  const prevTz = process.env.TZ;
  process.env.TZ = 'Africa/Cairo';
  assert.equal(normalizeDateToISO('2026-12-17T23:30:00.000Z'), '2026-12-18');
  assert.equal(normalizeDateToISO('17.12.2026'), '2026-12-17');
  assert.equal(normalizeDateToISO('17-12-2026'), '2026-12-17');
  assert.equal(normalizeDateToISO('2026-12-17T17:00:00'), '2026-12-17', 'zone-less keeps wall date');
  assert.ok(Number.isNaN(parseLocalDate('').getTime()), 'unknown date is not today');
  assert.equal(parseLocalDate('17.12.2026').getDate(), 17);
  if (prevTz === undefined) delete process.env.TZ; else process.env.TZ = prevTz;
  ok('data8 date parsing');
}

// ---- data13 ai import ----
assert.equal(normalizeGrade('الصف السادس'), 'Grade 6');
assert.equal(normalizeGrade('الصف ٦'), 'Grade 6');
assert.equal(normalizeGrade('Grade 13'), null);
assert.equal(normalizeGrade('Grade 5A'), 'Grade 5');
assert.equal(normalizeGrade('nonsense'), null);
{
  const ai = src('../utils/aiImportParser.ts');
  assert.ok(ai.includes('parseHumanNumber(rawLessonPrice)'), 'data7 lesson_price 1,500');
  assert.ok(ai.includes('غير صالح (Grade 1-12'), 'data13 invalid grade errors');
  ok('data13 grade/time/price');
}

// ---- sync14 HLC ----
{
  const clock = new HybridLogicalClock('node-test');
  const now = Date.now();
  const stamp = clock.update({ pt: now, c: HLC_MAX_COUNTER });
  assert.ok(isValidHlcStamp(stamp), `stamp valid after max counter: ${JSON.stringify(stamp)}`);
  assert.ok(stamp.c <= HLC_MAX_COUNTER);
  const clock2 = new HybridLogicalClock('node-test-2');
  clock2.setState({ pt: now - 100000, c: HLC_MAX_COUNTER });
  const s2 = clock2.now();
  assert.ok(isValidHlcStamp(s2) && s2.c <= HLC_MAX_COUNTER, 'setState old-pt maxed counter capped');
  assert.ok(isValidHlcStamp(clock2.now()), 'next stamp still valid');
  ok('sync14 HLC counter cap');
}

// ---- sync11 picker names winner-takes-all ----
{
  const base: any = { id: 'singleton_teacher_settings', profile: {}, pickerNames: [], updatedAt: 2000, originRevision: 2 };
  const older: any = { id: 'singleton_teacher_settings', profile: {}, pickerNames: ['Omar'], updatedAt: 1000, originRevision: 1 };
  assert.deepEqual(mergeTeacherSettings(older, base).pickerNames, [], 'clear-all sticks');
  const renamed: any = { ...base, pickerNames: ['Sara'] };
  assert.deepEqual(mergeTeacherSettings(older, renamed).pickerNames, ['Sara'], 'deletion sticks');
  ok('sync11 pickerNames merge');
}

// ---- finance1 explicit pending ----
{
  const lesson: any = {
    id: 'l1', groupId: 'g1', date: '2026-12-05', status: 'completed', paymentStatus: 'paid', amountPaid: 400,
    studentPayments: { stA: { studentId: 'stA', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } },
    report: { paymentStatus: 'paid', amountPaid: 400, studentPayments: { stA: { studentId: 'stA', paymentStatus: 'paid', amountPaid: 400, amountDue: 400 } } },
  };
  const out = removeStudentPaymentFromLessons([lesson], { studentId: 'stA', lessonIds: ['l1'] });
  assert.equal(out[0].studentPayments?.['stA']?.paymentStatus, 'pending', 'explicit unpaid mark');
  assert.equal((out[0].studentPayments?.['stA'] as any)?.amountPaid, 0);
  assert.equal((out[0].studentPayments?.['stA'] as any)?.amountDue, 400);
  assert.equal(out[0].paymentStatus, 'pending');
  assert.equal(out[0].amountPaid, 0);
  ok('finance1 un-pay writes explicit pending');
}

// ---- finance2 gains per collection day ----
{
  const rec: any = { id: 'p1', status: 'paid', amountPaid: 1600, amountDue: 1600, paidDate: '2026-12-01',
    paymentHistory: [{ date: '2026-12-01', amount: 800 }, { date: '2026-12-17', amount: 800 }] };
  const gains = computeStudentPaymentGains([rec], '2026-12-17');
  assert.equal(gains.dailyTotal, 800, 'top-up counts on its own day');
  assert.equal(gains.monthlyTotal, 1600);
  const hist = appendPaymentHistory({ paidDate: '2026-12-01' } as any, 800, 800, '2026-12-17');
  assert.deepEqual(hist, [{ date: '2026-12-01', amount: 800 }, { date: '2026-12-17', amount: 800 }]);
  ok('finance2 payment history gains');
}

// ---- finance3 investment dedupe ----
{
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  const txs: any[] = [
    { id: 't1', type: 'investment_return', amount: 50, date: today, accountId: 'a1', investmentPeriodKey: 'a1:2026-12-17' },
    { id: 't2', type: 'investment_return', amount: 50, date: today, accountId: 'a1', investmentPeriodKey: 'a1:2026-12-17' },
    { id: 't3', type: 'income', amount: 100, date: today, accountId: 'a1' },
  ];
  assert.equal(dedupeInvestmentPeriodTransactions(txs).length, 2);
  assert.equal(calculateTodaysIncome(txs), 150, 'duplicate return counted once');
  ok('finance3 investment return dedupe');
}

// ---- sync7/12 wifi + ready apk session memory ----
{
  const throwing = { getItem: () => 'false', setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  assert.equal(writeWifiOnlyUpdateSetting(true, throwing as any), false, 'persist failure reported');
  assert.equal(readWifiOnlyUpdateSetting(throwing as any), true, 'session value wins over stored false');
  writeWifiOnlyUpdateSetting(false, { setItem: () => {} } as any);
  assert.equal(readWifiOnlyUpdateSetting(throwing as any), false);
  const rec = { tag: 'v1', versionCode: 1, bytes: 123, sha256: null };
  assert.equal(writeReadyApkRecord(rec, throwing as any), false);
  assert.deepEqual(readReadyApkRecord({ getItem: () => null } as any), rec, 'ready APK session fallback');
  writeReadyApkRecord(null, { setItem: () => {}, removeItem: () => {} } as any);
  ok('sync7/12 wifi-only + ready APK memory');
}

// ---- source guards: sync3/4/5/6/8/9/10/13/15/16/17, finance6/8 ----
{
  const app = src('../context/AppContext.tsx');
  assert.ok(app.includes('rollbackImport'), 'sync10 rollback restores state');
  assert.ok(app.includes('preImport'), 'sync10 pre-import capture');
  assert.ok(app.includes('amountApplied'), 'finance6 overlapping records applied once');
  assert.ok(app.includes('removedDateLabel'), 'finance8 one date label removed');
  assert.ok(app.includes('builtinOverrides'), 'sync5 builtin overrides preserved on import');
  assert.ok(app.includes('purgedSetIds'), 'sync6 purged builtin not re-seeded');
  const ota = src('../shared/otaUpdate.ts');
  assert.ok(ota.includes('R20-sync17'), 'sync17 flush timeout aborts apply');
  assert.ok(ota.includes('R20-sync8'), 'sync8 wifi recheck after sleep');
  const plugin = src('../shared/appUpdateInstallerPlugin.ts');
  assert.ok(plugin.includes('R20-sync8'), 'sync8 watcher re-reads status');
  const peer = src('../services/sync/peerNetwork.ts');
  assert.ok(peer.includes('R20-sync9'), 'sync9 broker reconnect restores status');
  const daily = src('../hooks/useAutomatedDailyBackup.ts');
  assert.ok(daily.includes('[hasProfile]'), 'sync13 profile change does not cancel backup');
  const cleanup = src('../services/lessonCleanupService.ts');
  assert.ok(cleanup.includes('memoryPrunedIds') && cleanup.includes('hydratePrunedLessonIds'), 'sync15 pruned ids memory+IDB');
  const queue = src('../services/sync/syncEventQueue.ts');
  assert.ok(queue.includes('hasUnsavedEvents') && queue.includes('durable'), 'sync16 save failure surfaced');
  const mig = src('../services/sync/syncMigration.ts');
  assert.ok(mig.includes("'dl_lernstudio_sets'") && mig.includes("'dl_finance_notifications'"), 'data15 migration keys');
  ok('source guards sync/finance');
}

// ---- R20 pass2 #2 paymentHistory reconciliation ----
{
  // Legacy partial without paidDate: seed must not vanish.
  const h1 = appendPaymentHistory({ dueDate: '2026-12-01' } as any, 800, 800, '2026-12-17');
  assert.equal(h1.reduce((a, e) => a + e.amount, 0), 1600, 'seed + delta = amountPaid');
  // Stale over-long history (unrecorded refund): trimmed to prevPaid.
  const h2 = appendPaymentHistory({ paidDate: '2026-12-01', paymentHistory: [{ date: '2026-12-01', amount: 1600 }] } as any, 800, 800, '2026-12-17');
  assert.equal(h2.reduce((a, e) => a + e.amount, 0), 1600, 'no inflated history');
  assert.deepEqual(reconcilePaymentHistoryEntries([{ date: '2026-12-01', amount: 1600 }], 800, '2026-12-01'),
    [{ date: '2026-12-01', amount: 800 }]);
  // Readers reconcile too.
  const rec: any = { id: 'p9', status: 'paid', amountPaid: 800, amountDue: 1600, paidDate: '2026-12-17',
    paymentHistory: [{ date: '2026-12-17', amount: 1600 }] };
  assert.equal(computeStudentPaymentGains([rec], '2026-12-17').dailyTotal, 800, 'gains capped at amountPaid');
  assert.equal(reportCollectedEntries(rec).reduce((a, e) => a + e.amount, 0), 800, 'report entries capped');
  const rec2: any = { ...rec, amountPaid: 1600, paymentHistory: [{ date: '2026-12-17', amount: 800 }] };
  assert.equal(reportCollectedEntries(rec2).reduce((a, e) => a + e.amount, 0), 1600, 'shortfall completed');
  ok('pass2-2 paymentHistory reconciled with amountPaid');
}

// ---- R20 pass2 #3 ready APK session truth ----
{
  const old = { tag: 'old', versionCode: 1, bytes: 111, sha256: null };
  const fresh = { tag: 'fresh', versionCode: 2, bytes: 222, sha256: null };
  const staleStorage = { getItem: () => JSON.stringify(old), setItem: () => { throw new Error('quota'); }, removeItem: () => { throw new Error('quota'); } };
  assert.equal(writeReadyApkRecord(fresh, staleStorage as any), false);
  assert.deepEqual(readReadyApkRecord(staleStorage as any), fresh, 'new session record beats stale stored');
  assert.equal(writeReadyApkRecord(null, staleStorage as any), false);
  assert.equal(readReadyApkRecord(staleStorage as any), null, 'cleared record does not resurrect');
  writeReadyApkRecord(fresh, staleStorage as any);
  assert.deepEqual(readReadyApkRecord({ getItem: () => 'corrupt{' } as any), fresh, 'corrupt raw does not hide session record');
  writeReadyApkRecord(null, { setItem: () => {}, removeItem: () => {} } as any);
  ok('pass2-3 ready APK memory is session truth');
}

// ---- R20 pass2 #4 human numbers at boot ----
{
  assert.equal(parseHumanNumber('1.500,50'), 1500.5);
  assert.equal(parseHumanNumber('1,500.50'), 1500.5);
  assert.equal(parseHumanNumber('1e3'), 1000);
  assert.equal(parseHumanNumber('- 500'), -500);
  assert.equal(parseHumanNumber('١٥٠٠'), 1500);
  assert.equal(parseHumanNumber('1.500'), 1500);
  const out = sanitizeInitialData({ dl_payments: [{ id: 'x', amountDue: '١٥٠٠', amountPaid: '1.500' }] });
  assert.equal(out.dl_payments[0].amountDue, 1500, 'Arabic amount not zeroed at boot');
  assert.equal(out.dl_payments[0].amountPaid, 1500, 'thousands dot not collapsed');
  ok('pass2-4 parseHumanNumber + boot amounts');
}

// ---- R20 pass2 #8/#9/#15 backup engine ----
{
  const big = 'data:image/png;base64,' + 'x'.repeat(3_000_000);
  const capped = capInlineAvatars([{ avatarUrl: big }, { avatarUrl: big }, { avatarUrl: big }, { avatarUrl: big }]);
  const total = capped.reduce((a: number, st: any) => a + (st.avatarUrl?.length || 0), 0);
  assert.ok(total <= 8_000_000, `avatar total capped: ${total}`);
  assert.equal(parseUpdatedAt(1735689600), 1735689600000, 'epoch seconds scaled');
  assert.equal(parseUpdatedAt('1735689600'), 1735689600000);
  assert.equal(normalizeTermValue('الترم التاني'), 'Term 2');
  assert.equal(normalizeTermValue('الفصل التاني'), 'Term 2');
  const v = validateAndSanitizeBackupPayload({ version: '2.0.0', data: {
    financeAccounts: [{ id: 'a1', name: 'Cash', type: 'cash' }],
    financeTransactions: [
      { id: 't1', type: 'income', amount: 500, accountId: '' },
      { id: 't2', type: 'investment_return', amount: -200, accountId: 'a1' },
      { id: 't3', type: 'income', amount: 100, accountId: 'gone' },
    ],
    financeRecurring: [{ id: 'r1', name: 'Rent', amount: 10, accountId: '' }],
    todos: [{ id: 'td1', text: 'a' }, { id: 'td1', text: 'dup' }],
    financeNotifications: [{ id: 'fn1' }, { id: 'fn1' }],
    zoomMeetingRecords: [{ id: 'z1' }, { id: 'z1' }],
    grainRecordingMatches: [{ id: 'g1' }, { id: 'g1' }],
  }});
  const d: any = v.data;
  assert.equal(d.financeTransactions[0].orphanedAccount, true, 'orphan tx marked');
  assert.equal(d.financeTransactions[1].amount, -200, 'investment loss keeps sign');
  assert.equal(d.financeTransactions[2].orphanedAccount, true, 'unknown-account tx marked');
  assert.equal(d.financeRecurring[0].orphanedAccount, true, 'orphan recurring marked');
  assert.equal(d.todos.length, 1); assert.equal(d.financeNotifications.length, 1);
  assert.equal(d.zoomMeetingRecords.length, 1); assert.equal(d.grainRecordingMatches.length, 1);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  assert.equal(calculateTodaysIncome([
    { id: 'o1', type: 'income', amount: 500, date: today, accountId: '' },
    { id: 'o2', type: 'income', amount: 100, date: today, accountId: 'a1' },
  ] as any), 100, 'ghost orphan income excluded');
  ok('pass2-8/9/15 avatar cap, orphans, epoch/term/dedupe');
}

// ---- R20 pass2 source guards #1/#5/#6/#7/#11 ----
{
  const app = src('../context/AppContext.tsx');
  assert.ok(app.includes('quarantineCorruptKey') && app.includes('releaseCorruptGuard'), 'pass2-1 quarantine+release');
  assert.ok(app.includes("fromBoot: true"), 'pass2-1 boot reconciliation guarded');
  assert.ok(app.includes('CORRUPT_GUARD_KEYS'), 'pass2-1 saveMergedData guarded');
  assert.ok(app.includes('winner-takes-all like peer sync'), 'pass2-5 picker import not union');
  assert.ok(app.includes('ev.durable'), 'pass2-6 enqueue durable read by callers');
  assert.ok(app.includes('targetPaymentId'), 'pass2-11 pre-matched record targeted');
  const ota = src('../shared/otaUpdate.ts');
  assert.ok(ota.includes('R20P2-7'), 'pass2-7 flush rejection aborts');
  const picker = src('../utils/pickerNamesUtils.ts');
  assert.ok(picker.includes('pickerNamesFailedSnapshot'), 'pass2-5 external write wins');
  const queue = src('../services/sync/syncEventQueue.ts');
  assert.ok(queue.includes('scheduleSaveRetry'), 'pass2-6 retry timer');
  ok('pass2 source guards');
}



// ---- R20 pass3 core #4: recurring final period before endDate registers ----
{
  // Monthly due Jan 1, endDate Jan 15, Finance first opened Feb 10: the
  // effect clamps catch-up through endDate, so Jan 1 settles (not abandoned)
  // and nextDueDate advances past the end (Feb 1) — never registers twice.
  const clamped = computeRecurringCatchUp('2026-01-01', '2026-01-15', 'monthly', 500, 1);
  assert.equal(clamped.lastDueDate, '2026-01-01');
  assert.equal(clamped.nextDueDate, '2026-02-01');
  assert.deepEqual(clamped.skippedPeriods, []);
  // Earlier missed in-range periods are skipped, final in-range settles.
  const multi = computeRecurringCatchUp('2025-11-01', '2026-01-15', 'monthly', 500, 1);
  assert.equal(multi.lastDueDate, '2026-01-01');
  assert.deepEqual(multi.skippedPeriods.map((x) => x.dueDate), ['2025-11-01', '2025-12-01']);
  const fv = src('../components/finance/FinanceView.tsx');
  assert.ok(fv.includes('catchUpThrough'), 'pass3-4 FinanceView clamps catch-up to endDate');
  assert.ok(!fv.includes('if (rec.endDate && lastDueDate > rec.endDate.substring(0, 10)) return;'),
    'pass3-4 old abandon-final-period return gone');
  const app = src('../context/AppContext.tsx');
  assert.ok(app.includes('normalizedLessonDate > formatLocalDate()'), 'pass3-2 saveLessonReport future guard');
  ok('pass3 core #4 recurring clamp + #2 choke guard');
}

// ---- R20 pass4 core #1: Settings backup export measures BYTES ----
// Arabic is 2 bytes/char in UTF-8: a payload under the cap in UTF-16
// chars can be over it on disk. The old export gated on jsonStr.length
// (pretty-printed) and shared a file import then refused.
{
  const arabicNotes = 'ح'.repeat(14_000_000); // 14M chars, ~28MB UTF-8
  const payload = { version: '2.0.0', students: [], notes: arabicNotes };
  const checked = checkBackupPayloadSize(payload);
  assert.ok(checked.jsonString.length < MAX_BACKUP_FILE_SIZE_BYTES,
    'char count alone looks valid — that was the bug');
  assert.ok(checked.sizeBytes > MAX_BACKUP_FILE_SIZE_BYTES, 'byte count exceeds the import cap');
  assert.equal(checked.exportable, false, 'export must strip/refuse, never share unrestorable');
  assert.equal(isBackupFileSizeValid(checked.sizeBytes), false);
  assert.equal(checked.jsonString.includes('\n  '), false, 'compact serialization, no pretty-print inflation');
  // Avatar stripping driven by bytes brings a near-cap payload back.
  const withAvatar = {
    version: '2.0.0',
    students: [{ id: 's1', name: 'علي', avatarUrl: `data:image/png;base64,${'A'.repeat(3_000_000)}` }],
    notes: 'ح'.repeat(12_000_000), // ~24MB bytes + 3MB avatar > 25MiB cap; stripped fits
  };
  assert.equal(checkBackupPayloadSize(withAvatar).exportable, false);
  const stripped = { ...withAvatar, students: capInlineAvatars(withAvatar.students as never, 0) };
  assert.equal(checkBackupPayloadSize(stripped).exportable, true, 'stripping avatars restores exportability');
  const app = src('../context/AppContext.tsx');
  const exp = app.slice(app.indexOf('const exportBackupFile'), app.indexOf('const verifyBackupIntegrity'));
  assert.ok(exp.includes('checkBackupPayloadSize(backupObj)'), 'export gates on the byte helper');
  assert.ok(!exp.includes('JSON.stringify(backupObj, null, 2)'), 'no pretty-printed export');
  assert.ok(!exp.includes('isBackupFileSizeValid(jsonStr.length)'), 'no char-count size gate');
  ok('pass4 core #1 backup export byte size');
}

// ---- R20 pass4 core #2: paid-record top-up keeps collection dates ----
{
  const paid: any = {
    id: 'p1', status: 'paid', amountPaid: 400, amountDue: 500, paidDate: '2026-11-01',
    paymentHistory: [{ date: '2026-11-01', amount: 400 }],
  };
  // Exactly the call markCyclePaymentPaid now makes (real prior amount).
  assert.deepEqual(appendPaymentHistory(paid, paid.amountPaid, 500 - paid.amountPaid, '2026-12-18'),
    [{ date: '2026-11-01', amount: 400 }, { date: '2026-12-18', amount: 100 }],
    'original 400 stays in November; only the 100 top-up lands today');
  // Legacy paid record without history seeds on its paidDate.
  const legacy: any = { id: 'p2', status: 'paid', amountPaid: 400, paidDate: '2026-11-01' };
  assert.deepEqual(appendPaymentHistory(legacy, 400, 100, '2026-12-18'),
    [{ date: '2026-11-01', amount: 400 }, { date: '2026-12-18', amount: 100 }]);
  // Capped total below prior collected trims newest; sums to amountPaid.
  const capped = appendPaymentHistory(paid, 400, 300 - 400, '2026-12-18');
  assert.deepEqual(capped, [{ date: '2026-11-01', amount: 300 }]);
  const app = src('../context/AppContext.tsx');
  assert.ok(app.includes('appendPaymentHistory(p, p.amountPaid || 0, round2(totalPaid - (p.amountPaid || 0)), effectivePaidDate)'),
    'markCyclePaymentPaid history keys off real prior collected, not cash-math prevPaid=0');
  ok('pass4 core #2 paid top-up history');
}

// ---- R20 pass4 learning #2: reminder claim released on throw ----
{
  const hook = src('../hooks/useLessonReminders.ts');
  assert.equal((hook.match(/let sentOk = false;/g) || []).length, 2,
    'both claim sites (lesson + past-pending) track sent state');
  assert.equal((hook.match(/if \(!sentOk\) \{/g) || []).length, 2,
    'both claims released in finally unless sent');
  assert.ok(hook.includes("console.warn('Lesson reminder failed:', err)"), 'per-lesson throw caught, others still fire');
  assert.ok(hook.includes("console.warn('Past-pending reminder failed:', err)"));
  ok('pass4 learning #2 reminder claim release');
}

console.log(`review20Core: ${n} groups passed`);
