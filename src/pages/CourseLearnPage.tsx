/**
 * Course "Learn" page inside the parent portal (Phase 1 of the Herr
 * Abdul-rahman course integration).
 *
 * The course itself lives in src/course/ (worker W1) and is loaded lazily
 * only after the portal has resolved the child's identity from the server
 * (POST /api/parent/course-identity, worker W3). No guest access: without
 * an identity the course never mounts.
 *
 * Host contract (W1): before the lazy import is first triggered, the host
 * object window.__ER4_COURSE must be set synchronously:
 *   { studentId, studentName?, hideIdentityUi: true,
 *     theme: { accent, lang }, initialLesson?, b1b2Open: boolean }
 * The course reads it at mount. Phase 1 leaves audioBase unset (the
 * course keeps its current audio host). B1/B2 stay closed by default and
 * open per student only when the teacher unlocked them via the MCP
 * `open_level_for_student` command (courseLevelUnlocks store).
 *
 * Deep links: #/parent/<token>/learn?lesson=l351 opens that lesson. The
 * lesson is read from the hash on mount and re-read on every hashchange
 * while mounted; a change remounts the course with the new lesson.
 */
import React, { Suspense, useEffect, useRef, useState } from 'react';
import { fetchHomeworkApi } from '../shared/firebaseCloudSync';
import { extractParentPortalLearnLesson } from '../shared/parentPortalToken';
import { getOpenCourseLevelsForStudent } from '../shared/courseLevelUnlocks';

// The lazy import must resolve to W1's src/course/CourseApp (default
// export). It is only ever rendered after window.__ER4_COURSE is set, so
// the course mounts with its host identity already in place.
const CourseAppLazy = React.lazy(() => import('../course/CourseApp'));

export type CourseLearnLang = 'ar' | 'de' | 'en';

export interface CourseLearnPageProps {
  token: string;
  studentId: string | null;
  lang: CourseLearnLang;
  accentHex: string;
  initialLesson: string | null;
}

/** Identity the server returns for POST /api/parent/course-identity. */
export interface CourseIdentity {
  studentId: string;
  studentName?: string;
  grade?: string | null;
  level?: string | null;
  /**
   * Per-student B1/B2 unlocks from the snapshot (W5). Present on
   * snapshots published after the unlock-sync change; absent on older
   * snapshots, where the gate falls back to the local unlock store.
   */
  openCourseLevels?: ('B1' | 'B2')[];
}

/** Error thrown by fetchCourseIdentity; `status` is the HTTP status. */
export class CourseIdentityError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'CourseIdentityError';
    this.status = status;
  }
}

type IdentityFetchFn = (
  path: string,
  init?: RequestInit
) => Promise<Response>;

/**
 * Resolve the course identity for a portal token (+ the picked child on a
 * family token). Throws CourseIdentityError — status 404 means the link
 * is unknown/revoked ("link not found"). `fetchFn` is injectable for
 * tests; production uses the portal's bounded API fetch.
 */
export async function fetchCourseIdentity(
  token: string,
  studentId: string | null,
  fetchFn: IdentityFetchFn = fetchHomeworkApi
): Promise<CourseIdentity> {
  const res = await fetchFn('/api/parent/course-identity', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      studentId ? { token, studentId } : { token }
    )
  });
  if (res.status === 404) {
    throw new CourseIdentityError(404, 'not_found');
  }
  if (!res.ok) {
    throw new CourseIdentityError(res.status, `request_failed_${res.status}`);
  }
  const data = (await res.json()) as Partial<CourseIdentity> | null;
  if (!data || typeof data.studentId !== 'string' || !data.studentId) {
    throw new CourseIdentityError(res.status, 'bad_identity');
  }
  return data as CourseIdentity;
}

/** Host object the course reads at mount (W1 contract, §3.1 / ER4). */
export interface CourseHostConfig {
  studentId: string;
  studentName?: string;
  hideIdentityUi: true;
  hideBrandBar?: boolean;
  hideMenu?: boolean;
  audioBase?: string;
  theme?: { accent?: string; lang?: 'ar' | 'de' | 'en' };
  initialLesson?: string;
  b1b2Open: boolean;
}

