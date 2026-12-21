/**
 * Auto Payment Detection card — Phase 1 (2026-12-11, plan §4/§5/§6/§11).
 *
 * Lives at the top of Finance → Students. One manual scan button (last
 * 7 days, whitelisted InstaPay senders only), a manual-paste fallback
 * for web/testing, one confirmation card per detected transfer, an
 * "unknown transfers" state (no student suggested), and the learned
 * sender→student map manager (delete one / clear all).
 *
 * HARD RULE (plan §7): nothing here records a payment on its own. The
 * ONLY recording path is the teacher tapping «تأكيد الدفع» on a card,
 * which calls the existing manual `markCyclePaymentPaid`
 * (buildCyclePaymentId + calculateDuePaymentCycles) — the same path as
 * marking a cycle paid by hand. Amount 0 can never be confirmed.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DrillInPageShell } from '../../shared/components/DrillInPageShell';
import {
  ScanSearch, Check, X, Trash2, AlertTriangle, ShieldCheck,
  Banknote, HelpCircle, BookOpen, Eraser, ChevronLeft,
} from 'lucide-react';
import type { FinanceAccount, Student } from '../../types';
import { freshShareBundleSize, type DuePaymentCycle } from '../../utils/paymentUtils';
import { normalizeDateToISO } from '../../utils/timeUtils';

import {
  capacitorSmsReader,
  clearAllSenderMappings,
  cycleHasLessonOnDay,
  deleteSenderMapping,
  familyStudentsFor,
  findCycleCoverage,
  ingestParsedTransfers,
  learnSenderMapping,
  localDetectionStore,
  markDetectedConfirmed,
  markDetectedDismissed,
  parsePastedSmsTextWithAi,
  recordTransferAllocation,
  suggestTransferAccountId,
  remainingTransferAllocations,
  confirmRemainderBlock,
  scanTransferMessages,
  splitAmountAcrossCycles,
  transferChannelLabel,
  type CycleCoverage,
  type DetectedTransfer,
  type DetectionStore,
  type SenderPaymentMapping,
} from '../../services/autoPaymentDetectionService';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', canceled: 'cancelled' };
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.trim().toLowerCase() : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish21 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp21 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: ONE gone-row reading — raw/boolish .deleted alone hid live
// deleted:'false' rows and let isDeleted/deletedAt/archivedAt/
// Arabic-status tombstones bill, count and export.
const isGone21 = (x: any): boolean => !!x && (boolish21(x.deleted) || boolish21(x.isDeleted)
  || stamp21(x.deletedAt) || stamp21(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok21(x.status))
  || boolish21(x.archived) || boolish21(x.isArchived));
const isArchived21 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok21(x.status)) || boolish21(x.archived) || boolish21(x.isArchived) || stamp21(x.archivedAt));
const isActive21 = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const money21 = (v: unknown): number => {
  // R32: Arabic-Indic/grouped/currency money is real; boolean is 0.
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(EGP|LE|جنيه|ج\.?م\.?)/gi, '');
  if (!t) return 0;
  const norm = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '')
    : /^[-+]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};

/**
 * Review18 #4: money from this transfer that was recorded vs still
 * unrecorded after a partial confirm (one cycle recorded, the next
 * failed). Dismissing then hid the card forever with no reminder that
 * part of the transfer was never recorded. Pure.
 */
export function partiallyRecordedRemaining(
  transfer: Pick<DetectedTransfer, 'amount' | 'recordedAllocations'>
): { recorded: number; remaining: number } {
  const recorded = Math.round(
    (transfer.recordedAllocations || []).reduce((sum, r) => sum + (money21(r.amount)), 0) * 100
  ) / 100;
  const remaining = Math.max(0, Math.round(((money21(transfer.amount)) - recorded) * 100) / 100);
  return { recorded, remaining };
}

/**
 * Review19 #3: cycles a confirm tap may record under the day filter.
 * The filter narrows what the teacher SEES — a selected cycle hidden
 * by it must never be confirmed unseen. No filter = the whole
 * selection. Pure.
 */
export function confirmableCyclesForDayFilter<T extends { id: string }>(
  selected: T[],
  visible: T[],
  day: string
): T[] {
  const seen = new Set<string>();
  const unique = (selected || []).filter((c) => {
    if (!c?.id) return Boolean(c);
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  if (!day) return unique;
  const visibleIds = new Set((visible || []).map((c) => c.id));
  return unique.filter((c) => visibleIds.has(c.id));
}

export interface AutoPaymentDetectionCardProps {
  students: Student[];
  dueCycles: DuePaymentCycle[];
  markCyclePaymentPaid: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    bundleSize?: number;
    notes?: string;
    accountId?: string;
    paidDate?: string;
  }) => Promise<{ ok: boolean; error?: unknown }>;
  /** Review17 #3: receiving-account picker options (live accounts). */
  financeAccounts?: FinanceAccount[];
  triggerToast: (message: string) => void;
  _t: (ar: string, en: string, de: string) => string;
  /** Injectable store (tests pass a memory store; default is device-local). */
  store?: DetectionStore;
}

