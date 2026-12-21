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
import { escapeCsvCell } from '../utils/exportUtils';
import { normalizeWeeklyPlanStatus } from '../utils/hodRecordUtils';

/** Review23 ROUND32 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round32SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

// 1) LEAD: payment amount/advance/refund/remaining/cycleNumber spread
//    raw from backup — grouped/Arabic money stayed a string (0 in
//    Number() consumers) and boolean true survived as invented money.
//    Report studentPayments map spread raw the same way ('Paid',
//    '1,600', true). Recorded money counts; boolean is 0/undefined,
//    never invented/paid.
{
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    payments: [
      { id: 'p1', studentId: 's1', status: 'paid', amount: '1,600',
        amountDue: '١٦٠٠', amountPaid: true, advanceAmount: '٤٠٠',
        refundAmount: true, remainingBalance: '1,200', cycleNumber: '٣' },
      { id: 'p2', studentId: 's1', status: 'paid', amount: true,
        amountDue: 1600, amountPaid: 0, advanceAmount: false },
    ],
    lessons: [{ id: 'l1', groupId: 'g1', report: {
      studentPayments: {
        s1: { status: 'Paid', amount: '1,600' },
        s2: { status: 'paid', amount: true },
        s3: { status: 'مدفوع', amount: '٤٠٠' },
      },
    } }],
  } });
  const [p1, p2] = v.data.payments;
  assert.equal(p1.amount, 1600);
  assert.equal(p1.amountPaid, 0, 'boolean amountPaid is 0, never invented');
  assert.equal(p1.advanceAmount, 400);
  assert.equal(p1.refundAmount, undefined, 'boolean refund is not money');
  assert.equal(p1.remainingBalance, 1200);
  assert.equal(p1.cycleNumber, 3);
  assert.equal(p2.amount, undefined, 'boolean amount is not 1 EGP');
  assert.equal(p2.advanceAmount, undefined);
  const sp = v.data.lessons[0].report.studentPayments;
  assert.deepEqual(sp.s1, { status: 'paid', amount: 1600 });
  assert.equal(sp.s2.amount, 0, 'boolean per-student amount is 0');
  assert.deepEqual(sp.s3, { status: 'paid', amount: 400 });
}

// 2) Backup resurrection: trashed/removed/purged/erased/void status
//    words, isTrashed/trashed/isRemoved/removed/isVoid/voided flags
//    and trashedAt/removedAt/purgedAt/erasedAt/voidedAt stamps all
//    restored live. (cancelled/hidden/disabled untouched — product
//    calls, not decided here.)
{
  for (const s of ['trashed', 'removed', 'purged', 'erased', 'void', 'voided'])
    assert.equal(normalizeArchivedState({ status: s }).deleted, true, s);
  for (const f of ['isTrashed', 'trashed', 'isRemoved', 'removed', 'isVoid', 'voided'])
    assert.equal(normalizeArchivedState({ [f]: true }).deleted, true, f);
  for (const f of ['trashedAt', 'removedAt', 'purgedAt', 'erasedAt', 'voidedAt'])
    assert.equal(normalizeArchivedState({ [f]: '2026-12-01' }).deleted, true, f);
  assert.equal(normalizeArchivedState({ trashed: false }).deleted, false);
  assert.equal(normalizeArchivedState({ trashedAt: 'false' }).deleted, false);
  const v: any = validateAndSanitizeBackupPayload({ version: 2, data: {
    students: [
      { id: 's1', name: 'A', status: 'trashed' },
      { id: 's2', name: 'B', isRemoved: true },
      { id: 's3', name: 'C', purgedAt: '2026-12-01' },
    ],
  } });
  assert.deepEqual(v.data.students.map((s: any) => s.deleted), [true, true, true]);
}

// 3) MCP keys: cryptoWallet, social profile/username/tag spellings
//    beyond R23/R31, personalMeetingId/pmi and referral/promo/
//    gift-card/voucher codes survived. (address/DOB/medical/salary/
//    family/lat-long untouched — product call.)
{
  const out: any = stripCreds({
    cryptoWallet: 'x', facebookProfile: 'x', snapchatUsername: 'x',
    discordTag: 'x', personalMeetingId: 'x', pmi: 'x',
    referralCode: 'x', promoCode: 'x', giftCardCode: 'x', voucherCode: 'x',
    name: 'keep', walletName: 'keep', promoCount: 2, profileName: 'keep',
  });
  for (const k of ['cryptoWallet', 'facebookProfile', 'snapchatUsername',
    'discordTag', 'personalMeetingId', 'pmi', 'referralCode', 'promoCode',
    'giftCardCode', 'voucherCode'])
    assert.ok(!(k in out), `${k} stripped`);
  assert.equal(out.name, 'keep');
  assert.equal(out.walletName, 'keep');
  assert.equal(out.promoCount, 2);
  assert.equal(out.profileName, 'keep');
}

// 4) MCP free text: join code / host key / كود الانضمام /
//    كلمة مرور الزوم (qualifier eaten) / swift: BIC labels leaked.
{
  for (const t of ['join code: ABC123', 'host key: 123456',
    'كود الانضمام: ABC123', 'كلمة مرور الزوم: abc123', 'swift: CIBEEGCX',
    'join code is ABC123', 'رمز الانضمام ABC123'])
    assert.ok(!/(ABC123|123456|abc123|CIBEEGCX)/.test(redactLinks(t)),
      `redacted: ${t} -> ${redactLinks(t)}`);
  assert.equal(redactLinks('join code is required'), 'join code is required');
}

// 5) Supervision enums: weekly-plan معتمد/genehmigt/abgelehnt reset
//    to not_sent (resend risk) in backup AND HodHub live reading;
//    stage-report genehmigt restored draft; parent-complaint
//    gelöst/eskaliert/مصعدة restored new.
{
  assert.equal(normalizeWeeklyPlanStatus('معتمد'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('genehmigt'), 'confirmed');
  assert.equal(normalizeWeeklyPlanStatus('abgelehnt'), 'issue');
  const ss: any = sanitizeSchoolSettings({
    weeklyPlanStatuses: [
      { id: 'w1', status: 'معتمد' }, { id: 'w2', status: 'genehmigt' },
      { id: 'w3', status: 'abgelehnt' },
    ],
    stageReports: [{ id: 'r1', status: 'genehmigt' }],
    parentComplaints: [
      { id: 'c1', status: 'gelöst' }, { id: 'c2', status: 'eskaliert' },
      { id: 'c3', status: 'مصعدة' },
    ],
  });
  assert.deepEqual(ss.weeklyPlanStatuses.map((w: any) => w.status),
    ['confirmed', 'confirmed', 'issue']);
  assert.equal(ss.stageReports[0].status, 'sent');
  assert.deepEqual(ss.parentComplaints.map((c: any) => c.status),
    ['resolved', 'in_progress', 'in_progress']);
}

// 6) Settings search: German compounds (datenexport/datensicherung/
//    datenimport/videokonferenz) and اجتماعات/اجتماع never matched
//    the real export/backup/import/zoom/meetings keywords.
{
  const backup = { title: 'Backup & Restore', description: '',
    keywords: 'backup restore export import نسخ احتياطي استعادة' };
  assert.ok(matchesSettingsSearch(backup as any, 'datenexport'));
  assert.ok(matchesSettingsSearch(backup as any, 'datensicherung'));
  assert.ok(matchesSettingsSearch(backup as any, 'datenimport'));
  const zoom = { title: 'Zoom Integration', description: '',
    keywords: 'zoom meeting meetings زوم' };
  assert.ok(matchesSettingsSearch(zoom as any, 'videokonferenz'));
  assert.ok(matchesSettingsSearch(zoom as any, 'اجتماعات زوم'));
  assert.ok(matchesSettingsSearch(zoom as any, 'اجتماع'));
}

// 7) CSV: a semicolon/tab inside a cell split it in semicolon-locale
//    Excel / TSV paste, so 'x;=cmd' landed =cmd as a fresh formula
//    cell. Quote cells carrying ; or tab like comma cells.
{
  assert.equal(escapeCsvCell('x;=cmd'), '"x;=cmd"');
  assert.equal(escapeCsvCell(';=1+1'), '";=1+1"');
  assert.equal(escapeCsvCell('x\t=cmd'), '"x\t=cmd"');
  assert.equal(escapeCsvCell('plain'), 'plain');
}

// 8) Backup password: an internal double-space (or tab) typed at
//    restore never matched the single-space password set at encrypt.
{
  const enc = await encryptBackupData(JSON.stringify({ a: 1 }), 'Pass Word 123');
  assert.equal(await decryptBackupData(enc, 'Pass  Word 123'), '{"a":1}');
  assert.equal(await decryptBackupData(enc, 'Pass\tWord 123'), '{"a":1}');
  const enc2 = await encryptBackupData(JSON.stringify({ a: 2 }), 'كلمة  السر');
  assert.equal(await decryptBackupData(enc2, 'كلمة السر'), '{"a":2}');
}

console.log('review23Round32SettingsMcp20261221: all checks passed');
