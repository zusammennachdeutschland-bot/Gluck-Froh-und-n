import assert from 'node:assert/strict';

/**
 * Review23 ROUND24 — Grain/Zoom/Sync/OTA/Storage.
 * NEW only (rounds 1-23 deduped via grep): trailing-dot FQDN parity
 * (recordingLinkUtils/isRecordingHostUrl strip the root dot, the
 * Grain/Zoom/Meet/YouTube/Dailymotion classifiers did not — a
 * grain.com. placeholder persisted as a confirmed recording, a
 * zoom.us. join minted no meeting id, a youtube.com. mirror counted
 * incomplete); mirror log sanitizer missing zoom.com (round23's new
 * Zoom host) and Meet codes; calendar ICS/preview exact-string
 * 'offline' while isOfflineWeeklySession trims/lowercases (a synced
 * ' Offline ' session exported its Zoom link + passcode); secret
 * label parity (JSON "password"/"token"/"secret" shapes survived
 * redactGrainSecrets/redactZoomSecrets/storage diagnostics).
 * Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round24GrainSync20261221.test.ts
 */
const mem = new Map<string, string>();
const lsStub = {
  getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
  setItem: (k: string, v: string) => { mem.set(k, String(v)); },
  removeItem: (k: string) => { mem.delete(k); },
  clear: () => mem.clear(),
  key: (i: number) => Array.from(mem.keys())[i] ?? null,
  get length() { return mem.size; },
};
(globalThis as any).localStorage = lsStub;
(globalThis as any).window = {
  localStorage: lsStub,
  addEventListener: () => {}, removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { hostname: 'localhost', protocol: 'http:', origin: 'http://localhost', search: '', pathname: '/' },
};
(globalThis as any).document = {
  addEventListener: () => {}, removeEventListener: () => {},
  hidden: false, visibilityState: 'visible',
};
(globalThis as any).CustomEvent = class {
  detail: any;
  constructor(public type: string, init?: any) { this.detail = init?.detail; }
};

let passed = 0;
const failures: string[] = [];
const check = async (name: string, fn: () => Promise<void> | void) => {
  try { await fn(); passed += 1; console.log(`ok ${passed} - ${name}`); }
  catch (err) { failures.push(name); console.error(`FAIL - ${name}: ${(err as Error)?.message || err}`); }
};

