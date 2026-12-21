import assert from 'node:assert/strict';
import {
  normalizeArchivedState, dedupeById, normalizeTermValue,
  sanitizeNotificationSettings, sanitizeInspirationSettings,
  sanitizeSchoolSettings, sanitizeComplaintRecord,
  sanitizeActionPlanRecord, mergeBackupPayloadIntoWorkspace,
  decryptBackupData,
} from '../utils/backupEngine';
import {
  __redactLiveLinksFromTextForTesting as redactLinks,
  __stripCredentialKeysForTesting as stripCreds,
} from '../api/mcpServer';
import { probeImageDimensions } from '../utils/fileImportGuards';
import { sanitizeCertificateFilename } from '../utils/certificateExportUtils';
import { escapeCsvCell } from '../utils/exportUtils';

/** Review23 ROUND20 settings/backup/supervision/MCP/security — 2026-12-21.
 *  Run: TZ=Africa/Cairo npx tsx src/tests/review23Round20SettingsMcp20261221.test.ts
 *  (unwired on purpose — parent wires package.json) */

const H = 'https' + '://';
const T = 'TOK' + 'ENVALUE9';
const host = (...p: string[]) => p.join('.');

// 1) MCP keys: the app's own live-link key names (recordingUrl /
// recordingLink2 / zoomJoinUrl / meetingLink / shareUrl /
// telegramInviteLink …) survived the export strip — only the
// recordingLink/zoomLink spellings were listed. Answer-key plurals
// (expectedAnswers), authHash/pinHash, pairingKey, mnemonicPhrase
// and recoverySeed survived too. Innocent urls stay.
{
  const out: any = stripCreds({
    recordingUrl: 'x', recordingUrlPart2: 'x', recordingLink2: 'x',
    grainRecordingUrl: 'x', lessonRecordingLink: 'x',
    lessonRecordingLink2: 'x', zoomJoinUrl: 'x', meetingLink: 'x',
    zoomMeetingLink: 'x', zoomMeetingUrl: 'x', defaultZoomLink: 'x',
    defaultMeetLink: 'x', resolvedZoomLink: 'x',
    dailymotionEmbedUrl: 'x', shareUrl: 'x', telegramInviteLink: 'x',
    grainMeetCode: 'x', expectedAnswers: ['a'], modelAnswers: ['a'],
    answerExplanation: 'a', correctOption: 'a', authHash: 'x',
    pinHash: 'x', pairingKey: 'x', mnemonicPhrase: 'x',
    recoverySeed: 'x',
    avatarUrl: 'keep', imageUrl: 'keep', schoolLogoUrl: 'keep',
    baseUrl: 'keep', signatureUrl: 'keep', name: 'keep',
  });
  assert.deepEqual(out, {
    avatarUrl: 'keep', imageUrl: 'keep', schoolLogoUrl: 'keep',
    baseUrl: 'keep', signatureUrl: 'keep', name: 'keep',
  }, 'live-link/answer/hash keys stripped, innocents kept');
}

// 2) MCP free text: other meeting/invite anyone-with-link URLs
// (Teams/Webex/Jitsi/Whereby, Discord/Slack/Signal invites, Figma),
// the Telegram bot API URL (bot token in the path) and webhook
// paths leaked whole from notes.
{
  for (const url of [
    H + host('teams', 'microsoft', 'com') + '/l/meetup-join/19%3ameeting_' + T + '%40thread.v2/0',
    H + host('company', 'webex', 'com') + '/company/j.php?MTID=' + T,
    H + host('meet', 'jit', 'si') + '/Room' + T,
    H + host('whereby', 'com') + '/room' + T,
    H + host('discord', 'gg') + '/' + T,
    H + host('discord', 'com') + '/invite/' + T,
    H + host('join', 'slack', 'com') + '/t/team/shared_invite/zt-' + T,
    H + host('signal', 'group') + '/#' + T,
    H + host('www', 'figma', 'com') + '/file/' + T + '/Design',
    H + host('api', 'telegram', 'org') + '/bot123456:' + T + '/sendMessage',
    H + host('hooks', 'airtable', 'com') + '/workflows/v1/genericWebhook/appX/' + T,
    H + 'n8n.example.com/webhook/' + T,
  ]) {
    assert.ok(!redactLinks(`link ${url} end`).includes(T),
      `meeting/invite/webhook link redacted: ${url.slice(0, 48)}`);
  }
  assert.equal(redactLinks('see ' + H + host('discord', 'com') + ' end'),
    'see ' + H + host('discord', 'com') + ' end', 'bare host kept');
}

// 3) Archived resurrection variants: isArchived (the Lernstudio /
// express spelling), status:'deleted' and yes/on/y flag spellings
// restored ACTIVE/live; a deleted:'yes' tombstone lost dedupe ties.
{
  assert.equal(normalizeArchivedState({ isArchived: true }).archived, true);
  assert.equal(normalizeArchivedState({ isArchived: 'true' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'deleted' }).deleted, true);
  assert.equal(normalizeArchivedState({ deleted: 'yes' }).deleted, true);
  assert.equal(normalizeArchivedState({ archived: 'on' }).archived, true);
  assert.equal(normalizeArchivedState({ status: 'active', archived: false }).archived, false);
  const deduped: any[] = dedupeById([
    { id: '1', updatedAt: 100, name: 'live' },
    { id: '1', updatedAt: 100, deleted: 'yes', name: 'tomb' },
  ] as any);
  assert.equal(deduped[0].name, 'tomb', 'yes-tombstone wins tie');
}

