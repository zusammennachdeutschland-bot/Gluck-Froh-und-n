import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { sanitizeInitialData } from '../services/dataSanitizer';
import {
  readWifiOnlyUpdateSetting, writeWifiOnlyUpdateSetting, shouldWaitForWifi,
} from '../shared/appUpdateInstallerPlugin';
import { clampBottomNavTabCount, visibleBottomNavIds, splitBottomNavIds } from '../utils/bottomNavTabs';
import { calculateDelayMinutes, calculateTeacherDisciplineScore, calculateStaffAttendanceMetrics } from '../utils/staffAttendanceUtils';
import { isParentComplaintResolved, isActionPlanActive } from '../utils/hodRecordUtils';
import { mergeComplaintSources } from '../utils/complaintMerge';
import { buildFinanceSnapshot } from '../services/financeSnapshotService';
import {
  __redactLiveLinksFromTextForTesting as redact,
  __redactPhonesFromTextForTesting as redactPhones,
  __stripCredentialKeysForTesting as stripCreds,
  redactPendingCommandDetails,
  __writeToolDefsForTesting as WRITE_DEFS,
} from '../api/mcpServer';
import {
  TEACHER_COMMAND_TYPES, isTeacherCommandType, validateTeacherCommand,
} from '../shared/teacherCommands';
import { findUncoveredBoodyFeatureFiles, BOODY_UI_FILE_BASELINE_20261220, BOODY_SERVICE_FILE_BASELINE_20261220, BOODY_FEATURE_FILE_COVERAGE } from '../utils/boodyFeatureRegistry';

/**
 * Area 8 real scenarios (2026-12-22): settings / supervision / MCP
 * security. Unwired. Run: npx tsx src/tests/realScenarios20261222Settings.test.ts
 * All secrets below are obviously fake shapes, never real values.
 */
let n = 0;
const ok = (cond: unknown, msg: string) => { n++; assert.ok(cond, msg); };
const eq = (a: unknown, b: unknown, msg: string) => { n++; assert.equal(a, b, msg); };
const read = (p: string) => readFileSync(p, 'utf8');

// --- Settings persistence: a real restart payload survives sanitize ---
const boot = sanitizeInitialData({
  dl_theme: 'amoled', dl_language: 'de', dl_accent_color: 'purple',
  dl_notification_settings: { lessonReminder: { enabled: false }, paymentDue: { enabled: true } },
  dl_groups: [], dl_students: [], dl_lessons: [], dl_payments: [],
});
eq(boot['dl_theme'], 'amoled', 'theme kept across restart');
eq(boot['dl_language'], 'de', 'language kept across restart');
eq(boot['dl_notification_settings'].lessonReminder.enabled, false, 'lesson reminder off kept');
ok('sound' in boot['dl_notification_settings'].lessonReminder
  || 'priority' in boot['dl_notification_settings'].lessonReminder
  || Object.keys(boot['dl_notification_settings'].lessonReminder).length > 1,
  'partial category deep-merged over defaults, not bare');
eq(boot['dl_notification_settings'].paymentDue.enabled, true, 'payment reminder on kept');
// AppContext validates theme/language values on boot (invalid -> default).
const ctx = read('src/context/AppContext.tsx');
ok(ctx.includes("saved === 'dark' || saved === 'amoled'"), 'theme whitelist on boot');
ok(ctx.includes("['ar', 'en', 'de'].includes(saved)"), 'language whitelist on boot');
ok(ctx.includes("storage.setItem('dl_theme', t)"), 'theme write persists');
ok(ctx.includes("storage.setItem('dl_language', lang)"), 'language write persists');
ok(ctx.includes("storage.setItem('dl_notification_settings', newSettings)"), 'notification write persists');

// --- Wi-Fi-only: default ON, toggle persists, cellular waits ---
const store = new Map<string, string>();
const fakeStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => { store.set(k, v); },
};
eq(readWifiOnlyUpdateSetting(fakeStorage as any), true, 'wifi-only defaults ON (cost rule)');
eq(writeWifiOnlyUpdateSetting(false, fakeStorage as any), true, 'toggle off writes');
eq(store.get('dl_update_wifi_only'), 'false', 'toggle off persisted');
eq(readWifiOnlyUpdateSetting(fakeStorage as any), false, 'toggle off read back');
eq(writeWifiOnlyUpdateSetting(true, fakeStorage as any), true, 'toggle on writes');
eq(readWifiOnlyUpdateSetting(fakeStorage as any), true, 'toggle on read back');
eq(shouldWaitForWifi(true, 'cellular' as any), true, 'cellular waits when wifi-only on');
eq(shouldWaitForWifi(true, 'wifi' as any), false, 'wifi proceeds');
eq(shouldWaitForWifi(false, 'cellular' as any), false, 'cellular proceeds when off');

