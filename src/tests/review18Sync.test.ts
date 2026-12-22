import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Review-18 lane C (sync/storage/OTA/Android/notifications):
// merge-conflict resolutions + items 7-11, 31-37.
// Behavioural where importable in Node; source assertions for the
// wiring that needs a live device/broker.

const memStorage = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => (memStorage.has(k) ? memStorage.get(k)! : null),
  setItem: (k: string, v: string) => { memStorage.set(k, String(v)); },
  removeItem: (k: string) => { memStorage.delete(k); },
  clear: () => memStorage.clear(),
  key: (i: number) => Array.from(memStorage.keys())[i] ?? null,
  get length() { return memStorage.size; }
};
(globalThis as any).window = {
  localStorage: (globalThis as any).localStorage,
  addEventListener: () => {},
  removeEventListener: () => {},
  dispatchEvent: () => true,
  location: { reload: () => {} }
};
(globalThis as any).document = {
  addEventListener: () => {},
  removeEventListener: () => {},
  hidden: false,
  visibilityState: 'visible'
};

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
let passed = 0;
async function check(name: string, fn: () => Promise<void> | void) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

async function run() {
  // ---------- merge conflicts: both batches' intent kept ----------
  const { parseTimeForSort } = await import('../utils/timeUtils');
  await check('conflict timeUtils: PM sorts by real time, non-time sorts first', () => {
    assert.equal(parseTimeForSort('5:00 PM'), 17 * 60);
    assert.equal(parseTimeForSort('٥:٠٠ م'), 17 * 60);
    assert.equal(parseTimeForSort('not-a-time'), 0);
    assert.equal(parseTimeForSort('09:30'), 9 * 60 + 30);
  });

  const storageMod = await import('../services/storageService');
  const { storage } = storageMod;
  storageMod.__setSimulatePrimaryDbForTests(true);
  await check('conflict storageService: primaryKeys + wipe-guarded write both exist', async () => {
    assert.equal(typeof storage.primaryKeys, 'function');
    assert.equal(typeof storage.setItemIfClearGeneration, 'function');
    assert.equal(typeof storage.clearGeneration, 'function');
    const gen = storage.clearGeneration();
    const p = storage.setItemIfClearGeneration('r18_key', { a: 1 }, gen);
    await storage.flushPendingWrites();
    assert.equal(await p, true);
    assert.ok((await storage.primaryKeys()).includes('r18_key'));
  });

  await check('conflict hlcClock/migrationService: retry + validation, skip + wipe-guard', () => {
    const hlc = read('src/services/sync/hlcClock.ts');
    assert.ok(hlc.includes('One retry: persisting after a failed read'));
    assert.ok(hlc.includes('const saved43 = normalizeHlcStamp43(saved)') && hlc.includes('if (saved43)'), 'saved seed validated/normalized before setState (R43)');
    const mig = read('src/services/migrationService.ts');
    assert.ok(mig.includes('R16-32: dynamic sent markers were re-copied'));
    assert.ok(mig.includes('if (!unchanged) written = await writeIfNoWipe(key, parsed);'));
    assert.ok(!hlc.includes('<<<<<<<') && !mig.includes('<<<<<<<'));
  });

  const { selectWidgetScheduleLessons, countActiveStudentsForWidget } =
    await import('../services/widgetService');
  await check('conflict widgetService: cancelled excluded, upcoming kept on truncation', () => {
    const lessons: any[] = [
      { id: 'old1', date: '2026-12-01', time: '10:00', status: 'completed' },
      { id: 'old2', date: '2026-12-02', time: '10:00', status: 'completed' },
      { id: 'cx', date: '2026-12-17', time: '10:00', status: 'cancelled' },
      { id: 'up1', date: '2026-12-17', time: '11:00', status: 'scheduled' },
      { id: 'up2', date: '2026-12-18', time: '11:00', status: 'scheduled' }
    ];
    const picked = selectWidgetScheduleLessons(lessons, '2026-12-01', '2026-12-31', '2026-12-16', 3);
    assert.deepEqual(picked.map((l: any) => l.id), ['old2', 'up1', 'up2']);
  });

  // ---------- 36: mini dashboard archived count ----------
  await check('36: widget total counts active students only', () => {
    const students: any[] = [
      { id: 'a', status: 'active' },
      { id: 'b' },
      { id: 'c', status: 'archived' },
      { id: 'd', status: 'active', deleted: true }
    ];
    assert.equal(countActiveStudentsForWidget(students), 2);
    assert.ok(read('src/services/widgetService.ts').includes('countActiveStudentsForWidget(students)'));
  });

  // ---------- 37: pairing QR timestamp ----------
  const { parsePairingPayload, createPairingPayload, isPairingTimestampExpired } =
    await import('../services/sync/qrCodeService');
  await check('37: future/missing/old QR timestamps expire, fresh + skew pass', () => {
    const now = Date.now();
    const mk = (ts: any) => JSON.stringify({ app: 'glueck', v: 2, deviceId: 'dev1', deviceName: 'Tablet', pin: '123456', ts });
    assert.equal(parsePairingPayload(mk(now + 60 * 60 * 1000)).expired, true);
    assert.equal(parsePairingPayload(mk(undefined)).expired, true);
    assert.equal(parsePairingPayload(mk(now - 11 * 60 * 1000)).expired, true);
    assert.equal(parsePairingPayload(mk(now)).expired, false);
    assert.equal(parsePairingPayload(mk(now + 30_000)).expired, false); // clock skew
    assert.equal(isPairingTimestampExpired(NaN), true);
    // Host payload carries the PIN issue time, not render time.
    const issued = now - 9 * 60 * 1000;
    const payload = JSON.parse(createPairingPayload('dev1', 'Tablet', '123456', 2, issued));
    assert.equal(payload.ts, issued);
    const wizard = read('src/components/sync/PairingWizard.tsx');
    assert.ok(wizard.includes('activePin && secondsLeft > 0'));
    assert.ok(wizard.includes('pinExpiresAt - PAIRING_PIN_TTL_MS'));
  });

  // ---------- 34: Cairo instant reminder ----------
  const notif = await import('../services/notificationService');
  await check('34: instant reminder uses Cairo time and its own notification id', () => {
    // 2026-12-16T22:30Z is 2026-12-17 00:30 in Africa/Cairo (UTC+2).
    const parts = notif.getCairoNowParts(new Date('2026-12-16T22:30:00Z'));
    assert.equal(parts.dateStr, '2026-12-17');
    assert.equal(parts.minutes, 30);
    assert.notEqual(
      notif.instantLessonReminderNotificationId('les1'),
      notif.lessonReminderNotificationId('les1')
    );
    const hook = read('src/hooks/useLessonReminders.ts');
    assert.ok(hook.includes('getCairoNowParts()'));
    assert.ok(hook.includes('instantLessonReminderNotificationId(upcoming.id)'));
    assert.ok(!hook.includes('now.getHours()'));
  });

  // ---------- 33: sound / alarm-tone choices wired ----------
  await check('33: sound + alarm-tone choices map to channel sounds and in-app tones', () => {
    assert.equal(notif.getSoundFilename('beep'), 'notif_beep');
    assert.equal(notif.getSoundFilename('chime'), 'notif_chime');
    assert.equal(notif.getSoundFilename('bell'), 'notif_bell');
    assert.equal(notif.getSoundFilename('gentle'), 'notif_gentle');
    assert.equal(notif.getSoundFilename('default'), undefined);
    assert.equal(notif.getAlarmToneFilename('radar'), 'alarm_radar');
    assert.equal(notif.getAlarmToneFilename('loud_bell'), 'alarm_loud_bell');
    assert.equal(notif.getAlarmToneFilename(undefined), 'alarm_digital');
    assert.equal(notif.notificationSoundToAlarmTone('bell'), 'loud_bell');
    assert.equal(notif.notificationSoundToAlarmTone('default'), null);
    const src = read('src/services/notificationService.ts');
    assert.ok(src.includes('getAlarmToneFilename(eff.alarmTone)'));
    assert.ok(src.includes('playChosenNotificationSound(channelId, Boolean(extra.isAlarm))'));
    assert.ok(!src.includes('const getSoundFilename = (_sound'));
  });

  // ---------- 35: backup student documents ----------
  const { sanitizeStudentDocuments, MAX_STUDENT_DOCUMENTS_PER_STUDENT } =
    await import('../utils/backupEngine');
  await check('35: backup documents sanitized (scheme, size, count, types)', () => {
    const good = {
      id: 'd1', fileName: 'exam.pdf', fileType: 'pdf', fileSize: '10 KB',
      uploadedAt: '2026-12-01', url: 'data:application/pdf;base64,JVBERi0=', category: 'exam'
    };
    const out = sanitizeStudentDocuments([
      good,
      { ...good, id: 'd2', url: 'javascript:alert(1)' },
      { ...good, id: 'd3', url: 'file:///etc/passwd' },
      { ...good, id: 'd4', url: 'data:application/pdf;base64,' + 'A'.repeat(3_000_000) },
      { ...good, id: 'd1' }, // duplicate id
      { ...good, id: 'd5', url: 'https://example.com/a.pdf', fileType: 'exe', category: 'evil', fileName: '../x.pdf' },
      'garbage',
      { fileName: 'no-id.pdf', url: 'https://example.com/b.pdf' }
    ]);
    // R20-data14: duplicate/missing ids are reminted, not deleted;
    // unsafe-url and oversized docs still drop (d2/d3/d4 gone).
    assert.equal(out.length, 4);
    assert.equal(new Set(out.map((d: any) => d.id)).size, 4);
    assert.ok(out.some((d: any) => d.id === 'd1') && out.some((d: any) => d.id === 'd5'));
    const d5 = out.find((d: any) => d.id === 'd5');
    assert.equal(d5.fileType, 'doc');
    assert.equal(d5.category, 'doc');
    assert.ok(!d5.fileName.includes('/'));
    const many = Array.from({ length: MAX_STUDENT_DOCUMENTS_PER_STUDENT + 20 }, (_, i) => ({
      ...good, id: `m${i}`
    }));
    assert.equal(sanitizeStudentDocuments(many).length, MAX_STUDENT_DOCUMENTS_PER_STUDENT);
    assert.deepEqual(sanitizeStudentDocuments('nope'), []);
    assert.ok(read('src/utils/backupEngine.ts').includes('documents: sanitizeStudentDocuments(s.documents)'));
  });

  // ---------- 32: self-pairing refused ----------
  const { pairWithPeer } = await import('../services/sync/syncClient');
  await check('32: pairing with own device id refused before any network', async () => {
    const res = await pairWithPeer('my-device', '123456', { deviceId: 'my-device', deviceName: 'Phone' });
    assert.equal(res.ok, false);
    assert.equal(res.errorCode, 'UNAUTHORIZED_DEVICE');
    const server = read('src/services/sync/localServer.ts');
    assert.ok(server.includes('A device cannot pair with itself.'));
    assert.ok(read('src/services/sync/syncClient.ts').includes('responder claims to BE this device'));
  });

  // ---------- 31: purged cancel event acked ----------
  await check('31: cancel event for purged lesson is acked on both paths', () => {
    const src = read('src/services/sync/syncOrchestrator.ts');
    assert.equal((src.match(/R18-31: ack even when the lesson is permanently purged/g) || []).length, 2);
    assert.ok(!src.includes('if (purgedIdSet.has(lessonId)) continue;'));
  });

  // ---------- 11: deleting last document sticks ----------
  const { mergeConcurrentEntityFields } = await import('../services/sync/mergeEngine');
  await check('11: deleted last document does not resurrect after sync', () => {
    const doc = { id: 'doc1', fileName: 'a.pdf', url: 'data:application/pdf;base64,AA==' };
    const local: any = {
      id: 'st1', name: 'A', documents: [], updatedAt: 2000, version: 3,
      _fieldUpdatedAt: { documents: 2000 }
    };
    const incoming: any = {
      id: 'st1', name: 'A', documents: [doc], updatedAt: 1000, version: 2,
      _fieldUpdatedAt: { documents: 1000 }
    };
    // Even when the stale record wins the whole-record merge.
    assert.deepEqual(mergeConcurrentEntityFields(local, incoming, 'remote').merged.documents, []);
    assert.deepEqual(mergeConcurrentEntityFields(incoming, local, 'local').merged.documents, []);
    // One-sided stamp (stale copy never stamped): deletion still sticks.
    const legacy: any = { id: 'st1', name: 'A', documents: [doc], updatedAt: 1000, version: 2 };
    assert.deepEqual(mergeConcurrentEntityFields(local, legacy, 'remote').merged.documents, []);
    // No stamps at all: legacy union rescue unchanged (no silent drop).
    const unstampedEmpty: any = { id: 'st1', name: 'A', documents: [], updatedAt: 1000, version: 2 };
    assert.deepEqual(
      mergeConcurrentEntityFields(unstampedEmpty, legacy, 'local').merged.documents,
      [doc]
    );
  });

  // ---------- 7: Wi-Fi-only stops in-flight OTA download ----------
  const ota = await import('../shared/otaUpdate');
  await check('7: Wi-Fi loss mid-download rejects the attempt; clean download passes', async () => {
    let violation: (() => void) | null = null;
    let stopped = false;
    const hanging = new Promise<string>(() => {});
    await assert.rejects(
      ota.raceOtaDownloadWithWifiWatch(hanging, (cb) => {
        violation = cb;
        setTimeout(() => violation && violation(), 5);
        return () => { stopped = true; };
      }),
      /ota wifi lost during download/
    );
    assert.equal(stopped, true);
    const ok = await ota.raceOtaDownloadWithWifiWatch(
      Promise.resolve('bundle'),
      () => () => {}
    );
    assert.equal(ok, 'bundle');
    const src = read('src/shared/otaUpdate.ts');
    assert.ok(src.includes('watchWifiOnlyDuringDownload('));
    assert.ok(src.includes('cancelDownloadingOtaBundle(manifest.version)'));
    assert.ok(src.includes('isOtaWifiLostError(e)'));
  });

  // ---------- 8: impersonator inbound evicted ----------
  await check('8: unverified inbound connection evicted on auth failure', () => {
    const pn = read('src/services/sync/peerNetwork.ts');
    assert.ok(pn.includes('__gluckInbound'));
    assert.ok(pn.includes('evictUnverifiedConnection'));
    assert.ok(pn.includes("errorCode === 'UNAUTHORIZED_DEVICE'"));
    const sc = read('src/services/sync/syncClient.ts');
    assert.ok((sc.match(/evictUnverifiedConnection\(targetDeviceId, challengedConnection\)/g) || []).length >= 2);
  });

  // ---------- 9: presence member list verified per entry ----------
  const presence = await import('../services/sync/presenceRoom');
  await check('9: joiner drops unsigned/forged members, keeps signed + self', async () => {
    const subtle = (globalThis as any).crypto.subtle;
    const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const pubJwk = await subtle.exportKey('jwk', pair.publicKey);
    const b64url = (bytes: Uint8Array) =>
      Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const pub = b64url(new TextEncoder().encode(JSON.stringify(pubJwk)));
    const device = {
      deviceId: 'tablet-1', deviceName: 'Tablet',
      permanentPeerId: 'glueck-dev-tablet-1', platform: 'android',
      lastSeen: Date.now()
    };
    const ts = Date.now();
    const canonical = ['glueck-presence-announce-v1', device.deviceId, device.deviceName,
      device.permanentPeerId, device.platform, String(ts)].join('\n');
    const sig = b64url(new Uint8Array(await subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, new TextEncoder().encode(canonical)
    )));
    const forged = { ...device, deviceId: 'tablet-1', deviceName: 'Evil Tablet', ts, pub, sig };
    const unsigned = { deviceId: 'ghost-1', deviceName: 'Ghost', permanentPeerId: 'glueck-dev-ghost-1', lastSeen: Date.now() };
    const self = { deviceId: 'phone-1', deviceName: 'Phone', permanentPeerId: 'glueck-dev-phone-1', lastSeen: Date.now() };

    const verified = await presence.filterVerifiedPresenceMembers(
      [{ ...device, ts, pub, sig }, unsigned, self], 'phone-1'
    );
    assert.deepEqual(verified.map((d: any) => d.deviceId).sort(), ['phone-1', 'tablet-1']);

    // Forged name under the pinned key: signature no longer matches.
    const afterForge = await presence.filterVerifiedPresenceMembers([forged], 'phone-1');
    assert.deepEqual(afterForge, []);

    const src = read('src/services/sync/presenceRoom.ts');
    assert.ok(src.includes('filterVerifiedPresenceMembers('));
    assert.ok(src.includes('memberProofs'));
  });

  // ---------- 10: response slices stable across the exchange ----------
  const localServer = await import('../services/sync/localServer');
  await check('10: continuation slices come from the snapshot, not recomputed', () => {
    localServer.__clearResponseSliceCacheForTests();
    const mkDelta = (n: number, prefix: string): any => ({
      senderDeviceId: 'responder', senderDeviceName: 'Tablet', peerWatermarks: {},
      records: {
        lessons: Array.from({ length: n }, (_, i) => ({
          id: `${prefix}${i}`, updatedAt: i, originRevision: i + 1, originDeviceId: 'responder'
        }))
      }
    });
    const big = mkDelta(600, 'L'); // > 250-record chunk cap -> multiple slices
    const slice0 = localServer.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: big, wantedIndex: 0, isContinuation: false
    });
    assert.ok(slice0 && slice0.chunk && slice0.chunk.total > 1);
    // Ack fold shrank the recomputed delta between requests: the
    // continuation must still serve the ORIGINAL slice 1 records.
    const shrunk = mkDelta(10, 'X');
    const slice1 = localServer.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: shrunk, wantedIndex: 1, isContinuation: true
    });
    assert.ok(slice1 && slice1.chunk && slice1.chunk.index === 1);
    assert.equal(slice1.chunk.total, slice0.chunk.total);
    const ids1 = (slice1.records.lessons || []).map((r: any) => r.id);
    assert.ok(ids1.length > 0 && ids1.every((id: string) => id.startsWith('L')));
    // A fresh exchange recomputes (small delta -> no chunking).
    const fresh = localServer.resolveResponseSlice({
      peerId: 'phone-1', outboundDelta: shrunk, wantedIndex: 0, isContinuation: false
    });
    assert.equal(fresh, null);
    localServer.__clearResponseSliceCacheForTests();
  });

  console.log(`\nreview18Sync: ${passed} checks passed`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
