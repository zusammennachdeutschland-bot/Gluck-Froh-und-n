/**
 * Parent portal page — public, read-only, Arabic.
 * Route: #/parent/<token> (token in the URL hash fragment, never in path/query).
 * Data comes ONLY from POST /api/parent/resolve (token in the JSON body).
 * The parent browser never reads Firestore directly.
 *
 * Design tokens (approved preview, unslop direction: calm / exact / a little
 * warm — the teacher's notebook): warm paper ramp, 4px spacing scale,
 * weights 400/500 only, quiet colored status text (no pills), no emoji,
 * Latin fragments inside <bdi>, 32px green rule under the child's name,
 * 3px accent border-inline-start on the next-lesson card.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { TeacherCrestLogo } from '../shared/components/TeacherCrestLogo';
import { fetchHomeworkApi, getVercelPublicDomain } from '../shared/firebaseCloudSync';
import { extractParentPortalTokenFromLocation } from '../shared/parentPortalToken';
import { buildShortHomeworkShareUrl } from '../shared/homeworkStorageSync';
import type { ParentPortalDto } from '../shared/parentPortalTypes';

type PortalState =
  | { kind: 'loading' }
  | { kind: 'not_found' }
  | { kind: 'no_snapshot' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; dto: ParentPortalDto };

const PAYMENT_STATUS_AR: Record<string, string> = {
  paid: 'مدفوع',
  pending: 'بانتظار الدفع',
  partial: 'مدفوع جزئياً',
  exempted: 'معفي',
  not_paid: 'لم يُدفع',
  due: 'مستحق'
};

function formatCairoDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('ar-EG', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Cairo'
    });
  } catch {
    return iso;
  }
}

function formatCairoDate(value: string): string {
  try {
    const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
    if (Number.isNaN(d.getTime())) return value;
    return d.toLocaleDateString('ar-EG', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      timeZone: 'Africa/Cairo'
    });
  } catch {
    return value;
  }
}

function attendanceStatusAr(status: string): string {
  if (status === 'absent') return 'غائب';
  if (status === 'late') return 'متأخر';
  return 'حاضر';
}

export const ParentPortalPage: React.FC = () => {
  const [state, setState] = useState<PortalState>({ kind: 'loading' });

  const resolve = useCallback(async () => {
    const token = extractParentPortalTokenFromLocation(
      window.location.pathname,
      window.location.hash
    );
    if (!token) {
      setState({ kind: 'not_found' });
      return;
    }
    setState({ kind: 'loading' });
    try {
      const res = await fetchHomeworkApi('/api/parent/resolve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token })
      });
      if (res.status === 404) {
        setState({ kind: 'not_found' });
        return;
      }
      if (res.status === 429) {
        setState({
          kind: 'error',
          message: 'طلبات كثيرة جداً — يرجى الانتظار دقيقة ثم المحاولة مرة أخرى.'
        });
        return;
      }
      if (!res.ok) {
        setState({
          kind: 'error',
          message: 'تعذر تحميل البوابة الآن — تحقق من الإنترنت ثم حاول مرة أخرى.'
        });
        return;
      }
      const dto = (await res.json()) as ParentPortalDto;
      if (!dto || !dto.student?.name) {
        setState({ kind: 'no_snapshot' });
        return;
      }
      setState({ kind: 'ready', dto });
    } catch (err) {
      setState({
        kind: 'error',
        message:
          err instanceof Error && err.message
            ? err.message
            : 'تعذر تحميل البوابة الآن — تحقق من الإنترنت ثم حاول مرة أخرى.'
      });
    }
  }, []);

  useEffect(() => {
    void resolve();
    const onHash = () => void resolve();
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, [resolve]);

  const shell = (children: React.ReactNode) => (
    <div dir="rtl" lang="ar" className="pp-root">
      <style>{`
        .pp-root { --pp-page:#f7f4ee; --pp-card:#fdfbf7; --pp-text:#1f1b16; --pp-secondary:#5e554a; --pp-muted:#7b7266; --pp-border:rgba(31,27,22,.09); --pp-accent:#047857; --pp-good:#15803d; --pp-warn:#b45309; --pp-bad:#b91c1c; min-height:100dvh; background:var(--pp-page); color:var(--pp-text); font-family:inherit; letter-spacing:0; }
        @media (prefers-color-scheme: dark) { .pp-root { --pp-page:#161513; --pp-card:#1c1a18; --pp-text:#efe9de; --pp-secondary:#aaa398; --pp-muted:#8a847a; --pp-border:rgba(239,233,222,.1); --pp-accent:#34d399; --pp-good:#4cc38a; --pp-warn:#fbbf24; --pp-bad:#f87171; } }
        .pp-wrap { max-width:640px; margin:0 auto; padding:24px 16px 48px; }
        .pp-head { display:flex; align-items:center; gap:12px; padding-bottom:16px; border-bottom:1px solid var(--pp-border); }
        .pp-head h1 { font-size:20px; font-weight:500; line-height:1.35; margin:0; }
        .pp-head p { font-size:13px; font-weight:400; color:var(--pp-secondary); margin:2px 0 0; }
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
        .pp-btn { display:inline-block; margin-top:8px; padding:8px 16px; border-radius:12px; background:var(--pp-accent); color:#fff; font-size:14px; font-weight:500; text-decoration:none; line-height:1.7; }
        .pp-updated { font-size:13px; color:var(--pp-muted); line-height:1.7; text-align:center; margin-top:24px; font-variant-numeric:tabular-nums; }
        .pp-center { text-align:center; padding:64px 16px; }
        .pp-center h1 { font-size:20px; font-weight:500; line-height:1.35; margin:16px 0 8px; }
        .pp-center p { font-size:15px; font-weight:400; line-height:1.7; color:var(--pp-secondary); margin:0; }
        .pp-spinner { width:28px; height:28px; margin:0 auto; border-radius:50%; border:2px solid var(--pp-border); border-top-color:var(--pp-accent); animation:pp-spin 1s linear infinite; }
        @keyframes pp-spin { to { transform:rotate(360deg); } }
      `}</style>
      <div className="pp-wrap">{children}</div>
    </div>
  );

  if (state.kind === 'loading') {
    return shell(
      <div className="pp-center">
        <div className="pp-spinner" />
        <h1>جارٍ تحميل البوابة…</h1>
      </div>
    );
  }

  if (state.kind === 'not_found') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>الرابط غير موجود أو تم إيقافه</h1>
        <p>اطلب رابط جديد من المعلم.</p>
      </div>
    );
  }

  if (state.kind === 'no_snapshot') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>البيانات لسه متجهزتش</h1>
        <p>الرابط صحيح، لكن بيانات الطالب لسه متنشرتش — اطلب من المعلم يحدّث البيانات.</p>
      </div>
    );
  }

  if (state.kind === 'error') {
    return shell(
      <div className="pp-center">
        <TeacherCrestLogo size="sm" />
        <h1>حصل خطأ</h1>
        <p>{state.message}</p>
      </div>
    );
  }

  const dto = state.dto;
  const att = dto.attendance;
  const attTotal = att.present + att.absent + att.late;
  const hwDone = dto.homework.filter((h) => h.done).length;
  const paymentAr = PAYMENT_STATUS_AR[dto.payment.status] || dto.payment.status;
  const paymentClass =
    dto.payment.status === 'paid' || dto.payment.status === 'exempted'
      ? 'pp-good'
      : 'pp-warn';

  return shell(
    <>
      <header className="pp-head">
        <TeacherCrestLogo size="sm" />
        <div>
          <h1>بوابة متابعة الطالب</h1>
          <p>
            <bdi>Herr Abdul-rahman</bdi>
          </p>
        </div>
      </header>

      <h2 className="pp-child">{dto.student.name}</h2>
      <div className="pp-rule" />
      <p className="pp-stats">
        {dto.student.groupName ? (
          <>
            <bdi>{dto.student.groupName}</bdi> ·{' '}
          </>
        ) : null}
        حضور {att.present}/{attTotal} · هومورك {hwDone}/{dto.homework.length} · الدفع:{' '}
        <span className={paymentClass}>{paymentAr}</span>
      </p>

      {/* Homework */}
      <section className="pp-card">
        <h2>الهومورك</h2>
        {dto.homework.length === 0 ? (
          <p className="pp-text">لا يوجد هومورك حالياً.</p>
        ) : (
          dto.homework.map((hw, idx) => (
            <div className="pp-row" key={hw.assignmentId || `open-${idx}`}>
              <p className="pp-title">{hw.title}</p>
              {hw.writtenText ? <p className="pp-text">{hw.writtenText}</p> : null}
              <p className="pp-status">
                {hw.done ? (
                  <span className="pp-good">
                    تم{hw.scorePercent !== null ? ` · ${hw.scorePercent}%` : ''}
                  </span>
                ) : (
                  <span className="pp-warn">
                    لسه{hw.deadline ? ` · حتى ${formatCairoDate(hw.deadline)}` : ''}
                  </span>
                )}
                {hw.attempts > 0 ? (
                  <span className="pp-muted"> · المحاولات: {hw.attempts}</span>
                ) : null}
              </p>
              {hw.shortId ? (
                <a
                  className="pp-btn"
                  href={buildShortHomeworkShareUrl(hw.shortId, getVercelPublicDomain())}
                >
                  ادخل الواجب
                </a>
              ) : null}
            </div>
          ))
        )}
      </section>

      {/* Attendance */}
      <section className="pp-card">
        <h2>الحضور</h2>
        <p className="pp-status" style={{ margin: 0 }}>
          <span className="pp-good">حاضر {att.present}</span>
          {' · '}
          <span className="pp-warn">متأخر {att.late}</span>
          {' · '}
          <span className="pp-bad">غائب {att.absent}</span>
        </p>
        {att.last.length > 0 ? (
          att.last.map((entry, idx) => (
            <div className="pp-row" key={`${entry.date}-${idx}`}>
              <p className="pp-title" style={{ fontSize: 14 }}>
                {entry.title || 'حصة'} · {formatCairoDate(entry.date)}
              </p>
              <p
                className={`pp-status ${entry.status === 'present' ? 'pp-good' : entry.status === 'late' ? 'pp-warn' : 'pp-bad'}`}
                style={{ margin: '2px 0 0' }}
              >
                {attendanceStatusAr(entry.status)}
              </p>
            </div>
          ))
        ) : null}
      </section>

      {/* Next lesson */}
      <section className="pp-card pp-next">
        <h2>الحصة الجاية</h2>
        {dto.nextLesson ? (
          <>
            <p className="pp-title">
              {dto.nextLesson.title ? `${dto.nextLesson.title} · ` : ''}
              {formatCairoDate(dto.nextLesson.date)}
            </p>
            <p className="pp-text" style={{ marginTop: 2 }}>
              الساعة {dto.nextLesson.time}
              {dto.nextLesson.type ? ` · ${dto.nextLesson.type}` : ''}
            </p>
          </>
        ) : (
          <p className="pp-text">لا توجد حصة قادمة مجدولة.</p>
        )}
      </section>

      {/* Payment */}
      <section className="pp-card">
        <h2>الدفع</h2>
        <p className="pp-status" style={{ margin: 0 }}>
          <span className={paymentClass}>{paymentAr}</span>
          {dto.payment.amountDue > 0 ? (
            <span className="pp-muted"> · المبلغ المستحق: {dto.payment.amountDue} جنيه</span>
          ) : null}
        </p>
      </section>

      {/* Latest feedback */}
      <section className="pp-card">
        <h2>آخر ملاحظة من المعلم</h2>
        {dto.feedback?.text ? (
          <p className="pp-text" style={{ marginTop: 0 }}>
            {dto.feedback.text}
          </p>
        ) : (
          <p className="pp-text" style={{ marginTop: 0 }}>
            لا توجد ملاحظة بعد.
          </p>
        )}
      </section>

      <p className="pp-updated">آخر تحديث: {formatCairoDateTime(dto.lastUpdatedAt)}</p>
    </>
  );
};