export const AutoPaymentDetectionCard: React.FC<AutoPaymentDetectionCardProps> = ({
  students,
  dueCycles,
  financeAccounts,
  markCyclePaymentPaid,
  triggerToast,
  _t,
  store,
}) => {
  const activeStore = useMemo(() => store || localDetectionStore, [store]);
  const [detected, setDetected] = useState<DetectedTransfer[]>([]);
  const [mappings, setMappings] = useState<SenderPaymentMapping[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [showMappings, setShowMappings] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  // Cards-to-pages: the tool lives on its own drill-in page; this
  // component stays mounted in Finance so scan results / unconfirmed
  // matches survive leaving and re-entering the page.
  const [pageOpen, setPageOpen] = useState(false);
  // Review18 #4: dismissing a partially-recorded transfer needs a
  // second, warned tap — the first only arms it.
  const [dismissArmedRef, setDismissArmedRef] = useState<string | null>(null);
  const [confirmingRef, setConfirmingRef] = useState<string | null>(null);
  // Team15: SYNCHRONOUS in-flight guard. The disabled button reads
  // React state, which updates async — two rapid taps both entered
  // handleConfirm before the re-render and recorded the transfer
  // twice. This ref flips in the same tick as the first tap.
  const recordingRef = useRef<Set<string>>(new Set());
  const [learningRef, setLearningRef] = useState<string | null>(null);
  // Per-card teacher choices (student + covered cycles), seeded from the suggestion.
  const [chosenStudent, setChosenStudent] = useState<Record<string, string>>({});
  const [chosenCycles, setChosenCycles] = useState<Record<string, string[]>>({});
  // Day filter per card (2026-12-11): the picker lists are crowded —
  // a YYYY-MM-DD narrows the student + cycle lists to that day's lessons.
  const [dayFilter, setDayFilter] = useState<Record<string, string>>({});
  // Review17 #3: receiving account per card (default: channel match).
  const [chosenAccount, setChosenAccount] = useState<Record<string, string>>({});
  // Review19 #7: only an active EGP account may receive a detected
  // (EGP) transfer — suspended/foreign-currency accounts are not even
  // offered, so the money can never land somewhere other than the
  // account the card shows.
  const liveAccounts = useMemo(
    () => (financeAccounts || []).filter((a) =>
      a && !isGone21(a) && isActive21(a.isActive)
      && String(a.currency || 'EGP').trim().toUpperCase() === 'EGP'),
    [financeAccounts]
  );
  const accountFor = (transfer: DetectedTransfer): string => {
    const chosen = chosenAccount[transfer.id];
    if (chosen && liveAccounts.some((a) => a.id === chosen)) return chosen;
    // Channel suggestion, else the first eligible account — either way
    // the select SHOWS it; there is no hidden "default" destination.
    return suggestTransferAccountId(transfer, liveAccounts) ?? liveAccounts[0]?.id ?? '';
  };

  const activeStudents = useMemo(
    () => (students || []).filter((s) => s && !isGone21(s) && !isArchived21(s)),
    [students]
  );

  const reload = useCallback(async () => {
    setDetected(await activeStore.loadDetected());
    setMappings(await activeStore.loadMappings());
  }, [activeStore]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pending = useMemo(
    () => detected.filter((d) => normTok21(d.status) === 'pending'),
    [detected]
  );
  const unknownCount = pending.filter((d) => normTok21(d.confidence) === 'unknown').length;

  const studentFor = (transfer: DetectedTransfer): string =>
    chosenStudent[transfer.id] ?? transfer.suggestedStudentId ?? '';

  /** Due cycles of the whole family (siblings share the parent phone). */
  const familyCyclesFor = (studentId: string): DuePaymentCycle[] => {
    if (!studentId) return [];
    const familyIds = new Set(familyStudentsFor(studentId, students).map((s) => s.id));
    return (dueCycles || []).filter((c) => c && familyIds.has(c.studentId));
  };

  /** What the transfer is suggested to cover (siblings / exact / overpay / partial / none). */
  const coverageFor = (transfer: DetectedTransfer): CycleCoverage => {
    const studentId = studentFor(transfer);
    if (!studentId) return { kind: 'none', cycles: [], total: 0, leftover: 0 };
    return findCycleCoverage(money21(transfer.amount), familyCyclesFor(studentId));
  };

  /** Cycles the teacher picked for this transfer (default: the suggested coverage). */
  const selectedCyclesFor = (transfer: DetectedTransfer): DuePaymentCycle[] => {
    const studentId = studentFor(transfer);
    if (!studentId) return [];
    const family = familyCyclesFor(studentId);
    const chosen = chosenCycles[transfer.id];
    if (chosen !== undefined) {
      return family.filter((c) => chosen.includes(c.id));
    }
    const suggested = transfer.matchedCycleIds?.length
      ? transfer.matchedCycleIds
      : transfer.matchedCycleId
        ? [transfer.matchedCycleId]
        : coverageFor(transfer).cycles.map((c) => c.id);
    return family.filter((c) => suggested.includes(c.id));
  };

  const selectedTotalFor = (transfer: DetectedTransfer): number =>
    selectedCyclesFor(transfer).reduce((sum, c) => sum + (money21(c.amountDue)), 0);

  const handleScan = async () => {
    setScanning(true);
    setScanNote('');
    try {
      const summary = await scanTransferMessages(
        capacitorSmsReader,
        activeStore,
        students,
        dueCycles
      );
      await reload();
      if (!summary.available) {
        // Web / no native SMS inbox — the paste fallback below is the path.
        setPasteOpen(true);
        setScanNote(_t(
          'لا توجد رسائل SMS على الويب — الصق نص رسالة التحويل يدوياً بالأسفل.',
          'No SMS inbox on the web — paste a transfer SMS manually below.',
          'Kein SMS-Posteingang im Web – bitte unten eine Überweisungs-SMS manuell einfügen.'
        ));
      } else if (!summary.permissionGranted) {
        setScanNote(_t(
          'لم يُمنح إذن قراءة الرسائل — فعّل الإذن من إعدادات التطبيق ثم أعد الفحص.',
          'SMS permission was not granted — enable it in the app settings, then scan again.',
          'SMS-Berechtigung wurde nicht erteilt – bitte in den App-Einstellungen aktivieren und erneut scannen.'
        ));
      } else {
        setScanNote(_t(
          `تم الفحص: ${summary.parsed} تحويل جديد (${summary.added})، مكرر ${summary.duplicates}، غير معروف المرسل ${summary.ignoredSenders}.`,
          `Scan done: ${summary.parsed} transfer(s), ${summary.added} new, ${summary.duplicates} duplicate(s), ${summary.ignoredSenders} ignored sender(s).`,
          `Scan fertig: ${summary.parsed} Überweisung(en), ${summary.added} neu, ${summary.duplicates} Duplikat(e), ${summary.ignoredSenders} ignorierte Absender.`
        ));
      }
    } catch (e) {
      console.warn('Auto-payment scan failed:', e);
      setScanNote(_t(
        'تعذّر فحص الرسائل — أعد المحاولة.',
        'Could not scan messages — please try again.',
        'SMS konnten nicht gescannt werden – bitte erneut versuchen.'
      ));
    } finally {
      setScanning(false);
    }
  };

  const handlePaste = async () => {
    // AI first (Arabic or English, InstaPay or Vodafone Cash), regex
    // fallback when the AI path is unavailable — same as the scan.
    const result = await parsePastedSmsTextWithAi(pasteText.trim(), { enabled: true });
    if (!result.ok) {
      triggerToast(_t(
        'النص لا يطابق صيغة رسالة تحويل واردة (InstaPay أو Vodafone Cash) — تأكد أنك نسخت الرسالة كاملة.',
        'This text does not match an inbound transfer SMS (InstaPay or Vodafone Cash) — make sure you pasted the full message.',
        'Dieser Text passt nicht zu einer eingehenden Überweisungs-SMS (InstaPay oder Vodafone Cash) – bitte die vollständige Nachricht einfügen.'
      ));
      return;
    }
    const summary = await ingestParsedTransfers(
      activeStore,
      [result.transfer],
      students,
      dueCycles
    );
    setPasteText('');
    await reload();
    triggerToast(
      summary.added > 0
        ? _t(
            `تم اكتشاف تحويل ${result.transfer.amount} ج من ${result.transfer.senderName} — راجعه بالأسفل قبل التأكيد.`,
            `Detected a transfer of ${result.transfer.amount} EGP from ${result.transfer.senderName} — review it below before confirming.`,
            `Überweisung über ${result.transfer.amount} EGP von ${result.transfer.senderName} erkannt – bitte unten vor dem Bestätigen prüfen.`
          )
        : _t(
            'هذا التحويل مسجَّل من قبل (نفس الرقم المرجعي).',
            'This transfer was already recorded (same reference).',
            'Diese Überweisung wurde bereits erfasst (gleiche Referenz).'
          )
    );
  };

  // THE ONLY recording path in this feature: a teacher tap, through the
  // existing manual cycle-payment path. Never called automatically.
  // One tap may record SEVERAL cycles (siblings: one transfer paying
  // both siblings' cycles) — one markCyclePaymentPaid call per selected
  // cycle, the transfer amount split across them oldest first. If any
  // call fails, nothing is marked confirmed and the card stays pending.
  const handleConfirm = async (transfer: DetectedTransfer) => {
    if (recordingRef.current.has(transfer.id)) return;
    recordingRef.current.add(transfer.id);
    try {
      await confirmTransferOnce(transfer);
    } finally {
      recordingRef.current.delete(transfer.id);
    }
  };

  const confirmTransferOnce = async (transfer: DetectedTransfer) => {
    const studentId = studentFor(transfer);
    // Review19 #3: confirm records only the selected cycles the day
    // filter currently SHOWS — never a hidden one.
    const day = dayFilter[transfer.id] || '';
    const visible = day
      ? familyCyclesFor(studentId).filter((c) => cycleHasLessonOnDay(c, day))
      : selectedCyclesFor(transfer);
    const selected = confirmableCyclesForDayFilter(selectedCyclesFor(transfer), visible, day);
    if (!studentId || selected.length === 0) return;
    // Review21: a needsPricingReview cycle's amount excludes lessons
    // whose fee is unknown — confirming would settle ALL its lessons
    // at the incomplete sum (the manual Finance path blocks this).
    if (selected.some((c) => c.needsPricingReview)) {
      triggerToast(_t(
        'لا يمكن تأكيد الدفع — دورة مختارة سعر بعض حصصها غير معروف والمبلغ ناقص. سجّل السعر أولاً.',
        'Cannot confirm — a selected cycle has unknown lesson fees and its amount is incomplete. Record the price first.',
        'Bestätigung nicht möglich – ein gewählter Zyklus hat unbekannte Preise und der Betrag ist unvollständig.'
      ));
      return;
    }
    // Review19 #7: with accounts known, the money must land in the
    // exact account the card shows — no eligible account, no confirm
    // (never a silent redirect to the default).
    if (financeAccounts !== undefined && !accountFor(transfer)) {
      triggerToast(_t(
        'لا يوجد حساب جنيه نشط لاستلام التحويل — فعّل حساباً بالجنيه أولاً.',
        'No active EGP account to receive this transfer — activate an EGP account first.',
        'Kein aktives EGP-Konto für diese Überweisung – bitte zuerst ein EGP-Konto aktivieren.'
      ));
      return;
    }
    // Defence in depth: a 0 amount never records (ingest already rejects it).
    for (const cycle of selected) {
      if (money21(transfer.amount) <= 0 || money21(cycle.amountDue) <= 0) return; // round21 boolean is no money
    }
    const student = activeStudents.find((s) => s.id === studentId);
    if (!student) return;
    // #6: a retry after a partial failure records only what is left —
    // already-recorded sibling cycles are skipped and their money is
    // not split again over the remaining cycle.
    const remaining = remainingTransferAllocations(transfer, selected);
    // FIX165-J (team23 P2-5): never close a partially-recorded
    // transfer while money is still unrecorded (selection holds only
    // already-recorded cycles), and never close it while selected
    // cycles are unrecorded but the amount is already fully
    // recorded. Warn and keep the card pending instead.
    const remainderBlock = confirmRemainderBlock(transfer, selected);
    if (remainderBlock === 'unrecorded-remainder') {
      triggerToast(_t(
        `لسه فيه ${remaining.amountLeft} ج من التحويل ده ما اتسجلتش — اختر دورة لسه ما اتسجلتش عشان يتسجل الباقي، البطاقة مش هتتقفل قبل كده.`,
        `${remaining.amountLeft} EGP of this transfer is still unrecorded — select a cycle that is not recorded yet so the remainder gets recorded; the card will not close before that.`,
        `${remaining.amountLeft} EGP dieser Überweisung sind noch nicht erfasst – bitte einen noch nicht erfassten Zyklus wählen; die Karte bleibt offen.`
      ));
      return;
    }
    if (remainderBlock === 'already-fully-recorded') {
      triggerToast(_t(
        'مبلغ التحويل ده اتسجل بالكامل قبل كده، بس فيه دورات مختارة لسه ما اتسجلتش — شيل اختيارها أو راجع التسجيل، البطاقة مش هتتقفل وهي مختارة.',
        'This transfer amount was already fully recorded, but selected cycles are still unrecorded — deselect them or review the recording; the card will not close while they are selected.',
        'Der Betrag wurde bereits vollständig erfasst, aber gewählte Zyklen sind noch nicht erfasst – bitte Auswahl aufheben oder Erfassung prüfen.'
      ));
      return;
    }
    const allocations = splitAmountAcrossCycles(remaining.amountLeft, remaining.cycles);
    const coveredTotal = allocations.reduce((sum, a) => sum + a.amountPaid, 0)
      + (transfer.recordedAllocations || []).reduce((sum, r) => sum + (money21(r.amount)), 0);
    if (coveredTotal <= 0) return;
    setConfirmingRef(transfer.id);
    try {
      let failed = 0;
      const paidNames: string[] = [];
      for (const { cycle, amountPaid } of allocations) {
        const cycleStudent = activeStudents.find((s) => s.id === cycle.studentId) || student;
        const res = await markCyclePaymentPaid({
          studentId: cycle.studentId,
          studentName: cycleStudent.name,
          groupId: cycle.groupId,
          groupName: cycle.groupName,
          amountDue: money21(cycle.amountDue),
          amountPaid,
          lessonDates: cycle.lessonDates,
          lessonIds: cycle.lessonIds,
          existingPaymentRecordId: cycle.existingPaymentRecordId,
          bundleSize: freshShareBundleSize(cycle),
          notes: `تحويل ${transferChannelLabel(transfer.source)} — مرجع ${transfer.reference}`,
          // Review17 #3/#4: land in the picked account (bank/wallet,
          // not default cash) on the transfer's own date.
          accountId: accountFor(transfer) || undefined,
          // Review23r3: substring bucketed a Cairo-evening transfer
          // on its UTC day — paidDate is the Cairo calendar day.
          paidDate: transfer.transferDateIso ? (normalizeDateToISO(transfer.transferDateIso) || undefined) : undefined,
        });
        if (res.ok) {
          paidNames.push(cycleStudent.name);
          // #6: persist this allocation before attempting the next,
          // so a failure (or crash) mid-loop cannot double-record it.
          await recordTransferAllocation(activeStore, transfer.id, {
            cycleId: cycle.id, studentId: cycle.studentId, amount: amountPaid,
          });
        } else failed += 1;
      }
      if (failed > 0) {
        await reload(); // #6: refresh recordedAllocations for the retry
        triggerToast(_t(
          'تعذّر تسجيل بعض الدورات — ما سُجِّل محفوظ ولن يتكرر، أعد المحاولة للباقي.',
          'Some cycles could not be recorded — nothing was fully recorded, please try again.',
          'Einige Zyklen konnten nicht erfasst werden – nichts wurde vollständig erfasst, bitte erneut versuchen.'
        ));
        return;
      }
      // Learn only AFTER a successful recording (plan §6).
      await learnSenderMapping(activeStore, transfer, student.id);
      await markDetectedConfirmed(activeStore, transfer.id);
      await reload();
      const names = [...new Set(paidNames)].join('، ');
      triggerToast(_t(
        `تم تسجيل ${coveredTotal} ج دفعة لـ ${names}.`,
        `Recorded ${coveredTotal} EGP as a payment for ${names}.`,
        `${coveredTotal} EGP als Zahlung für ${names} erfasst.`
      ));
    } catch (e) {
      // Team15: a throw AFTER a cycle was recorded (allocation
      // persist / learn / mark-confirmed on full storage) used to
      // escape unhandled — no toast, card still pending, and a
      // blind retry could re-record. Surface it and reload so the
      // recorded allocations show before any retry.
      console.warn('Auto-payment confirm failed:', e);
      await reload().catch(() => undefined);
      triggerToast(_t(
        'حدث خطأ أثناء التسجيل — راجع البطاقة قبل إعادة المحاولة، ما سُجِّل محفوظ ولن يتكرر.',
        'Something failed while recording — review the card before retrying; what was recorded is saved and will not repeat.',
        'Fehler beim Erfassen – bitte Karte vor erneutem Versuch prüfen; Erfasstes bleibt gespeichert.'
      ));
    } finally {
      setConfirmingRef(null);
    }
  };

  // Learn-only (2026-12-11): the parent sent money but NOTHING is due
  // right now — no payment is recorded, the sender→student link is just
  // learned so the NEXT transfer auto-fills the student. The card still
  // shows, with only this button (plus dismiss).
  const handleLearn = async (transfer: DetectedTransfer) => {
    if (recordingRef.current.has(transfer.id)) return;
    const studentId = studentFor(transfer);
    if (!studentId) return;
    const student = activeStudents.find((s) => s.id === studentId);
    if (!student) return;
    setLearningRef(transfer.id);
    try {
      await learnSenderMapping(activeStore, transfer, student.id);
      await reload();
      triggerToast(_t(
        `تم التعلّم: ${transfer.senderName} هو ولي أمر ${student.name} — التحويل التالي منه سيُملأ تلقائياً. لم يُسجَّل أي دفع.`,
        `Learned: ${transfer.senderName} is ${student.name}'s parent — the next transfer from this sender will auto-fill. No payment was recorded.`,
        `Gelernt: ${transfer.senderName} ist der Elternteil von ${student.name} – die nächste Überweisung von diesem Absender wird automatisch ausgefüllt. Es wurde keine Zahlung erfasst.`
      ));
    } finally {
      setLearningRef(null);
    }
  };

  const handleDismiss = async (transfer: DetectedTransfer) => {
    // Team15: dismissing mid-recording raced mark-confirmed and
    // could hide a card whose payment was just recorded.
    if (recordingRef.current.has(transfer.id)) return;
    // Review18 #4: part recorded + part not — the first tap warns
    // with the exact unrecorded remainder instead of hiding the card
    // (and the missing money) forever. Only the second tap dismisses.
    const { recorded, remaining } = partiallyRecordedRemaining(transfer);
    if (recorded > 0 && remaining > 0 && dismissArmedRef !== transfer.id) {
      setDismissArmedRef(transfer.id);
      triggerToast(_t(
        `تنبيه: سُجِّل ${recorded} ج من هذا التحويل ويتبقى ${remaining} ج لم تُسجَّل — اضغط «تجاهل» مرة أخرى لإخفاء البطاقة رغم ذلك.`,
        `Warning: ${recorded} EGP of this transfer was recorded and ${remaining} EGP was not — tap Dismiss again to hide the card anyway.`,
        `Warnung: ${recorded} EGP dieser Überweisung wurden erfasst, ${remaining} EGP nicht – erneut auf Ignorieren tippen, um die Karte trotzdem auszublenden.`
      ));
      return;
    }
    setDismissArmedRef(null);
    await markDetectedDismissed(activeStore, transfer.id);
    await reload();
  };

  const handleDeleteMapping = async (senderKey: string) => {
    await deleteSenderMapping(activeStore, senderKey);
    await reload();
  };

  const handleClearAll = async () => {
    if (!clearArmed) {
      setClearArmed(true);
      return;
    }
    await clearAllSenderMappings(activeStore);
    setClearArmed(false);
    await reload();
    triggerToast(_t(
      'تم مسح كل الروابط المُتعلَّمة.',
      'All learned sender links were cleared.',
      'Alle gelernten Absender-Verknüpfungen wurden gelöscht.'
    ));
  };

  if (!pageOpen) {
    return (
      <button
        type="button"
        onClick={() => setPageOpen(true)}
        aria-label={_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
        className="w-full bg-surface border border-surface-border rounded-xl p-3 shadow-2xs flex items-center justify-between gap-2 text-start cursor-pointer hover:bg-surface-hover transition-colors min-h-[44px]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Banknote className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-black truncate">
            {_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
          </span>
          {pending.length > 0 && (
            <span className="bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
              {pending.length}
            </span>
          )}
        </span>
        <ChevronLeft className="w-5 h-5 text-text-muted shrink-0 rtl:rotate-180" />
      </button>
    );
  }

  return (
    <DrillInPageShell
      pageId="auto-payment-detection"
      title={_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
      onBack={() => setPageOpen(false)}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
    <div className="bg-surface flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Banknote className="w-4 h-4 text-primary shrink-0" />
          <h3 className="text-sm font-black">
            {_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
          </h3>
          {pending.length > 0 && (
            <span className="bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {pending.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="h-8 px-2.5 rounded-lg bg-primary text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            {scanning
              ? _t('جارٍ الفحص…', 'Scanning…', 'Scannen…')
              : _t('افحص رسائل التحويلات', 'Scan transfer messages', 'Überweisungs-SMS scannen')}
          </button>
        </div>
      </div>

      {scanNote && (
        <p className="text-[11px] bg-surface-hover rounded-lg px-2 py-1.5">{scanNote}</p>
      )}

      {pasteOpen && (
        <div className="space-y-1.5">
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={3}
            dir="auto"
            placeholder={_t(
              'الصق هنا نص رسالة تحويل كاملاً (InstaPay أو Vodafone Cash — للويب وللاختبار)…',
              'Paste the full transfer SMS text here (InstaPay or Vodafone Cash — web / testing)…',
              'Hier den vollständigen Text einer Überweisungs-SMS einfügen (InstaPay oder Vodafone Cash – Web / Test)…'
            )}
            className="w-full text-xs bg-surface-hover border border-surface-border rounded-lg p-2 outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handlePaste}
              disabled={!pasteText.trim()}
              className="h-8 px-3 rounded-lg bg-primary text-white text-[11px] font-bold disabled:opacity-50"
            >
              {_t('حلّل الرسالة', 'Parse message', 'Nachricht auswerten')}
            </button>
          </div>
        </div>
      )}

      {/* Pending confirmation cards */}
      {pending.length === 0 ? (
        <p className="text-[11px] text-text-muted">
          {_t(
            'لا توجد تحويلات بانتظار المراجعة.',
            'No transfers waiting for review.',
            'Keine Überweisungen zur Prüfung.'
          )}
        </p>
      ) : (
        <div className="space-y-2">
          {unknownCount > 0 && (
            <p className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" />
              {_t(
                `تحويلات غير معروفة: ${unknownCount} — اختر الطالب يدوياً.`,
                `Unknown transfers: ${unknownCount} — pick the student manually.`,
                `Unbekannte Überweisungen: ${unknownCount} – bitte den Schüler manuell wählen.`
              )}
            </p>
          )}
          {pending.map((transfer) => {
            const studentId = studentFor(transfer);
            const day = dayFilter[transfer.id] || '';
            const familyAll = familyCyclesFor(studentId);
            const familyCycles = day
              ? familyAll.filter((c) => cycleHasLessonOnDay(c, day))
              : familyAll;
            const coverage = coverageFor(transfer);
            // Review19 #3: totals/confirm read the VISIBLE selection;
            // hidden selected cycles stay chosen but unconfirmed, and
            // the confirm button never vanishes just because the
            // filter hides everything (it disables with a note).
            const rawSelected = selectedCyclesFor(transfer);
            const selected = confirmableCyclesForDayFilter(rawSelected, familyCycles, day);
            const hiddenSelectedCount = rawSelected.length - selected.length;
            const selectedTotal = selected.reduce((sum, c) => sum + (money21(c.amountDue)), 0);
            const hasDueCycles = familyAll.length > 0;
            // Confirm stays possible for a partial amount (old behaviour:
            // one cycle selected, amount < its due → partial payment).
            // Review19 #7: and only into a shown eligible account.
            const canConfirm = Boolean(studentId && selected.length > 0 && money21(transfer.amount) > 0
              && !selected.some((c) => c.needsPricingReview)
              && (financeAccounts === undefined || accountFor(transfer)));
            const studentOptions = day
              ? activeStudents.filter(
                  (s) =>
                    s.id === studentId ||
                    (dueCycles || []).some(
                      (c) => c && c.studentId === s.id && cycleHasLessonOnDay(c, day)
                    )
                )
              : activeStudents;
            const coverageText =
              coverage.kind === 'siblings'
                ? _t(
                    `المبلغ يغطي دورتي الأخوين (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) — اختر الدورات للتأكيد.`,
                    `This amount covers both siblings' cycles (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) — pick the cycles to confirm.`,
                    `Dieser Betrag deckt die Zyklen beider Geschwister (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) – bitte die zu bestätigenden Zyklen wählen.`
                  )
                : coverage.kind === 'exact'
                  ? _t(
                      'المبلغ يساوي دين الدورة بالظبط.',
                      'The amount exactly equals the cycle debt.',
                      'Der Betrag entspricht genau der Zyklusschuld.'
                    )
                  : coverage.kind === 'overpay'
                    ? _t(
                        `المبلغ يغطي كل الدورات المستحقة للعائلة (${coverage.total} ج) ويتبقى ${coverage.leftover} ج كمقدم.`,
                        `The amount covers all the family's due cycles (${coverage.total} EGP) with ${coverage.leftover} EGP left as an advance.`,
                        `Der Betrag deckt alle fälligen Zyklen der Familie (${coverage.total} EGP), ${coverage.leftover} EGP bleiben als Vorauszahlung.`
                      )
                    : coverage.kind === 'partial'
                      ? _t(
                          'المبلغ أقل من أي دورة مستحقة — سيُسجَّل كدفعة جزئية للدورة المختارة.',
                          'The amount is less than any due cycle — it will be recorded as a partial payment for the chosen cycle.',
                          'Der Betrag ist kleiner als jeder fällige Zyklus – er wird als Teilzahlung für den gewählten Zyklus erfasst.'
                        )
                      : '';
            return (
              <div
                key={transfer.id}
                className="border border-surface-border rounded-lg p-2.5 space-y-2 bg-surface-hover/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-black">
                      {transfer.amount} {_t('ج', 'EGP', 'EGP')} — {transfer.senderName}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {transfer.transferDateIso.replace('T', ' ')} • {transferChannelLabel(transfer.source)}
                      {transfer.accountLast4 ? ` • ****${transfer.accountLast4}` : ''}
                      {transfer.senderPhone ? ` • ${transfer.senderPhone}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                      normTok21(transfer.confidence) === 'learned'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : normTok21(transfer.confidence) === 'suggested'
                          ? 'bg-sky-500/15 text-sky-600'
                          : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {normTok21(transfer.confidence) === 'learned'
                      ? _t('معروف ✓', 'Known ✓', 'Bekannt ✓')
                      : normTok21(transfer.confidence) === 'suggested'
                        ? _t('مقترح', 'Suggested', 'Vorgeschlagen')
                        : _t('غير معروف', 'Unknown', 'Unbekannt')}
                  </span>
                </div>

                {/* Day filter: narrows the crowded picker lists to one day's lessons. */}
                <label className="text-[11px] font-bold flex items-center gap-1.5">
                  <span>{_t('فلترة باليوم', 'Filter by day', 'Nach Tag filtern')}</span>
                  <input
                    type="date"
                    value={day}
                    onChange={(e) =>
                      setDayFilter((prev) => ({ ...prev, [transfer.id]: e.target.value }))
                    }
                    className="h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                  />
                  {day && (
                    <button
                      type="button"
                      onClick={() =>
                        setDayFilter((prev) => ({ ...prev, [transfer.id]: '' }))
                      }
                      className="h-8 px-2 rounded-lg border border-surface-border text-[11px] font-bold hover:bg-surface-hover"
                    >
                      {_t('مسح', 'Clear', 'Löschen')}
                    </button>
                  )}
                </label>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold space-y-1 block">
                    <span>{_t('ده ولي أمر مين؟', 'Whose parent is this?', 'Wessen Elternteil ist das?')}</span>
                    <select
                      value={studentId}
                      onChange={(e) => {
                        setChosenStudent((prev) => ({ ...prev, [transfer.id]: e.target.value }));
                        setChosenCycles((prev) => {
                          const next = { ...prev };
                          delete next[transfer.id];
                          return next;
                        });
                      }}
                      className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                    >
                      <option value="">
                        {_t('— اختر الطالب —', '— Pick a student —', '— Schüler wählen —')}
                      </option>
                      {studentOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Review17 #3: receiving account — defaults to the
                      channel's account (bank/wallet), never silently
                      the default cash account. */}
                  {financeAccounts !== undefined && liveAccounts.length === 0 && (
                    <p className="text-[11px] font-bold text-amber-600">
                      {_t(
                        'لا يوجد حساب جنيه نشط لاستلام التحويل — فعّل حساباً بالجنيه أولاً.',
                        'No active EGP account to receive this transfer — activate an EGP account first.',
                        'Kein aktives EGP-Konto für diese Überweisung – bitte zuerst ein EGP-Konto aktivieren.'
                      )}
                    </p>
                  )}
                  {liveAccounts.length > 0 && (
                    <label className="text-[11px] font-bold space-y-1 block">
                      <span>{_t('وصل على حساب', 'Received in account', 'Eingegangen auf Konto')}</span>
                      <select
                        value={accountFor(transfer)}
                        onChange={(e) =>
                          setChosenAccount((prev) => ({ ...prev, [transfer.id]: e.target.value }))
                        }
                        className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                      >
                        {liveAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {/* Covered cycles: checkboxes so the teacher picks which
                      lessons this transfer pays (siblings: both cycles). */}
                  <div className="text-[11px] font-bold space-y-1">
                    <span>{_t('الدورات التي يغطيها التحويل', 'Cycles this transfer covers', 'Zyklen, die diese Überweisung abdeckt')}</span>
                    {!studentId ? (
                      <p className="font-normal text-text-muted">
                        {_t('اختر الطالب أولاً.', 'Pick a student first.', 'Bitte zuerst einen Schüler wählen.')}
                      </p>
                    ) : !hasDueCycles ? (
                      <p className="font-normal text-text-muted">
                        {_t(
                          'لا توجد دورة مستحقة لهذا الطالب (أو لعائلته) — لا يمكن تسجيل دفع الآن، لكن يمكنك تعلّم المرسل بالزر بالأسفل.',
                          'No due cycle for this student (or their family) — no payment can be recorded now, but you can still learn the sender with the button below.',
                          'Kein fälliger Zyklus für diesen Schüler (oder seine Familie) – es kann jetzt keine Zahlung erfasst werden, aber der Absender kann mit der Schaltfläche unten gelernt werden.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {/* Review19 #3: hidden-by-filter selections are
                            named, never silently confirmed. */}
                        {day && familyCycles.length === 0 && (
                          <p className="font-normal text-amber-600">
                            {_t(
                              'فلتر اليوم يخفي كل الدورات — امسح الفلتر لعرضها وتأكيدها.',
                              'The day filter hides every cycle — clear it to see and confirm them.',
                              'Der Tagesfilter blendet alle Zyklen aus – bitte löschen, um sie zu sehen und zu bestätigen.'
                            )}
                          </p>
                        )}
                        {hiddenSelectedCount > 0 && (
                          <p className="font-normal text-amber-600">
                            {_t(
                              `${hiddenSelectedCount} دورة مختارة مخفية بالفلتر — لن تُؤكَّد الآن.`,
                              `${hiddenSelectedCount} selected cycle(s) hidden by the filter — they will not be confirmed now.`,
                              `${hiddenSelectedCount} ausgewählte(r) Zyklus/Zyklen durch den Filter ausgeblendet – sie werden jetzt nicht bestätigt.`
                            )}
                          </p>
                        )}
                        {familyCycles.map((c) => {
                          const checked = selected.some((s) => s.id === c.id);
                          return (
                            <label
                              key={c.id}
                              className="flex items-center gap-2 font-normal bg-surface border border-surface-border rounded-lg px-2 py-1.5 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setChosenCycles((prev) => {
                                    // #3: toggle against the FULL selection,
                                    // so filtering never drops hidden picks.
                                    const current = prev[transfer.id] ?? rawSelected.map((s) => s.id);
                                    const next = checked
                                      ? current.filter((id) => id !== c.id)
                                      : [...current, c.id];
                                    return { ...prev, [transfer.id]: next };
                                  })
                                }
                                className="w-4 h-4 shrink-0"
                              />
                              <span className="min-w-0">
                                {c.studentName} — {c.groupName} — {c.amountDue} {_t('ج', 'EGP', 'EGP')}
                              </span>
                            </label>
                          );
                        })}
                        <p className="font-normal text-text-muted">
                          {_t(
                            `المختار: ${selectedTotal} ج من ${transfer.amount} ج` +
                              (selectedTotal < transfer.amount
                                ? ` — يتبقى ${transfer.amount - selectedTotal} ج كمقدم.`
                                : selectedTotal > transfer.amount
                                  ? ' — المبلغ أقل من المختار، سيُسجَّل كدفعة جزئية.'
                                  : '.'),
                            `Selected: ${selectedTotal} EGP of ${transfer.amount} EGP` +
                              (selectedTotal < transfer.amount
                                ? ` — ${transfer.amount - selectedTotal} EGP left as an advance.`
                                : selectedTotal > transfer.amount
                                  ? ' — the amount is less than the selection, it will be recorded as a partial payment.'
                                  : '.'),
                            `Ausgewählt: ${selectedTotal} EGP von ${transfer.amount} EGP` +
                              (selectedTotal < transfer.amount
                                ? ` — ${transfer.amount - selectedTotal} EGP bleiben als Vorauszahlung.`
                                : selectedTotal > transfer.amount
                                  ? ' – der Betrag ist kleiner als die Auswahl, er wird als Teilzahlung erfasst.'
                                  : '.')
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {coverageText && (
                  <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {coverageText}
                  </p>
                )}

                {/* Review18 #4: a partially recorded transfer keeps its
                    unrecorded remainder visible on the card itself. */}
                {(() => {
                  const partial = partiallyRecordedRemaining(transfer);
                  if (!(partial.recorded > 0 && partial.remaining > 0)) return null;
                  return (
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1.5 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {_t(
                        `سُجِّل ${partial.recorded} ج من ${transfer.amount} ج — يتبقى ${partial.remaining} ج لم تُسجَّل بعد.`,
                        `${partial.recorded} EGP of ${transfer.amount} EGP recorded — ${partial.remaining} EGP still unrecorded.`,
                        `${partial.recorded} EGP von ${transfer.amount} EGP erfasst – ${partial.remaining} EGP noch nicht erfasst.`
                      )}
                    </p>
                  );
                })()}

                <div className="flex items-center gap-1.5 flex-wrap">
                  {hasDueCycles ? (
                    <button
                      type="button"
                      onClick={() => void handleConfirm(transfer)}
                      disabled={!canConfirm || confirmingRef === transfer.id}
                      className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {confirmingRef === transfer.id
                        ? _t('جارٍ التسجيل…', 'Recording…', 'Wird erfasst…')
                        : _t('تأكيد الدفع', 'Confirm payment', 'Zahlung bestätigen')}
                    </button>
                  ) : (
                    studentId && (
                      <button
                        type="button"
                        onClick={() => void handleLearn(transfer)}
                        disabled={learningRef === transfer.id}
                        className="h-8 px-3 rounded-lg bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {learningRef === transfer.id
                          ? _t('جارٍ التعلّم…', 'Learning…', 'Wird gelernt…')
                          : _t('تعلّم المرسل فقط', 'Learn sender only', 'Nur Absender lernen')}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDismiss(transfer)}
                    disabled={confirmingRef === transfer.id}
                    className="h-8 px-3 rounded-lg border border-surface-border text-[11px] font-bold flex items-center gap-1 hover:bg-surface-hover disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    {dismissArmedRef === transfer.id
                      ? _t('تجاهل رغم الباقي؟', 'Dismiss despite remainder?', 'Trotz Rest ignorieren?')
                      : _t('تجاهل', 'Dismiss', 'Ignorieren')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Learned map manager */}
      <div className="pt-1 border-t border-surface-border">
        <button
          type="button"
          onClick={() => setShowMappings((v) => !v)}
          className="text-[11px] font-bold flex items-center gap-1 hover:underline"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {_t(
            `المرسلون المُتعلَّمون (${mappings.length}) — على جهازك فقط`,
            `Learned senders (${mappings.length}) — on this device only`,
            `Gelernte Absender (${mappings.length}) – nur auf diesem Gerät`
          )}
        </button>
        {showMappings && (
          <div className="mt-2 space-y-1.5">
            {mappings.length === 0 ? (
              <p className="text-[11px] text-text-muted">
                {_t(
                  'لم يتعلّم البرنامج أي مرسل بعد — يُحفظ الربط بعد أول تأكيد دفع.',
                  'No sender learned yet — a link is saved after the first confirmed payment.',
                  'Noch kein Absender gelernt – eine Verknüpfung wird nach der ersten bestätigten Zahlung gespeichert.'
                )}
              </p>
            ) : (
              mappings.map((m) => {
                const student = activeStudents.find((s) => s.id === m.studentId);
                return (
                  <div
                    key={m.senderKey}
                    className="flex items-center justify-between gap-2 text-[11px] bg-surface-hover rounded-lg px-2 py-1.5"
                  >
                    <span className="min-w-0">
                      <span className="font-bold">{m.senderName}</span>
                      {' → '}
                      <span>{student?.name || _t('طالب محذوف', 'Deleted student', 'Gelöschter Schüler')}</span>
                      <span className="text-text-muted"> ({m.confirmCount}×)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMapping(m.senderKey)}
                      title={_t('حذف الربط', 'Delete link', 'Verknüpfung löschen')}
                      className="p-1 rounded hover:bg-surface text-text-muted shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
            {mappings.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className={`h-8 px-3 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                  clearArmed
                    ? 'bg-red-600 text-white border-red-600'
                    : 'border-surface-border hover:bg-surface-hover'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                {clearArmed
                  ? _t('اضغط مجدداً للتأكيد: امسح كل ما تعلّمته', 'Tap again to confirm: clear everything learned', 'Zum Bestätigen erneut tippen: alles Gelernte löschen')
                  : _t('امسح كل ما تعلّمته', 'Clear everything learned', 'Alles Gelernte löschen')}
              </button>
            )}
            <p className="text-[10px] text-text-muted flex items-center gap-1">
              <BookOpen className="w-3 h-3 shrink-0" />
              {_t(
                'الروابط المُتعلَّمة لا تُزامَن ولا تُرفع — تبقى على هذا الجهاز فقط.',
                'Learned links are never synced or uploaded — they stay on this device only.',
                'Gelernte Verknüpfungen werden nie synchronisiert oder hochgeladen – sie bleiben nur auf diesem Gerät.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
    </DrillInPageShell>
  );
};
