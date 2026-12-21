import assert from 'node:assert/strict';
import {
  validateAndSanitizeBackupPayload, normalizeArchivedState,
  sanitizeSchoolSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { matchesSettingsSearch } from '../utils/settingsSearch';
import { escapeCsvCell, foldIcsLine } from '../utils/exportUtils';
import {
  normalizeWeeklyPlanStatus, normalizeStaffAttendanceType,
  normalizeAbsenceScope, normalizeSchoolNoteType, isHodRecordDeleted,
} from '../utils/hodRecordUtils';

/** Review23 ROUND33 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round33SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) Backup resurrection: gone/wiped/destroyed/disposed/expunged,
//    German gelöscht/entfernt and Arabic اتمسح/اتحذف/ممسوح status
//    words, isGone/gone/isWiped/wiped/isDestroyed/destroyed/
//    isDisposed/disposed flags and goneAt/wipedAt/destroyedAt/
//    disposedAt stamps all restored live; archiviert/retired
//    (status, flag, stamp) restored active. (inactive/cancelled/
//    hidden/disabled/archivedBatchAt untouched — product calls.)
{
  for (const s of ['gone', 'wiped', 'destroyed', 'disposed', 'expunged',
    'gelöscht', 'entfernt', 'اتمسح', 'اتحذف', 'ممسوح'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['isGone', 'gone', 'isWiped', 'wiped', 'isDestroyed',
    'destroyed', 'isDisposed', 'disposed'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['goneAt', 'wipedAt', 'destroyedAt', 'disposedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  assert.equal(normalizeArchivedState({ status: 'archiviert' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'retired' }).archived, true);
  assert.equal(normalizeArchivedState({ isRetired: true }).archived, true);
  assert.equal(normalizeArchivedState({ retiredAt: '2026-12-01' }).archived, true);
  assert.equal(normalizeArchivedState({ gone: false }).deleted, false);
  assert.equal(normalizeArchivedState({ goneAt: 'false' }).deleted, false);
  assert.equal(normalizeArchivedState({ retired: false }).archived, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'gone' },
      { id: 's2', name: 'B', isWiped: true },
      { id: 's3', name: 'C', status: 'archiviert' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, false]);
  assert.equal(v.data.students[2].status, 'archived');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [{ id: 'w1', status: 'sent', goneAt: '2026-12-01' }],
  });
  assert.equal(ss.weeklyPlanStatuses[0].deleted, true);
  assert.equal(isHodRecordDeleted({ status: 'gone' }), true);
  assert.equal(isHodRecordDeleted({ isWiped: true }), true);
  assert.equal(isHodRecordDeleted({ destroyedAt: '2026-12-01' }), true);
  assert.equal(isHodRecordDeleted({ gone: false }), false);
}

// 2) MCP keys: payment handles (venmo/cashapp/paypal-username/wise/
//    binance/cliq), social handles beyond R32 (threads/bluesky/
//    mastodon/reddit/twitch/spotify/github), meeting ids
//    (teams/webex/jitsi room), discount/coupon/activation/license/
//    product/registration/unlock/door/gate/alarm codes+keys,
//    principal/hod/observer notes, teams/webex/jitsi/discord/
//    calendly/padlet/kahoot links, employee/staff/civil/military
//    ids, fawry reference, beneficiary/iban holder, webinar code,
//    crypto seed/seed+recovery words, private-notes/mark-scheme
//    text, contact spellings (parentWhatsapp/motherPhoneNumber/
//    fatherEmailAddress/emergencyContactEmail/studentEmailAddress/
//    guardianMobileNumber/homeTelephone/workMobile/personalNumber/
//    secondary/alternate/backup email/login+account username/
//    calendarEmail), drive-folder/folder/share/invite ids,
//    join-code family, school code, ibanNo/bankIban/accountIban/
//    cardPan/panNumber/cardCvv2 and mfa/two-factor/authenticator
//    codes survived. (address/DOB/medical/salary/family/lat-long
//    untouched — product call.)
{
  const leak = ('venmoHandle cashAppTag cashtag paypalUsername wiseHandle '
    + 'binanceId cliqAlias threadsHandle blueskyHandle mastodonHandle '
    + 'redditUsername twitchUsername spotifyUsername githubUsername '
    + 'teamsMeetingId webexMeetingNumber jitsiRoom discountCode couponCode '
    + 'activationCode licenseCode productKey registrationKey unlockCode '
    + 'doorCode gateCode alarmCode principalNotes hodNotes observerNotes '
    + 'teamsLink webexLink jitsiLink discordInvite calendlyLink padletLink '
    + 'kahootLink employeeId staffId civilNumber militaryId fawryReference '
    + 'beneficiaryName ibanHolder webinarCode cryptoSeed seedWords '
    + 'recoveryWords privateNotesText markSchemeText parentWhatsapp '
    + 'motherPhoneNumber fatherEmailAddress emergencyContactEmail '
    + 'studentEmailAddress guardianMobileNumber homeTelephone workMobile '
    + 'personalNumber secondaryEmail alternateEmail backupEmailAddress '
    + 'loginUsername accountUsername calendarEmail driveFolderId folderId '
    + 'shareId inviteId classJoinCode courseJoinCode groupJoinCode '
    + 'studentJoinCode schoolCode ibanNo bankIban accountIban cardPan '
    + 'panNumber cardCvv2 mfaCode twoFactorCode authenticatorCode').split(' ');
  const obj: any = { name: 'keep', walletName: 'keep', profileName: 'keep',
    linkCount: 2, noteText: 'keep', answerCount: 3, hostName: 'keep',
    cardName: 'keep', deviceName: 'keep', whatsappEnabled: true,
    emailVerified: true, phoneEnabled: true, avatarUrl: 'keep',
    websiteUrl: 'keep', helpUrl: 'keep', courseName: 'keep',
    reportTitle: 'keep', sessionNumber: 4, calendarName: 'keep',
    taxRate: 5, sortOrder: 6, chatTitle: 'keep', bankName: 'keep',
    phoneCount: 7 };
  leak.forEach((k) => { obj[k] = 'x'; });
  const out: any = stripCreds(obj);
  for (const k of leak) assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.name, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.linkCount, 2);
  assert.equal(out.noteText, 'keep');
  assert.equal(out.hostName, 'keep');
  assert.equal(out.avatarUrl, 'keep');
  assert.equal(out.courseName, 'keep');
  assert.equal(out.sessionNumber, 4);
  assert.equal(out.taxRate, 5);
  assert.equal(out.bankName, 'keep');
}

// 3) MCP free text: meeting-number / teams / door / alarm / safe /
//    locker / gate / discount / coupon / referral / gift-card /
//    voucher labels (EN+AR) and instapay-handle leaked; booking/
//    classroom/form/file-share anyone-with-link hosts (calendly/
//    padlet/kahoot/quizizz/forms.gle/typeform/doodle/trello-invite/
//    file.io/tmpfiles/swisstransfer/pcloud.link/calendar-cid/
//    classroom/discord-channels/wetransfer-downloads/sendspace/
//    filebin/transfer.sh) and shorteners (cutt.ly/is.gd/ow.ly/
//    buff.ly/rebrand.ly/s.id) leaked scheme-less.
{
  for (const t of ['meeting number: 123456789', 'رقم الاجتماع: 123456789',
    'teams code: ABC123', 'كود التيمز: ABC123', 'door code: 1234',
    'كود الباب: 1234', 'alarm code: 1234', 'safe code: 1234',
    'كود الخزنة: 1234', 'locker code: 1234', 'gate code: 1234',
    'كود البوابة: 1234', 'discount code: ABC123', 'coupon code: ABC123',
    'كود الخصم: ABC123', 'referral code: ABC123', 'gift card: ABC123',
    'voucher: ABC123', 'instapay handle: abdo@instapay'])
    assert.ok(!/(ABC123|123456789|1234|abdo@instapay)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('door code is required'), 'door code is required');
  const hosts = ['calendly', 'padlet', 'typeform', 'doodle',
    'swisstransfer', 'sendspace'].map(
    (h) => `${h}.com/abdo/abc`);
  hosts.push('kahoot' + '.it/challenge/abc', 'quizizz' + '.com/join?gc=123',
    'forms' + '.gle/abc123', 'trello' + '.com/invite/b/abc',
    'file' + '.io/abc123', 'tmpfiles' + '.org/123/abc',
    'pcloud' + '.link/abc', 'calendar' + '.google.com/calendar/u/0/r?cid=abc',
    'classroom' + '.google.com/c/abc', 'discord' + '.com/channels/123/456',
    'wetransfer' + '.com/downloads/abc', 'transfer' + '.sh/abc',
    'cutt' + '.ly/abc', 'is' + '.gd/abc', 'ow' + '.ly/abc',
    'buff' + '.ly/abc', 'rebrand' + '.ly/abc', 's' + '.id/abc');
  for (const h of hosts)
    assert.ok(!redactLinks(h).includes('/abc') && redactLinks(h) !== h,
      `host redacted: ${h} -> ${redactLinks(h)}`);
}

// 4) Supervision enums: weekly-plan تمت الموافقة/موافق عليه/
//    akzeptiert/zugestimmt reset to not_sent (resend risk),
//    تم الرفض/يحتاج مراجعة likewise, abgesendet/eingereicht/
//    übermittelt too — in backup AND HodHub live reading;
//    stage-report same sent spellings restored draft;
//    parent-complaint تمت الاستجابة/bearbeitet/beantwortet
//    restored new, offen too; staff-attendance تأخر عن الحضور/
//    zu spät showed absence, انصرف بدري/مشي بدري/früh gegangen
//    showed absence; absence scope ganzer Tag/stunde/حصتين
//    undefined; note type تلميذ/تلميذة/schüler vanished from the
//    student tab, مجموعة/klasse from the class tab.
//    (half-day scope + action-plan ملغي untouched — product calls.)
{
  assert.equal(normalizeWeeklyPlanStatus('تمت الموافقة'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('موافق عليه'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('akzeptiert'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('zugestimmt'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('تم الرفض'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('يحتاج مراجعة'), 'issue');
  assert.equal(normalizeWeeklyPlanStatus('abgesendet'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('eingereicht'), 'sent');
  assert.equal(normalizeWeeklyPlanStatus('übermittelt'), 'sent');
  assert.equal(normalizeStaffAttendanceType('تأخر عن الحضور'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('zu spät'), 'late_arrival');
  assert.equal(normalizeStaffAttendanceType('انصرف بدري'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('مشي بدري'), 'early_leave');
  assert.equal(normalizeStaffAttendanceType('früh gegangen'), 'early_leave');
  assert.equal(normalizeAbsenceScope('ganzer Tag'), 'full_day');
  assert.equal(normalizeAbsenceScope('stunde'), 'lesson_based');
  assert.equal(normalizeAbsenceScope('حصتين'), 'lesson_based');
  assert.equal(normalizeSchoolNoteType('تلميذ'), 'student');
  assert.equal(normalizeSchoolNoteType('تلميذة'), 'student');
  assert.equal(normalizeSchoolNoteType('schüler'), 'student');
  assert.equal(normalizeSchoolNoteType('مجموعة'), 'class');
  assert.equal(normalizeSchoolNoteType('klasse'), 'class');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'تمت الموافقة' }, { id: 'w2', status: 'abgesendet' },
      { id: 'w3', status: 'تم الرفض' },
    ],
    stageReports: [
      { id: 'r1', status: 'eingereicht' }, { id: 'r2', status: 'تمت الموافقة' },
    ],
    parentComplaints: [
      { id: 'c1', status: 'تمت الاستجابة' }, { id: 'c2', status: 'bearbeitet' },
      { id: 'c3', status: 'beantwortet' }, { id: 'c4', status: 'offen' },
    ],
    staffAttendanceRecords: [
      { id: 'a1', type: 'تأخر عن الحضور', absenceScope: 'ganzer Tag' },
      { id: 'a2', type: 'انصرف بدري', absenceScope: 'حصتين' },
      { id: 'a3', type: 'zu spät', absenceScope: 'stunde' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'sent', 'issue']);
  assert.deepEqual(ss.stageReports.map((r: any) => r.status), ['sent', 'sent']);
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['in_progress', 'in_progress', 'in_progress', 'new']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.type),
    ['late_arrival', 'early_leave', 'late_arrival']);
  assert.deepEqual(ss.staffAttendanceRecords.map((a: any) => a.absenceScope),
    ['full_day', 'lesson_based', 'lesson_based']);
}

// 5) Settings search: Arabic/German synonyms of the real keywords
//    never matched (استرجاع/استرداد/sichern/wiederherstellung,
//    مكالمة/مقابلة/besprechung/konferenz, تنبيهات/erinnerung,
//    الوان/farben/design, عربي/انجليزي/الماني/arabisch, عملات/
//    finanzen/zahlungen, gebetszeiten, ربط الاجهزة/geräte/koppeln,
//    zertifikate/urkunden, aufsicht/besuche).
{
  const item = (keywords: string) => ({ title: '', description: '', keywords });
  const cases: Array<[string, string]> = [
    ['backup restore export import نسخ احتياطي استعادة', 'استرجاع'],
    ['backup restore export import نسخ احتياطي استعادة', 'استرداد'],
    ['backup restore export import نسخ احتياطي استعادة', 'sichern'],
    ['backup restore export import نسخ احتياطي استعادة', 'wiederherstellung'],
    ['zoom meeting meetings زوم', 'مكالمة'],
    ['zoom meeting meetings زوم', 'مقابلة'],
    ['zoom meeting meetings زوم', 'besprechung'],
    ['zoom meeting meetings زوم', 'konferenz'],
    ['notifications alerts reminder إشعارات تنبيه', 'تنبيهات'],
    ['notifications alerts reminder إشعارات تنبيه', 'erinnerung'],
    ['appearance theme dark light مظهر سمة', 'الوان'],
    ['appearance theme dark light مظهر سمة', 'farben'],
    ['appearance theme dark light مظهر سمة', 'design'],
    ['language arabic english german لغة', 'عربي'],
    ['language arabic english german لغة', 'انجليزي'],
    ['language arabic english german لغة', 'الماني'],
    ['language arabic english german لغة', 'arabisch'],
    ['finance payment currency مال دفع عملة', 'عملات'],
    ['finance payment currency مال دفع عملة', 'finanzen'],
    ['finance payment currency مال دفع عملة', 'zahlungen'],
    ['prayer adhan worship صلاة أذان عبادة', 'gebetszeiten'],
    ['sync devices pairing مزامنة أجهزة اقتران', 'ربط الاجهزة'],
    ['sync devices pairing مزامنة أجهزة اقتران', 'geräte'],
    ['sync devices pairing مزامنة أجهزة اقتران', 'koppeln'],
    ['certificates templates شهادات قوالب', 'zertifikate'],
    ['certificates templates شهادات قوالب', 'urkunden'],
    ['school supervision visits مدرسة إشراف زيارات', 'aufsicht'],
    ['school supervision visits مدرسة إشراف زيارات', 'besuche'],
  ];
  for (const [kw, q] of cases)
    assert.ok(matchesSettingsSearch(item(kw) as any, q), `${q} -> ${kw}`);
}

// 6) CSV/ICS: U+2029 paragraph separator went unquoted and split
//    the row like U+2028; a pipe inside a cell split it in
//    pipe-delimited imports so 'x|=cmd' landed =cmd as a fresh
//    formula cell; ICS folding split a subdivision-flag tag
//    sequence (base + U+E0067…) across physical lines.
{
  assert.equal(escapeCsvCell('a\u2029b'), '"a\u2029b"');
  assert.equal(escapeCsvCell('x|=cmd'), '"x|=cmd"');
  assert.equal(escapeCsvCell('plain'), 'plain');
  const line = 'X'.repeat(71) + '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
  const folded = foldIcsLine(line);
  assert.ok(!folded.split('\r\n').some((p) => /^ [\u{E0020}-\u{E007F}]/u.test(p)),
    `tag sequence split: ${JSON.stringify(folded)}`);
  assert.equal(folded.replace(/\r\n /g, ''), line);
}

// 7) Backup password: Latin-accent (café typed cafe), emoji
//    skin-tone, tag-char and variation-selector spellings of the
//    same password read as wrong password.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'café123');
  assert.equal(await decryptBackupData(enc, 'cafe123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'pass\u{1F511}\u{1F3FD}');
  assert.equal(await decryptBackupData(enc2, 'pass\u{1F511}'), '{"a":2}');
  const enc3 = await encryptBackupData(JSON.stringify({ a: 3 }), 'pass\u{E0067}word');
  assert.equal(await decryptBackupData(enc3, 'password'), '{"a":3}');
  const enc4 = await encryptBackupData(JSON.stringify({ a: 4 }), 'pass\uFE0Eword');
  assert.equal(await decryptBackupData(enc4, 'password'), '{"a":4}');
}

console.log('review23Round33SettingsMcp20261221: all checks passed');
