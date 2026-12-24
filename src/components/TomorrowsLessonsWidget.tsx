import React, { useMemo, useState } from 'react';
import type { Lesson } from '../types';
import { useApp } from '../context/AppContext';
import { getLessonsForDate, useLocalDateKey } from '../utils/dailyLessonUtils';
import { isEffectivelyOnlineLesson } from '../utils/lessonUtils';
import { Calendar, Video, MapPin, Home, User, Clock, ChevronRight, Link2, Copy, Check, ExternalLink, AlertCircle } from 'lucide-react';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { copyText } from '../shared/clipboard';
import { inAppToast } from '../shared/inAppDialog';
import {
  findLatestEligiblePreviousLesson,
  resolveLinkedOnlineHomeworkForLesson
} from '../utils/lessonHomeworkLinkUtils';

// Review23 round27: variant type/location tokens (' Center ',
// 'HOME', ' Private ') badged as generic in-person, and a padded
// groupId missed its offline group so the lesson badged online.
export type TomorrowLessonBadgeKind = 'online' | 'center' | 'home' | 'private' | 'in_person';
export function resolveTomorrowLessonBadgeKind(
  lesson: Lesson,
  groups: Array<{ id?: unknown; type?: unknown }> | null | undefined
): TomorrowLessonBadgeKind {
  const norm = (v: unknown) => typeof v === 'string' ? v.trim().toLowerCase() : '';
  const idKey = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
  const targetGroup = (lesson as any)?.groupId
    ? (groups || []).find((g) => idKey(g?.id) === idKey((lesson as any).groupId))
    : undefined;
  if (isEffectivelyOnlineLesson(lesson, targetGroup)) return 'online';
  const type = norm((lesson as any)?.type);
  const location = norm((lesson as any)?.location);
  if (type === 'center' || location === 'center') return 'center';
  if (type === 'home' || location === 'home') return 'home';
  if (type === 'private') return 'private';
  return 'in_person';
}

