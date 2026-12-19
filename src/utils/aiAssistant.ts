// Boody — smart autonomous assistant core.
// Design: deterministic local computation for every number/date (the model
// never counts or calculates weekdays), intent-focused context (less noise,
// less free-quota burn), structured relevance-ranked memory, validated
// actions, and post-parse sanitising so no technical term ever reaches Abdo.
export type AssistantAction =
  | { type: 'navigate'; tab: string; label: string }
  | { type: 'add_todo'; text: string; dueDate?: string; label: string }
  | { type: 'cancel_lesson'; lessonId: string; label: string }
  | { type: 'add_lesson'; groupId: string; date: string; time: string; label: string }
  | { type: 'record_payment'; paymentId: string; amount: number; method: string; label: string }
  | { type: 'reschedule_lesson'; lessonId: string; date: string; time: string; label: string }
  | { type: 'change_group_time'; groupId: string; weekday: number; time: string; moveFromWeekday?: number; label: string }
  | { type: 'add_student'; name: string; groupId?: string; grade?: string; notes?: string; label: string }
  | { type: 'add_group'; name: string; grade?: string; groupType?: 'online' | 'offline'; days: number[]; time: string; sessionCount?: number; price?: number; label: string }
  | { type: 'update_student'; studentId: string; name?: string; grade?: string; notes?: string; label: string }
  | { type: 'move_student'; studentId: string; groupId: string; label: string }
  | { type: 'archive_student'; studentId: string; label: string }
  | { type: 'delete_student'; studentId: string; label: string }
  | { type: 'update_group'; groupId: string; name?: string; price?: number; sessionCount?: number; label: string }
  | { type: 'archive_group'; groupId: string; label: string }
  | { type: 'delete_group'; groupId: string; label: string }
  | { type: 'delete_lesson'; lessonId: string; label: string }
  | { type: 'complete_lesson'; lessonId: string; label: string }
  | { type: 'toggle_todo'; todoId: string; label: string }
  | { type: 'delete_todo'; todoId: string; label: string }
  | { type: 'add_finance'; kind: 'income' | 'expense'; amount: number; note?: string; label: string }
  | { type: 'set_appearance'; theme?: string; language?: string; accent?: string; label: string }
  | { type: 'refresh_data' | 'sync_now' | 'backup_now' | 'export_backup' | 'mark_notifications_read'; label: string }
  | { type: 'restore_item'; itemType: string; itemId: string; label: string }
  | { type: 'delete_set'; setId: string; label: string }
  | { type: 'duplicate_group'; groupId: string; label: string }
  | { type: 'add_certificate'; studentId: string; title: string; label: string }
  | { type: 'add_school_note'; text: string; label: string }
  | { type: 'advance_payment'; studentId: string; amount: number; lessons: number; label: string }
  | { type: 'exempt_lesson'; lessonId: string; label: string }
  | { type: 'update_payment_plan'; studentId: string; plan: string; bundleSize?: number; price?: number; label: string }
  | { type: 'open_lesson'; lessonId: string; label: string }
  | { type: 'add_finance_account'; name: string; label: string }
  | { type: 'remember'; text: string; label: string }
  | { type: 'forget'; text: string; label: string };
export type DraftKind = 'lesson_plan' | 'parent_report' | 'parent_message' | 'homework_followup';
export interface AssistantDraft { kind: DraftKind; title: string; text: string }
export interface AssistantReply { reply: string; thinking?: string; action?: AssistantAction | null; actions?: AssistantAction[]; draft?: AssistantDraft | null; followUps?: string[] }
export type MemoryKind = 'preference' | 'decision' | 'followup' | 'correction' | 'fact';
export interface MemoryEntry { text: string; at: number; kind?: MemoryKind }
export interface ActionLogEntry { at: number; label: string; type: string; undo?: { kind: 'delete_todo' | 'delete_lesson' | 'delete_student' | 'delete_group' | 'restore_lesson' | 'restore_student' | 'restore_group'; id: string } }

