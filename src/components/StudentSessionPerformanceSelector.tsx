import React from 'react';
import { Student, StudentSessionPerformance, PerformanceLevel, ProgressLevel } from '../types';
import { getStudentGender } from '../utils/genderUtils';
import { withLevelSkillScores } from '../utils/lessonUtils';
// feedbackGenerator (~106KB of Arabic strings) is loaded on demand only:
// it must NOT sit in the first bundle. The module is imported lazily the
// first time a performance level is picked / regenerated.
type GenerateFeedbackFn = typeof import('../utils/feedbackGenerator').generateFeedback;
import { RefreshCw, BarChart2 } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface Props {
  performance?: StudentSessionPerformance;
  onChange: (perf: StudentSessionPerformance) => void;
  language?: 'ar' | 'en' | 'de';
  student?: Student | { name?: string; gender?: 'male' | 'female' };
  defaultGender?: 'male' | 'female';
}

type SkillKey = 'participation' | 'understanding' | 'speaking' | 'reading' | 'writing' | 'focus' | 'memorization' | 'listening';
type SkillScoreKey = 'participationScore' | 'understandingScore' | 'speakingScore' | 'readingScore' | 'writingScore' | 'focusScore' | 'memorizationScore' | 'listeningScore';

export const StudentSessionPerformanceSelector: React.FC<Props> = ({ 
  performance, 
  onChange, 
  language: propLanguage,
  student,
  defaultGender
}) => {
  const { _t, language: appLanguage } = useApp();
  const effectiveLang = propLanguage || appLanguage;
  const lang: 'ar' | 'en' | 'de' = (effectiveLang === 'de' || effectiveLang === 'en') ? effectiveLang : 'ar';

  // Lazy feedback-generator loader (single shared import promise) + a
  // request counter so a slow generation never overwrites a newer pick.
  const feedbackModulePromiseRef = React.useRef<Promise<{ generateFeedback: GenerateFeedbackFn }> | null>(null);
  const feedbackReqRef = React.useRef(0);
  const [feedbackLoading, setFeedbackLoading] = React.useState(false);
  const loadGenerateFeedback = React.useCallback(async (): Promise<GenerateFeedbackFn> => {
    if (!feedbackModulePromiseRef.current) {
      feedbackModulePromiseRef.current = import('../utils/feedbackGenerator');
    }
    return (await feedbackModulePromiseRef.current).generateFeedback;
  }, []);

  // Distinct color per level (excellent green → needs support red).
  // Unselected options stay neutral with only a colored dot: tinting every
  // chip made the chosen one hard to spot (and hover-brightness flickered
  // on touch). The chosen level is the ONLY solid chip, with ✓ + ring.
  const levels: { value: PerformanceLevel; label: string; selected: string; dot: string }[] = React.useMemo(() => [
    { value: 'excellent', label: _t('ممتاز', 'Excellent', 'Ausgezeichnet'), selected: 'bg-emerald-600 text-white border-emerald-700 ring-2 ring-emerald-600/50 ring-offset-1 ring-offset-surface', dot: 'bg-emerald-500' },
    { value: 'very_good', label: _t('جيد جدًا', 'Very Good', 'Sehr gut'), selected: 'bg-teal-600 text-white border-teal-700 ring-2 ring-teal-600/50 ring-offset-1 ring-offset-surface', dot: 'bg-teal-500' },
    { value: 'good', label: _t('جيد', 'Good', 'Gut'), selected: 'bg-amber-600 text-white border-amber-700 ring-2 ring-amber-600/50 ring-offset-1 ring-offset-surface', dot: 'bg-amber-500' },
    { value: 'developing', label: _t('في تطور', 'Developing', 'In Entwicklung'), selected: 'bg-orange-600 text-white border-orange-700 ring-2 ring-orange-600/50 ring-offset-1 ring-offset-surface', dot: 'bg-orange-500' },
    { value: 'needs_support', label: _t('يحتاج دعم', 'Needs Support', 'Braucht Förderung'), selected: 'bg-red-600 text-white border-red-700 ring-2 ring-red-600/50 ring-offset-1 ring-offset-surface', dot: 'bg-red-500' }
  ], [_t]);


  // Skill sliders (0-10). The eight skills are rated with a slider + number
  // instead of qualitative pills. Numeric values are stored in the matching
  // `<skill>Score` field. For an old report that only has a qualitative
  // value, the slider shows its rescaled equivalent (×2, same as the portal
  // publisher) until the teacher moves it. Discovery A3: moving or
  // clearing a slider DROPS the legacy qualitative value (same as a
  // level change does) — otherwise clearing a rating resurrected the
  // old value in the slider, the generated feedback and the portal,
  // and a moved slider left feedback text describing the old band.
  const LEGACY_SKILL_TO_TEN: Record<SkillKey, Record<string, number>> = {
    participation: { active: 10, good: 8, quiet: 6, needs_encouragement: 4 },
    understanding: { excellent: 10, good: 8, developing: 6, needs_review: 4 },
    speaking: { confident: 10, good: 8, improving: 6, needs_practice: 4 },
    reading: { fluent: 10, good: 8, improving: 6, needs_practice: 4 },
    writing: { accurate: 10, good: 8, improving: 6, needs_practice: 4 },
    focus: { excellent: 10, good: 8, sometimes_distracted: 6, needs_more_focus: 4 },
    // Memorization + listening are numeric-only skills (no legacy pills
    // ever existed for them), so they have no legacy mapping.
    memorization: {},
    listening: {}
  };
  const skillSliders: { key: SkillKey; scoreKey: SkillScoreKey; label: string }[] = [
    { key: 'participation', scoreKey: 'participationScore', label: _t('المشاركة', 'Participation', 'Beteiligung') },
    { key: 'understanding', scoreKey: 'understandingScore', label: _t('الفهم', 'Understanding', 'Verständnis') },
    { key: 'speaking', scoreKey: 'speakingScore', label: _t('التحدث', 'Speaking', 'Sprechen') },
    { key: 'reading', scoreKey: 'readingScore', label: _t('القراءة', 'Reading', 'Lesen') },
    { key: 'writing', scoreKey: 'writingScore', label: _t('الكتابة', 'Writing', 'Schreiben') },
    { key: 'focus', scoreKey: 'focusScore', label: _t('التركيز', 'Focus', 'Fokus') },
    { key: 'memorization', scoreKey: 'memorizationScore', label: _t('حفظ الكلمات', 'Memorization', 'Wortschatz') },
    { key: 'listening', scoreKey: 'listeningScore', label: _t('الاستماع', 'Listening', 'Hören') }
  ];
  const skillDisplayValue = (key: SkillKey, scoreKey: SkillScoreKey): number | undefined => {
    const numeric = (perf as any)[scoreKey];
    if (typeof numeric === 'number') return numeric;
    const legacy = (perf as any)[key];
    return typeof legacy === 'string' ? LEGACY_SKILL_TO_TEN[key]?.[legacy] : undefined;
  };

  const progressOpts: { value: ProgressLevel; label: string }[] = React.useMemo(() => [
    { value: 'improved', label: _t('↑ تحسن', '↑ Improved', '↑ Verbessert') },
    { value: 'stable', label: _t('→ مستقر', '→ Stable', '→ Stabil') },
    { value: 'needs_attention', label: _t('↓ تراجع', '↓ Needs Attention', '↓ Nachholbedarf') }
  ], [_t]);

  const perf = performance || {};
  const selectedLevel = levels.find((l) => l.value === perf.level);
  // Automatically determine student's gender from profile settings or name
  const autoResolvedGender: 'male' | 'female' = defaultGender || (student ? getStudentGender(student) : 'male');
  const currentGender: 'male' | 'female' = perf.gender || autoResolvedGender;

  const handleUpdate = (updates: Partial<StudentSessionPerformance>) => {
    const activeGender = updates.gender !== undefined ? updates.gender : (perf.gender || autoResolvedGender);
    let newPerf: StudentSessionPerformance = { ...perf, ...updates, gender: activeGender };

    // Picking a level moves every skill slider to that level's band
    // (excellent 10 … needs_support 2) — first pick AND every change, so
    // the grades below never stay fixed at the old level's values
    // (2026-12-15). Re-tapping the same level keeps manual slider tweaks.
    if (updates.level !== undefined && updates.level !== perf.level) {
      newPerf = withLevelSkillScores(newPerf);
    }

    // Auto-generate feedback if level is selected (lazy: the 106KB generator
    // chunk loads on first use; the level itself applies immediately).
    if (newPerf.level) {
      const reqId = ++feedbackReqRef.current;
      setFeedbackLoading(true);
      loadGenerateFeedback().then((generateFeedback) => {
        if (feedbackReqRef.current !== reqId) return; // a newer pick won
        const generated = generateFeedback(newPerf, lang, newPerf.feedbackVariantId, activeGender);
        onChange({
          ...newPerf,
          generatedFeedback: generated.feedback,
          feedbackVariantId: generated.variantId,
          feedbackLanguage: lang,
          generatedAt: new Date().toISOString()
        });
      }).catch(() => {
        // Generator chunk failed to load: keep the level, just no auto text.
        if (feedbackReqRef.current === reqId) onChange(newPerf);
      }).finally(() => {
        if (feedbackReqRef.current === reqId) setFeedbackLoading(false);
      });
      // Apply the level/factor change immediately; the generated text
      // follows via the onChange above once the chunk loads.
      onChange(newPerf);
      return;
    }

    onChange(newPerf);
  };

  const handleRegenerate = (e: React.MouseEvent) => {
    e.preventDefault();
    if (perf.level) {
      const activeGender = perf.gender || autoResolvedGender;
      const reqId = ++feedbackReqRef.current;
      setFeedbackLoading(true);
      loadGenerateFeedback().then((generateFeedback) => {
        if (feedbackReqRef.current !== reqId) return;
        const generated = generateFeedback(perf, lang, perf.feedbackVariantId, activeGender);
        onChange({
          ...perf,
          gender: activeGender,
          generatedFeedback: generated.feedback,
          feedbackVariantId: generated.variantId,
          feedbackLanguage: lang,
          generatedAt: new Date().toISOString()
        });
      }).catch(() => {
        // Keep the existing feedback on load failure.
      }).finally(() => {
        if (feedbackReqRef.current === reqId) setFeedbackLoading(false);
      });
    }
  };

  return (
    <div className="mt-4 border border-surface-border rounded-xl bg-surface-hover/30 overflow-hidden">
      <div className="bg-surface-border/40 px-3 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-3.5 h-3.5 text-text-muted" />
          <span className="text-[10.5px] font-black text-text-main">{_t('أداء الحصة', 'Session Performance', 'Lektionsleistung')}</span>
          {selectedLevel && (
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 ${selectedLevel.dot}`}
              title={selectedLevel.label}
            />
          )}
        </div>

        {/* Small subtle gender indicator (auto from student profile) */}
        <div className="flex items-center gap-1 text-[10px] font-bold text-text-muted bg-surface px-2 py-0.5 rounded-md border border-surface-border">
          <span>{currentGender === 'female' ? _t('👧 طالبة (مؤنث)', '👧 Female Student', '👧 Schülerin') : _t('👦 طالب (مذكر)', '👦 Male Student', '👦 Schüler')}</span>
        </div>
      </div>
      
      <div className="p-3 space-y-3">
        {/* Level */}
        <div className="flex flex-wrap gap-1.5">
          {levels.map(l => {
            const isSelected = perf.level === l.value;
            return (
            <button
              key={l.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleUpdate({ level: l.value })}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-[11px] border inline-flex items-center gap-1.5 ${
                isSelected
                 ? l.selected + ' font-black shadow-md'
                  : 'bg-surface text-text-muted border-surface-border font-bold'
              }`}
            >
              {isSelected
                ? <span aria-hidden="true" className="text-[12px] leading-none">✓</span>
                : <span aria-hidden="true" className={`w-2 h-2 rounded-full shrink-0 ${l.dot}`} />}
              {l.label}
            </button>
            );
          })}
        </div>

        {perf.level && (
          <div className="space-y-2.5 pt-1 border-t border-surface-border/50">
            {/* Factors — 0-10 sliders (one per skill) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {skillSliders.map((s) => {
                const display = skillDisplayValue(s.key, s.scoreKey);
                const numeric = (perf as any)[s.scoreKey];
                return (
                  <div key={s.key} className="space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider">{s.label}</span>
                      <span className="flex items-center gap-1">
                        <span className="text-[11px] font-black text-primary tabular-nums">
                          {display === undefined ? '—' : `${display}/10`}
                        </span>
                        {(numeric !== undefined || display !== undefined) && (
                          <button
                            type="button"
                            onClick={() => handleUpdate({ [s.scoreKey]: undefined, [s.key]: undefined } as Partial<StudentSessionPerformance>)}
                            className="w-4 h-4 rounded-full bg-surface border border-surface-border text-text-muted text-[10px] leading-none flex items-center justify-center cursor-pointer hover:text-red-500"
                            title={_t('مسح التقييم', 'Clear rating', 'Bewertung löschen')}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={1}
                      value={display ?? 0}
                      onChange={(e) => handleUpdate({ [s.scoreKey]: Number(e.target.value), [s.key]: undefined } as Partial<StudentSessionPerformance>)}
                      className="w-full accent-primary cursor-pointer"
                      aria-label={s.label}
                    />
                  </div>
                );
              })}
            </div>
            {/* Progress */}
            <div className="space-y-1 pt-1">
              <span className="text-[9px] font-bold text-text-muted uppercase tracking-wider block">{_t('التقدم (مقارنة بالحصة السابقة)', 'Progress (vs Previous Lesson)', 'Fortschritt (vgl. letzte Stunde)')}</span>
              <div className="flex flex-wrap gap-1">
                {progressOpts.map(o => (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={perf.progress === o.value}
                    onClick={() => handleUpdate({ progress: perf.progress === o.value ? undefined : o.value })}
                    className={`min-h-[32px] px-2.5 py-1 rounded text-[10px] font-bold border ${
                      perf.progress === o.value 
                        ? 'bg-text-main text-surface border-text-main shadow-sm ring-2 ring-text-main/40 ring-offset-1 ring-offset-surface' 
                        : 'bg-surface border-surface-border text-text-muted'
                    }`}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Generated Feedback */}
            {feedbackLoading && !perf.generatedFeedback && (
              <div className="mt-2 bg-background border border-surface-border rounded-lg p-2.5">
                <p className="text-[11px] font-semibold text-text-muted leading-relaxed">{_t('جارٍ تحميل نص التقييم…', 'Loading feedback text…', 'Feedback-Text wird geladen…')}</p>
              </div>
            )}
            {perf.generatedFeedback && (
              <div className="mt-2 bg-background border border-surface-border rounded-lg p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2 pb-1.5 border-b border-surface-border/40">
                  <span className="text-[9.5px] font-black text-text-muted">{_t('النص التلقائي', 'Generated Feedback', 'Generiertes Feedback')}</span>

                  {/* Regenerate Button */}
                  <button
                    type="button"
                    onClick={handleRegenerate}
                    disabled={feedbackLoading}
                    className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-black text-primary bg-primary-soft hover:bg-primary/20 border border-primary-border transition-colors cursor-pointer disabled:opacity-50"
                    title={_t('تغيير صياغة النص التلقائي', 'Regenerate feedback wording', 'Formulierung neu generieren')}
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{feedbackLoading ? _t('جارٍ التحميل…', 'Loading…', 'Lädt…') : _t('صياغة أخرى', 'Another phrasing', 'Neu formulieren')}</span>
                  </button>
                </div>

                <p className="text-[11px] font-semibold text-text-main leading-relaxed">
                  {perf.generatedFeedback.parent}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