// --- Dock reorder kept: saved order + count survive, rest in drawer ---
const order = ['home', 'students', 'schedule', 'payments', 'parentPortal', 'hod', 'settings', 'worship'];
eq(clampBottomNavTabCount('5'), 5, 'stored dock count parsed');
eq(clampBottomNavTabCount('99'), 8, 'dock count clamped to max');
eq(clampBottomNavTabCount('2'), 4, 'dock count clamped to min');
assert.deepEqual(visibleBottomNavIds(order, 5), order.slice(0, 5)); n++;
assert.deepEqual(splitBottomNavIds(order.slice(0, 5)), { left: order.slice(0, 3), right: order.slice(3, 5) }); n++;
ok(!read('src/components/ReorderBottomNavModal.tsx').includes('isRedundantScreenHidden'),
  'dock reorder screen kept (not hidden)');

// --- Setup wizard kept: skip keeps language, completion flag persists ---
const wizard = read('src/components/SetupWizard.tsx');
ok(!wizard.includes('isRedundantScreenHidden'), 'setup wizard kept (not hidden)');
ok(wizard.includes("localStorage.getItem('dl_setup_completed') === 'true'"), 'wizard does not reappear after completion');
ok(wizard.includes('handleSkipSetup') && wizard.includes('setLanguage(language)'), 'skip keeps chosen language');

// --- Supervision: attendance / discipline / complaints realistic flow ---
eq(calculateDelayMinutes('08:00', '08:20'), 20, 'late by 20 minutes');
eq(calculateDelayMinutes('08:00', '07:55'), 0, 'early is not late');
const school: any = {
  presence: {}, schedule: {}, teacherSchedules: {},
  periodSettings: { periodsCount: 7, firstPeriodStart: '08:00', defaultDuration: 45, customDurations: {} },
  customTimedSessions: [],
};
const records: any[] = [
  { id: 'r1', teacherId: 't1', teacherName: 'Herr Mohamed', date: '2026-12-14', type: 'absence', absenceStatus: 'excused', reason: 'مرضي' },
  { id: 'r2', teacherId: 't1', teacherName: 'Herr Mohamed', date: '2026-12-15', type: 'absence', absenceStatus: 'unexcused', reason: '' },
  { id: 'r3', teacherId: 't1', teacherName: 'Herr Mohamed', date: '2026-12-16', type: 'late_arrival', delayMinutes: 20 },
];
const metrics = calculateStaffAttendanceMetrics(records, [{ id: 't1', name: 'Herr Mohamed', isActive: true } as any], school, 'all', 'all');
eq(metrics.teacherStats[0].absences, 2, 'two absences counted');
eq(metrics.teacherStats[0].excusedAbsences, 1, 'only the excused absence is excused');
ok(calculateTeacherDisciplineScore(records) < 100, 'infractions lower discipline score');
eq(calculateTeacherDisciplineScore([]), 100, 'clean record scores 100');
// Visit rating: no invented score anywhere in the hub.
ok(!read('src/components/HodHubView.tsx').includes('overallScore || 70'), 'visit rating never invented');
// Complaint lifecycle: filed -> sent stays sent -> resolved; plan active until resolved.
const merged = mergeComplaintSources(
  [{ id: 'c1', weeklyReportSent: false, status: 'new' } as any],
  [{ id: 'c1', weeklyReportSent: true, weeklyReportDate: '2026-12-20T00:00:00.000Z', status: 'new' } as any]);
eq(merged.length, 1, 'same complaint in two stores is one complaint');
eq(merged[0].weeklyReportSent, true, 'sent complaint stays sent');
eq(isParentComplaintResolved({ status: 'resolved' }), true, 'resolved complaint resolved');
eq(isParentComplaintResolved({ status: 'new' }), false, 'new complaint pending');
eq(isActionPlanActive({ status: 'ACTIVE' }), true, 'open action plan active');
eq(isActionPlanActive({ status: 'RESOLVED' }), false, 'resolved action plan closed');

