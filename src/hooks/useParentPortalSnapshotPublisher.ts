/**
 * Snapshot publisher hook (teacher view only — mounted in MainApp
 * inside AppProvider; it never runs on the homework/portal public routes).
 *
 * Teacher direction (2026-11-30, P0 fix): snapshots publish ONLY after a
 * lesson is saved or a lesson is cancelled. There is NO periodic pass, NO
 * publish on app start, and NO publish on data changes — the old ~60s
 * interval + data-change debounce republished every tokened student on
 * every pass (~19,200 Firestore writes/day at 20 students × 8h open),
 * because the hash dedupe never matched (lastUpdatedAt was inside the
 * hashed object — fixed in hashParentPortalSnapshot).
 *
 * - Publishes ONLY for students that have a portal token (local map,
 *   with a docs-first fallback below when the map entry is missing).
 * - Per-student content-hash dedupe: unchanged students are skipped.
 * - Trigger: the `glueck-portal-republish` event, dispatched by AppContext
 *   at the end of saveLessonReport and cancelLesson (see
 *   src/shared/portalPublishEvents.ts). A pass is debounced ~5s after the
 *   event so a save + immediate cancel collapse into one pass.
 * - Offline / timeout / quota cooldown: the dirty flag is kept (the last
 *   published hash is NOT updated) and the publish is retried once after a
 *   60s cooldown via a one-shot timer — no recurring interval.
 * - Archived students: their portal link is REVOKED here (review #26,
 *   2026-12-06 — an archived student does not exist right now, so the
 *   link must 404, not stay live with frozen data) and the snapshot is
 *   deleted. The archive actions revoke first; this sweep heals archives
 *   made while offline and students archived before the fix shipped.
 *
 * F-P2-5 (2026-12-01): the retry used to share one timer with the
 * debounced pass, so a new event's schedulePass(5000) silently cleared a
 * pending 60s retry, and a student skipped on cooldown never armed a
 * retry at all — they stayed unpublished until the next save/cancel.
 * The pass and the retry now have SEPARATE timers: a new event only
 * (re)arms the debounced pass, never the retry; a cooldown-skipped
 * student arms a retry at their own cooldown expiry. And a pending pass
 * is flushed (best effort) on unmount / pagehide instead of being
 * dropped — a save followed by closing the app within the 5s debounce
 * used to lose the publish entirely.
 *
 * Explicit one-shot publishes are NOT part of this hook and stay as they
 * are: the "حدّث البيانات الآن" buttons (StudentProfileModal,
 * ParentPortalManagementPage) and the publish right after a sibling merge
 * are teacher-pressed actions, not background triggers.
 */
import { useEffect, useRef } from 'react';
import { useApp } from '../context/AppContext';
// Bundle team E: firebaseCloudSync + parentPortalService load on
// demand at publish-pass start (exact after load, fail closed
// before: no uid, quota reads exhausted, tokens read missing).
type FirebaseCloudSyncModule = typeof import('../shared/firebaseCloudSync');
type ParentPortalServiceModule = typeof import('../shared/parentPortalService');
let firebaseModule: FirebaseCloudSyncModule | null = null;
let parentPortalModule: ParentPortalServiceModule | null = null;
let publisherHookModulesPromise: Promise<void> | null = null;
const preloadPublisherHookModules = (): Promise<void> => {
  if (!publisherHookModulesPromise) {
    publisherHookModulesPromise = Promise.all([
      import('../shared/firebaseCloudSync').then((m) => { firebaseModule = m; }),
      import('../shared/parentPortalService').then((m) => { parentPortalModule = m; }),
    ]).then(() => undefined).catch((err) => {
      publisherHookModulesPromise = null;
      throw err;
    });
  }
  return publisherHookModulesPromise;
};
const auth = {
  get currentUser() { return firebaseModule ? firebaseModule.auth.currentUser : null; },
};
const isFirestoreWriteQuotaExhaustedToday = (): boolean =>
  firebaseModule ? firebaseModule.isFirestoreWriteQuotaExhaustedToday() : true;
