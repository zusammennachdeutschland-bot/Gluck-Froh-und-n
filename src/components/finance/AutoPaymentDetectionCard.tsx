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

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ScanSearch, Check, X, Trash2, Search, AlertTriangle, ShieldCheck,
  Banknote, HelpCircle, BookOpen, Eraser,
} from 'lucide-react';
import type { Student } from '../../types';
import type { DuePaymentCycle } from '../../utils/paymentUtils';
import {
  capacitorSmsReader,
  clearAllSenderMappings,
  deleteSenderMapping,
  ingestParsedTransfers,
  learnSenderMapping,
  localDetectionStore,
  markDetectedConfirmed,
  markDetectedDismissed,
  parsePastedSmsTextWithAi,
  scanTransferMessages,
  transferChannelLabel,
  type DetectedTransfer,
  type DetectionStore,
  type SenderPaymentMapping,
} from '../../services/autoPaymentDetectionService';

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
    notes?: string;
    accountId?: string;
  }) => Promise<{ ok: boolean; error?: unknown }>;
  triggerToast: (message: string) => void;
  _t: (ar: string, en: string, de: string) => string;
  /** Injectable store (tests pass a memory store; default is device-local). */
  store?: DetectionStore;
}

export const AutoPaymentDetectionCard: React.FC<AutoPaymentDetectionCardProps> = ({
  students,
  dueCycles,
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
  const [confirmingRef, setConfirmingRef] = useState<string | null>(null);
  // Per-card teacher choices (student + cycle), seeded from the suggestion.
  const [chosenStudent, setChosenStudent] = useState<Record<string, string>>({});
  const [chosenCycle, setChosenCycle] = useState<Record<string, string>>({});

  const activeStudents = useMemo(
    () => (students || []).filter((s) => s && !s.deleted && s.status !== 'archived'),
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
    () => detected.filter((d) => d.status === 'pending'),
    [detected]
  );
  const unknownCount = pending.filter((d) => d.confidence === 'unknown').length;

  const studentFor = (transfer: DetectedTransfer): string =>
    chosenStudent[transfer.id] ?? transfer.suggestedStudentId ?? '';

  const cyclesFor = (studentId: string): DuePaymentCycle[] =>
    (dueCycles || []).filter((c) => c && c.studentId === studentId);

  const cycleFor = (transfer: DetectedTransfer): DuePaymentCycle | undefined => {
    const studentId = studentFor(transfer);
    if (!studentId) return undefined;
    const list = cyclesFor(studentId);
    const chosen = chosenCycle[transfer.id];
    return list.find((c) => c.id === chosen) || list.find((c) => c.id === transfer.matchedCycleId) || list[0];
  };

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
  const handleConfirm = async (transfer: DetectedTransfer) => {
    const studentId = studentFor(transfer);
    const cycle = cycleFor(transfer);
    if (!studentId || !cycle) return;
    // Defence in depth: a 0 amount never records (ingest already rejects it).
    if (transfer.amount <= 0 || cycle.amountDue <= 0) return;
    const student = activeStudents.find((s) => s.id === studentId);
    if (!student) return;
    setConfirmingRef(transfer.id);
    try {
      const res = await markCyclePaymentPaid({
        studentId: student.id,
        studentName: student.name,
        groupId: cycle.groupId,
        groupName: cycle.groupName,
        amountDue: cycle.amountDue,
        amountPaid: transfer.amount,
        lessonDates: cycle.lessonDates,
        lessonIds: cycle.lessonIds,
        existingPaymentRecordId: cycle.existingPaymentRecordId,
        notes: `تحويل ${transferChannelLabel(transfer.source)} — مرجع ${transfer.reference}`,
      });
      if (!res.ok) {
        triggerToast(_t(
          'تعذّر تسجيل الدفعة — لم يُسجَّل شيء، أعد المحاولة.',
          'Could not record the payment — nothing was recorded, please try again.',
          'Zahlung konnte nicht erfasst werden – nichts wurde gespeichert, bitte erneut versuchen.'
        ));
        return;
      }
      // Learn only AFTER a successful recording (plan §6).
      await learnSenderMapping(activeStore, transfer, student.id);
      await markDetectedConfirmed(activeStore, transfer.reference);
      await reload();
      triggerToast(_t(
        `تم تسجيل ${transfer.amount} ج دفعة لـ ${student.name}.`,
        `Recorded ${transfer.amount} EGP as a payment for ${student.name}.`,
        `${transfer.amount} EGP als Zahlung für ${student.name} erfasst.`
      ));
    } finally {
      setConfirmingRef(null);
    }
  };

  const handleDismiss = async (transfer: DetectedTransfer) => {
    await markDetectedDismissed(activeStore, transfer.reference);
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

  return (
    <div className="bg-surface border border-surface-border rounded-xl p-3 space-y-3 shadow-2xs">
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
            onClick={() => setPasteOpen((v) => !v)}
            className="h-8 px-2.5 rounded-lg border border-surface-border text-[11px] font-bold hover:bg-surface-hover flex items-center gap-1"
          >
            <Search className="w-3.5 h-3.5" />
            {_t('لصق رسالة', 'Paste SMS', 'SMS einfügen')}
          </button>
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

      <p className="text-[11px] text-text-muted leading-relaxed">
        {_t(
          'يفحص آخر 7 أيام من رسائل InstaPay وVodafone Cash فقط، على جهازك — ولا يسجّل أي دفعة من غير تأكيدك. تحقّق دائماً من رصيدك؛ رسائل SMS قابلة للتزوير.',
          'Scans only the last 7 days of InstaPay and Vodafone Cash messages, on your device — and never records a payment without your confirmation. Always check your balance; SMS can be faked.',
          'Scannt nur die letzten 7 Tage an InstaPay- und Vodafone-Cash-Nachrichten, auf Ihrem Gerät – und erfasst nie eine Zahlung ohne Ihre Bestätigung. Bitte immer den Kontostand prüfen; SMS können gefälscht sein.'
        )}
      </p>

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
            const cycle = cycleFor(transfer);
            const amountMismatch =
              cycle !== undefined && Math.abs(cycle.amountDue - transfer.amount) >= 0.005;
            const canConfirm = Boolean(studentId && cycle && transfer.amount > 0);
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
                      transfer.confidence === 'learned'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : transfer.confidence === 'suggested'
                          ? 'bg-sky-500/15 text-sky-600'
                          : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {transfer.confidence === 'learned'
                      ? _t('معروف ✓', 'Known ✓', 'Bekannt ✓')
                      : transfer.confidence === 'suggested'
                        ? _t('مقترح', 'Suggested', 'Vorgeschlagen')
                        : _t('غير معروف', 'Unknown', 'Unbekannt')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  <label className="text-[11px] font-bold space-y-1 block">
                    <span>{_t('ده ولي أمر مين؟', 'Whose parent is this?', 'Wessen Elternteil ist das?')}</span>
                    <select
                      value={studentId}
                      onChange={(e) => {
                        setChosenStudent((prev) => ({ ...prev, [transfer.id]: e.target.value }));
                        setChosenCycle((prev) => ({ ...prev, [transfer.id]: '' }));
                      }}
                      className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                    >
                      <option value="">
                        {_t('— اختر الطالب —', '— Pick a student —', '— Schüler wählen —')}
                      </option>
                      {activeStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-[11px] font-bold space-y-1 block">
                    <span>{_t('الدورة', 'Cycle', 'Zyklus')}</span>
                    <select
                      value={cycle?.id || ''}
                      disabled={!studentId}
                      onChange={(e) =>
                        setChosenCycle((prev) => ({ ...prev, [transfer.id]: e.target.value }))
                      }
                      className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none disabled:opacity-50"
                    >
                      {cyclesFor(studentId).length === 0 && (
                        <option value="">
                          {_t('لا توجد دورة مستحقة', 'No due cycle', 'Kein fälliger Zyklus')}
                        </option>
                      )}
                      {cyclesFor(studentId).map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.groupName} — {c.amountDue} {_t('ج', 'EGP', 'EGP')}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                {amountMismatch && cycle && (
                  <p className="text-[11px] text-amber-600 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {_t(
                      `المبلغ (${transfer.amount} ج) لا يساوي دين الدورة (${cycle.amountDue} ج) — سيُسجَّل كدفعة جزئية/مقدمة. تأكد من الدورة.`,
                      `The amount (${transfer.amount} EGP) does not equal the cycle debt (${cycle.amountDue} EGP) — it will be recorded as a partial / advance payment. Check the cycle.`,
                      `Der Betrag (${transfer.amount} EGP) entspricht nicht der Zyklusschuld (${cycle.amountDue} EGP) – er wird als Teil-/Vorauszahlung erfasst. Bitte den Zyklus prüfen.`
                    )}
                  </p>
                )}

                <div className="flex items-center gap-1.5">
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
                  <button
                    type="button"
                    onClick={() => void handleDismiss(transfer)}
                    className="h-8 px-3 rounded-lg border border-surface-border text-[11px] font-bold flex items-center gap-1 hover:bg-surface-hover"
                  >
                    <X className="w-3.5 h-3.5" />
                    {_t('تجاهل', 'Dismiss', 'Ignorieren')}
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
  );
};
