// R23R30: supervision records reach HodHubView raw from sync /
// localStorage (backup restore canonicalizes, the live read path
// did not) — exact compares miscounted variant spellings: a note
// typed 'Student'/'طالب' vanished from its filter tab, pinned:
// 'false' (truthy) counted pinned, deleted:'false' hid a live
// note while isDeleted/deletedAt/status:'deleted' resurrected,
// 'active'/نشطة action plans and 'Resolved'/تم الحل complaints
// miscounted, and غياب/ABSENCE attendance rows matched nothing.
// One shared reading, mirroring backupEngine's sanitizers.
import { isDeletedRecord } from './studentGroupGuards';
import type { SchoolNoteType } from '../types';

const norm = (v: unknown): string =>
  typeof v === 'string' ? v.trim().toLowerCase().replace(/[-\s]+/g, '_') : '';

const boolish = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string'
    // R23R34: نعم/ايوه/ja flag spellings counted live here.
    && ['true', 'yes', 'on', 'y', '1', 'نعم', 'ايوه', 'أيوه', 'ja']
      .includes(v.trim().toLowerCase()));

export function normalizeSchoolNoteType(v: unknown): SchoolNoteType {
  const t = norm(v);
  // R23R33: تلميذ/تلميذة/schüler vanished from the student tab,
  // مجموعة/klasse from the class tab.
  if (['student', 'طالب', 'طالبة', 'تلميذ', 'تلميذة', 'schüler',
    // R23R34: طلاب/طالبات/schülerin vanished from the student tab.
    'schueler', 'طلاب', 'طالبات', 'schülerin', 'schuelerin',
    // R23R35: تلميذات vanished from the student tab.
    'تلميذات'].includes(t)) return 'student';
  // R23R34: فصول/صفوف/klassen vanished from the class tab.
  if (['class', 'فصل', 'صف', 'مجموعة', 'klasse', 'فصول', 'صفوف',
    // R23R35: مجموعات vanished from the class tab.
    'klassen', 'مجموعات'].includes(t)) return 'class';
  return 'lesson';
}

export function isSchoolNotePinned(note: any): boolean {
  return boolish(note?.pinned);
}

export function isHodRecordDeleted(rec: any): boolean {
  if (!rec || typeof rec !== 'object') return false;
  // Junk stamps are not tombstones (deletedAt:'undefined' — the
  // shared guard excludes 0/false/null but not 'undefined').
  const stamp = typeof rec.deletedAt === 'string'
    ? rec.deletedAt.trim().toLowerCase() : '';
  if (stamp === 'undefined') {
    return isDeletedRecord({ ...rec, deletedAt: undefined });
  }
  if (isDeletedRecord(rec)) return true;
  // R23R33: gone/wiped/destroyed/disposed spellings (status, flag,
  // stamp) counted live here — the backup reading knows them now.
  if (['gone', 'wiped', 'destroyed', 'disposed', 'expunged',
    'gelöscht', 'entfernt', 'اتمسح', 'اتحذف', 'ممسوح',
    // R23R34: soft_deleted/discarded/in_trash/اتشال/vernichtet
    // counted live here — the backup reading knows them now.
    'soft_deleted', 'discarded', 'in_trash', 'trash', 'اتشال',
    'انحذف', 'تم_حذفه', 'vernichtet',
    // R23R35: binned/recycle_bin/سلة المهملات/papierkorb/geloescht
    // counted live here — the backup reading knows them now.
    'binned', 'in_bin', 'recycle_bin', 'recycled',
    'سلة_المهملات', 'في_السلة', 'تم_مسحه', 'papierkorb',
    'im_papierkorb', 'geloescht']
    .includes(norm(rec.status))) return true;
  if (['isGone', 'gone', 'isWiped', 'wiped', 'isDestroyed',
    'destroyed', 'isDisposed', 'disposed',
    'isDiscarded', 'discarded', 'inTrash', 'isInTrash',
    // R23R35: snake_case is_deleted + bin/recycle flags/stamps.
    'is_deleted', 'isBinned', 'binned', 'inBin', 'isRecycled']
    .some((f) => boolish(rec[f]))) return true;
  return ['goneAt', 'wipedAt', 'destroyedAt', 'disposedAt',
    'discardedAt', 'deletionDate', 'dateDeleted',
    'deleted_at', 'soft_deleted_at', 'binnedAt', 'recycledAt']
    .some((f) => (typeof rec[f] === 'number' && rec[f] > 0)
      || (typeof rec[f] === 'string' && rec[f].trim() !== ''
        && !['0', 'false', 'null', 'undefined']
          .includes(rec[f].trim().toLowerCase())));
}

