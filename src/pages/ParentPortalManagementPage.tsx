/**
 * Parent portal management page (teacher only) — tab "بوابة أولياء الأمور"
 * after "الطلاب".
 *
 * Complements (does not replace) the token section in StudentProfileModal.
 * Lists every student with their fixed portal link status; per-student
 * actions: create / copy / send via WhatsApp / regenerate / revoke /
 * "update data now" (force snapshot publish). Header actions: create links
 * for all students without one, update all, filter, search.
 *
 * Data: one Firestore query (parent_portal_tokens where ownerUid == uid)
 * via useParentPortalTokens; student/group names from AppContext (local).
 */
import React, { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Link2,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  MessageCircle,
  RotateCcw,
  Plus,
  AlertTriangle
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { auth } from '../shared/firebaseCloudSync';
import { buildWhatsAppUrl } from '../utils/phoneUtils';
import {
  buildParentPortalLink,
  findSiblingGroups,
  getFamilyStudentIds,
  type ParentPortalTokenDoc
} from '../shared/parentPortalToken';
import { getVercelPublicDomain } from '../shared/firebaseCloudSync';
import { useParentPortalTokens } from '../hooks/useParentPortalTokens';
import { publishParentPortalSnapshotForStudentNow } from '../services/parentPortalSnapshotPublisher';
import { isGroupMissingPricing } from '../utils/paymentUtils';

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
  return Date.now() - t < 24 * 60 * 60 * 1000;
}