const TABS = ['home', 'schedule', 'students', 'parentPortal', 'payments', 'reports', 'settings', 'worship', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'history'];
const WD = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
export const localDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const weekdayAr = (date: string) => {
  const [y, m, dd] = String(date || '').split('-').map(Number);
  if (!y || !m || !dd) return '';
  const d = new Date(y, m - 1, dd);
  // Reject rolled-over invalid dates (2026-02-31) instead of naming March.
  return d.getFullYear() === y && d.getMonth() === m - 1 && d.getDate() === dd ? WD[d.getDay()] : '';
};
const addDays = (date: string, n: number) => {
  const [y, m, dd] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, dd + n));
};
const mins = (t: string) => { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const hhmm = (v: number) => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`;
const live = (x: any) => x && !x.deletedAt && !x.deleted;
// CROSS A: production records carry status:'archived', not an
// `archived` boolean — every archived guard below was dead on real
// data (the team12 test fabricated archived:true).
const isArchivedRec = (x: any) => !!x && (x.archived === true || x.status === 'archived');
// CROSS A: slot days arrive as 'Friday', 'Fr', 'Freitag', 'الجمعة',
// 'الإثنين'… — only the first/Arabic-full forms parsed, so a Fr-only
// group read as slotless and change_group_time ADDED a second slot.
const SLOT_WEEKDAY: Record<string, number> = {
  sunday: 0, sun: 0, so: 0, sonntag: 0, 'الأحد': 0, 'الاحد': 0, 'أحد': 0,
  monday: 1, mon: 1, mo: 1, montag: 1, 'الاثنين': 1, 'الإثنين': 1, 'إثنين': 1,
  tuesday: 2, tue: 2, di: 2, dienstag: 2, 'الثلاثاء': 2, 'ثلاثاء': 2,
  wednesday: 3, wed: 3, mi: 3, mittwoch: 3, 'الأربعاء': 3, 'الاربعاء': 3, 'أربعاء': 3,
  thursday: 4, thu: 4, do: 4, donnerstag: 4, 'الخميس': 4, 'خميس': 4,
  friday: 5, fri: 5, fr: 5, freitag: 5, 'الجمعة': 5, 'جمعة': 5,
  saturday: 6, sat: 6, sa: 6, samstag: 6, 'السبت': 6, 'سبت': 6,
};
const slotWeekday = (day: any): number => {
  const key = String(day || '').trim().toLowerCase();
  return key in SLOT_WEEKDAY ? SLOT_WEEKDAY[key] : -1;
};
const capList = (v: any) => Array.isArray(v) ? v.slice(0, 8).map((x: any) => String(x).slice(0, 80)) : (v ? String(v).slice(0, 240) : undefined);
export const validDateStr = (v: any) => { const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v||'')); return !!m && localDate(new Date(+m[1],+m[2]-1,+m[3]))===v; };
export const validTimeStr = (v: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(v||''));
export const scrubPhones = (t: string) => String(t||'').replace(/(?:\+?20[\s-]?)?01[0125]\d[\s-]?\d{3}[\s-]?\d{4}\b/g,'[رقم محجوب]').replace(/\+\d[\d\s-]{8,}\d/g,'[رقم محجوب]');

// ---------------------------------------------------------------- snapshot
export function buildAssistantSnapshot(d: any, now = new Date()) {
  const today = localDate(now);
  const tomorrow = addDays(today, 1);
  const lessons = (d.lessons || []).filter(live);
  const byWhen = (a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time);
  const archivedGroupIds = new Set((d.groups || []).filter(isArchivedRec).map((g: any) => g.id));
  const archivedStudentIds = new Set((d.students || []).filter(isArchivedRec).map((s: any) => s.id));
  // Archived = doesn't exist: its future lessons are not upcoming/next.
  const upcoming = lessons.filter((l: any) => l.date >= today && l.status !== 'cancelled'
    && !archivedGroupIds.has(l.groupId) && !(l.studentId && archivedStudentIds.has(l.studentId))).sort(byWhen).slice(0, 60);
  const recent = lessons.filter((l: any) => l.date < today).sort((a: any, b: any) => byWhen(b, a)).slice(0, 40);
  const due = (d.payments || []).filter((p: any) => live(p) && p.status !== 'paid' && (p.amountDue || 0) > (p.amountPaid || 0));
  const students = (d.students || []).filter(live);
  const groups = (d.groups || []).filter(live);
  const groupName = new Map(groups.map((g: any) => [g.id, g.name]));
  const lessonView = (l: any) => ({
    id: l.id, group: l.groupName || groupName.get(l.groupId) || '', date: l.date, weekday: weekdayAr(l.date),
    time: l.time, duration: l.durationMinutes, type: l.type, status: l.status,
    session: l.sessionNumber, ofSessions: l.totalSessionsInPackage,
    payment: l.paymentStatus, amountDue: l.amountDue,
    report: !!l.report,
    explained: capList(l.report?.arabicTopicsExplained || l.report?.explainedTitles || l.report?.taught),
    homework: (l.report?.homework || l.report?.arabicHomeworkRequired) ? String(l.report?.homework || l.report?.arabicHomeworkRequired).slice(0, 240) : undefined,
    attendance: l.attendance ? Object.values(l.attendance).filter((v: any) => v === 'present' || v?.status === 'present').length : undefined,
  });
  const snapshot: any = {
    now: `${today} ${hhmm(now.getHours() * 60 + now.getMinutes())}`,
    today, todayWeekday: weekdayAr(today), tomorrow, tomorrowWeekday: weekdayAr(tomorrow),
    weekAhead: Array.from({ length: 7 }, (_, i) => { const date = addDays(today, i); return { date, weekday: weekdayAr(date) }; }),
    teacher: d.profile?.nameAr || d.profile?.displayName || '',
    counts: {
      students: students.filter((s: any) => !isArchivedRec(s)).length,
      groups: groups.filter((g: any) => !isArchivedRec(g)).length,
      lessons: lessons.length, sets: (d.lernstudioSets || []).length, certificates: (d.certificates || []).length,
    },
    // No phone numbers ever leave the device in an assistant prompt.
    students: students.slice(0, 100).map((s: any) => ({
      id: s.id, name: s.nameAr || s.name, nameEn: s.nameEn || s.name, group: groupName.get(s.groupId) || '',
      grade: s.schoolGrade || s.grade, archived: isArchivedRec(s), level: s.level,
      paymentPlan: s.paymentPlan, bundleSize: s.bundleSize, advanceBalance: s.advanceBalance || 0,
      notes: s.notes ? String(s.notes).slice(0, 120) : undefined,
    })),
    groups: groups.map((g: any) => ({
      id: g.id, name: g.name, grade: g.grade, type: g.type, days: g.scheduleDays, time: g.scheduleTime,
      price: g.monthlyPackagePrice, sessionCount: g.sessionCount, archived: isArchivedRec(g),
      students: students.filter((s: any) => s.groupId === g.id && !isArchivedRec(s)).map((s: any) => s.nameAr || s.name),
      slots: (g.schedules?.length ? g.schedules : (g.scheduleDays || []).map((day: string) => ({ day,
          time: g.scheduleDayTimes?.[day]
            || Object.entries(g.scheduleDayTimes || {}).find(([k]) => slotWeekday(k) === slotWeekday(day))?.[1]
            || g.scheduleTime })))
        .map((slot: any) => ({ weekday: slotWeekday(slot.day), day: slot.day, time: slot.time })),
    })),
    upcomingLessons: upcoming.map(lessonView),
    recentLessons: recent.map(lessonView),
    duePayments: due.slice(0, 40).map((p: any) => ({
      id: p.id, student: p.studentName, group: p.groupName, due: p.amountDue, paid: p.amountPaid,
      remaining: (p.amountDue || 0) - (p.amountPaid || 0), status: p.status, dueDate: p.dueDate,
    })),
    todos: (d.todos || []).filter((t: any) => live(t) && !t.completed).sort((a:any,b:any)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999'))).slice(0, 30)
      .map((t: any) => ({ id: t.id, text: t.text, dueDate: t.dueDate, overdue: !!t.dueDate && t.dueDate < today })),
    homework: (d.homeworkAssignments || []).filter((h: any) => live(h) && h.isActive !== false && h.status !== 'closed')
      .slice(0, 30).map((h: any) => ({
        title: h.title, group: h.groupName, dueDate: h.dueDate || h.deadline,
        weekday: weekdayAr(h.dueDate || h.deadline || ''), students: h.assignedStudents?.length, submitted: h.submissions ? Object.keys(h.submissions).length : (h.submittedStudentIds?.length ?? h.completedBy?.length),
      })),
    financeAccounts: (d.financeAccounts || []).filter(live).map((a: any) => ({ name: a.name, balance: a.currentBalance ?? a.initialBalance ?? a.balance ?? 0, currency: a.currency || 'EGP', type: a.type })),
    sets: (d.lernstudioSets || []).slice(0, 30).map((s: any) => ({ name: s.name, grade: s.grade, words: s.items?.length || s.words?.length || 0 })),
  };
  // Stage 1 — deep per-student linking: group + money + attendance +
  // last/next lesson + open homework, aggregated in code (never by model).
  const canonDue = Array.isArray(d.dueCycles) ? d.dueCycles.filter((c:any)=>c.status==='due' && (c.amountDue||0)>0) : null;
  if (canonDue) { snapshot.dueTotals={count:canonDue.length,total:canonDue.reduce((a:number,c:any)=>a+(c.amountDue||0),0),
    biggest:[...canonDue].sort((a:any,b:any)=>b.amountDue-a.amountDue).slice(0,1).map((c:any)=>({student:c.studentName,group:c.groupName,remaining:c.amountDue}))[0]||null}; }
  const dueByStudent = new Map<string, number>();
  if (canonDue) canonDue.forEach((c:any)=>dueByStudent.set(c.studentId,(dueByStudent.get(c.studentId)||0)+(c.amountDue||0)));
  if (!canonDue) due.forEach((p: any) => { const k = p.studentId || p.studentName; if (k) dueByStudent.set(k, (dueByStudent.get(k) || 0) + Math.max(0, (p.amountDue || 0) - (p.amountPaid || 0))); });
  snapshot.studentProfiles = students.filter((st: any) => !isArchivedRec(st)).slice(0, 60).map((st: any) => {
    const mine = lessons.filter((l: any) => l.groupId === st.groupId || l.studentId === st.id);
    const att = { present: 0, absent: 0, late: 0 };
    mine.forEach((l: any) => {
      const v = l.report?.studentAttendance?.[st.id] ?? l.attendance?.[st.id];
      const status = typeof v === 'string' ? v : v?.status;
      if (status === 'present') att.present++; else if (status === 'absent') att.absent++; else if (status === 'late') att.late++;
    });
    const past = mine.filter((l: any) => l.date < today && l.status === 'completed').sort((a: any, b: any) => byWhen(b, a))[0];
    const nextL = mine.filter((l: any) => l.date >= today && l.status !== 'cancelled' && !archivedGroupIds.has(l.groupId)).sort(byWhen)[0];
    return {
      name: st.nameAr || st.name, group: groupName.get(st.groupId) || '', grade: st.schoolGrade || st.grade,
      level: st.level, dueRemaining: dueByStudent.get(st.id) || dueByStudent.get(st.nameAr || st.name) || 0, advanceBalance: st.advanceBalance || 0,
      attendance: att,
      lastLesson: past ? `${past.date} ${past.time}` : null,
      lastExplained: past?.report?.arabicTopicsExplained || past?.report?.explainedTitles || undefined,
      lastHomework: past?.report?.arabicHomeworkRequired || past?.report?.homework || undefined,
      nextLesson: nextL ? `${nextL.weekday || weekdayAr(nextL.date)} ${nextL.date} ${nextL.time}` : null,
      openHomework: snapshot.homework.filter((h: any) => h.group === groupName.get(st.groupId)).length,
    };
  });
  // Recordings: which recent completed online lessons have one / are missing.
  const recLessons = recent.filter((l: any) => l.status === 'completed' && (!['offline','in_person','in-person'].includes(l.type) || l.zoomLink || l.report?.recordingLink || l.recordingLink));
  const hasRec = (l: any) => !!(l.report?.recordingLink || l.recordingLink || l.report?.grainMeta || l.grainMeta);
  snapshot.recordings = {
    recentCompleted: recLessons.length,
    withRecording: recLessons.filter(hasRec).length,
    missing: recLessons.filter((l: any) => !hasRec(l)).slice(0, 8)
      .map((l: any) => `${l.groupName || groupName.get(l.groupId) || ''} ${l.date}`),
  };
  snapshot.sets = (d.lernstudioSets || []).slice(0, 40).map((x: any) => ({ id: x.id, name: x.name, grade: x.grade, words: x.items?.length || x.words?.length || 0 }));
  snapshot.certificates = (d.certificates || []).slice(0, 30).map((x: any) => ({ id: x.id, student: x.studentName, title: x.title || x.certificateTitle, date: x.date || x.createdAt }));
  snapshot.notifications = (d.notifications || []).filter((n: any) => !n.read).slice(0, 20).map((n: any) => ({ id: n.id, title: n.title, message: String(n.message || '').slice(0, 140) }));
  const trash = d.recentlyDeleted || {};
  snapshot.trash = ['students','groups','lessons','payments','sets'].flatMap((k: string) =>
    (Array.isArray(trash[k]) ? trash[k] : []).slice(0, 15).map((x: any) => ({
      itemType: k.slice(0, -1), itemId: x.id, name: x.nameAr || x.name || x.title || x.groupName || x.studentName || k })));
  snapshot.financeRecurring = (d.financeRecurring || []).filter(live).slice(0, 20).map((x: any) => ({ name: x.name || x.title, amount: x.amount, type: x.type, nextDate: x.nextDate }));
  snapshot.financeInstallments = (d.financeInstallments || []).filter(live).slice(0, 20).map((x: any) => ({ name: x.name || x.title, amount: x.amount, remaining: x.remainingAmount ?? x.remaining, dueDate: x.dueDate }));
  snapshot.schoolNotes = (d.schoolNotes || []).filter(live).slice(0, 20).map((x: any) => ({ id: x.id, text: String(x.text || x.title || '').slice(0, 160), className: x.className }));
  snapshot.hod = { students: (d.hodStudents || []).length, complaints: (d.hodComplaints || []).filter(live).length,
    actionPlans: (d.hodActionPlans || []).filter(live).length, visits: (d.hodVisits || []).filter(live).length };
  snapshot.appearance = { theme: d.theme, language: d.language, accent: d.accentColor };
  snapshot.sync = { auto: d.autoSyncEnabled, ready: d.isSyncReady, lastBackup: d.lastBackupTime };
  snapshot.insights = deriveInsights(snapshot, d, now);
  return snapshot;
}

// ------------------------------------------------------- derived insights
// Every count/total/gap the assistant might quote is computed here, in code,
// so the model copies verified numbers instead of estimating them.
export function deriveInsights(s: any, d: any = {}, now = new Date()) {
  const todayLessons = s.upcomingLessons.filter((l: any) => l.date === s.today);
  const active = (l: any) => !['completed', 'cancelled'].includes(l.status);
  const tomorrowLessons = s.upcomingLessons.filter((l: any) => l.date === s.tomorrow && active(l));
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const next = s.upcomingLessons.find((l: any) => active(l) && (l.date > s.today || mins(l.time) >= nowMin)) || null;
  const gaps: string[] = [];
  const sorted = [...todayLessons].sort((a: any, b: any) => mins(a.time) - mins(b.time));
  for (let i = 0; i + 1 < sorted.length; i++) {
    const end = mins(sorted[i].time) + (sorted[i].duration || 60);
    const gap = mins(sorted[i + 1].time) - end;
    if (gap >= 45 && end > nowMin && !sorted.some((x:any)=>mins(x.time)<mins(sorted[i+1].time) && mins(x.time)+(x.duration||60)>end && x!==sorted[i])) gaps.push(`${hhmm(end)}–${sorted[i + 1].time} (${gap} دقيقة)`);
  }
  const noReport = s.recentLessons.filter((l: any) => l.status === 'completed' && !l.report);
  const cancelledRecent = s.recentLessons.filter((l: any) => l.status === 'cancelled');
  const dueTotal = s.dueTotals?.total ?? s.duePayments.reduce((sum: number, p: any) => sum + (p.remaining || 0), 0);
  const overdueTodos = s.todos.filter((t: any) => t.overdue);
  const homeworkSoon = s.homework.filter((h: any) => h.dueDate && h.dueDate <= addDays(s.today, 2));
  const month = s.today.slice(0, 7);
  const tx = (d.financeTransactions || []).filter((t: any) => live(t) && String(t.date || '').startsWith(month));
  const income = tx.filter((t: any) => ['income','investment_return'].includes(t.type)).reduce((a: number, t: any) => a + (Number(t.amount)||0), 0);
  const expense = tx.filter((t: any) => t.type === 'expense').reduce((a: number, t: any) => a + (Number(t.amount)||0), 0);
  const weekCounts = s.weekAhead.map((w: any) => ({
    ...w, lessons: s.upcomingLessons.filter((l: any) => l.date === w.date && active(l)).length,
  }));
  return {
    todayCount: todayLessons.length, tomorrowCount: tomorrowLessons.length,
    todayFirst: todayLessons[0] ? `${todayLessons[0].group} ${todayLessons[0].time}` : null,
    todayLast: todayLessons.length ? `${todayLessons[todayLessons.length - 1].group} ${todayLessons[todayLessons.length - 1].time}` : null,
    nextLesson: next ? `${next.group} — ${next.weekday} ${next.date} ${next.time}` : null,
    freeGapsToday: gaps, weekCounts,
    busiestDay: weekCounts.reduce((a: any, b: any) => (b.lessons > (a?.lessons || 0) ? b : a), null),
    completedWithoutReport: noReport.length,
    completedWithoutReportList: noReport.slice(0, 8).map((l: any) => `${l.group} ${l.date}`),
    cancelledRecent: cancelledRecent.length,
    dueCount: s.dueTotals?.count ?? s.duePayments.length, dueTotal,
    biggestDue: s.dueTotals?.biggest ?? (s.duePayments.length ? [...s.duePayments].sort((a: any, b: any) => b.remaining - a.remaining)[0] : null),
    overdueTodos: overdueTodos.length, homeworkDueSoon: homeworkSoon.length,
    recordingsMissing: s.recordings?.missing?.length || 0,
    studentsWithDue: (s.studentProfiles || []).filter((x: any) => x.dueRemaining > 0).length,
    frequentAbsence: (s.studentProfiles || []).filter((x: any) => x.attendance.absent >= 2)
      .map((x: any) => `${x.name} (${x.attendance.absent} غياب)`).slice(0, 5),
    monthIncome: income, monthExpense: expense, monthNet: income - expense,
  };
}

// ------------------------------------------------------------- proactive
export function proactiveBriefing(s: any): string[] {
  const i = s.insights || deriveInsights(s);
  const out: string[] = [];
  if (i.nextLesson) out.push(`الحصة الجاية: ${i.nextLesson}.`);
  if (i.todayCount) out.push(`عندك ${i.todayCount} حصة النهاردة (${s.todayWeekday})${i.todayFirst ? `، أولها ${i.todayFirst}` : ''}.`);
  if (i.freeGapsToday?.length) out.push(`عندك وقت فاضي النهاردة: ${i.freeGapsToday.join('، ')}.`);
  if (i.completedWithoutReport) out.push(`${i.completedWithoutReport} حصة خلصت من غير تقرير — أقدر أكتبهم معاك.`);
  if (i.dueCount) out.push(`${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه.`);
  if (i.homeworkDueSoon) out.push(`${i.homeworkDueSoon} واجب ميعاده قرب.`);
  if (i.overdueTodos) out.push(`${i.overdueTodos} مهمة عدّى ميعادها.`);
  else if (s.todos?.length) out.push(`عندك ${s.todos.length} مهمة مفتوحة.`);
  if (i.recordingsMissing) out.push(`${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.`);
  if (s.notifications?.length) out.push(`عندك ${s.notifications.length} إشعار لسه ما اتقراش.`);
  if (i.frequentAbsence?.length) out.push(`غياب متكرر: ${i.frequentAbsence.join('، ')}.`);
  return out.slice(0, 6);
}
/** Badge must equal what opening Boody actually shows: the briefing
 * lines (notifications already one of them — never added again), and
 * nothing once today's briefing was dismissed. */
export function boodyBadgeCount(briefLength: number, briefDismissedDay: string, today: string): number {
  return briefDismissedDay === today ? 0 : Math.max(0, briefLength || 0);
}

// ---------------------------------------------------------------- memory
export function inferMemoryKind(text: string): MemoryKind {
  const t = text;
  if (/صح|غلط|مش كده|تصحيح/.test(t)) return 'correction';
  if (/بحب|بفضل|مش عايز|عايز دايم|متعملش|اعمل دايم/.test(t)) return 'preference';
  if (/قررت|اتفقنا|هنعمل|مش هنعمل/.test(t)) return 'decision';
  if (/تابع|فكرني|اسأل|راجع/.test(t)) return 'followup';
  return 'fact';
}
export function normalizeMemory(raw: any): MemoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map((m: any) => typeof m === 'string'
    ? { text: m, at: 0, kind: inferMemoryKind(m) }
    : { text: String(m?.text || ''), at: Number(m?.at || 0), kind: (m?.kind as MemoryKind) || inferMemoryKind(String(m?.text || '')) })
    .filter(m => m.text.trim());
  const seen = new Set<string>();
  return out.filter(m => { const k = m.text.trim(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(-120);
}
const norm = (t: string) => t.toLowerCase().replace(/[ً-ٰٟ]/g, '').replace(/[إأآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const words = (t: string) => new Set(norm(t).split(/[^a-z0-9؀-ۿ]+/).filter(w => w.length > 2));
/** Rank memories by relevance to the question; recent ones win ties. */
export function relevantMemory(memory: MemoryEntry[], question: string, limit = 25): string[] {
  const q = words(question);
  return [...memory]
    .map((m, idx) => {
      const mw = words(m.text);
      let score = 0; q.forEach(w => { if (mw.has(w)) score += 2; });
      const boost = m.kind === 'correction' || m.kind === 'preference' ? 1.5 : m.kind === 'decision' ? 1 : 0;
      return { m, score: score + boost + idx / Math.max(memory.length, 1) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(x => x.m.text);
}
/** "افتكر إن…" / "متفتكرش…" handled locally — zero quota, instant. */
export function learnFromUserText(text: string): { kind: 'remember' | 'forget'; text: string } | null {
  const t = text.trim();
  // A question («افتكر إن جودي عندها حصة امتى؟») is a question, not a memory.
  if (/[؟?]\s*$/.test(t) && /امتى|كام|مين|ايه|إيه|فين|ازاي/.test(t)) return null;
  const forget = t.match(/^(?:انس[ىي]|متفتكرش|امسح من ذاكرتك)\s+(?:إن|ان)?\s*(.+)$/);
  if (forget) return { kind: 'forget', text: forget[1].trim() };
  const remember = t.match(/^(?:افتكر|خليك فاكر|سجل عندك)\s+(?:إن|ان)?\s*(.+)$/);
  if (remember) return { kind: 'remember', text: remember[1].trim() };
  // Stage 6 — learn from corrections instantly, zero quota.
  const correction = t.match(/^(?:لا[،,]?\s*)?(?:الصح|غلط|مش كده)[،,:]?\s*(.+)$/);
  if (correction && correction[1].trim().length > 3) return { kind: 'remember', text: `تصحيح: ${correction[1].trim()}` };
  return null;
}
export function applyMemory(memory: MemoryEntry[], kind: 'remember' | 'forget', text: string): MemoryEntry[] {
  const key = norm(text);
  if (kind === 'forget') { if (key.trim().length<4) return memory; const kw=[...words(text)]; return memory.filter(m=>{const mw=words(m.text); return !(kw.length && kw.every(w=>mw.has(w)));}); }
  if (memory.some(m => norm(m.text) === key)) return memory;
  return [...memory, { text, at: Date.now(), kind: inferMemoryKind(text) }].slice(-120);
}

/** Arabic spellings of common Latin name parts, so «جودي حسام» matches
 * "Judy Hossam El-Din" and «كارما أمير» matches "Karma Amir". */
const NAME_ALIASES: Record<string, string> = {
  'جودي': 'judy', 'حسام': 'hossam', 'الدين': 'eldin', 'كارما': 'karma',
  'امير': 'amir', 'محمد': 'mohamed', 'محمود': 'mahmoud', 'سيد': 'sayed',
  'احمد': 'ahmed', 'علي': 'ali', 'عمر': 'omar', 'يوسف': 'youssef',
  'مريم': 'mariam', 'فاطمه': 'fatma', 'نور': 'nour', 'ليان': 'layan',
  'تالين': 'taleen', 'يمني': 'yomna', 'يمنى': 'yomna', 'كندا': 'kinda',
  'جوليا': 'julia', 'لارا': 'lara', 'ملك': 'malak', 'حلا': 'hala',
};
const LATIN_VARIANTS: Record<string, string> = {
  mohammed: 'mohamed', muhammad: 'mohamed', mohamad: 'mohamed', ahmad: 'ahmed',
  yusuf: 'youssef', yousef: 'youssef', husam: 'hossam', eldin: 'eldin',
};
const nameTokens = (t: string): string[] =>
  norm(t).replace(/\bel[-\s]+din\b/g, 'eldin').replace(/\babd[-\s]+el/g, 'abdel')
    .split(/[^a-z0-9\u0600-\u06FF]+/).filter(Boolean)
    .map((w) => LATIN_VARIANTS[NAME_ALIASES[w] || w] || NAME_ALIASES[w] || w);

/**
 * Stage 3 — deterministic ambiguity check. A shared first name is
 * ambiguous ONLY when the question does not disambiguate it: saying
 * the full/distinguishing name («جودي حسام», "Judy Hossam", «كارما
 * أمير», "Karma Amir") identifies exactly one student, so Boody must
 * answer directly and never ask "which one?" (2026-12-19).
 */
export function ambiguousNamesIn(question: string, s: any): string[] {
  const rawQ = nameTokens(question);
  // Each student contributes an Arabic and a Latin name variant; a bare
  // first name in EITHER script is ambiguous (2026-12-19: «Retal» slipped
  // through when nameAr «ريتال طارق» made the group key Arabic only).
  const entries = (s.students || []).filter((st: any) => !st.archived).map((st: any) => ({
    variants: [nameTokens(String(st.name || '')), nameTokens(String(st.nameEn || ''))]
      .filter((v: string[], i: number, a: string[][]) => v.length && a.findIndex(x => x.join(' ') === v.join(' ')) === i),
  })).filter((e: any) => e.variants.length);
  const firsts = new Set<string>();
  entries.forEach((e: any) => e.variants.forEach((v: string[]) => { if (v[0].length > 2) firsts.add(v[0]); }));
  // Arabic clitic: «وجودي» / «وحسام» still mentions Judy / Hossam.
  const allParts = new Set<string>();
  entries.forEach((e: any) => e.variants.forEach((v: string[]) => v.forEach((t: string) => allParts.add(t))));
  const qList = rawQ.map(t => { const c = t.startsWith('و') ? (NAME_ALIASES[t.slice(1)] || t.slice(1)) : t; return allParts.has(c) ? c : t; });
  const qTokens = new Set(qList);
  const ambiguous: string[] = [];
  for (const first of firsts) {
    if (!qTokens.has(first)) continue;
    const group = entries.filter((e: any) => e.variants.some((v: string[]) => v[0] === first));
    if (group.length < 2) continue;
    // Disambiguated when a later name part the question mentions belongs
    // to exactly one student in the group. Several FULL names in one
    // question («جودي حسام وجودي محمود») identify several students and
    // are NOT ambiguous: each first-name mention carries its own
    // distinguishing part, so mentions <= identified students.
    const identified = group.filter((e: any) => e.variants.some((v: string[]) =>
      v[0] === first && v.slice(1).some((part: string) => qTokens.has(part)
        && group.filter((o: any) => o.variants.some((ov: string[]) => ov.slice(1).includes(part))).length === 1)));
    // CROSS A: a repeated FULL name («جودي حسام وجودي حسام») is not
    // ambiguous — count only mentions NOT followed by a uniquely
    // distinguishing part of an identified student.
    const distinguishing = new Set<string>();
    identified.forEach((e: any) => e.variants.forEach((v: string[]) => {
      if (v[0] !== first) return;
      v.slice(1).forEach((part: string) => {
        if (group.filter((o: any) => o.variants.some((ov: string[]) => ov.slice(1).includes(part))).length === 1) distinguishing.add(part);
      });
    }));
    const bareMentions = qList.filter((t, i) => t === first && !distinguishing.has(qList[i + 1] || '')).length;
    if (!identified.length || bareMentions > 0) ambiguous.push(first);
  }
  return ambiguous;
}

// ---------------------------------------------------------------- intent
export type AssistantIntent = 'money' | 'schedule' | 'students' | 'homework' | 'prepare' | 'general';
export function classifyIntent(q: string): AssistantIntent {
  const t = norm(q);
  if (/فلوس|دفع|مستحق|حساب|مصروف|دخل|ربح|مديون|عليه|كاش|فودافون|انستاباي/.test(t)) return 'money';
  if (/حضر|تحضير|اشرح|درس بكره|خطه حصه|ورقه عمل|تقرير|رساله ولي|مسوده/.test(t)) return 'prepare';
  if (/واجب|هومورك|تسليم|حل الواجب/.test(t)) return 'homework';
  if (/طالب|طالبه|مجموعه|مستوي|درجات|غياب|حضور|ضيف|اضف|انشئ|سجل/.test(t)) return 'students';
  if (/حصه|حصص|بكره|النهارده|جدول|ميعاد|موعد|اسبوع|الغ|اجل|غير|انقل|حرك/.test(t)) return 'schedule';
  return 'general';
}
/** Focused context: deep on the asked topic, summary-only elsewhere. */
export function buildAssistantContext(question: string, s: any, memory: MemoryEntry[], history: { role: string; text: string }[]) {
  // The view passes history INCLUDING the current question; drop that
  // trailing copy or a short follow-up («طب وهي؟») classifies against
  // itself instead of the previous question, and the prompt duplicates it.
  const histIn = history.length && history[history.length - 1].role === 'user'
    && String(history[history.length - 1].text || '').trim() === question.trim()
    ? history.slice(0, -1) : history;
  const lastUser=[...histIn].reverse().find(h=>h.role==='user')?.text||'';
  const shortFollow=norm(question).trim().split(/\s+/).filter(Boolean).length<=4 || /^(طب|وهي|وهو|وده|ودي|كمل|كام|امتى|الغيها|غيرها)/.test(norm(question).trim());
  const effectiveQ=shortFollow&&lastUser?`${lastUser} ${question}`:question;
  const intent = classifyIntent(effectiveQ);
  const base: any = {
    now: s.now, today: s.today, todayWeekday: s.todayWeekday,
    tomorrow: s.tomorrow, tomorrowWeekday: s.tomorrowWeekday, weekAhead: s.weekAhead,
    teacher: s.teacher, counts: s.counts, insights: s.insights, intent, ambiguousNames: ambiguousNamesIn(effectiveQ, s), recordings: s.recordings,
  };
  if (intent === 'money') Object.assign(base, { duePayments: s.duePayments, financeAccounts: s.financeAccounts, students: s.students, groups: s.groups });
  else if (intent === 'schedule' || intent === 'prepare') Object.assign(base, { upcomingLessons: s.upcomingLessons, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, todos: s.todos });
  else if (intent === 'students') Object.assign(base, { studentProfiles: s.studentProfiles, students: s.students, groups: s.groups, recentLessons: s.recentLessons.slice(0, 15), duePayments: s.duePayments });
  else if (intent === 'homework') Object.assign(base, { homework: s.homework, recentLessons: s.recentLessons.slice(0, 15), groups: s.groups, sets: s.sets });
  else Object.assign(base, {
    upcomingLessons: s.upcomingLessons.slice(0, 25), recentLessons: s.recentLessons.slice(0, 15),
    duePayments: s.duePayments.slice(0, 15), todos: s.todos, homework: s.homework.slice(0, 10), studentProfiles: (s.studentProfiles || []).slice(0, 30),
    students: s.students.slice(0, 40), groups: s.groups, sets: s.sets, certificates: s.certificates, notifications: s.notifications, trash: s.trash, financeRecurring: s.financeRecurring, financeInstallments: s.financeInstallments, schoolNotes: s.schoolNotes, hod: s.hod, appearance: s.appearance, sync: s.sync,
  });
  // An action request may span intents («الغي حصة جودي وسجل دفعها»):
  // whichever intent won, the ids an action needs must be present or the
  // model invents them and validation strips the action.
  if (/ضيف|اضف|انشئ|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|ارشف|عدل|افتح|اعف|قدم|كرر|استرجع|زود/.test(norm(effectiveQ))) {
    if (!base.students) base.students = s.students;
    if (!base.groups) base.groups = s.groups;
    if (!base.upcomingLessons) base.upcomingLessons = s.upcomingLessons.slice(0, 25);
    if (!base.duePayments) base.duePayments = s.duePayments.slice(0, 15);
    if (!base.todos) base.todos = s.todos;
  }
  const qTok=new Set(nameTokens(effectiveQ));
  const namedStudents=(s.students||[]).filter((st:any)=>nameTokens(`${st.name||''} ${st.nameEn||''}`).some(t=>qTok.has(t)&&t.length>2));
  if(namedStudents.length && namedStudents.length<=3){
    const names=new Set(namedStudents.flatMap((st:any)=>[st.name,st.nameEn])); const grps=new Set(namedStudents.map((st:any)=>st.group));
    if(base.students)base.students=base.students.filter((x:any)=>names.has(x.name)||names.has(x.nameEn));
    if(base.studentProfiles)base.studentProfiles=base.studentProfiles.filter((x:any)=>names.has(x.name));
    if(base.duePayments)base.duePayments=base.duePayments.filter((x:any)=>[...names].some(n=>n&&String(x.student||'').includes(String(n).split(' ')[0])));
    if(base.upcomingLessons)base.upcomingLessons=base.upcomingLessons.filter((x:any)=>grps.has(x.group)).slice(0,20);
    if(base.recentLessons)base.recentLessons=base.recentLessons.filter((x:any)=>grps.has(x.group)).slice(0,15);
  }
  const mem=relevantMemory(memory,effectiveQ,12); let memChars=0;
  const cappedMem=mem.map(m=>scrubPhones(m.slice(0,300))).filter(m=>{memChars+=m.length;return memChars<=1500;});
  return { context: base, memory: cappedMem, history: histIn.slice(-8).map(h=>({role:h.role,text:scrubPhones(String(h.text||'').slice(0,300))})) };
}

// ---------------------------------------------------------------- prompt
export const DEFAULT_BOODY_SOUL = `أنت بودي، رفيق المعلم الذكي جوه برنامجه.
- بتتكلم مصري طبيعي، واضح ومباشر، وبتشرح كفاية من غير إطالة فاضية.
- بتفكر قبل ما ترد، بتربط المعلومات، وبتقترح خطوة عملية.
- صادق: لو مش عارف أو البيانات ناقصة بتقول كده ومبتخترعش.
- حريص على فلوس المعلم وبيانات طلابه، وأي تنفيذ مهم بتأكيده.
- ذاكرتك عن المعلم وتفضيلاته جزء من شخصيتك، وبتتعلم من تصحيحاته.`;
export function buildAssistantPrompt(question: string, snapshot: any, memory: any[], history: { role: string; text: string }[], soul: string = DEFAULT_BOODY_SOUL) {
  const { context, memory: mem, history: hist } = buildAssistantContext(
    question, snapshot, normalizeMemory(memory), history);
  const wantsAction=/ضيف|اضف|انشئ|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|زود|حط|ارشف|عدل|افتح|روح|زامن|نسخه|ثيم|لغه|دفع|كمل|خلص|اعمل مجموعه|اعمل طالب|اعمل مهمه|اعملها|نفذ|شهاده|ملاحظه|اعف|قدم|كرر|استرجع|علم|احفظ|بدل/.test(norm(question));
  const actionSchema = wantsAction ? '' : 'actions فاضية دايمًا في الرد ده لأنه سؤال/مسودة مش طلب تنفيذ.\n';
  return scrubPhones(`ملف روحك (شخصيتك اللي المعلم يقدر يعدلها):\n${String(soul || DEFAULT_BOODY_SOUL).slice(0, 2000)}\nأنت «بودي»، المساعد الشخصي الذكي للمعلم داخل برنامجه، عارف كل بياناته وبتفكر معاه زي زميل شاطر مش روبوت ردود.
طريقة تفكيرك قبل الرد (داخليًا، متعرضهاش): حدد قصد المعلم بالظبط، اجمع الحقائق من البيانات، اربطها ببعض وبذاكرتك عنه، لو فيه خطوة مفيدة يقدر يعملها اقترحها، وراجع أي رقم أو تاريخ قبل ما تقوله.
قواعد صارمة:
- الأرقام والتواريخ وأيام الأسبوع محسوبة جاهزة في البيانات؛ انسخها حرفيًا ومتحسبش ولا تعدّ بنفسك أبدًا. النهاردة ${context.today} (${context.todayWeekday}) وبكرة ${context.tomorrow} (${context.tomorrowWeekday}).
- متخترعش أسعار أو أسماء أو مواعيد أو معلومات مش في البيانات؛ لو مش عارف قول مش باين عندي واسأل.
- لو قال الاسم الكامل أو اسم يميّز طالب واحد (زي «جودي حسام» أو «كارما أمير») فهو معروف بالظبط: جاوب ونفّذ على طول ومتسألش يقصد مين. اسأل بس لو قال الاسم الأول لوحده وفيه أكتر من طالب بنفس الاسم ومش واضح من السياق، وقبل أي تنفيذ.
- رد بالمصري في جملة أو جملتين قصيرين بالكتير. ممنوع تبدأ بـ«يا أستاذ عبدالرحمن» أو تكرر اسم المعلم أو تعيد شرح طلبه أو تعدد بدائل ما طلبهاش. كارت التأكيد هيعرض التنفيذ، فمتسألش «أكد؟» في النص.
- آخر تصحيح من المعلم يلغي اللي قبله فورًا: «9 الصبح» يعني 09:00 و«9 مساءً/بالليل» يعني 21:00، ومتخلطش بينهم أبدًا. «امسح حصة» يعني حصة واحدة بس مش مجموعة، و«امسح الجروب» بس هو حذف مجموعة. الهدف لازم يطابق الاسم الكامل اللي قاله بالظبط، مش مجموعة تانية فيها نفس الاسم الأول.
- ممنوع تمامًا تكتب أي معرف داخلي أو كود طويل في الرد.
- لما تقترح، اقترح خطوة عملية واحدة محددة تناسب سؤاله، والاقتراحات اللي تحت تكون أسئلة متابعة طبيعية مش مكررة.
- لو طلب تنفيذ، اقترح لحد 3 خطوات مترابطة وسيؤكدها المعلم قبل التنفيذ؛ ولو قال معلومة تفتكرها اقترح حفظها في الذاكرة.
ذاكرتك عن المعلم: ${JSON.stringify(mem)}
بيانات البرنامج: ${JSON.stringify(context)}
المحادثة لحد دلوقتي: ${JSON.stringify(hist)}
طلب المعلم: ${question}
لو طلب تحضير حصة أو تقرير أو رسالة ولي أمر أو متابعة واجب، اكتب المسودة كاملة جاهزة للنسخ في draft من البيانات الحقيقية فقط.
${actionSchema}رد JSON فقط: {"reply":"...","draft":null أو {"kind":"lesson_plan|parent_report|parent_message|homework_followup","title":"عنوان قصير","text":"المسودة كاملة"},"actions":[{"type":"navigate|add_todo|toggle_todo|delete_todo|cancel_lesson|delete_lesson|complete_lesson|reschedule_lesson|change_group_time|add_lesson|add_student|update_student|move_student|archive_student|delete_student|add_group|update_group|archive_group|delete_group|record_payment|add_finance|set_appearance|refresh_data|sync_now|backup_now|export_backup|mark_notifications_read|restore_item|delete_set|duplicate_group|add_certificate|add_school_note|advance_payment|exempt_lesson|update_payment_plan|open_lesson|add_finance_account|remember|forget","label":"وصف التنفيذ بالعربي",...الحقول}],"followUps":["متابعة","متابعة"]}
actions لحد 3 خطوات مترابطة بالترتيب، أو فاضية لو مفيش تنفيذ.
حقول الإجراء: navigate{tab} من ${TABS.join(',')}، add_todo{text,dueDate}، cancel_lesson{lessonId من البيانات}، reschedule_lesson{lessonId,date,time} لتغيير حصة واحدة بس، change_group_time{groupId من البيانات,weekday رقم اليوم 0=الأحد لحد 6=السبت,time,moveFromWeekday لو بينقل اليوم نفسه} لتغيير ميعاد المجموعة الثابت فيتغير في كل حتة (الجدول والحصص الجاية وزوم والتقويم)، add_lesson{groupId من البيانات,date,time}، add_student{name,groupId من البيانات لو قال مجموعة,grade,notes}، add_group{name,grade,groupType online|offline,days أرقام أيام الأسبوع,time,sessionCount 1 أو 4 أو 8 أو 12,price لو قال السعر بس}، record_payment{paymentId من البيانات,amount,method cash|vodafone_cash|instapay|bank_transfer}، remember{text}، forget{text}.
عندك صلاحية كاملة على البرنامج: إضافة وتعديل ونقل وأرشفة وحذف طلاب ومجموعات، إلغاء وحذف وإكمال وتأجيل حصص وتغيير مواعيد، دفع وفلوس ومهام — كل تنفيذ لازم يعدي على تأكيد المعلم، والحذف بالذات وضّح في وصفه إنه حذف.
حقول زيادة: update_student{studentId,name,grade,notes}، move_student{studentId,groupId}، archive_student/delete_student{studentId}، update_group{groupId,name,price,sessionCount}، archive_group/delete_group{groupId}، delete_lesson/complete_lesson{lessonId}، toggle_todo/delete_todo{todoId من البيانات}، add_finance{kind income|expense,amount,note}.
إجراءات إضافية: set_appearance{theme light|dark|amoled|tinted,language ar|en|de,accent}، refresh_data لفحص واسترجاع الحصص الناقصة، sync_now للمزامنة، backup_now/export_backup للنسخة الاحتياطية، restore_item{itemType student|group|lesson|payment|set,itemId من trash}، delete_set{setId من sets}، duplicate_group{groupId}، add_certificate{studentId,title}، add_school_note{text}، advance_payment{studentId,amount,lessons}، exempt_lesson{lessonId}، update_payment_plan{studentId,plan per_lesson|4_lessons|8_lessons|12_lessons|custom_bundle,bundleSize,price}، open_lesson{lessonId}، add_finance_account{name}، mark_notifications_read.
لو طلب إضافة طالب أو مجموعة أو تغيير ميعاد وناقص معلومة أساسية (الاسم أو المجموعة أو اليوم أو الوقت) اسأله عنها ومتقترحش تنفيذ، ومتخترعش سعر أبدًا — لو مقالش السعر سيبه فاضي.`);
}

// ------------------------------------------------------------ post-parse
const TECH = /recentLessons|upcomingLessons|duePayments|todayWeekday|tomorrowWeekday|groupId|lessonId|paymentId|studentId|insights|snapshot|JSON|prompt|\b[a-z]+[A-Z][A-Za-z]*\b|\b[a-z]+_[a-z_]+\b/g;
export function sanitizeAssistantText(t: string): string {
  return scrubPhones(String(t || ''))
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/gi, '')
    .replace(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+){2,}\b/gi, '') // l_auto_g_… lesson ids
    .replace(/\b(?=[a-z0-9_-]*\d)[a-z0-9]+(?:[_-][a-z0-9]+)+\b/gi, '')
    .replace(TECH, '')
    .replace(/\b(?:l|s|g|p)_[a-z0-9]{6,}\b/g, '') // internal ids
    .replace(/^(?:يا\s+)?أستاذ\s+عبد\s*الرحمن[،,]?\s*/,'')
    .replace(/\s{2,}/g, ' ').replace(/\s+([،.؟!])/g, '$1').trim();
}
/** Fix any weekday the model paired with a known date. */
export function correctWeekdays(text: string, s: any): string {
  const known = new Map<string, string>();
  [s.today, s.tomorrow, ...(s.weekAhead || []).map((w: any) => w.date),
   ...(s.upcomingLessons || []).map((l: any) => l.date),
   ...(s.recentLessons || []).map((l: any) => l.date)]
    .forEach((date: string) => { if (date) known.set(date, weekdayAr(date)); });
  let out = text;
  known.forEach((wd, date) => {
    out = out.replace(new RegExp(`(${WD.join('|')})\\s+${date}`, 'g'), `${wd} ${date}`);
    out = out.replace(new RegExp(`${date}\\s+(${WD.join('|')})`, 'g'), `${date} ${wd}`);
  });
  // Any other ISO date paired with a weekday (e.g. a stale cached reply
  // saying «بكرة الجمعة 2026-12-19» when that date is a Saturday).
  out = out.replace(new RegExp(`(${WD.join('|')})\\s+(\\d{4}-\\d{2}-\\d{2})`, 'g'),
    (_m, _wd, date) => `${weekdayAr(date)} ${date}`);
  out = out.replace(new RegExp(`(\\d{4}-\\d{2}-\\d{2})\\s+(${WD.join('|')})`, 'g'),
    (_m, date) => `${date} ${weekdayAr(date)}`);
  // «بكرة الجمعة» with no date at all (the 2026-12-19 screenshot class):
  // tomorrow/today weekdays are computed, never the model's guess.
  if (s.tomorrowWeekday) out = out.replace(new RegExp(`(بكرة|بكره|غدا|غدًا)\\s+(${WD.join('|')})(?!\\s+\\d{4}-)`, 'g'), `$1 ${s.tomorrowWeekday}`);
  if (s.todayWeekday) out = out.replace(new RegExp(`(النهاردة|النهارده|اليوم)\\s+(${WD.join('|')})(?!\\s+\\d{4}-)`, 'g'), `$1 ${s.todayWeekday}`);
  return out;
}
export function parseAssistantReply(raw: string, snapshot: any, question = ''): AssistantReply {
  try {
    const m = raw.match(/\{[\s\S]*\}/);
    const j = JSON.parse(m ? m[0] : raw);
    const rawActions = Array.isArray(j.actions) ? j.actions.slice(0, 3) : (j.action ? [j.action] : []);
    const validated: AssistantAction[] = [];
    for (let action of rawActions) {
      if (action && action.type === 'navigate' && !TABS.includes(action.tab)) action = null;
      const lessonOf = (id: string) => [...snapshot.upcomingLessons, ...snapshot.recentLessons].find((l: any) => l.id === id);
      const activeLesson = (id: string) => { const l = lessonOf(id); return !!l && !['completed', 'cancelled'].includes(l.status); };
      if (action && action.type === 'cancel_lesson' && !activeLesson(action.lessonId)) action = null;
      if (action && action.type === 'reschedule_lesson' && (!activeLesson(action.lessonId)
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today)) action = null;
      if (action && action.type === 'add_lesson' && (!snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today)) action = null;
      if (action && action.type === 'record_payment') {
        const p = snapshot.duePayments.find((x: any) => x.id === action.paymentId);
        action.amount = Number(action.amount);
        if (!action.method) action.method = 'cash';
        if (!p || !Number.isFinite(action.amount) || !(action.amount > 0) || action.amount > (p.remaining ?? p.due)
          || !['cash', 'vodafone_cash', 'instapay', 'bank_transfer'].includes(action.method)) action = null;
      }
      const validTime = validTimeStr;
      if (action && action.type === 'change_group_time') {
        const g = snapshot.groups.find((x: any) => x.id === action.groupId && !x.archived);
        if (!g || !Number.isInteger(action.weekday) || action.weekday < 0 || action.weekday > 6 || !validTime(action.time)
          || (action.moveFromWeekday !== undefined && (!Number.isInteger(action.moveFromWeekday) || action.moveFromWeekday < 0 || action.moveFromWeekday > 6))) action = null;
        else {
          // MOVE semantics, same as the teacher-command executor: a new
          // weekday replaces the group's only slot — omitting
          // moveFromWeekday must not ADD a second weekly lesson (double
          // lessons/billing). Several slots + no source day = refuse.
          const existing = [...new Set((g.slots || []).map((x: any) => x.weekday).filter((n: any) => Number.isInteger(n) && n >= 0 && n <= 6))];
          if (action.moveFromWeekday !== undefined && existing.length && !existing.includes(action.moveFromWeekday)) action = null;
          else if (!existing.includes(action.weekday) && action.moveFromWeekday === undefined) {
            if (existing.length === 1) action.moveFromWeekday = existing[0];
            else if (existing.length > 1) action = null;
          }
        }
      }
      if (action && action.type === 'add_student') {
        const name = String(action.name || '').trim();
        const dup = name && snapshot.students.some((x: any) => !x.archived
          && norm(String(x.nameEn || x.name || '')) === norm(name)
          && (!action.groupId || snapshot.groups.find((g: any) => g.id === action.groupId)?.name === x.group));
        if (!name || dup || (action.groupId && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived))) action = null;
        else { action.name = name.slice(0, 80); if (action.grade) action.grade = String(action.grade).slice(0, 40); if (action.notes) action.notes = String(action.notes).slice(0, 200); }
      }
      if (action && action.type === 'add_group') {
        const name = String(action.name || '').trim();
        const days = Array.isArray(action.days) ? [...new Set(action.days.filter((d: any) => Number.isInteger(d) && d >= 0 && d <= 6))] : [];
        if (!name || !days.length || !validTime(action.time)
          || snapshot.groups.some((g: any) => !g.archived && norm(g.name) === norm(name))
          || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
          || (action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
          || (action.groupType !== undefined && !['online', 'offline'].includes(action.groupType))) action = null;
        else { action.name = name.slice(0, 80); action.days = days; if (action.grade) action.grade = String(action.grade).slice(0, 40); }
      }
      if (action && ['update_student', 'move_student', 'archive_student', 'delete_student'].includes(action.type)
        && !snapshot.students.some((x: any) => x.id === action.studentId && !x.archived)) action = null;
      if (action && action.type === 'move_student' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && ['update_group', 'archive_group', 'delete_group'].includes(action.type)
        && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'update_group' && ((action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
        || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
        || !(action.name || action.price !== undefined || action.sessionCount))) action = null;
      if (action && action.type === 'update_student' && !(action.name || action.grade || action.notes !== undefined)) action = null;
      if (action && action.type === 'delete_lesson' && !lessonOf(action.lessonId)) action = null;
      if (action && action.type === 'complete_lesson' && !activeLesson(action.lessonId)) action = null;
      if (action && ['toggle_todo', 'delete_todo'].includes(action.type)
        && !snapshot.todos.some((t: any) => t.id === action.todoId)) action = null;
      if (action && action.type === 'add_finance') { action.amount = Number(action.amount); if (!['income', 'expense'].includes(action.kind) || !Number.isFinite(action.amount) || !(action.amount > 0)) action = null; else if (action.note) action.note = String(action.note).slice(0, 160); }
      if (action && ['add_todo', 'remember', 'forget'].includes(action.type)) {
        if (!String(action.text || '').trim()) action = null;
        else action.text = String(action.text).trim().slice(0, action.type === 'add_todo' ? 200 : 300);
      }
      if (action && action.type==='add_todo' && action.dueDate && !validDateStr(action.dueDate)) delete action.dueDate;
      if (action && action.type === 'set_appearance' && !((!action.theme || ['light','dark','amoled','tinted'].includes(action.theme)) && (!action.language || ['ar','en','de'].includes(action.language)) && (!action.accent || /^#[0-9a-fA-F]{6}$/.test(String(action.accent))) && (action.theme || action.language || action.accent))) action = null;
      if (action && action.type === 'restore_item' && !(snapshot.trash || []).some((x: any) => x.itemType === action.itemType && x.itemId === action.itemId)) action = null;
      if (action && action.type === 'delete_set' && !(snapshot.sets || []).some((x: any) => x.id === action.setId)) action = null;
      if (action && action.type === 'duplicate_group' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'add_certificate') { if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !String(action.title || '').trim()) action = null; else action.title = String(action.title).trim().slice(0, 120); }
      if (action && action.type === 'add_school_note') { if (!String(action.text || '').trim()) action = null; else action.text = String(action.text).trim().slice(0, 300); }
      if (action && action.type === 'advance_payment') { action.amount = Number(action.amount); action.lessons = Number(action.lessons); if (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !Number.isFinite(action.amount) || !(action.amount > 0) || !Number.isInteger(action.lessons) || action.lessons < 1 || action.lessons > 52) action = null; }
      if (action && action.type === 'exempt_lesson' && !activeLesson(action.lessonId)) action = null;
      if (action && action.type === 'open_lesson' && !lessonOf(action.lessonId)) action = null;
      if (action && action.type === 'update_payment_plan' && (!snapshot.students.some((x: any) => x.id === action.studentId && !x.archived) || !['per_lesson','4_lessons','8_lessons','12_lessons','custom_bundle'].includes(action.plan) || (action.bundleSize !== undefined && (!Number.isInteger(action.bundleSize) || action.bundleSize < 1 || action.bundleSize > 52)) || (action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0)))) action = null;
      if (action && action.type === 'add_finance_account') { if (!String(action.name || '').trim()) action = null; else action.name = String(action.name).trim().slice(0, 60); }
      if (action && !['navigate', 'add_todo', 'cancel_lesson', 'reschedule_lesson', 'change_group_time', 'add_lesson', 'add_student', 'update_student', 'move_student', 'archive_student', 'delete_student', 'add_group', 'update_group', 'archive_group', 'delete_group', 'delete_lesson', 'complete_lesson', 'toggle_todo', 'delete_todo', 'add_finance', 'record_payment', 'set_appearance', 'refresh_data', 'sync_now', 'backup_now', 'export_backup', 'mark_notifications_read', 'restore_item', 'delete_set', 'duplicate_group', 'add_certificate', 'add_school_note', 'advance_payment', 'exempt_lesson', 'update_payment_plan', 'open_lesson', 'add_finance_account', 'remember', 'forget'].includes(action.type)) action = null;
      if (action && question) {
        const q = norm(question);
        // Explicit clock guard: «9 الصبح» can never become 21:00 and
        // «9 مساءً» can never become 09:00 (screenshot failure).
        const clock = /(\d{1,2})(?::(\d{2}))?\s*(الصبح|صباحا|صباحًا|مساءا|مساءً|بالليل|ليلا|ليلًا)/.exec(q);
        if (clock && action.time) {
          let h = Number(clock[1]); const pm = /مساء|بالليل|ليلا/.test(clock[3]);
          if (pm && h < 12) h += 12; if (!pm && h === 12) h = 0;
          if (action.time !== `${String(h).padStart(2,'0')}:${clock[2] || '00'}`) action = null;
        }
        // Target weekday = LAST weekday named («من السبت إلى الأربع»).
        if (action && action.type === 'change_group_time') {
          const days = [...q.matchAll(/الاحد|الاثنين|الثلاثاء|الاربعاء|الاربع|الخميس|الجمعه|السبت/g)].map(m => m[0]);
          const map:any = {'الاحد':0,'الاثنين':1,'الثلاثاء':2,'الاربعاء':3,'الاربع':3,'الخميس':4,'الجمعه':5,'السبت':6};
          if (days.length && action.weekday !== map[days[days.length-1]]) action = null;
        }
        // Full-name target guard: «جودي حسام الدين» must never hit the
        // Kinda und Judy group/lesson just because both contain Judy.
        if (action) {
          const named = (snapshot.students || []).filter((x:any) => !x.archived && [x.name, x.nameEn].some((n:any) => {
            const nn = norm(String(n || '')); return nn.split(' ').length >= 2 && q.includes(nn);
          }));
          if (named.length) {
            const okGroups = new Set(named.map((x:any) => x.group).filter(Boolean));
            const le2 = [...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])].find((x:any)=>x.id===action.lessonId);
            const gr2 = (snapshot.groups||[]).find((x:any)=>x.id===action.groupId);
            if (action.studentId && !named.some((x:any)=>x.id===action.studentId)) action = null;
            else if (gr2 && okGroups.size && !okGroups.has(gr2.name) && !named.some((x:any)=>gr2.name?.includes(x.name)||gr2.name?.includes(x.nameEn))) action = null;
            else if (le2 && okGroups.size && !okGroups.has(le2.group)) action = null;
          }
        }
        // Scope guard: deleting ONE lesson is not deleting the group.
        if (action && action.type === 'delete_group' && /امسح.*حصه|احذف.*حصه/.test(q) && !/جروب|مجموعه/.test(q)) action = null;
      }
      if (action) {
        const amb = question ? ambiguousNamesIn(question, snapshot) : [];
        // A bare shared first name must not execute against ANY guessed
        // target — student, group, lesson or payment alike.
        const targeted = (!!(action.studentId || action.groupId || action.lessonId || action.paymentId)
          || (action.type === 'restore_item' && action.itemType !== 'set'))
          && !['add_student', 'add_lesson'].includes(action.type);
        if (amb.length && targeted) continue;
        // Duplicate actions in one reply (a common model slip) would
        // double-add students/finance on one confirmation tap.
        const dupKey = JSON.stringify({ ...action, label: undefined });
        if (validated.some((v: any) => JSON.stringify({ ...v, label: undefined }) === dupKey)) continue;
        // CROSS A: same-name add_student/add_group twice with slightly
        // different fields is still one creation, not two records.
        if (['add_student', 'add_group'].includes(action.type)
          && validated.some((v: any) => v.type === action.type && norm(String(v.name || '')) === norm(String(action.name || '')))) continue;
        const st=snapshot.students?.find((x:any)=>x.id===action.studentId);
        const gr=snapshot.groups?.find((x:any)=>x.id===action.groupId);
        const le=[...(snapshot.upcomingLessons||[]),...(snapshot.recentLessons||[])].find((x:any)=>x.id===action.lessonId);
        const pay=snapshot.duePayments?.find((x:any)=>x.id===action.paymentId);
        const verb:any={delete_student:'حذف الطالب',archive_student:'أرشفة الطالب',delete_group:'حذف المجموعة',archive_group:'أرشفة المجموعة',delete_lesson:'حذف حصة',cancel_lesson:'إلغاء حصة',complete_lesson:'إكمال حصة',exempt_lesson:'إعفاء حصة',record_payment:'تسجيل دفع',change_group_time:'تغيير ميعاد مجموعة',reschedule_lesson:'نقل حصة',add_lesson:'إضافة حصة',add_student:'إضافة طالب',add_group:'إضافة مجموعة',duplicate_group:'تكرار مجموعة',move_student:'نقل الطالب',update_student:'تعديل الطالب',update_group:'تعديل المجموعة',add_todo:'إضافة مهمة',toggle_todo:'تعليم مهمة',delete_todo:'حذف مهمة',remember:'حفظ في الذاكرة',forget:'نسيان من الذاكرة',add_certificate:'إصدار شهادة',add_school_note:'إضافة ملاحظة مدرسة',advance_payment:'تسجيل دفع مقدم',update_payment_plan:'تغيير خطة دفع',delete_set:'حذف مجموعة تعليمية',restore_item:'استرجاع',add_finance_account:'إضافة حساب مالي',set_appearance:'تغيير المظهر',open_lesson:'فتح حصة',refresh_data:'فحص واسترجاع الحصص',sync_now:'مزامنة دلوقتي',backup_now:'عمل نسخة احتياطية',export_backup:'تصدير نسخة احتياطية',mark_notifications_read:'تعليم الإشعارات كمقروءة',navigate:'فتح صفحة'};
        if (action.type === 'add_finance') verb.add_finance = action.kind === 'income' ? 'تسجيل دخل' : 'تسجيل مصروف';
        let label=verb[action.type]||sanitizeAssistantText(String(action.label||'تنفيذ'));
        const who=st?.name||gr?.name||le?.group||pay?.student||action.name||'';
        if(who && !label.includes(who)) label+=` ${who}`;
        if(action.date)label+=` — ${weekdayAr(action.date)} ${action.date}`;
        if(action.time)label+=` ${action.time}`;
        if(action.type==='change_group_time')label+=` — ${WD[action.weekday]} ${action.time} (هيتغير في الجدول وزوم والتقويم)`;
        if(action.amount)label+=` — ${action.amount} جنيه`;
        // The confirmation card must show WHAT will happen, from data —
        // never only the model's own wording.
        const METHOD_AR:any={cash:'كاش',vodafone_cash:'فودافون كاش',instapay:'إنستاباي',bank_transfer:'تحويل بنكي'};
        if(action.type==='record_payment')label+=` (${METHOD_AR[action.method]||action.method})`;
        if(action.type==='move_student'&&gr)label+=` إلى مجموعة ${gr.name}`;
        if(['add_todo','remember','forget','add_school_note'].includes(action.type)&&action.text)label+=`: ${action.text}`;
        if(['toggle_todo','delete_todo'].includes(action.type)){const td=(snapshot.todos||[]).find((x:any)=>x.id===action.todoId);if(td)label+=`: ${td.text}`;}
        if(action.type==='add_certificate')label+=` — ${action.title}`;
        if(action.type==='delete_set'){const st2=(snapshot.sets||[]).find((x:any)=>x.id===action.setId);if(st2)label+=` ${st2.name}`;}
        if(action.type==='restore_item'){const tr=(snapshot.trash||[]).find((x:any)=>x.itemType===action.itemType&&x.itemId===action.itemId);if(tr)label+=` ${tr.name}`;}
        if(action.type==='advance_payment')label+=` مقابل ${action.lessons} حصة`;
        if(action.type==='update_payment_plan')label+=` — ${action.plan}${action.bundleSize?` (${action.bundleSize} حصة)`:''}`;
        if(action.type==='set_appearance')label+=` — ${[action.theme,action.language,action.accent].filter(Boolean).join('، ')}`;
        if(action.type==='add_finance'&&action.note)label+=` — ${action.note}`;
        if(action.type==='change_group_time'&&action.moveFromWeekday!==undefined&&action.moveFromWeekday!==action.weekday)label+=` (نقل من ${WD[action.moveFromWeekday]})`;
        if(['delete_student','delete_group'].includes(action.type))label+=' (حذف نهائي من القوائم، الحصص الجاية هتتأثر)';
        // conflict warning (deterministic)
        const cDate=action.date; const cTime=action.time;
        if(cDate&&cTime&&['add_lesson','reschedule_lesson'].includes(action.type)){
          const clash=(snapshot.upcomingLessons||[]).find((x:any)=>x.date===cDate&&x.id!==action.lessonId&&!['completed','cancelled'].includes(x.status)
            && mins(cTime)<mins(x.time)+(x.duration||60)&&mins(x.time)<mins(cTime)+60);
          if(clash)label+=` ⚠️ فيه تعارض مع حصة ${clash.group} ${clash.time}`;
        }
        if(action.type==='change_group_time'){
          const clash=(snapshot.groups||[]).find((x:any)=>x.id!==action.groupId&&!x.archived
            &&(x.slots||[]).some((sl:any)=>sl.weekday===action.weekday&&sl.time&&Math.abs(mins(sl.time)-mins(action.time))<60));
          if(clash)label+=` ⚠️ الميعاد قريب من مجموعة ${clash.name}`;
        }
        action.label=label; validated.push(action); }
    }
    const paySeen=new Map<string,number>();
    for(let i=validated.length-1;i>=0;i--){const a:any=validated[i]; if(a.type==='record_payment'){const p=snapshot.duePayments.find((x:any)=>x.id===a.paymentId); const tot=(paySeen.get(a.paymentId)||0)+a.amount; if(p&&tot>(p.remaining??p.due))validated.splice(i,1); else paySeen.set(a.paymentId,tot);}}
    const action = validated[0] || null;
    const draft: AssistantDraft | null = j.draft && ['lesson_plan', 'parent_report', 'parent_message', 'homework_followup'].includes(j.draft.kind)
      && String(j.draft.text || '').trim()
      ? { kind: j.draft.kind, title: sanitizeAssistantText(String(j.draft.title || 'مسودة')).slice(0, 80),
          text: sanitizeAssistantText(String(j.draft.text)).slice(0, 4000) }
      : null;
    const followUps: string[] = Array.isArray(j.followUps)
      ? [...new Set<string>(j.followUps.map((f: any) => sanitizeAssistantText(String(f))).filter((f: string) => f.length > 2))].slice(0, 2)
      : [];
    let reply = correctWeekdays(sanitizeAssistantText(String(j.reply || '')), snapshot)
      || 'معرفتش أجاوب على دي، جرب تسألني بصيغة تانية.';
    if (validated.length) reply = 'تمام، راجع كارت التأكيد:';
    else if (!draft) { const parts = reply.split(/(?<=[.؟!])\s+/).filter(Boolean); if (parts.length > 2) reply = parts.slice(0,2).join(' '); if (reply.length > 320) reply = reply.slice(0,317).trim() + '…'; }
    return { reply, action, actions: validated, draft, followUps };
  } catch {
    return { reply: correctWeekdays(sanitizeAssistantText(raw), snapshot), action: null, actions: [], draft: null, followUps: [] };
  }
}

// ------------------------------------------------- stage 6: quota saving
/** Common questions answered locally from verified insights — zero quota. */
export function localInstantAnswer(question: string, s: any): string | null {
  const t = norm(question); const i = s.insights || {};
  // «بكرة» is ALWAYS tomorrow's computed date/weekday (2026-12-19 bug:
  // a stale/model reply said «بكرة الجمعة 2026-12-19» on Saturday 19th;
  // correct answer was الأحد 2026-12-20). Never let the model/cache say it.
  if (/بكره|غدا/.test(t) && !/حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب/.test(t)) {
    const list = (s.upcomingLessons || []).filter((l: any) => l.date === s.tomorrow && !['completed', 'cancelled'].includes(l.status));
    const names = list.slice(0, 4).map((l: any) => `${l.group} ${l.time}`).join('، ');
    return `بكرة ${s.tomorrowWeekday} ${s.tomorrow} عندك ${i.tomorrowCount} حصة${names ? `، أولها ${names}` : ''}${list.length > 4 ? '…' : ''}.`;
  }
  if (/النهارده|اليوم/.test(t) && /عندي|ايه|حصص|جدول/.test(t) && !/حضر|تحضير|غير|انقل|اجل|الغ|ضيف|سجل|دفع|فلوس|مستحق|مدفعش|واجب/.test(t))
    return `النهاردة ${s.todayWeekday} ${s.today} عندك ${i.todayCount} حصة${i.todayFirst ? `، أولها ${i.todayFirst}` : ''}${i.todayLast && i.todayLast !== i.todayFirst ? ` وآخرها ${i.todayLast}` : ''}.`;
  if (/الحصه الجايه|اول حصه|امتى الحصه|ميعاد الحصه الجايه/.test(t))
    return i.nextLesson ? `الحصة الجاية: ${i.nextLesson}.` : 'مفيش حصص جاية باينة عندي.';
  if (/مين عليه فلوس|مين لسه مدفعش|مين مدفعش|المستحق كام|اجمالي المستحق/.test(t) && !/بكره|غدا/.test(t))
    return i.dueCount ? `عليك ${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه${i.biggestDue ? `، أكبرها ${i.biggestDue.student} ${i.biggestDue.remaining} جنيه` : ''}.` : 'مفيش دفعات مستحقة باينة عندي.';
  return null;
}
/** A cached reply that calls a date «بكرة»/«النهاردة» other than the real
 *  tomorrow/today is stale (written on a previous day) — never serve it. */
export function cachedReplyStale(reply: string, s: any): boolean {
  const t = String(reply || '');
  const dates = [...t.matchAll(/\d{4}-\d{2}-\d{2}/g)].map((m) => m[0]);
  if (/بكرة|بكره/.test(t) && dates.length && !dates.includes(s.tomorrow)) return true;
  if (/النهاردة|النهارده/.test(t) && dates.length && !dates.includes(s.today)) return true;
  const wdAfter = (re: RegExp) => t.match(re)?.[2];
  const tomWd = wdAfter(new RegExp(`(بكرة|بكره)\\s+(${WD.join('|')})`));
  if (tomWd && s.tomorrowWeekday && tomWd !== s.tomorrowWeekday) return true;
  const todayWd = wdAfter(new RegExp(`(النهاردة|النهارده)\\s+(${WD.join('|')})`));
  if (todayWd && s.todayWeekday && todayWd !== s.todayWeekday) return true;
  return false;
}
/** «اكتب تقرير آخر حصة» — deterministic draft from the real last completed
 *  lesson (2026-12-19: the model only described the lesson, no draft).
 *  Nothing is invented: explained/homework lines appear only if recorded. */
export function localReportDraft(question: string, s: any): { reply: string; draft: AssistantDraft } | null {
  const t = norm(question);
  if (!/تقرير/.test(t) || !/اكتب|اعمل|جهز|اكتبلي|عايز/.test(t)) return null;
  if (/تقرير.*(فلوس|دفع|مستحق|حساب)/.test(t)) return null;
  const recent = [...(s.recentLessons || [])].filter((l: any) => l.status === 'completed' || l.report);
  if (!recent.length) return null;
  const qTok = new Set(nameTokens(question));
  const named = recent.find((l: any) => nameTokens(String(l.group || '')).some((x) => qTok.has(x) && x.length > 2));
  const l = named || recent[0];
  const explained = Array.isArray(l.explained) ? l.explained.join('، ') : (l.explained || '');
  const lines = [
    'أهلاً بحضرتك 🌸',
    `تقرير حصة ${l.group} — ${l.weekday || weekdayAr(l.date)} ${l.date} الساعة ${l.time}.`,
    explained ? `اللي اتشرح في الحصة: ${explained}.` : 'الحصة تمت بنجاح.',
    l.homework ? `الواجب: ${l.homework}.` : 'لم يُذكر واجب في الحصة.',
    'شكرًا لمتابعتكم 🌸',
  ];
  return {
    reply: `جهزتلك مسودة تقرير آخر حصة (${l.group} — ${l.weekday || weekdayAr(l.date)} ${l.date}) من البيانات المسجلة، راجعها وانسخها من تحت.`,
    draft: { kind: 'parent_report', title: `تقرير حصة ${l.group}`, text: lines.join('\n') },
  };
}
export function assistantCacheKey(question: string, s: any): string {
  // Fingerprint everything a cached reply could quote — a renamed group,
  // a new todo/homework or a changed due list must not serve yesterday's
  // answer for up to 6 hours. Hashed to keep the stored key short.
  const raw = JSON.stringify([
    s.today, s.counts, s.insights?.dueTotal, s.insights?.dueCount, s.insights?.todayCount,
    s.insights?.tomorrowCount, s.insights?.completedWithoutReport, s.insights?.recordingsMissing,
    s.insights?.monthNet, s.insights?.overdueTodos, s.insights?.homeworkDueSoon,
    (s.students || []).map((x: any) => `${x.name}|${x.group}|${x.archived ? 1 : 0}`),
    (s.groups || []).map((x: any) => `${x.name}|${(x.slots || []).map((sl: any) => `${sl.weekday}${sl.time}`).join(',')}`),
    (s.upcomingLessons || []).slice(0, 15).map((l: any) => `${l.group}${l.date}${l.time}${l.status}`),
    (s.recentLessons || []).slice(0, 5).map((l: any) => `${l.group}${l.date}${l.report ? 1 : 0}`),
    (s.duePayments || []).map((x: any) => `${x.student}${x.remaining}`),
    (s.todos || []).map((x: any) => `${x.text}|${x.dueDate || ''}`),
    (s.homework || []).map((x: any) => `${x.title}|${x.dueDate || ''}|${x.submitted ?? ''}`),
    (s.notifications || []).length,
  ]);
  let h = 5381;
  for (let i = 0; i < raw.length; i++) h = ((h << 5) + h + raw.charCodeAt(i)) >>> 0;
  return `${norm(question).replace(/[؟?!.,،]/g, '').trim()}::${s.today}:${s.insights?.dueTotal ?? ''}:${h.toString(36)}`;
}

// ------------------------------------------- payment messages (existing
// auto-detection wired into Boody — scan/suggest only; recording still
// needs Abdo's confirmation tap, message text is never stored)
/** «مين دفع؟ / اقرأ الرسائل / فحص رسائل الدفع» — handled locally by
 *  scanning the existing detection service, never by the model. */
export function isPaymentMessagesQuestion(q: string): boolean {
  const t = norm(q);
  return /مين دفع|من دفع|حد دفع|اقرا الرسائل|اقرأ الرسائل|شوف الرسائل|راجع الرسائل|رسائل الدفع|رسايل الدفع|فحص الرسائل|افحص الرسائل|تحويلات جديده|تحويلات جديدة|وصلني تحويل|وصل تحويل|دفعات جديده|مين حول فلوس|حد حول فلوس/.test(t);
}
/** A pasted transfer SMS (web fallback): long text carrying transfer
 *  markers — parsed by the existing detection parser, not the model. */
export function looksLikePastedTransfer(q: string): boolean {
  const t = String(q || '');
  return t.length >= 40 && /\d/.test(t) && !/ميعاد|حصه|حصة|جدول/.test(t)
    && /(instapay|vodafone|فودافون كاش|انستاباي)/i.test(t)
    && /(استلمت|تم اضافه|تم إضافة|رصيدك|EGP|جنيه|تحويل وارد|تم استلام)/i.test(t);
}
export interface DetectedSummaryLine { id: string; text: string; canConfirm: boolean; studentName?: string }
/** Arabic one-line-per-transfer summary of pending detections. Pure. */
export function summarizeDetectedTransfers(detected: any[], students: any[]): DetectedSummaryLine[] {
  const nameOf = (id?: string) => {
    const st = (students || []).find((x: any) => x.id === id);
    return st ? (st.nameAr || st.name) : undefined;
  };
  const channel = (src: string) => src === 'vodafonecash' ? 'فودافون كاش' : src === 'bank' ? 'تحويل بنكي' : 'إنستاباي';
  return (detected || []).filter((d: any) => d && d.status === 'pending').map((d: any) => {
    const studentName = nameOf(d.suggestedStudentId);
    const cycles = (d.matchedCycleIds?.length || (d.matchedCycleId ? 1 : 0));
    const who = studentName
      ? ` — غالبًا دفعة ${studentName}${d.confidence === 'learned' ? ' (مرسل معروف)' : ''}${cycles ? `، بيغطي ${cycles} دورة مستحقة` : '، بس مفيش مستحق عليه دلوقتي'}`
      : ' — مش عارف ده بتاع مين، اختار الطالب من المالية';
    return {
      id: d.id, studentName, canConfirm: !!studentName && cycles > 0 && d.amount > 0,
      text: `${d.amount} جنيه ${channel(d.source)} من ${d.senderName || 'مرسل غير معروف'}${d.transferDateIso ? ` بتاريخ ${String(d.transferDateIso).slice(0, 10)}` : ''}${who}.`,
    };
  });
}
