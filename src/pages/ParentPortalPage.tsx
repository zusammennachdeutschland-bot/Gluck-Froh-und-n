/**
 * Parent portal page — public, read-only.
 * Route: #/parent/<token> (token in the URL hash fragment, never in path/query).
 * Data comes ONLY from POST /api/parent/resolve (token in the JSON body).
 * The parent browser never reads Firestore directly.
 *
 * Redesign v4 (approved 2026-11-28): language picker first (ar/de/en,
 * remembered), professional compact layout, CSS-only animations, bottom bar
 * opening sub-pages under the same token (#/parent/<token>[/<page>]),
 * recordings of past lessons (video links only — never a live meeting
 * link), grades, academic level + skills, cycle position, homework
 * completion, last payment, what was taught. The DTO is fetched once per
 * token and shared across sub-pages; placeholder "no homework" rows are
 * filtered out here too, so a stale snapshot can never show them.
 *
 * Design tokens (approved preview, unslop direction: calm / exact / a little
 * warm — the teacher's notebook): warm paper ramp, 4px spacing scale,
 * weights 400/500 only, quiet colored status text (no pills), no emoji,
 * Latin fragments inside <bdi>, 32px green rule under the child's name,
 * 3px accent border-inline-start on the next-lessons card.
 *
 * Unslop pass 2026-11-28 (light slop / polish mode — direction kept, craft
 * tightened): one digit system (Western digits everywhere, dates use
 * numberingSystem 'latn'), no uppercase tracked labels, no trailing periods
 * on short interface strings, filled accent buttons use --pp-on-accent so
 * dark-mode contrast passes, level dot colors darkened to 4.5:1, trend bars
 * neutral except the latest (accent), radii/spacing on the 4px scale.
 * Bottom bar (user feedback 2026-11-28: "الشريط إللي تحت مش ثابت و مش
 * واضح"): position:fixed, pinned to the viewport bottom on every sub-page,
 * centered in the 640px column, content clearance calc(80px + safe-area)
 * so it never covers content; active tab unmistakable — accent text at
 * weight 600, stronger soft fill, 2px accent rule on top. Entrance fade
 * is opacity-only so the fixed bar never jumps on load (a transform on
 * the wrapping ancestor would re-parent it during the animation).
 * Direction — Product: a read-only page where a parent follows one child's
 * German lessons. Character: calm, exact, a little warm. World: the
 * teacher's notebook and the classroom — warm paper, green ink, a gold
 * crest. Moments: the teacher's crest in the header (real brand, gold
 * #D4AF37, untouched); the attendance ring and the level dot. Signature:
 * the 32px green rule under the child's name; status as quiet colored
 * text, never pills.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TeacherCrestLogo } from '../shared/components/TeacherCrestLogo';
import { fetchHomeworkApi, getVercelPublicDomain } from '../shared/firebaseCloudSync';
import {
  extractParentPortalSubPage,
  extractParentPortalTokenFromLocation,
  isPortalSnapshotStale,
  type ParentPortalSubPage
} from '../shared/parentPortalToken';
import { buildShortHomeworkShareUrl } from '../shared/homeworkStorageSync';
import { filterPortalHomeworkRows } from '../services/parentPortalSnapshotPublisher';
import type {
  ParentPortalDto,
  ParentPortalHomeworkDtoRow,
  ParentPortalRecordingEntry
} from '../shared/parentPortalTypes';

type PortalLang = 'ar' | 'de' | 'en';
type PortalState =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'no_snapshot' }
  | { kind: 'error'; message: string }
  | { kind: 'pick_child'; students: { studentId: string; name: string; groupName: string }[] }
  | { kind: 'ready'; dto: ParentPortalDto };

const LANG_STORAGE_KEY = 'parent-portal-lang';
const FAMILY_CHOICE_KEY = 'parent-portal-family-choice';
const TEACHER_WHATSAPP_URL = 'https://wa.me/201156435802';

const LEVEL_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: {
    excellent: 'ممتاز',
    very_good: 'جيد جداً',
    good: 'جيد',
    developing: 'يتطور',
    needs_support: 'يحتاج دعم'
  },
  de: {
    excellent: 'Ausgezeichnet',
    very_good: 'Sehr gut',
    good: 'Gut',
    developing: 'In Entwicklung',
    needs_support: 'Braucht Unterstützung'
  },
  en: {
    excellent: 'Excellent',
    very_good: 'Very good',
    good: 'Good',
    developing: 'Developing',
    needs_support: 'Needs support'
  }
};

const SKILL_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: {
    speaking: 'التحدث',
    reading: 'القراءة',
    writing: 'الكتابة',
    understanding: 'الفهم',
    participation: 'المشاركة',
    focus: 'التركيز'
  },
  de: {
    speaking: 'Sprechen',
    reading: 'Lesen',
    writing: 'Schreiben',
    understanding: 'Verstehen',
    participation: 'Teilnahme',
    focus: 'Konzentration'
  },
  en: {
    speaking: 'Speaking',
    reading: 'Reading',
    writing: 'Writing',
    understanding: 'Understanding',
    participation: 'Participation',
    focus: 'Focus'
  }
};

const PAYMENT_LABELS: Record<PortalLang, Record<string, string>> = {
  ar: { paid: 'مدفوع', pending: 'بانتظار الدفع', partial: 'مدفوع جزئياً', exempted: 'معفي', not_paid: 'لم يُدفع', due: 'مستحق' },
  de: { paid: 'Bezahlt', pending: 'Ausstehend', partial: 'Teilweise bezahlt', exempted: 'Befreit', not_paid: 'Nicht bezahlt', due: 'Fällig' },
  en: { paid: 'Paid', pending: 'Pending', partial: 'Partially paid', exempted: 'Exempted', not_paid: 'Not paid', due: 'Due' }
};

const T: Record<PortalLang, Record<string, string>> = {
  ar: {
    portal: 'بوابة متابعة الطالب',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'اختاري لغة العرض',
    pickLangSub: 'Choose your language · Wähle deine Sprache',
    loading: 'جارٍ تحميل البوابة…',
    notFound: 'الرابط غير موجود أو تم إيقافه',
    notFoundHint: 'اطلب رابط جديد من المعلم',
    noSnapshot: 'البيانات لسه متجهزتش',
    noSnapshotHint: 'الرابط صحيح، لكن بيانات الطالب لسه متنشرتش — اطلب من المعلم يحدّث البيانات',
    errorTitle: 'حصل خطأ',
    errorGeneric: 'تعذر تحميل البوابة الآن — تحقق من الإنترنت ثم حاول مرة أخرى',
    tooMany: 'طلبات كثيرة جداً — يرجى الانتظار دقيقة ثم المحاولة مرة أخرى',
    level: 'المستوى الأكاديمي',
    latestEval: 'آخر تقييم',
    skills: 'المهارات',
    grades: 'الدرجات',
    dictation: 'الإملاء',
    quiz: 'الكويز',
    exam: 'الامتحان',
    noGrades: 'لا توجد درجات بعد',
    homework: 'الهومورك',
    completion: 'إنجاز الواجب',
    ofLast: 'من آخر',
    showAll: 'عرض كل الواجبات',
    hideAll: 'إخفاء الواجبات القديمة',
    viewAllRec: 'عرض كل التسجيلات',
    noHw: 'لا يوجد هومورك حالياً',
    done: 'تم',
    pending: 'لسه',
    attempts: 'المحاولات',
    enterHw: 'ادخل الواجب',
    deadlineUntil: 'حتى',
    attendance: 'الحضور',
    present: 'حاضر',
    late: 'متأخر',
    absent: 'غائب',
    lesson: 'حصة',
    recordings: 'التسجيلات',
    watch: 'شاهد التسجيل',
    noRecordings: 'لا توجد تسجيلات بعد',
    nextLessons: 'الحصص الجاية',
    noNext: 'لا توجد حصة قادمة مجدولة',
    online: 'أونلاين',
    taught: 'ما تم شرحه في آخر حصة',
    payment: 'الدفع',
    amountDue: 'المبلغ المستحق',
    lastPayment: 'آخر دفعة',
    currency: 'جنيه',
    feedback: 'آخر ملاحظة من المعلم',
    noFeedback: 'لا توجد ملاحظة بعد',
    updated: 'آخر تحديث',
    retry: 'حاول مرة أخرى',
    refresh: 'تحديث',
    stalePrefix: 'البيانات دي من يوم',
    pickChild: 'مين اللي عايز تتابعه؟',
    pickChildSub: 'اختار واحد من ولادك عشان تشوف بياناته',
    switchChild: 'تبديل الطفل',
    studentFallback: 'طالب',
    privacy: 'الرابط خاص بطفلك فقط — لا تشاركه مع أحد',
    contact: 'تواصل مع المعلم',
    navHome: 'الرئيسية',
    navRec: 'التسجيلات',
    navHw: 'الواجب',
    navGr: 'الدرجات',
    navAtt: 'الحضور',
    cycle: 'الحصة',
    cycleOf: 'من',
  },
  de: {
    portal: 'Elternportal',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'Sprache wählen',
    pickLangSub: 'Choose your language · اختاري لغة العرض',
    loading: 'Portal wird geladen…',
    notFound: 'Der Link existiert nicht oder wurde deaktiviert',
    notFoundHint: 'Bitte frage den Lehrer nach einem neuen Link',
    noSnapshot: 'Die Daten sind noch nicht bereit',
    noSnapshotHint: 'Der Link ist richtig, aber die Daten wurden noch nicht veröffentlicht — bitte den Lehrer um eine Aktualisierung',
    errorTitle: 'Ein Fehler ist aufgetreten',
    errorGeneric: 'Das Portal konnte nicht geladen werden — bitte Internet prüfen und erneut versuchen',
    tooMany: 'Zu viele Anfragen — bitte eine Minute warten und erneut versuchen',
    level: 'Akademisches Niveau',
    latestEval: 'Letzte Bewertung',
    skills: 'Fähigkeiten',
    grades: 'Noten',
    dictation: 'Diktat',
    quiz: 'Quiz',
    exam: 'Prüfung',
    noGrades: 'Keine Noten',
    homework: 'Hausaufgaben',
    completion: 'Hausaufgaben-Quote',
    ofLast: 'von',
    showAll: 'Alle Hausaufgaben anzeigen',
    hideAll: 'Ältere ausblenden',
    viewAllRec: 'Alle Aufzeichnungen anzeigen',
    noHw: 'Keine Hausaufgaben',
    done: 'Erledigt',
    pending: 'Offen',
    attempts: 'Versuche',
    enterHw: 'Hausaufgabe öffnen',
    deadlineUntil: 'bis',
    attendance: 'Anwesenheit',
    present: 'Anwesend',
    late: 'Verspätet',
    absent: 'Abwesend',
    lesson: 'Stunde',
    recordings: 'Aufzeichnungen',
    watch: 'Ansehen',
    noRecordings: 'Keine Aufzeichnungen',
    nextLessons: 'Nächste Stunden',
    noNext: 'Keine Stunde geplant',
    online: 'Online',
    taught: 'Zuletzt behandelter Stoff',
    payment: 'Zahlung',
    amountDue: 'Offener Betrag',
    lastPayment: 'Letzte Zahlung',
    currency: '£',
    feedback: 'Neueste Notiz',
    noFeedback: 'Keine Notiz',
    updated: 'Zuletzt aktualisiert',
    retry: 'Erneut versuchen',
    refresh: 'Aktualisieren',
    stalePrefix: 'Diese Daten sind vom',
    pickChild: 'Welches Kind möchtest du verfolgen?',
    pickChildSub: 'Wähle eines deiner Kinder, um seine Daten zu sehen',
    switchChild: 'Kind wechseln',
    studentFallback: 'Schüler',
    privacy: 'Dieser Link ist nur für dein Kind — bitte nicht teilen.',
    contact: 'Lehrer kontaktieren',
    navHome: 'Start',
    navRec: 'Aufzeichnungen',
    navHw: 'Hausaufgaben',
    navGr: 'Noten',
    navAtt: 'Anwesenheit',
    cycle: 'Stunde',
    cycleOf: 'von',
  },
  en: {
    portal: 'Parent Portal',
    teacher: 'Herr Abdul-rahman',
    pickLang: 'Choose your language',
    pickLangSub: 'اختاري لغة العرض · Wähle deine Sprache',
    loading: 'Loading the portal…',
    notFound: 'The link does not exist or was disabled',
    notFoundHint: 'Please ask the teacher for a new link',
    noSnapshot: 'The data is not ready yet',
    noSnapshotHint: 'The link is correct, but the student data has not been published yet — please ask the teacher to update it',
    errorTitle: 'Something went wrong',
    errorGeneric: 'The portal could not be loaded — please check your internet and try again',
    tooMany: 'Too many requests — please wait a minute and try again',
    level: 'Academic Level',
    latestEval: 'Latest evaluation',
    skills: 'Skills',
    grades: 'Grades',
    dictation: 'Dictation',
    quiz: 'Quiz',
    exam: 'Exam',
    noGrades: 'No grades yet',
    homework: 'Homework',
    completion: 'Homework completion',
    ofLast: 'of last',
    showAll: 'Show all homework',
    hideAll: 'Hide older homework',
    viewAllRec: 'Show all recordings',
    noHw: 'No homework right now',
    done: 'Done',
    pending: 'Pending',
    attempts: 'Attempts',
    enterHw: 'Open homework',
    deadlineUntil: 'until',
    attendance: 'Attendance',
    present: 'Present',
    late: 'Late',
    absent: 'Absent',
    lesson: 'Lesson',
    recordings: 'Recordings',
    watch: 'Watch',
    noRecordings: 'No recordings yet',
    nextLessons: 'Next Lessons',
    noNext: 'No lesson scheduled',
    online: 'Online',
    taught: 'Covered in the last lesson',
    payment: 'Payment',
    amountDue: 'Amount due',
    lastPayment: 'Last payment',
    currency: 'EGP',
    feedback: 'Latest Note',
    noFeedback: 'No note yet',
    updated: 'Last updated',
    retry: 'Try again',
    refresh: 'Refresh',
    stalePrefix: 'This data is from',
    pickChild: 'Which child do you want to follow?',
    pickChildSub: 'Choose one of your children to see their progress',
    switchChild: 'Switch child',
    studentFallback: 'Student',
    privacy: 'This link is only for your child — please don’t share it.',
    contact: 'Contact teacher',
    navHome: 'Home',
    navRec: 'Recordings',
    navHw: 'Homework',
    navGr: 'Grades',
    navAtt: 'Attendance',
    cycle: 'Lesson',
    cycleOf: 'of',
  }
};

const CANCELLED_LABEL: Record<PortalLang, (n: number) => string> = {
  ar: (n) => (n === 1 ? 'حصة اتلغت' : n === 2 ? 'حصتان اتلغوا' : `${n} حصص اتلغوا`),
  de: (n) => `${n} ${n === 1 ? 'Stunde' : 'Stunden'} abgesagt`,
  en: (n) => `${n} ${n === 1 ? 'lesson' : 'lessons'} cancelled`
};

const LOCALES: Record<PortalLang, string> = { ar: 'ar-EG', de: 'de-DE', en: 'en-GB' };

function loadSavedLang(): PortalLang | null {
  try {
    const v = window.localStorage.getItem(LANG_STORAGE_KEY);
    if (v === 'ar' || v === 'de' || v === 'en') return v;
  } catch {
    // Storage unavailable — the picker shows every visit.
  }
  return null;
}

function formatDate(value: string, lang: PortalLang): string {
  try {
    const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString(LOCALES[lang], {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return value;
  }
}

function formatDateShort(value: string, lang: PortalLang): string {
  try {
    const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString(LOCALES[lang], {
      day: 'numeric',
      month: 'short',
      timeZone: 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return value;
  }
}

function formatDateTime(iso: string, lang: PortalLang): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString(LOCALES[lang], {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo',
      numberingSystem: 'latn'
    });
  } catch {
    return iso;
  }
}

function firstNameOf(name: string): string {
  return (name || '').trim().split(/\s+/)[0] || name || '';
}

const LEVEL_COLORS: Record<string, string> = {
  excellent: '#166534',
  very_good: '#15803d',
  good: '#4d7c0f',
  developing: '#92400e',
  needs_support: '#b91c1c'
};

export const ParentPortalPage: React.FC = () => {
  const [state, setState] = useState<PortalState>({ kind: 'loading' });
  const [lang, setLang] = useState<PortalLang | null>(() => loadSavedLang());
  const [showAllHw, setShowAllHw] = useState(false);
  // Sub-page from the hash (#/parent/<token>[/<page>]); the DTO is fetched
  // once per token and shared across sub-pages — tab navigation never
  // refetches, it only switches the page.
  const [activeTab, setActiveTab] = useState<ParentPortalSubPage>(() =>
    extractParentPortalSubPage(window.location.pathname, window.location.hash)
  );
  const [token, setToken] = useState<string | null>(null);
  const lastTokenRef = useRef<string | null>(null);
  // Family token: the children list from the picker step (for "switch child").
  const [familyStudents, setFamilyStudents] = useState<
    { studentId: string; name: string; groupName: string }[] | null
  >(null);
  // The child currently shown (null = single-student token).
  const currentStudentIdRef = useRef<string | null>(null);

  const uiLang: PortalLang = lang || 'ar';
  const t = T[uiLang];
  const dir = uiLang === 'ar' ? 'rtl' : 'ltr';

  const chooseLang = (next: PortalLang) => {
    setLang(next);
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // Ignore storage failures — the page still works for this visit.
    }
  };

  const resolve = useCallback(async (studentId?: string) => {
    const tok = extractParentPortalTokenFromLocation(
      window.location.pathname,
      window.location.hash
    );
    if (!tok) {
      setState({ kind: 'not_found' });
      return;
    }
    lastTokenRef.current = tok;
    setToken(tok);
    setState({ kind: 'loading' });
    try {
      const res = await fetchHomeworkApi('/api/parent/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(studentId ? { token: tok, studentId } : { token: tok })
      });
      if (res.status === 404) {
        setState({ kind: 'not_found' });
        return;
      }
      if (res.status === 429) {
        setState({
          kind: 'error',
          message: T[loadSavedLang() || 'ar'].tooMany
        });
        return;
      }
      if (!res.ok) {
        setState({
          kind: 'error',
          message: T[loadSavedLang() || 'ar'].errorGeneric
        });
        return;
      }
      const data = (await res.json()) as any;
      // Family token: the server returns the children list first — the
      // parent picks one child, then we resolve again with that studentId.
      if (Array.isArray(data?.students)) {
        const list = data.students as { studentId: string; name: string; groupName: string }[];
        setFamilyStudents(list);
        if (!studentId) {
          // Remembered choice (this browser): skip the picker.
          let remembered: string | null = null;
          try {
            remembered = window.sessionStorage.getItem(`${FAMILY_CHOICE_KEY}:${tok}`);
          } catch {
            remembered = null;
          }
          if (remembered && list.some((s) => s.studentId === remembered)) {
            currentStudentIdRef.current = remembered;
            void resolve(remembered);
            return;
          }
        }
        setState({ kind: 'pick_child', students: list });
        return;
      }
      const dto = data as ParentPortalDto;
      if (!dto || !dto.student?.name) {
        setState({ kind: 'no_snapshot' });
        return;
      }
      currentStudentIdRef.current = studentId || null;
      if (studentId) {
        try {
          window.sessionStorage.setItem(`${FAMILY_CHOICE_KEY}:${tok}`, studentId);
        } catch {
          // Ignore storage failures.
        }
      }
      setState({ kind: 'ready', dto });
    } catch (err) {
      setState({
        kind: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : T[loadSavedLang() || 'ar'].errorGeneric
      });
    }
  }, []);

  const switchChild = useCallback(() => {
    const tok = lastTokenRef.current;
    if (tok) {
      try {
        window.sessionStorage.removeItem(`${FAMILY_CHOICE_KEY}:${tok}`);
      } catch {
        // Ignore storage failures.
      }
    }
    currentStudentIdRef.current = null;
    if (familyStudents && familyStudents.length > 1) {
      setState({ kind: 'pick_child', students: familyStudents });
    } else {
      void resolve();
    }
  }, [familyStudents, resolve]);

  useEffect(() => {
    void resolve();
    const onHash = () => {
      // Switching sub-pages only switches the page — the DTO is fetched
      // once per token. A different token (new link) refetches.
      setActiveTab(
        extractParentPortalSubPage(window.location.pathname, window.location.hash)
      );
      const nextToken = extractParentPortalTokenFromLocation(
        window.location.pathname,
        window.location.hash
      );
      if (nextToken && nextToken !== lastTokenRef.current) {
        void resolve();
      }
    };
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [resolve]);

  // A new sub-page always starts at the top.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [activeTab]);

  const goToTab = (tab: ParentPortalSubPage) => {
    const tok =
      token ||
      extractParentPortalTokenFromLocation(window.location.pathname, window.location.hash);
    if (!tok) return;
    const next = tab === 'home' ? `#/parent/${tok}` : `#/parent/${tok}/${tab}`;
    if (window.location.hash === next) return;
    window.location.hash = next;
  };

  const shell = (children: React.ReactNode) => (
    <div dir={dir} lang={LOCALES[uiLang]} className="pp-root">
      <style>{`
        .pp-root { --pp-page:#f7f4ee; --pp-card:#fdfbf7; --pp-text:#1f1b16; --pp-secondary:#5e554a; --pp-muted:#7b7266; --pp-border:rgba(31,27,22,.09); --pp-accent:#047857; --pp-on-accent:#fff; --pp-accent-soft:rgba(4,120,87,.14); --pp-good:#15803d; --pp-warn:#b45309; --pp-bad:#b91c1c; min-height:100dvh; background:var(--pp-page); color:var(--pp-text); font-family:inherit; letter-spacing:0; }
        @media (prefers-color-scheme: dark) { .pp-root { --pp-page:#161513; --pp-card:#1c1a18; --pp-text:#efe9de; --pp-secondary:#aaa398; --pp-muted:#8a847a; --pp-border:rgba(239,233,222,.1); --pp-accent:#34d399; --pp-on-accent:#052e1d; --pp-accent-soft:rgba(52,211,153,.2); --pp-good:#4cc38a; --pp-warn:#fbbf24; --pp-bad:#f87171; } }
        .pp-wrap { max-width:640px; margin:0 auto; padding:24px 16px calc(80px + env(safe-area-inset-bottom, 0px)); animation:pp-fade .35s cubic-bezier(0.22,1,0.36,1); }
        .pp-head { display:flex; align-items:center; gap:12px; padding-bottom:16px; border-bottom:1px solid var(--pp-border); }
        .pp-head h1 { font-size:20px; font-weight:500; line-height:1.35; margin:0; }
        .pp-head p { font-size:13px; font-weight:400; color:var(--pp-secondary); margin:2px 0 0; }
        .pp-lswitch { margin-inline-start:auto; display:flex; gap:4px; flex:none; }
        .pp-lswitch button { border:1px solid var(--pp-border); background:var(--pp-card); color:var(--pp-text); border-radius:8px; padding:4px 8px; font-size:12px; font-weight:500; cursor:pointer; }
        .pp-lswitch button.on { background:var(--pp-accent); color:var(--pp-on-accent); border-color:var(--pp-accent); }
        .pp-child { margin:24px 0 4px; font-size:20px; font-weight:500; line-height:1.35; }
        .pp-rule { width:32px; height:2px; background:var(--pp-accent); margin:8px 0 12px; }
        .pp-stats { font-size:13px; font-weight:400; color:var(--pp-secondary); line-height:1.7; margin:0 0 16px; font-variant-numeric:tabular-nums; }
        .pp-card { background:var(--pp-card); border:1px solid var(--pp-border); border-radius:12px; padding:16px; margin-bottom:16px; }
        .pp-card h2 { font-size:13px; font-weight:500; color:var(--pp-secondary); margin:0 0 8px; }
        .pp-next { border-inline-start:3px solid var(--pp-accent); }
        .pp-row { padding:8px 0; border-top:1px solid var(--pp-border); }
        .pp-row:first-of-type { border-top:none; }
        .pp-title { font-size:15px; font-weight:500; line-height:1.7; margin:0; }
        .pp-text { font-size:15px; font-weight:400; line-height:1.7; margin:4px 0 0; color:var(--pp-secondary); white-space:pre-wrap; }
        .pp-status { font-size:13px; font-weight:500; line-height:1.7; font-variant-numeric:tabular-nums; }
        .pp-good { color:var(--pp-good); } .pp-warn { color:var(--pp-warn); } .pp-bad { color:var(--pp-bad); } .pp-muted { color:var(--pp-muted); }
        .pp-btn { display:inline-block; margin-top:8px; padding:8px 16px; border-radius:10px; background:var(--pp-accent); color:var(--pp-on-accent); font-size:14px; font-weight:500; text-decoration:none; line-height:1.7; border:none; cursor:pointer; }
        .pp-btn.ghost { background:transparent; color:var(--pp-accent); border:1px solid var(--pp-accent); }
        .pp-updated { font-size:13px; color:var(--pp-muted); line-height:1.7; text-align:center; margin-top:24px; font-variant-numeric:tabular-nums; }
        .pp-stale { font-size:13px; font-weight:500; color:#92400e; background:#fef3c7; border:1px solid #fcd34d; border-radius:10px; padding:10px 12px; margin:12px 0; text-align:center; line-height:1.6; }
        html[data-theme="dark"] .pp-stale { color:#fcd34d; background:#451a03; border-color:#92400e; }
        .pp-center { text-align:center; padding:64px 16px; }
        .pp-center h1 { font-size:20px; font-weight:500; line-height:1.35; margin:16px 0 8px; }
        .pp-center p { font-size:15px; font-weight:400; line-height:1.7; color:var(--pp-secondary); margin:0; }
        .pp-spinner { width:28px; height:28px; margin:0 auto; border-radius:50%; border:2px solid var(--pp-border); border-top-color:var(--pp-accent); animation:pp-spin 1s linear infinite; }
        @keyframes pp-spin { to { transform:rotate(360deg); } }
        @keyframes pp-fade { from { opacity:0; } to { opacity:1; } }
        .pp-ringwrap { display:flex; align-items:center; gap:16px; }
        .pp-ring { width:72px; height:72px; flex:none; }
        .pp-ring circle { fill:none; stroke-width:7; }
        .pp-ring .bg { stroke:var(--pp-border); }
        .pp-ring .fg { stroke:var(--pp-good); stroke-linecap:round; transition:stroke-dashoffset .5s cubic-bezier(0.22,1,0.36,1); transform:rotate(-90deg); transform-origin:center; }
        .pp-ringtxt { font-size:16px; font-weight:500; }
        .pp-ringtxt small { display:block; font-size:13px; font-weight:400; color:var(--pp-secondary); }
        .pp-scorebar { height:8px; border-radius:4px; background:var(--pp-border); margin-top:8px; overflow:hidden; }
        .pp-scorebar i { display:block; height:100%; background:var(--pp-good); border-radius:4px; transition:width .5s cubic-bezier(0.22,1,0.36,1); }
        .pp-lvl { display:flex; align-items:center; gap:12px; }
        .pp-lvldot { width:48px; height:48px; border-radius:50%; flex:none; display:flex; align-items:center; justify-content:center; font-size:20px; font-weight:500; color:#fff; }
        .pp-lvlname { font-size:17px; font-weight:500; margin:0; }
        .pp-lvlsub { font-size:13px; color:var(--pp-secondary); margin:2px 0 0; }
        .pp-trend { display:flex; gap:4px; margin-top:12px; }
        .pp-trend i { flex:1; height:8px; border-radius:4px; background:var(--pp-border); }
        .pp-skill { display:flex; align-items:center; gap:10px; padding:4px 0; font-size:13px; }
        .pp-skill span { width:84px; flex:none; color:var(--pp-secondary); }
        .pp-skillbar { flex:1; height:8px; border-radius:4px; background:var(--pp-border); overflow:hidden; }
        .pp-skillbar i { display:block; height:100%; background:var(--pp-good); border-radius:4px; transition:width .5s cubic-bezier(0.22,1,0.36,1); }
        .pp-skill b { width:28px; text-align:end; flex:none; font-weight:500; font-variant-numeric:tabular-nums; }
        .pp-gradesub { font-size:12px; font-weight:500; color:var(--pp-secondary); margin:12px 0 2px; }
        .pp-gradesub:first-child { margin-top:0; }
        .pp-grade { display:flex; justify-content:space-between; align-items:baseline; gap:8px; padding:8px 0; border-bottom:1px solid var(--pp-border); font-size:14px; }
        .pp-grade:last-child { border-bottom:none; }
        .pp-grade b { font-size:14px; font-weight:500; font-variant-numeric:tabular-nums; }
        .pp-bar { position:fixed; left:50%; transform:translateX(-50%); bottom:0; width:100%; max-width:640px; z-index:20; display:flex; background:var(--pp-card); border-top:1px solid var(--pp-border); padding:6px 4px calc(6px + env(safe-area-inset-bottom,0px)); }
        .pp-bar button { flex:1; border:none; background:transparent; color:var(--pp-muted); font-size:12px; font-weight:500; line-height:1.3; padding:8px 2px; cursor:pointer; border-radius:8px; }
        .pp-bar button.on { color:var(--pp-accent); font-weight:600; background:var(--pp-accent-soft); box-shadow:inset 0 2px 0 var(--pp-accent); }
        .pp-foot { border-top:1px solid var(--pp-border); padding:16px; font-size:13px; color:var(--pp-secondary); text-align:center; line-height:1.7; }
        .pp-foot .pp-btn { margin:8px 4px 0; }
        .pp-picker { text-align:center; padding:48px 16px 32px; }
        .pp-picker h1 { font-size:20px; font-weight:500; line-height:1.35; margin:16px 0 4px; }
        .pp-picker p { font-size:14px; font-weight:400; color:var(--pp-secondary); margin:0 0 24px; }
        .pp-lang { display:block; width:100%; padding:16px; margin:8px 0; border-radius:10px; border:1px solid var(--pp-border); background:var(--pp-card); color:var(--pp-text); font-size:16px; font-weight:500; cursor:pointer; text-align:center; }
        .pp-lang small { display:block; font-size:13px; font-weight:400; color:var(--pp-secondary); margin-top:2px; }
        .pp-lang:active { transform:scale(.98); }
      `}</style>
      <div className="pp-wrap">{children}</div>
    </div>
  );

  // --- Language picker (first screen, before any content) ---
  if (!lang) {
    return shell(
      <div className="pp-picker">
        <TeacherCrestLogo size="sm" />
        <h1>{T.ar.pickLang} · Choose · Wählen</h1>
        <p>{T.ar.pickLangSub}</p>
        <button type="button" className="pp-lang" onClick={() => chooseLang('ar')}>
          العربية<small>بوابة متابعة الطالب</small>
        </button>
        <button type="button" className="pp-lang" onClick={() => chooseLang('de')}>
          Deutsch<small>Elternportal</small>
        </button>
        <button type="button" className="pp-lang" onClick={() => chooseLang('en')}>
          English<small>Parent Portal</small>
        </button>
      </div>
    );
  }

  if (state.kind === 'loading') {
    return shell(
      <div className="pp-center">
        <div className="pp-spinner" />
        <h1>{t.loading}</h1>
      </div>
    );
  }

  if (state.kind === 'not_found') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.notFound}</h1>
        <p>{t.notFoundHint}</p>
      </div>
    );
  }

  if (state.kind === 'pick_child') {
    return shell(
      <div className="pp-picker">
        <TeacherCrestLogo size="sm" />
        <h1>{t.pickChild}</h1>
        <p>{t.pickChildSub}</p>
        {state.students.map((s) => (
          <button
            key={s.studentId}
            type="button"
            className="pp-lang"
            onClick={() => void resolve(s.studentId)}
          >
            {s.name || t.studentFallback}
            {s.groupName ? (
              <small>
                <bdi>{s.groupName}</bdi>
              </small>
            ) : null}
          </button>
        ))}
      </div>
    );
  }

  if (state.kind === 'no_snapshot') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.noSnapshot}</h1>
        <p>{t.noSnapshotHint}</p>
        <button type="button" className="pp-btn" onClick={() => void resolve()}>
          {t.retry}
        </button>
      </div>
    );
  }

  if (state.kind === 'error') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>{t.errorTitle}</h1>
        <p>{state.message}</p>
        <button type="button" className="pp-btn" onClick={() => void resolve()}>
          {t.retry}
        </button>
      </div>
    );
  }

  const dto = state.dto;
  // A stale snapshot (written by an older client) can still contain
  // placeholder "no homework" rows — the page never renders them.
  const homework = filterPortalHomeworkRows(dto.homework);
  const att = dto.attendance;
  const attTotal = att.present + att.absent + att.late;
  const attPct = attTotal > 0 ? Math.round((att.present / attTotal) * 100) : 100;
  const hwDone = homework.filter((h) => h.done).length;
  const paymentLabel = PAYMENT_LABELS[uiLang][dto.payment.status] || dto.payment.status;
  const paymentClass =
    dto.payment.status === 'paid' || dto.payment.status === 'exempted'
      ? 'pp-good'
      : 'pp-warn';
  const levelLabel = dto.level ? LEVEL_LABELS[uiLang][dto.level.current] || dto.level.current : null;
  const levelColor = dto.level ? LEVEL_COLORS[dto.level.current] || '#16a34a' : '#16a34a';
  const scoredHw = homework
    .filter((h) => h.scorePercent !== null && h.scorePercent !== undefined)
    .slice(0, 3);
  const nextLessons =
    dto.nextLessons && dto.nextLessons.length > 0
      ? dto.nextLessons.slice(0, 1)
      : dto.nextLesson
        ? [dto.nextLesson]
        : [];
  const ringCirc = 2 * Math.PI * 30;
  const ringOff = ringCirc * (1 - attPct / 100);
  const firstName = firstNameOf(dto.student.name);

  const header = (
    <header className="pp-head">
      <TeacherCrestLogo size="sm" />
      <div>
        <h1>{t.portal}</h1>
        <p>
          <bdi>{t.teacher}</bdi>
        </p>
      </div>
      <div className="pp-lswitch">
        <button type="button" className={uiLang === 'ar' ? 'on' : ''} onClick={() => chooseLang('ar')}>
          ع
        </button>
        <button type="button" className={uiLang === 'de' ? 'on' : ''} onClick={() => chooseLang('de')}>
          DE
        </button>
        <button type="button" className={uiLang === 'en' ? 'on' : ''} onClick={() => chooseLang('en')}>
          EN
        </button>
      </div>
    </header>
  );

  // --- Row renderers (shared by the full pages and the home previews) ---
  const renderHwRow = (hw: ParentPortalHomeworkDtoRow, idx: number) => (
    <div className="pp-row" key={hw.assignmentId || `open-${idx}`}>
      <p className="pp-title">
        {hw.title}
        {hw.date ? (
          <span className="pp-muted"> · {formatDate(hw.date, uiLang)}</span>
        ) : null}
      </p>
      {hw.writtenText ? <p className="pp-text">{hw.writtenText}</p> : null}
      <p className="pp-status">
        {hw.done ? (
          <span className="pp-good">
            {t.done}
            {hw.scorePercent !== null && hw.scorePercent !== undefined
              ? ` · ${hw.scorePercent}%`
              : ''}
          </span>
        ) : (
          <span className="pp-warn">
            {t.pending}
            {hw.deadline ? ` · ${t.deadlineUntil} ${formatDate(hw.deadline, uiLang)}` : ''}
          </span>
        )}
        {hw.attempts > 0 ? (
          <span className="pp-muted">
            {' '}
            · {t.attempts}: {hw.attempts}
          </span>
        ) : null}
      </p>
      {hw.scorePercent !== null && hw.scorePercent !== undefined ? (
        <div className="pp-scorebar">
          <i style={{ width: `${Math.min(100, Math.max(0, hw.scorePercent))}%` }} />
        </div>
      ) : null}
      {hw.shortId ? (
        <a
          className="pp-btn"
          href={buildShortHomeworkShareUrl(hw.shortId, getVercelPublicDomain())}
        >
          {t.enterHw}
        </a>
      ) : null}
    </div>
  );

  const renderRecRow = (rec: ParentPortalRecordingEntry, idx: number) => (
    <div className="pp-row" key={`rec-${idx}`}>
      <p className="pp-title" style={{ fontSize: 14 }}>
        {rec.title} · {formatDate(rec.date, uiLang)}
      </p>
      <a
        className="pp-btn"
        href={rec.url}
        target="_blank"
        rel="noopener noreferrer"
      >
        {t.watch}
      </a>
    </div>
  );

  // --- Sections: each bottom-bar tab is its own page under the token ---
  const childCard = (
    <div>
      <h2 className="pp-child">{dto.student.name}</h2>
      <div className="pp-rule" />
      <p className="pp-stats">
        {dto.student.groupName ? (
          <>
            <bdi>{dto.student.groupName}</bdi> ·{' '}
          </>
        ) : null}
        {t.attendance} {att.present}/{attTotal} · {t.homework} {hwDone}/{homework.length} · {t.payment}:{' '}
        <span className={paymentClass}>{paymentLabel}</span>
        {dto.cycle ? (
          <>
            {' '}· <span className="pp-muted">{t.cycle} {dto.cycle.current} {t.cycleOf} {dto.cycle.total}</span>
          </>
        ) : null}
      </p>
      {familyStudents && familyStudents.length > 1 ? (
        <button type="button" className="pp-btn ghost" onClick={switchChild}>
          {t.switchChild}
        </button>
      ) : null}
    </div>
  );

  const levelCard =
    dto.level && levelLabel ? (
      <section className="pp-card">
        <h2>{t.level}</h2>
        <div className="pp-lvl">
          <div className="pp-lvldot" style={{ background: levelColor }}>
            {levelLabel.charAt(0)}
          </div>
          <div>
            <p className="pp-lvlname">{levelLabel}</p>
            <p className="pp-lvlsub">
              {t.latestEval} · {dto.level.date ? formatDateShort(dto.level.date, uiLang) : ''}
            </p>
          </div>
        </div>
        {dto.level.trend.length > 0 ? (
          <div className="pp-trend">
            {dto.level.trend.map((v, i) => (
              <i
                key={i}
                style={{
                  background:
                    i === dto.level.trend.length - 1
                      ? 'var(--pp-accent)'
                      : 'var(--pp-muted)',
                  opacity:
                    i === dto.level.trend.length - 1 ? 1 : 0.35 + (v / 5) * 0.45
                }}
              />
            ))}
          </div>
        ) : null}
        {dto.skills && dto.skills.length > 0 ? (
          <div style={{ marginTop: 12 }}>
            <h2 style={{ marginBottom: 4 }}>{t.skills}</h2>
            {dto.skills.map((s) => (
              <div className="pp-skill" key={s.key}>
                <span>{SKILL_LABELS[uiLang][s.key] || s.key}</span>
                <div className="pp-skillbar">
                  <i style={{ width: `${(s.value / 5) * 100}%` }} />
                </div>
                <b>{s.value}/5</b>
              </div>
            ))}
          </div>
        ) : null}
      </section>
    ) : null;

  const gradesSection = (
    <section className="pp-card">
      <h2>{t.grades}</h2>
      {(!dto.dictationGrades || dto.dictationGrades.length === 0) &&
      (!dto.examGrades || dto.examGrades.length === 0) &&
      scoredHw.length === 0 ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noGrades}
        </p>
      ) : (
        <>
          {dto.dictationGrades && dto.dictationGrades.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.dictation}</div>
              {dto.dictationGrades.map((g, i) => (
                <div className="pp-grade" key={`d-${i}`}>
                  <span>{formatDateShort(g.date, uiLang)}</span>
                  <b>{g.grade} / 10</b>
                </div>
              ))}
            </>
          ) : null}
          {scoredHw.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.quiz}</div>
              {scoredHw.map((h, i) => (
                <div className="pp-grade" key={`q-${i}`}>
                  <span>{h.title}</span>
                  <b>{h.scorePercent}%</b>
                </div>
              ))}
            </>
          ) : null}
          {dto.examGrades && dto.examGrades.length > 0 ? (
            <>
              <div className="pp-gradesub">{t.exam}</div>
              {dto.examGrades.map((g, i) => (
                <div className="pp-grade" key={`e-${i}`}>
                  <span>{formatDateShort(g.date, uiLang)}</span>
                  <b>{g.grade} / 10</b>
                </div>
              ))}
            </>
          ) : null}
        </>
      )}
    </section>
  );

  const homeworkSection = (
    <section className="pp-card">
      <h2>{t.homework}</h2>
      {dto.homeworkCompletion ? (
        <p className="pp-status" style={{ margin: '0 0 8px' }}>
          <span className="pp-good">
            {t.completion}: {dto.homeworkCompletion.done} {t.ofLast} {dto.homeworkCompletion.total}
          </span>
        </p>
      ) : null}
      {homework.length === 0 ? (
        <p className="pp-text">{t.noHw}</p>
      ) : (
        <>
          {(showAllHw ? homework : homework.slice(0, 1)).map((hw, idx) =>
            renderHwRow(hw, idx)
          )}
          {homework.length > 1 ? (
            <button
              type="button"
              className="pp-btn ghost"
              onClick={() => setShowAllHw((v) => !v)}
            >
              {showAllHw ? t.hideAll : `${t.showAll} (${homework.length - 1})`}
            </button>
          ) : null}
        </>
      )}
    </section>
  );

  const attendanceSummary = (
    <>
      <div className="pp-ringwrap">
        <svg className="pp-ring" viewBox="0 0 72 72">
          <circle className="bg" cx="36" cy="36" r="30" />
          <circle
            className="fg"
            cx="36"
            cy="36"
            r="30"
            strokeDasharray={ringCirc.toFixed(1)}
            strokeDashoffset={ringOff.toFixed(1)}
          />
        </svg>
        <div className="pp-ringtxt">
          {attPct}% {t.present}
          <small>
            {att.present} / {attTotal} · {t.attendance}
          </small>
        </div>
      </div>
      <p className="pp-status" style={{ margin: '12px 0 0' }}>
        <span className="pp-good">
          {t.present} {att.present}
        </span>
        {' · '}
        <span className="pp-warn">
          {t.late} {att.late}
        </span>
        {' · '}
        <span className="pp-bad">
          {t.absent} {att.absent}
        </span>
      </p>
      {(att.cancelled ?? 0) > 0 ? (
        <p className="pp-text pp-muted" style={{ margin: '8px 0 0' }}>
          {CANCELLED_LABEL[uiLang](att.cancelled ?? 0)}
        </p>
      ) : null}
    </>
  );

  const attendanceSection = (
    <section className="pp-card">
      <h2>{t.attendance}</h2>
      {attendanceSummary}
      {att.last.length > 0
        ? att.last.map((entry, idx) => (
            <div className="pp-row" key={`${entry.date}-${idx}`}>
              <p className="pp-title" style={{ fontSize: 14 }}>
                {entry.title || t.lesson} · {formatDate(entry.date, uiLang)}
              </p>
              <p
                className={`pp-status ${entry.status === 'present' ? 'pp-good' : entry.status === 'late' ? 'pp-warn' : 'pp-bad'}`}
                style={{ margin: '2px 0 0' }}
              >
                {entry.status === 'absent' ? t.absent : entry.status === 'late' ? t.late : t.present}
              </p>
            </div>
          ))
        : null}
    </section>
  );

  const recordingsSection = (
    <section className="pp-card">
      <h2>{t.recordings}</h2>
      {!dto.recordings || dto.recordings.length === 0 ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noRecordings}
        </p>
      ) : (
        dto.recordings.map((rec, idx) => renderRecRow(rec, idx))
      )}
    </section>
  );

  const nextLessonsSection = (
    <section className="pp-card pp-next">
      <h2>{t.nextLessons}</h2>
      {nextLessons.length === 0 ? (
        <p className="pp-text">{t.noNext}</p>
      ) : (
        nextLessons.map((nl, idx) => (
          <div className="pp-row" key={`nl-${idx}`}>
            <p className="pp-title" style={{ fontSize: 14 }}>
              {nl.title ? `${nl.title} · ` : ''}
              {formatDate(nl.date, uiLang)}
            </p>
            <p className="pp-text" style={{ marginTop: 2 }}>
              {nl.time}
              {nl.type ? ` · ${nl.type === 'online' ? t.online : nl.type}` : ''}
            </p>
          </div>
        ))
      )}
    </section>
  );

  const taughtSection = dto.taught ? (
    <section className="pp-card">
      <h2>{t.taught}</h2>
      <p className="pp-text" style={{ marginTop: 0 }}>
        {dto.taught}
      </p>
    </section>
  ) : null;

  const paymentSection = (
    <section className="pp-card">
      <h2>{t.payment}</h2>
      <p className="pp-status" style={{ margin: 0 }}>
        <span className={paymentClass}>{paymentLabel}</span>
        {dto.payment.amountDue > 0 ? (
          <span className="pp-muted">
            {' '}
            · {t.amountDue}: {dto.payment.amountDue} {t.currency}
          </span>
        ) : null}
      </p>
      {dto.lastPayment ? (
        <p className="pp-status" style={{ marginTop: 8 }}>
          <span className="pp-muted">
            {t.lastPayment}: {formatDateShort(dto.lastPayment.date, uiLang)} ·{' '}
            {dto.lastPayment.amount} {t.currency}
          </span>
        </p>
      ) : null}
    </section>
  );

  const feedbackSection = (
    <section className="pp-card">
      <h2>{t.feedback}</h2>
      {dto.feedback?.text ? (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {dto.feedback.text}
        </p>
      ) : (
        <p className="pp-text" style={{ marginTop: 0 }}>
          {t.noFeedback}
        </p>
      )}
    </section>
  );

  // Home previews: latest homework row + first recordings, linking to their pages.
  const homeworkPreview =
    homework.length > 0 ? (
      <section className="pp-card">
        <h2>{t.homework}</h2>
        {renderHwRow(homework[0], 0)}
        {homework.length > 1 ? (
          <button
            type="button"
            className="pp-btn ghost"
            onClick={() => goToTab('homework')}
          >
            {`${t.showAll} (${homework.length - 1})`}
          </button>
        ) : null}
      </section>
    ) : null;

  const recordingsPreview =
    dto.recordings && dto.recordings.length > 0 ? (
      <section className="pp-card">
        <h2>{t.recordings}</h2>
        {dto.recordings.slice(0, 2).map((rec, idx) => renderRecRow(rec, idx))}
        {dto.recordings.length > 2 ? (
          <button
            type="button"
            className="pp-btn ghost"
            onClick={() => goToTab('recordings')}
          >
            {t.viewAllRec}
          </button>
        ) : null}
      </section>
    ) : null;

  return shell(
    <>
      {header}

      {isPortalSnapshotStale(dto.lastUpdatedAt) ? (
        <div className="pp-stale">
          {t.stalePrefix} {formatDate(dto.lastUpdatedAt, uiLang)}
        </div>
      ) : null}

      {activeTab === 'home' ? (
        <>
          {childCard}
          {levelCard}
          {nextLessonsSection}
          <section className="pp-card">
            <h2>{t.attendance}</h2>
            {attendanceSummary}
          </section>
          {homeworkPreview}
          {recordingsPreview}
          {taughtSection}
          {feedbackSection}
          {paymentSection}
        </>
      ) : null}
      {activeTab === 'grades' ? gradesSection : null}
      {activeTab === 'homework' ? homeworkSection : null}
      {activeTab === 'attendance' ? attendanceSection : null}
      {activeTab === 'recordings' ? recordingsSection : null}

      <p className="pp-updated">
        {t.updated}: {formatDateTime(dto.lastUpdatedAt, uiLang)}{' '}
        <button
          type="button"
          className="pp-btn ghost"
          onClick={() => void resolve(currentStudentIdRef.current || undefined)}
        >
          {t.refresh}
        </button>
      </p>

      <footer className="pp-foot">
        <div>
          {uiLang === 'ar'
            ? `الرابط خاص بـ${firstName} فقط — لا تشاركه مع أحد`
            : uiLang === 'de'
              ? `Dieser Link ist nur für ${firstName} — bitte nicht teilen.`
              : `This link is only for ${firstName} — please don’t share it.`}
        </div>
        <a className="pp-btn" href={TEACHER_WHATSAPP_URL} target="_blank" rel="noopener noreferrer">
          WhatsApp · {t.contact}
        </a>
      </footer>

      {/* Bottom bar — opens a sub-page under the same token, never scrolls */}
      <nav className="pp-bar">
        <button type="button" className={activeTab === 'home' ? 'on' : ''} aria-current={activeTab === 'home' ? 'page' : undefined} onClick={() => goToTab('home')}>
          {t.navHome}
        </button>
        <button type="button" className={activeTab === 'recordings' ? 'on' : ''} aria-current={activeTab === 'recordings' ? 'page' : undefined} onClick={() => goToTab('recordings')}>
          {t.navRec}
        </button>
        <button type="button" className={activeTab === 'homework' ? 'on' : ''} aria-current={activeTab === 'homework' ? 'page' : undefined} onClick={() => goToTab('homework')}>
          {t.navHw}
        </button>
        <button type="button" className={activeTab === 'grades' ? 'on' : ''} aria-current={activeTab === 'grades' ? 'page' : undefined} onClick={() => goToTab('grades')}>
          {t.navGr}
        </button>
        <button type="button" className={activeTab === 'attendance' ? 'on' : ''} aria-current={activeTab === 'attendance' ? 'page' : undefined} onClick={() => goToTab('attendance')}>
          {t.navAtt}
        </button>
      </nav>
    </>
  );
};
