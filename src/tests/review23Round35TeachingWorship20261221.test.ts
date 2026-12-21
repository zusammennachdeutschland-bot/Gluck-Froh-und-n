// Review23 ROUND35 teaching/games/homework/sets/worship — 2026-12-21.
// Lead: firebaseCloudSync homework tombstone readers were variant-blind
// (deleted/isActive/status raw === checks) — a synced deleted:'نعم' /
// isActive:'لا' / status:'مغلق' homework stayed live/revocable-never.
// Fresh: homework open-gate Arabic/fullwidth flags, item+verb-group
// tombstone spellings, worksheet validator + builder tombstones and
// include-flag variants, azkar hamza-less periods, revelation labels,
// Quran fullwidth numerics.
// Rules: max A2, race بودا, archived not assignable, ß not folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round35TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import * as cloud from '../shared/firebaseCloudSync';
import {
  isHomeworkAssignmentOpenForStudents, normalizeHomeworkAssignment,
  resolveUrlFallbackSet,
} from '../shared/homeworkStorageSync';
import { isTombstonedLernstudioItem } from '../shared/lernstudioVocabularyAdapter';
import { mergeBuiltinAndCustomVerbGroups } from '../shared/verbEngine';
import { validateLernstudioSetForWorksheet } from '../shared/lernstudioAiUtils';
import { buildWorksheetData } from '../shared/lernstudioWorksheetBuilder';
import { getAzkar } from '../services/worship/azkarData';
import { revelationLabelArabic, ayahAudioUrl } from '../services/worship/quranService';

const checks: Array<[string, () => void | Promise<void>]> = [];
const check = (name: string, fn: () => void | Promise<void>) => { checks.push([name, fn]); };

check('cloud homework: variant tombstones gone, negated stay live', () => {
  const gone = (cloud as any).isHomeworkDocGone;
  assert.equal(typeof gone, 'function', 'isHomeworkDocGone exported');
  for (const rec of [
    { deleted: 'نعم' }, { deleted: 1 }, { deleted: '١' },
    { deleted: 'ｔｒｕｅ' }, { deleted: 'محذوف' }, { isDeleted: 'yes' },
    { revoked: 'نعم' }, { archived: 'مؤرشف' },
    { isActive: 'لا' }, { isActive: 0 }, { isActive: 'ｆａｌｓｅ' },
    { isActive: 'off' }, { status: 'مغلق' }, { status: ' Closed\u200b' },
    { status: 'gelöscht' }, { status: 'محذوف' }, { status: 'is-deleted' },
    { status: 'archiviert' }, { deletedAt: '2026-12-01' },
  ]) assert.equal(gone(rec), true, JSON.stringify(rec));
  for (const rec of [
    {}, { deleted: 'لا' }, { deleted: 'false' }, { isActive: 'نعم' },
    { isActive: true }, { status: 'active' }, { status: 'مفتوح' },
    { deletedAt: 'لا' }, { deletedAt: '' }, null, undefined,
  ]) assert.equal(gone(rec), false, JSON.stringify(rec));
});

check('cloud sets: archived/deleted variant set never published', async () => {
  for (const flag of [
    { isArchived: 'نعم' }, { deleted: 'محذوف' }, { archived: 1 },
    { status: 'gelöscht' }, { isArchived: 'ｔｒｕｅ' },
  ]) {
    const res = await cloud.publishCustomLernstudioSetOnce(
      { id: 'custom_r35', title: 'T', items: [], ...flag } as any);
    assert.equal(res.skippedBuiltinOrArchived, true, JSON.stringify(flag));
    assert.equal(res.wrote, false);
  }
});

check('homework open gate: Arabic/fullwidth tombstones close, لا stays open', () => {
  const now = Date.UTC(2026, 11, 21);
  const open = (hw: any) => isHomeworkAssignmentOpenForStudents({ id: 'a', ...hw }, now);
  for (const hw of [
    { deleted: 'نعم' }, { deleted: '١' }, { revoked: 'محذوف' },
    { archived: 'مؤرشف' }, { isDeleted: 'yes' },
    { isActive: 'لا' }, { isActive: 0 }, { isActive: 'ｆａｌｓｅ' },
    { status: 'مغلق' }, { status: 'gelöscht' }, { status: ' Closed\u200b' },
    { status: 'is-deleted' }, { deletedAt: '2026-12-01' },
  ]) assert.equal(open(hw), false, JSON.stringify(hw));
  for (const hw of [
    {}, { deleted: 'لا' }, { isActive: 'نعم' }, { status: 'active' },
    { deletedAt: 'لا' },
  ]) assert.equal(open(hw), true, JSON.stringify(hw));
});