/**
 * MCP wiring (W4 + W5): the B1/B2 gate for one student.
 *
 * Phase 1 left B1/B2 closed for everyone. The MCP
 * `open_level_for_student` command records per-student unlocks in the
 * courseLevelUnlocks store — the gate ALSO consults that store, so a
 * student the teacher unlocked actually sees B1/B2. The global/host
 * gate stays as-is for everyone else, and the unlock is per-student:
 * opening a level for one child never opens it for another.
 *
 * W5: the local store lives on the TEACHER's device, but this page runs
 * in the PARENT's browser — a different device with different
 * localStorage. So the gate PREFERS the unlocks the server returns in
 * the course identity (`identityOpenLevels`, carried from the snapshot
 * the teacher app publishes): when the identity carries the field, it
 * is the answer — even when it is [] (an empty identity list means the
 * teacher has not unlocked anything for this child, and must win over
 * a stale same-device local entry). Only when the identity does NOT
 * carry the field (a snapshot published before the unlock-sync change)
 * does the gate fall back to the local store — the same-device case,
 * e.g. Abdo testing the portal on his own phone.
 *
 * NOTE: the course host contract carries a single boolean (b1b2Open),
 * so unlocking B1 alone also opens B2 in the course UI — per-level
 * granularity is not expressible through the current host flag.
 */
export function resolveCourseB1B2Open(
  studentId: string | null | undefined,
  globalOpen = false,
  identityOpenLevels?: Array<'B1' | 'B2'> | null
): boolean {
  if (globalOpen) return true;
  if (!studentId) return false;
  // Identity (snapshot) wins when the server carried it — including [].
  if (Array.isArray(identityOpenLevels)) return identityOpenLevels.length > 0;
  // Fallback: same-device local store (snapshot predates the field).
  return getOpenCourseLevelsForStudent(studentId).length > 0;
}

/**
 * Open course levels for one student: A1/A2 always, plus any per-student
 * B1/B2 unlocks (or all four when the global gate is open). The child
 * still self-selects their level among the open ones — this only widens
 * which levels are open for them. Same precedence as
 * resolveCourseB1B2Open: identity unlocks win when carried, local store
 * otherwise.
 */
export function resolveOpenCourseLevelsForStudent(
  studentId: string | null | undefined,
  globalOpen = false,
  identityOpenLevels?: Array<'B1' | 'B2'> | null
): Array<'A1' | 'A2' | 'B1' | 'B2'> {
  if (globalOpen) return ['A1', 'A2', 'B1', 'B2'];
  const unlocked = Array.isArray(identityOpenLevels)
    ? identityOpenLevels
    : getOpenCourseLevelsForStudent(studentId ?? '');
  const levels: Array<'A1' | 'A2' | 'B1' | 'B2'> = ['A1', 'A2'];
  if (unlocked.includes('B1')) levels.push('B1');
  if (unlocked.includes('B2')) levels.push('B2');
  return levels;
}

declare global {
  interface Window {
    __ER4_COURSE?: CourseHostConfig;
  }
}

const LEARN_T: Record<CourseLearnLang, Record<string, string>> = {
  ar: {
    loading: 'جارٍ تحميل صفحة التعلّم…',
    notFound: 'الرابط غير موجود أو تم إيقافه',
    notFoundHint: 'اطلب رابط جديد من المعلم',
    errorTitle: 'حصل خطأ',
    errorGeneric: 'تعذر تحميل صفحة التعلّم الآن — تحقق من الإنترنت ثم حاول مرة أخرى',
    retry: 'حاول مرة أخرى'
  },
  de: {
    loading: 'Lernseite wird geladen…',
    notFound: 'Der Link existiert nicht oder wurde deaktiviert',
    notFoundHint: 'Bitte frage den Lehrer nach einem neuen Link',
    errorTitle: 'Ein Fehler ist aufgetreten',
    errorGeneric:
      'Die Lernseite konnte nicht geladen werden — bitte Internet prüfen und erneut versuchen',
    retry: 'Erneut versuchen'
  },
  en: {
    loading: 'Loading the Learn page…',
    notFound: 'The link does not exist or was disabled',
    notFoundHint: 'Please ask the teacher for a new link',
    errorTitle: 'Something went wrong',
    errorGeneric:
      'The Learn page could not be loaded — please check your internet and try again',
    retry: 'Try again'
  }
};

