import { TextToSpeech } from '@capacitor-community/text-to-speech';
import { Toast } from '@capacitor/toast';

/**
 * Cross-Platform German Text-To-Speech Utility
 * Supports Native Android/iOS (Capacitor), Web Speech API, and HTML5 Audio fallback (Vercel & Mobile Web).
 */

let isAudioUnlocked = false;
let cachedGermanVoice: SpeechSynthesisVoice | null = null;
let activeAudio: HTMLAudioElement | null = null;
// S8-156: generation token — every stop/new utterance invalidates the
// previous one, so a late error/end from a stopped utterance can never
// restart speech (HTML5 fallback) over the new one.
let speechGeneration = 0;
let activeFallbackResolve: ((value: boolean) => void) | null = null;

// Audio unlocker for mobile WebViews restricted media autoplay
if (typeof window !== 'undefined') {
  const unlockAudio = () => {
    if (isAudioUnlocked) return;
    try {
      const silentAudio = new Audio(
        'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA='
      );
      silentAudio.volume = 0.01;
      silentAudio
        .play()
        .then(() => {
          isAudioUnlocked = true;
          cleanupListeners();
        })
        .catch(() => {});
    } catch {
      // ignore
    }
  };

  const cleanupListeners = () => {
    window.removeEventListener('touchstart', unlockAudio);
    window.removeEventListener('click', unlockAudio);
    window.removeEventListener('pointerdown', unlockAudio);
  };

  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('click', unlockAudio, { passive: true });
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
}

// Preload Web Speech API voices if available
if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
  const loadVoices = () => {
    try {
      const voices = window.speechSynthesis.getVoices();
      if (voices && voices.length > 0) {
        cachedGermanVoice =
          voices.find((v) => v.lang === 'de-DE' || v.lang === 'de_DE') ||
          voices.find((v) => v.lang.startsWith('de')) ||
          null;
      }
    } catch {
      // ignore
    }
  };

  loadVoices();
  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    window.speechSynthesis.onvoiceschanged = loadVoices;
  }
}

/**
 * N9-S5: find a German voice in a Web Speech voice list. Pure, so the
 * "no German voice installed" rule is unit-testable without a browser.
 */
export function findGermanVoice(
  voices: readonly SpeechSynthesisVoice[]
): SpeechSynthesisVoice | null {
  if (!Array.isArray(voices)) return null;
  // Review23 R8: a null voice entry crashed the pronunciation path.
  const usable = voices.filter(
    (v) => v && typeof v === 'object' && typeof v.lang === 'string'
  );
  // R23 R17: lang boundary — 'den'/'deutsch' start with 'de' but are
  // not German voices; padded ' de-DE ' was missed. 'de', 'de-*',
  // 'de_*' and ISO-639-2 'deu' are German.
  const langOf = (v: SpeechSynthesisVoice) => v.lang.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase(); // R23 R36 fullwidth lang
  const isGerman = (v: SpeechSynthesisVoice) => /^(de|deu|ger)([-_]|$)/.test(langOf(v)); // R36 ISO-639-2/B 'ger'
  return (
    usable.find((v) => langOf(v) === 'de-de' || langOf(v) === 'de_de') ||
    usable.find(isGerman) ||
    null
  );
}

/**
 * Team10 real 2026-12-22: textbook dictionary notation in the German
 * field was read aloud verbatim — 'der Hund, -e', 'Haus (Pl. Häuser)',
 * 'auf|stehen', 'gehen / ging / gegangen'. Strip the notation for
 * speech only (the stored/displayed word is untouched); real
 * sentences (with sentence punctuation) pass through unchanged.
 */
export function cleanGermanSpeechText(text: string): string {
  let clean = String(text ?? '').trim();
  if (!clean) return clean;
  // Separable-verb / syllable separators join back into the word.
  clean = clean.replace(/[|·•‧]/g, '');
  const hasNotation = /[/()]|,\s*-/.test(clean);
  const isSentence = /[.!?…]\s*$/.test(clean)
    || (clean.split(/\s+/).length > 4 && !hasNotation);
  if (isSentence) return clean.replace(/\s+/g, ' ');
  // Principal parts: speak the headword, not the whole paradigm.
  clean = clean.split(/\s*[/–—]\s*/)[0].trim();
  // Parenthetical plural/grammar notes are not pronounced.
  clean = clean.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
  // ', -e' / ', die Hunde' plural notation after the headword.
  clean = clean.replace(/,\s*(?:-\S+|(?:der|die|das)(?:\s+\S+)?|[A-ZÄÖÜ]\S*)$/, '').trim();
  return clean.replace(/\s+/g, ' ');
}