export const TomorrowsLessonsWidget: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, groups, groupWeeklySessions, profile, openLessonControl, _t, t, students } = useApp();
  const { assignments: syncedAssignments, currentOwnerUid } = useSyncedHomeworkData();
  const [copiedLessonId, setCopiedLessonId] = useState<string | null>(null);

  const tomorrowStr = useLocalDateKey(1);

  const tomorrowsLessons = useMemo(() => {
    return getLessonsForDate(
      tomorrowStr,
      getFullLessonsSnapshot(),
      groups,
      groupWeeklySessions,
      {
        includeCancelled: false,
        defaultZoomLink: profile.defaultZoomLink,
        // Review #26 (2026-12-06): unstarted 1:1 lessons of archived
        // students are dropped by the resolver (see dailyLessonUtils).
        students: students || [],
      }
    );
  }, [lessons, getFullLessonsSnapshot, groups, groupWeeklySessions, tomorrowStr, profile.defaultZoomLink, students]);

  // Hang hunt 2026-12-24: the prev-homework lookup ran in the
  // render body per row — a full-history scan per tomorrow lesson
  // on EVERY context re-render (tab switch, resume tick, any data
  // change), although its inputs only change with the data below.
  const prevOnlineHwByLessonId = useMemo(() => {
    const map = new Map<string, ReturnType<typeof resolveLinkedOnlineHomeworkForLesson>>();
    for (const lesson of tomorrowsLessons) {
      const prevEligibleLesson = findLatestEligiblePreviousLesson(lesson, lessons, {
        requireCompletedOrReported: true
      });
      map.set(lesson.id, prevEligibleLesson?.report?.onlineHomeworkAssignmentId
        ? resolveLinkedOnlineHomeworkForLesson(prevEligibleLesson, syncedAssignments, {
            currentOwnerUid
          })
        : null);
    }
    return map;
  }, [tomorrowsLessons, lessons, syncedAssignments, currentOwnerUid]);

  // N22 (third pass): the online badge follows effective online-ness
  // (R1-7) — a lesson mistyped 'online' for an offline group shows the
  // in-person badge. The other badges still follow the stored type.
  const getTypeBadge = (lesson: Lesson) => {
    // LessonType is 'online' | 'offline', but legacy stored lessons may
    // carry loose type/location strings ('center' | 'home' | 'private') —
    // keep the comparison loose, as the old (type?: string) signature did.
    const kind = resolveTomorrowLessonBadgeKind(lesson, groups);
    let label = '';
    if (kind === 'online') {
      label = t('auto_online');
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft/60 px-2 py-0.5 rounded-md border border-primary-border dark:border-primary-border">
          <Video className="w-3 h-3" />
          <span>{label}</span>
        </span>
      );
    }
    if (kind === 'center') {
      label = t('auto_center');
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-2 py-0.5 rounded-md border border-primary-border dark:border-primary-border">
          <MapPin className="w-3 h-3" />
          <span>{label}</span>
        </span>
      );
    }
    if (kind === 'home') {
      label = t('auto_home');
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-2 py-0.5 rounded-md border border-primary-border dark:border-primary-border">
          <Home className="w-3 h-3" />
          <span>{label}</span>
        </span>
      );
    }
    if (kind === 'private') {
      label = t('auto_private');
      return (
        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-2 py-0.5 rounded-md border border-primary-border dark:border-primary-border">
          <User className="w-3 h-3" />
          <span>{label}</span>
        </span>
      );
    }
    label = t('auto_in_person');
    return (
      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-text-muted bg-surface-hover px-2 py-0.5 rounded-md border border-surface-border dark:border-surface-border-soft">
        <MapPin className="w-3 h-3" />
        <span>{label}</span>
      </span>
    );
  };

  return (
    <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs transition-all">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <div className="p-1 rounded-md bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary border border-primary-border dark:border-primary-border shrink-0">
            <Calendar className="w-3.5 h-3.5" />
          </div>
          <h3 className="text-xs font-black text-text-main uppercase tracking-wider truncate">
            {t('tomorrows_lessons_title')}
          </h3>
        </div>
        <span className="text-[10px] font-extrabold bg-primary-soft dark:bg-primary-soft text-primary dark:text-primary px-2 py-0.2 rounded-full font-mono">
          {tomorrowsLessons.length}
        </span>
      </div>

      {/* List */}
      {tomorrowsLessons.length === 0 ? (
        <div className="p-2 text-center bg-background dark:bg-background/50 rounded-lg border border-dashed border-surface-border">
          <p className="text-xs font-medium text-text-muted">
            {t('no_lessons_tomorrow')}
          </p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {tomorrowsLessons.map((lesson) => {
            const displayName = lesson.title || lesson.studentName || lesson.groupName || (t('auto_lesson'));
            const prevOnlineHw = prevOnlineHwByLessonId.get(lesson.id) ?? null;

            return (
              <div
                key={lesson.id}
                onClick={() => openLessonControl(lesson)}
                className="group p-1.5 rounded-lg bg-background/80 hover:bg-slate-100 dark:bg-background/60 dark:hover:bg-slate-800/80 border border-surface-border/60 dark:border-surface-border/80 transition-all cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  {/* Left: Time & Name */}
                  <div className="flex items-center gap-1.5 min-w-0">
                    <div className="flex items-center gap-1 text-text-main text-[11px] font-mono font-bold shrink-0 bg-surface px-1.5 py-0.5 rounded border border-surface-border shadow-2xs">
                      <Clock className="w-2.5 h-2.5 text-primary" />
                      <span>{lesson.time}</span>
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span dir="auto" title={displayName} className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2 break-words text-start">
                        {displayName}
                      </span>
                    </div>
                  </div>

                  {/* Right: Type Badge & Arrow */}
                  <div className="flex items-center gap-1 shrink-0">
                    {getTypeBadge(lesson)}
                    <ChevronRight className="w-3 h-3 text-text-muted/70 group-hover:text-primary transition-colors" />
                  </div>
                </div>

                {/* Linked Online Homework from Most Recent Prior Lesson of Same Group / Student */}
                {prevOnlineHw && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`flex items-center justify-between gap-2 px-2 py-1 rounded-md border text-[10.5px] ${
                      prevOnlineHw.isValid && prevOnlineHw.shareUrl
                        ? 'bg-primary-soft/40 border-primary-border/50 text-text-main'
                        : 'bg-red-50/70 dark:bg-red-950/20 border-red-200/70 dark:border-red-900/40 text-red-700 dark:text-red-300'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      {prevOnlineHw.isValid && prevOnlineHw.shareUrl ? (
                        <Link2 className="w-3 h-3 text-primary shrink-0" />
                      ) : (
                        <AlertCircle className="w-3 h-3 text-red-500 shrink-0" />
                      )}
                      <span className="font-bold truncate">
                        {_t('واجب الحصة السابقة:', 'Prev HW:', 'Letzte HA:')} {prevOnlineHw.title}
                      </span>
                    </div>

                    {prevOnlineHw.isValid && prevOnlineHw.shareUrl ? (
                      <div className="flex items-center gap-1 shrink-0" dir="ltr">
                        <span className="hidden sm:inline font-mono text-[10px] text-primary truncate max-w-[140px]">
                          {prevOnlineHw.shortId ? `/Herr-Abdul-rahman/${prevOnlineHw.shortId}` : prevOnlineHw.shareUrl}
                        </span>
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            if (!(await copyText(prevOnlineHw.shareUrl!))) { inAppToast(_t('تعذّر النسخ — انسخ النص يدوياً', 'Copy failed — copy the text manually', 'Kopieren fehlgeschlagen – Text manuell kopieren')); return; }
                            setCopiedLessonId(lesson.id);
                            setTimeout(() => setCopiedLessonId(null), 2000);
                          }}
                          className="px-1.5 py-0.5 rounded bg-surface border border-surface-border text-primary hover:bg-primary-soft font-bold text-[9.5px] flex items-center gap-0.5 cursor-pointer"
                          title={prevOnlineHw.shareUrl}
                        >
                          {copiedLessonId === lesson.id ? <Check className="w-2.5 h-2.5" /> : <Copy className="w-2.5 h-2.5" />}
                          <span>{copiedLessonId === lesson.id ? _t('تم', 'Copied', 'OK') : _t('نسخ', 'Copy', 'Kopieren')}</span>
                        </button>
                        <a
                          href={prevOnlineHw.shareUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="p-0.5 text-primary hover:bg-primary-soft rounded"
                          title={_t('فتح الواجب', 'Open Homework', 'Öffnen')}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    ) : (
                      <span className="text-[9.5px] font-black shrink-0">
                        {_t(prevOnlineHw.statusLabelAr, prevOnlineHw.statusLabelEn, prevOnlineHw.statusLabelDe)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