type LearnStatus = 'loading' | 'ready' | 'not_found' | 'error';

export const CourseLearnPage: React.FC<CourseLearnPageProps> = ({
  token,
  studentId,
  lang,
  accentHex,
  initialLesson
}) => {
  const t = LEARN_T[lang];
  const [status, setStatus] = useState<LearnStatus>('loading');
  const [identity, setIdentity] = useState<CourseIdentity | null>(null);
  const [lesson, setLesson] = useState<string | null>(initialLesson);
  const [attempt, setAttempt] = useState(0);
  // The lesson the host object currently carries, so a hashchange can
  // update it synchronously before the remount re-reads it.
  const lessonRef = useRef<string | null>(initialLesson);
  const identityRef = useRef<CourseIdentity | null>(null);

  // Resolve the identity on mount and whenever the child (or a retry)
  // changes. The host object is set SYNCHRONOUSLY here, before the
  // 'ready' state lets the lazy course render for the first time.
  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setIdentity(null);
    identityRef.current = null;
    void fetchCourseIdentity(token, studentId)
      .then((id) => {
        if (cancelled) return;
        const host: CourseHostConfig = {
          studentId: id.studentId,
          studentName: id.studentName,
          hideIdentityUi: true,
          theme: { accent: accentHex, lang },
          initialLesson: lessonRef.current ?? undefined,
          // MCP wiring (W4 + W5): B1/B2 open when the teacher unlocked
          // them for THIS student. The identity carries the unlocks
          // from the snapshot (the parent's browser never shares the
          // teacher's localStorage); the gate falls back to the local
          // store only when the identity does not carry them.
          b1b2Open: resolveCourseB1B2Open(id.studentId, false, id.openCourseLevels)
        };
        window.__ER4_COURSE = host;
        identityRef.current = id;
        setIdentity(id);
        setStatus('ready');
      })
      .catch((err) => {
        if (cancelled) return;
        setStatus(
          err instanceof CourseIdentityError && err.status === 404
            ? 'not_found'
            : 'error'
        );
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, studentId, attempt]);

  // Deep link: re-read ?lesson= on every hashchange while mounted. The
  // host object is updated synchronously first, then the lesson state
  // changes and the course remounts (key) with the new lesson.
  useEffect(() => {
    const onHash = () => {
      const next = extractParentPortalLearnLesson(
        window.location.pathname,
        window.location.hash
      );
      if (next === lessonRef.current) return;
      lessonRef.current = next;
      const host = window.__ER4_COURSE;
      if (host) {
        window.__ER4_COURSE = {
          ...host,
          initialLesson: next ?? undefined
        };
      }
      setLesson(next);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  if (status === 'loading') {
    return (
      <div className="pp-center">
        <div className="pp-spinner" />
        <p>{t.loading}</p>
      </div>
    );
  }

  // 404 from course-identity: same "link not found" presentation as the
  // portal's own not-found state (pp-center, no course mounted).
  if (status === 'not_found') {
    return (
      <div className="pp-center">
        <h1>{t.notFound}</h1>
        <p>{t.notFoundHint}</p>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="pp-center">
        <h1>{t.errorTitle}</h1>
        <p>{t.errorGeneric}</p>
        <button
          type="button"
          className="pp-btn"
          onClick={() => setAttempt((a) => a + 1)}
        >
          {t.retry}
        </button>
      </div>
    );
  }

  if (!identity) return null;

  return (
    <Suspense
      fallback={
        <div className="pp-center">
          <div className="pp-spinner" />
          <p>{t.loading}</p>
        </div>
      }
    >
      <CourseAppLazy key={`${identity.studentId}:${lesson ?? ''}`} />
    </Suspense>
  );
};

export default CourseLearnPage;
