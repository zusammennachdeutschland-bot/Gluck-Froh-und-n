// Bundle team E (2026-12-23): AppContext static-import cuts.
// Pins: heavy modules are dynamic-only in AppContext, translations
// split by language (ar static, en/de lazy), hodRecordDeleted
// extracted, reportCardShare out of the entry importers, and the
// sync/homework/portal/calendar on-demand loaders exist.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { translations } from '../i18n/translations.js';
import { arTranslations } from '../i18n/translationsAr.js';
import { enTranslations } from '../i18n/translationsEn.js';
import { deTranslations } from '../i18n/translationsDe.js';
import { isHodRecordDeleted } from '../utils/hodRecordDeleted.js';
import { isHodRecordDeleted as isHodRecordDeletedViaUtils } from '../utils/hodRecordUtils.js';
import { resolveGroupInviteLink } from '../utils/phoneUtils.js';

const src = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const appContext = src('../context/AppContext.tsx');

// No static imports of the heavy modules in AppContext.
for (const mod of [
  '../services/zoomService',
  '../services/grainService',
  '../shared/lernstudioGameResults',
  '../services/sync/mergeEngine',
  '../shared/homeworkStorageSync',
  '../services/calendarSyncService',
  '../shared/firebaseCloudSync',
  '../shared/parentPortalService',
  '../i18n/translations',
]) {
  assert.ok(
    !new RegExp(`^import[^;]*from '${mod.replace(/\//g, '\\/')}'`, 'm').test(appContext),
    `AppContext must not statically import ${mod}`,
  );
  assert.ok(appContext.includes(`import('${mod}')`) || mod === '../i18n/translations',
    `AppContext must dynamic-import ${mod}`);
}
// backupEngine was bundle C's hunk; merged tree dynamic-imports it.
assert.ok(appContext.includes("import('../utils/backupEngine')"),
  'backupEngine dynamic-imported (bundle C)');
assert.ok(!appContext.includes("from '../utils/backupEngine'"),
  'no static backupEngine import remains');

// Translations: barrel API intact, packs identical key sets, ar static.
assert.equal(translations.ar, arTranslations);
assert.equal(translations.en, enTranslations);
assert.equal(translations.de, deTranslations);
const keySet = (o: object) => Object.keys(o).sort().join('|');
assert.equal(keySet(arTranslations), keySet(enTranslations));
assert.equal(keySet(arTranslations), keySet(deTranslations));
assert.ok(appContext.includes("from '../i18n/translationsAr'"));
assert.ok(appContext.includes("import('../i18n/translationsEn')"));
assert.ok(appContext.includes("import('../i18n/translationsDe')"));

// hodRecordDeleted extracted verbatim; hodRecordUtils re-exports it.
assert.equal(isHodRecordDeleted, isHodRecordDeletedViaUtils);
assert.equal(isHodRecordDeleted({ status: 'deleted' }), true);
assert.equal(isHodRecordDeleted({ status: 'active' }), false);
assert.equal(isHodRecordDeleted(null), false);
for (const rel of ['../components/SchoolTodayCard.tsx', '../utils/hodVisitMigration.ts']) {
  const body = src(rel);
  assert.ok(body.includes('hodRecordDeleted'), `${rel} imports extracted hodRecordDeleted`);
  assert.ok(!body.includes('hodRecordUtils'), `${rel} must not pull hodRecordUtils into entry`);
}

// reportCardShare out of entry importers; canonical phoneUtils used.
for (const rel of ['../components/LessonReminderModal.tsx', '../components/HomeworkFollowUpModal.tsx']) {
  const body = src(rel);
  assert.ok(!body.includes('reportCardShare'), `${rel} must not import reportCardShare`);
  assert.ok(body.includes('resolveGroupInviteLink'), `${rel} still resolves group invite links`);
}
assert.equal(typeof resolveGroupInviteLink, 'function');

// On-demand loaders in the remaining entry paths.
assert.ok(src('../services/sync/deltaBuilder.ts').includes('preloadSyncDeltaModules'));
assert.ok(src('../services/sync/syncOrchestrator.ts').includes('preloadMergeEngine'));
assert.ok(src('../services/parentPortalSnapshotPublisher.ts').includes('preloadParentPortalPublisherModules'));
assert.ok(src('../App.tsx').includes("import('./services/calendarSyncService')"));
assert.ok(!/^import[^;]*from '\.\/services\/calendarSyncService'/m.test(src('../App.tsx')));

console.log('bundleEEntry20261223: all assertions passed');