export interface WebSpeechVoiceDecision {
  /** True only when a German voice is actually available to speak with. */
  useWebSpeech: boolean;
  voice: SpeechSynthesisVoice | null;
  /** True when voices loaded and none is German — warn about the pack. */
  warnNoGermanVoice: boolean;
}

/**
 * N9-S5: decide the web path for one utterance. Speaking German with no
 * German voice installed reads the words in an English/Arabic voice — wrong
 * pronunciation taught as correct, with no warning. So: German voice
 * present → Web Speech; voices not loaded yet (empty list) → fall through
 * to the /api/tts cloud fallback silently (a German pack may exist and
 * simply not be listed yet); voices loaded with no German voice → cloud
 * fallback + the voice-pack warning.
 */
export function decideWebSpeechVoice(
  voices: readonly SpeechSynthesisVoice[],
  cachedVoice?: SpeechSynthesisVoice | null
): WebSpeechVoiceDecision {
  // R8: only a genuinely German cached voice may speak — a stale
  // non-German cache taught wrong pronunciation with no warning.
  if (
    cachedVoice &&
    typeof cachedVoice.lang === 'string' &&
    /^(de|deu|ger)([-_]|$)/.test(cachedVoice.lang.normalize('NFKC').trim().toLowerCase())
  ) {
    return { useWebSpeech: true, voice: cachedVoice, warnNoGermanVoice: false };
  }
  const voice = findGermanVoice(voices);
  if (voice) return { useWebSpeech: true, voice, warnNoGermanVoice: false };
  // R23 R17: a list of only junk entries means voices have not really
  // loaded — warning 'no German pack' then was a false alarm.
  const usableCount = Array.isArray(voices)
    ? voices.filter((v) => v && typeof v === 'object' && typeof v.lang === 'string' && v.lang.trim()).length
    : 0;
  if (!Array.isArray(voices) || usableCount === 0) {
    return { useWebSpeech: false, voice: null, warnNoGermanVoice: false };
  }
  return { useWebSpeech: false, voice: null, warnNoGermanVoice: true };
}

/**
 * HTML5 Audio Fallback via Backend Proxy (/api/tts) for 100% reliable web pronunciation
 */
const playAudioFallback = (
  cleanText: string,
  rate: number = 0.85,
  generation: number = speechGeneration
): Promise<boolean> => {
  return new Promise((resolve) => {
    if (generation !== speechGeneration) {
      resolve(false);
      return;
    }
    try {
      if (activeAudio) {
        activeAudio.pause();
        activeAudio = null;
      }
      // A previous fallback promise must settle, not hang, when replaced.
      if (activeFallbackResolve) {
        const prevResolve = activeFallbackResolve;
        activeFallbackResolve = null;
        prevResolve(false);
      }
      const ttsUrl = `/api/tts?text=${encodeURIComponent(cleanText)}&lang=de`;
      const audio = new Audio(ttsUrl);
      activeAudio = audio;
      activeFallbackResolve = resolve;
      const settle = (value: boolean) => {
        if (activeAudio === audio) activeAudio = null;
        if (activeFallbackResolve === resolve) activeFallbackResolve = null;
        resolve(value);
      };
      audio.playbackRate = Math.min(Math.max(rate, 0.5), 1.5);
      audio.onended = () => settle(true);
      audio.onerror = () => settle(false);
      audio.play().catch((err) => {
        console.warn('HTML5 Audio fallback play error:', err);
        settle(false);
      });
    } catch {
      resolve(false);
    }
  });
};

/**
 * Immediately stop any active speech to prevent voice overlap
 */
const settleActiveFallback = () => {
  if (activeFallbackResolve) {
    const settleFallback = activeFallbackResolve;
    activeFallbackResolve = null;
    settleFallback(false);
  }
};

