/**
 * Boody wake phrase + spoken morning briefing (2026-12-21, Team 6).
 *
 * Licence audit conclusion (full table in
 * ~/workspace/review/wake-word-briefing-20261221.md): there is NO
 * ready-made on-device wake-word engine that is clean for Abdo's
 * paid-lesson use AND speaks Arabic today —
 *  - Porcupine: custom words are a paid commercial licence.
 *  - openWakeWord / microWakeWord: code is Apache-2.0, but the
 *    shipped models and the standard training negatives are
 *    CC BY-NC-SA / mixed-licence "personal, non-commercial only".
 *  - sherpa-onnx KWS: Apache-2.0 runtime, but its pretrained keyword
 *    models are English/Chinese only (no Arabic acoustic model).
 *  - Vosk Arabic: Apache-2.0, but the Arabic model is 318 MB —
 *    far too heavy to listen with all day.
 * So this module ships only the parts that are licence-clean and
 * safe with zero new dependencies, all our own code:
 *
 *  1. Spoken morning briefing: composes the EXISTING proactive
 *     briefing lines (lessons / due money / homework / todos) plus
 *     next prayer + weather, and speaks them with the EXISTING
 *     device TTS (boodyVoice.speakBoodyText). Automatic speaking
 *     obeys Abdo's standing 06:30–21:30 Cairo rule and speaks at
 *     most once per day; a manual tap always speaks.
 *  2. Energy VAD gate for "listening while the app is open": a tiny
 *     adaptive-RMS voice-activity detector segments speech so the
 *     caller only sends actual speech segments (never silence) to
 *     the existing Groq Whisper proxy, then matchWakePhrase()
 *     checks the transcript for «يا بودي» locally. Nothing here
 *     opens the microphone, runs in the background, or uploads
 *     anything by itself — the caller owns the mic, must be an
 *     explicit opt-in while the app is open, and must show that
 *     listening is on. True always-on wake word (app closed /
 *     screen off) needs a native microphone foreground service in
 *     a new APK plus a custom-trained model — see the report.
 */
import { speakBoodyText } from './boodyVoice';
import { cairoMinutesOfDay, cairoDateStr } from './worship/prayerTimes';

// ------------------------------------------------------------ briefing
export interface BriefingPrayer {
  labelAr: string;
  /** Whole minutes until the prayer (NextPrayer.minutesUntil). */
  minutesUntil: number;
  isTomorrow?: boolean;
}
export interface BriefingWeather {
  labelAr: string;
  temperature: number;
  todayMax?: number | null;
  todayMin?: number | null;
}
export interface SpokenBriefingInput {
  /** Lines from the existing proactiveBriefing(snapshot) — passed in
   *  by the caller so this module never duplicates its counting. */
  lines?: string[];
  nextPrayer?: BriefingPrayer | null;
  weather?: BriefingWeather | null;
  now?: Date;
  /** Cap spoken briefing lines (default 6, same as proactiveBriefing). */
  maxLines?: number;
}

const finite = (v: unknown): v is number =>
  typeof v === 'number' && Number.isFinite(v);

function prayerLine(p: BriefingPrayer | null | undefined): string | null {
  if (!p || !p.labelAr || !finite(p.minutesUntil) || p.minutesUntil < 0) return null;
  const mins = Math.round(p.minutesUntil);
  const minsAr = (n: number) =>
    n === 1 ? 'دقيقة' : n === 2 ? 'دقيقتين' : n <= 10 ? `${n} دقائق` : `${n} دقيقة`;
  const hoursAr = (n: number) =>
    n === 1 ? 'ساعة' : n === 2 ? 'ساعتين' : n <= 10 ? `${n} ساعات` : `${n} ساعة`;
  const when =
    mins < 1
      ? 'دلوقتي'
      : mins < 60
        ? `بعد ${minsAr(mins)}`
        : `بعد ${hoursAr(Math.floor(mins / 60))}${mins % 60 ? ` و${minsAr(mins % 60)}` : ''}`;
  return `الصلاة الجاية ${p.labelAr}${p.isTomorrow ? ' بكرة' : ''} ${when}.`;
}

function weatherLine(w: BriefingWeather | null | undefined): string | null {
  if (!w || !w.labelAr || !finite(w.temperature)) return null;
  const range =
    finite(w.todayMax) && finite(w.todayMin)
      ? `، العظمى ${Math.round(w.todayMax)} والصغرى ${Math.round(w.todayMin)}`
      : '';
  return `الجو ${w.labelAr} والحرارة ${Math.round(w.temperature)}${range}.`;
}

/** Compose the spoken briefing text. Pure; never invents numbers —
 *  every figure comes from the caller's snapshot/prayer/weather. */
