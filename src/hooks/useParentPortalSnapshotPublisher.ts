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
 * - D16 dirty tracking: callers that know what changed name the
 *   student/group/lesson in the event detail and the pass rebuilds
 *   ONLY those students (previously every save rebuilt all ~71
 *   snapshots + mirror reads and hash-skipped the writes). Retries
 *   likewise re-run only the failed/cooldown students. An unscoped
 *   request still runs the full pass (archived sweep + token heal).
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
import {
  auth,
  isFirestoreWriteQuotaExhaustedToday
} from '../shared/firebaseCloudSync';
import {
  deleteParentPortalSnapshot,
  getLocalParentPortalToken,
  hashParentPortalSnapshot,
  listParentPortalTokens,
  publishParentPortalSnapshot,
  revokePortalAccessForArchivedStudent,
  setLocalParentPortalToken
} from '../shared/parentPortalService';
import {
  getFamilyStudentIds,
  isValidParentPortalTokenFormat,
  pickReusableParentPortalToken,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import {
  PORTAL_REPUBLISH_EVENT,
  hasPortalRepublishScope,
  resolvePortalDirtyStudentIds,
  type PortalRepublishDetail
} from '../shared/portalPublishEvents';
import {
  buildParentPortalSnapshotForStudent,
  loadStudentSnapshotMirrors,
  type ParentPortalSnapshotPrecomputed
} from '../services/parentPortalSnapshotPublisher';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { loadDiscoveredGrainRecordings } from '../services/grainService';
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

export function useParentPortalSnapshotPublisher(): void {
  const { students, groups, lessons, groupWeeklySessions, payments, certificates, getFullLessonsSnapshot } = useApp();
  const publishedHashesRef = useRef<Map<string, string>>(new Map());
  const retryAfterRef = useRef<Map<string, number>>(new Map());
  // Review20 army18: archived students CONFIRMED clean on the server
  // (no live token doc) — the sweep no longer gates on the local map,
  // and this set keeps it from re-querying for them on every pass.
  // Cleared when the student is seen active again (restore+re-archive).
  const archivedCleanRef = useRef<Set<string>>(new Set());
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
    let cancelAfterPass = false;
    // Hang fix (2026-12-24): a debounced/retry pass that fired its
    // timer waits for an idle slot before doing synchronous snapshot
    // builds, so it never lands on a tap. idleWake ends that wait
    // immediately — flushPendingPass (pagehide/unmount) calls it so
    // the pending publish is woken, never lost or duplicated.
    let idleWake: (() => void) | null = null;
    // D16: minimal dirty tracking. Pending republish details (scoped
    // saves name their student/group/lesson) plus the retry set
    // (students whose publish failed / is in cooldown). A pass
    // rebuilds ONLY the union of the two; an unscoped request
    // (pendingAll / retryAll) keeps the old full pass. Details are
    // resolved against the data at pass time, not event time, so a
    // group membership change inside the debounce window is honoured.
    let pendingDetails: PortalRepublishDetail[] = [];
    let pendingAll = false;
    let hasPending = false;
    let retryStudentIds = new Set<string>();
    let retryAll = false;
    const addPendingDetail = (detail?: PortalRepublishDetail | null) => {
      hasPending = true;
      if (hasPortalRepublishScope(detail)) pendingDetails.push(detail as PortalRepublishDetail);
      else pendingAll = true;
    };
    // Consume pending + retry into this pass's scope: null = full
    // pass, otherwise exactly these student ids.
    const takeScope = (): Set<string> | null => {
      let scope: Set<string> | null;
      if (pendingAll || retryAll) {
        scope = null;
      } else {
        scope = new Set(retryStudentIds);
        const { students: s, lessons: l, getFullLessonsSnapshot: getFull } = dataRef.current;
        const fullLessons = getFull ? getFull() : (l || []);
        for (const detail of pendingDetails) {
          const resolved = resolvePortalDirtyStudentIds(detail, s || [], fullLessons || []);
          if (!resolved) { scope = null; break; }
          resolved.forEach((id) => scope!.add(id));
        }
      }
      pendingDetails = [];
      pendingAll = false;
      hasPending = false;
      retryStudentIds = new Set();
      retryAll = false;
      return scope;
    };
    const restoreScopeForRetry = (scope: Set<string> | null) => {
      if (scope === null) retryAll = true;
      else scope.forEach((id) => retryStudentIds.add(id));
    };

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

    const runPublishPass = async (idleFirst = false) => {
      if (cancelled) return;
      // S8-16: one pass at a time — schedulePass / retry / flush used to
      // start parallel passes over the same students. A request during
      // a pass stays pending (hasPending) and queues exactly one
      // follow-up pass with its own scope.
      if (passActive) return;
      passActive = true;
      if (idleFirst) {
        // Background pass: start in an idle slot (2s cap so it can
        // never starve; setTimeout fallback where rIC is missing).
        // Scope is taken AFTER the wait, so requests landing during
        // it join this pass. Flush wakes us via idleWake.
        await new Promise<void>((resolve) => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            if (idleWake === finish) idleWake = null;
            resolve();
          };
          idleWake = finish;
          const ric = (window as any).requestIdleCallback;
          if (typeof ric === 'function') ric.call(window, finish, { timeout: 2000 });
          else setTimeout(finish, 0);
        });
        if (cancelled) {
          passActive = false;
          return;
        }
      }
      // D16: this pass's dirty scope (null = full pass).
      const scope = takeScope();
      try {
        if (scope && scope.size === 0) return; // nothing actually dirty
        const uid = auth?.currentUser?.uid || '';
        if (!uid) {
          // Keep the scope for the next trigger instead of dropping it.
          restoreScopeForRetry(scope);
          return;
        }
        // Portal auto-update (2026-12-04): a change that lands inside the
        // 45s quota cooldown must not sit unpublished until the next user
        // action — arm one retry past the cooldown (60s > 45s) instead of
        // dropping the pass silently. The retry re-checks the quota, so a
        // still-exhausted quota simply waits for the next trigger.
        if (isFirestoreWriteQuotaExhaustedToday()) {
          restoreScopeForRetry(scope);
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
        const loadServerTokens = async (): Promise<ParentPortalTokenDoc[]> => {
          if (serverTokens) return serverTokens;
          try {
            serverTokens = await listParentPortalTokens(uid);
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
        // Hang fix (2026-12-24): dues + discovered recordings ONCE
        // per pass (lazily, only when a student actually builds —
        // an all-skipped pass pays nothing), shared mirror cache
        // across the pass (siblings share recording ids), and a
        // frame-yield budget so back-to-back synchronous builds
        // cannot freeze taps. A dues failure leaves the field unset
        // and the builder's own per-student try/catch degrades as
        // before; it must never abort the whole pass.
        let precomputed: ParentPortalSnapshotPrecomputed | null = null;
        const getPrecomputed = (): ParentPortalSnapshotPrecomputed => {
          if (!precomputed) {
            let dueCycles: ParentPortalSnapshotPrecomputed['dueCycles'];
            try {
              dueCycles = calculateDuePaymentCycles(
              s || [],
                g || [],
                fullLessons || [],
                p || []
              );
            } catch {
              dueCycles = undefined;
            }
            let discoveredRecordings: ParentPortalSnapshotPrecomputed['discoveredRecordings'];
            try {
              discoveredRecordings = loadDiscoveredGrainRecordings({ includeRemoved: true });
            } catch {
              discoveredRecordings = [];
            }
            precomputed = { dueCycles, discoveredRecordings };
          }
          return precomputed;
        };
        const sharedMirrorCache = new Map<string, RecordingMirror | null>();
        let lastYieldAt = performance.now();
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
        for (const student of s || []) {
          if (cancelled) return;
          if (!student?.id) continue;
          // D16: scoped pass — rebuild only dirty students. Everyone
          // else costs no snapshot build and no mirror reads.
          if (scope && !scope.has(student.id)) continue;
          // Review22 P1: DELETED students take the same revoke path
          // as archived — a cascade-deleted student (status was left
          // 'active') used to keep publishing with a live link.
          if (student.deleted || student.status === 'archived') {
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
            // D16: a scoped pass naming this archived student (archive/
            // delete trigger or its retry) re-verifies instead of
            // trusting the clean cache — scoped passes may not have
            // visited the student while they were briefly restored,
            // which is what used to clear the cache entry.
            if (!archivedCleanRef.current.has(student.id) || (scope && scope.has(student.id))) {
              let clean = false;
              if (getLocalParentPortalToken(student.id)) {
                clean = await revokePortalAccessForArchivedStudent(student.id, uid);
              } else {
                const docs = await loadServerTokens();
                if (serverTokensFailed) {
                  // Unreadable server list is not "clean": retry.
                  anyFailed = true;
                  retryStudentIds.add(student.id);
                  noteRetryAt(Date.now() + 60 * 1000);
                  continue;
                }
                const live = docs.some(
                  (d) => d && !d.revoked && getFamilyStudentIds(d).includes(student.id)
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
                archivedCleanRef.current.add(student.id);
              } else {
                // Review22 P2: failed revoke/snapshot-delete arms
                // the retry chain instead of waiting for the next
                // unrelated save/cancel.
                anyFailed = true;
                retryStudentIds.add(student.id);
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
          const retryAt = retryAfterRef.current.get(student.id) || 0;
          if (Date.now() < retryAt) {
            // Still inside the cooldown: skip the publish, but ARM a
            // retry at the cooldown expiry (F-P2-5) — without this the
            // student stayed unpublished until the next save/cancel.
            retryStudentIds.add(student.id);
            noteRetryAt(retryAt);
            continue;
          }
          // Yield a frame when synchronous builds have held the main
          // thread past the budget (hash-unchanged students never
          // await, so a full pass used to run as one long task).
          // Placed AFTER the scope/archived-revoke/token/cooldown
          // skips (cross-review 2026-12-24): a pagehide flush must
          // reach an archived student's revoke synchronously, not
          // behind a frame yield rAF can no longer service. The
          // 50ms timer cap keeps a hidden page from stalling.
          if (performance.now() - lastYieldAt > 12) {
            await new Promise<void>((resolve) => {
              let done = false;
              const finish = () => {
                if (!done) {
                  done = true;
                  resolve();
                }
              };
              if (typeof requestAnimationFrame === 'function') requestAnimationFrame(finish);
              setTimeout(finish, 50);
            });
            lastYieldAt = performance.now();
            if (cancelled) return;
          }
          // P7: per-student mirror prefetch (see above) — placed AFTER
          // the token/cooldown skips so a skipped student costs no
          // reads, and BEFORE the snapshot build so the hash is computed
          // on the same mirror-resolved URLs the one-shot publish uses.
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
            getPrecomputed()
          );
          snapshot.ownerUid = uid;
          // Stamp BEFORE hashing: the hash includes portalToken, so a
          // regenerated/merged token changes the hash and the dedupe can
          // never skip re-stamping the snapshot doc (it kept the revoked
          // token, which the rules bind the snapshot to).
          snapshot.portalToken = token;
          const hash = hashParentPortalSnapshot(snapshot);
          if (publishedHashesRef.current.get(student.id) === hash) continue; // unchanged
          const ok = await publishParentPortalSnapshot(snapshot, undefined, token);
          if (cancelled) return;
          if (ok) {
            publishedHashesRef.current.set(student.id, hash);
            // F33: persist on each successful publish (quota-safe writer,
            // same one the token map uses) so the dedupe survives a reload.
            safeLocalStorageSetItem(
              PARENT_PORTAL_PUBLISHED_HASHES_KEY,
              JSON.stringify(Object.fromEntries(publishedHashesRef.current))
            );
            retryAfterRef.current.delete(student.id);
          } else {
            // Keep dirty; retry once after a 60s cooldown (one-shot timer,
            // not an interval — the retry chain only lives while something
            // is still dirty).
            anyFailed = true;
            retryStudentIds.add(student.id);
            const failRetryAt = Date.now() + 60 * 1000;
            retryAfterRef.current.set(student.id, failRetryAt);
            noteRetryAt(failRetryAt);
          }
        }
        if ((anyFailed || earliestRetryAt > 0) && !cancelled) {
          scheduleRetry(Math.max(0, earliestRetryAt - Date.now()));
        }
        // Nothing left to retry (e.g. a debounced pass healed the failed
        // student) — drop a stale retry timer instead of running a
        // no-op pass when it fires. D16: the retry SCOPE decides, not
        // retryAfterRef — an archived-revoke failure has no cooldown
        // entry but must keep its retry.
        if (retryStudentIds.size === 0 && !retryAll) clearRetryTimer();
      } finally {
        passActive = false;
        if (cancelAfterPass) {
          cancelled = true;
        } else if (hasPending && !cancelled) {
          // A request landed during the pass — one follow-up pass
          // with exactly its scope.
          void runPublishPass();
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
      // A pass already waiting for idle is woken now (pagehide must
      // not wait for idle); starting a second one would be dropped
      // by the passActive guard and lose the publish.
      if (idleWake) {
        idleWake();
        return true;
      }
      void runPublishPass();
      return true;
    };

    // Lesson saved or cancelled → debounced publish pass. Nothing else
    // triggers a pass: no mount publish, no interval, no data-change watch.
    const onRepublishRequested = (event: Event) => {
      // D16: carry the caller's dirty scope (if any) into the pass.
      addPendingDetail((event as CustomEvent<PortalRepublishDetail>).detail);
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