/** Stop every speech engine without touching the generation token. */
const stopSpeechEngines = async () => {
  if (typeof window === 'undefined') return;

  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudio = null;
  }

  // Stop native Capacitor TTS if active
  try {
    await TextToSpeech.stop();
  } catch {
    // ignore
  }

  // Stop Web Speech API if active
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
};

export const stopGermanSpeech = async () => {
  // S8-156: invalidate any in-flight utterance and settle its fallback
  // promise (pause() fires neither onended nor onerror, so it hung).
  speechGeneration += 1;
  settleActiveFallback();
  await stopSpeechEngines();
};

/**
 * Review 17 #45: claim a generation SYNCHRONOUSLY before awaiting the
 * engine stop. The old flow awaited stopGermanSpeech() first and only
 * then read speechGeneration, so a stop (or a newer utterance) issued
 * during that await was adopted as its own generation and the stale
 * word still spoke — over the new word, or after the game closed.
 * Returns the claimed generation, or -1 when superseded while stopping.
 */
const claimSpeechGeneration = async (): Promise<number> => {
  speechGeneration += 1;
  const generation = speechGeneration;
  settleActiveFallback();
  await stopSpeechEngines();
  return generation === speechGeneration ? generation : -1;
};

/**
 * Primary function to pronounce German text automatically across all platforms (Native APK, Web, Vercel).
 */
export const speakGermanText = async (text: string, rate: number = 0.85) => {
  if (!text || typeof window === 'undefined') return;

  const cleanText = cleanGermanSpeechText(text);
  if (!cleanText) return;

  // Prevent overlapping speech (generation claimed before the await)
  const generation = await claimSpeechGeneration();
  if (generation < 0) return;

  const isCapacitorNative =
    (window as any).Capacitor?.isNativePlatform?.() ||
    window.location.protocol === 'capacitor:' ||
    window.location.protocol === 'file:';

  // 1. Native Android/iOS Offline TTS via Capacitor TextToSpeech Plugin
  if (isCapacitorNative) {
    try {
      await TextToSpeech.speak({
        text: cleanText,
        lang: 'de-DE',
        rate: Math.min(Math.max(rate, 0.4), 1.5),
        pitch: 1.0,
        volume: 1.0,
        category: 'ambient',
      });
      return;
    } catch (err: any) {
      if (generation !== speechGeneration) return; // superseded/stopped
      console.warn('Native Capacitor TextToSpeech failed, attempting Web speech:', err);
    }
  }
  if (generation !== speechGeneration) return;

  // 2. Web Speech API (for modern Web browsers)
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.resume();

      // N9-S5: never read German in a non-German voice. If no German voice
      // is available, fall through to the /api/tts HTML5 fallback below
      // (correct pronunciation) and warn about the missing voice pack.
      const decision = decideWebSpeechVoice(
        window.speechSynthesis.getVoices(),
        cachedGermanVoice
      );
      if (decision.warnNoGermanVoice) {
        showTtsMissingWarning();
      }
      if (!decision.useWebSpeech) {
        // Skip Web Speech entirely — the fallback after this block speaks.
      } else {
        if (decision.voice) {
          cachedGermanVoice = decision.voice;
        }

        const utterance = new SpeechSynthesisUtterance(cleanText);
        utterance.lang = 'de-DE';
        utterance.rate = Math.min(Math.max(rate, 0.4), 1.5);
        utterance.volume = 1.0;
        if (decision.voice) {
          utterance.voice = decision.voice;
        }
        // N9-S5: a failed utterance used to fail silently — fall back to
        // cloud audio instead of leaving the child with nothing.
        utterance.onerror = () => {
          if (generation !== speechGeneration) return;
          playAudioFallback(cleanText, rate, generation).then((ok) => {
            if (!ok && generation === speechGeneration) showTtsMissingWarning();
          });
        };
        window.speechSynthesis.speak(utterance);
        return;
      }
    } catch (err) {
      console.warn('Web SpeechSynthesis invocation failed, falling back to HTML5 Audio:', err);
    }
  }

  // 3. Robust HTML5 Cloud Audio Fallback (Vercel & Mobile Web)
  if (generation !== speechGeneration) return;
  const fallbackSuccess = await playAudioFallback(cleanText, rate, generation);
  if (!fallbackSuccess && generation === speechGeneration) {
    showTtsMissingWarning();
  }
};