const deleteParentPortalSnapshot: ParentPortalServiceModule['deleteParentPortalSnapshot'] = ((...args: any[]) =>
  preloadPublisherHookModules().then(() => (parentPortalModule!.deleteParentPortalSnapshot as any)(...args))
) as ParentPortalServiceModule['deleteParentPortalSnapshot'];
const getLocalParentPortalToken: ParentPortalServiceModule['getLocalParentPortalToken'] = (studentId) =>
  parentPortalModule ? parentPortalModule.getLocalParentPortalToken(studentId) : null;
const hashParentPortalSnapshot: ParentPortalServiceModule['hashParentPortalSnapshot'] = (snapshot) =>
  parentPortalModule ? parentPortalModule.hashParentPortalSnapshot(snapshot) : '';
const listParentPortalTokens: ParentPortalServiceModule['listParentPortalTokens'] = ((...args: any[]) =>
  preloadPublisherHookModules().then(() => (parentPortalModule!.listParentPortalTokens as any)(...args))
) as ParentPortalServiceModule['listParentPortalTokens'];
const parentPortalSnapshotExists: ParentPortalServiceModule['parentPortalSnapshotExists'] = ((...args: any[]) =>
  preloadPublisherHookModules().then(() => (parentPortalModule!.parentPortalSnapshotExists as any)(...args))
) as ParentPortalServiceModule['parentPortalSnapshotExists'];
const publishParentPortalSnapshot: ParentPortalServiceModule['publishParentPortalSnapshot'] = ((...args: any[]) =>
  preloadPublisherHookModules().then(() => (parentPortalModule!.publishParentPortalSnapshot as any)(...args))
) as ParentPortalServiceModule['publishParentPortalSnapshot'];
const removeLocalParentPortalToken: ParentPortalServiceModule['removeLocalParentPortalToken'] = (studentId) => {
  if (parentPortalModule) parentPortalModule.removeLocalParentPortalToken(studentId);
  else void preloadPublisherHookModules().then(() => parentPortalModule?.removeLocalParentPortalToken(studentId)).catch(() => undefined);
};
const revokePortalAccessForArchivedStudent: ParentPortalServiceModule['revokePortalAccessForArchivedStudent'] = ((...args: any[]) =>
  preloadPublisherHookModules()
    .then(() => (parentPortalModule!.revokePortalAccessForArchivedStudent as any)(...args))
    .catch(() => false)
) as ParentPortalServiceModule['revokePortalAccessForArchivedStudent'];
const setLocalParentPortalToken: ParentPortalServiceModule['setLocalParentPortalToken'] = (studentId, token) => {
  if (parentPortalModule) parentPortalModule.setLocalParentPortalToken(studentId, token);
  else void preloadPublisherHookModules().then(() => parentPortalModule?.setLocalParentPortalToken(studentId, token)).catch(() => undefined);
};
import {
  getFamilyStudentIds,
  isPortalStudentGoneRecord,
  isRevokedPortalTokenDoc,
  isValidParentPortalTokenFormat,
  pickReusableParentPortalToken,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import { PORTAL_REPUBLISH_EVENT } from '../shared/portalPublishEvents';
// Bundle D (2026-12-23): the snapshot builder (+ recordingLinkUtils)
// is only needed inside a publish pass, which runs ~5 s after a lesson
// save/cancel — never at boot. Dynamic-import it there so ~325 KB of
// source leaves the entry chunk; the pass is already async. Same for
// paymentUtils/grainService (hang hunt 2026-12-24 precompute below):
// dynamic-imported inside getPrecomputed; inline import-type here
// (erased at compile time, and keeps the bundleD static-import pin
// exact — no `from '.../parentPortalSnapshotPublisher'` line).
type PortalSnapshotPrecomputed =
  import('../services/parentPortalSnapshotPublisher').PortalSnapshotPrecomputed;
import {
  resolveMirrorPrimaryProvider,
  type RecordingMirror
} from '../shared/recordingMirrors';
import { loadMirrorProvider } from '../shared/mirrorSettings';
import { safeLocalStorageSetItem } from '../services/storageService';

/** Published content-hash map, persisted so a reload does not republish
 * every portal student once (F33 — the in-memory-only dedupe re-wrote
 * all snapshots after every app restart). */
export const PARENT_PORTAL_PUBLISHED_HASHES_KEY = 'dl_parent_portal_published_hashes';

/**
 * Hang hunt 2026-12-24 (team 3): yield one frame between heavy
 * per-student chunks so taps/scroll/paint interleave with the pass
 * instead of queueing behind back-to-back setTimeout(0) tasks. The
 * 32ms cap keeps a hidden/backgrounded page (rAF never fires) and
 * the pagehide flush moving. scheduler.yield is preferred where the
 * WebView has it — it resumes ahead of ordinary timers.
 */
export function yieldToFrame(): Promise<void> {
  const sched = (globalThis as any).scheduler;
  if (sched && typeof sched.yield === 'function') {
    return sched.yield().catch(() => undefined);
  }
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => finish());
    }
    setTimeout(finish, 32);
  });
}

