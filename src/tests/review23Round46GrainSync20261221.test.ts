import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
/** Review23 R46 Grain/Zoom/sync/OTA/storage — NEW beyond R45:
 * (1) composer: prose-wrapped JSON lost, Egyptian no-homework lines
 *     became tappable homework, leading Aufgabe title, evaluation
 *     level/score/homework shapes, padded group participants,
 *     numeric source crashed.
 * (2) delta/backup: peerLastSynced string + forceFull 'false' +
 *     padded peer/origin, singleton settings padded + numeric
 *     tombstone, empty-records chunk dropped events, merge kept
 *     numeric ack/tombstone/event ids from first chunk, exchangeId
 *     padding inconsistent, backup fractional/nested revision.
 * (3) event queue: numeric lessonId rejected, padded ack never
 *     cleared, stored numeric ids dropped.
 * (4) OTA: ' Vercel ' stale deleted parked, two GitHub hits stale
 *     first won, downgrade 'false' blocked prune, non-array bundles
 *     crashed, percent/size/builtAt shapes, cache-bust dup t=.
 * (5) Zoom: JSON/fullwidth/Arabic credential paste, Basic/pwd
 *     redaction, circular sanitize stack-overflow, mergeAutoSync
 *     padded start ids + duplicates, series interval/tz shapes,
 *     history topic secret + huge nowMs crash.
 * (6) Grain: login/encoded-mp4 counted recording, summary array +
 *     camelCase notes dropped, external_link unknown, lesson
 *     classification numeric crash + variant meta.
 * (7) storage: heavy list keys mirrored, Arabic quota missed,
 *     padded heavy sole copy not removed, Basic/pwd diagnostics.
 * (8) mirror JS: Basic leak, Arabic-digit standardized title
 *     terminally ignored (Python parses it), null recording crash.
 * (9) Python pins: Basic sanitize, telegram.me Arabic link,
 *     Arabic weekday folder, part-marker Arabic digit.
 * (10) peerAuth: padded nonce/proof/token never verified.
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round46GrainSync20261221.test.ts */
const mem = new Map<string, string>();
const ls = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); }, clear: () => mem.clear(),
  key: (i: number) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
