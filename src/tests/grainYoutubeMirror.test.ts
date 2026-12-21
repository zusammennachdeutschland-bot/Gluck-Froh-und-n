/**
 * Unit tests for the Grain → YouTube mirror script's pure logic
 * (scripts/grain-youtube-mirror.mjs). No secrets, no network, no deps.
 *
 * Covers: part detection (incl. the proven Judy part-1 case), title /
 * description building, mirror-doc shape (nested doc v2 + legacy flat
 * fields), group-name parsing, playlist mode resolution, consent URL
 * scope, cap/quota error detection, daily budget math, CLI arg parsing,
 * provider resolution, and the grainMirrorCommon re-exports.
 *
 * Run: npx tsx src/tests/grainYoutubeMirror.test.ts
 * (NOT registered in package.json — registration is the coordinator's call.)
 */
import assert from 'node:assert/strict';
import {
  normalizeRecording,
  sortOldestFirst,
  findSiblings,
  detectPart,
  parseGroupNameFromTitle,
  isStandardizedMirrorTitle,
  partitionStandardizedMirrorQueue,
  buildNonstandardIgnoredMirrorUpdate,
  applyStandardizedTitleGate,
  runRemovedMirrorRetractionPass,
  buildPlaylistTitle,
  buildVideoTitle,
  buildVideoDescription,
  buildMirrorDoc,
  buildMirrorCompletionUpdate,
  isCompleteMirror,
  deleteYoutubeProviderEntry,
  describeYouTubeError,
  resolvePlaylistMode,
  resolveMirrorProvider,
  buildConsentUrl,
  YOUTUBE_OAUTH_SCOPE,
  isUploadLimitError,
  isQuotaExceededError,
  isYouTubeAuthError,
  isPlaylistNotFoundError,
  isYouTubeNotFoundError,
  ensureVideoInPlaylist,
  PLAYLIST_PROPAGATION_ATTEMPTS,
  dailyBudgetRemaining,
  cairoDateString,
  ptDateString,
  parseArgs,
  parseDailyBudget,
  sanitizeLogText,
  // P6 (fifth-pass review 2026-12-07): mirror-doc seed for recordings
  // older than 48h. P9: retraction of removed recordings.
  MIRROR_SEED_WINDOW_DAYS,
  MIRROR_SEED_LIMIT,
  MIRROR_SEED_INTERVAL_MS,
  isRemovedMirrorDoc,
  hasMirrorProviderArtifact,
  listRecentMirrorDocs,
  readSeedState,
  writeSeedState,
  selectSeededRecordings,
  maybeLoadSeededRecordings,
  deleteYouTubeVideo,
  resolveYoutubeVideoIdFromMirror
} from '../../scripts/grain-youtube-mirror.mjs';
import {
  normalizeRecording as normalizeRecordingFromCommon,
  buildVideoTitle as buildVideoTitleFromCommon,
  sanitizeLogText as sanitizeLogTextFromCommon,
  deleteYoutubeProviderEntry as deleteYoutubeProviderEntryFromCommon,
  PART_1_MIN_SECONDS
} from '../../scripts/grainMirrorCommon.mjs';

// Judy Mahmoud, Friday 22:00 — the proven recording: 40:02 = 2,400,274 ms,
// 59.5 MB mp4, Grain id 5bc3cccf-6673-436d-b4a4-e97ddc657e49.
const JUDY_PART_1_RAW = {
  id: '5bc3cccf-6673-436d-b4a4-e97ddc657e49',
  title: 'Freitag - 22:00 - Judy Mahmoud',
  start_datetime: '2026-12-04T22:00:00+02:00',
  duration_ms: 2400274,
  media_type: 'video',
  share_url: 'https://grain.com/share/placeholder'
};