async function main(): Promise<void> {
  await check('trailing-dot FQDN: same host in every Grain/Zoom/Meet/mirror classifier', async () => {
    const grain = await import('../services/grainService');
    assert.equal(grain.isGrainRecordingUrl('https://grain.com./share/recording/abc'), true);
    assert.equal(grain.isPlaceholderGrainRecordingUrl('https://grain.com./app/recordings/unlinked'), true,
      'placeholder must not persist as confirmed');
    assert.equal(grain.isGrainRecordingUrl('https://api.grain.com./share/recording/abc'), false,
      'api host stays rejected with the dot');
    assert.equal(grain.normalizeZoomMeetingUrl('https://zoom.us./j/12345678901')?.meetingId, '12345678901');
    assert.equal(grain.normalizeMeetCode('https://meet.google.com./abc-defg-hij'), 'abc-defg-hij');
    const std = await import('../services/zoomSessionStandardizer');
    assert.equal(std.extractNumericZoomMeetingId('https://us02web.zoom.com./j/12345678901'), '12345678901');
    assert.equal(std.normalizeCanonicalZoomJoinUrl('https://zoom.us./j/12345678901').valid, true);
    const core = await import('../shared/recordingMirrorCore');
    assert.equal(core.isYouTubeWatchUrl('https://www.youtube.com./watch?v=abcdefghijk'), true);
    assert.match(core.buildYoutubeEmbedUrl('https://youtu.be./abcdefghijk'), /youtube-nocookie\.com\/embed\/abcdefghijk/);
    assert.equal(core.isGrainHostUrl('https://grain.com./share/recording/abc'), true);
    assert.equal(core.isGrainHostUrl('https://api.grain.com./share/recording/abc'), false);
    assert.equal(core.isDailymotionVideoUrl('https://www.dailymotion.com./video/k123abc'), true);
    const plat = await import('../utils/groupPlatformUtils');
    assert.equal(plat.detectMeetingLinkPlatform('https://zoom.us./j/12345678901'), 'zoom');
    assert.equal(plat.detectMeetingLinkPlatform('https://meet.google.com./abc-defg-hij'), 'meet');
    // Lookalikes stay rejected.
    assert.equal(grain.isGrainRecordingUrl('https://grain.com.evil.example.com/share/abc'), false);
    assert.equal(std.extractNumericZoomMeetingId('https://zoom.us.evil.example.com/j/12345678901'), null);
  });

  await check('mirror log sanitize: zoom.com and Meet links stripped like zoom.us', async () => {
    // @ts-ignore - plain .mjs runner module
    const common = await import('../../scripts/grainMirrorCommon.mjs');
    const out = common.sanitizeLogText(
      'fail https://zoom.com/rec/share/SHARETOKEN1 and zoom.com/s/12345678901?zak=HOSTTOKEN1 ' +
      'meet https://meet.google.com/abc-defg-hij end'
    );
    for (const secret of ['SHARETOKEN1', 'HOSTTOKEN1', 'abc-defg-hij', '12345678901']) {
      assert.ok(!out.includes(secret), `${secret} must not reach public logs: ${out}`);
    }
  });

  await check('calendar offline spelling: ICS + preview treat " Offline " as in-person', async () => {
    const cal = await import('../services/calendarSyncService');
    const session: any = {
      id: 's-off', weekday: 6, startTime: '21:00', durationMinutes: 60,
      standardizedTitle: 'Saturday - 21:00 - Group', groupNameSnapshot: 'Group',
      timezone: 'Africa/Cairo', sessionMode: ' Offline ',
      locationAddress: 'Room 1', zoomJoinUrl: 'https://zoom.us/j/12345678901?pwd=PASSC0DE',
      zoomMeetingId: '12345678901', zoomPasscode: 'PASSC0DE',
    };
    const ics = cal.generateSessionsIcsContent([session], { referenceDate: new Date('2026-12-21T00:00:00Z') });
    assert.ok(ics.includes('Room 1'), 'in-person location exported');
    assert.ok(!ics.includes('PASSC0DE'), 'Zoom passcode never exported for an in-person session');
    assert.ok(!ics.includes('zoom.us/j/'), 'Zoom join never exported for an in-person session');
    const preview = cal.buildGoogleCalendarSyncPreview([session]);
    assert.equal(preview.items[0]?.sessionMode, 'offline');
    // Duplicate rows of one session id (variant UID spellings) export once.
    const dup = cal.generateSessionsIcsContent([
      { ...session, sessionMode: 'online', calendarEventUid: 'uid1\r\nBEGIN:VEVENT' },
      { ...session, sessionMode: 'online', calendarEventUid: 'uid1 BEGIN:VEVENT' },
    ], { referenceDate: new Date('2026-12-21T00:00:00Z') });
    assert.equal((dup.match(/^BEGIN:VEVENT$/gm) || []).length, 1, 'one session, one event');
  });

  await check('secret labels: JSON password/token/secret redacted in grain/zoom/storage', async () => {
    const grain = await import('../services/grainService');
    const zoom = await import('../services/zoomService');
    const storage = await import('../services/storageService');
    const payload = '{"password":"SECRETVALUE1","token":"SECRETVALUE2","secret":"SECRETVALUE3","api_key":"SECRETVALUE4"}';
    for (const [name, out] of [
      ['grain', grain.redactGrainSecrets(payload)],
      ['zoom', zoom.redactZoomSecrets(payload)],
    ] as const) {
      for (const s of ['SECRETVALUE1', 'SECRETVALUE2', 'SECRETVALUE3', 'SECRETVALUE4']) {
        assert.ok(!out.includes(s), `${name} redactor leaks ${s}: ${out}`);
      }
    }
    storage.__resetStoragePersistenceDiagnosticsForTesting();
    const warn = console.warn;
    console.warn = () => {};
    try {
      storage.recordStoragePersistenceFailure('dl_key', new Error(`quota ${payload}`), 'ctx');
    } finally {
      console.warn = warn;
    }
    const [entry] = storage.getStoragePersistenceDiagnostics();
    for (const s of ['SECRETVALUE1', 'SECRETVALUE2', 'SECRETVALUE3', 'SECRETVALUE4']) {
      assert.ok(!entry.message.includes(s), `storage diagnostics leak ${s}: ${entry.message}`);
    }
    // Ordinary prose is untouched.
    assert.equal(grain.redactGrainSecrets('the password is required'), 'the password is required');
  });

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) process.exit(1);
}

main().catch((err) => { console.error(err); process.exit(1); });