/** Wait for an idle slot (capped) before starting a background pass. */
export function yieldToIdle(capMs = 1500): Promise<void> {
  const ric = (globalThis as any).requestIdleCallback;
  if (typeof ric !== 'function') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    ric(finish, { timeout: capMs });
    setTimeout(finish, capMs + 50);
  });
}

export function useParentPortalSnapshotPublisher(): void {
  const { students, groups, lessons, groupWeeklySessions, payments, certificates, getFullLessonsSnapshot } = useApp();
  const publishedHashesRef = useRef<Map<string, string>>(new Map());
  const retryAfterRef = useRef<Map<string, number>>(new Map());
  // Review20 army18: archived students CONFIRMED clean on the server
  // (no live token doc) — the sweep no longer gates on the local map,
  // and this set keeps it from re-querying for them on every pass.
  // Cleared when the student is seen active again (restore+re-archive).
  // Team30 #15: clean marks EXPIRE (30 min) — a link created on
  // another device for an already-clean archived student is swept
  // again instead of skipped for the whole session.
  const archivedCleanRef = useRef<Map<string, number>>(new Map());
  // Team30 #16: snapshot-existence verification stamps per student.
  const verifiedSnapshotRef = useRef<Map<string, number>>(new Map());
  const dataRef = useRef({ students, groups, lessons, groupWeeklySessions, payments, certificates, getFullLessonsSnapshot });
  dataRef.current = { students, groups, lessons, groupWeeklySessions, payments, certificates, getFullLessonsSnapshot };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
      return;
    }
    let cancelled = false;
    let passTimer: ReturnType<typeof setTimeout> | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let passActive = false;
    let passQueued = false;
    let cancelAfterPass = false;

    // F33: restore the persisted published-hashes map into the ref so
    // the dedupe survives a reload. Corrupt JSON starts empty (the next
    // pass republishes once, then re-saves).
    try {
      const raw = localStorage.getItem(PARENT_PORTAL_PUBLISHED_HASHES_KEY);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          for (const [studentId, hash] of Object.entries(parsed as Record<string, unknown>)) {
            if (typeof hash === 'string') publishedHashesRef.current.set(studentId, hash);
          }
        }
      }
    } catch {
      // Corrupt or unreadable — start empty.
    }

    const clearPassTimer = () => {
      if (passTimer) {
        clearTimeout(passTimer);
        passTimer = null;
      }
    };
    const clearRetryTimer = () => {
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
    };

    // Wake handle for a pass waiting on its idle slot: the
    // pagehide/unmount flush must start it NOW, not lose it to the
    // idle wait (the timers that flushPendingPass checks are
    // already gone by then).
    let idleWake: (() => void) | null = null;
    const runPublishPass = async (idleFirst = false) => {
      if (cancelled) return;
      // Hang hunt 2026-12-24: a debounced/retry pass is background
      // work — start it in an idle slot (capped 1.5s) instead of
      // landing on top of whatever tap/scroll/resume storm is in
      // flight when the timer fires. The pagehide/unmount flush
      // passes idleFirst=false: there the publish races the unload.
      if (idleFirst && !passActive) {
        await Promise.race([
          yieldToIdle(),
          new Promise<void>((resolve) => { idleWake = resolve; })
        ]);
        idleWake = null;
        if (cancelled) return;
      }
      // S8-16: one pass at a time — schedulePass / retry / flush used to
      // start parallel passes over the same students. A request during
      // a pass queues exactly one follow-up pass.
      if (passActive) {
        passQueued = true;
        return;
      }
      passActive = true;
      try {
        try {
          await preloadPublisherHookModules();
        } catch {
          scheduleRetry(60 * 1000);
          return;
        }
        const uid = auth?.currentUser?.uid || '';
        if (!uid) return;
        // Portal auto-update (2026-12-04): a change that lands inside the
        // 45s quota cooldown must not sit unpublished until the next user
        // action — arm one retry past the cooldown (60s > 45s) instead of
        // dropping the pass silently. The retry re-checks the quota, so a
        // still-exhausted quota simply waits for the next trigger.
        if (isFirestoreWriteQuotaExhaustedToday()) {
          scheduleRetry(60 * 1000);
          return;
        }
        // Docs-first token fallback (2026-12-04 — grades after save): the
        // local token map is a cache and has gone missing on-device before
        // (2026-12-03: 70 live links, empty map) — a student without a map
        // entry would otherwise never auto-publish, so the parent keeps
        // old grades after every save. One-shot query (NOT a listener),
        // loaded lazily once per pass and only when at least one student
        // lacks a local token; a found token is used for this publish AND
        // written back into the local map, so the next pass needs no query.
        let serverTokens: ParentPortalTokenDoc[] | null = null;
        let serverTokensFailed = false;
        const loadServerTokens = async (force = false): Promise<ParentPortalTokenDoc[]> => {
          if (serverTokens && !force) return serverTokens;
          try {
            serverTokens = await listParentPortalTokens(uid, { activeOnly: true });
            serverTokensFailed = false;
          } catch {
            // A failed read is NOT "no tokens": the archived sweep must
            // not mark a student clean on it (retry next pass).
            serverTokensFailed = true;
            serverTokens = [];
          }
          return serverTokens;
        };
        const {
          students: s,
          groups: g,
          lessons: l,
          groupWeeklySessions: ws,
          payments: p,
          certificates: certs,
          getFullLessonsSnapshot: getFull
        } = dataRef.current;
        // BUG-16/R4: attendance (and last-5 / open-homework) must be counted
        // from the FULL lessons history, not the 60-day RAM window in `lessons`
        // — otherwise the counts shrink as completed+paid lessons age out of
        // RAM. getFullLessonsSnapshot() reads fullLessonsRef (dl_lessons mirror).
        const fullLessons = getFull ? getFull() : (l || []);
        const groupsById = new Map((g || []).map((gr) => [gr.id, gr]));
        // Team30 #17: prune the published-hash map to students who
        // still exist (deleted/archived entries grew it forever on a
        // full localStorage) and persist ONCE per pass, not per
        // publish. hashesDirty is flushed at the end of the pass.
        let hashesDirty = false;
        const rosterIds = new Set((s || []).map((st) => st?.id).filter(Boolean));
        for (const id of [...publishedHashesRef.current.keys()]) {
          if (!rosterIds.has(id)) {
            publishedHashesRef.current.delete(id);
            verifiedSnapshotRef.current.delete(id);
            hashesDirty = true;
          }
        }
        const persistHashesOnce = () => {
          if (!hashesDirty) return;
          hashesDirty = false;
          safeLocalStorageSetItem(
            PARENT_PORTAL_PUBLISHED_HASHES_KEY,
            JSON.stringify(Object.fromEntries(publishedHashesRef.current))
          );
        };
        // P7 (fifth-pass review 2026-12-07): mirrors are prefetched PER
        // STUDENT inside the loop below (loadStudentSnapshotMirrors,
        // <=20 reads each) — NOT one shared prefetch for the whole pass.
        // The old shared prefetch (one global 60-read cap) covered only
        // the newest ~30 lessons across all groups, so a student's older
        // recordings resolved to Grain URLs here but to mirror URLs in
        // the one-shot publish, and the content-hash dedupe flip-flopped,
        // rewriting the snapshot on every alternation. Per-student
        // prefetch is the same read set the one-shot publish uses, so
        // both paths build identical recording URL sets and the hash
        // finally agrees. A failed prefetch degrades to "no mirrors" for
        // that student — the snapshot still publishes with Grain URLs,
        // and the dedupe below skips students whose snapshot did not
        // change, so a pass with no new mirrors writes nothing.
        // M29 (2026-12-06): the auto-pass used to build snapshots with
        // the mirrors but WITHOUT the mirror settings — so
        // dailymotionEmbedUrl was always '' and `url` resolved via the
        // 'dailymotion' default even when Settings says 'youtube'. The
        // auto- and manual-published snapshots then disagreed and the
        // content-hash dedupe flip-flopped, re-writing on every
        // alternating publish. Load the settings once per pass (same
        // call the one-shot publisher makes) and pass both through.
        // S4 (sixth-pass 2026-12-07): the fallback default is YouTube
        // (Server 1), not Dailymotion (account-blocked since 2026-12-05).
        let mirrorPrimaryProvider: 'youtube' | 'dailymotion' = 'youtube';
        let dailymotionPlayerId: string | undefined;
        try {
          const settings = await loadMirrorProvider();
          mirrorPrimaryProvider = resolveMirrorPrimaryProvider(settings.provider);
          dailymotionPlayerId = settings.dailymotionPlayerId || undefined;
        } catch {
          mirrorPrimaryProvider = 'youtube';
          dailymotionPlayerId = undefined;
        }
        let anyFailed = false;
        // Earliest per-student cooldown expiry seen in this pass — a
        // cooldown-skipped student arms the retry at their own expiry,
        // a freshly failed student at now + 60s (F-P2-5).
        let earliestRetryAt = 0;
        const noteRetryAt = (at: number) => {
          if (!at) return;
          if (!earliestRetryAt || at < earliestRetryAt) earliestRetryAt = at;
        };
        // Hang hunt 2026-12-24 (team 3) + home long-task fix
        // 2026-12-23: pass-level facts computed ONCE, lazily on the
        // first student who actually builds — dues for the whole
        // roster (the builder used to recompute them per student
        // behind a fresh [student] array that defeated the identity
        // cache; stable identity also hits the shared
        // BottomNav/Finance cache) and the discovered-recordings
        // list (re-normalized per build before). A failure leaves
        // the field undefined and the builder computes it per
        // student exactly as before. The mirror cache is shared
        // across the pass: group members share lesson grain ids.
        // Bundle D: paymentUtils/grainService/publisher stay
        // dynamic imports, so getPrecomputed is async.
        let publisherMod: typeof import('../services/parentPortalSnapshotPublisher') | undefined;
        let precomputed: PortalSnapshotPrecomputed | null = null;
        const getPrecomputed = async (): Promise<PortalSnapshotPrecomputed> => {
          if (precomputed) return precomputed;
          precomputed = {};
          try {
            const { calculateDuePaymentCycles } = await import('../utils/paymentUtils');
            precomputed.dueCycles = calculateDuePaymentCycles(
              s || [],
              g || [],
              fullLessons || [],
              p || []
            );
          } catch {
            precomputed.dueCycles = undefined;
          }
          try {
            const { loadDiscoveredGrainRecordings } = await import('../services/grainService');
            precomputed.discoveredRecordings =
              loadDiscoveredGrainRecordings({ includeRemoved: true });
          } catch {
            precomputed.discoveredRecordings = undefined;
          }
          return precomputed;
        };
        const sharedMirrorCache = new Map<string, RecordingMirror | null>();
        let lastYieldAt = performance.now();
        for (const student of s || []) {
          // Perf 2026-12-22 + hang hunt 2026-12-24: building+hashing
          // a snapshot per tokened student is synchronous CPU. Yield
          // a frame whenever ~12ms of pass work has accumulated
          // (skipped/archived students cost ~nothing and no longer
          // pay a timer each), so taps/scroll/paint interleave with
          // the pass instead of queueing behind 71 back-to-back tasks.
          if (performance.now() - lastYieldAt > 12) {
            await yieldToFrame();
            lastYieldAt = performance.now();
          }
          // Team30 #13: one student's build/mirror/publish error must
          // not abort the whole pass for every later student.
          try {
          if (cancelled) { persistHashesOnce(); return; }
          if (!student?.id) continue;
          // Review22 P1: DELETED students take the same revoke path
          // as archived — a cascade-deleted student (status was left
          // 'active') used to keep publishing with a live link.
          // Round-6: legacy archived:true (status left 'active') is
          // archived too — Boody/sibling logic already treated it so,
          // but this sweep published its snapshot and kept the link live.
          if (isPortalStudentGoneRecord(student)) { // R38 variant deleted/archived spellings
            // Review #26 (2026-12-06): an archived student does not exist
            // right now — their portal link must be revoked (the server
            // 404s the token), not left live with frozen data. The archive
            // action itself revokes first; this sweep heals archives made
            // while offline and students archived before the fix shipped.
            // Review20 army18: NOT gated on the local token map any more
            // — on a new/cleared device the map is empty while the server
            // link is still live, and the old gate skipped the sweep
            // forever. Server docs decide; confirmed-clean ids are
            // remembered so this costs no query on later passes.
            // Round-3: a confirmed-clean mark is stale when a NEW link
            // was created after a restore and the student re-archived
            // with no publish pass in between (the active sighting that
            // clears the mark never happened) — a local token entry
            // proves a link exists again, so sweep instead of skipping
            // and leaving that new link live for an archived student.
            // Team30 #15: expired clean mark re-verifies on this pass.
            const cleanAt = archivedCleanRef.current.get(student.id) || 0;
            if (cleanAt && Date.now() - cleanAt > 30 * 60 * 1000) {
              archivedCleanRef.current.delete(student.id);
            }
            if (archivedCleanRef.current.has(student.id) && getLocalParentPortalToken(student.id)) {
              archivedCleanRef.current.delete(student.id);
            }
            if (!archivedCleanRef.current.has(student.id)) {
              let clean = false;
              if (getLocalParentPortalToken(student.id)) {
                clean = await revokePortalAccessForArchivedStudent(student.id, uid);
              } else {
                const docs = await loadServerTokens();
                if (serverTokensFailed) {
                  // Unreadable server list is not "clean": retry.
                  anyFailed = true;
                  noteRetryAt(Date.now() + 60 * 1000);
                  continue;
                }
                const live = docs.some(
                  (d) => d && !isRevokedPortalTokenDoc(d) && getFamilyStudentIds(d).includes(student.id)
                );
                if (!live) {
                  // Review22 P2: no live token does not mean no
                  // snapshot — a failed snapshot delete during the
                  // original revoke left the frozen snapshot behind.
                  // Delete it BEFORE marking clean; failure retries.
                  clean = await deleteParentPortalSnapshot(student.id);
                } else {
                  clean = await revokePortalAccessForArchivedStudent(student.id, uid);
                }
              }
              if (clean) {
                archivedCleanRef.current.set(student.id, Date.now());
                if (publishedHashesRef.current.delete(student.id)) hashesDirty = true;
                verifiedSnapshotRef.current.delete(student.id);
              } else {
                // Review22 P2: failed revoke/snapshot-delete arms
                // the retry chain instead of waiting for the next
                // unrelated save/cancel.
                anyFailed = true;
                noteRetryAt(Date.now() + 60 * 1000);
              }
            }
            continue;
          }
          archivedCleanRef.current.delete(student.id);
          let token = getLocalParentPortalToken(student.id);
          if (!token) {
            const docs = await loadServerTokens();
            // Review20 army18: duplicate active docs — pick the same
            // one create/reuse picks (family first, newest), not the
            // first in Firestore return order.
            const pick = pickReusableParentPortalToken(docs, student.id);
            if (pick && isValidParentPortalTokenFormat(pick.reuse.token)) {
              token = pick.reuse.token;
              setLocalParentPortalToken(student.id, token);
            }
          }
          if (!token) continue; // genuinely no portal link yet
          // Team30 #12: when server docs are already loaded this
          // pass, never publish under a local token they show dead/
          // removed — evict it and use the live pick, or skip with
          // no retry (the entry is gone, retrying cannot heal it).
          if (serverTokens && !serverTokensFailed) {
            const liveDoc = serverTokens.find(
              (d) => d && !isRevokedPortalTokenDoc(d) && d.token === token && getFamilyStudentIds(d).includes(student.id)
            );
            if (!liveDoc) {
              removeLocalParentPortalToken(student.id);
              const pick = pickReusableParentPortalToken(serverTokens, student.id);
              if (!pick) continue;
              token = pick.reuse.token;
              setLocalParentPortalToken(student.id, token);
            }
          }
          const retryAt = retryAfterRef.current.get(student.id) || 0;
          if (Date.now() < retryAt) {
            // Still inside the cooldown: skip the publish, but ARM a
            // retry at the cooldown expiry (F-P2-5) — without this the
            // student stayed unpublished until the next save/cancel.
            noteRetryAt(retryAt);
            continue;
          }
          // P7: per-student mirror prefetch (see above) — placed AFTER
          // the token/cooldown skips so a skipped student costs no
          // reads, and BEFORE the snapshot build so the hash is computed
          // on the same mirror-resolved URLs the one-shot publish uses.
          if (!publisherMod) {
            publisherMod = await import('../services/parentPortalSnapshotPublisher');
            await publisherMod.preloadParentPortalPublisherModules().catch(() => undefined);
          }
          const { buildParentPortalSnapshotForStudent, loadStudentSnapshotMirrors } = publisherMod;
          const recordingMirrors = await loadStudentSnapshotMirrors(student, fullLessons || [], sharedMirrorCache);
          const snapshot = buildParentPortalSnapshotForStudent(
            student,
            groupsById.get(student.groupId),
            fullLessons,
            g || [],
            ws || [],
            p || [],
            recordingMirrors,
            mirrorPrimaryProvider,
            dailymotionPlayerId,
            // A2 (sixth-pass 2026-12-07): earned certificates ride the
            // snapshot — the builder filters to this student.
            certs || [],
            await getPrecomputed()
          );
          snapshot.ownerUid = uid;
          // Stamp BEFORE hashing: the hash includes portalToken, so a
          // regenerated/merged token changes the hash and the dedupe can
          // never skip re-stamping the snapshot doc (it kept the revoked
          // token, which the rules bind the snapshot to).
          snapshot.portalToken = token;
          const hash = hashParentPortalSnapshot(snapshot);
          if (publishedHashesRef.current.get(student.id) === hash) {
            // Team30 #16: unchanged content, but the snapshot doc may
            // have been deleted server-side — the persisted hash then
            // skipped re-creating it forever (empty portal). Verify
            // existence at most once per student per 6h.
            const verifiedAt = verifiedSnapshotRef.current.get(student.id) || 0;
            if (Date.now() - verifiedAt < 6 * 60 * 60 * 1000) continue;
            let exists = true;
            try {
              exists = await parentPortalSnapshotExists(student.id);
            } catch {
              continue; // unreadable is not missing — next pass retries
            }
            if (exists) {
              verifiedSnapshotRef.current.set(student.id, Date.now());
              continue;
            }
            // Missing: fall through and re-publish the same content.
          }
          // Team30 #3: re-read CURRENT student state immediately
          // before writing — archiving/deleting mid-pass (revoke +
          // snapshot delete) must not be followed by this stale pass
          // re-creating the snapshot.
          const currentStudent = (dataRef.current.students || []).find(
            (st) => st?.id === student.id
          );
          if (!currentStudent || isPortalStudentGoneRecord(currentStudent)) { // R38
            continue;
          }
          const currentLocalToken = getLocalParentPortalToken(student.id);
          if (currentLocalToken && currentLocalToken !== token) continue;
          const ok = await publishParentPortalSnapshot(snapshot, undefined, token);
          if (cancelled) { persistHashesOnce(); return; }
          if (ok) {
            publishedHashesRef.current.set(student.id, hash);
            hashesDirty = true;
            verifiedSnapshotRef.current.set(student.id, Date.now());
            retryAfterRef.current.delete(student.id);
          } else {
            // Team30 #12: validate the token against FRESH server
            // docs before arming a retry — a revoked/removed token
            // retries every 60s forever and is never evicted.
            let tokenDead = false;
            try {
              const freshDocs = await loadServerTokens(true);
              if (!serverTokensFailed) {
                tokenDead = !freshDocs.some(
                  (d) => d && !isRevokedPortalTokenDoc(d) && d.token === token && getFamilyStudentIds(d).includes(student.id)
                );
              }
            } catch {
              tokenDead = false;
            }
            if (tokenDead) {
              if (getLocalParentPortalToken(student.id) === token) {
                removeLocalParentPortalToken(student.id);
              }
              retryAfterRef.current.delete(student.id);
              continue;
            }
            // Keep dirty; retry once after a 60s cooldown.
            anyFailed = true;
            const failRetryAt = Date.now() + 60 * 1000;
            retryAfterRef.current.set(student.id, failRetryAt);
            noteRetryAt(failRetryAt);
          }
          } catch (err) {
            // Team30 #13: mark this student failed, keep going.
            console.warn('Parent portal: publish pass student failed:', student?.id, err);
            anyFailed = true;
            if (student?.id) {
              const failRetryAt = Date.now() + 60 * 1000;
              retryAfterRef.current.set(student.id, failRetryAt);
              noteRetryAt(failRetryAt);
            }
          }
        }
        persistHashesOnce();
        if ((anyFailed || earliestRetryAt > 0) && !cancelled) {
          scheduleRetry(Math.max(0, earliestRetryAt - Date.now()));
        }
        // Nothing left to retry (e.g. a debounced pass healed the failed
        // student) — drop a stale retry timer instead of running a
        // no-op pass when it fires. Round-4: an archived-sweep failure
        // arms earliestRetryAt WITHOUT a retryAfter entry, so the old
        // size-only check cleared the retry it had just scheduled and
        // the archived link stayed live until the next save/cancel.
        if (!anyFailed && earliestRetryAt === 0 && retryAfterRef.current.size === 0) clearRetryTimer();
      } finally {
        passActive = false;
        // Team30 #14: a queued follow-up (incl. the unmount flush)
        // runs BEFORE cancelling — the old order cleared passQueued
        // on cancelAfterPass and the flushed publish never ran.
        if (passQueued && !cancelled) {
          passQueued = false;
          void runPublishPass();
        } else if (cancelAfterPass) {
          cancelled = true;
        }
      }
    };

    // Debounced event pass. A new event only (re)arms THIS timer — it
    // must NEVER clear a pending retry (F-P2-5): the retry has its own
    // timer below, and clearing it silently lost the retry.
    const schedulePass = (delayMs: number) => {
      clearPassTimer();
      passTimer = setTimeout(() => {
        passTimer = null;
        void runPublishPass(true);
      }, delayMs);
    };

    // One-shot retry pass, on its own timer so event passes cannot
    // cancel it.
    const scheduleRetry = (delayMs: number) => {
      clearRetryTimer();
      retryTimer = setTimeout(() => {
        retryTimer = null;
        void runPublishPass(true);
      }, Math.max(0, delayMs));
    };

    // Best-effort flush of a pending pass (F-P2-5): a save followed by
    // closing the app within the 5s debounce used to lose the publish
    // entirely. The pass is started now and runs to completion — when
    // called from unmount, the `cancelled` flag flips only once it
    // settles, so the flush is not aborted by its own unmount. The
    // pagehide path passes false: the page may come back from the
    // back/forward cache, and the hook must keep publishing afterwards.
    // Returns true when a pass was started.
    const flushPendingPass = (markCancelAfterPass: boolean): boolean => {
      if (!passTimer && !retryTimer && !idleWake) return false;
      clearPassTimer();
      clearRetryTimer();
      if (markCancelAfterPass) cancelAfterPass = true;
      if (idleWake) {
        // Pass already started and is only waiting for idle: wake it
        // instead of starting a second (queued) pass.
        const wake = idleWake;
        idleWake = null;
        wake();
      } else {
        void runPublishPass();
      }
      return true;
    };

    // Lesson saved or cancelled → debounced publish pass. Nothing else
    // triggers a pass: no mount publish, no interval, no data-change watch.
    const onRepublishRequested = () => {
      schedulePass(5000);
    };
    // Tab/app closing while a pass is pending → flush it (best effort:
    // the Firestore writes race the unload, but starting them beats
    // dropping the publish outright). No cancel-after-pass: the page may
    // be restored from the back/forward cache and must keep publishing.
    const onPageHide = () => {
      flushPendingPass(false);
    };
    window.addEventListener(PORTAL_REPUBLISH_EVENT, onRepublishRequested);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener(PORTAL_REPUBLISH_EVENT, onRepublishRequested);
      window.removeEventListener('pagehide', onPageHide);
      if (!flushPendingPass(true) && passActive) {
        // No timer was pending, but a pass is mid-flight — let it finish
        // instead of aborting it; `cancelled` flips once it settles.
        cancelAfterPass = true;
      } else if (!passTimer && !retryTimer && !passActive) {
        cancelled = true;
      }
    };
    // Subscribe once: data is read from dataRef at pass time, so the effect
    // must NOT re-run (and re-subscribe) on data changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