export function normalizeStaffAttendanceType(
  v: unknown
): 'absence' | 'late_arrival' | 'early_leave' {
  const t = norm(v);
  // R23R31: German (verspätet) and feminine حضور متأخرة spellings
  // matched nothing live, like the backup sanitizer's defaults.
  if (['late_arrival', 'late', 'تأخير', 'حضور_متأخر', 'حضور_متأخرة',
    'متأخر', 'متأخرة', 'تأخر', 'تأخير_صباحي', 'verspätet',
    // R23R33: تأخر عن الحضور / zu spät showed absence live.
    'verspaetet', 'تأخر_عن_الحضور', 'zu_spät', 'zu_spaet',
    // R23R34: حاضر متأخر / verspätung showed absence live.
    'حاضر_متأخر', 'verspätung', 'verspaetung',
    // R23R35: وصل متأخر/حضر متأخراً/zu spät gekommen showed absence.
    'وصل_متأخر', 'حضر_متأخراً', 'حضر_متاخرا', 'zu_spät_gekommen',
    'zu_spaet_gekommen'].includes(t)) return 'late_arrival';
  if (['early_leave', 'early', 'انصراف_مبكر', 'انصراف_مبكرة',
    'خروج_مبكر', 'مغادرة_مبكرة', 'انصراف_قبل_الموعد',
    // R23R33: انصرف بدري/مشي بدري/früh gegangen showed absence.
    'früher_gegangen', 'frueher_gegangen', 'انصرف_بدري', 'مشي_بدري',
    // R23R34: خروج قبل الموعد / vorzeitig gegangen showed absence.
    'früh_gegangen', 'frueh_gegangen', 'خروج_قبل_الموعد',
    // R23R35: غادر مبكراً/مشي قبل الموعد/vorzeitig verlassen
    // showed absence.
    'vorzeitig_gegangen', 'غادر_مبكراً', 'غادر_مبكرا',
    'مشي_قبل_الموعد', 'vorzeitig_verlassen'].includes(t)) return 'early_leave';
  return 'absence';
}

// R23R31: weekly-plan status reached HodHub raw — 'Sent' /
// تم الإرسال / gesendet showed not-sent and the toggle re-sent an
// already-sent plan (fresh sentAt). Same alias set as the backup
// sanitizer's weeklyPlanStatuses enum.
export function normalizeWeeklyPlanStatus(
  v: unknown
): 'sent' | 'confirmed' | 'issue' | 'not_sent' {
  const t = norm(v);
  if (['confirmed', 'acknowledged', 'received', 'approved',
    'تم_الاستلام', 'مستلم', 'مؤكد', 'مؤكدة', 'تم_التأكيد',
    // R23R32: معتمد/genehmigt showed not-sent live (resend risk).
    'تمت_المراجعة', 'bestätigt', 'bestaetigt', 'معتمد', 'معتمدة',
    // R23R33: تمت الموافقة/موافق عليه/akzeptiert showed not-sent.
    'تم_الاعتماد', 'genehmigt', 'تمت_الموافقة', 'موافق_عليه',
    'akzeptiert', 'zugestimmt',
    // R23R34: تم الاطلاع/اطلع عليه/erhalten/angekommen showed
    // not-sent live (resend risk).
    'تم_الاطلاع', 'اطلع_عليه', 'erhalten', 'angekommen',
    // R23R35: تمت قراءته/قرأته/gelesen/angesehen showed not-sent.
    'تمت_قراءته', 'قرأته', 'قرأتها', 'gelesen', 'angesehen']
    .includes(t)) return 'confirmed';
  if (['issue', 'rejected', 'مرفوض', 'مشكلة', 'فيه_مشكلة', 'فيها_مشكلة',
    'يوجد_مشكلة', 'يحتاج_تعديل', 'به_ملاحظات', 'متأخر',
    'متأخرة', 'abgelehnt', 'تم_الرفض', 'يحتاج_مراجعة',
    // R23R35: غير مقبول/فيه ملاحظات/nicht akzeptiert showed
    // not-sent. (غير must not flip issue to confirmed.)
    'غير_مقبول', 'غير_مقبولة', 'فيه_ملاحظات', 'nicht_akzeptiert']
    .includes(t)) return 'issue';
  if (['sent', 'delivered', 'submitted', 'تم_الإرسال', 'مرسل',
    'بانتظار_التأكيد', 'قيد_المراجعة', 'أرسل', 'أرسلت',
    'تم_إرسالها', 'gesendet', 'versendet', 'abgesendet',
    // R23R34: قيد التنفيذ / in Bearbeitung showed not-sent live.
    'eingereicht', 'übermittelt', 'uebermittelt', 'قيد_التنفيذ',
    // R23R35: تم رفعه/مرفوع/hochgeladen showed not-sent.
    'in_bearbeitung', 'تم_رفعه', 'تم_رفعها', 'مرفوع', 'مرفوعة',
    'hochgeladen'].includes(t)) return 'sent';
  return 'not_sent';
}

export function isWeeklyPlanSent(plan: any): boolean {
  const s = normalizeWeeklyPlanStatus(plan?.status);
  return s === 'sent' || s === 'confirmed';
}