export function composeSpokenBriefing(input: SpokenBriefingInput = {}): string {
  const now = input.now ?? new Date();
  const hour = Math.floor(cairoMinutesOfDay(now) / 60);
  const greeting =
    hour < 12 ? 'صباح الخير يا بودي.' : hour < 18 ? 'نهارك سعيد يا بودي.' : 'مساء الخير يا بودي.';
  const rawLines = input.lines ?? [];
  const max = Math.max(0, Math.min(10, input.maxLines ?? 6));
  const lines = rawLines
    .map((l) => String(l || '').trim())
    .filter(Boolean)
    .slice(0, max)
    .map((l) => (/[.!؟…]$/.test(l) ? l : `${l}.`));
  const parts = [greeting, weatherLine(input.weather), prayerLine(input.nextPrayer), ...lines]
    .filter((p): p is string => Boolean(p));
  if (!lines.length) parts.push('مفيش حاجة مستعجلة عندك دلوقتي.');
  return parts.join(' ');
}

export interface BriefingSpeakDecision {
  speak: boolean;
  reason: 'manual' | 'auto' | 'quiet-time' | 'already-today';
  /** Cairo day key to persist when speak is true. */
  day: string;
}

/** Automatic briefing: once per Cairo day, only 06:30–21:30.
 *  Manual (Abdo tapped the button) always speaks. */
export function briefingSpeakDecision(opts: {
  now?: Date;
  lastSpokenDay?: string | null;
  manual?: boolean;
} = {}): BriefingSpeakDecision {
  const now = opts.now ?? new Date();
  const day = cairoDateStr(now);
  if (opts.manual) return { speak: true, reason: 'manual', day };
  // Fail closed like isBoodyQuietTime: an invalid clock made
  // cairoMinutesOfDay NaN, both comparisons false, and the auto
  // briefing spoke at any hour (team 19).
  if (!Number.isFinite(now.getTime())) return { speak: false, reason: 'quiet-time', day };
  // Same standing rule as aiAssistant.isBoodyQuietTime (06:30–21:30
  // Cairo), computed from prayerTimes' Cairo clock to avoid coupling
  // this leaf module to the whole assistant core.
  const mins = cairoMinutesOfDay(now);
  if (!Number.isFinite(mins) || mins < 390 || mins >= 1290) return { speak: false, reason: 'quiet-time', day };
  if (opts.lastSpokenDay === day) return { speak: false, reason: 'already-today', day };
  return { speak: true, reason: 'auto', day };
}

/** Compose + speak via the existing device TTS. Returns the decision
 *  and text so the caller can persist `day` ONLY when actually spoken
 *  (speakBoodyText false = no device voice; do not mark the day). */
export function speakMorningBriefing(
  input: SpokenBriefingInput & { lastSpokenDay?: string | null; manual?: boolean } = {},
  speak: (text: string) => boolean = speakBoodyText,
): { decision: BriefingSpeakDecision; text: string; spoken: boolean } {
  const decision = briefingSpeakDecision(input);
  const text = composeSpokenBriefing(input);
  if (!decision.speak) return { decision, text, spoken: false };
  return { decision, text, spoken: speak(text) };
}

// ------------------------------------------------------- wake phrase
/** Normalise Arabic for wake-phrase matching: strip diacritics and
 *  tatweel, unify alef/ya/ta-marbuta forms Whisper commonly varies. */