/**
 * Pronounces German text and returns a Promise that resolves when speaking completes.
 */
export const speakGermanTextAndWait = (text: string, rate: number = 0.85): Promise<void> => {
  return new Promise(async (resolve) => {
    if (!text || typeof window === 'undefined') {
      resolve();
      return;
    }

    const cleanText = cleanGermanSpeechText(text);
    if (!cleanText) {
      resolve();
      return;
    }

    let isDone = false;
    const finish = () => {
      if (!isDone) {
        isDone = true;
        resolve();
      }
    };

    const timeoutMs = Math.min(Math.max(cleanText.length * 130 + 600, 2000), 6500);
    const safetyTimer = setTimeout(() => {
      finish();
    }, timeoutMs);

    const generation = await claimSpeechGeneration();
    if (generation < 0) {
      clearTimeout(safetyTimer);
      finish();
      return;
    }

    const isCapacitorNative =
      (window as any).Capacitor?.isNativePlatform?.() ||
      window.location.protocol === 'capacitor:' ||
      window.location.protocol === 'file:';

    // 1. Native Capacitor TTS
    if (isCapacitorNative) {
      try {
        await TextToSpeech.speak({
          text: cleanText,
          lang: 'de-DE',
          rate: Math.min(Math.max(rate, 0.4), 1.5),
          pitch: 1.0,
          volume: 1.0,
          category: 'ambient',
        });
        clearTimeout(safetyTimer);
        finish();
        return;
      } catch (err: any) {
        if (generation !== speechGeneration) {
          clearTimeout(safetyTimer);
          finish();
          return;
        }
        console.warn('Native Capacitor TextToSpeech attempt failed, trying Web Speech API:', err);
      }
    }
    if (generation !== speechGeneration) {
      clearTimeout(safetyTimer);
      finish();
      return;
    }

    // 2. Web Speech API
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.resume();
        // N9-S5: same rule as speakGermanText — no German voice means no
        // Web Speech at all; fall through to the /api/tts fallback below.
        const decision = decideWebSpeechVoice(
          window.speechSynthesis.getVoices(),
          cachedGermanVoice
        );
        if (decision.warnNoGermanVoice) {
          showTtsMissingWarning();
        }
        if (!decision.useWebSpeech) {
          // Fall through to the HTML5 Audio Fallback (section 3).
        } else {
          if (decision.voice) {
            cachedGermanVoice = decision.voice;
          }

          const utterance = new SpeechSynthesisUtterance(cleanText);
          utterance.lang = 'de-DE';
          utterance.rate = Math.min(Math.max(rate, 0.4), 1.5);
          utterance.volume = 1.0;
          if (decision.voice) {
            utterance.voice = decision.voice;
          }

          utterance.onend = () => {
            clearTimeout(safetyTimer);
            finish();
          };

          utterance.onerror = () => {
            clearTimeout(safetyTimer);
            // S8-156: a cancelled utterance errors too — if this generation
            // was stopped/superseded, never restart via the fallback.
            if (generation !== speechGeneration) {
              finish();
              return;
            }
            playAudioFallback(cleanText, rate, generation).then(() => finish());
          };

          window.speechSynthesis.speak(utterance);
          return;
        }
      } catch (err) {
        console.warn('Web SpeechSynthesis invocation failed:', err);
      }
    }

    // 3. HTML5 Audio Fallback
    await playAudioFallback(cleanText, rate, generation);
    clearTimeout(safetyTimer);
    finish();
  });
};

/**
 * Helper function to pronounce German text at a slower speed (0.6x)
 */
export const speakGermanTextSlow = (text: string) => {
  speakGermanText(text, 0.6);
};

let lastToastTime = 0;
const showTtsMissingWarning = async () => {
  const now = Date.now();
  if (now - lastToastTime < 5000) return;
  lastToastTime = now;

  try {
    await Toast.show({
      text: 'مطلوب تفعيل حزمة الصوت الألماني في إعدادات Android (Text-to-Speech Settings)',
      duration: 'long',
      position: 'bottom',
    });
  } catch {
    console.warn('German TTS voice pack not found on device.');
  }
};