(globalThis as any).localStorage = ls;
(globalThis as any).window = { localStorage: ls, addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true, location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' } };
(globalThis as any).document = { addEventListener: () => {}, removeEventListener: () => {}, visibilityState: 'visible', hidden: false };
let n = 0; const ok = (c: any, m: string) => { assert.ok(c, m); n++; };
const eq = (a: any, b: any, m: string) => { assert.equal(a, b, m); n++; };
const now = Date.now();
const src = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

// (1) composer
const comp: any = await import('../services/grainSummaryComposer');
eq(comp.parseLectureHomeworkOptions(['الواجب مش مذكور في الحصة', 'ما اتقالش واجب النهاردة',
  'لم يُعطَ واجب اليوم', 'حل تمارين صفحة ١٢']).join('|'), 'حل تمارين صفحة ١٢',
  'composer Egyptian no-homework not tappable');
ok(!comp.parseLectureTitleOptions(['Aufgabe Die Schule', 'Die Verben lernen',
  'Das Wetter heute', 'Die Familie vorstellen']).includes('Aufgabe Die Schule'),
  'composer leading Aufgabe title rejected');
ok(comp.formatStudentEvaluationAr({ level: ' Very-Good ', participationScore: '٨' }, null, 'نعم')
  ?.includes('جيد جدًا'), 'composer evaluation level/score/homework shapes');
eq(comp.resolveLectureParticipantNames({ groupId: ' g1 ', studentName: 'Solo' },
  [{ id: '1', name: 'A', groupId: 'g1' }, { id: '2', name: 'B', groupId: ' g1 ' }]).join(','),
  'A,B', 'composer padded group participants');
const composed = await comp.composeLectureSummary({ transcript: 'Die Schule und Verben' },
  { generateText: async () => 'Here is JSON:\n```json\n{"title":"t","explainedAr":"شرحنا المدرسة والأفعال في الحصة النهاردة بالتفصيل","homeworkOptionsAr":["حل صفحة 12"],"titlesDe":["Die Schule lernen","Die Verben üben","Das Wetter beschreiben"]}\n```\nDone' });
eq(composed.summary?.titlesDe?.length, 3, 'composer prose-wrapped JSON parsed');
const numericSource = await comp.composeLectureSummary({ transcript: 12345 },
  { generateText: async () => '{"title":"t","explainedAr":"شرحنا المدرسة والأفعال في الحصة النهاردة بالتفصيل","homeworkOptionsAr":[],"titlesDe":["Die Schule lernen","Die Verben üben","Das Wetter beschreiben"]}' });
ok(numericSource.summary, 'composer numeric transcript no crash');

// (2) delta / backup
const delta: any = await import('../services/sync/deltaBuilder');
await delta.preloadSyncDeltaModules(); // Bundle E
eq(delta.isRecordSendableToPeer({ id: 'r', originDeviceId: 'dev', originRevision: 1, updatedAt: now - 100000 },
  { watermarkTable: { peer: { dev: 5 } }, targetPeerId: 'peer', peerLastSynced: String(now) }),
  false, 'delta peerLastSynced string not initial transfer');
eq(delta.isRecordSendableToPeer({ id: 'r', originRevision: 1 },
  { watermarkTable: { peer: { unknown: 5 } }, targetPeerId: 'peer', peerLastSynced: now, forceFull: 'false' }),
  false, "delta forceFull 'false'");
eq(delta.isRecordSendableToPeer({ id: 'r', originDeviceId: ' dev ', originRevision: 1, updatedAt: now - 100000 },
  { watermarkTable: { peer: { dev: 5 } }, targetPeerId: ' peer ', peerLastSynced: now }),
  false, 'delta padded peer/origin watermark');
const built = delta.buildOutboundDelta('peer', {},
  { settings: [{ id: ' singleton_teacher_settings ', recentlyDeleted: { purgedRecords: [{ id: 123, type: 'lesson' }] } }],
    lessons: [{ id: 'l1', originRevision: 1 }] }, { id: 'me', name: 'Me' });
eq(built.purgedRecords[0]?.id, '123', 'delta singleton padded + numeric tombstone');
eq(built.hasAuthoritativeTombstones, true, 'delta tombstone authority from padded singleton');
const emptyChunks = delta.splitDeltaByEntityType({ records: {}, syncEvents: [{ id: 'e1' }],
  purgedRecords: [{ id: 'x' }], metadata: { totalEntitiesCount: 0 } });
eq(emptyChunks.length, 1, 'delta empty-records chunk keeps events');
eq(emptyChunks[0]?.syncEvents?.[0]?.id, 'e1', 'delta empty chunk event rides');
const merged = delta.mergeResponseDeltas([{ records: { lessons: [{ id: 123, updatedAt: now }] },
  appliedEventIds: [123], deferredRecordIds: [456], purgedRecords: [{ id: 789, type: 'lesson' }],
  syncEvents: [{ id: 111 }], metadata: {} }]);
eq(merged.records.lessons[0]?.id, 123, 'delta merge numeric record kept');
eq(merged.appliedEventIds[0], '123', 'delta merge numeric ack stringified');
eq(merged.purgedRecords[0]?.id, '789', 'delta merge numeric tombstone stringified');
eq(merged.syncEvents[0]?.id, '111', 'delta merge numeric event stringified');
eq(delta.assessChunkedResponseCompleteness([{ chunk: { index: 0, total: 2 }, exchangeId: ' x ' },
  { chunk: { index: 1, total: 2 }, exchangeId: 'x' }]).complete, true,
  'delta exchangeId padding same exchange');
const backup: any = await import('../services/sync/backupSafetyService');
eq(backup.reconcileSyncStateAfterRestore(
  { lessons: [{ originRevision: 9.7 }], settings: { originRevision: 500 } },
  { localRevisionCounter: 10 }).nextRevisionCounter, 600,
  'backup fractional + nested singleton revision scanned');

// (3) event queue
const queue: any = await import('../services/sync/syncEventQueue');
queue.__resetSyncEventQueueForTests();
const numericEv = await queue.syncEventQueue.enqueue('session_cancelled', { lessonId: 123 });
eq(numericEv.payload.lessonId, '123', 'queue numeric lessonId accepted');
await queue.syncEventQueue.clearEvents([' ' + numericEv.id + ' ']);
eq((await queue.syncEventQueue.getPendingEvents()).length, 0, 'queue padded ack clears');

// (4) OTA
const ota: any = await import('../shared/otaUpdate');
eq(ota.isPendingOtaStale('aaa', 'bbb', 'ccc', ' Vercel '), false, 'ota stale Vercel variant keeps parked');
const cs = 'a'.repeat(64);
eq(ota.chooseOtaManifestHit([
  { manifest: { version: 'old111', checksum: cs, builtAt: new Date(now - 86400000).toISOString() }, source: 'github', bundleUrl: 'u', sizeBytes: 1 },
  { manifest: { version: 'new222', checksum: cs, builtAt: new Date(now).toISOString() }, source: 'github', bundleUrl: 'u', sizeBytes: 1 }],
  'run999', now)?.manifest.version, 'new222', 'ota two GitHub hits newest wins');
eq(ota.shouldPrunePendingOtaForManifest({ version: 'abc123', checksum: cs }, 'false'), true,
  "ota prune downgrade 'false'");
eq(ota.pickReadyBundleFromDevice('junk', 'run'), null, 'ota pickReady non-array no crash');
eq(ota.clampOtaPercent('٥٠٪'), 50, 'ota percent Arabic percent sign');
eq(ota.otaManifestSizeBytes('5,242,880'), 5242880, 'ota size grouped string');
eq(ota.parseOtaBuiltAt(now), now, 'ota builtAt epoch number');
ok(!ota.otaManifestCacheBustUrl(`https://x/m.json?t=1`, now).includes('t=1&'),
  'ota cache-bust replaces stale t=');

// (5) Zoom
const zoom: any = await import('../services/zoomService');
eq(zoom.normalizeZoomCredentialInput('{"client_secret":"abc123"}'), 'abc123', 'zoom credential JSON paste');
eq(zoom.normalizeZoomCredentialInput('Client Secret：abc123'), 'abc123', 'zoom credential fullwidth label');
eq(zoom.normalizeZoomCredentialInput('السر: abc123'), 'abc123', 'zoom credential Arabic label');
const redacted = zoom.redactZoomSecrets('Authorization: Basic dXNlcjpwYXNz pwd=123456 passcode: 654321');
ok(!redacted.includes('dXNlcjpwYXNz') && !redacted.includes('123456') && !redacted.includes('654321'),
  'zoom redact Basic/pwd/passcode');
const circ: any = { id: 'x', clientSecretValue: 'shh' }; circ.self = circ;
const sanitizedCirc = zoom.sanitizeZoomRecordForStorage(circ);
eq(sanitizedCirc.id, 'x', 'zoom sanitize circular no stack overflow');
ok(!JSON.stringify(sanitizedCirc).includes('shh'), 'zoom sanitize secret-suffix key dropped');
const mergeRows = zoom.mergeAutoSyncRowsPreservingNewerLocal(
  [{ id: 'a', updatedAt: 1 }, { id: 'a', updatedAt: 1 }, { id: 'b', updatedAt: 1 }],
  [{ id: 'b', updatedAt: 1 }], new Set([' a ', 'b']));
eq(mergeRows.rows.length, 1, 'zoom mergeAutoSync padded start id + duplicate result');
eq(zoom.computeZoomSeriesExpiresAt('2026-12-21T19:00', '2', 3, 'Africa/Cairo'),
  '2027-01-18T17:00:00.000Z', 'zoom series interval string biweekly');
eq(zoom.computeZoomSeriesExpiresAt('2026-12-21T19:00', 1, 2, 'Not/AZone'), undefined,
  'zoom series invalid tz no device-tz guess');
const hist = zoom.appendZoomHistoryEntry([], { session: { id: 's1', groupId: 'g1' },
  action: 'created', previousTopic: 'x zak=secret123', nowMs: 1e20 });
ok(!JSON.stringify(hist).includes('secret123'), 'zoom history topic secret redacted, huge nowMs no crash');

// (6) Grain service
const grain: any = await import('../services/grainService');
eq(grain.isGrainRecordingUrl('https://grain.com/login'), false, 'grain login not recording');
eq(grain.isGrainRecordingUrl('https://grain.com/app/recordings/abc%2Emp4'), false,
  'grain encoded mp4 not recording');
eq(grain.extractGrainAiSummaryText([{ text: 'hello' }]), 'hello', 'grain summary block array');
const notes = grain.extractGrainAiNotesFromRecordingDetails({ aiSummary: 's',
  aiTemplateSections: [{ title: 'T', content: 'c' }], aiActionItems: [{ text: 'do' }] });
ok(notes.combinedNotesText.includes('s') && notes.combinedNotesText.includes('c')
  && notes.combinedNotesText.includes('do'), 'grain notes camelCase aliases');
eq(grain.classifyGrainRecordingShareAccess(
  { url: 'https://grain.com/app/recordings/abc', share_state: 'external_link' }).classification,
  'public_access_verified', 'grain external_link public');
eq(grain.getLessonRecordingShareClassification(
  { recordingLink: 123, grainMeta: { recordingUrl: 'https://grain.com/app/recordings/abc',
    shareAccessClassification: ' Public-Access-Verified ' } }, 'recordingLink', []),
  'public_access_verified', 'grain lesson classification numeric + variant meta');

// (7) storage
const stor: any = await import('../services/storageService');
eq(stor.isHeavyStorageKey('dl_lernstudio_sets'), true, 'storage heavy list key not mirrored');
eq(stor.isQuotaExceededError({ message: 'مساحة التخزين غير كافية' }), true,
  'storage quota Arabic insufficient');
mem.set('dl_local_backup_data', 'sole');
stor.safeLocalStorageSetItem(' dl_local_backup_data ', 'new', true);
eq(mem.get('dl_local_backup_data'), undefined, 'storage padded heavy canonical copy removed');
stor.__resetStoragePersistenceDiagnosticsForTesting();
stor.recordStoragePersistenceFailure('k', { message: 'Authorization: Basic dXNlcjpwYXNz pwd=123456' });
ok(!JSON.stringify(stor.getStoragePersistenceDiagnostics()).includes('dXNlcjpwYXNz')
  && !JSON.stringify(stor.getStoragePersistenceDiagnostics()).includes('123456'),
  'storage diagnostics Basic/pwd redacted');

// (8) mirror JS
const common: any = await import('../../scripts/grainMirrorCommon.mjs');
ok(!common.sanitizeLogText('Authorization: Basic dXNlcjpwYXNz passcode: 654321')
  .includes('dXNlcjpwYXNz'), 'mirror sanitize Basic');
eq(common.parseStandardizedMirrorTitle('Monday - ١٩:٠٠ - Grade 8')?.time, '19:00',
  'mirror Arabic-digit standardized title eligible');
ok(common.buildVideoTitle(null, 1).length > 0, 'mirror buildVideoTitle null no crash');

// (9) Python pins (behaviour in python suite)
const pySrc = src('../../scripts/telegram-mirror.py');
ok(pySrc.includes('def _sanitize_basic46'), 'py Basic sanitize');
ok(pySrc.includes('def _weekday_folder46'), 'py Arabic weekday folder');

// (10) peerAuth
const peerAuth: any = await import('../services/sync/peerAuth');
const nonce = 'a'.repeat(64);
const proof = await peerAuth.computePeerAuthProof({ pairingToken: ' token123 ',
  nonce: ' ' + nonce + ' ', responderDeviceId: 'dev1', initiatorDeviceId: 'dev2' });
eq(await peerAuth.verifyPeerAuthProof({ pairingToken: 'token123', nonce,
  responderDeviceId: 'dev1', initiatorDeviceId: 'dev2', proof: ' ' + proof + ' ' }), true,
  'peerAuth padded nonce/proof/token verifies');

console.log(`review23Round46GrainSync20261221: ${n} checks passed`);