// 4) Enum hyphen/space spellings reset settings/supervision enums
// to defaults (loud-bell, in-app, favorites only, partially-
// completed, not sent); a padded/hyphenated complaint direction
// flipped TEACHER<->STUDENT.
{
  assert.equal(sanitizeNotificationSettings({ alarmTone: 'loud-bell' })?.alarmTone, 'loud_bell');
  const insp = sanitizeInspirationSettings({
    frequency: 'before first lesson', displayMethod: 'in-app', source: 'favorites only',
  });
  assert.equal(insp?.frequency, 'before_first_lesson');
  assert.equal(insp?.displayMethod, 'in_app');
  assert.equal(insp?.source, 'favorites_only');
  const school: any = sanitizeSchoolSettings({
    bookletObservations: [{ status: 'partially-completed' }],
    weeklyPlanStatuses: [{ status: 'not sent' }],
  });
  assert.equal(school.bookletObservations[0].status, 'partially_completed');
  assert.equal(school.weeklyPlanStatuses[0].status, 'not_sent');
  assert.equal(sanitizeComplaintRecord({ direction: ' STUDENT_TO_TEACHER ' }, 0).direction,
    'STUDENT_TO_TEACHER', 'padded direction kept');
  assert.equal(sanitizeComplaintRecord({ direction: 'student-to-teacher' }, 0).direction,
    'STUDENT_TO_TEACHER', 'hyphen direction kept');
}

// 5) Supervision leftovers: an Arabic / numeric-string complaint
// month was ignored (misfiled to the date's month), and a closed/
// done/مغلق action plan restored ACTIVE.
{
  assert.equal(sanitizeComplaintRecord({ month: 'أكتوبر', date: '2026-01-15' }, 0).month, 'October');
  assert.equal(sanitizeComplaintRecord({ month: '3', date: '2026-01-15' }, 0).month, 'March');
  for (const s of ['closed', 'done', 'مغلق', 'تم الحل']) {
    assert.equal(sanitizeActionPlanRecord({ status: s }, 0).status, 'RESOLVED', `status ${s}`);
  }
  assert.equal(sanitizeActionPlanRecord({ status: 'ACTIVE' }, 0).status, 'ACTIVE');
}

// 6) Terms: term-one / Term I / bare II / trimester spellings never
// canonicalized and matched no term filter after restore.
{
  assert.equal(normalizeTermValue('term-one'), 'Term 1');
  assert.equal(normalizeTermValue('semester-two'), 'Term 2');
  assert.equal(normalizeTermValue('Term I'), 'Term 1');
  assert.equal(normalizeTermValue('II'), 'Term 2');
  assert.equal(normalizeTermValue('III'), 'Term 3');
  assert.equal(normalizeTermValue('trimester 2'), 'Term 2');
  assert.equal(normalizeTermValue('Term 12'), 'Term 12', 'junk stays junk');
}

// 7) A BOM-prefixed backup file (Windows editor / email round-trip)
// failed JSON.parse in both the plain decrypt path and the merge
// boundary — a valid backup read as corrupt / wrong password.
{
  const bomJson = '\uFEFF' + JSON.stringify({ students: [] });
  assert.equal(mergeBackupPayloadIntoWorkspace({} as any, bomJson).isValid, true,
    'BOM backup merges');
}

// 8) SVG dimension probe bypasses: viewBox scientific notation, a
// prolog comment containing '>', and a namespace-prefixed <svg:svg>
// root were unprobeable (null = within cap) at 20000x20000.
{
  const svg = (s: string) => probeImageDimensions(new TextEncoder().encode(s));
  assert.deepEqual(svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2e4 2e4"></svg>'),
    { width: 20000, height: 20000 }, 'viewBox exponent probed');
  assert.deepEqual(svg('<!-- a > b --><svg width="20000" height="20000"></svg>'),
    { width: 20000, height: 20000 }, 'comment with > probed');
  assert.deepEqual(svg('<svg:svg xmlns:svg="http://www.w3.org/2000/svg" width="20000" height="20000"></svg:svg>'),
    { width: 20000, height: 20000 }, 'namespaced svg probed');
  assert.deepEqual(svg('<svg width="100" height="50"></svg>'),
    { width: 100, height: 50 }, 'plain svg still probed');
}

// 9) Export guards: bidi-override / zero-width chars in a
// certificate filename spoofed the extension, and C1-adjacent
// separator prefixes (U+001C-U+001F) hid a CSV formula starter.
{
  const name = sanitizeCertificateFilename('Ahmed\u202Efdp', 'pdf');
  assert.ok(!/[‪-‮⁦-⁩]/.test(name), `bidi stripped: ${JSON.stringify(name)}`);
  assert.ok(!sanitizeCertificateFilename('Ah\u200Bmed', 'pdf').includes('\u200B'),
    'zero-width stripped');
  assert.equal(escapeCsvCell('\u001C=SUM(A1)'), "'\u001C=SUM(A1)", 'FS prefix guarded');
  assert.equal(escapeCsvCell('normal'), 'normal', 'plain cell kept');
}

decryptBackupData('\uFEFF' + JSON.stringify({ students: [] }))
  .then((v) => {
    assert.deepEqual(v, { students: [] }, 'BOM plain backup decrypts');
    console.log('review23Round20SettingsMcp: all assertions passed');
  })
  .catch((e) => { console.error(e); process.exit(1); });
