import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Volume2, Snail, Mic, MicOff, Keyboard, CheckCircle2, RotateCcw, ArrowLeft, Eye } from 'lucide-react';
import { speakGermanText, stopGermanSpeech } from '../audioSpeechUtils';
import {
  bestDictationAlternative,
  buildDictationDeck,
  classifyRecognitionError,
  decideDictationSupport,
  getSpeechRecognitionCtor,
  judgeDictationAttempt,
  type DictationResult,
  type DictationSourceItem,
  type SpeechRecognitionLike,
} from '../germanDictation';

/**
 * Student dictation practice (2026-12-21): say the German word /
 * sentence and get checked (Web Speech recognition, de-DE), or hear
 * it and type it. Practice only — nothing is recorded, stored, or
 * graded; the transcript lives in state and is discarded on close.
 * Speak mode honestly reports where it cannot run (APK WebView,
 * Firefox, iOS Safari) and falls back to type mode there.
 */
interface Props {
  isOpen: boolean;
  onClose: () => void;
  items: readonly DictationSourceItem[];
  language?: string;
  title?: string;
}

type Mode = 'speak' | 'type';

const ERROR_TEXT_AR: Record<string, string> = {
  permission: 'المتصفح منع استخدام الميكروفون — اسمح بيه من إعدادات الموقع وحاول تاني.',
  'no-speech': 'مسمعناش صوت — قرّب من الميكروفون وقول الكلمة تاني.',
  'no-microphone': 'مش لاقيين ميكروفون شغال على الجهاز.',
  network: 'التعرّف الصوتي محتاج إنترنت في المتصفح ده — اتأكد من الاتصال أو جرّب وضع الكتابة.',
  language: 'المتصفح مش داعم التعرّف على الألماني هنا — جرّب وضع الكتابة.',
  unknown: 'حصلت مشكلة في التعرّف الصوتي — حاول تاني أو جرّب وضع الكتابة.',
};

