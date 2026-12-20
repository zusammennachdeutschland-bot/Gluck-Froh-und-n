// Boody animation system (Abdo 2026-12-19, 120-team design).
// One mood at a time, priority-ordered, transform/opacity only.
// Pure logic here (testable); rendering lives in AiAssistantView +
// index.css (.boody-mood-*). No emoji overlays — inline SVG only.

export type BoodyMood =
  | 'idle' | 'gaze-left' | 'gaze-right' | 'alert' | 'tap' | 'thinking'
  | 'clap' | 'celebrate' | 'cry' | 'money' | 'check' | 'headphones'
  | 'clock' | 'prayer' | 'night' | 'sleep' | 'surprise' | 'offline'
  | 'online-back' | 'update' | 'theme-spin' | 'wink' | 'scratch'
  | 'dizzy' | 'ramadan' | 'eid' | 'friday';

/** The 28 designed animations: 25 moods + lean + shrink + badge pulse
 *  (blink/breathe/antenna are the always-on base layer). */
export const BOODY_ANIMATIONS: ReadonlyArray<{ id: string; ar: string }> = [
  { id: 'gaze', ar: 'نظرة يمين وشمال وهو ساكت' },
  { id: 'alert', ar: 'رفع راسه مع التنبيهات' },
  { id: 'tap', ar: 'نطة صغيرة لما تدوس عليه' },
  { id: 'thinking', ar: 'التفكير: نور الأنتينا بيلف ونقط' },
  { id: 'clap', ar: 'تسقيف لما تخلص حصة' },
  { id: 'celebrate', ar: 'احتفال وكونفيتي لما تخلص كل حصص اليوم' },
  { id: 'cry', ar: 'عياط لما تكنسل حصة' },
  { id: 'money', ar: 'عينيه فلوس لما طالب يدفع' },
  { id: 'check', ar: 'علامة صح لما واجب يتسلم' },
  { id: 'headphones', ar: 'سماعات لما تسجيل يوصل' },
  { id: 'clock', ar: 'يبص على الساعة لما الحصة قربت' },
  { id: 'prayer', ar: 'هلال وهدوء وقت الصلاة' },
  { id: 'night', ar: 'عينيه نص مقفلة بالليل' },
  { id: 'sleep', ar: 'ينام ويطلع Z لما تسيبه' },
  { id: 'surprise', ar: 'يصحى متفاجئ لما ترجع' },
  { id: 'offline', ar: 'عينيه إكس لما النت يقطع' },
  { id: 'online-back', ar: 'نطة فرحة لما النت يرجع' },
  { id: 'update', ar: 'يشاور لتحت لما تحديث جاهز' },
  { id: 'theme-spin', ar: 'لفة صغيرة لما تغير الثيم' },
  { id: 'wink', ar: 'غمزة وقلب لما ينفذ طلبك' },
  { id: 'scratch', ar: 'يحك راسه في السؤال الصعب' },
  { id: 'dizzy', ar: 'دوخة لما يحصل خطأ أو الكوتا تخلص' },
  { id: 'ramadan', ar: 'فانوس في رمضان' },
  { id: 'eid', ar: 'طاقية في العيد' },
  { id: 'friday', ar: 'توهج هادي يوم الجمعة' },
  { id: 'lean', ar: 'ميلة السند لما الشريط ينزل' },
  { id: 'shrink', ar: 'تصغير حجمه شوية' },
  { id: 'badge', ar: 'نبضة شارة التنبيهات' },
];

/** How long a transient (event) mood stays before returning to ambient. */
export const BOODY_MOOD_MS: Partial<Record<BoodyMood, number>> = {
  tap: 420, clap: 2200, celebrate: 3400, cry: 2400, money: 2000,
  check: 1800, headphones: 2200, surprise: 1400, 'online-back': 1600,
  'theme-spin': 900, wink: 1800, scratch: 2000, dizzy: 2400,
  'gaze-left': 1200, 'gaze-right': 1200,
};