// --- MCP whitelist: only known commands, writes need confirmation ---
eq(TEACHER_COMMAND_TYPES.length, 29, 'whitelist size');
eq(isTeacherCommandType('delete_everything'), false, 'unknown command type rejected');
eq(isTeacherCommandType('record_payment'), true, 'known command type accepted');
// Write tools = whitelist minus the two deliberately disabled types.
const writeTypes = new Set(WRITE_DEFS.map((d) => d.type));
eq(WRITE_DEFS.length, 27, '27 write tools');
ok(!writeTypes.has('extend_homework_deadline' as any) && !writeTypes.has('block_date' as any),
  'disabled commands have no MCP tool');
for (const def of WRITE_DEFS) {
  ok((TEACHER_COMMAND_TYPES as readonly string[]).includes(def.type), `write tool ${def.type} whitelisted`);
  ok(def.description.includes('confirmation'), `write tool ${def.type} states confirmation required`);
}
// A queued doc: unknown type / spoofed source / already-executed never reach the card.
const now = Date.now();
const doc = (over: any = {}) => ({
  id: 'cmd1', type: 'record_payment', ownerUid: 'teacher_1', createdBy: 'muse',
  status: 'pending', payload: { studentId: 's1', amount: 600 },
  createdAt: new Date(now).toISOString(), expiresAt: new Date(now + 3600_000).toISOString(), ...over,
});
eq(validateTeacherCommand(doc()).ok, true, 'real pending payment command validates for the card');
eq(validateTeacherCommand(doc({ type: 'wipe_all_data' })).ok, false, 'unknown command never reaches card');
eq(validateTeacherCommand(doc({ createdBy: 'someone_else' })).ok, false, 'spoofed source rejected');
eq(validateTeacherCommand(doc({ status: 'executed' })).ok, false, 'executed command not re-confirmable');
eq(validateTeacherCommand(doc({ payload: { studentId: 's1', amount: 0 } })).ok, false,
  '0-amount never marked paid');
eq(validateTeacherCommand(doc({ expiresAt: new Date(now - 1000).toISOString() })).ok, false, 'expired command rejected');