// R23R31: absenceStatus/absenceScope reached HodHub raw —
// UNEXCUSED/بدون عذر/unentschuldigt showed excused and a
// LESSON_BASED/حصص absence showed full-day.
export function normalizeAbsenceStatus(
  v: unknown
): 'excused' | 'unexcused' | undefined {
  const t = norm(v);
  if (!t) return undefined;
  if (['unexcused', 'unjustified', 'unentschuldigt',
    'ohne_entschuldigung', 'بدون_عذر', 'غير_مبرر', 'غير_مصرح',
    // R23R34: ohne Grund / keine Entschuldigung showed excused.
    'بدون_إذن', 'بدون_اذن', 'ohne_grund', 'keine_entschuldigung',
    // R23R35: ohne Erlaubnis/unentschuldigtes Fehlen showed excused.
    'ohne_erlaubnis', 'unentschuldigtes_fehlen']
    .includes(t)
    || t.includes('بدون') || t.includes('غير')) return 'unexcused';
  if (['excused', 'justified', 'entschuldigt', 'بعذر', 'مبرر',
    // R23R34: معذور/عذر مقبول/mit Entschuldigung lost excused.
    'مصرح', 'بإذن', 'باذن', 'معذور', 'عذر_مقبول',
    // R23R35: عذر طبي/إجازة مرضية/krankgemeldet/ärztlich
    // entschuldigt lost the excused mark.
    'mit_entschuldigung', 'عذر_طبي', 'إجازة_مرضية', 'اجازة_مرضية',
    'krankgemeldet', 'ärztlich_entschuldigt',
    'aerztlich_entschuldigt'].includes(t)) return 'excused';
  return undefined;
}

export function normalizeAbsenceScope(
  v: unknown
): 'full_day' | 'lesson_based' | undefined {
  const t = norm(v);
  if (['lesson_based', 'lesson', 'period', 'حصة', 'حصة_واحدة',
    // R23R33: حصتين/stunde scope read undefined live.
    // R23R34: فترة واحدة/einzelstunde/بعض الحصص too.
    'حصص', 'حصتين', 'stunde', 'stunden', 'فترة_واحدة',
    // R23R35: فترتين/einzelne Stunde read undefined live.
    'einzelstunde', 'بعض_الحصص', 'فترتين', 'einzelne_stunde']
    .includes(t)) return 'lesson_based';
  if (['full_day', 'full', 'whole_day', 'يوم_كامل',
    // R23R34: اليوم كله/طوال اليوم/ganztägig read undefined.
    'كامل', 'ganzer_tag', 'اليوم_كله', 'طوال_اليوم', 'ganztägig',
    // R23R35: اليوم الدراسي كامل/den ganzen Tag/ganztägige
    // read undefined live. (half-day stays a product call.)
    'ganztags', 'اليوم_الدراسي_كامل', 'den_ganzen_tag',
    'ganztägige', 'ganztägiges'].includes(t)) return 'full_day';
  return undefined;
}

const RESOLVED_WORDS = [
  'resolved', 'closed', 'done', 'completed', 'finished', 'rejected',
  'dismissed', 'erledigt', 'abgeschlossen', 'تم_الحل', 'تم_حلها',
  'محلول', 'محلولة', 'مغلق', 'مغلقة', 'منتهية', 'انتهت', 'مرفوضة',
  'مرفوض', 'تم_الإغلاق', 'تم_إغلاقها', 'أغلقت', 'تمت_المعالجة',
  // R23R31: German geschlossen/abgelehnt and تمت تسويتها counted
  // pending live.
  'geschlossen', 'abgelehnt', 'تمت_تسويتها',
  // R23R35: gelöst/behoben/تم إغلاق الشكوى counted pending live.
  'gelöst', 'geloest', 'behoben', 'تم_إغلاق_الشكوى',
  'أغلقت_الشكوى',
];

export function isParentComplaintResolved(rec: any): boolean {
  return RESOLVED_WORDS.includes(norm(rec?.status));
}

export function isActionPlanActive(rec: any): boolean {
  if (!rec || isHodRecordDeleted(rec)) return false;
  const t = norm(rec.status);
  if (!t) return true;
  if (RESOLVED_WORDS.includes(t)
    || ['منجزة', 'مكتملة', 'اكتملت', 'تم_إنهاؤها', 'حلت', 'تم', 'تمت',
      'منجز', 'مكتمل', 'انتهى', 'تم_الانتهاء',
      // R23R31: اكتمل/أنجز/أغلق/حُلت forms counted active live.
      'اكتمل', 'أنجز', 'تم_إنجازه', 'أغلق', 'حُلت', 'تم_حل_المشكلة',
      // R23R34: تم التنفيذ/نفذت/umgesetzt counted active live.
      'انتهت_المتابعة', 'أتمت', 'اكتملت_الخطة', 'تم_التنفيذ',
      // R23R35: أنجزت/تم إنجازها/خلصت/fertiggestellt counted
      // active live. (ملغي/متوقفة stay a product call.)
      'نفذت', 'umgesetzt', 'أنجزت', 'تم_إنجازها', 'خلصت',
      'fertiggestellt'].includes(t)) return false;
  return true;
}
