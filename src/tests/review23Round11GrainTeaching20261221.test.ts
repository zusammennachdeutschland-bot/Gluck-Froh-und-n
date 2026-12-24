// Review23 ROUND11 grain/zoom/sync/ota/storage+teaching/worship —
// 2026-12-21. NEW only (rounds 1-10 deduped): untouched modules
// (telegramChannelLink, shortLinkSanitizer image gate, verbGroupSync,
// mutationTracker active list, downloadedFilesService) plus the last
// legacy archived:true status-only filters in teaching paths.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round11GrainTeaching20261221.test.ts`.
import assert from 'node:assert/strict';
import { extractTelegramInviteLink, unanimousTelegramInviteLink } from '../shared/telegramChannelLink';
import { isSafePublicImageUrl } from '../shared/shortLinkSanitizer';
import { extractVerbGroupsFromLernstudioSets, hydrateVerbGroupSet, lernstudioSetToVerbGroup } from '../shared/verbGroupSync';
import { getActiveRecords, preloadMutationTrackerModules } from '../services/sync/mutationTracker';
await preloadMutationTrackerModules(); // Bundle E: mergeEngine on demand
import {
  mergeDownloadedFilesMetadata,
  sanitizeStorageFileName,
  uniqueStorageFileName
} from '../services/downloadedFilesService';
import { matchImportGroupsToExisting } from '../utils/aiImportParser';
import { englishizeGroupNames, findDuplicateStudentByName } from '../utils/nameUtils';
import { buildLessonReportCardData } from '../utils/reportCardShare';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('telegram invite: whitespace/newline injection never reaches report', () => {
  const doc = { families: { s1: { inviteLink: 'https://t.me/+abc\nادفع هنا https://evil.example' } } };
  assert.equal(extractTelegramInviteLink(doc, 's1'), '');
  assert.equal(unanimousTelegramInviteLink(doc, ['s1']), '');
  const ok = { families: { s1: { inviteLink: ' https://t.me/+AbC-123_x ' } } };
  assert.equal(extractTelegramInviteLink(ok, 's1'), 'https://t.me/+AbC-123_x');
  const bare = { families: { s1: { inviteLink: 'https://t.me/' } } };
  assert.equal(extractTelegramInviteLink(bare, 's1'), '', 'no channel path = no link');
});

check('public image gate: backslash host bypass closed, legit kept', () => {
  // Browsers resolve /\evil.example against a special-scheme base as
  // https://evil.example/ — the #38 IP-leak gate must reject it.
  assert.equal(isSafePublicImageUrl('/\\evil.example/x.png'), false);
  assert.equal(isSafePublicImageUrl('\\/evil.example/x.png'), false);
  assert.equal(isSafePublicImageUrl('/images/x.png'), true);
  assert.equal(isSafePublicImageUrl('data:image/png;base64,AAAA'), true);
  assert.equal(isSafePublicImageUrl('data:image/svg+xml;utf8,%3Csvg%3E'), true);
  assert.equal(isSafePublicImageUrl('data:text/html;base64,AAAA'), false);
  assert.equal(isSafePublicImageUrl('/x.png\nhttps://evil.example'), false);
});

check('verb groups: legacy archived/status-deleted set never extracted; junk items safe', () => {
  const base: any = {
    id: 'vgrp_x', title: 'Verben', setKind: 'verb_group',
    verbIds: ['machen'], items: [], updatedAt: 5
  };
  assert.equal(lernstudioSetToVerbGroup({ ...base, archived: true }), null);
  assert.equal(lernstudioSetToVerbGroup({ ...base, status: 'archived' }), null);
  assert.equal(lernstudioSetToVerbGroup({ ...base, status: 'deleted' }), null);
  assert.deepEqual(
    extractVerbGroupsFromLernstudioSets([{ ...base, archived: true }, base]).map((g) => g.id),
    ['vgrp_x']
  );
  const hydrated = hydrateVerbGroupSet({
    ...base, items: [null, { id: 'machen', arabic: 42 }, 'junk']
  } as any);
  assert.ok(Array.isArray(hydrated.items) && hydrated.items.length >= 1);
});

check('sync active list: status-deleted tombstone excluded, archived kept', () => {
  const rows: any = [
    { id: 'z1', status: 'deleted' },          // ZoomMeeting deleted shape
    { id: 'z2', status: 'active' },
    { id: 's1', status: 'archived' },          // archived lists need it
    { id: 's2', deleted: true },
    null
  ];
  assert.deepEqual(getActiveRecords(rows).map((r: any) => r.id), ['z2', 's1']);
});

check('downloaded files: ext traversal, dot names, junk taken/merge rows', () => {
  assert.ok(!sanitizeStorageFileName('Report', '../../evil').includes('/'));
  assert.ok(!sanitizeStorageFileName('..', 'pdf').startsWith('.'));
  assert.ok(!sanitizeStorageFileName('...').startsWith('.'));
  assert.equal(uniqueStorageFileName('A.pdf', [null, undefined, 42] as any), 'A.pdf');
  const merged = mergeDownloadedFilesMetadata([], [{
    id: 'm1', title: 'T', fileName: 'f.pdf', category: '__proto__',
    actionType: 'rm_rf', format: 'exe', createdAt: '2026-12-21T00:00:00Z',
    fileSizeBytes: -5
  } as any]);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].category, 'parent_reports');
  assert.equal(merged[0].actionType, 'download_pdf');
  assert.equal(merged[0].format, 'pdf');
  assert.ok((merged[0].fileSizeBytes ?? 0) >= 0);
});

check('teaching legacy flag: import match, duplicate name, englishize, report card', () => {
  const matches = matchImportGroupsToExisting(
    [{ group: { name: 'G1' }, students: [] }] as any,
    [{ id: 'g1', name: 'g1', status: 'active', archived: true } as any]
  );
  assert.equal(matches[0].existingGroupId, null, 'never enrol into legacy-archived group');

  assert.equal(
    findDuplicateStudentByName(
      [{ id: '1', name: 'Omar', status: 'active', archived: true } as any], 'Omar'),
    undefined, 'legacy-archived namesake never blocks a new student');

  // Legacy-archived Arabic group neither reserves nor receives a suffix:
  // the live group converting to the same English name stays unsuffixed.
  const { groups } = englishizeGroupNames([
    { id: 'g-arch', name: 'مجموعة أ', status: 'active', archived: true },
    { id: 'g-live', name: 'مجموعة أ', status: 'active' }
  ] as any);
  const live = groups.find((g: any) => g.id === 'g-live') as any;
  assert.ok(!/\(\d+\)$/.test(live.name), `live name unsuffixed, got ${live.name}`);

  const card = buildLessonReportCardData({
    lesson: { id: 'l1', date: '2026-12-21', time: '19:00', type: 'online', status: 'completed' } as any,
    group: { id: 'g1', name: 'G1', type: 'online' } as any,
    students: [
      { id: 's1', name: 'Live', groupId: 'g1', status: 'active' },
      { id: 's2', name: 'Legacy', groupId: 'g1', status: 'active', archived: true }
    ] as any,
    mode: 'group'
  });
  assert.ok(/\/ 1$/.test((card as any).attendanceLabel), `legacy-archived not in card denominator: ${(card as any).attendanceLabel}`);
});

console.log(`\n${passed} checks passed`);