export function normalizeWakeText(text: string): string {
  return String(text || '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآا]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[ؤئ]/g, 'ء')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface WakeMatch {
  matched: boolean;
  /** What Abdo said after «يا بودي» ('' when only the wake phrase). */
  command: string;
}

/** Does this transcript start with (or contain at the start) the wake
 *  phrase «يا بودي»? Only a leading match counts — «قول لبودي…» or a
 *  student named Boody mid-sentence must not wake the assistant. */
export function matchWakePhrase(transcript: string): WakeMatch {
  const norm = normalizeWakeText(transcript);
  // «يا بودي» (+ optional command), a bare «بودي» alone, or hey boody.
  // A leading bare «بودي قال…» is talking ABOUT Boody, not TO him.
  const m =
    norm.match(/^(يا\s*بودي|بودي|hey\s+boody)(?:\s+(.*))?$/u);
  if (!m || (m[1] === 'بودي' && m[2])) return { matched: false, command: '' };
  // Return the command from the ORIGINAL transcript (ة/همزات intact
  // for student-name matching downstream), dropping the wake words.
  const wakeWords = m[1].split(/\s+/).length;
  const originalWords = String(transcript || '').trim().split(/\s+/).filter(Boolean);
  const command = originalWords
    .slice(wakeWords)
    .join(' ')
    // «يا بودي يا بودي الغي…» — repeated wake phrase is not command.
    .replace(/^(?:يا\s+بودي[،,.]?\s+)+/u, '')
    .replace(/^[،,.؟!…:؛-]+\s*/, '')
    .trim();
  return { matched: true, command };
}

// ------------------------------------------------------------ VAD gate
export type VadEvent =
  | { type: 'speech-start'; atMs: number }
  | { type: 'speech-end'; atMs: number; durationMs: number };

export interface EnergyVadOptions {
  /** RMS above noiseFloor * factor counts as speech (default 3). */
  thresholdFactor?: number;
  /** Absolute RMS floor so a silent room never self-triggers. */
  minRms?: number;
  /** Silence needed to close a segment (default 700 ms). */
  hangoverMs?: number;
  /** Segments shorter than this are clicks/noise (default 250 ms). */
  minSpeechMs?: number;
  /** Hard cap: close + report even mid-speech (default 15 s) so a
   *  forgotten open mic cannot buffer/upload forever. */
  maxSpeechMs?: number;
}

/**
 * Adaptive energy VAD. Feed mono Float32 frames (-1..1) with their
 * timestamps; it emits speech-start / speech-end so the caller can
 * record ONLY speech segments. The caller MUST keep a ~500 ms
 * pre-roll ring buffer: speech-start fires after 3 voiced frames,
 * so recording from the event alone would clip «يا» off «يا بودي».
 * The noise floor adapts only while
 * silent, so a loud room raises the bar instead of false-triggering,
 * and speech itself never raises its own threshold.
 */
export class EnergyVad {
  private noiseFloor = 0.002;
  private speaking = false;
  private speechStartMs = 0;
  private lastVoiceMs = 0;
  private pendingVoiced = 0;
  private pendingStartMs = 0;
  private segMinRms = Infinity;
  private segMaxRms = 0;
  private readonly factor: number;
  private readonly minRms: number;
  private readonly hangoverMs: number;
  private readonly minSpeechMs: number;
  private readonly maxSpeechMs: number;

  constructor(opts: EnergyVadOptions = {}) {
    this.factor = opts.thresholdFactor ?? 3;
    this.minRms = opts.minRms ?? 0.01;
    this.hangoverMs = opts.hangoverMs ?? 700;
    this.minSpeechMs = opts.minSpeechMs ?? 250;
    this.maxSpeechMs = opts.maxSpeechMs ?? 15_000;
  }

  get isSpeaking(): boolean {
    return this.speaking;
  }

  reset(): void {
    this.speaking = false;
    this.pendingVoiced = 0;
    this.segMinRms = Infinity;
    this.segMaxRms = 0;
    this.noiseFloor = 0.002;
  }

  push(frame: Float32Array, nowMs: number): VadEvent[] {
    if (!frame?.length || !Number.isFinite(nowMs)) return [];
    if (this.speaking && nowMs < this.speechStartMs) return []; // clock went backwards
    let sum = 0;
    for (let i = 0; i < frame.length; i++) {
      const v = frame[i];
      if (Number.isFinite(v)) sum += v * v;
    }
    const rms = Math.sqrt(sum / frame.length);
    const threshold = Math.max(this.minRms, this.noiseFloor * this.factor);
    const voiced = rms >= threshold;
    const events: VadEvent[] = [];

    if (!this.speaking) {
      if (voiced) {
        // Require 3 consecutive voiced frames: a click/door slam is
        // one frame, speech is not. Segment start = first frame.
        if (this.pendingVoiced === 0) this.pendingStartMs = nowMs;
        this.pendingVoiced++;
        if (this.pendingVoiced >= 3) {
          this.speaking = true;
          this.speechStartMs = this.pendingStartMs;
          this.lastVoiceMs = nowMs;
          this.segMinRms = rms;
          this.segMaxRms = rms;
          this.pendingVoiced = 0;
          events.push({ type: 'speech-start', atMs: this.speechStartMs });
        }
      } else {
        this.pendingVoiced = 0;
        // Adapt slowly toward ambient level (never below the seed).
        this.noiseFloor = Math.max(0.0005, this.noiseFloor * 0.95 + rms * 0.05);
      }
      return events;
    }

    if (voiced) {
      this.lastVoiceMs = nowMs;
      this.segMinRms = Math.min(this.segMinRms, rms);
      this.segMaxRms = Math.max(this.segMaxRms, rms);
    }
    const durationMs = this.lastVoiceMs - this.speechStartMs;
    const silenceMs = nowMs - this.lastVoiceMs;
    const hitCap = nowMs - this.speechStartMs >= this.maxSpeechMs;
    if (hitCap || silenceMs >= this.hangoverMs) {
      this.speaking = false;
      // Constant-level sound that ran to the cap is a fan/TV, not
      // speech (speech dynamics vary): raise the floor above it so
      // it cannot re-trigger segment after segment.
      if (hitCap && this.segMinRms > 0 && this.segMaxRms / this.segMinRms < 1.5) {
        this.noiseFloor = Math.max(this.noiseFloor, this.segMaxRms * 0.6);
      }
      // Too-short blips are dropped silently: no segment to upload.
      if (durationMs >= this.minSpeechMs) {
        events.push({ type: 'speech-end', atMs: nowMs, durationMs });
      }
    }
    return events;
  }
}