export const GermanDictationPractice: React.FC<Props> = ({
  isOpen,
  onClose,
  items,
  language = 'ar',
  title,
}) => {
  const isRtl = language === 'ar';
  const deck = useMemo(() => buildDictationDeck(items), [items]);
  const support = useMemo(
    () =>
      decideDictationSupport({
        hasRecognitionCtor: typeof window !== 'undefined' && !!getSpeechRecognitionCtor(window),
        isNativePlatform:
          typeof window !== 'undefined' &&
          Boolean(
            (window as any).Capacitor?.isNativePlatform?.() ||
              window.location.protocol === 'capacitor:' ||
              window.location.protocol === 'file:',
          ),
        isSecureContext: typeof window === 'undefined' ? false : window.isSecureContext,
      }),
    [],
  );

  const [mode, setMode] = useState<Mode>(support.speakAvailable ? 'speak' : 'type');
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<DictationResult | null>(null);
  const [heard, setHeard] = useState('');
  const [typed, setTyped] = useState('');
  const [listening, setListening] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [showMeaning, setShowMeaning] = useState(false);
  const [counts, setCounts] = useState({ exact: 0, close: 0, retry: 0 });
  const [finished, setFinished] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const cardVerdictRef = useRef<DictationResult['verdict'] | null>(null);
  // A result/error arriving after close/next must not judge a new card.
  const attemptRef = useRef(0);

  const current = deck[index];

  const stopListening = () => {
    attemptRef.current += 1;
    try {
      recognitionRef.current?.abort();
    } catch {
      // already stopped
    }
    recognitionRef.current = null;
    setListening(false);
  };

  // Reset the session every time the practice is opened.
  useEffect(() => {
    if (!isOpen) return;
    setMode(support.speakAvailable ? 'speak' : 'type');
    setIndex(0);
    setResult(null);
    setHeard('');
    setTyped('');
    setErrorText('');
    setShowMeaning(false);
    setCounts({ exact: 0, close: 0, retry: 0 });
    setFinished(false);
    cardVerdictRef.current = null;
  }, [isOpen, support.speakAvailable]);

  useEffect(() => {
    if (isOpen) return;
    stopListening();
    void stopGermanSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(
    () => () => {
      attemptRef.current += 1;
      try {
        recognitionRef.current?.abort();
      } catch {
        // already stopped
      }
      void stopGermanSpeech();
    },
    [],
  );

  if (!isOpen) return null;

  const recordResult = (res: DictationResult, heardText: string) => {
    setResult(res);
    setHeard(heardText);
    // The tally follows the card's LATEST verdict: retrying and then
    // succeeding moves the card from retry to exact, not both.
    const prevVerdict = cardVerdictRef.current;
    cardVerdictRef.current = res.verdict;
    setCounts((prev) => {
      const next = { ...prev };
      if (prevVerdict) next[prevVerdict] = Math.max(0, next[prevVerdict] - 1);
      next[res.verdict] += 1;
      return next;
    });
  };

  const startListening = () => {
    if (!current || listening) return;
    const Ctor = getSpeechRecognitionCtor(window);
    if (!Ctor) {
      setErrorText(ERROR_TEXT_AR.unknown);
      return;
    }
    void stopGermanSpeech();
    setErrorText('');
    const attempt = attemptRef.current + 1;
    attemptRef.current = attempt;
    const recognition = new Ctor();
    recognitionRef.current = recognition;
    recognition.lang = 'de-DE';
    recognition.interimResults = false;
    recognition.continuous = false;
    recognition.maxAlternatives = 3;
    recognition.onresult = (event) => {
      if (attemptRef.current !== attempt) return;
      const alternatives: string[] = [];
      const first = event.results?.[0];
      if (first) {
        for (let i = 0; i < first.length; i += 1) alternatives.push(first[i].transcript);
      }
      if (alternatives.every((a) => !String(a || '').trim())) {
        setErrorText(ERROR_TEXT_AR['no-speech']);
        return;
      }
      const best = bestDictationAlternative(current.german, alternatives);
      recordResult(best.result, best.heard);
    };
    recognition.onerror = (event) => {
      if (attemptRef.current !== attempt) return;
      const kind = classifyRecognitionError(event.error);
      if (kind !== 'aborted') setErrorText(ERROR_TEXT_AR[kind] || ERROR_TEXT_AR.unknown);
    };
    recognition.onend = () => {
      if (attemptRef.current === attempt) setListening(false);
    };
    try {
      recognition.start();
      setListening(true);
    } catch {
      setListening(false);
      setErrorText(ERROR_TEXT_AR.unknown);
    }
  };

  const checkTyped = () => {
    if (!current || !typed.trim()) return;
    recordResult(judgeDictationAttempt(current.german, typed), typed.trim());
  };

  const goNext = () => {
    stopListening();
    cardVerdictRef.current = null;
    void stopGermanSpeech();
    setResult(null);
    setHeard('');
    setTyped('');
    setErrorText('');
    setShowMeaning(false);
    if (index + 1 >= deck.length) setFinished(true);
    else setIndex(index + 1);
  };

  const restart = () => {
    stopListening();
    cardVerdictRef.current = null;
    setIndex(0);
    setResult(null);
    setHeard('');
    setTyped('');
    setErrorText('');
    setShowMeaning(false);
    setCounts({ exact: 0, close: 0, retry: 0 });
    setFinished(false);
  };

  const verdictText =
    result?.verdict === 'exact'
      ? result.articleMissing
        ? 'صح! بس متنساش الأداة (der / die / das) قبل الاسم.'
        : 'صح! نطقك مظبوط 🎉'
      : result?.verdict === 'close'
        ? result.articleWrong
          ? 'قريب! الاسم صح بس الأداة غلط — ركّز في der / die / das.'
          : 'قريب جدًا! اسمعها تاني وقارن حرف حرف.'
        : 'مش هي — اسمع النطق الصح وحاول تاني.';

  return (
    <div
      className="fixed inset-0 z-[140] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 overflow-hidden"
      dir={isRtl ? 'rtl' : 'ltr'}
      role="dialog"
      aria-modal="true"
      aria-label={title || 'تدريب الإملاء والنطق الألماني'}
    >
      <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-lg shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]">
        <div className="px-5 py-4 border-b border-surface-border flex items-center justify-between bg-surface shrink-0">
          <h2 className="text-base sm:text-lg font-black text-text-main truncate">
            🎤 {title || 'تدريب النطق والإملاء'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={isRtl ? 'إغلاق' : 'Close'}
            className="p-2 min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1 min-h-0">
          {deck.length === 0 ? (
            <p className="py-10 text-center text-text-muted text-sm font-bold">
              مفيش كلمات ألماني في المجموعة دي للتدريب عليها.
            </p>
          ) : finished || !current ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 mx-auto text-emerald-500" />
              <p className="text-base font-black text-text-main">خلصت التدريب! 👏</p>
              <p className="text-sm font-bold text-text-muted">
                صح: {counts.exact} · قريب: {counts.close} · محتاج محاولة تانية: {counts.retry}
              </p>
              <p className="text-xs text-text-muted">
                ده تدريب بس — مفيش درجة اتسجلت ولا صوت اتحفظ.
              </p>
              <button
                type="button"
                onClick={restart}
                className="px-4 py-2.5 min-h-[44px] rounded-xl bg-primary hover:bg-primary-hover text-white text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>العبها تاني</span>
              </button>
            </div>
          ) : (
            <>
              {/* Mode switch */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={!support.speakAvailable}
                  onClick={() => {
                    setMode('speak');
                    setResult(null);
                    setHeard('');
                    setErrorText('');
                  }}
                  className={`py-2 px-3 min-h-[44px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all ${
                    mode === 'speak'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'bg-surface-hover text-text-muted hover:text-text-main'
                  } disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                >
                  <Mic className="w-4 h-4" />
                  <span>قولها بصوتك</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    stopListening();
                    setMode('type');
                    setResult(null);
                    setHeard('');
                    setErrorText('');
                  }}
                  className={`py-2 px-3 min-h-[44px] rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    mode === 'type'
                      ? 'bg-primary text-white shadow-2xs'
                      : 'bg-surface-hover text-text-muted hover:text-text-main'
                  }`}
                >
                  <Keyboard className="w-4 h-4" />
                  <span>اسمع واكتب</span>
                </button>
              </div>

              {!support.speakAvailable && (
                <p className="text-xs font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-xl p-3 leading-relaxed">
                  {support.reason === 'native-webview'
                    ? 'وضع «قولها بصوتك» مش شغال جوه التطبيق (أندرويد بيمنعه في الـ WebView) — افتح نفس الرابط في متصفح كروم على الموبايل عشان تتكلم، أو اتدرب هنا بوضع «اسمع واكتب».'
                    : 'المتصفح ده مش داعم التعرّف الصوتي — جرّب كروم عشان وضع «قولها بصوتك»، أو اتدرب هنا بوضع «اسمع واكتب».'}
                </p>
              )}

              <p className="text-xs font-black text-text-muted text-center">
                {index + 1} / {deck.length}
                {current.kind === 'sentence' ? ' · جملة' : ' · كلمة'}
              </p>

              {/* Target: shown in speak mode, hidden until checked in type mode */}
              <div className="rounded-2xl bg-surface-hover/70 border border-surface-border p-4 text-center space-y-2">
                {mode === 'speak' || result ? (
                  <p className="text-xl sm:text-2xl font-black text-text-main break-words" dir="ltr">
                    {current.german}
                  </p>
                ) : (
                  <p className="text-sm font-bold text-text-muted">
                    اسمع الكلمة واكتبها بالألماني تحت 👇
                  </p>
                )}
                {current.meaning &&
                  (showMeaning ? (
                    <p className="text-sm font-bold text-primary">{current.meaning}</p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowMeaning(true)}
                      className="text-xs font-bold text-text-muted hover:text-primary inline-flex items-center gap-1 min-h-[44px] px-2 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>شوف المعنى</span>
                    </button>
                  ))}
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => speakGermanText(current.german, 0.85)}
                    className="px-3.5 py-2 min-h-[44px] rounded-xl bg-primary hover:bg-primary-hover text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                    <span>اسمع النطق</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => speakGermanText(current.german, 0.55)}
                    className="px-3.5 py-2 min-h-[44px] rounded-xl bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Snail className="w-4 h-4 text-primary" />
                    <span>بطيء</span>
                  </button>
                </div>
              </div>

              {mode === 'speak' ? (
                <button
                  type="button"
                  onClick={listening ? stopListening : startListening}
                  aria-pressed={listening}
                  className={`w-full py-3 min-h-[52px] rounded-xl font-black text-sm flex items-center justify-center gap-2 cursor-pointer transition-all ${
                    listening
                      ? 'bg-rose-600 hover:bg-rose-500 text-white animate-pulse'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                  <span>{listening ? 'بسمعك… دوس للإيقاف' : 'دوس وقولها بالألماني'}</span>
                </button>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    checkTyped();
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    dir="ltr"
                    value={typed}
                    onChange={(e) => setTyped(e.target.value)}
                    placeholder="Schreib hier…"
                    autoComplete="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    className="flex-1 min-w-0 px-3 py-2.5 min-h-[48px] rounded-xl bg-background text-text-main border border-surface-border focus:outline-none focus:border-primary text-base font-bold"
                  />
                  <button
                    type="submit"
                    disabled={!typed.trim()}
                    className="px-4 py-2.5 min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black text-sm cursor-pointer shrink-0"
                  >
                    تحقق ✓
                  </button>
                </form>
              )}

              {errorText && (
                <p className="text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3 leading-relaxed">
                  {errorText}
                </p>
              )}

              {result && (
                <div
                  className={`rounded-xl border p-3 space-y-1 ${
                    result.verdict === 'exact'
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : result.verdict === 'close'
                        ? 'bg-amber-500/10 border-amber-500/30'
                        : 'bg-rose-500/10 border-rose-500/30'
                  }`}
                  aria-live="polite"
                >
                  <p className="text-sm font-black text-text-main">{verdictText}</p>
                  {heard && (
                    <p className="text-xs font-bold text-text-muted">
                      {mode === 'speak' ? 'سمعناك بتقول: ' : 'إنت كتبت: '}
                      <span dir="ltr" className="text-text-main">{heard}</span>
                    </p>
                  )}
                  {result.verdict !== 'exact' && (
                    <p className="text-xs font-bold text-text-muted">
                      الصح: <span dir="ltr" className="text-text-main">{current.german}</span>
                    </p>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={goNext}
                className="w-full py-2.5 min-h-[48px] rounded-xl bg-surface-hover hover:bg-surface border border-surface-border text-text-main font-black text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{index + 1 >= deck.length ? 'شوف النتيجة' : 'اللي بعدها'}</span>
                <ArrowLeft className={`w-4 h-4 ${isRtl ? '' : 'rotate-180'}`} />
              </button>

              <p className="text-[11px] text-text-muted leading-relaxed text-center">
                صوتك مش بيتسجل ولا بيتحفظ عندنا — المتصفح بيحوّله لنص عشان يتصحح بس
                (في كروم التحويل بيتم بخدمة المتصفح وبيحتاج إنترنت).
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