// --- MCP redaction: realistic secret/link shapes in free text ---
const leaks: Array<[string, string, string]> = [
  ['portal token link', 'رابط ولي الأمر https://gluck.example/portal?token=AbC123xYz987QwErTy خلاص', 'AbC123xYz987'],
  ['zoom pwd link', 'join https://us05web.zoom.us/j/81234567890?pwd=QwErTy123456AbCd now', 'QwErTy123456'],
  ['bare zoom', 'zoom.us/j/81234567890', '81234567890'],
  ['meet link', 'https://meet.google.com/abc-defg-hij', 'abc-defg-hij'],
  ['spaced IBAN', 'IBAN EG38 0019 0005 0000 0002 6318 0002 شكرا', '6318'],
  ['bare IBAN', 'حسابي EG38001900050000000263180002', 'EG380019'],
  ['german IBAN', 'Konto DE89 3704 0044 0532 0130 00 danke', '0532'],
  ['instapay handle', 'حول على abdo.teacher@instapay', 'abdo.teacher@instapay'],
  ['card spaced', 'card 4242 4242 4242 4242', '4242 4242'],
  ['groq key', 'key gsk'+'_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789AbCdEfGh end', 'gsk'+'_AbCd'],
  ['google key', 'AIza'+'Sy'+'AbCdEfGhIjKlMnOpQrStUvWxYz01234', 'AIza'+'Sy'],
  ['github token', 'ghp_'+'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789', 'ghp'+'_AbCd'],
  ['bearer', 'Authorization: Bearer AbCdEfGhIjKlMnOpQrStUvWxYz0123456789', 'AbCdEfGhIjKl'],
  ['jwt', 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV', 'eyJhbGci'],
];
for (const [name, input, needle] of leaks) {
  ok(!redact(input).includes(needle), `${name} redacted from MCP text`);
}
// Normal teaching text survives untouched.
eq(redact('حصة كارما الخميس 9 ونص Wohnen صفحة 12'), 'حصة كارما الخميس 9 ونص Wohnen صفحة 12', 'lesson note untouched');
eq(redact('دفع 600 جنيه من 1200'), 'دفع 600 جنيه من 1200', 'amounts untouched');
eq(redact('Grade 10 Klasse 5A period 3'), 'Grade 10 Klasse 5A period 3', 'class codes untouched');
// Phone in a note (vodafone cash) redacted by the phone redactor.
ok(!redactPhones('فودافون كاش 01012345678').includes('01012345678'), 'wallet phone redacted');
// Nested export shape: credential keys dropped, bare copies in notes redacted.
const stripped: any = stripCreds({
  student: { name: 'Karma', portalToken: 'AbC123xYz987', note: 'token AbC123xYz987 ok' },
  bank: { iban: 'EG38001900050000000263180002', accountNumber: '123456789012' },
  zoom: { joinUrl: 'https://zoom.us/j/81234567890?pwd=QwErTy123456' },
  apiKey: 'gsk'+'_AbCdEfGhIjKlMnOpQrStUvWxYz0123456789',
});
const strippedJson = JSON.stringify(stripped);
ok(!strippedJson.includes('AbC123xYz987'), 'portal token gone incl. note copy');
ok(!strippedJson.includes('EG380019'), 'bank IBAN gone');
ok(!strippedJson.includes('81234567890'), 'zoom link gone');
ok(!strippedJson.includes('gsk_'), 'api key gone');
eq(stripped.student.name, 'Karma', 'student name survives export');
// Pending-command details: another MCP client cannot replay secrets.
const pendingJson = JSON.stringify(redactPendingCommandDetails({
  type: 'add_student',
  payload: { name: 'Karma', parentPhone: '01012345678', note: 'iban EG38 0019 0005 0000 0002 6318 0002 https://zoom.us/j/81234567890?pwd=QwErTy123456' },
}));
ok(!pendingJson.includes('01012345678'), 'pending phone redacted');
ok(!pendingJson.includes('6318'), 'pending IBAN redacted');
ok(!pendingJson.includes('81234567890'), 'pending zoom redacted');
ok(pendingJson.includes('Karma'), 'pending still identifies the command');

// --- Finance snapshot minimal: balances only, no account secrets/notes ---
const snap = buildFinanceSnapshot('teacher_1',
  [{ id: 'a1', name: 'Bank', type: 'bank', currency: 'EGP', initialBalance: 1000, currentBalance: 1600,
     iban: 'EG38001900050000000263180002', accountNumber: '123456789012', note: 'secret note' } as any],
  [{ id: 't1', accountId: 'a1', type: 'income', amount: 600, date: '2026-12-20', description: 'Karma payment 01012345678' } as any],
  (a: any) => a.currentBalance);
const snapJson = JSON.stringify(snap);
ok(!snapJson.includes('EG380019'), 'snapshot carries no IBAN');
ok(!snapJson.includes('123456789012'), 'snapshot carries no account number');
ok(!snapJson.includes('secret note') && !snapJson.includes('Karma payment'), 'snapshot carries no notes/descriptions');
eq(snap.accounts[0].displayedBalance, 1600, 'snapshot balance is the displayed balance');
eq(snap.accounts[0].transactionCount, 1, 'snapshot counts transactions, not their content');

// --- Boody parity guard: new feature without a Boody action rejected ---
const baseline = [...BOODY_UI_FILE_BASELINE_20261220, ...BOODY_SERVICE_FILE_BASELINE_20261220];
assert.deepEqual(
  findUncoveredBoodyFeatureFiles(['src/components/BrandNewFeatureView.tsx'], baseline, BOODY_FEATURE_FILE_COVERAGE),
  ['src/components/BrandNewFeatureView.tsx']); n++;
assert.deepEqual(
  findUncoveredBoodyFeatureFiles(['src/components/BrandNewFeatureView.tsx'], baseline, {
    ...BOODY_FEATURE_FILE_COVERAGE,
    'src/components/BrandNewFeatureView.tsx': { labelAr: 'ميزة جديدة', actions: ['add_todo'], access: 'execute' } as any,
  }), []); n++;

console.log(`realScenarios20261222Settings: ${n} checks passed`);