export interface BoodyCounts {
  completedToday: number;
  totalToday: number; // non-cancelled lessons today
  cancelledToday: number;
  paidRecords: number;
  homeworkSubmitted: number;
  recordings: number;
}

const live = (x: any) => x && !x.deletedAt && !x.deleted;

export function boodyCounts(app: any, today: string): BoodyCounts {
  const lessons = (Array.isArray(app?.lessons) ? app.lessons : []).filter(live);
  const todays = lessons.filter((l: any) => l.date === today);
  const submitted = (Array.isArray(app?.homeworkAssignments) ? app.homeworkAssignments : []).filter(live).reduce(
    (n: number, h: any) => n + (h.submissions ? Object.keys(h.submissions).length
      : (h.submittedStudentIds?.length ?? h.completedBy?.length ?? 0)), 0);
  return {
    completedToday: todays.filter((l: any) => l.status === 'completed').length,
    totalToday: todays.filter((l: any) => l.status !== 'cancelled').length,
    cancelledToday: todays.filter((l: any) => l.status === 'cancelled').length,
    paidRecords: (Array.isArray(app?.payments) ? app.payments : []).filter((p: any) => live(p) && (p.amountPaid || 0) > 0).length,
    homeworkSubmitted: submitted,
    recordings: lessons.filter((l: any) => l.report?.recordingLink || l.recordingLink || l.report?.grainMeta || l.grainMeta).length,
  };
}

/** Event mood from a counts change. Null on first sight (baseline) so
 *  load/sync never false-fires. Priority: celebrate > clap > cry >
 *  money > check > headphones. Decreases (undo/delete) stay silent. */
export function boodyEventMood(prev: BoodyCounts | null, next: BoodyCounts): BoodyMood | null {
  if (!prev) return null;
  if (next.completedToday > prev.completedToday) {
    return next.totalToday > 0 && next.completedToday >= next.totalToday ? 'celebrate' : 'clap';
  }
  if (next.cancelledToday > prev.cancelledToday) return 'cry';
  if (next.paidRecords > prev.paidRecords) return 'money';
  if (next.homeworkSubmitted > prev.homeworkSubmitted) return 'check';
  if (next.recordings > prev.recordings) return 'headphones';
  return null;
}

export interface BoodyAmbientInput {
  hour: number; // Cairo hour 0-23
  weekday: number; // 0 Sun .. 5 Fri
  hijriMonth: number; // 1-12, Ramadan 9, Shawwal 10, Dhu al-Hijjah 12
  hijriDay: number;
  minutesToPrayer: number | null; // null when unknown
  lessonSoon: boolean; // a lesson starts within 15 minutes
  unread: number;
  online: boolean;
  idleMs: number;
  busy: boolean;
  updateReady: boolean;
}

/** Ambient (standing) mood. Event moods override this briefly. */
export function boodyAmbientMood(i: BoodyAmbientInput): BoodyMood {
  if (!i.online) return 'offline';
  if (i.busy) return 'thinking';
  if (i.idleMs >= 5 * 60 * 1000) return 'sleep';
  if (i.minutesToPrayer !== null && i.minutesToPrayer >= 0 && i.minutesToPrayer <= 10) return 'prayer';
  if (i.lessonSoon) return 'clock';
  if (i.updateReady) return 'update';
  if (i.unread > 0) return 'alert';
  if ((i.hijriMonth === 10 && i.hijriDay <= 3) || (i.hijriMonth === 12 && i.hijriDay >= 10 && i.hijriDay <= 13)) return 'eid';
  if (i.hijriMonth === 9) return 'ramadan';
  if (i.hour >= 23 || i.hour < 5) return 'night';
  if (i.weekday === 5) return 'friday';
  return 'idle';
}

/** A question Boody scratches his head over: long or multi-part. */
export function isHardQuestion(q: string): boolean {
  const t = (q || '').trim();
  return t.length >= 90 || (t.match(/[؟?]/g) || []).length >= 2;
}