export const ParentPortalManagementPage: React.FC = () => {
  const {
    students,
    groups,
    lessons,
    groupWeeklySessions,
    payments,
    t,
    _t,
    language,
    triggerToast
  } = useApp();
  const { tokens, loading, error, refresh, createFor, regenerateFor, revokeFor, mergeFamily } =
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

  const groupsById = useMemo(
    () => new Map((groups || []).map((g) => [g.id, g])),
    [groups]
  );
  const tokensByStudent = useMemo(() => {
    const map = new Map<string, ParentPortalTokenDoc>();
    // Active docs first (family token: every covered student maps to it),
    // then revoked docs only where no active doc covers the student — the
    // row still needs to show the "ملغي" badge for revoked links.
    for (const doc of tokens || []) {
      if (!doc || doc.revoked) continue;
      for (const id of getFamilyStudentIds(doc)) {
        if (id) map.set(id, doc);
      }
    }
    for (const doc of tokens || []) {
      if (!doc || !doc.revoked) continue;
      for (const id of getFamilyStudentIds(doc)) {
        if (id && !map.has(id)) map.set(id, doc);
      }
    }
    return map;
  }, [tokens]);

  const toast = (msg: string) => {
    setNotice(msg);
    try {
      (triggerToast as any)?.(msg);
    } catch {}
    setTimeout(() => setNotice((cur) => (cur === msg ? null : cur)), 4000);
  };

  const activeStudents = useMemo(
    () => (students || []).filter((s) => s.status !== 'archived'),
    [students]
  );
  const archivedStudents = useMemo(
    () => (students || []).filter((s) => s.status === 'archived'),
    [students]
  );

  const withLinkCount = activeStudents.filter(
    (s) => tokensByStudent.get(s.id) && !tokensByStudent.get(s.id)?.revoked
  ).length;

  // Groups with NO price at all: the pricing math silently invents 2400 for
  // them, so warn the teacher here too (same alert as PaymentAlertsCard).
  const pricingGroups = useMemo(
    () =>
      (groups || []).filter(
        (g) => g && !g.deleted && g.status !== 'archived' && isGroupMissingPricing(g)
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
      const alreadyFamily = (tokens || []).some((doc) => {
        if (!doc || doc.revoked) return false;
        const covered = getFamilyStudentIds(doc);
        return ids.every((id) => covered.includes(id));
      });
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

  const handleWhatsApp = (studentId: string) => {
    const student = (students || []).find((s) => s.id === studentId);
    const link = linkFor(studentId);
    if (!student || !link) return;
    const phone = (student.parentPhone || '').trim();
    const message = `رابط متابعة ${student.name}: ${link}`;
    window.open(buildWhatsAppUrl(phone, message), '_blank');
  };

  const handleCreate = async (studentId: string) => {
    setBusyId(studentId);
    try {
      await createFor(studentId);
      toast(_t('تم إنشاء الرابط', 'Link created', 'Link erstellt'));
    } catch (err: any) {
      toast(err?.message || _t('تعذر إنشاء الرابط', 'Could not create link', 'Link konnte nicht erstellt werden'));
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerate = async (studentId: string) => {
    setBusyId(studentId);
    try {
      await regenerateFor(studentId);
      toast(_t('تم إنشاء رابط جديد — الرابط القديم توقف', 'New link created — old link stopped', 'Neuer Link erstellt'));
    } catch (err: any) {
      toast(err?.message || _t('تعذر إعادة التوليد', 'Could not regenerate', 'Regenerierung fehlgeschlagen'));
    } finally {
      setBusyId(null);
      setConfirmRegenerateId(null);
    }
  };

  const handleRevoke = async (studentId: string) => {
    setBusyId(studentId);
    try {
      await revokeFor(studentId);
      toast(_t('تم إلغاء الرابط', 'Link revoked', 'Link widerrufen'));
    } catch (err: any) {
      toast(err?.message || _t('تعذر الإلغاء', 'Could not revoke', 'Widerruf fehlgeschlagen'));
    } finally {
      setBusyId(null);
      setConfirmRevokeId(null);
    }
  };

  const handleUpdateNow = async (studentId: string) => {
    const student = (students || []).find((s) => s.id === studentId);
    const uid = auth?.currentUser?.uid || '';
    if (!student || !uid) return;
    setBusyId(studentId);
    try {
      const ok = await publishParentPortalSnapshotForStudentNow(
        student,
        groupsById.get(student.groupId),
        lessons || [],
        groups || [],
        groupWeeklySessions || [],
        uid,
        payments || []
      );
      toast(
        ok
          ? _t('تم تحديث بيانات البوابة', 'Portal data updated', 'Portaldaten aktualisiert')
          : _t('تعذر التحديث الآن (تحقق من الإنترنت أو الكوتا) — سيُعاد تلقائياً', 'Update failed — will retry automatically', 'Aktualisierung fehlgeschlagen')
      );
    } finally {
      setBusyId(null);
      void refresh();
    }
  };

  const handleCreateAll = async () => {
    setConfirmCreateAll(false);
    const missing = activeStudents.filter((s) => {
      const doc = tokensByStudent.get(s.id);
      return !doc || doc.revoked;
    });
    let done = 0;
    for (const s of missing) {
      setBusyId(s.id);
      try {
        await createFor(s.id);
        done += 1;
      } catch (err) {
        console.warn('Parent portal: create-all failed for', s.id, err);
      }
    }
    setBusyId(null);
    toast(_t(`تم إنشاء ${done} رابط`, `Created ${done} links`, `${done} Links erstellt`));
  };

  const handleUpdateAll = async () => {
    const uid = auth?.currentUser?.uid || '';
    if (!uid) return;
    let done = 0;
    let failed = 0;
    for (const s of activeStudents) {
      const doc = tokensByStudent.get(s.id);
      if (!doc || doc.revoked) continue;
      setBusyId(s.id);
      try {
        const ok = await publishParentPortalSnapshotForStudentNow(
          s,
          groupsById.get(s.groupId),
          lessons || [],
          groups || [],
          groupWeeklySessions || [],
          uid,
          payments || []
        );
        if (ok) done += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    }
    setBusyId(null);
    void refresh();
    toast(
      failed === 0
        ? _t(`تم تحديث بيانات ${done} طالب`, `Updated ${done} students`, `${done} Schüler aktualisiert`)
        : _t(`تم تحديث ${done} — تعذر تحديث ${failed} (سيُعاد تلقائياً)`, `Updated ${done}, ${failed} failed`, `${done} aktualisiert, ${failed} fehlgeschlagen`)
    );
  };

  const handleConfirmSiblings = async (group: {
    phone: string;
    students: { id: string; name: string }[];
  }) => {
    const ids = group.students.map((s) => s.id);
    setBusyId(ids[0]);
    setConfirmSiblingKey(null);
    try {
      // Every child needs a token first; the first child's token is kept.
      const tokensById = new Map<string, string>();
      for (const id of ids) {
        const existing = tokensByStudent.get(id);
        tokensById.set(id, existing && !existing.revoked ? existing.token : await createFor(id));
      }
      const keepToken = tokensById.get(ids[0])!;
      // Merge every other child's token into the kept one.
      for (let i = 1; i < ids.length; i += 1) {
        const mergeToken = tokensById.get(ids[i])!;
        if (mergeToken !== keepToken) {
          await mergeFamily(keepToken, mergeToken, ids);
        }
      }
      // Publish snapshots for every child now, so the parent picker shows
      // their names immediately (no waiting for the next auto-publish).
      const uid = auth?.currentUser?.uid || '';
      if (uid) {
        for (const id of ids) {
          const student = (students || []).find((s) => s.id === id);
          if (!student) continue;
          try {
            await publishParentPortalSnapshotForStudentNow(
              student,
              groupsById.get(student.groupId),
              lessons || [],
              groups || [],
              groupWeeklySessions || [],
              uid,
              payments || []
            );
          } catch (err) {
            console.warn('Parent portal: snapshot publish after merge failed for', id, err);
          }
        }
      }
      await refresh();
      toast(
        _t(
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

  const filterBtn = (id: Filter, label: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setFilter(id)}
      className={`px-3 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer ${
        filter === id
          ? 'bg-primary text-white'
          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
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
        className="p-3.5 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-2.5"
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
              <span className="px-2 py-1 rounded-lg text-[10px] font-black bg-teal-50 dark:bg-teal-950/30 text-teal-600 dark:text-teal-400">
                {_t('رابط عائلي', 'Family link', 'Familienlink')}
              </span>
            ) : null}
          </span>
        </div>

        {link ? (
          <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all" dir="ltr">
            {link}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-text-muted font-bold">
          <span>
            {_t('أُنشئ:', 'Created:', 'Erstellt:')} {formatCairo(doc?.createdAt)}
          </span>
          <span>
            {_t('آخر تحديث للبيانات:', 'Last data update:', 'Letzte Datenaktualisierung:')}{' '}
            {formatCairo(doc?.lastSnapshotAt)}
            {doc?.lastSnapshotAt ? (
              <span
                className={`ms-1 ${isFresh(doc.lastSnapshotAt) ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'}`}
              >
                {isFresh(doc.lastSnapshotAt)
                  ? _t('(محدّث)', '(fresh)', '(aktuell)')
                  : _t('(قديم)', '(stale)', '(veraltet)')}
              </span>
            ) : null}
          </span>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {!link ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleCreate(student.id)}
              className="px-3 py-2 rounded-xl bg-primary text-white text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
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
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                {_t('نسخ الرابط', 'Copy link', 'Link kopieren')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleWhatsApp(student.id)}
                className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <MessageCircle className="w-3.5 h-3.5" />
                {_t('إرسال واتساب', 'Send WhatsApp', 'Per WhatsApp senden')}
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleUpdateNow(student.id)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {_t('حدّث البيانات الآن', 'Update data now', 'Daten jetzt aktualisieren')}
              </button>
              {confirmRegenerateId === student.id ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRegenerate(student.id)}
                    className="px-3 py-2 rounded-xl bg-amber-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                  >
                    {_t('تأكيد إعادة التوليد؟', 'Confirm regenerate?', 'Wirklich neu generieren?')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRegenerateId(null)}
                    className="px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                  >
                    {_t('إلغاء', 'Cancel', 'Abbrechen')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRegenerateId(student.id)}
                  className="px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {_t('إعادة توليد', 'Regenerate', 'Neu generieren')}
                </button>
              )}
              {confirmRevokeId === student.id ? (
                <span className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevoke(student.id)}
                    className="px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                  >
                    {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmRevokeId(null)}
                    className="px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                  >
                    {_t('إلغاء', 'Cancel', 'Abbrechen')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmRevokeId(student.id)}
                  className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  {_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3" dir={language === 'ar' ? 'rtl' : 'ltr'}>
      <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl space-y-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-teal-600 dark:text-teal-400" />
          <h2 className="text-base font-black text-text-main">
            {_t('بوابة أولياء الأمور', 'Parent Portal', 'Elternportal')}
          </h2>
        </div>
        <p className="text-xs text-text-muted leading-relaxed">
          {_t(
            'رابط ثابت لكل طالب — والإخوات ليهم رابط واحد يختار منه ولي الأمر الطفل. ولي الأمر يفتحه من غير باسورد ويشوف الهومورك والحضور والحصة الجاية والدفع وآخر ملاحظة. البيانات بتتحدث تلقائياً من البرنامج.',
            'One fixed link per student — siblings share one link and the parent picks the child when opening it. Parents open it without a password and see homework, attendance, the next lesson, payment and the latest note. Data updates automatically.',
            'Ein fester Link pro Schüler — Geschwister teilen einen Link, der Elternteil wählt das Kind beim Öffnen. Eltern öffnen ihn ohne Passwort und sehen Hausaufgaben, Anwesenheit, die nächste Stunde, Zahlungen und die neueste Notiz.'
          )}
        </p>
        <p className="text-xs font-black text-text-main">
          {_t(
            `${withLinkCount} من ${activeStudents.length} طالب عندهم رابط`,
            `${withLinkCount} of ${activeStudents.length} students have a link`,
            `${withLinkCount} von ${activeStudents.length} Schülern haben einen Link`
          )}
        </p>
        {error ? (
          <p className="text-xs text-red-600 dark:text-red-400 font-bold flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5" />
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="text-xs text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1.5">
            <Check className="w-3.5 h-3.5" />
            {notice}
          </p>
        ) : null}
      </div>

      {pricingGroups.length > 0 ? (
        <div className="p-3.5 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-xs font-black text-amber-800 dark:text-amber-300">
              {_t(
                'مجموعات من غير سعر — راجع السعر',
                'Groups without a price — please review',
                'Gruppen ohne Preis — bitte prüfen'
              )}
            </p>
            <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 mt-0.5 leading-relaxed">
              {_t(
                'من غير سعر، البرنامج بيحسب 2400 جنيه من عنده — الرقم ده مش حقيقي. عدّل سعر المجموعة من إعداداتها.',
                'Without a price the app assumes 2400 EGP — that number is invented. Please set the group price.',
                'Ohne Preis rechnet das Programm mit 2400 EGP — diese Zahl ist erfunden. Bitte den Gruppenpreis prüfen.'
              )}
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
          className="p-3.5 bg-teal-50 dark:bg-teal-950/30 border border-teal-200 dark:border-teal-800 rounded-2xl space-y-2"
        >
          <p className="text-xs font-black text-teal-800 dark:text-teal-300">
            {_t(
              'تأكيد الإخوات',
              'Confirm siblings',
              'Geschwister bestätigen'
            )}
          </p>
          <p className="text-xs text-teal-700 dark:text-teal-400 leading-relaxed">
            {_t(
              `${group.students.map((s) => s.name).join(' و ')} عندهم نفس رقم ولي الأمر — دول إخوات فعلاً؟ لو أيوه، هيبقى ليهم رابط واحد وولي الأمر يختار الطفل لما يفتحه.`,
              `${group.students.map((s) => s.name).join(' and ')} share the same parent phone — are they really siblings? If yes, they will share one link and the parent picks the child when opening it.`,
              `${group.students.map((s) => s.name).join(' und ')} haben dieselbe Eltern-Telefonnummer — sind sie wirklich Geschwister? Falls ja, teilen sie einen Link und der Elternteil wählt das Kind beim Öffnen.`
            )}
          </p>
          {confirmSiblingKey === group.phone ? (
            <span className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyId !== null}
                onClick={() => void handleConfirmSiblings(group)}
                className="px-3 py-2 rounded-xl bg-teal-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
              >
                {_t('أيوه، إخوات — ادمجهم في رابط واحد', 'Yes, siblings — merge into one link', 'Ja, Geschwister — zu einem Link zusammenführen')}
              </button>
              <button
                type="button"
                onClick={() => setConfirmSiblingKey(null)}
                className="px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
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
                className="px-3 py-2 rounded-xl bg-teal-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
              >
                {_t('أيوه، إخوات', 'Yes, siblings', 'Ja, Geschwister')}
              </button>
              <button
                type="button"
                onClick={() => handleDeclineSiblings(group.phone)}
                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer"
              >
                {_t('لا، مش إخوات', 'No, not siblings', 'Nein, keine Geschwister')}
              </button>
            </span>
          )}
        </div>
      ))}

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute top-1/2 -translate-y-1/2 start-3 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('search') || _t('ابحث عن طالب أو مجموعة…', 'Search student or group…', 'Schüler oder Gruppe suchen…')}
            className="w-full ps-9 pe-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-text-main outline-none"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {filterBtn('all', _t('الكل', 'All', 'Alle'))}
          {filterBtn('with_link', _t('عندهم رابط', 'With link', 'Mit Link'))}
          {filterBtn('without_link', _t('بلا رابط', 'No link', 'Ohne Link'))}
          {filterBtn('revoked', _t('ملغي', 'Revoked', 'Widerrufen'))}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {confirmCreateAll ? (
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCreateAll()}
              className="px-3 py-2 rounded-xl bg-primary text-white text-[11px] font-black cursor-pointer flex items-center gap-1.5"
            >
              <Link2 className="w-3.5 h-3.5" />
              {_t('تأكيد إنشاء روابط للكل؟', 'Confirm create for all?', 'Für alle erstellen?')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmCreateAll(false)}
              className="px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
            >
              {_t('إلغاء', 'Cancel', 'Abbrechen')}
            </button>
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmCreateAll(true)}
            className="px-3 py-2 rounded-xl bg-primary text-white text-[11px] font-black cursor-pointer flex items-center gap-1.5"
          >
            <Link2 className="w-3.5 h-3.5" />
            {_t('إنشاء روابط لكل الطلاب', 'Create links for all', 'Links für alle erstellen')}
          </button>
        )}
        <button
          type="button"
          onClick={() => void handleUpdateAll()}
          className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          {_t('تحديث بيانات الكل', 'Update all data', 'Alle Daten aktualisieren')}
        </button>
        <button
          type="button"
          onClick={() => void refresh()}
          className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer"
        >
          {_t('تحديث القائمة', 'Refresh list', 'Liste aktualisieren')}
        </button>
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
        <div className="space-y-2.5">{visibleStudents.map(renderStudentRow)}</div>
      )}

      {archivedStudents.length > 0 ? (
        <div className="pt-2">
          <h3 className="text-[11px] font-black uppercase tracking-wider text-slate-400 mb-2">
            {_t('طلاب مؤرشفون', 'Archived students', 'Archivierte Schüler')} ({archivedStudents.length})
          </h3>
          <div className="space-y-2.5 opacity-70">
            {archivedStudents.map((s) => {
              const doc = tokensByStudent.get(s.id);
              return (
                <div
                  key={s.id}
                  className="p-3 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 rounded-2xl flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-text-main truncate">{s.name}</p>
                    <p className="text-[10px] text-text-muted font-bold">
                      {groupsById.get(s.groupId)?.name || ''}
                    </p>
                  </div>
                  <span className="text-[10px] font-black text-slate-500">
                    {doc && !doc.revoked
                      ? _t('الرابط محتفظ به', 'Link kept', 'Link behalten')
                      : _t('بلا رابط نشط', 'No active link', 'Kein aktiver Link')}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}
    </div>
  );
};