check('items/verb groups: Arabic/German/fullwidth tombstones excluded', () => {
  for (const item of [
    { deleted: 'محذوف' }, { archived: 'مؤرشف' }, { deleted: '١' },
    { deleted: 'tr\u200bue' }, { status: 'gelöscht' },
    { status: 'archiviert' }, { isDeleted: 'نعم' },
  ]) assert.equal(isTombstonedLernstudioItem(item), true, JSON.stringify(item));
  assert.equal(isTombstonedLernstudioItem({ deleted: 'لا' }), false);
  const merged = mergeBuiltinAndCustomVerbGroups([
    { id: 'g_r35a', verbIds: [], deleted: 'نعم' },
    { id: 'g_r35b', verbIds: [], status: 'gelöscht' },
    { id: 'g_r35c', verbIds: [], archived: 'مؤرشف' },
    { id: 'g_r35d', verbIds: [], deleted: 'لا' },
  ] as any);
  const ids = merged.customAndOverriddenGroups.map((g) => g.id);
  assert.deepEqual(ids, ['g_r35d']);
});

check('worksheet validator: variant gone warns, negated stamp does not', () => {
  const items = [{ id: '1', german: 'der Hund', arabic: 'كلب', article: 'der' }];
  const warns = (extra: any) => validateLernstudioSetForWorksheet(
    { id: 's', title: 'T', level: 'A1', items, ...extra } as any)
    .warnings.some((w) => w.includes('مؤرشفة'));
  for (const extra of [
    { isArchived: 'نعم' }, { deleted: 'محذوف' }, { status: 'gelöscht' },
    { status: 'مؤرشف' }, { archived: '١' },
  ]) assert.equal(warns(extra), true, JSON.stringify(extra));
  for (const extra of [{ archivedAt: 'لا' }, { deletedAt: 'false' }, {}]) {
    assert.equal(warns(extra), false, JSON.stringify(extra));
  }
});

check('worksheet builder: tombstoned item unprinted, include-لا honoured', () => {
  const ws = buildWorksheetData({
    id: 's35', title: 'T', level: 'A1',
    items: [
      { id: '1', german: 'der Hund', arabic: 'كلب', article: 'der' },
      { id: '2', german: 'die Katze', arabic: 'قطة', article: 'die' },
      { id: '3', german: 'das Buch', arabic: 'كتاب', article: 'das' },
      { id: '4', german: 'der Vogel', arabic: 'طائر', article: 'der', deleted: 'نعم' },
    ],
  } as any, { includeMatching: 'لا', includeAnswerKey: 'false' } as any);
  const printed = JSON.stringify(ws);
  assert.equal(printed.includes('Vogel'), false, 'deleted item printed');
  assert.equal(ws.matching, undefined, 'includeMatching لا still printed');
  assert.equal(ws.isTeacherKey, false, "includeAnswerKey 'false' made teacher key");
});

check('worship: hamza-less azkar periods, revelation labels, fullwidth ayah', () => {
  assert.ok(getAzkar('اذكار الصباح' as any).length > 0);
  assert.ok(getAzkar('اذكار المساء' as any).length > 0);
  assert.ok(getAzkar('أذكار صباح' as any).length > 0);
  assert.equal(revelationLabelArabic('مكية' as any), 'مكية');
  assert.equal(revelationLabelArabic('مدنية' as any), 'مدنية');
  assert.equal(revelationLabelArabic('Meccan' as any), 'مكية');
  assert.equal(revelationLabelArabic('ｍaｋｋｉ' as any), 'مكية');
  assert.equal(revelationLabelArabic('junk' as any), '');
  assert.match(ayahAudioUrl('２' as any, { bitrate: '١٢٨' } as any), /\/128\/[^/]+\/2\.mp3$/);
});

check('homework normalize/url-fallback: variants canonical, archived readable', () => {
  const del = normalizeHomeworkAssignment({ id: 'a', deleted: 'نعم' } as any) as any;
  assert.equal(del.deleted, true); assert.equal(del.isActive, false);
  assert.equal(del.status, 'deleted');
  const closed = normalizeHomeworkAssignment({ id: 'a', isActive: 'لا' } as any) as any;
  assert.equal(closed.isActive, false); assert.equal(closed.status, 'closed');
  const live = normalizeHomeworkAssignment({ id: 'a', deleted: 'لا', isActive: 'نعم' } as any) as any;
  assert.notEqual(live.deleted, true); assert.equal(live.isActive, true);
  assert.equal(resolveUrlFallbackSet('s1', [], [
    { id: 's1', deleted: 'نعم' } as any]), null);
  assert.equal(resolveUrlFallbackSet('s1', [], [
    { id: 's1', status: 'gelöscht' } as any]), null);
  assert.ok(resolveUrlFallbackSet('s1', [], [
    { id: 's1', deleted: 'لا' } as any]));
  assert.ok(resolveUrlFallbackSet('s1', [], [
    { id: 's1', archived: true } as any]), 'archived stays readable (R10)');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { await fn(); console.log(`ok - ${name}`); }
  catch (err) { failed++; console.log(`FAIL - ${name}\n  ${(err as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