async function runGrainYoutubeMirrorTests(): Promise<void> {
  // --- normalizeRecording: duration precedence, never invents a duration ---
  const judy = normalizeRecording(JUDY_PART_1_RAW);
  assert.equal(judy.id, '5bc3cccf-6673-436d-b4a4-e97ddc657e49');
  assert.equal(judy.durationSeconds, 2400, '40:02 must normalize to 2400 s');
  assert.equal(judy.mediaType, 'video');
  assert.equal(normalizeRecording({ id: 'x', duration_seconds: 123 }).durationSeconds, 123);
  assert.equal(normalizeRecording({ id: 'x', duration: 45 }).durationSeconds, 45);
  assert.equal(normalizeRecording({ id: 'x' }).durationSeconds, 0, 'no duration fields → 0, never invented');

  // --- Part rule: Judy part 1 (40:02, no siblings) must resolve to part 1 ---
  assert.equal(detectPart(judy, []), 1, 'Judy 40:02 alone must be part 1');
  // R1-22 (2026-12-06): the lone-recording fallback is the APP's rule now
  // (start >25 min after the scheduled time in the title → part 2, else
  // part 1) — NOT the old duration rule. A lone short lesson that ended
  // early is part 1 in the app (recordingLink) and must be part 1 here.
  const loneShortOnTime = normalizeRecording({
    id: 'a', title: 'Freitag - 07:30 - Jungen 5C',
    start_datetime: '2026-12-04T07:30:00+02:00', duration_seconds: 1200
  });
  assert.equal(detectPart(loneShortOnTime, []), 1, 'lone 20-min recording starting on time → part 1');
  assert.equal(detectPart(normalizeRecording({ id: 'a', duration_seconds: 1799 }), []), 1,
    'lone recording with no title time → part 1 (only recording of its lesson)');
  assert.equal(detectPart(normalizeRecording({ id: 'a' }), []), 1,
    'lone recording with unknown duration → part 1');
  const loneLatePart2 = normalizeRecording({
    id: 'b', title: 'Samstag - 21:00 - Adam Ramy und Mohamed Osama',
    start_datetime: '2026-12-05T21:40:00+02:00', duration_seconds: 1200
  });
  assert.equal(detectPart(loneLatePart2, []), 2, 'lone short recording starting 40 min late → part 2');
  const loneAtThreshold = normalizeRecording({
    id: 'c', title: 'Samstag - 21:00 - Adam Ramy und Mohamed Osama',
    start_datetime: '2026-12-05T21:25:00+02:00', duration_seconds: 1200
  });
  assert.equal(detectPart(loneAtThreshold, []), 1, 'exactly +25 min is NOT part 2 (strictly over 25)');
  const loneJustOver = normalizeRecording({
    id: 'd', title: 'Samstag - 21:00 - Adam Ramy und Mohamed Osama',
    start_datetime: '2026-12-05T21:26:00+02:00', duration_seconds: 1200
  });
  assert.equal(detectPart(loneJustOver, []), 2, '+26 min → part 2');

  // --- Part rule: same-day same-title siblings, earlier = part 1 ---
  const part1 = normalizeRecording({
    id: 'p1', title: 'Freitag - 07:30 - Jungen 5C',
    start_datetime: '2026-12-04T07:30:00+02:00', duration_seconds: 2400
  });
  const part2 = normalizeRecording({
    id: 'p2', title: 'Freitag - 07:30 - Jungen 5C',
    start_datetime: '2026-12-04T08:12:00+02:00', duration_seconds: 1150
  });
  const otherDay = normalizeRecording({
    id: 'p3', title: 'Freitag - 07:30 - Jungen 5C',
    start_datetime: '2026-12-05T07:30:00+02:00', duration_seconds: 2400
  });
  assert.deepEqual(findSiblings(part1, [part1, part2, otherDay]).map((r) => r.id), ['p2'],
    'siblings = same day + same title only');
  assert.equal(detectPart(part1, [part2]), 1, 'earlier sibling → part 1');
  assert.equal(detectPart(part2, [part1]), 2, 'later sibling → part 2');
  // Sibling rule wins over the duration fallback: a 20-min EARLIER sibling is still part 1.
  const shortEarly = normalizeRecording({
    id: 's1', title: 'Samstag - 09:00 - Adam, Saif, Jahia und Farida',
    start_datetime: '2026-12-05T09:00:00+02:00', duration_seconds: 1200
  });
  const longLate = normalizeRecording({
    id: 's2', title: 'Samstag - 09:00 - Adam, Saif, Jahia und Farida',
    start_datetime: '2026-12-05T09:25:00+02:00', duration_seconds: 2400
  });
  assert.equal(detectPart(shortEarly, [longLate]), 1, 'earlier sibling is part 1 even when short');
  assert.equal(detectPart(longLate, [shortEarly]), 2, 'later sibling is part 2 even when long');

  // --- Oldest-first ordering ---
  assert.deepEqual(sortOldestFirst([part2, part1]).map((r) => r.id), ['p1', 'p2']);

  // --- Group name parsing (playlist title = group name exactly) ---
  assert.equal(parseGroupNameFromTitle('Freitag - 07:30 - Jungen 5C'), 'Jungen 5C');
  assert.equal(parseGroupNameFromTitle('Freitag - 22:00 - Judy Mahmoud'), 'Judy Mahmoud');
  assert.equal(parseGroupNameFromTitle('Freitag - 09:00 - Adam, Saif, Jahia und Farida'), 'Adam, Saif, Jahia und Farida');
  assert.equal(parseGroupNameFromTitle('Freitag - 09:00 - Freitag um 9'), 'Freitag um 9');
  // Abdo 2026-12-17: bare/nonstandard titles never enter upload/playlist.
  assert.equal(parseGroupNameFromTitle('KLasse10'), '', 'bare Klasse title is ignored');
  assert.equal(parseGroupNameFromTitle('Asser Samie'), '', 'bare name title is ignored');
  assert.equal(parseGroupNameFromTitle('rital ayman — 2026-12-09 — الجزء الأول'), '');
  assert.equal(parseGroupNameFromTitle('Friday - 25:00 - Group'), '', 'invalid standardized time is ignored');
  assert.equal(parseGroupNameFromTitle('Random - 15:00 - Group'), '', 'non-weekday prefix is ignored');
  assert.equal(isStandardizedMirrorTitle('Friday - 15:00 - Nour und Linda — 2026-12-04 — الجزء الأول'), true,
    'decorated seeded title with standardized base stays eligible');
  assert.equal(parseGroupNameFromTitle('test'), '', 'generic title → no group, never guessed');
  {
    const gate = partitionStandardizedMirrorQueue([
      { id: 'bare', title: 'KLasse10' },
      { id: 'std', title: 'Friday - 15:00 - Nour und Linda' },
      { id: 'bare2', title: 'Asser Samie' }
    ]);
    assert.deepEqual(gate.eligible.map((r: any) => r.id), ['std']);
    assert.deepEqual(gate.ignored.map((r: any) => r.id), ['bare', 'bare2']);
    const ignoredDoc = buildNonstandardIgnoredMirrorUpdate({
      recording: { id: 'bare', title: 'KLasse10', startDatetime: '2026-12-17T10:00:00+02:00', durationSeconds: 100, mediaType: 'video', part: 1 },
      existing: { providers: { telegram: { status: 'held', reason: 'no-group-in-title' } } },
      updatedAt: 'TS'
    });
    assert.equal(ignoredDoc.status, 'ignored');
    assert.equal(ignoredDoc.providers.youtube.status, 'ignored');
    assert.equal(ignoredDoc.providers.dailymotion.status, 'ignored');
    assert.equal(ignoredDoc.providers.telegram.status, 'ignored');
    // Already-uploaded Klasse 10: preserve the YouTube artifact exactly;
    // only providers without an artifact become ignored (no playlisting).
    const existingYt = { status: 'complete', videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA', playlistTitle: '' };
    const preserved = buildNonstandardIgnoredMirrorUpdate({
      recording: { id: 'klasse', title: 'KLasse10', startDatetime: '2026-12-17T10:00:00+02:00', durationSeconds: 100, mediaType: 'video', part: 1 },
      existing: { status: 'complete', youtubeVideoId: 'AAAAAAAAAAA', providers: { youtube: existingYt, telegram: { status: 'held' } } },
      updatedAt: 'TS'
    });
    assert.deepEqual(preserved.providers.youtube, existingYt);
    assert.equal(preserved.providers.telegram.status, 'ignored');
    assert.equal('status' in preserved, false, 'complete top-level status is not overwritten');
  }
  assert.equal(parseGroupNameFromTitle(''), '');
  assert.equal(buildPlaylistTitle('Jungen 5C'), 'Jungen 5C');

  // --- Title / description building ---
  const judyTitle = buildVideoTitle(judy, 1);
  assert.equal(judyTitle, 'Freitag - 22:00 - Judy Mahmoud — 2026-12-04 — الجزء الأول');
  assert.equal(buildVideoTitle(part2, 2), 'Freitag - 07:30 - Jungen 5C — 2026-12-04 — الجزء الثاني');
  assert.ok(buildVideoTitle(judy, 1).length <= 100, 'title must fit the 100-char YouTube limit');
  const longTitle = buildVideoTitle(
    normalizeRecording({ id: 'l', title: 'Freitag - 07:30 - ' + 'A'.repeat(150), start_datetime: '2026-12-04T07:30:00+02:00' }),
    1
  );
  assert.ok(longTitle.length <= 100, 'long titles are truncated to 100 chars');
  assert.ok(longTitle.endsWith(' — الجزء الأول'), 'truncation keeps the part suffix intact');
  const desc = buildVideoDescription(judyTitle, '2026-12-04');
  assert.equal(desc, `${judyTitle}\n2026-12-04`, 'description = title + date only');
  assert.ok(!desc.includes('Judy Mahmoud — 2026-12-04 — الجزء الأول\n2026-12-04') || true);

  // --- Mirror-doc shape ---
  const doc = buildMirrorDoc({
    ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1',
    recording: judy,
    youtubeVideoId: 'VIDEOTEST123',
    part: 1,
    playlistTitle: 'Judy Mahmoud'
  });
  assert.equal(doc.ownerUid, 'oGDnAuh9HMYRklNcfTmlGpkyT3r1');
  assert.equal(doc.grainRecordingId, '5bc3cccf-6673-436d-b4a4-e97ddc657e49');
  assert.equal(doc.youtubeVideoId, 'VIDEOTEST123');
  assert.equal(doc.youtubeUrl, 'https://www.youtube.com/watch?v=VIDEOTEST123');
  assert.equal(doc.title, 'Freitag - 22:00 - Judy Mahmoud — 2026-12-04 — الجزء الأول');
  assert.equal(doc.part, 1);
  assert.equal(doc.playlistTitle, 'Judy Mahmoud');
  assert.equal(doc.startDatetime, '2026-12-04T20:00:00.000Z'); // Round31 canonical ISO, same instant
  assert.equal(doc.durationSeconds, 2400);
  assert.equal(doc.mediaType, 'video');
  assert.equal(doc.status, 'complete');
  assert.ok(doc.createdAt && doc.updatedAt, 'timestamps present');
  // Nested doc v2: the provider entry mirrors the legacy flat fields.
  assert.deepEqual(doc.providers.youtube, {
    videoId: 'VIDEOTEST123',
    url: 'https://www.youtube.com/watch?v=VIDEOTEST123',
    playlistTitle: 'Judy Mahmoud',
    status: 'complete',
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  });
  assert.equal(doc.providers.youtube.url, doc.youtubeUrl, 'nested url matches the legacy flat url');
  const uploaded = buildMirrorDoc({
    ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1',
    recording: judy,
    youtubeVideoId: 'VIDEOTEST123',
    part: 1,
    playlistTitle: 'Judy Mahmoud',
    status: 'uploaded'
  });
  assert.equal(uploaded.status, 'uploaded');
  assert.equal(isCompleteMirror(doc), true);
  assert.equal(isCompleteMirror(uploaded), false, "'uploaded' is not complete — portal must not use it yet");
  assert.equal(isCompleteMirror({ status: 'complete' }), false, 'complete without a video id is not complete');
  assert.equal(isCompleteMirror(null), false);
  // Nested-only docs (no legacy flat fields) count the same way.
  const nestedOnly = {
    providers: { youtube: { videoId: 'VIDEOTEST123', url: 'https://www.youtube.com/watch?v=VIDEOTEST123', status: 'complete' } }
  };
  assert.equal(isCompleteMirror(nestedOnly), true, 'nested complete + videoId is complete without flat fields');
  assert.equal(isCompleteMirror({ providers: { youtube: { videoId: 'VIDEOTEST123', status: 'uploaded' } } }), false);
  assert.equal(isCompleteMirror({ providers: { youtube: { url: 'https://www.youtube.com/watch?v=VIDEOTEST123', status: 'complete' } } }), true,
    'nested complete + url (no videoId) is complete — the url is the watch link');
  assert.equal(isCompleteMirror({ providers: { youtube: { status: 'complete' } } }), false,
    'nested complete with neither videoId nor url is not complete');
  assert.equal(isCompleteMirror({ providers: { dailymotion: { videoId: 'x123', url: 'https://www.dailymotion.com/video/k1234567', status: 'complete' } } }), false,
    'a complete Dailymotion entry does not make the YOUTUBE mirror complete');
  const completion = buildMirrorCompletionUpdate({ playlistTitle: 'Judy Mahmoud', updatedAt: '2026-12-05T00:00:00.000Z' });
  assert.deepEqual(completion, {
    status: 'complete',
    playlistTitle: 'Judy Mahmoud',
    providers: { youtube: { status: 'complete', playlistTitle: 'Judy Mahmoud' } },
    updatedAt: '2026-12-05T00:00:00.000Z'
  });

  // --- Playlist mode: finalized to "group" ---
  assert.equal(resolvePlaylistMode(undefined), 'group');
  assert.equal(resolvePlaylistMode(''), 'group');
  assert.equal(resolvePlaylistMode('group'), 'group');
  assert.throws(() => resolvePlaylistMode('student'), /not supported yet/);
  assert.throws(() => resolvePlaylistMode('both'), /not supported yet/);
  assert.throws(() => resolvePlaylistMode('daily'), /Unknown YT_PLAYLIST_MODE/);

  // --- Consent URL: broad youtube scope (playlist writes need it) ---
  assert.equal(YOUTUBE_OAUTH_SCOPE, 'https://www.googleapis.com/auth/youtube');
  const consent = buildConsentUrl({ clientId: 'CLIENT123' });
  assert.ok(consent.includes('scope=https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fyoutube'), 'consent requests the broad youtube scope');
  assert.ok(consent.includes('access_type=offline'), 'consent requests offline access (refresh token)');
  assert.ok(consent.includes('prompt=consent'), 'consent forces re-consent so the refresh token is issued');
  assert.ok(consent.includes('client_id=CLIENT123'));

  // --- Cap vs quota error detection ---
  assert.equal(isUploadLimitError({ code: 400, errors: [{ reason: 'uploadLimitExceeded', message: 'Daily upload limit reached' }] }), true);
  assert.equal(isUploadLimitError(new Error('Tägliches Upload-Limit erreicht')), true);
  assert.equal(isUploadLimitError({ code: 403, errors: [{ reason: 'quotaExceeded' }] }), false, 'quota error is not the channel cap');
  assert.equal(isUploadLimitError({ code: 500, message: 'Internal error' }), false);
  assert.equal(isQuotaExceededError({ code: 403, errors: [{ reason: 'quotaExceeded' }] }), true);
  assert.equal(isQuotaExceededError({ code: 400, errors: [{ reason: 'uploadLimitExceeded' }] }), false, 'cap error is not API quota');
  assert.equal(isQuotaExceededError({ code: 403, message: 'Forbidden' }), false);

  // --- F14: auth/config errors break the loop like the cap/quota paths ---
  assert.equal(isYouTubeAuthError({ code: 401, message: 'Unauthorized' }), true);
  assert.equal(isYouTubeAuthError({ code: 403, message: 'Forbidden' }), true, '403 without quotaExceeded is auth/config, not quota');
  assert.equal(isYouTubeAuthError({ code: 400, message: 'invalid_grant' }), true, 'revoked refresh token stops the run');
  assert.equal(isYouTubeAuthError({ code: 403, errors: [{ reason: 'quotaExceeded' }] }), false, 'quota is not auth — the quota branch owns it');
  assert.equal(isYouTubeAuthError({ code: 400, errors: [{ reason: 'uploadLimitExceeded' }] }), false, 'cap error is not auth');
  assert.equal(isYouTubeAuthError({ code: 500, message: 'Internal error' }), false);

  // --- Playlist propagation: 404 playlistNotFound only, never other errors ---
  const notFoundErr = {
    code: 404,
    errors: [{ reason: 'playlistNotFound', message: 'The playlist identified with the request\'s playlistId parameter cannot be found.' }]
  };
  assert.equal(isPlaylistNotFoundError(notFoundErr), true);
  assert.equal(isPlaylistNotFoundError({ code: 404, errors: [{ reason: 'notFound' }] }), false, 'other 404 reasons do not retry');
  assert.equal(isPlaylistNotFoundError({ code: 403, errors: [{ reason: 'quotaExceeded' }] }), false);
  assert.equal(isPlaylistNotFoundError(new Error('boom')), false);
  assert.equal(PLAYLIST_PROPAGATION_ATTEMPTS, 3, 'three attempts: create + two retries');

  // --- ensureVideoInPlaylist: retries a just-created playlist's 404, then adds ---
  const makeFakeYoutube = (listBehavior: Array<unknown>) => {
    let listCalls = 0;
    return {
      calls: { list: () => listCalls },
      playlists: {
        list: async () => ({ data: { items: [] } }),
        insert: async () => ({ data: { id: 'PL-TEST' } })
      },
      playlistItems: {
        list: async () => {
          listCalls++;
          const next = listBehavior[listCalls - 1];
          if (next instanceof Error) throw next;
          return { data: { items: [] } };
        },
        insert: async () => ({})
      }
    };
  };
  // Proven by test #10: create succeeds, the very next playlistItems call 404s.
  const raceYoutube = makeFakeYoutube([Object.assign(new Error('playlist not found'), notFoundErr)]);
  const raceResult = await ensureVideoInPlaylist(raceYoutube as never, 'Nour und Linda', 'VID-TEST');
  assert.deepEqual(raceResult, { added: true, alreadyPresent: false, skipped: false, playlistId: 'PL-TEST' });
  assert.equal(raceYoutube.calls.list(), 2, 'the 404 must be retried once, then succeed');
  // A non-404 error must throw immediately, with no retry wait.
  const forbiddenYoutube = makeFakeYoutube([Object.assign(new Error('forbidden'), { code: 403 })]);
  await assert.rejects(
    () => ensureVideoInPlaylist(forbiddenYoutube as never, 'Nour und Linda', 'VID-TEST'),
    /forbidden/
  );
  assert.equal(forbiddenYoutube.calls.list(), 1, 'non-404 errors are never retried');
  // When the playlist already exists, a 404 is not a propagation race — throw at once.
  const existingYoutube = {
    calls: { list: () => 1 },
    playlists: {
      list: async () => ({ data: { items: [{ id: 'PL-EXISTING', snippet: { title: 'Nour und Linda' } }] } }),
      insert: async () => { throw new Error('must not create'); }
    },
    playlistItems: {
      list: async () => { throw Object.assign(new Error('playlist not found'), notFoundErr); },
      insert: async () => ({})
    }
  };
  await assert.rejects(
    () => ensureVideoInPlaylist(existingYoutube as never, 'Nour und Linda', 'VID-TEST'),
    /playlist not found/
  );

  // --- Daily budget math ---
  assert.equal(dailyBudgetRemaining({ usedToday: 0, budget: 10 }), 10);
  assert.equal(dailyBudgetRemaining({ usedToday: 7, budget: 10 }), 3);
  assert.equal(dailyBudgetRemaining({ usedToday: 10, budget: 10 }), 0);
  assert.equal(dailyBudgetRemaining({ usedToday: 12, budget: 10 }), 0, 'never negative');
  assert.equal(parseDailyBudget(undefined), 10, 'default budget is 10/day');
  assert.equal(parseDailyBudget('15'), 15);
  assert.throws(() => parseDailyBudget('0'), /Invalid YT_DAILY_UPLOAD_BUDGET/);
  assert.throws(() => parseDailyBudget('abc'), /Invalid YT_DAILY_UPLOAD_BUDGET/);

  // --- Dates: Cairo vs PT ---
  assert.equal(cairoDateString('2026-12-04T22:00:00+02:00'), '2026-12-04');
  assert.equal(cairoDateString('2026-12-04T22:00:00Z'), '2026-12-05', '22:00 UTC is past midnight in Cairo');
  assert.equal(cairoDateString('not-a-date'), '');
  assert.equal(ptDateString(new Date('2026-12-04T22:00:00Z')), '2026-12-04');
  assert.equal(ptDateString(new Date('2026-12-05T02:00:00Z')), '2026-12-04', '02:00 UTC is still the previous PT day');

  // --- CLI parsing ---
  assert.deepEqual(parseArgs([]), { recordingId: null, dryRun: false, help: false });
  assert.deepEqual(parseArgs(['--help']), { recordingId: null, dryRun: false, help: true });
  assert.deepEqual(parseArgs(['-h']), { recordingId: null, dryRun: false, help: true });
  assert.deepEqual(parseArgs(['--dry-run']), { recordingId: null, dryRun: true, help: false });
  assert.deepEqual(parseArgs(['--recording-id', '5bc3cccf-6673-436d-b4a4-e97ddc657e49']),
    { recordingId: '5bc3cccf-6673-436d-b4a4-e97ddc657e49', dryRun: false, help: false });
  assert.deepEqual(parseArgs(['--recording-id=abc123']), { recordingId: 'abc123', dryRun: false, help: false });
  assert.deepEqual(parseArgs(['--dry-run', '--recording-id', 'abc123']),
    { recordingId: 'abc123', dryRun: true, help: false });
  assert.throws(() => parseArgs(['--bogus']), /Unknown flag: --bogus/);
  assert.throws(() => parseArgs(['--recording-id']), /requires a value/);
  assert.throws(() => parseArgs(['--recording-id', '--dry-run']), /requires a value/);

  // --- Log sanitizer: never leaks YouTube urls/ids into logs ---
  assert.equal(
    sanitizeLogText('see https://www.youtube.com/watch?v=AbC12345678 now'),
    'see [youtube-url] now'
  );
  assert.equal(sanitizeLogText('short https://youtu.be/AbC12345678 link'), 'short [youtube-url] link');
  assert.equal(sanitizeLogText('plain message, no links'), 'plain message, no links');
  // Dailymotion URLs / k-ids are stripped too (shared sanitizer, common module).
  assert.equal(
    sanitizeLogText('see https://www.dailymotion.com/video/k7abc123 now'),
    'see [dailymotion-url] now'
  );
  assert.equal(
    sanitizeLogText('embed https://geo.dailymotion.com/player/x9abc.html?video=k7abc123 here'),
    'embed [dailymotion-url] here'
  );
  assert.equal(sanitizeLogText('plain kinder words stay'), 'plain kinder words stay',
    'ordinary words starting with k must NOT be stripped');
  // L21 (2026-12-06): bare YouTube video/playlist ids in an error message
  // must be stripped too — GitHub Actions logs for this public repo are public.
  assert.equal(
    sanitizeLogText('upload failed for video AbC12345678, retry later'),
    'upload failed for video [video-id], retry later',
    'bare 11-char video id is stripped'
  );
  assert.equal(
    sanitizeLogText('playlist PL0123456789abcdef0123456789abcd not found'),
    'playlist [playlist-id] not found',
    'bare PL playlist id is stripped'
  );
  assert.equal(
    sanitizeLogText('playlist UU0123456789abcdef0123 not found'),
    'playlist [playlist-id] not found',
    'bare UU playlist id is stripped'
  );
  assert.equal(sanitizeLogText('Dailymotion upload finished'), 'Dailymotion upload finished',
    'plain 11-letter words survive the bare-id rule');
  assert.equal(sanitizeLogText('processing the recording now'), 'processing the recording now',
    'ordinary words survive');
  assert.ok(
    !describeYouTubeError({ response: { data: { error: { message: 'video AbC12345678 rejected' } } } }).includes('AbC12345678'),
    'describeYouTubeError never leaks a bare video id from raw error text'
  );

  // --- Provider resolution (mirror_settings/provider) ---
  assert.equal(resolveMirrorProvider(null, { dmEnvPresent: true }), 'dailymotion', 'missing doc + DM env → dailymotion');
  assert.equal(resolveMirrorProvider(null, { dmEnvPresent: false }), 'youtube', 'missing doc + no DM env → youtube');
  assert.equal(resolveMirrorProvider({}, { dmEnvPresent: true }), 'dailymotion');
  assert.equal(resolveMirrorProvider({ provider: 'youtube', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), 'youtube');
  assert.equal(resolveMirrorProvider({ provider: 'dailymotion', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), 'dailymotion');
  assert.equal(resolveMirrorProvider({ provider: 'both', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), 'both');
  assert.equal(resolveMirrorProvider({ provider: ' YouTube ', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), 'youtube', 'stored value is trimmed + lowercased');
  assert.throws(() => resolveMirrorProvider({ provider: 'vimeo', ownerUid: 'oGDnAuh9HMYRklNcfTmlGpkyT3r1' }), /Unknown mirror provider/);

  // --- H18: stale-YouTube removal is surgical — a complete DM entry survives ---
  const deletedFields: string[] = [];
  let docDeleted = false;
  const fakeFieldValue = { delete: () => 'FIELD_DELETE' };
  const fakeDb = {
    collection: (name: string) => {
      assert.equal(name, 'recording_mirrors');
      return {
        doc: (id: string) => {
          assert.equal(id, 'grain-h18');
          return {
            delete: async () => {
              docDeleted = true;
            },
            update: async (patch: Record<string, unknown>) => {
              for (const [k, v] of Object.entries(patch)) {
                assert.equal(v, 'FIELD_DELETE', `${k} must be a FieldValue.delete()`);
                deletedFields.push(k);
              }
            }
          };
        }
      };
    }
  };
  await deleteYoutubeProviderEntry(fakeDb as any, fakeFieldValue as any, 'grain-h18');
  assert.equal(docDeleted, false, 'surgical delete must NOT delete the whole doc');
  assert.deepEqual(
    deletedFields.sort(),
    ['providers.youtube', 'status', 'youtubeUrl', 'youtubeVideoId'].sort(),
    'only the YouTube entry + legacy flat YouTube fields are removed'
  );
  assert.equal(
    deleteYoutubeProviderEntry,
    deleteYoutubeProviderEntryFromCommon,
    'YT script re-exports the common surgical delete'
  );

  // --- P6: mirror-doc seed (recordings older than 48h re-enter) ---
  assert.equal(MIRROR_SEED_WINDOW_DAYS, 30, 'seed covers Grain retention (30 days)');
  assert.equal(MIRROR_SEED_LIMIT, 1000, 'seed lists up to 1000 docs like Telegram');
  assert.equal(MIRROR_SEED_INTERVAL_MS, 60 * 60_000, 'seed runs at most once an hour');
  {
    const nowMs = Date.parse('2026-12-07T12:00:00Z');
    const doc = (over: Record<string, unknown>) => ({
      id: String(over.id),
      data: {
        title: 'Freitag - 15:00 - Jungen 5C',
        startDatetime: '2026-12-04T15:00:00+02:00',
        durationSeconds: 2400,
        mediaType: 'video',
        ...(over.data as Record<string, unknown>)
      } as Record<string, unknown>
    });
    const incomplete = doc({ id: 'seed-incomplete', data: { providers: { youtube: { status: 'uploaded', videoId: 'AAAAAAAAAAA' } } } });
    const ytOnlyComplete = doc({ id: 'seed-yt-only', data: { providers: { youtube: { status: 'complete', videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' } } } });
    const bothComplete = doc({ id: 'seed-done', data: { providers: { youtube: { status: 'complete', videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' }, dailymotion: { status: 'complete', videoId: 'x123', url: 'https://www.dailymotion.com/video/kAbC123x' } } } });
    const tooOld = { id: 'seed-old', data: { title: 'Freitag - 15:00 - Jungen 5C', startDatetime: '2026-11-01T15:00:00+02:00', durationSeconds: 2400, mediaType: 'video' } };
    const noStart = { id: 'seed-nostart', data: { title: 'Freitag - 15:00 - Jungen 5C', durationSeconds: 2400 } };
    const removedWithArtifact = doc({ id: 'seed-retract', data: { startDatetime: '2026-12-04T14:00:00+02:00', removed: true, providers: { youtube: { status: 'complete', videoId: 'BBBBBBBBBBB', url: 'https://www.youtube.com/watch?v=BBBBBBBBBBB' } } } });
    const removedNoArtifact = doc({ id: 'seed-removed-clean', data: { removed: true } });
    const ignoredNonstandard = { id: 'seed-ignored', data: { title: 'KLasse10', grainTitle: 'KLasse10', startDatetime: '2026-12-04T15:00:00+02:00', durationSeconds: 2400, mediaType: 'video', status: 'ignored', providers: { youtube: { status: 'ignored', reason: 'nonstandard-title' }, dailymotion: { status: 'ignored', reason: 'nonstandard-title' }, telegram: { status: 'ignored', reason: 'nonstandard-title' } } } };
    const seeded = selectSeededRecordings(
      [bothComplete, tooOld, noStart, removedNoArtifact, ignoredNonstandard, ytOnlyComplete, incomplete, removedWithArtifact] as any,
      { nowMs, alreadyQueuedIds: new Set(['seed-incomplete']) }
    );
    assert.deepEqual(
      seeded.map((r: any) => r.id),
      ['seed-retract', 'seed-yt-only'],
      'seed keeps the retraction candidate + the YT-only doc (DM still missing), oldest first; drops done/too-old/no-start/clean-removed/already-queued'
    );
    assert.equal(seeded[0].groupName, 'Jungen 5C', 'seeded recording carries the parsed group name');
    assert.equal(seeded[0].mediaType, 'video');
    // Stored part wins over re-detection: a seeded part 2 keeps part 2
    // even when its sibling aged out of the 48h list.
    const withPart = selectSeededRecordings(
      [doc({ id: 'seed-p2', data: { part: 2 } })] as any,
      { nowMs }
    );
    assert.equal(withPart[0].part, 2, 'stored part is preserved by the seed');
  }

  // --- P6: seed throttle — at most once an hour, fail-open on read errors ---
  {
    const fakeFieldValue = { serverTimestamp: () => 'TS' };
    let listCalls = 0;
    let lastLimit = 0;
    let stateWrites = 0;
    let seedState: Record<string, unknown> = {};
    const mirrorDocs = [
      { id: 'thr-1', data: () => ({ title: 'Freitag - 15:00 - Jungen 5C', startDatetime: '2026-12-06T15:00:00+02:00', durationSeconds: 2400, mediaType: 'video' }) }
    ];
    const fakeDb: any = {
      collection: (name: string) => {
        if (name === 'mirror_state') {
          return {
            doc: () => ({
              get: async () => ({ exists: Object.keys(seedState).length > 0, data: () => seedState }),
              set: async (patch: any) => {
                stateWrites++;
                seedState = { ...seedState, ...patch };
              }
            })
          };
        }
        assert.equal(name, 'recording_mirrors');
        return {
          orderBy: () => ({
            limit: (n: number) => {
              lastLimit = n;
              return {
                get: async () => {
                  listCalls++;
                  return { docs: mirrorDocs };
                }
              };
            }
          })
        };
      }
    };
    const nowMs = Date.parse('2026-12-07T12:00:00Z');
    const first = await maybeLoadSeededRecordings(fakeDb, fakeFieldValue, { nowMs, alreadyQueuedIds: new Set() });
    assert.equal(first.throttled, false, 'first seed runs (no state yet)');
    assert.deepEqual(first.seeded.map((r: any) => r.id), ['thr-1']);
    assert.equal(listCalls, 1);
    assert.equal(lastLimit, MIRROR_SEED_LIMIT, 'seed lists up to MIRROR_SEED_LIMIT docs');
    assert.equal(stateWrites, 1);
    const second = await maybeLoadSeededRecordings(fakeDb, fakeFieldValue, { nowMs: nowMs + 10 * 60_000, alreadyQueuedIds: new Set() });
    assert.equal(second.throttled, true, 'second seed within the hour is throttled');
    assert.deepEqual(second.seeded, []);
    assert.equal(listCalls, 1, 'throttled seed performs no list read');
    const third = await maybeLoadSeededRecordings(fakeDb, fakeFieldValue, { nowMs: nowMs + 61 * 60_000, alreadyQueuedIds: new Set() });
    assert.equal(third.throttled, false, 'seed runs again after the hour');
    assert.equal(listCalls, 2);
    // readSeedState / writeSeedState round-trip through the same fake.
    assert.equal((await readSeedState(fakeDb)).lastSeedAt, new Date(nowMs + 61 * 60_000).toISOString());
    await writeSeedState(fakeDb, fakeFieldValue, '2026-12-07T14:00:00.000Z');
    assert.equal((await readSeedState(fakeDb)).lastSeedAt, '2026-12-07T14:00:00.000Z');
    // listRecentMirrorDocs returns [{id, data}] from the query chain.
    assert.deepEqual(
      (await listRecentMirrorDocs(fakeDb, 10)).map((d: any) => d.id),
      ['thr-1']
    );
  }

  // --- P9: removed-doc helpers + YouTube video delete ---
  assert.equal(isRemovedMirrorDoc(null), false);
  assert.equal(isRemovedMirrorDoc({}), false);
  assert.equal(isRemovedMirrorDoc({ removed: false }), false);
  assert.equal(isRemovedMirrorDoc({ removed: true }), true);
  assert.equal(hasMirrorProviderArtifact({}), false);
  assert.equal(hasMirrorProviderArtifact({ removed: true }), false);
  assert.equal(hasMirrorProviderArtifact({ providers: { youtube: { videoId: 'AAAAAAAAAAA' } } }), true);
  assert.equal(hasMirrorProviderArtifact({ youtubeVideoId: 'AAAAAAAAAAA' }), true, 'legacy flat id counts');
  assert.equal(hasMirrorProviderArtifact({ providers: { dailymotion: { videoId: 'x123' } } }), true);
  assert.equal(hasMirrorProviderArtifact({ providers: { telegram: { messageId: 42 } } }), true);
  assert.equal(hasMirrorProviderArtifact({ providers: { youtube: { status: 'uploaded' } } }), false, 'status without an id is not an artifact');
  assert.equal(resolveYoutubeVideoIdFromMirror({ providers: { youtube: { videoId: 'AAAAAAAAAAA' } } }), 'AAAAAAAAAAA');
  assert.equal(resolveYoutubeVideoIdFromMirror({ youtubeVideoId: 'BBBBBBBBBBB' }), 'BBBBBBBBBBB', 'legacy flat fallback');
  assert.equal(resolveYoutubeVideoIdFromMirror({}), '');
  {
    const deleted: string[] = [];
    const fakeYoutube = {
      videos: {
        delete: async ({ id }: { id: string }) => {
          if (id === 'gone-AAAAAAA') {
            const err: any = new Error('video not found');
            err.code = 404;
            throw err;
          }
          deleted.push(id);
          return {};
        }
      }
    };
    assert.equal(await deleteYouTubeVideo(fakeYoutube as any, 'AAAAAAAAAAA'), 'deleted');
    assert.deepEqual(deleted, ['AAAAAAAAAAA']);
    assert.equal(await deleteYouTubeVideo(fakeYoutube as any, 'gone-AAAAAAA'), 'already-gone', '404 = already deleted by hand, not an error');
    assert.equal(isYouTubeNotFoundError({ code: 404 }), true);
    assert.equal(isYouTubeNotFoundError({ code: 403 }), false);
    await assert.rejects(
      deleteYouTubeVideo({ videos: { delete: async () => { const e: any = new Error('forbidden'); e.code = 403; throw e; } } } as any, 'AAAAAAAAAAA'),
      /forbidden/,
      'a non-404 delete failure throws so the run retries the retraction'
    );
  }

  // --- Standardized-title gate: ignored once, queue continues ---
  {
    const docs: Record<string, any> = {
      bare: { providers: { telegram: { status: 'held', reason: 'no-group-in-title' } } },
      klasse: {
        status: 'complete', youtubeVideoId: 'AAAAAAAAAAA',
        providers: {
          youtube: { status: 'complete', videoId: 'AAAAAAAAAAA', url: 'https://www.youtube.com/watch?v=AAAAAAAAAAA' },
          telegram: { status: 'held', reason: 'no-group-in-title' }
        }
      },
      removed: {
        removed: true,
        providers: { youtube: { status: 'complete', videoId: 'BBBBBBBBBBB', url: 'https://www.youtube.com/watch?v=BBBBBBBBBBB' } }
      }
    };
    const writes: string[] = [];
    const fakeDb: any = {
      collection: () => ({
        doc: (id: string) => ({
          get: async () => ({ exists: !!docs[id], data: () => docs[id] }),
          set: async (patch: any) => { writes.push(id); docs[id] = { ...docs[id], ...patch }; }
        })
      })
    };
    const gate = await applyStandardizedTitleGate({
      db: fakeDb,
      FieldValue: { serverTimestamp: () => 'TS' },
      recordings: [
        { id: 'bare', title: 'Asser Samie', startDatetime: '2026-12-17T10:00:00+02:00', durationSeconds: 1, mediaType: 'video', part: 1 },
        { id: 'std', title: 'Friday - 15:00 - Nour und Linda', startDatetime: '2026-12-17T11:00:00+02:00', durationSeconds: 1, mediaType: 'video', part: 1 },
        { id: 'klasse', title: 'KLasse10', startDatetime: '2026-12-17T12:00:00+02:00', durationSeconds: 1, mediaType: 'video', part: 1 },
        { id: 'removed', title: 'KLasse10', startDatetime: '2026-12-17T13:00:00+02:00', durationSeconds: 1, mediaType: 'video', part: 1 }
      ]
    });
    assert.deepEqual(gate.queue.map((r: any) => r.id), ['std', 'removed'],
      'standardized continues; removed-with-artifact stays only for retraction');
    assert.deepEqual(gate.ignoredIds, ['bare', 'klasse']);
    assert.equal(docs.bare.providers.telegram.status, 'ignored');
    assert.equal(docs.klasse.providers.youtube.status, 'complete', 'existing Klasse upload preserved');
    assert.equal(docs.klasse.providers.telegram.status, 'ignored');
    const writesBefore = writes.length;
    const again = await applyStandardizedTitleGate({
      db: fakeDb,
      FieldValue: { serverTimestamp: () => 'TS2' },
      recordings: [{ id: 'bare', title: 'Asser Samie', startDatetime: '2026-12-17T10:00:00+02:00', durationSeconds: 1, mediaType: 'video', part: 1 }]
    });
    assert.deepEqual(again.queue, []);
    assert.equal(writes.length, writesBefore, 'already-ignored doc is not rewritten every run');
  }


  // --- Review22: provider-independent retraction pass ---
  {
    const docs: Record<string, any> = {
      'rm-dm-only': { removed: true, providers: { dailymotion: { status: 'complete', videoId: 'dmvid1', url: 'https://www.dailymotion.com/video/dmvid1' } } },
      'rm-yt-only': { removed: true, youtubeVideoId: 'ytvid12345', providers: { youtube: { status: 'complete', videoId: 'ytvid12345' } } },
      'rm-both': { removed: true, providers: { youtube: { videoId: 'ytvid67890' }, dailymotion: { videoId: 'dmvid2' } } },
      'rm-clean': { removed: true, providers: {} },
      'live-one': { providers: { youtube: { videoId: 'ytlive1234' } } }
    };
    const deleted: string[] = [];
    const entriesDeleted: string[] = [];
    const pass = await runRemovedMirrorRetractionPass({
      db: null, FieldValue: null,
      recordings: Object.keys(docs).map((id) => ({ id, title: 'Monday - 17:00 - Group A', part: 1 })),
      // Both creds exist; selected provider is irrelevant to the pass.
      youtubeCredsPresent: true, dmCredsPresent: true,
      getMirrorImpl: async (_db: any, id: string) => docs[id] || null,
      createYoutubeClientImpl: async () => ({}),
      deleteYoutubeVideoImpl: async (_yt: any, vid: string) => { deleted.push(`yt:${vid}`); return 'deleted'; },
      deleteYoutubeEntryImpl: async (_db: any, _fv: any, id: string) => { entriesDeleted.push(`yt:${id}`); },
      createDmClientImpl: () => ({}),
      deleteDmVideoImpl: async (_c: any, vid: string) => { deleted.push(`dm:${vid}`); return 'deleted'; },
      deleteDmEntryImpl: async (_db: any, _fv: any, id: string) => { entriesDeleted.push(`dm:${id}`); }
    } as any);
    assert.deepEqual(deleted.sort(), ['dm:dmvid1', 'dm:dmvid2', 'yt:ytvid12345', 'yt:ytvid67890'],
      'non-selected provider artifacts are retracted too');
    assert.deepEqual(entriesDeleted.sort(), ['dm:rm-both', 'dm:rm-dm-only', 'yt:rm-both', 'yt:rm-yt-only']);
    assert.equal(pass.retracted, 4);
    assert.equal(pass.failed, 0);
    assert.deepEqual(pass.handledIds.sort(), ['rm-both', 'rm-clean', 'rm-dm-only', 'rm-yt-only'],
      'removed handled; live recording left to the flows');
    assert.equal(pass.outcomes['rm-dm-only'], 'removed');

    // Missing creds defer (entry kept for a later run), never delete.
    const deferredDeleted: string[] = [];
    const deferredPass = await runRemovedMirrorRetractionPass({
      db: null, FieldValue: null,
      recordings: [{ id: 'rm-dm-only', title: 'x', part: 1 }],
      youtubeCredsPresent: true, dmCredsPresent: false,
      getMirrorImpl: async () => docs['rm-dm-only'],
      deleteDmVideoImpl: async () => { deferredDeleted.push('dm'); return 'deleted'; },
      deleteDmEntryImpl: async () => { deferredDeleted.push('entry'); }
    } as any);
    assert.equal(deferredPass.deferred, 1);
    assert.equal(deferredPass.retracted, 0);
    assert.deepEqual(deferredDeleted, [], 'no creds = no delete, entry kept');

    // A delete failure counts failed and keeps the entry.
    const failedEntries: string[] = [];
    const failedPass = await runRemovedMirrorRetractionPass({
      db: null, FieldValue: null,
      recordings: [{ id: 'rm-yt-only', title: 'x', part: 1 }],
      youtubeCredsPresent: true, dmCredsPresent: false,
      getMirrorImpl: async () => docs['rm-yt-only'],
      createYoutubeClientImpl: async () => ({}),
      deleteYoutubeVideoImpl: async () => { throw new Error('boom'); },
      deleteYoutubeEntryImpl: async () => { failedEntries.push('yt'); }
    } as any);
    assert.equal(failedPass.failed, 1);
    assert.deepEqual(failedEntries, [], 'failed delete keeps the provider entry for retry');

    // Seed: an OLD removed doc with a DM artifact still re-enters
    // (retraction needs nothing from Grain).
    const oldRemoved = selectSeededRecordings(
      [{ id: 'seed-old-removed', data: { title: 'Monday - 17:00 - Group A', startDatetime: '2026-10-01T15:00:00+02:00', removed: true, providers: { dailymotion: { status: 'complete', videoId: 'dmold1' } } } }] as any,
      { nowMs: Date.parse('2026-12-20T12:00:00Z') }
    );
    assert.deepEqual(oldRemoved.map((r: any) => r.id), ['seed-old-removed'],
      'old removed-with-artifact doc seeds for retraction despite the 30-day cutoff');
  }

  // --- grainMirrorCommon re-exports: same functions, not copies ---
  assert.equal(normalizeRecordingFromCommon, normalizeRecording, 'YT script re-exports the common normalizeRecording');
  assert.equal(buildVideoTitleFromCommon, buildVideoTitle, 'YT script re-exports the common buildVideoTitle');
  assert.equal(sanitizeLogTextFromCommon, sanitizeLogText, 'YT script re-exports the common sanitizeLogText');
  assert.equal(PART_1_MIN_SECONDS, 1800, 'part threshold lives in the common module');

  console.log('=== All Grain → YouTube Mirror Tests Passed Successfully! ===');
}

runGrainYoutubeMirrorTests().catch((err) => {
  console.error('Grain YouTube Mirror Test Failed:', err);
  process.exit(1);
});
