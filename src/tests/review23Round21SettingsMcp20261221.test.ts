import assert from 'node:assert/strict';
import {
  normalizeArchivedState, dedupeById, sanitizeComplaintRecord,
  sanitizeActionPlanRecord, sanitizeSchoolSettings,
  sanitizeInspirationSettings, encryptBackupData, decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { probeImageDimensions } from '../utils/fileImportGuards';
import { sanitizeCertificateFilename } from '../utils/certificateExportUtils';

/** Review23 ROUND21 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round21SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9';
const host = (...p: string[]) => p.join('.');

// 1) MCP keys: remaining app live-link field names survived the
// export strip — hangoutLink/conferenceJoinUrls (Calendar Meet
// joins), meetUrl/groupLink/inviteLink, the Zoom/Meet/recording
// spelling family (newJoinUrl, previousZoomUrl, recordingUrls,
// storedGrainUrl, onlineHomeworkShareUrl, telegramInviteLinks,
// activeStudentPortalLink …), embedUrl (YouTube recording embed),
// whatsappUrl (wa.me/<phone>) and paymentLink (the payment
// destination R16 stripped under its bank/wallet spellings).
// Innocent urls and boolean flags stay.
{
  const out: any = stripCreds({
    hangoutLink: 'x', conferenceJoinUrls: ['x'], meetUrl: 'x',
    groupLink: 'x', inviteLink: 'x', paymentLink: 'x',
    whatsappUrl: 'x', embedUrl: 'x', existingRecordingLink: 'x',
    extractedZoomJoinUrls: ['x'], historicalZoomJoinUrls: ['x'],
    meetingLinks: ['x'], newJoinUrl: 'x', newZoomJoinUrl: 'x',
    onlineHomeworkShareUrl: 'x', previousJoinUrl: 'x',
    previousZoomUrl: 'x', recordingUrls: ['x'], storedGrainUrl: 'x',
    targetZoomJoinUrls: ['x'], telegramInviteLinks: ['x'],
    activeStudentPortalLink: 'x',
    avatarUrl: 'keep', imageUrl: 'keep', mapsUrl: 'keep',
    audioUrl: 'keep', photoUrl: 'keep', logoUrl: 'keep',
    // R23R29: downloadUrl pin superseded by R26 (anyone-with-link
    // download URL stripped) — moved to the stripped side.
    downloadUrl: 'x', hasZoomJoinUrl: true,
    includePortalLinks: true, name: 'keep',
  });
  assert.deepEqual(out, {
    avatarUrl: 'keep', imageUrl: 'keep', mapsUrl: 'keep',
    audioUrl: 'keep', photoUrl: 'keep', logoUrl: 'keep',
    hasZoomJoinUrl: true,
    includePortalLinks: true, name: 'keep',
  }, 'remaining live-link/payment keys stripped, innocents kept');
}

// 2) MCP free text: scheme-less spellings of the R19/R20
// anyone-with-link hosts (teams/discord.gg/jitsi/figma/drive/
// telegram-bot/whereby/slack-invite/signal/webex) leaked whole —
// only the https:// forms were redacted — as did Notion/Canva/
// Miro/Google-Chat share links with a scheme.
{
  for (const url of [
    host('teams', 'microsoft', 'com') + '/l/meetup-join/19%3a' + T,
    host('discord', 'gg') + '/' + T,
    host('meet', 'jit', 'si') + '/Room' + T,
    host('figma', 'com') + '/file/' + T,
    host('api', 'telegram', 'org') + '/bot123:' + T + '/sendMessage',
    host('drive', 'google', 'com') + '/file/d/' + T + '/view',
    host('docs', 'google', 'com') + '/document/d/' + T,
    host('whereby', 'com') + '/room' + T,
    host('join', 'slack', 'com') + '/t/x/shared_invite/zt-' + T,
    host('signal', 'group') + '/#' + T,
    host('company', 'webex', 'com') + '/j.php?MTID=' + T,
    H + host('notion', 'so') + '/Page-' + T,
    H + host('www', 'canva', 'com') + '/design/' + T + '/edit',
    H + host('miro', 'com') + '/app/board/' + T,
    H + host('chat', 'google', 'com') + '/room/' + T,
  ]) {
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `scheme-less/share link redacted: ${url.slice(0, 48)}`);
  }
  assert.equal(redactLinks('see ' + host('figma', 'com') + ' end'),
    'see ' + host('figma', 'com') + ' end', 'bare host kept');
}

// 3) Archived/deleted flag spellings: isDeleted (the sync spelling)
// and numeric-string '1' restored live in normalizeArchivedState,
// lost dedupe ties, and — via deletedFlag, which only knew
// true/false — resurrected deleted supervision records.
{
  assert.equal(normalizeArchivedState({ isDeleted: true }).deleted, true);
  assert.equal(normalizeArchivedState({ archived: '1' }).archived, true);
  assert.equal(normalizeArchivedState({ deleted: '1' }).deleted, true);
  assert.equal(normalizeArchivedState({ archived: '0' }).archived, false);
  const deduped: any[] = dedupeById([
    { id: '1', updatedAt: 100, name: 'live' },
    { id: '1', updatedAt: 100, isDeleted: true, name: 'tomb' },
  ] as any);
  assert.equal(deduped[0].name, 'tomb', 'isDeleted tombstone wins tie');
  for (const v of ['yes', 'on', 'y', '1']) {
    assert.equal(sanitizeActionPlanRecord({ deleted: v }, 0).deleted, true,
      `supervision deleted:${v} stays deleted`);
  }
  assert.equal(sanitizeActionPlanRecord({ deleted: 'false' }, 0).deleted, false);
}

// 4) Complaint month/direction variants: abbreviated, German,
// hamza-less Arabic and yyyy-mm / mm-yyyy months were ignored
// (misfiled to the date's month); arrow/Arabic directions flipped
// STUDENT_TO_TEACHER to TEACHER_TO_STUDENT.
{
  for (const m of ['Oct', 'Oktober', 'اكتوبر', '2026-10', '10/2026']) {
    assert.equal(sanitizeComplaintRecord({ month: m, date: '2026-01-15' }, 0).month,
      'October', `month ${m}`);
  }
  assert.equal(sanitizeComplaintRecord({ month: 'Sept', date: '2026-01-15' }, 0).month, 'September');
  assert.equal(sanitizeComplaintRecord({ month: 'März', date: '2026-01-15' }, 0).month, 'March');
  assert.equal(sanitizeComplaintRecord({ direction: 'student->teacher' }, 0).direction,
    'STUDENT_TO_TEACHER');
  assert.equal(sanitizeComplaintRecord({ direction: 'طالب إلى معلم' }, 0).direction,
    'STUDENT_TO_TEACHER');
  assert.equal(sanitizeComplaintRecord({ direction: 'teacher->student' }, 0).direction,
    'TEACHER_TO_STUDENT');
}

// 5) Action-plan closed synonyms (completed/finished, German
// erledigt/abgeschlossen, منجز/مكتمل) restored ACTIVE.
{
  for (const s of ['completed', 'finished', 'erledigt', 'abgeschlossen', 'منجز', 'مكتمل']) {
    assert.equal(sanitizeActionPlanRecord({ status: s }, 0).status, 'RESOLVED', `status ${s}`);
  }
  assert.equal(sanitizeActionPlanRecord({ status: 'ACTIVE' }, 0).status, 'ACTIVE');
}

// 6) Settings/supervision enum synonyms: booklet 'n/a' restored
// not_completed, 'done'/'partial' reset, weekly-plan
// 'acknowledged' reset, parent-complaint 'closed' reopened as
// new, inspiration 'favourites_only' (British) reset to all.
{
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'n/a' }, { status: 'done' }, { status: 'partial' }],
    weeklyPlanStatuses: [{ status: 'acknowledged' }],
    parentComplaints: [{ status: 'closed' }, { status: 'open' }],
  });
  assert.equal(school.bookletObservations[0].status, 'na');
  assert.equal(school.bookletObservations[1].status, 'completed');
  assert.equal(school.bookletObservations[2].status, 'partially_completed');
  assert.equal(school.weeklyPlanStatuses[0].status, 'confirmed');
  assert.equal(school.parentComplaints[0].status, 'resolved');
  assert.equal(school.parentComplaints[1].status, 'new');
  assert.equal(sanitizeInspirationSettings({ source: 'favourites only' })?.source,
    'favorites_only');
}

// 7) SVG dimension probe bypasses: a >4 KB prolog comment pushed
// the root past the 4096-char head, a '>' inside an attribute
// value truncated the tag, tab-separated viewBox and a signed
// width were unprobeable (null = within cap) at 20000x20000.
{
  const svg = (s: string) => probeImageDimensions(new TextEncoder().encode(s));
  assert.deepEqual(
    svg('<!--' + 'x'.repeat(5000) + '--><svg width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'long prolog comment probed');
  assert.deepEqual(svg('<svg data-x="a>b" width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'attr value with > probed');
  assert.deepEqual(svg('<svg viewBox="0\t0\t20000\t20000"></svg>'),
    { width: 20000, height: 20000 }, 'tab viewBox probed');
  assert.deepEqual(svg('<svg width="+20000" height="+20000"></svg>'),
    { width: 20000, height: 20000 }, 'signed width probed');
  assert.deepEqual(svg('<svg width="100" height="50"></svg>'),
    { width: 100, height: 50 }, 'plain svg still probed');
}

// 8) Certificate filename: C1 controls, ALM and deprecated format
// chars survived into the exported filename.
{
  const name = sanitizeCertificateFilename('Ah\u0085med\u009F\u061C\u206A', 'pdf');
  assert.ok(!/[\u0080-\u009F\u061C\u206A-\u206F]/.test(name),
    `C1/format chars stripped: ${JSON.stringify(name)}`);
}

// 9) A base64url-mangled encrypted backup (chat/email round-trip
// rewrites +/ to -_ and drops padding) read as wrong password.
(async () => {
  const enc = await encryptBackupData({ students: [] }, 'pw123456');
  const urlSafe = enc.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.deepEqual(await decryptBackupData(urlSafe, 'pw123456'), { students: [] },
    'base64url backup decrypts');
  console.log('review23Round21SettingsMcp: all assertions passed');
})().catch((e) => { console.error(e); process.exit(1); });
