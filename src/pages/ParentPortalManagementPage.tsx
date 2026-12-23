/**
 * Parent portal management page (teacher only) — tab "بوابة أولياء الأمور"
 * after "الطلاب".
 *
 * Complements (does not replace) the token section in StudentProfileModal.
 * Lists every student with their fixed portal link status; per-student
 * actions: create / copy / open / send via WhatsApp / regenerate / revoke /
 * "update data now" (force snapshot publish). Header actions: create links
 * for all students without one, update all, filter, search.
 *
 * Data: one Firestore query (parent_portal_tokens where ownerUid == uid)
 * via useParentPortalTokens; student/group names from AppContext (local).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  ExternalLink,
  Link2,
  RefreshCw,
  Search,
  Trash2,
  MessageCircle,
  RotateCcw,
  Plus,
  AlertTriangle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth } from '../shared/firebaseCloudSync';
import { buildWhatsAppUrl, formatWhatsAppPhone, openWhatsAppUrl } from '../utils/phoneUtils';
import {
  buildParentPortalLink,
  buildTokensByStudentMap,
  findSiblingGroups,
  getFamilyStudentIds,
  isPortalSnapshotStale,
  portalSnapshotStampForStudent,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import { getVercelPublicDomain } from '../shared/firebaseCloudSync';
import { useParentPortalTokens } from '../hooks/useParentPortalTokens';
import { publishParentPortalSnapshotForStudentNow } from '../services/parentPortalSnapshotPublisher';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import { MirrorPortalStalenessNote } from '../components/MirrorPortalStalenessNote';
import { runBulkPublish } from '../shared/bulkPublish';
import {
  buildNoticePaymentInput,
  shouldSkipNoticeAsAlreadyRecorded,
  isParentPortalPartialError,
  listParentPaymentNotices,
  markParentPaymentNoticeHandled,
  syncLocalParentPortalTokens,
  type ParentPaymentNotice
} from '../shared/parentPortalService';
import { isGroupMissingPricing } from '../utils/paymentUtils';
import { formatLocalDate } from '../utils/timeUtils';
import { isArchivedRecord, isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards';

type Filter = 'all' | 'with_link' | 'without_link' | 'revoked';

function formatCairo(iso: string | null | undefined): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('ar-EG', {
      dateStyle: 'short',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo'
    });
  } catch {
    return '—';
  }
}

function isFresh(lastSnapshotAt: string | null | undefined): boolean {
  if (!lastSnapshotAt) return false;
  const t = new Date(lastSnapshotAt).getTime();
  if (Number.isNaN(t)) return false;
  // A far-future stamp is malformed, not fresh (stale warning honesty).
  if (t - Date.now() > 5 * 60 * 1000) return false;
  return Date.now() - t < 24 * 60 * 60 * 1000;
}

export const ParentPortalManagementPage: React.FC = () => {
  const {
    students,
    groups,
    lessons,
    groupWeeklySessions,
    payments,
    certificates,
    getFullLessonsSnapshot,
    financeAccounts,
    markCyclePaymentPaid,
    t,
    _t,
    language,
    triggerToast
  } = useApp();
  const { tokens, loading, error, docsStale, refresh, createFor, regenerateFor, revokeFor, mergeFamily } =
    useParentPortalTokens();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmRegenerateId, setConfirmRegenerateId] = useState<string | null>(null);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [confirmCreateAll, setConfirmCreateAll] = useState(false);
  // Sibling confirmation: group key = normalized parent phone. Dismissals
  // live only for this session — declining means "fix the phone number".
  const [dismissedSiblingKeys, setDismissedSiblingKeys] = useState<Set<string>>(new Set());
  const [confirmSiblingKey, setConfirmSiblingKey] = useState<string | null>(null);
  // B6 "I paid" notices — loaded on mount + manual refresh only (no live
  // listener: teacher UI uses manual refresh, same as homework submissions).
  const [paymentNotices, setPaymentNotices] = useState<ParentPaymentNotice[]>([]);
  const [noticesLoading, setNoticesLoading] = useState(false);
  const [noticesError, setNoticesError] = useState<string | null>(null);
  const [handlingNoticeId, setHandlingNoticeId] = useState<string | null>(null);
  // Review20 army18: bulk single-flight — create-all / update-all /
  // sibling-merge had no guard, so a double tap ran two loops over the
  // same students (double publishes, racing token creates).
  const bulkRunningRef = useRef(false);
  const [bulkRunning, setBulkRunning] = useState(false);
  const beginBulk = (): boolean => {
    if (bulkRunningRef.current) return false;
    bulkRunningRef.current = true;
    setBulkRunning(true);
    return true;
  };
  const endBulk = () => {
    bulkRunningRef.current = false;
    setBulkRunning(false);
  };
  // Team30 #3: bulk loops/publish re-read CURRENT student state —
  // a student archived/deleted mid-loop must not be published or
  // link-created from the stale closure snapshot.
  const studentsRef = useRef(students);
  studentsRef.current = students;
  const currentStudent = (studentId: string) =>
    (studentsRef.current || []).find((st) => st.id === studentId);
  const isCurrentlyPublishable = (studentId: string): boolean => {
    const st = currentStudent(studentId);
    // Team5 (real): canonical guard — a synced archived variant
    // (archived:'true', isArchived, archivedAt, status:'Archived')
    // read as active here while the publisher sweep treated the
    // student as gone, so bulk create minted them a live link.
    return Boolean(st && isLiveActiveRecord(st));
  };

  const groupsById = useMemo(
    () => new Map((groups || []).map((g) => [g.id, g])),
    [groups]
  );
  // Review20 army18: shared deterministic pick (family first, newest)
  // — the old last-doc-wins map could show/copy/publish an older
  // duplicate link than create/reuse would choose. Revoked docs still
  // map where no active doc covers the student ("ملغي" badge).
  const tokensByStudent = useMemo(() => buildTokensByStudentMap(tokens || []), [tokens]);

  const toast = (msg: string) => {
    setNotice(msg);
    try {
      (triggerToast as any)?.(msg);
    } catch {}
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4000);
  };

  // B6 "I paid" notices: unhandled only. A notice is a parent's claim, not
  // a payment record — dismissing it only hides it; Abdo records the
  // payment himself in Finance.
  const loadPaymentNotices = useCallback(async () => {
    setNoticesLoading(true);
    setNoticesError(null);
    try {
      const list = await listParentPaymentNotices();
      setPaymentNotices((list || []).filter((n) => n && !n.handled));
    } catch (err: any) {
      setNoticesError(
        err?.message ||
          _t(
            'تعذر تحميل تأكيدات الدفع',
            'Could not load payment confirmations',
            'Zahlungsbestätigungen konnten nicht geladen werden'
          )
      );
    } finally {
      setNoticesLoading(false);
    }
  }, [_t]);

  useEffect(() => {
    void loadPaymentNotices();
  }, [loadPaymentNotices]);

  // One-tap record from an "I paid" notice (2026-12-03, Abdo's request):
  // the parent's tap only CREATES the notice. When Abdo taps this button,
  // the payment is recorded through the SAME markCyclePaymentPaid path the
  // Finance screen uses (same PaymentRecord + income transaction), then the
  // notice is dismissed. Never auto-records from the parent's tap.
  const handleRecordNoticePayment = async (notice: ParentPaymentNotice) => {
    setHandlingNoticeId(notice.id);
    try {
      const student = (students || []).find((s) => s.id === notice.studentId);
      const built = buildNoticePaymentInput(
        notice,
        student,
        student ? groupsById.get(student.groupId) : undefined,
        financeAccounts || [],
        // R1-5 (2026-12-06): pass the payment records so the notice settles
        // the student's actual open record instead of minting a second paid
        // record beside an open debt.
        payments || []
      );
      // NOTE: `built.ok === false` (not `!built.ok`) — this repo runs with
      // strictNullChecks off, where a negated discriminant does NOT narrow
      // the union (ok could be null/undefined), while `=== false` does.
      if (built.ok === false) {
        toast(
          built.reason === 'no-price'
            ? _t(
                'لا يوجد سعر مسجّل لهذا الطالب — سجّل الدفع يدوياً من المالية',
                'No price recorded for this student — record the payment manually in Finance',
                'Für diesen Schüler ist kein Preis hinterlegt — bitte die Zahlung manuell in Finanzen eintragen'
              )
            : _t('تعذّر تسجيل الدفع — الطالب غير موجود', 'Could not record the payment — student not found', 'Zahlung konnte nicht eingetragen werden — Schüler nicht gefunden')
        );
        return;
      }
      // Retry guard: a notice left over after a failed dismiss must not
      // record the same payment twice in Finance. Review16 #5: only
      // when no open record remains. Review18 #1: and only when the
      // same-amount payment was recorded at/after this notice was
      // created — an earlier manual record is a different cycle.
      if (shouldSkipNoticeAsAlreadyRecorded(payments || [], notice.studentId, notice.amountDue, formatLocalDate(), !!built.input.existingPaymentRecordId, notice.createdAt)) {
        const dismissed = await markParentPaymentNoticeHandled(notice.id);
        if (dismissed) setPaymentNotices((prev) => prev.filter((n) => n.id !== notice.id));
        toast(
          _t(
            `الدفع مسجّل بالفعل اليوم (${notice.amountDue} جنيه) — تم إغلاق التأكيد`,
            `Payment already recorded today (${notice.amountDue} EGP) — notice closed`,
            `Zahlung heute bereits eingetragen (${notice.amountDue} EGP) — Mitteilung geschlossen`
          )
        );
        return;
      }
      const res = await markCyclePaymentPaid(built.input);
      if (!res.ok) {
        toast(
          _t(
            'تعذّر تسجيل الدفع — حاول مرة أخرى',
            'Could not record the payment — please try again',
            'Zahlung konnte nicht eingetragen werden — bitte erneut versuchen'
          )
        );
        return;
      }
      const dismissed = await markParentPaymentNoticeHandled(notice.id);
      if (dismissed) {
        setPaymentNotices((prev) => prev.filter((n) => n.id !== notice.id));
        toast(
          _t(
            `تم تسجيل الدفع (${notice.amountDue} جنيه) في المالية`,
            `Payment recorded (${notice.amountDue} EGP) in Finance`,
            `Zahlung (${notice.amountDue} EGP) in Finanzen eingetragen`
          )
        );
      } else {
        // The money IS recorded; only the notice could not be closed —
        // say so honestly instead of hiding the notice.
        toast(
          _t(
            `تم تسجيل الدفع (${notice.amountDue} جنيه)، لكن تعذّر إغلاق التأكيد — حدّث القائمة`,
            `Payment recorded (${notice.amountDue} EGP), but the notice could not be closed — refresh the list`,
            `Zahlung (${notice.amountDue} EGP) eingetragen, aber die Mitteilung konnte nicht geschlossen werden — bitte Liste aktualisieren`
          )
        );
      }
    } finally {
      setHandlingNoticeId(null);
    }
  };

  // Review22 P1: deleted students are not listed (or link-created /
  // bulk-published) here — cascade-deleted students used to appear
  // as active with live links.
  const activeStudents = useMemo(
    () => (students || []).filter((s) => isLiveActiveRecord(s)),
    [students]
  );
  const archivedStudents = useMemo(
    () => (students || []).filter((s) => !isDeletedRecord(s) && isArchivedRecord(s)),
    [students]
  );

  // Team30 #15: orphan live token docs — covering a student who is
  // no longer in the roster at all (hard-deleted/purged). They were
  // invisible here with no UI to revoke, so the link stayed live.
  const orphanPortalStudentIds = useMemo(() => {
    const roster = new Set((students || []).filter((st) => !isDeletedRecord(st)).map((st) => st.id));
    const orphans = new Set<string>();
    for (const doc of tokens || []) {
      if (!doc || doc.revoked) continue;
      for (const id of getFamilyStudentIds(doc)) {
        if (!roster.has(id)) orphans.add(id);
      }
    }
    return [...orphans];
  }, [students, tokens]);

  const withLinkCount = activeStudents.filter(
    (s) => tokensByStudent.get(s.id) && !tokensByStudent.get(s.id)?.revoked
  ).length;

  // Groups with NO price at all: the pricing math silently invents 2400 for
  // them, so warn the teacher here too (same alert as PaymentAlertsCard).
  const pricingGroups = useMemo(
    () =>
      (groups || []).filter(
        // Round-7: a legacy archived:true group is archived — no
        // missing-pricing warning for a group that does not exist.
        (g) => g && isLiveActiveRecord(g) && isGroupMissingPricing(g)
      ),
    [groups]
  );

  // Candidate siblings: 2+ active students sharing one parent phone, not
  // already merged under one family token and not dismissed this session.
  const siblingGroups = useMemo(() => {
    const found = findSiblingGroups(activeStudents);
    return found.filter((g) => {
      if (dismissedSiblingKeys.has(g.phone)) return false;
      const ids = g.students.map((s) => s.id);
      // Team30 #6: suggestion hides only when ONE live doc covers
      // every sibling and no other live doc covers any of them —
      // duplicate solo/family links beside the family link keep the
      // suggestion visible so merge cleanup can detach them.
      const liveCovering = (tokens || []).filter(
        (doc) =>
          doc &&
          !doc.revoked &&
          getFamilyStudentIds(doc).some((id) => ids.includes(id))
      );
      const alreadyFamily =
        liveCovering.length === 1 &&
        ids.every((id) => getFamilyStudentIds(liveCovering[0]).includes(id));
      return !alreadyFamily;
    });
  }, [activeStudents, tokens, dismissedSiblingKeys]);

  const visibleStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeStudents.filter((s) => {
      if (q) {
        const hay = `${s.name || ''} ${groupsById.get(s.groupId)?.name || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const doc = tokensByStudent.get(s.id);
      if (filter === 'with_link') return !!doc && !doc.revoked;
      if (filter === 'without_link') return !doc || doc.revoked;
      if (filter === 'revoked') return !!doc?.revoked;
      return true;
    });
  }, [activeStudents, search, filter, tokensByStudent, groupsById]);

  const linkFor = (studentId: string): string | null => {
    const doc = tokensByStudent.get(studentId);
    if (!doc || doc.revoked) return null;
    return buildParentPortalLink(getVercelPublicDomain(), doc.token);
  };

  const handleCopy = async (studentId: string) => {
    const link = linkFor(studentId);
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      toast(_t('تم نسخ الرابط', 'Link copied', 'Link kopiert'));
    } catch {
      toast(_t('تعذر النسخ — انسخ الرابط يدوياً', 'Copy failed', 'Kopieren fehlgeschlagen'));
    }
  };

  // Open the portal itself in the browser — same link the copy button
  // copies (token-based URL from linkFor, family link included). Uses the
  // app's established window.open('_blank') pattern (see handleWhatsApp
  // below and GroupProfileModal / StudentProfileModal).
  const handleOpen = (studentId: string) => {
    const link = linkFor(studentId);
    if (!link) return;
    window.open(link, '_blank');
  };

  const handleWhatsApp = (studentId: string) => {
    const student = (students || []).find((s) => s.id === studentId);
    const link = linkFor(studentId);
    if (!student || !link) return;
    const phone = (student.parentPhone || '').trim();
    // Team30 #27: missing/invalid parent phone opened the share
    // picker with the portal link ready to send to anyone (Boody's
    // path already guards this) — same guard + toast here.
    if (!/^\d{10,15}$/.test(formatWhatsAppPhone(phone))) {
      toast(
        _t(
          'رقم ولي الأمر مش صالح للإرسال واتساب — مش هنفتح اختيار مشاركة بالرابط',
          'Parent phone is not valid for WhatsApp — not opening a share picker with the link',
          'Elternnummer für WhatsApp ungültig — kein Teilen-Dialog mit dem Link'
        )
      );
      return;
    }
    const message = `رابط متابعة ${student.name}: ${link}`;
    openWhatsAppUrl(buildWhatsAppUrl(phone, message));
  };

  const handleCreate = async (studentId: string) => {
    setBusyId(studentId);
    try {
      const token = await createFor(studentId, currentStudent(studentId)?.status, isDeletedRecord(currentStudent(studentId)), isArchivedRecord(currentStudent(studentId)));
      // Creating the link alone left the parent with NO snapshot (empty
      // portal until the next lesson save) — publish immediately.
      const { ok } = await publishNow(studentId, token);
      if (!ok) requestPortalRepublish();
      toast(
        ok
          ? _t('تم إنشاء الرابط ونشر البيانات', 'Link created and data published', 'Link erstellt und Daten veröffentlicht')
          : _t('تم إنشاء الرابط — سيتم نشر البيانات تلقائياً', 'Link created — data will publish automatically', 'Link erstellt — Daten werden automatisch veröffentlicht')
      );
    } catch (err: any) {
      if (isParentPortalPartialError(err)) {
        // Review20 pass2 #15: the link IS live — publish it and warn
        // about the old duplicate instead of claiming creation failed.
        const { ok } = await publishNow(studentId, err.token);
        if (!ok) requestPortalRepublish();
        toast(err.message);
      } else {
        toast(err?.message || _t('تعذر إنشاء الرابط', 'Could not create link', 'Link konnte nicht erstellt werden'));
      }
    } finally {
      setBusyId(null);
      void refresh();
    }
  };

  const handleRegenerate = async (studentId: string) => {
    setBusyId(studentId);
    try {
      const token = await regenerateFor(studentId, currentStudent(studentId)?.status, isDeletedRecord(currentStudent(studentId)), isArchivedRecord(currentStudent(studentId)));
      // Re-stamp the snapshot with the NEW token now (it still carries
      // the revoked one the rules bind it to).
      const { ok } = await publishNow(studentId, token);
      if (!ok) requestPortalRepublish();
      toast(_t('تم إنشاء رابط جديد — الرابط القديم توقف', 'New link created — old link stopped', 'Neuer Link erstellt'));
    } catch (err: any) {
      toast(err?.message || _t('تعذر إعادة التوليد', 'Could not regenerate', 'Regenerierung fehlgeschlagen'));
    } finally {
      setBusyId(null);
      setConfirmRegenerateId(null);
      void refresh();
    }
  };

  const handleRevoke = async (studentId: string) => {
    setBusyId(studentId);
    try {
      // Honest toast (2026-12-03): revoke used to toast success even when
      // the server write failed and the link stayed live.
      const ok = await revokeFor(studentId);
      toast(
        ok
          ? _t('تم إلغاء الرابط', 'Link revoked', 'Link widerrufen')
          : _t('تعذر إلغاء الرابط — حاول مرة أخرى', 'Could not revoke the link — please try again', 'Link konnte nicht widerrufen werden — bitte erneut versuchen')
      );
    } catch (err: any) {
      toast(err?.message || _t('تعذر الإلغاء', 'Could not revoke', 'Widerruf fehlgeschlagen'));
    } finally {
      setBusyId(null);
      setConfirmRevokeId(null);
    }
  };

  const handleUpdateNow = async (studentId: string) => {
    setBusyId(studentId);
    try {
      // Surface the real reason on failure (2026-12-03): a bare "failed"
      // becomes "failed — <reason>".
      const { ok, failReason } = await publishNow(studentId);
      // R1-19: the toast promises an automatic retry — make it true.
      if (!ok) requestPortalRepublish();
      toast(
        ok
          ? _t('تم تحديث بيانات البوابة', 'Portal data updated', 'Portaldaten aktualisiert')
          : _t('تعذر التحديث الآن (تحقق من الإنترنت أو الكوتا) — سيُعاد تلقائياً', 'Update failed — will retry automatically', 'Aktualisierung fehlgeschlagen') +
            (failReason ? ` — ${failReason}` : '')
      );
    } finally {
      setBusyId(null);
      void refresh();
    }
  };

  // Publish one student's snapshot right now. A fresh tokenOverride (just
  // created/regenerated) is passed straight through and the local-map
  // re-sync is skipped: the loaded docs do not contain the new token yet,
  // so syncing from them would delete its local-map entry.
  async function publishNow(
    studentId: string,
    tokenOverride?: string
  ): Promise<{ ok: boolean; failReason: string | null }> {
    const student = currentStudent(studentId);
    const uid = auth?.currentUser?.uid || '';
    // Review22 P1: never publish for a deleted/archived student.
    if (!student || !isLiveActiveRecord(student) || !uid) return { ok: false, failReason: null };
    if (!tokenOverride) {
      // Defence (2026-12-03): re-sync the LOCAL token map from the
      // already-loaded docs first — it can be empty for old links even
      // though the server docs are loaded. No network, free.
      syncLocalParentPortalTokens(tokens);
    }
    let failReason: string | null = null;
    const ok = await publishParentPortalSnapshotForStudentNow(
      student,
      groupsById.get(student.groupId),
      getFullLessonsSnapshot ? getFullLessonsSnapshot() : lessons || [],
      groups || [],
      groupWeeklySessions || [],
      uid,
      payments || [],
      (err) => {
        if (failReason === null) failReason = err instanceof Error ? err.message : String(err);
      },
      // Pass the token directly — never depend on the local map alone
      // (2026-12-03: "no local token for student" with 70 live links).
      tokenOverride || tokensByStudent.get(studentId)?.token,
      certificates || [],
      {
        stillPublishable: () => isCurrentlyPublishable(studentId),
        knownTokenDocs: tokens || []
      }
    );
    return { ok, failReason };
  }

  const handleCreateAll = async () => {
    if (!beginBulk()) return;
    try {
    setConfirmCreateAll(false);
    const missing = activeStudents.filter((s) => {
      const doc = tokensByStudent.get(s.id);
      return !doc || doc.revoked;
    });
    let done = 0;
    let publishFailed = false;
    for (const s of missing) {
      if (!isCurrentlyPublishable(s.id)) continue;
      setBusyId(s.id);
      try {
        const token = await createFor(s.id, currentStudent(s.id)?.status, isDeletedRecord(currentStudent(s.id)), isArchivedRecord(currentStudent(s.id)));
        done += 1;
        // Same as handleCreate: a new link without a snapshot shows the
        // parent an empty portal — publish each one as it is created.
        const { ok } = await publishNow(s.id, token);
        if (!ok) publishFailed = true;
      } catch (err) {
        if (isParentPortalPartialError(err)) {
          // Link live, old duplicate still live too — count + publish.
          done += 1;
          const { ok } = await publishNow(s.id, err.token);
          if (!ok) publishFailed = true;
          console.warn('Parent portal: create-all partial for', s.id, err.message);
        } else {
          console.warn('Parent portal: create-all failed for', s.id, err);
        }
      }
    }
    if (publishFailed) requestPortalRepublish();
    setBusyId(null);
    void refresh();
    toast(_t(`تم إنشاء ${done} رابط`, `Created ${done} links`, `${done} Links erstellt`));
    } finally {
      endBulk();
    }
  };

  const handleUpdateAll = async () => {
    if (!beginBulk()) return;
    try {
    const uid = auth?.currentUser?.uid || '';
    if (!uid) return;
    // Token-less/revoked students are skipped (not counted as failed):
    // their links must be created first — update-all alone cannot fix them.
    const attemptable = activeStudents.filter((s) => {
      const doc = tokensByStudent.get(s.id);
      return doc && !doc.revoked;
    });
    // Defence (2026-12-03): re-sync the LOCAL token map from the
    // already-loaded server docs before publishing — a stale/empty local
    // map made publishParentPortalSnapshot return false for old-link
    // students even though their links exist. No network, idempotent.
    syncLocalParentPortalTokens(tokens);
    // Paced + breaker (see runBulkPublish): ~300ms between students, stop
    // after 3 consecutive failures instead of burning through all 70.
    const result = await runBulkPublish(attemptable, async (s, onError) => {
      if (!isCurrentlyPublishable(s.id)) return false;
      setBusyId(s.id);
      try {
        return await publishParentPortalSnapshotForStudentNow(
          currentStudent(s.id) || s,
          groupsById.get(s.groupId),
          getFullLessonsSnapshot ? getFullLessonsSnapshot() : lessons || [],
          groups || [],
          groupWeeklySessions || [],
          uid,
          payments || [],
          onError,
          // 2026-12-03: the doc token directly — never depend on the local
          // map here (see handleUpdateNow). The doc is what qualified the
          // student as attemptable, so its token is always available.
          tokensByStudent.get(s.id)?.token,
          // A2 (sixth-pass 2026-12-07): earned certificates ride the snapshot.
          certificates || [],
          {
            stillPublishable: () => isCurrentlyPublishable(s.id),
            knownTokenDocs: tokens || []
          }
        );
      } catch (err) {
        onError(err);
        return false;
      }
    });
    setBusyId(null);
    void refresh();
    // R1-19: the toast below promises the rest will retry automatically —
    // make it true (the hook runs a debounced pass with its own 60s retry).
    if (result.failed > 0 || result.stoppedEarly) requestPortalRepublish();
    // When nothing at all published, append the first real error message
    // (raw, language-neutral) so the teacher sees WHY it failed.
    const firstErrorSuffix =
      result.done === 0 && result.firstError ? ` — ${result.firstError}` : '';
    toast(
      result.failed === 0
        ? _t(`تم تحديث بيانات ${result.done} طالب`, `Updated ${result.done} students`, `${result.done} Schüler aktualisiert`)
        : result.stoppedEarly
          ? _t(
              `تم تحديث ${result.done} — الشبكة بطيئة، توقفنا مؤقتاً وسيُعاد الباقي تلقائياً${firstErrorSuffix}`,
              `Updated ${result.done} — network too slow, paused; the rest will retry automatically${firstErrorSuffix}`,
              `${result.done} aktualisiert — Netzwerk zu langsam, pausiert; der Rest wird automatisch erneut versucht${firstErrorSuffix}`
            )
          : _t(
              `تم تحديث ${result.done} — تعذر تحديث ${result.failed} (سيُعاد تلقائياً)${firstErrorSuffix}`,
              `Updated ${result.done}, ${result.failed} failed${firstErrorSuffix}`,
              `${result.done} aktualisiert, ${result.failed} fehlgeschlagen${firstErrorSuffix}`
            )
    );
    } finally {
      endBulk();
    }
  };

  const handleConfirmSiblings = async (group: {
    phone: string;
    students: { id: string; name: string }[];
  }) => {
    const ids = group.students.map((s) => s.id);
    // Review20 P3-3(a): a family link covers at most 8 students
    // (firestore.rules). Say so BEFORE creating tokens for everyone —
    // the old flow created all tokens, then died permission-denied
    // and misdiagnosed it as unpublished rules.
    if (ids.length > 8) {
      toast(
        _t(
          `رابط العائلة الواحد بيغطي 8 طلاب بالكتير، ودول ${ids.length} طالب على نفس رقم ولي الأمر — لو الرقم غلط عند حد فيهم عدّله الأول، أو قسّمهم على رابطين.`,
          `One family link covers at most 8 students, and ${ids.length} share this parent phone — fix a wrong number first, or split them across two links.`,
          `Ein Familienlink deckt höchstens 8 Schüler ab, hier sind es ${ids.length} mit derselben Elternnummer.`
        )
      );
      return;
    }
    if (!beginBulk()) return;
    setBusyId(ids[0]);
    setConfirmSiblingKey(null);
    // Review20 pass2 #15: one sibling's failure (incl. a partial merge
    // whose family link landed but old link would not revoke) must not
    // stop merging the rest or skip snapshot publishing. Collect every
    // failure, finish the loop, publish, then toast honestly.
    const mergeWarnings: string[] = [];
    try {
      // Every child needs a token first; the first available token is kept.
      const tokensById = new Map<string, string>();
      for (const id of ids) {
        const existing = tokensByStudent.get(id);
        if (existing && !existing.revoked) {
          tokensById.set(id, existing.token);
          continue;
        }
        try {
          tokensById.set(id, await createFor(id, currentStudent(id)?.status, isDeletedRecord(currentStudent(id)), isArchivedRecord(currentStudent(id))));
        } catch (err: any) {
          if (isParentPortalPartialError(err)) {
            tokensById.set(id, err.token);
            mergeWarnings.push(err.message);
          } else {
            mergeWarnings.push(err?.message || 'تعذر إنشاء رابط لأحد الإخوات.');
          }
        }
      }
      // Round-4 (Boody merge already does this): the kept token is
      // the first sibling who HAS one — when only ids[0]'s create
      // failed, throwing here abandoned a merge the other siblings'
      // tokens could still carry (and left their new links solo).
      const keepOwnerId = ids.find((id) => tokensById.get(id));
      const keepToken = keepOwnerId ? tokensById.get(keepOwnerId) : undefined;
      if (!keepToken) {
        throw new Error(mergeWarnings[0] || 'تعذر إنشاء الرابط العائلي — حاول مرة أخرى.');
      }
      // Merge every other child's token into the kept one. One landed
      // merge writes the FULL id list onto the kept doc, so from then
      // on the family token covers every sibling — that fact decides
      // which token may stamp each snapshot below. Round-2: ONE
      // sibling already sharing the kept token does NOT prove the doc
      // covers a third sibling whose merge then fails — only "every
      // child already on the kept token" or a merge landing in THIS
      // run proves full coverage.
      let familyMergeLanded = ids.every((id) => tokensById.get(id) === keepToken);
      for (let i = 0; i < ids.length; i += 1) {
        if (ids[i] === keepOwnerId) continue;
        const mergeToken = tokensById.get(ids[i]);
        if (!mergeToken || mergeToken === keepToken) continue;
        try {
          await mergeFamily(keepToken, mergeToken, ids);
          familyMergeLanded = true;
        } catch (err: any) {
          // Partial = this sibling IS on the family link, old link
          // still live. Non-partial = this sibling did not merge.
          // Either way: keep going with the remaining siblings.
          if (isParentPortalPartialError(err)) familyMergeLanded = true;
          mergeWarnings.push(err?.message || 'تعذر دمج أحد الإخوات.');
        }
      }
      // Publish snapshots for every child now, so the parent picker shows
      // their names immediately (no waiting for the next auto-publish).
      const uid = auth?.currentUser?.uid || '';
      if (uid) {
        for (const id of ids) {
          const student = (students || []).find((s) => s.id === id);
          // Archived/deleted = does not exist: never publish for them,
          // even if they were archived while the merge loop ran.
          if (!student || !isLiveActiveRecord(student)) continue;
          // Stamp with a token that actually covers this child: the
          // family token only once a merge landed (or for the kept
          // child); when every merge failed, the child's own solo
          // token — stamping the kept token then either fails the
          // rules' token proof (no snapshot yet) or binds the
          // snapshot to a link that does not cover them.
          const stampToken =
            familyMergeLanded || id === keepOwnerId ? keepToken : tokensById.get(id);
          if (!stampToken) continue;
          try {
            await publishParentPortalSnapshotForStudentNow(
              student,
              groupsById.get(student.groupId),
              getFullLessonsSnapshot ? getFullLessonsSnapshot() : lessons || [],
              groups || [],
              groupWeeklySessions || [],
              uid,
              payments || [],
              undefined,
              // Token directly — the local map may not have
              // persisted the merge yet (stale-token publish).
              stampToken,
              // A2 (sixth-pass 2026-12-07): earned certificates ride the snapshot.
              certificates || []
            );
          } catch (err) {
            console.warn('Parent portal: snapshot publish after merge failed for', id, err);
          }
        }
      }
      await refresh();
      toast(
        mergeWarnings.length > 0
          ? _t(
              `الدمج تم جزئياً — ${mergeWarnings.join(' ')}`,
              `Merge partially done — ${mergeWarnings.join(' ')}`,
              `Zusammenführung teilweise fertig — ${mergeWarnings.join(' ')}`
            )
          : _t(
              `تم — ${group.students.map((s) => s.name).join(' و ')} بقوا على رابط واحد`,
              'Done — the siblings now share one link',
              'Fertig — die Geschwister teilen jetzt einen Link'
            )
      );
    } catch (err: any) {
      const code = String(err?.code || '');
      const message = String(err?.message || '');
      if (code === 'permission-denied' || /permission|insufficient/i.test(message)) {
        toast(
          _t(
            'لازم تحدّث قواعد Firestore الأول من الكونسول (قاعدة studentIds) — وبعدها جرّب الدمج تاني',
            'Please publish the updated Firestore rules first (studentIds rule), then try merging again',
            'Bitte zuerst die aktualisierten Firestore-Regeln veröffentlichen, dann erneut zusammenführen'
          )
        );
      } else {
        toast(message || _t('تعذر الدمج — حاول مرة أخرى', 'Could not merge — try again', 'Zusammenführen fehlgeschlagen'));
      }
    } finally {
      setBusyId(null);
      endBulk();
    }
  };

  const handleDeclineSiblings = (phone: string) => {
    setDismissedSiblingKeys((prev) => {
      const next = new Set(prev);
      next.add(phone);
      return next;
    });
    setConfirmSiblingKey(null);
    toast(
      _t(
        'تمام — لو الرقم غلط، عدّله من ملف الطالب',
        'OK — if the number is wrong, fix it in the student profile',
        'OK — wenn die Nummer falsch ist, bitte im Schülerprofil korrigieren'
      )
    );
  };

  // One button system for the whole Elternportal card: same height/radius,
  // theme primary for the main action, neutral surface for the rest,
  // semantic outline only for warn/danger. Icon-only where the icon is clear.
  const btnBase = 'min-h-[44px] px-3 rounded-lg text-[11px] font-black cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-1.5 shrink-0';
  const btnPrimary = `${btnBase} bg-primary text-primary-fg`;
  const btnNeutral = `${btnBase} bg-surface border border-surface-border text-text-main`;
  const btnIcon = `${btnNeutral} w-11 px-0`;
  const btnPrimaryIcon = `${btnPrimary} w-11 px-0`;
  const btnDangerSolid = `${btnBase} bg-red-600 text-white`;
  const btnGhost = `${btnBase} text-text-muted`;

  const filterBtn = (id: Filter, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setFilter(id)}
      className={`min-h-[44px] flex-1 sm:flex-none px-3 rounded-md text-[11px] font-black cursor-pointer inline-flex items-center justify-center ${
        filter === id
          ? 'bg-primary text-primary-fg'
          : 'bg-surface border border-surface-border text-text-muted'
      }`}
    >
      {label}
    </button>
  );

  const renderStudentRow = (student: (typeof activeStudents)[number]) => {
    const doc = tokensByStudent.get(student.id);
    const link = linkFor(student.id);
    const groupName = groupsById.get(student.groupId)?.name || '';
    const busy = busyId === student.id;
    return (
      <div
        key={student.id}
        className="p-2.5 bg-surface border border-surface-border rounded-xl space-y-1.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-black text-text-main truncate">{student.name}</p>
            <p className="text-[11px] text-text-muted font-bold truncate">
              {groupName || _t('بدون مجموعة', 'No group', 'Keine Gruppe')}
            </p>
          </div>
          <span className="flex flex-col items-end gap-1 shrink-0">
            {doc && !doc.revoked ? (
              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400">
                {_t('رابط نشط', 'Active link', 'Aktiver Link')}
              </span>
            ) : doc?.revoked ? (
              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400">
                {_t('ملغي', 'Revoked', 'Widerrufen')}
              </span>
            ) : (
              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400">
                {_t('بلا رابط', 'No link', 'Kein Link')}
              </span>
            )}
            {doc && !doc.revoked && getFamilyStudentIds(doc).length > 1 ? (
              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-primary/10 text-primary">
                {_t('رابط عائلي', 'Family link', 'Familienlink')}
              </span>
            ) : null}
          </span>
        </div>

        {link ? (
          <p className="text-[11px] font-mono text-text-muted truncate" dir="ltr" title={link}>
            {link}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-text-muted font-bold tabular-nums">
          <span>
            {_t('أُنشئ:', 'Created:', 'Erstellt:')} {formatCairo(doc?.createdAt)}
          </span>
          <span>
            {_t('آخر تحديث للبيانات:', 'Last data update:', 'Letzte Datenaktualisierung:')}{' '}
            {/* Team30 #18: this child's own stamp, not the family-shared one. */}
            {formatCairo(portalSnapshotStampForStudent(doc, student.id))}
            {doc && !doc.revoked ? (
              // Review20 army18: an active link with NO published
              // snapshot is the worst stale case — it showed no
              // warning at all. isPortalSnapshotStale also flags
              // malformed/future stamps.
              <span
                className={`ms-1 ${portalSnapshotStampForStudent(doc, student.id) && isFresh(portalSnapshotStampForStudent(doc, student.id)) && !isPortalSnapshotStale(portalSnapshotStampForStudent(doc, student.id)) ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}
              >
                {!portalSnapshotStampForStudent(doc, student.id)
                  ? _t('(لا بيانات منشورة)', '(no data published)', '(keine Daten veröffentlicht)')
                  : isFresh(portalSnapshotStampForStudent(doc, student.id)) && !isPortalSnapshotStale(portalSnapshotStampForStudent(doc, student.id))
                    ? _t('(محدّث)', '(fresh)', '(aktuell)')
                    : _t('(قديم)', '(stale)', '(veraltet)')}
              </span>
            ) : null}
          </span>
        </div>

        <div className="flex flex-wrap gap-1">
          {!link ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreate(student.id)}
              className={btnPrimary}
            >
              <Plus className="w-3.5 h-3.5" />
              {_t('إنشاء الرابط', 'Create link', 'Link erstellen')}
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleCopy(student.id)}
                title={_t('نسخ الرابط', 'Copy link', 'Link kopieren')} aria-label={_t('نسخ الرابط', 'Copy link', 'Link kopieren')} className={btnIcon}
              >
                <Copy className="w-3.5 h-3.5" />
                
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleOpen(student.id)}
                title={_t('فتح البورتال', 'Open portal', 'Portal öffnen')} aria-label={_t('فتح البورتال', 'Open portal', 'Portal öffnen')} className={btnPrimaryIcon}
              >
                <ExternalLink className="w-3.5 h-3.5" />
                
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleWhatsApp(student.id)}
                title={_t('إرسال واتساب', 'Send WhatsApp', 'Per WhatsApp senden')} aria-label={_t('إرسال واتساب', 'Send WhatsApp', 'Per WhatsApp senden')} className={btnIcon}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUpdateNow(student.id)}
                title={_t('حدّث البيانات الآن', 'Update data now', 'Daten jetzt aktualisieren')} aria-label={_t('حدّث البيانات الآن', 'Update data now', 'Daten jetzt aktualisieren')} className={btnIcon}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                
              </button>
              {confirmRegenerateId === student.id ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRegenerate(student.id)}
                    className={btnPrimary}
                  >
                    {_t('تأكيد إعادة التوليد؟', 'Confirm regenerate?', 'Wirklich neu generieren?')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRegenerateId(null)}
                    className={btnGhost}
                  >
                    {_t('إلغاء', 'Cancel', 'Abbrechen')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRegenerateId(student.id)}
                  title={_t('إعادة توليد', 'Regenerate', 'Neu generieren')} aria-label={_t('إعادة توليد', 'Regenerate', 'Neu generieren')} className={btnIcon}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  
                </button>
              )}
              {confirmRevokeId === student.id ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevoke(student.id)}
                    className={btnDangerSolid}
                  >
                    {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeId(null)}
                    className={btnGhost}
                  >
                    {_t('إلغاء', 'Cancel', 'Abbrechen')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRevokeId(student.id)}
                  title={_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')} aria-label={_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')} className={btnIcon}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-2" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      {/* S13 (sixth pass): token/snapshot state on this page comes from
          Firestore, not from P2P — show its staleness when offline or
          when the last successful read is over an hour old. */}
      <MirrorPortalStalenessNote scope="portal" />
      {error ? (
          <p className="px-2.5 py-2 rounded-lg bg-red-500/10 text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {error}
            {docsStale
              ? ` — ${_t('الروابط المعروضة قديمة ومش مؤكدة لحد ما التحديث ينجح', 'Shown links are stale and unconfirmed until refresh succeeds', 'Angezeigte Links sind veraltet, bis die Aktualisierung gelingt')}`
              : ''}
          </p>
        ) : null}
        {notice ? (
          <p className="px-2.5 py-2 rounded-lg bg-emerald-500/10 text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            {notice}
          </p>
      ) : null}

      {pricingGroups.length > 0 ? (
        <div className="px-3 py-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-800 dark:text-amber-300">
              {_t(
                'مجموعات من غير سعر — راجع السعر',
                'Groups without a price — please review',
                'Gruppen ohne Preis — bitte prüfen'
              )}
            </p>
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mt-0.5">
              {_t('السعر الافتراضي 2400 جنيه غير حقيقي — عدّله من إعدادات المجموعة.', 'Default 2400 EGP is not real — set the group price.', 'Standard 2400 EGP ist nicht echt — Gruppenpreis setzen.')}
            </p>
            <p className="text-[11px] font-black text-amber-800 dark:text-amber-300 mt-1">
              {pricingGroups.map((g) => g.name).join('، ')}
            </p>
          </div>
        </div>
      ) : null}

      {siblingGroups.map((group) => (
        <div
          key={group.phone}
          className="px-3 py-2.5 bg-surface border border-primary/30 rounded-xl space-y-1.5"
        >
          <p className="text-xs font-black text-text-main">
            {_t(
              'تأكيد الإخوات',
              'Confirm siblings',
              'Geschwister bestätigen'
            )}
          </p>
          <p className="text-xs text-text-muted">
            {group.students.map((s) => s.name).join(' · ')}
            {' — '}
            {_t('نفس رقم ولي الأمر. إخوات؟', 'Same parent phone. Siblings?', 'Gleiche Elternnummer. Geschwister?')}
          </p>
          {confirmSiblingKey === group.phone ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleConfirmSiblings(group)}
                className={btnPrimary}
              >
                {_t('ادمج في رابط واحد', 'Merge into one link', 'Zu einem Link zusammenführen')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSiblingKey(null)}
                className={btnGhost}
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
            </span>
          ) : (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => setConfirmSiblingKey(group.phone)}
                className={btnPrimary}
              >
                {_t('أيوه، إخوات', 'Yes, siblings', 'Ja, Geschwister')}
              </button>
              <button
                type="button"
                onClick={() => handleDeclineSiblings(group.phone)}
                className={btnNeutral}
              >
                {_t('لا، مش إخوات', 'No, not siblings', 'Nein, keine Geschwister')}
              </button>
            </span>
          )}
        </div>
      ))}

      {/* B6 "I paid" notices — a parent confirming they paid from the portal.
          Dismissing only hides the notice; it never touches any payment
          record. The section shows only while loading, on error, or when
          there are unhandled notices. */}
      {noticesLoading || noticesError || paymentNotices.length > 0 ? (
        <div className="px-3 py-2.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Bell className="w-4 h-4 shrink-0" />
              {_t(
                'تأكيدات دفع من أولياء الأمور',
                'Parent payment confirmations',
                'Zahlungsbestätigungen von Eltern'
              )}
              {paymentNotices.length > 0 ? ` (${paymentNotices.length})` : ''}
            </p>
            <button
              type="button"
              disabled={noticesLoading}
              onClick={() => void loadPaymentNotices()}
              title={_t('تحديث', 'Refresh', 'Aktualisieren')} aria-label={_t('تحديث', 'Refresh', 'Aktualisieren')} className={btnIcon}
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
          {noticesError ? (
            <p className="text-xs text-red-600 dark:text-red-400 font-bold">{noticesError}</p>
          ) : null}
          {noticesLoading ? (
            <p className="text-xs text-text-muted text-center py-2">
              {_t('جارٍ تحميل التأكيدات…', 'Loading confirmations…', 'Bestätigungen werden geladen…')}
            </p>
          ) : (
            paymentNotices.map((n) => {
              const student = (students || []).find((s) => s.id === n.studentId);
              const groupName = student ? groupsById.get(student.groupId)?.name || '' : '';
              return (
                <div
                  key={n.id}
                  className="px-2.5 py-2 bg-surface border border-amber-200/70 dark:border-amber-800/60 rounded-lg"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-black text-text-main truncate">
                        {n.studentName || _t('طالب', 'Student', 'Schüler')}
                      </p>
                      <p className="text-[11px] text-text-muted font-bold">
                        {formatCairo(n.createdAt)}
                        {groupName ? ` · ${groupName}` : ''}
                        {n.amountDue > 0 ? ` · ${n.amountDue} ${_t('جنيه', 'EGP', 'EGP')}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={handlingNoticeId === n.id}
                      onClick={() => void handleRecordNoticePayment(n)}
                      className={btnPrimary}
                    >
                      <Check className="w-3.5 h-3.5" />
                      {_t('سجّلت الدفع', 'Payment recorded', 'Zahlung eingetragen')}
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}

      <div className="flex flex-col sm:flex-row gap-1.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
          <input
            value={search}
            aria-label={t('search') || _t('ابحث عن طالب أو مجموعة…', 'Search student or group…', 'Schüler oder Gruppe suchen…')}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search') || _t('ابحث عن طالب أو مجموعة…', 'Search student or group…', 'Schüler oder Gruppe suchen…')}
            className="w-full ps-9 pe-3 h-11 rounded-lg border border-surface-border bg-surface text-xs text-text-main outline-none focus:border-primary"
          />
        </div>
        <div className="flex gap-1 bg-surface-hover p-1 rounded-lg border border-surface-border flex-1 sm:flex-none">
          {filterBtn('all', _t('الكل', 'All', 'Alle'))}
          {filterBtn('with_link', _t('عندهم رابط', 'With link', 'Mit Link'))}
          {filterBtn('without_link', _t('بلا رابط', 'No link', 'Ohne Link'))}
          {filterBtn('revoked', _t('ملغي', 'Revoked', 'Widerrufen'))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        {confirmCreateAll ? (
          <span className="flex items-center gap-2">
            <button
              type="button"
              disabled={bulkRunning}
              onClick={() => void handleCreateAll()}
              className={btnPrimary}
            >
              <Link2 className="w-3.5 h-3.5" />
              {_t('تأكيد إنشاء روابط للكل؟', 'Confirm create for all?', 'Für alle erstellen?')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmCreateAll(false)}
              className={btnGhost}
            >
              {_t('إلغاء', 'Cancel', 'Abbrechen')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            disabled={bulkRunning}
            onClick={() => setConfirmCreateAll(true)}
            className={btnPrimary}
          >
            <Link2 className="w-3.5 h-3.5" />
            {_t('إنشاء روابط لكل الطلاب', 'Create links for all', 'Links für alle erstellen')}
          </button>
        )}
        <button
          type="button"
          disabled={bulkRunning}
          onClick={() => void handleUpdateAll()}
          title={_t('تحديث بيانات الكل', 'Update all data', 'Alle Daten aktualisieren')} aria-label={_t('تحديث بيانات الكل', 'Update all data', 'Alle Daten aktualisieren')} className={btnIcon}
        >
          <RefreshCw className="w-3.5 h-3.5" />
          
        </button>
        <button
          type="button"
          onClick={() => void refresh()}
          title={_t('تحديث القائمة', 'Refresh list', 'Liste aktualisieren')}
          aria-label={_t('تحديث القائمة', 'Refresh list', 'Liste aktualisieren')}
          className={btnIcon}
        >
          <RefreshCw className="w-3.5 h-3.5" />
        </button>
        <span className="ms-auto px-2 py-1 rounded-lg text-[11px] font-black bg-primary/10 text-primary tabular-nums" title={_t('عندهم رابط / الكل', 'With link / total', 'Mit Link / gesamt')}>
          {withLinkCount}/{activeStudents.length}
        </span>
      </div>

      {loading ? (
        <p className="text-xs text-text-muted text-center py-6">
          {_t('جارٍ تحميل روابط البوابة…', 'Loading portal links…', 'Portallinks werden geladen…')}
        </p>
      ) : visibleStudents.length === 0 ? (
        <p className="text-xs text-text-muted text-center py-6">
          {_t('لا يوجد طلاب مطابقون للفلتر.', 'No students match this filter.', 'Keine Schüler für diesen Filter.')}
        </p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5 items-start">{visibleStudents.map(renderStudentRow)}</div>
      )}

      {archivedStudents.length > 0 ? (
        <div className="pt-2">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
            {_t('طلاب مؤرشفون', 'Archived students', 'Archivierte Schüler')} ({archivedStudents.length})
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5 items-start opacity-70">
            {archivedStudents.map((s) => {
              const doc = tokensByStudent.get(s.id);
              return (
                <div
                  key={s.id}
                  className="px-2.5 py-2 bg-surface border border-surface-border rounded-xl flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-text-main truncate">{s.name}</p>
                    <p className="text-[10px] text-text-muted font-bold">
                      {groupsById.get(s.groupId)?.name || ''}
                    </p>
                  </div>
                  <span className="text-[10px] font-black text-slate-500">
                    {doc && !doc.revoked
                      // Review #26 (2026-12-06): archiving revokes the
                      // link — an archived student never keeps a live one.
                      // A still-live doc here means the revoke write is
                      // pending (archived offline; the sweep revokes it on
                      // the next publish pass), never "kept".
                      ? _t('الرابط سيُلغى', 'Link will be revoked', 'Link wird widerrufen')
                      : doc
                        ? _t('الرابط ملغى', 'Link revoked', 'Link widerrufen')
                        : _t('بلا رابط نشط', 'No active link', 'Kein aktiver Link')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {orphanPortalStudentIds.length > 0 ? (
        <div className="pt-2">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
            {_t('روابط لطلاب مش موجودين', 'Links for students no longer in the roster', 'Links für nicht mehr vorhandene Schüler')} ({orphanPortalStudentIds.length})
          </h3>
          <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-1.5 items-start opacity-70">
            {orphanPortalStudentIds.map((orphanId) => (
              <div
                key={orphanId}
                className="px-2.5 py-2 bg-surface border border-surface-border rounded-xl flex items-center justify-between gap-2"
              >
                <p className="text-xs font-black text-text-main truncate">
                  {_t('طالب محذوف — الرابط لسه شغال', 'Deleted student — link still live', 'Gelöschter Schüler — Link noch aktiv')}
                </p>
                <button
                  type="button"
                  disabled={busyId === orphanId}
                  onClick={() => void handleRevoke(orphanId)}
                  className={btnDangerSolid}
                >
                  {_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')}
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
};
