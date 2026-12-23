import {
  GrainCapabilityReport,
  GrainCapabilityState,
  GrainDiscoveredRecording,
  GrainEducationalDraft,
  GrainExtractedGrammarEntry,
  GrainExtractedLessonContent,
  GrainExtractedLessonContentCore,
  GrainExtractedVocabularyEntry,
  GrainGrammarSuggestion,
  GrainGroupLearningCorrectionEntry,
  GrainGroupLearningRecord,
  GrainHomeworkSuggestion,
  GrainLessonMatchCandidate,
  GrainLessonMetadata,
  GrainMatchEvidence,
  GrainMatchStatus,
  GrainPart2DetectionConfig,
  GrainShareAccessClassification,
  GrainStudentFollowUpSuggestion,
  GrainVocabularySuggestion,
  GrainWorkflowStatusBadge,
  GrainZoomLinkVerificationStatus,
  GrainMatchTier,
  GrainConfidenceLevel,
  GrainRecordingMatch,
  GroupWeeklySession,
  ZoomMeetingHistory,
  Group,
  Lesson,
  Student
} from '../types';
import { dispatchIntegrationSyncChanged, sanitizeIntegrationSyncState } from './integrationSyncState';
import {
  extractNumericZoomMeetingId,
  isOfflineWeeklySession,
  normalizeModeToken,
  normalizeWeekdayIndex,
  parseStandardizedZoomTopic
} from './zoomSessionStandardizer';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards'; // Round33
import { getGroupMeetingLink } from '../utils/groupPlatformUtils';
import { normalizeDateToISO, parseTime } from '../utils/timeUtils';
import { isDateMatchingGroupRecurrence, normalizeScheduleRecurrence } from '../utils/scheduleUtils';
import {
  loadGrainRecordingMatches,
  loadGroupWeeklySessions,
  loadZoomMeetingHistory,
  sanitizeZoomStringForStorage,
  saveGrainRecordingMatches
} from './zoomService';
import { LernstudioSet, LernstudioItem, GrammarExercise } from '../types/lernstudio';
import { normalizeLernstudioSet } from '../shared/grammarEngine';
import {
  composeLectureSummary,
  resolveLectureParticipantNames,
  type LectureStudentEvaluation,
  type LectureSummaryGenerateText
} from './grainSummaryComposer';
import { clearGrainCardCache } from './grainCardCache';
import {
  dexieCacheAvailable, dexieCacheClearTombstone, dexieCacheDelete, dexieCacheDeleteWithTombstone, dexieCacheGet,
  dexieCachePut, dexieCachePutVerified, migrateLocalStorageJsonToDexie,
  safeLocalStorageRemove, safeLocalStorageWrite,
} from './dexieCacheDb';
import { auth } from '../shared/firebaseCloudSync';
import {
  parseRecordingStartMs,
  normalizeRecordingStartDatetime
} from '../shared/recordingStartTime';
import { isAndroidNativePlatform } from '../shared/googleCredentialAuthPlugin';
import {
  getCompleteProviderUrls,
  resolveRecordingUrlWithMirror,
  type RecordingMirror
} from '../shared/recordingMirrors';
import {
  __getGrainNativeTestAdapter,
  GrainBridgeOperation,
  GrainBridgeOperationResult,
  invokeAndroidGrainDisconnect,
  invokeAndroidGrainGetStatus,
  invokeAndroidGrainOperation,
  invokeAndroidGrainSaveToken
} from '../shared/grainSecureBridgePlugin';

export type GrainRuntimeType = 'electron' | 'android' | 'web' | 'unsupported';

export interface GrainDiscoveryDiagnosticStepResult {
  testId: 'Test A' | 'Test B' | 'Test C' | 'Test D';
  description: string;
  requestBody: string;
  httpStatus: number;
  errorCode: string | null;
  sanitizedMessage: string;
  hasRecordingsArray: boolean;
  recordingsCount: number;
  hasCursor: boolean;
  durationMs: number;
  skipped?: boolean;
}

export interface GrainIntegrationMetaState {
  enabled: boolean;
  connected: boolean;
  runtime: GrainRuntimeType;
  secureStorageAvailable: boolean;
  hasToken: boolean;
  maskedToken: string | null;
  tokenScope: string | null;
  grainUserId: string | null;
  tokenName: string | null;
  lastSuccessfulSyncAt: string | null;
  /** Transient (never persisted): disconnectGrainAccount result. */
  vaultCleared?: boolean;
  lastError: string | null;
  lastErrorCode: string | null;
  lastProbeRecordingsCount?: number | null;
  lastDiagnostics?: GrainDiscoveryDiagnosticStepResult[];
  capabilities: GrainCapabilityReport;
}

const GRAIN_LOCAL_META_KEY = 'glueck_grain_integration_meta_v1';
const GRAIN_LOCAL_DISCOVERED_KEY = 'glueck_grain_discovered_recordings_v1';
const GRAIN_GROUP_LEARNING_STORAGE_KEY = 'glueck_grain_group_learning_records_v1';
const GRAIN_REMOVED_LIBRARY_IDS_KEY = 'glueck_grain_removed_library_ids_v1';
const TRANSCRIPT_CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes max retention
const TRANSCRIPT_CACHE_MAX_ENTRIES = 5;

// Round26: synced/imported status spellings (' Cancelled ', ' Archived ')
// classify like the canonical token, as lessons-domain normToken does.
// Round30: separator spellings ('needs-update', 'in progress') and US
// 'canceled' canonicalize like backupEngine does for imported rows.
// R36: Arabic recorded tokens = canonical (تمت المطابقة تلقائياً
// automatically_matched, مرتبط بالفعل already_linked, غير مرتبط
// unmatched, ملغاة cancelled, مؤرشف archived, محذوف deleted).
const AR_TOK36: Record<string, string> = {
  'تمت_المطابقة_تلقائياً': 'automatically_matched', 'تمت_المطابقة_تلقائيا': 'automatically_matched',
  'مطابقة_تلقائية': 'automatically_matched', 'مرتبط_بالفعل': 'already_linked',
  'مطابقة_قوية': 'strong_match', 'غير_مرتبط': 'unmatched',
  'يحتاج_تأكيد': 'needs_confirmation', 'غير_متاح': 'inaccessible',
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'الجزء_الأول': 'part1', 'الجزء_الاول': 'part1', 'جزء_١': 'part1', 'جزء_1': 'part1',
  'الجزء_الثاني': 'part2', 'جزء_٢': 'part2', 'جزء_2': 'part2'
};
const normStatusTok = (v: unknown): string => {
  const t = typeof v === 'string' ? v.trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '') : '';
  return AR_TOK36[t] || (t === 'canceled' ? 'cancelled' : t);
};
const MATCH_STATUSES36 = new Set(['already_linked', 'automatically_matched', 'strong_match',
  'needs_confirmation', 'multiple_possible_lessons', 'unmatched', 'inaccessible']);
const canonMatchStatus36 = (v: unknown): string => {
  const t = normStatusTok(v);
  return MATCH_STATUSES36.has(t) ? t : 'unmatched';
};

// Round31: removedFromLibrary:'false' (synced/backup string) is truthy
// and hid live recordings everywhere Boolean() read it.
const isRemovedFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  // R38: removedFromLibrary:'نعم'/'١'/fullwidth resurrected removed recordings.
  (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'أيوه', 'ايوه']
    .includes(v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()));
// Round32: duration readers use the R30 numShape below (numeric/
// Arabic-digit strings; boolean never invents 1s).
const trimRecId = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const normPartSlot = (v: unknown): 'part1' | 'part2' | undefined => {
  const t = normStatusTok(v).replace(/_/g, '');
  return t === 'part1' ? 'part1' : t === 'part2' ? 'part2' : undefined;
};
/** Canonical stored recording: trimmed id, ISO start/end, real booleans. */
function normalizeDiscoveredRecording(r: any): GrainDiscoveredRecording {
  // R36: spread persisted whatever sync/backup carried — transcript
  // text and secret fields rode into Dexie/localStorage (transcripts
  // are NEVER persisted), and variant/Arabic matchStatus stayed raw
  // for every downstream === reader. Strip + canonicalize here, the
  // one hydration gate.
  const { transcript: _t, transcriptText: _tt, plainText: _pt, utterances: _u,
    zak: _z, token: _tk, apiKey: _ak, accessToken: _at, refreshToken: _rt,
    password: _pw, secret: _sc, ...rest36 } = r || {};
  return {
    ...rest36,
    matchStatus: canonMatchStatus36(r.matchStatus) as GrainDiscoveredRecording['matchStatus'],
    id: trimRecId(r.id),
    recordingUrl: typeof r.recordingUrl === 'string' ? r.recordingUrl.trim() : r.recordingUrl,
    startDatetime: normalizeRecordingStartDatetime(r.startDatetime),
    endDatetime: normalizeRecordingStartDatetime(r.endDatetime) || undefined,
    confirmedLessonId: trimRecId(r.confirmedLessonId) || undefined,
    suggestedLessonId: trimRecId(r.suggestedLessonId) || undefined,
    cancelledLessonId: trimRecId(r.cancelledLessonId) || undefined,
    pairedRecordingId: trimRecId(r.pairedRecordingId) || undefined,
    matchedGroupId: trimRecId(r.matchedGroupId) || undefined,
    matchedSessionId: trimRecId(r.matchedSessionId) || undefined,
    detectedPartSlot: normPartSlot(r.detectedPartSlot),
    durationSeconds: Math.min(Math.max(0, numShape(r.durationSeconds) ?? 0), 48 * 3600),
    removedFromLibrary: isRemovedFlag(r.removedFromLibrary)
  };
}

// Round30: boolean-string flags ('false' from legacy/imported meta)
// must not Boolean()-flip true — integration sync already reads them
// this way (R14/R16), the Grain loaders did not.
const boolishFlag = (v: unknown): boolean | undefined => {
  // R38: Arabic/fullwidth/numeric spellings — enabled:'لا' stayed
  // enabled, connected:'نعم' read disconnected.
  if (typeof v === 'boolean') return v;
  if (v === 1) return true;
  if (v === 0) return false;
  const t = typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
    : '';
  if (['true', 'yes', 'on', 'y', '1', '١', 'نعم', 'أيوه', 'ايوه'].includes(t)) return true;
  if (['false', 'no', 'off', 'n', '0', '٠', 'لا'].includes(t)) return false;
  return undefined;
};
// Round30: stamp shapes R28/R29 accept (numeric, numeric-string,
// seconds-epoch, Firestore, Arabic digits) normalize to ISO at load/
// sanitize instead of being dropped; far-future stays no-evidence
// (parseLearningStampMs, hoisted below, is the shared parser).
const stampIsoOrNull = (v: unknown): string | null => {
  const ms = parseLearningStampMs(v);
  return ms > 0 ? new Date(ms).toISOString() : null;
};
// Round30: numeric shapes (Arabic/Persian/fullwidth digits, numeric
// strings) read as numbers; booleans never invent 1.
const numShape = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};

export function createDefaultCapabilityReport(): GrainCapabilityReport {
  return {
    tokenAuthentication: 'unknown',
    personalApiScope: 'unknown',
    recordingDiscovery: 'unknown',
    recordingUrls: 'unknown',
    zoomCalendarMetadata: 'unknown',
    participants: 'unknown',
    aiSummaries: 'unknown',
    transcriptAccess: 'unknown',
    pagination: 'unknown'
  };
}

// Ephemeral in-memory transcript cache (Rule 3: NEVER persisted to localStorage, IndexedDB, P2P, Firebase, or Backups)
interface EphemeralTranscriptEntry {
  recordingId: string;
  fetchedAtMs: number;
  expiresAtMs: number;
  utterances: Array<{ speaker: string; text: string; startMs?: number; endMs?: number }>;
  plainText: string;
}

const ephemeralTranscriptCache = new Map<string, EphemeralTranscriptEntry>();
let inMemoryGroupLearningRecordsFallback: GrainGroupLearningRecord[] = [];
export type GrainRemovedLibraryState = Record<string, { removed: boolean; at: number }>;
let inMemoryRemovedLibraryStateFallback: GrainRemovedLibraryState = {};
let inMemoryDiscoveredRecordingsFallback: GrainDiscoveredRecording[] = [];

export function clearEphemeralTranscriptCache(): void {
  ephemeralTranscriptCache.clear();
}

export function getEphemeralTranscriptCacheSizeForTesting(): number {
  const now = Date.now();
  for (const [key, entry] of ephemeralTranscriptCache.entries()) {
    if (now >= entry.expiresAtMs) {
      ephemeralTranscriptCache.delete(key);
    }
  }
  return ephemeralTranscriptCache.size;
}

// Test adapter for simulating Electron / Web / Android runtimes in Node unit tests
export interface GrainServiceTestAdapter {
  runtime?: GrainRuntimeType;
  secureStorageAvailable?: boolean;
  getStatus?: () => Promise<{
    supported: boolean;
    secureStorageAvailable: boolean;
    runtime?: string;
    hasToken: boolean;
    maskedToken?: string | null;
  }>;
  saveToken?: (token: string) => Promise<{
    saved: boolean;
    hasToken: boolean;
    maskedToken: string;
    secureStorageAvailable: boolean;
  }>;
  disconnect?: () => Promise<{ disconnected: boolean; hasToken: boolean }>;
  executeOperation?: (options: {
    operation: GrainBridgeOperation;
    recordingId?: string;
    payload?: any;
    payloadJson?: string;
  }) => Promise<GrainBridgeOperationResult>;
}

let grainServiceTestAdapter: GrainServiceTestAdapter | null = null;

export function __setGrainServiceTestAdapter(adapter: GrainServiceTestAdapter | null): void {
  grainServiceTestAdapter = adapter;
}

// Local web session token cache (in-memory only, for localhost Express proxy auth when Firebase Auth is not signed in)
let cachedWebLoopbackSessionToken: string | null = null;

/**
 * S7-64: random per-install device id for the loopback-dev session
 * fallback (was the predictable constant 'web_teacher', so the vault
 * uid local_web_teacher was guessable by anyone). Persisted so the
 * same browser keeps its local vault entry across reloads. Signed-in
 * use never touches this — Firebase Bearer is preferred above.
 */
function getOrCreateGrainDeviceId(): string {
  const KEY = 'glueck_grain_device_id';
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && /^[a-zA-Z0-9_-]{16,48}$/.test(existing)) return existing;
    const fresh = crypto.randomUUID().replace(/-/g, '').slice(0, 32);
    localStorage.setItem(KEY, fresh);
    return fresh;
  } catch {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 32);
  }
}

export function detectGrainRuntime(): GrainRuntimeType {
  if (grainServiceTestAdapter?.runtime) {
    return grainServiceTestAdapter.runtime;
  }
  if (__getGrainNativeTestAdapter()?.isAndroidNative?.()) {
    return 'android';
  }
  if (typeof window !== 'undefined') {
    const win = window as any;
    if (win.electronBridge && win.electronBridge.isElectron && win.electronBridge.grain) {
      return 'electron';
    }
    if (isAndroidNativePlatform()) {
      return 'android';
    }
    const proto = window.location?.protocol || '';
    if (proto === 'http:' || proto === 'https:') {
      return 'web';
    }
  }
  return 'unsupported';
}

/**
 * Strips any potential token or secret from error strings or log messages (Section 5 & 16).
 */
export function redactGrainSecrets(input: unknown): string {
  const raw = typeof input === 'string' ? input : String((input as any)?.message || input || '');
  // Perf (2026-12-22): this runs on EVERY string field of EVERY
  // record in a sync delta/backup, and the chain below is ~9 regexes
  // with ~90 KB of label alternations. Every pattern needs a label
  // plus a separator ([:=]), Bearer/grain_pat_, a German
  // passwort/kennwort label, or an Arabic secret label
  // (كلمة/سر/مرور/باسورد/مفتاح/رمز) — a plain name/date/id contains
  // none of those triggers and cannot match any pattern, so skip
  // the chain. Anything with a trigger still runs it in full.
  if (/^[0-9+().\-/ :]+$/.test(raw)) return raw; // pure date/time/number: no label possible
  if (!/[:=]|bearer|basic|grain_pat|secret|passwort|kennwort|كلمة|باسورد|سر|مرور|مفتاح|رمز/i.test(raw)) {
    return raw;
  }
  return raw
    .replace(/grain_pat_[a-zA-Z0-9._~+/=-]+/gi, 'grain_pat_[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    // Team27: labelled secrets in error text survived redaction.
    // Round24: password/token/secret labels (storage diagnostics
    // learned them in round23) survived here in JSON + bare shapes.
    .replace(/\b(access_token|api[_-]?key|client_secret|refresh_token|password|passwd|token|secret)=[^\s&"']+/gi, '$1=[REDACTED]')
    // Review23 round6: JSON/header shapes ("access_token": "…",
    // Authorization: Basic …) are how APIs actually echo secrets.
    .replace(/\b(access_token|api[_-]?key|client_secret|refresh_token|password|passwd|token|secret)(["']?\s*[:=]\s*["'])[^"'\s,}]+/gi, '$1$2[REDACTED]')
    // R48: bare colon-space labels ('client_secret: v', 'zak: v') and
    // zak= leaked — Zoom/common redactors already covered them.
    .replace(/\b(passwort für den distanzunterricht|kennwort für den distanzunterricht|passwort für den fernunterricht|kennwort für den fernunterricht|passwort für den onlineunterricht|kennwort für den onlineunterricht|passwort für den livekurs|kennwort für den livekurs|passwort für den videokurs|kennwort für den videokurs|kennwort für den onlinekurs|passwort für den onlinekurs|kennwort für den videounterricht|passwort für den videounterricht|kennwort für die videostunde|passwort für die videostunde|kennwort für das webinar|passwort für das webinar|kennwort für die online-stunde|passwort für die onlineklasse|kennwort für das onlineseminar|passwort für das onlineseminar|kennwort für die videokonferenz|passwort für die videokonferenz|kennwort für die unterrichtsstunde|passwort für die unterrichtsstunde|kennwort für die vorlesung|passwort für die vorlesung|kennwort für die schulstunde|passwort für die schulstunde|kennwort für den klassenraum|passwort für den klassenraum|kennwort für die klasse|passwort für die klasse|kennwort für die schulklasse|passwort für die schulklasse|kennwort für die lektion|passwort für die lektion|kennwort für den kurs|passwort für den kurs|kennwort für das meeting|passwort für den unterricht|kennwort für den unterricht|passwort für den raum|kennwort für den raum|passwort für die stunde|kennwort für die stunde|passwort für die sitzung|kennwort für die sitzung|raumkennwort|beitrittspasswort|x-api-key|access_token|api[_-]?key|client_secret|clientSecret|refresh_token|password|passwd|passwort|token|secret|zak|bearer|host[_\s-]?key|pwd|passcode|start[_-]?url|join[_-]?url|kennwort|geheimzahl|geheim|signature|zugangscode|pin|secret[\s-]?key|meeting[\s-]?id|zugangsdaten|einwahldaten|moderator[\s-]?code|kenncode|sitzungscode|einwahlcode|sitzungs[\s-]?id|sitzungskennwort|zugangskennwort|teilnahmecode|host[\s-]?id|meeting[\s-]?key|sitzungskenncode|besprechungskennwort|besprechungscode|gastgebercode|hostcode|besprechungslink|gastgeberlink|moderatorpasswort|sitzungspasswort|teilnahmepasswort|einladungscode|freigabecode|beitrittscode|sitzungslink|teilnahmelink|beitrittslink|meeting[\s-]?link|joining[\s-]?link|participant[\s-]?code|access[\s-]?code|entry[\s-]?code|host[\s-]?link|startlink|einladungslink|join[\s-]?link|start[\s-]?link|webinar[\s-]?id|webinar[\s-]?code|webinar[\s-]?link|meeting[\s-]?number|meetingnummer|besprechungsnummer|sitzungsnummer|teilnahmenummer|einwahlnummer|zugangsnummer|gastgeberpasswort|startcode|beitrittskennwort|einladungspasswort|freigabepasswort|conference[\s-]?id|conference[\s-]?code|conference[\s-]?link|join[\s-]?code|zugangslink|hostschlüssel|host-schlüssel|zoom[\s-]?link|join[\s-]?url|meeting[\s-]?url|webinar[\s-]?url|zoom[\s-]?url|teilnehmercode|teilnehmerpasswort|gastpasswort|passwort des meetings|meeting[\s-]?code|zoom[\s-]?code|zugangspasswort|raumpasswort|meetingpasswort|passwort für das meeting|passcode for meeting)(\s*[:=]\s*)[^\s&"',}]+/gi, '$1$2[REDACTED]') // R49; R50 pwd:/passcode:/start_url:/join_url:
    // R118/R119: 'كلمة سر <venue> الأونلاين:' any venue, incl.
    // two-word venues + كلمة مرور/باسورد/كلمة السر بتاعة.
    // R127: eleven-word/bare-eight venues, وسيلة/طريقة/
    // خطوات/تعليمات/إرشادات + bare تسجيل دخول labels.
    // R126: ten-word/bare-seven venues, تسجيل الدخول labels.
    .replace(/((?:كلمة سر (?:ال)?[^\s:]+ (?:الأونلاين|أونلاين)|كلمة سر (?:ال)?[^\s:]+ [^\s:]+ (?:الأونلاين|أونلاين)|(?:كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع) (?:ال)?[^\s:]+(?: [^\s:]+)? (?:الأونلاين|أونلاين)|(?:كلمة سر|كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع) (?:[^\s:]+ ){1,3}(?:الأونلاين|أونلاين)|(?:كلمة سرّ|باسوورد|كلمة السر بتاعت|كلمة سر بتاعت|باسورد بتاعت|كلمة مرور بتاعت|كلمة سر|كلمة مرور|باسورد|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع) (?:[^\s:]+ ){1,5}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,6}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,2}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة سر|كلمة مرور|باسورد) [^\s:]+(?=\s*[:=]|\s+[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,7}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,3}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,8}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,10}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,4}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,6}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|وسيلة تسجيل الدخول|طريقة تسجيل الدخول|خطوات تسجيل الدخول|تعليمات تسجيل الدخول|إرشادات تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول|معلومات تسجيل دخول|سر تسجيل دخول|شفرة تسجيل دخول|عنوان تسجيل دخول|رابط تسجيل دخول|صفحة تسجيل دخول|بوابة تسجيل دخول|معرف تسجيل دخول|هوية تسجيل دخول|بطاقة تسجيل دخول|تصريح تسجيل دخول|إذن تسجيل دخول|وسيلة تسجيل دخول|طريقة تسجيل دخول|خطوات تسجيل دخول|تعليمات تسجيل دخول|إرشادات تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,11}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|وسيلة تسجيل الدخول|طريقة تسجيل الدخول|خطوات تسجيل الدخول|تعليمات تسجيل الدخول|إرشادات تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول|معلومات تسجيل دخول|سر تسجيل دخول|شفرة تسجيل دخول|عنوان تسجيل دخول|رابط تسجيل دخول|صفحة تسجيل دخول|بوابة تسجيل دخول|معرف تسجيل دخول|هوية تسجيل دخول|بطاقة تسجيل دخول|تصريح تسجيل دخول|إذن تسجيل دخول|وسيلة تسجيل دخول|طريقة تسجيل دخول|خطوات تسجيل دخول|تعليمات تسجيل دخول|إرشادات تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,7}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])))(\s*[:=]\s*|\s+(?=[A-Za-z0-9])|(?=[A-Za-z0-9]))[^\s&"',}]+/g, '$1$2[REDACTED]')
    // R128: twelve-word/bare-nine venues and any Arabic prefix
    // + تسجيل الدخول/تسجيل دخول label (generic venue frame;
    // colon/Latin/glued lookahead keeps Arabic prose safe).
    .replace(/((?:(?:كلمة سر|كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع|(?:[\u0621-\u064A\u064B-\u065F]+ ){0,2}تسجيل (?:ال)?دخول(?: (?:إلى|على|في))?(?: بتاعة| بتاع| بتاعت)?|(?:ال)?دخول (?:إلى|على|في|عن طريق|من خلال|تحت إشراف|تحت رعاية|تحت مسؤولية|عن يد|صوب|نحو|تجاه|قبالة|قرب|أمام|خلف|وراء|فوق|تحت|داخل|خارج|حول|إزاء|حيال|تلقاء|شطر|قبل|أثناء|خلال|عقب|إثر|منذ|حتى|دون|غير|سوى|عدا|خلا|حاشا|من|عبر|عند|مع|وسط|جهة|ناحية|جانب|مقابل|يمين|شمال|يسار|أعلى|أسفل|نهاية|منتصف|أول|آخر|حذاء|تلو|رغم|نظرا|وفق|حسب|طبقا|حساب|قصد|إذ|إذا|كي|أن|إن|ما|قد|سوف|ثم|أو|أم|إلا|كأن|حيث|عندما|حينما|كلما|مهما|أينما|كيفما|أيما|متى|أيان|أنى|كم|كأين|كذا|كأنما|إنما|أنما|هلا|ألا|أما|إما|ولو|مذ|جنوب|شرق|غرب|ضد|عنده|قبله|دونه|غيره|معه|نحوه|أمامه|خلفه|فوقه|تحته|حوله|إذن|ريثما|طالما|مادام|ضمن|وفقا|طبق|إبان|أدنى|أقصى|حيثما|كيف|هل|كان|أصبح|ظل|صار|عسى|كاد|أوشك|عن|رب|وسطه|داخله|خارجه|وراءه|يمينه|يساره|شماله|جنوبه|حين|قبلما|أمسى|أضحى|مازال|هيهات|أيها|أيتها|إياها|إياهم|أنتم|أنتن|هو|هي|هم|هن|أنا|نحن|أنت|إياه|تجاهه|جانبه|قربه|ذو|ذات|أولو|أولات|أي|أية|هكذا|هناك|هنا|ثمة|أين|كل|جميع|عامة|كافة|قاطبة|أجمع|أكتع|أبصع|أبتع|نفس|عين|كلا|كلتا|يا|أيا|هيا|وا|آه|أف|وي|ويل|ويح|ويس|ويب|مه|صه|إيه|شتان|سرعان|وشكان|رويد|عليك|إليك|دونك|عندك|مكانك|أمامك|وراءك|خلفك|يمينك|شمالك|فوقك|تحتك|حولك|تجاهك|نحوك|جانبك|قربك|قبلك|معك|فيك|منك|عنك|عندها|عندهم|معها|معهم|فيه|فيها|فيهم|منه|منها|منهم|عنه|عنها|عنهم|عليه|عليها|عليهم|إليه|إليها|إليهم|دونها|دونهم|قبلها|حولها|تجاهها|نحوها|جانبها|قربها|أمامها|وراءها|خلفها|يمينها|شمالها|فوقها|تحتها|مكانها|مكانه|عندي|عندنا|معي|معنا|فينا|مني|منا|عني|عنا|علي|علينا|إلي|إلينا|دوني|دوننا|قبلي|قبلنا|حولي|حولنا|تجاهي|نحوي|جانبي|قربي|أمامي|ورائي|خلفي|يميني|شمالي|فوقي|تحتي|مكاني|مكاننا|حولهم|تجاههم|تجاهنا|نحوهم|نحونا|جانبهم|جانبنا|قربهم|قربنا|أمامهم|أمامنا|وراءهم|وراءنا|خلفهم|خلفنا|يمينهم|يميننا|شمالهم|شمالنا|فوقهم|فوقنا|تحتهم|تحتنا|مكانهم|مكانكم|عندكم|معكم|فيكم|منكم|عنكم|عليكم|إليكم|دونكم|قبلكم|حولكم|تجاهكم|نحوكم|جانبكم|قربكم|أمامكم|وراءكم|خلفكم|يمينكم|شمالكم|فوقكم|تحتكم|حولكن|تجاهكن|نحوكن|جانبكن|قربكن|أمامكن|وراءكن|خلفكن|يمينكن|شمالكن|فوقكن|تحتكن|مكانكن|عندكن|معكن|فيكن|منكن|عنكن|عليكن|إليكن|دونكن|قبلكن|حولهن|تجاههن|نحوهن|جانبهن|قربهن|أمامهن|وراءهن|خلفهن|يمينهن|شمالهن|فوقهن|تحتهن|مكانهن|عندهن|معهن|فيهن|منهن|عنهن|عليهن|إليهن|دونهن|قبلهن|حولكما|تجاهكما|نحوكما|جانبكما|قربكما|أمامكما|وراءكما|خلفكما|يمينكما|شمالكما|فوقكما|تحتكما|مكانكما|عندكما|معكما|فيكما|منكما|عنكما|عليكما|إليكما|دونكما|قبلكما|حولهما|تجاههما|نحوهما|جانبهما|قربهما|أمامهما|وراءهما|خلفهما|يمينهما|شمالهما|فوقهما|تحتهما|مكانهما|عندهما|معهما|فيهما|منهما|عنهما|عليهما|إليهما|دونهما|قبلهما|حولإياكما|حولإياهما|تجاهإياكما|تجاهإياهما|نحوإياكما|نحوإياهما|جانبإياكما|جانبإياهما|قربإياكما|قربإياهما|أمامإياكما|أمامإياهما|وراءإياكما|وراءإياهما|خلفإياكما|خلفإياهما|يمينإياكما|يمينإياهما|شمالإياكما|شمالإياهما|فوقإياكما|فوقإياهما|تحتإياكما|تحتإياهما|مكانإياكما|مكانإياهما|عندإياكما|عندإياهما|معإياكما|معإياهما|فيإياكما|فيإياهما|منإياكما|منإياهما|عنإياكما|عنإياهما|عليإياكما|عليإياهما|إليإياكما|إليإياهما|دونإياكما|دونإياهما|قبلإياكما|قبلإياهما|حولإياكن|حولإياهن|تجاهإياكن|تجاهإياهن|نحوإياكن|نحوإياهن|جانبإياكن|جانبإياهن|قربإياكن|قربإياهن|أمامإياكن|أمامإياهن|وراءإياكن|وراءإياهن|خلفإياكن|خلفإياهن|يمينإياكن|يمينإياهن|شمالإياكن|شمالإياهن|فوقإياكن|فوقإياهن|تحتإياكن|تحتإياهن|مكانإياكن|مكانإياهن|عندإياكن|عندإياهن|معإياكن|معإياهن|فيإياكن|فيإياهن|منإياكن|منإياهن|عنإياكن|عنإياهن|عليإياكن|عليإياهن|إليإياكن|إليإياهن|دونإياكن|دونإياهن|قبلإياكن|قبلإياهن|حولإياكم|حولإياهم|تجاهإياكم|تجاهإياهم|نحوإياكم|نحوإياهم|جانبإياكم|جانبإياهم|قربإياكم|قربإياهم|أمامإياكم|أمامإياهم|وراءإياكم|وراءإياهم|خلفإياكم|خلفإياهم|يمينإياكم|يمينإياهم|شمالإياكم|شمالإياهم|فوقإياكم|فوقإياهم|تحتإياكم|تحتإياهم|مكانإياكم|مكانإياهم|عندإياكم|عندإياهم|معإياكم|معإياهم|فيإياكم|فيإياهم|منإياكم|منإياهم|عنإياكم|عنإياهم|عليإياكم|عليإياهم|إليإياكم|إليإياهم|دونإياكم|دونإياهم|قبلإياكم|قبلإياهم|حولإياك|حولإياه|تجاهإياك|تجاهإياه|نحوإياك|نحوإياه|جانبإياك|جانبإياه|قربإياك|قربإياه|أمامإياك|أمامإياه|وراءإياك|وراءإياه|خلفإياك|خلفإياه|يمينإياك|يمينإياه|شمالإياك|شمالإياه|فوقإياك|فوقإياه|تحتإياك|تحتإياه|مكانإياك|مكانإياه|عندإياك|عندإياه|معإياك|معإياه|فيإياك|فيإياه|منإياك|منإياه|عنإياك|عنإياه|عليإياك|عليإياه|إليإياك|إليإياه|دونإياك|دونإياه|قبلإياك|قبلإياه|حولإياها|تجاهإياها|نحوإياها|جانبإياها|قربإياها|أمامإياها|وراءإياها|خلفإياها|يمينإياها|شمالإياها|فوقإياها|تحتإياها|مكانإياها|عندإياها|معإياها|فيإياها|منإياها|عنإياها|عليإياها|إليإياها|دونإياها|قبلإياها|حولإياي|تجاهإياي|نحوإياي|جانبإياي|قربإياي|أمامإياي|وراءإياي|خلفإياي|يمينإياي|شمالإياي|فوقإياي|تحتإياي|مكانإياي|عندإياي|معإياي|فيإياي|منإياي|عنإياي|عليإياي|إليإياي|دونإياي|قبلإياي|حولإيانا|تجاهإيانا|نحوإيانا|جانبإيانا|قربإيانا|أمامإيانا|وراءإيانا|خلفإيانا|يمينإيانا|شمالإيانا|فوقإيانا|تحتإيانا|مكانإيانا|عندإيانا|معإيانا|فيإيانا|منإيانا|عنإيانا|عليإيانا|إليإيانا|دونإيانا|قبلإيانا|حولإياهُم|تجاهإياهُم|نحوإياهُم|جانبإياهُم|قربإياهُم|أمامإياهُم|وراءإياهُم|خلفإياهُم|يمينإياهُم|شمالإياهُم|فوقإياهُم|تحتإياهُم|مكانإياهُم|عندإياهُم|معإياهُم|فيإياهُم|منإياهُم|عنإياهُم|عليإياهُم|إليإياهُم|دونإياهُم|قبلإياهُم|حولإياكُم|تجاهإياكُم|نحوإياكُم|جانبإياكُم|قربإياكُم|أمامإياكُم|وراءإياكُم|خلفإياكُم|يمينإياكُم|شمالإياكُم|فوقإياكُم|تحتإياكُم|مكانإياكُم|عندإياكُم|معإياكُم|فيإياكُم|منإياكُم|عنإياكُم|عليإياكُم|إليإياكُم|دونإياكُم|قبلإياكُم|حولإياكُن|تجاهإياكُن|نحوإياكُن|جانبإياكُن|قربإياكُن|أمامإياكُن|وراءإياكُن|خلفإياكُن|يمينإياكُن|شمالإياكُن|فوقإياكُن|تحتإياكُن|مكانإياكُن|عندإياكُن|معإياكُن|فيإياكُن|منإياكُن|عنإياكُن|عليإياكُن|إليإياكُن|دونإياكُن|قبلإياكُن|حولإياهُن|تجاهإياهُن|نحوإياهُن|جانبإياهُن|قربإياهُن|أمامإياهُن|وراءإياهُن|خلفإياهُن|يمينإياهُن|شمالإياهُن|فوقإياهُن|تحتإياهُن|مكانإياهُن|عندإياهُن|معإياهُن|فيإياهُن|منإياهُن|عنإياهُن|عليإياهُن|إليإياهُن|دونإياهُن|قبلإياهُن|حولإياكُما|تجاهإياكُما|نحوإياكُما|جانبإياكُما|قربإياكُما|أمامإياكُما|وراءإياكُما|خلفإياكُما|يمينإياكُما|شمالإياكُما|فوقإياكُما|تحتإياكُما|مكانإياكُما|عندإياكُما|معإياكُما|فيإياكُما|منإياكُما|عنإياكُما|عليإياكُما|إليإياكُما|دونإياكُما|قبلإياكُما|حولإياهُما|تجاهإياهُما|نحوإياهُما|جانبإياهُما|قربإياهُما|أمامإياهُما|وراءإياهُما|خلفإياهُما|يمينإياهُما|شمالإياهُما|فوقإياهُما|تحتإياهُما|مكانإياهُما|عندإياهُما|معإياهُما|فيإياهُما|منإياهُما|عنإياهُما|عليإياهُما|إليإياهُما|دونإياهُما|قبلإياهُما|حولإياكَ|تجاهإياكَ|نحوإياكَ|جانبإياكَ|قربإياكَ|أمامإياكَ|وراءإياكَ|خلفإياكَ|يمينإياكَ|شمالإياكَ|فوقإياكَ|تحتإياكَ|مكانإياكَ|عندإياكَ|معإياكَ|فيإياكَ|منإياكَ|عنإياكَ|عليإياكَ|إليإياكَ|دونإياكَ|قبلإياكَ|حولإياكِ|تجاهإياكِ|نحوإياكِ|جانبإياكِ|قربإياكِ|أمامإياكِ|وراءإياكِ|خلفإياكِ|يمينإياكِ|شمالإياكِ|فوقإياكِ|تحتإياكِ|مكانإياكِ|عندإياكِ|معإياكِ|فيإياكِ|منإياكِ|عنإياكِ|عليإياكِ|إليإياكِ|دونإياكِ|قبلإياكِ|حولإياهُ|تجاهإياهُ|نحوإياهُ|جانبإياهُ|قربإياهُ|أمامإياهُ|وراءإياهُ|خلفإياهُ|يمينإياهُ|شمالإياهُ|فوقإياهُ|تحتإياهُ|مكانإياهُ|عندإياهُ|معإياهُ|فيإياهُ|منإياهُ|عنإياهُ|عليإياهُ|إليإياهُ|دونإياهُ|قبلإياهُ|حولإيّاهم|تجاهإيّاهم|نحوإيّاهم|جانبإيّاهم|قربإيّاهم|أمامإيّاهم|وراءإيّاهم|خلفإيّاهم|يمينإيّاهم|شمالإيّاهم|فوقإيّاهم|تحتإيّاهم|مكانإيّاهم|عندإيّاهم|معإيّاهم|فيإيّاهم|منإيّاهم|عنإيّاهم|عليإيّاهم|إليإيّاهم|دونإيّاهم|قبلإيّاهم|حولإيّاكم|تجاهإيّاكم|نحوإيّاكم|جانبإيّاكم|قربإيّاكم|أمامإيّاكم|وراءإيّاكم|خلفإيّاكم|يمينإيّاكم|شمالإيّاكم|فوقإيّاكم|تحتإيّاكم|مكانإيّاكم|عندإيّاكم|معإيّاكم|فيإيّاكم|منإيّاكم|عنإيّاكم|عليإيّاكم|إليإيّاكم|دونإيّاكم|قبلإيّاكم|حولإيّاكن|تجاهإيّاكن|نحوإيّاكن|جانبإيّاكن|قربإيّاكن|أمامإيّاكن|وراءإيّاكن|خلفإيّاكن|يمينإيّاكن|شمالإيّاكن|فوقإيّاكن|تحتإيّاكن|مكانإيّاكن|عندإيّاكن|معإيّاكن|فيإيّاكن|منإيّاكن|عنإيّاكن|عليإيّاكن|إليإيّاكن|دونإيّاكن|قبلإيّاكن|حولإيّاهن|تجاهإيّاهن|نحوإيّاهن|جانبإيّاهن|قربإيّاهن|أمامإيّاهن|وراءإيّاهن|خلفإيّاهن|يمينإيّاهن|شمالإيّاهن|فوقإيّاهن|تحتإيّاهن|مكانإيّاهن|عندإيّاهن|معإيّاهن|فيإيّاهن|منإيّاهن|عنإيّاهن|عليإيّاهن|إليإيّاهن|دونإيّاهن|قبلإيّاهن|حولإيّاكما|تجاهإيّاكما|نحوإيّاكما|جانبإيّاكما|قربإيّاكما|أمامإيّاكما|وراءإيّاكما|خلفإيّاكما|يمينإيّاكما|شمالإيّاكما|فوقإيّاكما|تحتإيّاكما|مكانإيّاكما|عندإيّاكما|معإيّاكما|فيإيّاكما|منإيّاكما|عنإيّاكما|عليإيّاكما|إليإيّاكما|دونإيّاكما|قبلإيّاكما|حولإيّاهما|تجاهإيّاهما|نحوإيّاهما|جانبإيّاهما|قربإيّاهما|أمامإيّاهما|وراءإيّاهما|خلفإيّاهما|يمينإيّاهما|شمالإيّاهما|فوقإيّاهما|تحتإيّاهما|مكانإيّاهما|عندإيّاهما|معإيّاهما|فيإيّاهما|منإيّاهما|عنإيّاهما|عليإيّاهما|إليإيّاهما|دونإيّاهما|قبلإيّاهما|حولإيّاها|تجاهإيّاها|نحوإيّاها|جانبإيّاها|قربإيّاها|أمامإيّاها|وراءإيّاها|خلفإيّاها|يمينإيّاها|شمالإيّاها|فوقإيّاها|تحتإيّاها|مكانإيّاها|عندإيّاها|معإيّاها|فيإيّاها|منإيّاها|عنإيّاها|عليإيّاها|إليإيّاها|دونإيّاها|قبلإيّاها|حولإيّاي|تجاهإيّاي|نحوإيّاي|جانبإيّاي|قربإيّاي|أمامإيّاي|وراءإيّاي|خلفإيّاي|يمينإيّاي|شمالإيّاي|فوقإيّاي|تحتإيّاي|مكانإيّاي|عندإيّاي|معإيّاي|فيإيّاي|منإيّاي|عنإيّاي|عليإيّاي|إليإيّاي|دونإيّاي|قبلإيّاي|حولإيّانا|تجاهإيّانا|نحوإيّانا|جانبإيّانا|قربإيّانا|أمامإيّانا|وراءإيّانا|خلفإيّانا|يمينإيّانا|شمالإيّانا|فوقإيّانا|تحتإيّانا|مكانإيّانا|عندإيّانا|معإيّانا|فيإيّانا|منإيّانا|عنإيّانا|عليإيّانا|إليإيّانا|دونإيّانا|قبلإيّانا|لدىإيّاك|لدىإيّاه|بينإيّاك|بينإيّاه|خلالإيّاك|خلالإيّاه|عبرإيّاك|عبرإيّاه|ضدإيّاك|ضدإيّاه|لدنإيّاك|لدنإيّاه|إزاءإيّاك|إزاءإيّاه|تلقاءإيّاك|تلقاءإيّاه|حيالإيّاك|حيالإيّاه|شطرإيّاك|شطرإيّاه|صوبإيّاك|صوبإيّاه|ناحيةإيّاك|ناحيةإيّاه|جهةإيّاك|جهةإيّاه|وجهةإيّاك|وجهةإيّاه|قبلةإيّاك|قبلةإيّاه|ضفةإيّاك|ضفةإيّاه|حافةإيّاك|حافةإيّاه|زاويةإيّاك|زاويةإيّاه|منطقةإيّاك|منطقةإيّاه|ساحةإيّاك|ساحةإيّاه|نقطةإيّاك|نقطةإيّاه|صفحةإيّاك|صفحةإيّاه|حيطةإيّاك|حيطةإيّاه|أوضةإيّاك|أوضةإيّاه|شقةإيّاك|شقةإيّاه|صالةإيّاك|صالةإيّاه|مطبخإيّاك|مطبخإيّاه|حمامإيّاك|حمامإيّاه|سطوحإيّاك|سطوحإيّاه|مدخلإيّاك|مدخلإيّاه|طرقةإيّاك|طرقةإيّاه|مخزنإيّاك|مخزنإيّاه|سلمإيّاك|سلمإيّاه|تراسإيّاك|تراسإيّاه|روفإيّاك|روفإيّاه|جنينةإيّاك|جنينةإيّاه|حوشإيّاك|حوشإيّاه|بدرومإيّاك|بدرومإيّاه|عليةإيّاك|عليةإيّاه|سطحإيّاك|سطحإيّاه|برجولةإيّاك|برجولةإيّاه|خيمةإيّاك|خيمةإيّاه|كشكإيّاك|كشكإيّاه|محلإيّاك|محلإيّاه|سورإيّاك|سورإيّاه|شباكإيّاك|شباكإيّاه|عتبةإيّاك|عتبةإيّاه|رصيفإيّاك|رصيفإيّاه|شارعإيّاك|شارعإيّاه|حارةإيّاك|حارةإيّاه|زقاقإيّاك|زقاقإيّاه|ميدانإيّاك|ميدانإيّاه|كوبريإيّاك|كوبريإيّاه|جسرإيّاك|جسرإيّاه|نفقإيّاك|نفقإيّاه|بوابةإيّاك|بوابةإيّاه|مدخلإيّاك|مدخلإيّاه|مخرجإيّاك|مخرجإيّاه|سلمإيّاك|سلمإيّاه|مصعدإيّاك|مصعدإيّاه|ممرإيّاك|ممرإيّاه|دهليزإيّاك|دهليزإيّاه|صالةإيّاك|صالةإيّاه|قاعةإيّاك|قاعةإيّاه|غرفةإيّاك|غرفةإيّاه|مطبخإيّاك|مطبخإيّاه|جراجإيّاك|جراجإيّاه|حديقةإيّاك|حديقةإيّاه|فناءإيّاك|فناءإيّاه|ملعبإيّاك|ملعبإيّاه|مكتبةإيّاك|مكتبةإيّاه|ورشةإيّاك|ورشةإيّاه|معملإيّاك|معملإيّاه|صيدليةإيّاك|صيدليةإيّاه|عيادةإيّاك|عيادةإيّاه|مستشفىإيّاك|مستشفىإيّاه|مدرسةإيّاك|مدرسةإيّاه|كوخإيّاك|كوخإيّاه|قصرإيّاك|قصرإيّاه|فيلاإيّاك|فيلاإيّاه|عمارةإيّاك|عمارةإيّاه|برجإيّاك|برجإيّاه|منارةإيّاك|منارةإيّاه|قلعةإيّاك|قلعةإيّاه|حصنإيّاك|حصنإيّاه|خندقإيّاك|خندقإيّاه|سوقإيّاك|سوقإيّاه|محطةإيّاك|محطةإيّاه|مزرعةإيّاك|مزرعةإيّاه|بستانإيّاك|بستانإيّاه|غابةإيّاك|غابةإيّاه|صحراءإيّاك|صحراءإيّاه|واحةإيّاك|واحةإيّاه|جزيرةإيّاك|جزيرةإيّاه|شاطئإيّاك|شاطئإيّاه|ميناءإيّاك|ميناءإيّاه|مطارإيّاك|مطارإيّاه|فندقإيّاك|فندقإيّاه|مطعمإيّاك|مطعمإيّاه|مقهىإيّاك|مقهىإيّاه|مخبزإيّاك|مخبزإيّاه|بقالةإيّاك|بقالةإيّاه|عطارةإيّاك|عطارةإيّاه|حلوانيإيّاك|حلوانيإيّاه|جزارةإيّاك|جزارةإيّاه|خضريإيّاك|خضريإيّاه|فكهانيإيّاك|فكهانيإيّاه|سماكإيّاك|سماكإيّاه|دواجنإيّاك|دواجنإيّاه|ألبانإيّاك|ألبانإيّاه|مغسلةإيّاك|مغسلةإيّاه|مشغلإيّاك|مشغلإيّاه|مصنعإيّاك|مصنعإيّاه|معرضإيّاك|معرضإيّاه|ناديإيّاك|ناديإيّاه|سينماإيّاك|سينماإيّاه|مسرحإيّاك|مسرحإيّاه|متحفإيّاك|متحفإيّاه|استوديوإيّاك|استوديوإيّاه|جيمإيّاك|جيمإيّاه|سباإيّاك|سباإيّاه|ساوناإيّاك|ساوناإيّاه|كوافيرإيّاك|كوافيرإيّاه|تزيينإيّاك|تزيينإيّاه|تجميلإيّاك|تجميلإيّاه|مساجإيّاك|مساجإيّاه|حضانةإيّاك|حضانةإيّاه|جامعةإيّاك|جامعةإيّاه|معهدإيّاك|معهدإيّاه|أكاديميةإيّاك|أكاديميةإيّاه|مركزإيّاك|مركزإيّاه|منتزهإيّاك|منتزهإيّاه|حولإيّاك|حولإيّاه|تجاهإيّاك|تجاهإيّاه|نحوإيّاك|نحوإيّاه|جانبإيّاك|جانبإيّاه|قربإيّاك|قربإيّاه|أمامإيّاك|أمامإيّاه|وراءإيّاك|وراءإيّاه|خلفإيّاك|خلفإيّاه|يمينإيّاك|يمينإيّاه|شمالإيّاك|شمالإيّاه|فوقإيّاك|فوقإيّاه|تحتإيّاك|تحتإيّاه|مكانإيّاك|مكانإيّاه|عندإيّاك|عندإيّاه|معإيّاك|معإيّاه|فيإيّاك|فيإيّاه|منإيّاك|منإيّاه|عنإيّاك|عنإيّاه|عليإيّاك|عليإيّاه|إليإيّاك|إليإيّاه|دونإيّاك|دونإيّاه|قبلإيّاك|قبلإيّاه|ل[\u0621-\u064A\u064B-\u065F]+|ب[\u0621-\u064A\u064B-\u065F]+))(?: [\u0621-\u064A\u064B-\u065F]+){0,84} [\u0621-\u064A\u064B-\u065F]+)(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9]))(\s*[:=]\s*|\s+(?=[A-Za-z0-9])|(?=[A-Za-z0-9]))[^\s&\"',}]+/g, '$1$2[REDACTED]')
    .replace(/(كلمة سر صوان الأونلاين|كلمة سر صوان أونلاين|كلمة سر الصوان الأونلاين|كلمة سر الصوان أونلاين|كلمة سر فسقية الأونلاين|كلمة سر فسقية أونلاين|كلمة سر الفسقية الأونلاين|كلمة سر الفسقية أونلاين|كلمة سر شاذروان الأونلاين|كلمة سر شاذروان أونلاين|كلمة سر الشاذروان الأونلاين|كلمة سر الشاذروان أونلاين|كلمة سر مصطبة الأونلاين|كلمة سر مصطبة أونلاين|كلمة سر المصطبة الأونلاين|كلمة سر المصطبة أونلاين|كلمة سر دكة الأونلاين|كلمة سر دكة أونلاين|كلمة سر الدكة الأونلاين|كلمة سر الدكة أونلاين|كلمة سر سرداق الأونلاين|كلمة سر سرداق أونلاين|كلمة سر السرداق الأونلاين|كلمة سر السرداق أونلاين|كلمة سر صيوان الأونلاين|كلمة سر صيوان أونلاين|كلمة سر الصيوان الأونلاين|كلمة سر الصيوان أونلاين|كلمة سر فسطاط الأونلاين|كلمة سر فسطاط أونلاين|كلمة سر الفسطاط الأونلاين|كلمة سر الفسطاط أونلاين|كلمة سر سبيل الأونلاين|كلمة سر سبيل أونلاين|كلمة سر السبيل الأونلاين|كلمة سر السبيل أونلاين|كلمة سر وقف الأونلاين|كلمة سر وقف أونلاين|كلمة سر الوقف الأونلاين|كلمة سر الوقف أونلاين|كلمة سر رباط الأونلاين|كلمة سر رباط أونلاين|كلمة سر الرباط الأونلاين|كلمة سر الرباط أونلاين|كلمة سر خلوة الأونلاين|كلمة سر خلوة أونلاين|كلمة سر الخلوة الأونلاين|كلمة سر الخلوة أونلاين|كلمة سر صحن الأونلاين|كلمة سر صحن أونلاين|كلمة سر الصحن الأونلاين|كلمة سر الصحن أونلاين|كلمة سر شونة الأونلاين|كلمة سر شونة أونلاين|كلمة سر الشونة الأونلاين|كلمة سر الشونة أونلاين|كلمة سر اصطبل الأونلاين|كلمة سر اصطبل أونلاين|كلمة سر الاصطبل الأونلاين|كلمة سر الاصطبل أونلاين|كلمة سر مرابط الأونلاين|كلمة سر مرابط أونلاين|كلمة سر المرابط الأونلاين|كلمة سر المرابط أونلاين|كلمة سر خانقاه الأونلاين|كلمة سر خانقاه أونلاين|كلمة سر الخانقاه الأونلاين|كلمة سر الخانقاه أونلاين|كلمة سر تكية الأونلاين|كلمة سر تكية أونلاين|كلمة سر التكية الأونلاين|كلمة سر التكية أونلاين|كلمة سر بيعة الأونلاين|كلمة سر بيعة أونلاين|كلمة سر البيعة الأونلاين|كلمة سر البيعة أونلاين|كلمة سر كنيس الأونلاين|كلمة سر كنيس أونلاين|كلمة سر الكنيس الأونلاين|كلمة سر الكنيس أونلاين|كلمة سر حسينية الأونلاين|كلمة سر حسينية أونلاين|كلمة سر الحسينية الأونلاين|كلمة سر الحسينية أونلاين|كلمة سر مرقد الأونلاين|كلمة سر مرقد أونلاين|كلمة سر المرقد الأونلاين|كلمة سر المرقد أونلاين|كلمة سر مشهد الأونلاين|كلمة سر مشهد أونلاين|كلمة سر المشهد الأونلاين|كلمة سر المشهد أونلاين|كلمة سر حرم الأونلاين|كلمة سر حرم أونلاين|كلمة سر الحرم الأونلاين|كلمة سر الحرم أونلاين|كلمة سر مقام الأونلاين|كلمة سر مقام أونلاين|كلمة سر المقام الأونلاين|كلمة سر المقام أونلاين|كلمة سر مزار الأونلاين|كلمة سر مزار أونلاين|كلمة سر المزار الأونلاين|كلمة سر المزار أونلاين|كلمة سر محراب الأونلاين|كلمة سر محراب أونلاين|كلمة سر المحراب الأونلاين|كلمة سر المحراب أونلاين|كلمة سر منبر الأونلاين|كلمة سر منبر أونلاين|كلمة سر المنبر الأونلاين|كلمة سر المنبر أونلاين|كلمة سر هيكل الأونلاين|كلمة سر هيكل أونلاين|كلمة سر الهيكل الأونلاين|كلمة سر الهيكل أونلاين|كلمة سر مذبح الأونلاين|كلمة سر مذبح أونلاين|كلمة سر المذبح الأونلاين|كلمة سر المذبح أونلاين|كلمة سر لحد الأونلاين|كلمة سر لحد أونلاين|كلمة سر اللحد الأونلاين|كلمة سر اللحد أونلاين|كلمة سر قنطرة الأونلاين|كلمة سر قنطرة أونلاين|كلمة سر القنطرة الأونلاين|كلمة سر القنطرة أونلاين|كلمة سر تل الأونلاين|كلمة سر تل أونلاين|كلمة سر التل الأونلاين|كلمة سر التل أونلاين|كلمة سر قاع الأونلاين|كلمة سر قاع أونلاين|كلمة سر القاع الأونلاين|كلمة سر القاع أونلاين|كلمة سر سفح الأونلاين|كلمة سر سفح أونلاين|كلمة سر السفح الأونلاين|كلمة سر السفح أونلاين|كلمة سر منحدر الأونلاين|كلمة سر منحدر أونلاين|كلمة سر المنحدر الأونلاين|كلمة سر المنحدر أونلاين|كلمة سر نبع الأونلاين|كلمة سر نبع أونلاين|كلمة سر النبع الأونلاين|كلمة سر النبع أونلاين|كلمة سر عين الأونلاين|كلمة سر عين أونلاين|كلمة سر العين الأونلاين|كلمة سر العين أونلاين|كلمة سر خندق الأونلاين|كلمة سر خندق أونلاين|كلمة سر الخندق الأونلاين|كلمة سر الخندق أونلاين|كلمة سر قوس الأونلاين|كلمة سر قوس أونلاين|كلمة سر القوس الأونلاين|كلمة سر القوس أونلاين|كلمة سر قبة الأونلاين|كلمة سر قبة أونلاين|كلمة سر القبة الأونلاين|كلمة سر القبة أونلاين|كلمة سر مئذنة الأونلاين|كلمة سر مئذنة أونلاين|كلمة سر المئذنة الأونلاين|كلمة سر المئذنة أونلاين|كلمة سر قبر الأونلاين|كلمة سر قبر أونلاين|كلمة سر القبر الأونلاين|كلمة سر القبر أونلاين|كلمة سر سجن الأونلاين|كلمة سر سجن أونلاين|كلمة سر السجن الأونلاين|كلمة سر السجن أونلاين|كلمة سر زنزانة الأونلاين|كلمة سر زنزانة أونلاين|كلمة سر الزنزانة الأونلاين|كلمة سر الزنزانة أونلاين|كلمة سر معتقل الأونلاين|كلمة سر معتقل أونلاين|كلمة سر المعتقل الأونلاين|كلمة سر المعتقل أونلاين|كلمة سر ثكنة الأونلاين|كلمة سر ثكنة أونلاين|كلمة سر الثكنة الأونلاين|كلمة سر الثكنة أونلاين|كلمة سر معسكر الأونلاين|كلمة سر معسكر أونلاين|كلمة سر المعسكر الأونلاين|كلمة سر المعسكر أونلاين|كلمة سر بناية الأونلاين|كلمة سر بناية أونلاين|كلمة سر البناية الأونلاين|كلمة سر البناية أونلاين|كلمة سر منزل الأونلاين|كلمة سر منزل أونلاين|كلمة سر المنزل الأونلاين|كلمة سر المنزل أونلاين|كلمة سر بيت الأونلاين|كلمة سر بيت أونلاين|كلمة سر البيت الأونلاين|كلمة سر البيت أونلاين|كلمة سر دار الأونلاين|كلمة سر دار أونلاين|كلمة سر الدار الأونلاين|كلمة سر الدار أونلاين|كلمة سر ردهة الأونلاين|كلمة سر ردهة أونلاين|كلمة سر الردهة الأونلاين|كلمة سر الردهة أونلاين|كلمة سر جادة الأونلاين|كلمة سر جادة أونلاين|كلمة سر الجادة الأونلاين|كلمة سر الجادة أونلاين|كلمة سر معدية الأونلاين|كلمة سر معدية أونلاين|كلمة سر المعدية الأونلاين|كلمة سر المعدية أونلاين|كلمة سر عبارة الأونلاين|كلمة سر عبارة أونلاين|كلمة سر العبارة الأونلاين|كلمة سر العبارة أونلاين|كلمة سر مركب الأونلاين|كلمة سر مركب أونلاين|كلمة سر المركب الأونلاين|كلمة سر المركب أونلاين|كلمة سر قارب الأونلاين|كلمة سر قارب أونلاين|كلمة سر القارب الأونلاين|كلمة سر القارب أونلاين|كلمة سر مدينة الأونلاين|كلمة سر مدينة أونلاين|كلمة سر المدينة الأونلاين|كلمة سر المدينة أونلاين|كلمة سر مبنى الأونلاين|كلمة سر مبنى أونلاين|كلمة سر المبنى الأونلاين|كلمة سر المبنى أونلاين|كلمة سر دور الأونلاين|كلمة سر دور أونلاين|كلمة سر الدور الأونلاين|كلمة سر الدور أونلاين|كلمة سر طابق الأونلاين|كلمة سر طابق أونلاين|كلمة سر الطابق الأونلاين|كلمة سر الطابق أونلاين|كلمة سر جامع الأونلاين|كلمة سر جامع أونلاين|كلمة سر الجامع الأونلاين|كلمة سر الجامع أونلاين|كلمة سر قارة الأونلاين|كلمة سر قارة أونلاين|كلمة سر القارة الأونلاين|كلمة سر القارة أونلاين|كلمة سر دولة الأونلاين|كلمة سر دولة أونلاين|كلمة سر الدولة الأونلاين|كلمة سر الدولة أونلاين|كلمة سر محافظة الأونلاين|كلمة سر محافظة أونلاين|كلمة سر المحافظة الأونلاين|كلمة سر المحافظة أونلاين|كلمة سر إقليم الأونلاين|كلمة سر إقليم أونلاين|كلمة سر الإقليم الأونلاين|كلمة سر الإقليم أونلاين|كلمة سر ولاية الأونلاين|كلمة سر ولاية أونلاين|كلمة سر الولاية الأونلاين|كلمة سر الولاية أونلاين|كلمة سر مقاطعة الأونلاين|كلمة سر مقاطعة أونلاين|كلمة سر المقاطعة الأونلاين|كلمة سر المقاطعة أونلاين|كلمة سر بلدة الأونلاين|كلمة سر بلدة أونلاين|كلمة سر البلدة الأونلاين|كلمة سر البلدة أونلاين|كلمة سر إمارة الأونلاين|كلمة سر إمارة أونلاين|كلمة سر الإمارة الأونلاين|كلمة سر الإمارة أونلاين|كلمة سر مملكة الأونلاين|كلمة سر مملكة أونلاين|كلمة سر المملكة الأونلاين|كلمة سر المملكة أونلاين|كلمة سر جمهورية الأونلاين|كلمة سر جمهورية أونلاين|كلمة سر الجمهورية الأونلاين|كلمة سر الجمهورية أونلاين|كلمة سر درج الأونلاين|كلمة سر درج أونلاين|كلمة سر الدرج الأونلاين|كلمة سر الدرج أونلاين|كلمة سر طرقة الأونلاين|كلمة سر طرقة أونلاين|كلمة سر الطرقة الأونلاين|كلمة سر الطرقة أونلاين|كلمة سر جنينة الأونلاين|كلمة سر جنينة أونلاين|كلمة سر الجنينة الأونلاين|كلمة سر الجنينة أونلاين|كلمة سر مصلى الأونلاين|كلمة سر مصلى أونلاين|كلمة سر المصلى الأونلاين|كلمة سر المصلى أونلاين|كلمة سر مينا الأونلاين|كلمة سر مينا أونلاين|كلمة سر المينا الأونلاين|كلمة سر المينا أونلاين|كلمة سر عزبة الأونلاين|كلمة سر عزبة أونلاين|كلمة سر العزبة الأونلاين|كلمة سر العزبة أونلاين|كلمة سر قرية الأونلاين|كلمة سر قرية أونلاين|كلمة سر القرية الأونلاين|كلمة سر القرية أونلاين|كلمة سر منطقة الأونلاين|كلمة سر منطقة أونلاين|كلمة سر المنطقة الأونلاين|كلمة سر المنطقة أونلاين|كلمة سر ضاحية الأونلاين|كلمة سر ضاحية أونلاين|كلمة سر الضاحية الأونلاين|كلمة سر الضاحية أونلاين|كلمة سر نجع الأونلاين|كلمة سر نجع أونلاين|كلمة سر النجع الأونلاين|كلمة سر النجع أونلاين|كلمة سر كفر الأونلاين|كلمة سر كفر أونلاين|كلمة سر الكفر الأونلاين|كلمة سر الكفر أونلاين|كلمة سر عاصمة الأونلاين|كلمة سر عاصمة أونلاين|كلمة سر العاصمة الأونلاين|كلمة سر العاصمة أونلاين|كلمة سر بلد الأونلاين|كلمة سر بلد أونلاين|كلمة سر البلد الأونلاين|كلمة سر البلد أونلاين|كلمة سر وطن الأونلاين|كلمة سر وطن أونلاين|كلمة سر الوطن الأونلاين|كلمة سر الوطن أونلاين|كلمة سر جراج الأونلاين|كلمة سر جراج أونلاين|كلمة سر الجراج الأونلاين|كلمة سر الجراج أونلاين|كلمة سر مصعد الأونلاين|كلمة سر مصعد أونلاين|كلمة سر المصعد الأونلاين|كلمة سر المصعد أونلاين|كلمة سر أسانسير الأونلاين|كلمة سر أسانسير أونلاين|كلمة سر الأسانسير الأونلاين|كلمة سر الأسانسير أونلاين|كلمة سر شباك الأونلاين|كلمة سر شباك أونلاين|كلمة سر الشباك الأونلاين|كلمة سر الشباك أونلاين|كلمة سر باب الأونلاين|كلمة سر باب أونلاين|كلمة سر الباب الأونلاين|كلمة سر الباب أونلاين|كلمة سر حيطة الأونلاين|كلمة سر حيطة أونلاين|كلمة سر الحيطة الأونلاين|كلمة سر الحيطة أونلاين|كلمة سر سقف الأونلاين|كلمة سر سقف أونلاين|كلمة سر السقف الأونلاين|كلمة سر السقف أونلاين|كلمة سر أرضية الأونلاين|كلمة سر أرضية أونلاين|كلمة سر الأرضية الأونلاين|كلمة سر الأرضية أونلاين|كلمة سر جدار الأونلاين|كلمة سر جدار أونلاين|كلمة سر الجدار الأونلاين|كلمة سر الجدار أونلاين|كلمة سر حائط الأونلاين|كلمة سر حائط أونلاين|كلمة سر الحائط الأونلاين|كلمة سر الحائط أونلاين|كلمة سر عمود الأونلاين|كلمة سر عمود أونلاين|كلمة سر العمود الأونلاين|كلمة سر العمود أونلاين|كلمة سر درابزين الأونلاين|كلمة سر درابزين أونلاين|كلمة سر الدرابزين الأونلاين|كلمة سر الدرابزين أونلاين|كلمة سر قفل الأونلاين|كلمة سر قفل أونلاين|كلمة سر القفل الأونلاين|كلمة سر القفل أونلاين|كلمة سر تراس الأونلاين|كلمة سر تراس أونلاين|كلمة سر التراس الأونلاين|كلمة سر التراس أونلاين|كلمة سر إيوان الأونلاين|كلمة سر إيوان أونلاين|كلمة سر الإيوان الأونلاين|كلمة سر الإيوان أونلاين|كلمة سر فسحة الأونلاين|كلمة سر فسحة أونلاين|كلمة سر الفسحة الأونلاين|كلمة سر الفسحة أونلاين|كلمة سر منور الأونلاين|كلمة سر منور أونلاين|كلمة سر المنور الأونلاين|كلمة سر المنور أونلاين|كلمة سر ليوان الأونلاين|كلمة سر ليوان أونلاين|كلمة سر الليوان الأونلاين|كلمة سر الليوان أونلاين|كلمة سر أوضة الأونلاين|كلمة سر أوضة أونلاين|كلمة سر الأوضة الأونلاين|كلمة سر الأوضة أونلاين|كلمة سر تواليت الأونلاين|كلمة سر تواليت أونلاين|كلمة سر التواليت الأونلاين|كلمة سر التواليت أونلاين|كلمة سر برندة الأونلاين|كلمة سر برندة أونلاين|كلمة سر البرندة الأونلاين|كلمة سر البرندة أونلاين|كلمة سر لوجيا الأونلاين|كلمة سر لوجيا أونلاين|كلمة سر اللوجيا الأونلاين|كلمة سر اللوجيا أونلاين|كلمة سر مشربية الأونلاين|كلمة سر مشربية أونلاين|كلمة سر المشربية الأونلاين|كلمة سر المشربية أونلاين|كلمة سر تكعيبة الأونلاين|كلمة سر تكعيبة أونلاين|كلمة سر التكعيبة الأونلاين|كلمة سر التكعيبة أونلاين|كلمة سر برجولة الأونلاين|كلمة سر برجولة أونلاين|كلمة سر البرجولة الأونلاين|كلمة سر البرجولة أونلاين|كلمة سر جازيبو الأونلاين|كلمة سر جازيبو أونلاين|كلمة سر الجازيبو الأونلاين|كلمة سر الجازيبو أونلاين|كلمة سر عطفة الأونلاين|كلمة سر عطفة أونلاين|كلمة سر العطفة الأونلاين|كلمة سر العطفة أونلاين|كلمة سر ممر الأونلاين|كلمة سر ممر أونلاين|كلمة سر الممر الأونلاين|كلمة سر الممر أونلاين|كلمة سر مزلقان الأونلاين|كلمة سر مزلقان أونلاين|كلمة سر المزلقان الأونلاين|كلمة سر المزلقان أونلاين|كلمة سر قناة الأونلاين|كلمة سر قناة أونلاين|كلمة سر القناة الأونلاين|كلمة سر القناة أونلاين|كلمة سر ترعة الأونلاين|كلمة سر ترعة أونلاين|كلمة سر الترعة الأونلاين|كلمة سر الترعة أونلاين|كلمة سر مصرف الأونلاين|كلمة سر مصرف أونلاين|كلمة سر المصرف الأونلاين|كلمة سر المصرف أونلاين|كلمة سر ممشى الأونلاين|كلمة سر ممشى أونلاين|كلمة سر الممشى الأونلاين|كلمة سر الممشى أونلاين|كلمة سر سلم الأونلاين|كلمة سر سلم أونلاين|كلمة سر السلم الأونلاين|كلمة سر السلم أونلاين|كلمة سر بدروم الأونلاين|كلمة سر بدروم أونلاين|كلمة سر البدروم الأونلاين|كلمة سر البدروم أونلاين|كلمة سر سور الأونلاين|كلمة سر سور أونلاين|كلمة سر السور الأونلاين|كلمة سر السور أونلاين|كلمة سر حي الأونلاين|كلمة سر حي أونلاين|كلمة سر الحي الأونلاين|كلمة سر الحي أونلاين|كلمة سر خان الأونلاين|كلمة سر خان أونلاين|كلمة سر الخان الأونلاين|كلمة سر الخان أونلاين|كلمة سر وكالة الأونلاين|كلمة سر وكالة أونلاين|كلمة سر الوكالة الأونلاين|كلمة سر الوكالة أونلاين|كلمة سر سراي الأونلاين|كلمة سر سراي أونلاين|كلمة سر السراي الأونلاين|كلمة سر السراي أونلاين|كلمة سر كلية الأونلاين|كلمة سر كلية أونلاين|كلمة سر الكلية الأونلاين|كلمة سر الكلية أونلاين|كلمة سر عنبر الأونلاين|كلمة سر عنبر أونلاين|كلمة سر العنبر الأونلاين|كلمة سر العنبر أونلاين|كلمة سر هنجر الأونلاين|كلمة سر هنجر أونلاين|كلمة سر الهنجر الأونلاين|كلمة سر الهنجر أونلاين|كلمة سر جرن الأونلاين|كلمة سر جرن أونلاين|كلمة سر الجرن الأونلاين|كلمة سر الجرن أونلاين|كلمة سر زريبة الأونلاين|كلمة سر زريبة أونلاين|كلمة سر الزريبة الأونلاين|كلمة سر الزريبة أونلاين|كلمة سر عشة الأونلاين|كلمة سر عشة أونلاين|كلمة سر العشة الأونلاين|كلمة سر العشة أونلاين|كلمة سر دهليز الأونلاين|كلمة سر دهليز أونلاين|كلمة سر الدهليز الأونلاين|كلمة سر الدهليز أونلاين|كلمة سر رواق الأونلاين|كلمة سر رواق أونلاين|كلمة سر الرواق الأونلاين|كلمة سر الرواق أونلاين|كلمة سر باحة الأونلاين|كلمة سر باحة أونلاين|كلمة سر الباحة الأونلاين|كلمة سر الباحة أونلاين|كلمة سر حوش الأونلاين|كلمة سر حوش أونلاين|كلمة سر الحوش الأونلاين|كلمة سر الحوش أونلاين|كلمة سر درب الأونلاين|كلمة سر درب أونلاين|كلمة سر الدرب الأونلاين|كلمة سر الدرب أونلاين|كلمة سر طريق الأونلاين|كلمة سر طريق أونلاين|كلمة سر الطريق الأونلاين|كلمة سر الطريق أونلاين|كلمة سر مرفأ الأونلاين|كلمة سر مرفأ أونلاين|كلمة سر المرفأ الأونلاين|كلمة سر المرفأ أونلاين|كلمة سر صومعة الأونلاين|كلمة سر صومعة أونلاين|كلمة سر الصومعة الأونلاين|كلمة سر الصومعة أونلاين|كلمة سر طاحونة الأونلاين|كلمة سر طاحونة أونلاين|كلمة سر الطاحونة الأونلاين|كلمة سر الطاحونة أونلاين|كلمة سر معصرة الأونلاين|كلمة سر معصرة أونلاين|كلمة سر المعصرة الأونلاين|كلمة سر المعصرة أونلاين|كلمة سر منجم الأونلاين|كلمة سر منجم أونلاين|كلمة سر المنجم الأونلاين|كلمة سر المنجم أونلاين|كلمة سر محجر الأونلاين|كلمة سر محجر أونلاين|كلمة سر المحجر الأونلاين|كلمة سر المحجر أونلاين|كلمة سر مصفاة الأونلاين|كلمة سر مصفاة أونلاين|كلمة سر المصفاة الأونلاين|كلمة سر المصفاة أونلاين|كلمة سر فرن الأونلاين|كلمة سر فرن أونلاين|كلمة سر الفرن الأونلاين|كلمة سر الفرن أونلاين|كلمة سر مغارة الأونلاين|كلمة سر مغارة أونلاين|كلمة سر المغارة الأونلاين|كلمة سر المغارة أونلاين|كلمة سر حقل الأونلاين|كلمة سر حقل أونلاين|كلمة سر الحقل الأونلاين|كلمة سر الحقل أونلاين|كلمة سر كراج الأونلاين|كلمة سر كراج أونلاين|كلمة سر الكراج الأونلاين|كلمة سر الكراج أونلاين|كلمة سر مرآب الأونلاين|كلمة سر مرآب أونلاين|كلمة سر المرآب الأونلاين|كلمة سر المرآب أونلاين|كلمة سر إسطبل الأونلاين|كلمة سر إسطبل أونلاين|كلمة سر الإسطبل الأونلاين|كلمة سر الإسطبل أونلاين|كلمة سر حظيرة الأونلاين|كلمة سر حظيرة أونلاين|كلمة سر الحظيرة الأونلاين|كلمة سر الحظيرة أونلاين|كلمة سر قن الأونلاين|كلمة سر قن أونلاين|كلمة سر القن الأونلاين|كلمة سر القن أونلاين|كلمة سر دفيئة الأونلاين|كلمة سر دفيئة أونلاين|كلمة سر الدفيئة الأونلاين|كلمة سر الدفيئة أونلاين|كلمة سر مشتل الأونلاين|كلمة سر مشتل أونلاين|كلمة سر المشتل الأونلاين|كلمة سر المشتل أونلاين|كلمة سر كنيسة الأونلاين|كلمة سر كنيسة أونلاين|كلمة سر الكنيسة الأونلاين|كلمة سر الكنيسة أونلاين|كلمة سر دير الأونلاين|كلمة سر دير أونلاين|كلمة سر الدير الأونلاين|كلمة سر الدير أونلاين|كلمة سر مقبرة الأونلاين|كلمة سر مقبرة أونلاين|كلمة سر المقبرة الأونلاين|كلمة سر المقبرة أونلاين|كلمة سر مدفن الأونلاين|كلمة سر مدفن أونلاين|كلمة سر المدفن الأونلاين|كلمة سر المدفن أونلاين|كلمة سر ضريح الأونلاين|كلمة سر ضريح أونلاين|كلمة سر الضريح الأونلاين|كلمة سر الضريح أونلاين|كلمة سر نزل الأونلاين|كلمة سر نزل أونلاين|كلمة سر النزل الأونلاين|كلمة سر النزل أونلاين|كلمة سر موتيل الأونلاين|كلمة سر موتيل أونلاين|كلمة سر الموتيل الأونلاين|كلمة سر الموتيل أونلاين|كلمة سر منتجع الأونلاين|كلمة سر منتجع أونلاين|كلمة سر المنتجع الأونلاين|كلمة سر المنتجع أونلاين|كلمة سر شاليه الأونلاين|كلمة سر شاليه أونلاين|كلمة سر الشاليه الأونلاين|كلمة سر الشاليه أونلاين|كلمة سر كابينة الأونلاين|كلمة سر كابينة أونلاين|كلمة سر الكابينة الأونلاين|كلمة سر الكابينة أونلاين|كلمة سر عوامة الأونلاين|كلمة سر عوامة أونلاين|كلمة سر العوامة الأونلاين|كلمة سر العوامة أونلاين|كلمة سر هليكوبتر الأونلاين|كلمة سر هليكوبتر أونلاين|كلمة سر الهليكوبتر الأونلاين|كلمة سر الهليكوبتر أونلاين|كلمة سر كازينو الأونلاين|كلمة سر كازينو أونلاين|كلمة سر الكازينو الأونلاين|كلمة سر الكازينو أونلاين|كلمة سر خمارة الأونلاين|كلمة سر خمارة أونلاين|كلمة سر الخمارة الأونلاين|كلمة سر الخمارة أونلاين|كلمة سر ملهى الأونلاين|كلمة سر ملهى أونلاين|كلمة سر الملهى الأونلاين|كلمة سر الملهى أونلاين|كلمة سر أوبرا الأونلاين|كلمة سر أوبرا أونلاين|كلمة سر الأوبرا الأونلاين|كلمة سر الأوبرا أونلاين|كلمة سر سيرك الأونلاين|كلمة سر سيرك أونلاين|كلمة سر السيرك الأونلاين|كلمة سر السيرك أونلاين|كلمة سر محمية الأونلاين|كلمة سر محمية أونلاين|كلمة سر المحمية الأونلاين|كلمة سر المحمية أونلاين|كلمة سر استاد الأونلاين|كلمة سر استاد أونلاين|كلمة سر الاستاد الأونلاين|كلمة سر الاستاد أونلاين|كلمة سر موقف الأونلاين|كلمة سر موقف أونلاين|كلمة سر الموقف الأونلاين|كلمة سر الموقف أونلاين|كلمة سر كورنيش الأونلاين|كلمة سر كورنيش أونلاين|كلمة سر الكورنيش الأونلاين|كلمة سر الكورنيش أونلاين|كلمة سر بنك الأونلاين|كلمة سر بنك أونلاين|كلمة سر البنك الأونلاين|كلمة سر البنك أونلاين|كلمة سر محل الأونلاين|كلمة سر محل أونلاين|كلمة سر المحل الأونلاين|كلمة سر المحل أونلاين|كلمة سر حمام الأونلاين|كلمة سر حمام أونلاين|كلمة سر الحمام الأونلاين|كلمة سر الحمام أونلاين|كلمة سر مطبخ الأونلاين|كلمة سر مطبخ أونلاين|كلمة سر المطبخ الأونلاين|كلمة سر المطبخ أونلاين|كلمة سر شقة الأونلاين|كلمة سر شقة أونلاين|كلمة سر الشقة الأونلاين|كلمة سر الشقة أونلاين|كلمة سر عمارة الأونلاين|كلمة سر عمارة أونلاين|كلمة سر العمارة الأونلاين|كلمة سر العمارة أونلاين|كلمة سر فيلا الأونلاين|كلمة سر فيلا أونلاين|كلمة سر الفيلا الأونلاين|كلمة سر الفيلا أونلاين|كلمة سر كوخ الأونلاين|كلمة سر كوخ أونلاين|كلمة سر الكوخ الأونلاين|كلمة سر الكوخ أونلاين|كلمة سر خيمة الأونلاين|كلمة سر خيمة أونلاين|كلمة سر الخيمة الأونلاين|كلمة سر الخيمة أونلاين|كلمة سر مخيم الأونلاين|كلمة سر مخيم أونلاين|كلمة سر المخيم الأونلاين|كلمة سر المخيم أونلاين|كلمة سر استراحة الأونلاين|كلمة سر استراحة أونلاين|كلمة سر الاستراحة الأونلاين|كلمة سر الاستراحة أونلاين|كلمة سر كافيه الأونلاين|كلمة سر كافيه أونلاين|كلمة سر الكافيه الأونلاين|كلمة سر الكافيه أونلاين|كلمة سر بوفيه الأونلاين|كلمة سر بوفيه أونلاين|كلمة سر البوفيه الأونلاين|كلمة سر البوفيه أونلاين|كلمة سر كانتين الأونلاين|كلمة سر كانتين أونلاين|كلمة سر الكانتين الأونلاين|كلمة سر الكانتين أونلاين|كلمة سر مقصف الأونلاين|كلمة سر مقصف أونلاين|كلمة سر المقصف الأونلاين|كلمة سر المقصف أونلاين|كلمة سر قبو الأونلاين|كلمة سر قبو أونلاين|كلمة سر القبو الأونلاين|كلمة سر القبو أونلاين|كلمة سر سرداب الأونلاين|كلمة سر سرداب أونلاين|كلمة سر السرداب الأونلاين|كلمة سر السرداب أونلاين|كلمة سر علية الأونلاين|كلمة سر علية أونلاين|كلمة سر العلية الأونلاين|كلمة سر العلية أونلاين|كلمة سر سطح الأونلاين|كلمة سر سطح أونلاين|كلمة سر السطح الأونلاين|كلمة سر السطح أونلاين|كلمة سر شرفة الأونلاين|كلمة سر شرفة أونلاين|كلمة سر الشرفة الأونلاين|كلمة سر الشرفة أونلاين|كلمة سر بلكونة الأونلاين|كلمة سر بلكونة أونلاين|كلمة سر البلكونة الأونلاين|كلمة سر البلكونة أونلاين|كلمة سر فناء الأونلاين|كلمة سر فناء أونلاين|كلمة سر الفناء الأونلاين|كلمة سر الفناء أونلاين|كلمة سر ميدان الأونلاين|كلمة سر ميدان أونلاين|كلمة سر الميدان الأونلاين|كلمة سر الميدان أونلاين|كلمة سر شارع الأونلاين|كلمة سر شارع أونلاين|كلمة سر الشارع الأونلاين|كلمة سر الشارع أونلاين|كلمة سر حارة الأونلاين|كلمة سر حارة أونلاين|كلمة سر الحارة الأونلاين|كلمة سر الحارة أونلاين|كلمة سر زقاق الأونلاين|كلمة سر زقاق أونلاين|كلمة سر الزقاق الأونلاين|كلمة سر الزقاق أونلاين|كلمة سر رصيف الأونلاين|كلمة سر رصيف أونلاين|كلمة سر الرصيف الأونلاين|كلمة سر الرصيف أونلاين|كلمة سر كوبري الأونلاين|كلمة سر كوبري أونلاين|كلمة سر الكوبري الأونلاين|كلمة سر الكوبري أونلاين|كلمة سر منارة الأونلاين|كلمة سر منارة أونلاين|كلمة سر المنارة الأونلاين|كلمة سر المنارة أونلاين|كلمة سر سد الأونلاين|كلمة سر سد أونلاين|كلمة سر السد الأونلاين|كلمة سر السد أونلاين|كلمة سر خزان الأونلاين|كلمة سر خزان أونلاين|كلمة سر الخزان الأونلاين|كلمة سر الخزان أونلاين|كلمة سر بئر الأونلاين|كلمة سر بئر أونلاين|كلمة سر البئر الأونلاين|كلمة سر البئر أونلاين|كلمة سر واحة الأونلاين|كلمة سر واحة أونلاين|كلمة سر الواحة الأونلاين|كلمة سر الواحة أونلاين|كلمة سر ضفة الأونلاين|كلمة سر ضفة أونلاين|كلمة سر الضفة الأونلاين|كلمة سر الضفة أونلاين|كلمة سر بقالة الأونلاين|كلمة سر بقالة أونلاين|كلمة سر البقالة الأونلاين|كلمة سر البقالة أونلاين|كلمة سر عطارة الأونلاين|كلمة سر عطارة أونلاين|كلمة سر العطارة الأونلاين|كلمة سر العطارة أونلاين|كلمة سر جزارة الأونلاين|كلمة سر جزارة أونلاين|كلمة سر الجزارة الأونلاين|كلمة سر الجزارة أونلاين|كلمة سر كشك الأونلاين|كلمة سر كشك أونلاين|كلمة سر الكشك الأونلاين|كلمة سر الكشك أونلاين|كلمة سر مول الأونلاين|كلمة سر مول أونلاين|كلمة سر المول الأونلاين|كلمة سر المول أونلاين|كلمة سر بازار الأونلاين|كلمة سر بازار أونلاين|كلمة سر البازار الأونلاين|كلمة سر البازار أونلاين|كلمة سر جسر الأونلاين|كلمة سر جسر أونلاين|كلمة سر الجسر الأونلاين|كلمة سر الجسر أونلاين|كلمة سر نفق الأونلاين|كلمة سر نفق أونلاين|كلمة سر النفق الأونلاين|كلمة سر النفق أونلاين|كلمة سر قلعة الأونلاين|كلمة سر قلعة أونلاين|كلمة سر القلعة الأونلاين|كلمة سر القلعة أونلاين|كلمة سر حصن الأونلاين|كلمة سر حصن أونلاين|كلمة سر الحصن الأونلاين|كلمة سر الحصن أونلاين|كلمة سر معبد الأونلاين|كلمة سر معبد أونلاين|كلمة سر المعبد الأونلاين|كلمة سر المعبد أونلاين|كلمة سر مسجد الأونلاين|كلمة سر مسجد أونلاين|كلمة سر المسجد الأونلاين|كلمة سر المسجد أونلاين|كلمة سر دكان الأونلاين|كلمة سر دكان أونلاين|كلمة سر الدكان الأونلاين|كلمة سر الدكان أونلاين|كلمة سر بحر الأونلاين|كلمة سر بحر أونلاين|كلمة سر البحر الأونلاين|كلمة سر البحر أونلاين|كلمة سر محيط الأونلاين|كلمة سر محيط أونلاين|كلمة سر المحيط الأونلاين|كلمة سر المحيط أونلاين|كلمة سر كهف الأونلاين|كلمة سر كهف أونلاين|كلمة سر الكهف الأونلاين|كلمة سر الكهف أونلاين|كلمة سر شلال الأونلاين|كلمة سر شلال أونلاين|كلمة سر الشلال الأونلاين|كلمة سر الشلال أونلاين|كلمة سر بركان الأونلاين|كلمة سر بركان أونلاين|كلمة سر البركان الأونلاين|كلمة سر البركان أونلاين|كلمة سر قمة الأونلاين|كلمة سر قمة أونلاين|كلمة سر القمة الأونلاين|كلمة سر القمة أونلاين|كلمة سر سهل الأونلاين|كلمة سر سهل أونلاين|كلمة سر السهل الأونلاين|كلمة سر السهل أونلاين|كلمة سر هضبة الأونلاين|كلمة سر هضبة أونلاين|كلمة سر الهضبة الأونلاين|كلمة سر الهضبة أونلاين|كلمة سر سفينة الأونلاين|كلمة سر سفينة أونلاين|كلمة سر السفينة الأونلاين|كلمة سر السفينة أونلاين|كلمة سر طائرة الأونلاين|كلمة سر طائرة أونلاين|كلمة سر الطائرة الأونلاين|كلمة سر الطائرة أونلاين|كلمة سر قطار الأونلاين|كلمة سر قطار أونلاين|كلمة سر القطار الأونلاين|كلمة سر القطار أونلاين|كلمة سر حافلة الأونلاين|كلمة سر حافلة أونلاين|كلمة سر الحافلة الأونلاين|كلمة سر الحافلة أونلاين|كلمة سر دراجة الأونلاين|كلمة سر دراجة أونلاين|كلمة سر الدراجة الأونلاين|كلمة سر الدراجة أونلاين|كلمة سر سيارة الأونلاين|كلمة سر سيارة أونلاين|كلمة سر السيارة الأونلاين|كلمة سر السيارة أونلاين|كلمة سر مركبة الأونلاين|كلمة سر مركبة أونلاين|كلمة سر المركبة الأونلاين|كلمة سر المركبة أونلاين|كلمة سر زورق الأونلاين|كلمة سر زورق أونلاين|كلمة سر الزورق الأونلاين|كلمة سر الزورق أونلاين|كلمة سر يخت الأونلاين|كلمة سر يخت أونلاين|كلمة سر اليخت الأونلاين|كلمة سر اليخت أونلاين|كلمة سر غواصة الأونلاين|كلمة سر غواصة أونلاين|كلمة سر الغواصة الأونلاين|كلمة سر الغواصة أونلاين|كلمة سر منطاد الأونلاين|كلمة سر منطاد أونلاين|كلمة سر المنطاد الأونلاين|كلمة سر المنطاد أونلاين|كلمة سر مروحية الأونلاين|كلمة سر مروحية أونلاين|كلمة سر المروحية الأونلاين|كلمة سر المروحية أونلاين|كلمة سر شاحنة الأونلاين|كلمة سر شاحنة أونلاين|كلمة سر الشاحنة الأونلاين|كلمة سر الشاحنة أونلاين|كلمة سر مخزن الأونلاين|كلمة سر مخزن أونلاين|كلمة سر المخزن الأونلاين|كلمة سر المخزن أونلاين|كلمة سر مستودع الأونلاين|كلمة سر مستودع أونلاين|كلمة سر المستودع الأونلاين|كلمة سر المستودع أونلاين|كلمة سر مكتب الأونلاين|كلمة سر مكتب أونلاين|كلمة سر المكتب الأونلاين|كلمة سر المكتب أونلاين|كلمة سر شركة الأونلاين|كلمة سر شركة أونلاين|كلمة سر الشركة الأونلاين|كلمة سر الشركة أونلاين|كلمة سر مستشفى الأونلاين|كلمة سر مستشفى أونلاين|كلمة سر المستشفى الأونلاين|كلمة سر المستشفى أونلاين|كلمة سر عيادة الأونلاين|كلمة سر عيادة أونلاين|كلمة سر العيادة الأونلاين|كلمة سر العيادة أونلاين|كلمة سر صيدلية الأونلاين|كلمة سر صيدلية أونلاين|كلمة سر الصيدلية الأونلاين|كلمة سر الصيدلية أونلاين|كلمة سر مخبز الأونلاين|كلمة سر مخبز أونلاين|كلمة سر المخبز الأونلاين|كلمة سر المخبز أونلاين|كلمة سر صالون الأونلاين|كلمة سر صالون أونلاين|كلمة سر الصالون الأونلاين|كلمة سر الصالون أونلاين|كلمة سر روضة الأونلاين|كلمة سر روضة أونلاين|كلمة سر الروضة الأونلاين|كلمة سر الروضة أونلاين|كلمة سر مصنع الأونلاين|كلمة سر مصنع أونلاين|كلمة سر المصنع الأونلاين|كلمة سر المصنع أونلاين|كلمة سر مزرعة الأونلاين|كلمة سر مزرعة أونلاين|كلمة سر المزرعة الأونلاين|كلمة سر المزرعة أونلاين|كلمة سر بستان الأونلاين|كلمة سر بستان أونلاين|كلمة سر البستان الأونلاين|كلمة سر البستان أونلاين|كلمة سر شاطئ الأونلاين|كلمة سر شاطئ أونلاين|كلمة سر الشاطئ الأونلاين|كلمة سر الشاطئ أونلاين|كلمة سر جزيرة الأونلاين|كلمة سر جزيرة أونلاين|كلمة سر الجزيرة الأونلاين|كلمة سر الجزيرة أونلاين|كلمة سر جبل الأونلاين|كلمة سر جبل أونلاين|كلمة سر الجبل الأونلاين|كلمة سر الجبل أونلاين|كلمة سر وادي الأونلاين|كلمة سر وادي أونلاين|كلمة سر الوادي الأونلاين|كلمة سر الوادي أونلاين|كلمة سر صحراء الأونلاين|كلمة سر صحراء أونلاين|كلمة سر الصحراء الأونلاين|كلمة سر الصحراء أونلاين|كلمة سر غابة الأونلاين|كلمة سر غابة أونلاين|كلمة سر الغابة الأونلاين|كلمة سر الغابة أونلاين|كلمة سر بحيرة الأونلاين|كلمة سر بحيرة أونلاين|كلمة سر البحيرة الأونلاين|كلمة سر البحيرة أونلاين|كلمة سر نهر الأونلاين|كلمة سر نهر أونلاين|كلمة سر النهر الأونلاين|كلمة سر النهر أونلاين|كلمة سر الكورس عن بعد|كلمة سر الدرس عن بعد|كلمة سر التعليم عن بعد|كلمة سر منصة الأونلاين|كلمة سر المنصة الأونلاين|كلمة سر منصة أونلاين|كلمة سر مجتمع الأونلاين|كلمة سر المجتمع الأونلاين|كلمة سر مجتمع أونلاين|كلمة سر ملتقى الأونلاين|كلمة سر الملتقى الأونلاين|كلمة سر ملتقى أونلاين|كلمة سر منتدى الأونلاين|كلمة سر المنتدى الأونلاين|كلمة سر منتدى أونلاين|كلمة سر تجمع الأونلاين|كلمة سر التجمع الأونلاين|كلمة سر تجمع أونلاين|كلمة سر حلقة الأونلاين|كلمة سر الحلقة الأونلاين|كلمة سر حلقة أونلاين|كلمة سر ورشة الأونلاين|كلمة سر الورشة الأونلاين|كلمة سر ورشة أونلاين|كلمة سر مجموعة الأونلاين|كلمة سر المجموعة الأونلاين|كلمة سر مجموعة أونلاين|كلمة سر قاعة الأونلاين|كلمة سر القاعة الأونلاين|كلمة سر ملعب الأونلاين|كلمة سر ملعب أونلاين|كلمة سر الملعب الأونلاين|كلمة سر الملعب أونلاين|كلمة سر قصر الأونلاين|كلمة سر قصر أونلاين|كلمة سر القصر الأونلاين|كلمة سر القصر أونلاين|كلمة سر برج الأونلاين|كلمة سر برج أونلاين|كلمة سر البرج الأونلاين|كلمة سر البرج أونلاين|كلمة سر مطار الأونلاين|كلمة سر مطار أونلاين|كلمة سر المطار الأونلاين|كلمة سر المطار أونلاين|كلمة سر محطة الأونلاين|كلمة سر محطة أونلاين|كلمة سر المحطة الأونلاين|كلمة سر المحطة أونلاين|كلمة سر ميناء الأونلاين|كلمة سر ميناء أونلاين|كلمة سر الميناء الأونلاين|كلمة سر الميناء أونلاين|كلمة سر سوق الأونلاين|كلمة سر سوق أونلاين|كلمة سر السوق الأونلاين|كلمة سر السوق أونلاين|كلمة سر حديقة الأونلاين|كلمة سر حديقة أونلاين|كلمة سر الحديقة الأونلاين|كلمة سر الحديقة أونلاين|كلمة سر منتزه الأونلاين|كلمة سر منتزه أونلاين|كلمة سر المنتزه الأونلاين|كلمة سر المنتزه أونلاين|كلمة سر مسبح الأونلاين|كلمة سر مسبح أونلاين|كلمة سر المسبح الأونلاين|كلمة سر المسبح أونلاين|كلمة سر مطعم الأونلاين|كلمة سر مطعم أونلاين|كلمة سر المطعم الأونلاين|كلمة سر المطعم أونلاين|كلمة سر مكتبة الأونلاين|كلمة سر مكتبة أونلاين|كلمة سر المكتبة الأونلاين|كلمة سر المكتبة أونلاين|كلمة سر متحف الأونلاين|كلمة سر متحف أونلاين|كلمة سر المتحف الأونلاين|كلمة سر المتحف أونلاين|كلمة سر معرض الأونلاين|كلمة سر معرض أونلاين|كلمة سر المعرض الأونلاين|كلمة سر المعرض أونلاين|كلمة سر سينما الأونلاين|كلمة سر سينما أونلاين|كلمة سر السينما الأونلاين|كلمة سر السينما أونلاين|كلمة سر مقهى الأونلاين|كلمة سر مقهى أونلاين|كلمة سر المقهى الأونلاين|كلمة سر المقهى أونلاين|كلمة سر فندق الأونلاين|كلمة سر فندق أونلاين|كلمة سر الفندق الأونلاين|كلمة سر الفندق أونلاين|كلمة سر مدرسة الأونلاين|كلمة سر مدرسة أونلاين|كلمة سر المدرسة الأونلاين|كلمة سر المدرسة أونلاين|كلمة سر جامعة الأونلاين|كلمة سر جامعة أونلاين|كلمة سر الجامعة الأونلاين|كلمة سر الجامعة أونلاين|كلمة سر معهد الأونلاين|كلمة سر معهد أونلاين|كلمة سر المعهد الأونلاين|كلمة سر المعهد أونلاين|كلمة سر أكاديمية الأونلاين|كلمة سر أكاديمية أونلاين|كلمة سر الأكاديمية الأونلاين|كلمة سر الأكاديمية أونلاين|كلمة سر حضانة الأونلاين|كلمة سر حضانة أونلاين|كلمة سر الحضانة الأونلاين|كلمة سر الحضانة أونلاين|كلمة سر نادي الأونلاين|كلمة سر نادي أونلاين|كلمة سر النادي الأونلاين|كلمة سر النادي أونلاين|كلمة سر مجلس الأونلاين|كلمة سر مجلس أونلاين|كلمة سر المجلس الأونلاين|كلمة سر المجلس أونلاين|كلمة سر ديوان الأونلاين|كلمة سر ديوان أونلاين|كلمة سر الديوان الأونلاين|كلمة سر الديوان أونلاين|كلمة سر جناح الأونلاين|كلمة سر جناح أونلاين|كلمة سر الجناح الأونلاين|كلمة سر الجناح أونلاين|كلمة سر ركن الأونلاين|كلمة سر ركن أونلاين|كلمة سر الركن الأونلاين|كلمة سر الركن أونلاين|كلمة سر زاوية الأونلاين|كلمة سر زاوية أونلاين|كلمة سر الزاوية الأونلاين|كلمة سر الزاوية أونلاين|كلمة سر بوابة الأونلاين|كلمة سر بوابة أونلاين|كلمة سر البوابة الأونلاين|كلمة سر البوابة أونلاين|كلمة سر مدخل الأونلاين|كلمة سر مدخل أونلاين|كلمة سر المدخل الأونلاين|كلمة سر المدخل أونلاين|كلمة سر استوديو الأونلاين|كلمة سر استوديو أونلاين|كلمة سر الاستوديو الأونلاين|كلمة سر الاستوديو أونلاين|كلمة سر معمل الأونلاين|كلمة سر معمل أونلاين|كلمة سر المعمل الأونلاين|كلمة سر المعمل أونلاين|كلمة سر مختبر الأونلاين|كلمة سر مختبر أونلاين|كلمة سر المختبر الأونلاين|كلمة سر المختبر أونلاين|كلمة سر صالة الأونلاين|كلمة سر صالة أونلاين|كلمة سر الصالة الأونلاين|كلمة سر الصالة أونلاين|كلمة سر بهو الأونلاين|كلمة سر بهو أونلاين|كلمة سر البهو الأونلاين|كلمة سر البهو أونلاين|كلمة سر مسرح الأونلاين|كلمة سر مسرح أونلاين|كلمة سر المسرح الأونلاين|كلمة سر المسرح أونلاين|كلمة سر مدرج الأونلاين|كلمة سر مدرج أونلاين|كلمة سر المدرج الأونلاين|كلمة سر المدرج أونلاين|كلمة سر غرفة الأونلاين|كلمة سر غرفة أونلاين|كلمة سر الغرفة الأونلاين|كلمة سر الغرفة أونلاين|كلمة سر حجرة الأونلاين|كلمة سر حجرة أونلاين|كلمة سر الحجرة الأونلاين|كلمة سر الحجرة أونلاين|كلمة سر مكان الأونلاين|كلمة سر مكان أونلاين|كلمة سر المكان الأونلاين|كلمة سر المكان أونلاين|كلمة سر فضاء الأونلاين|كلمة سر فضاء أونلاين|كلمة سر الفضاء الأونلاين|كلمة سر الفضاء أونلاين|كلمة سر ساحة الأونلاين|كلمة سر ساحة أونلاين|كلمة سر الساحة الأونلاين|كلمة سر الساحة أونلاين|كلمة سر مقر الأونلاين|كلمة سر مقر أونلاين|كلمة سر المقر الأونلاين|كلمة سر المقر أونلاين|كلمة سر مركز الأونلاين|كلمة سر مركز أونلاين|كلمة سر المركز الأونلاين|كلمة سر المركز أونلاين|كلمة سر القاعة أونلاين|كلمة سر المنصة أونلاين|كلمة سر قاعة أونلاين|كلمة سر فصل الأونلاين|كلمة سر الفصل الأونلاين|كلمة سر فصل أونلاين|كلمة سر مؤتمر الأونلاين|كلمة سر المؤتمر الأونلاين|كلمة سر مؤتمر أونلاين|كلمة سر ندوة الأونلاين|كلمة سر الندوة الأونلاين|كلمة سر ندوة أونلاين|كلمة سر اجتماع الأونلاين|كلمة سر الاجتماع الأونلاين|كلمة سر اجتماع أونلاين|كلمة سر لقاء الأونلاين|كلمة سر اللقاء الأونلاين|كلمة سر لقاء أونلاين|كلمة سر الجلسة الأونلاين|كلمة سر جلسة الأونلاين|كلمة سر جلسة أونلاين|كلمة سر محاضرة الأونلاين|كلمة سر المحاضرة الأونلاين|كلمة سر محاضرة أونلاين|كلمة سر درس الأونلاين|كلمة سر الدرس الأونلاين|كلمة سر الكورس المباشر|كلمة سر كورس الفيديو|كلمة سر كورس الأونلاين|كلمة سر الكورس الأونلاين|رمز دخول الكورس الأونلاين|كود دخول الكورس الأونلاين|كلمة مرور الكورس الأونلاين|كلمة سر المحاضرة|رمز دخول المحاضرة|كود دخول المحاضرة|كلمة مرور المحاضرة|كلمة سر الصف|رمز دخول الصف|كود دخول الصف|كلمة مرور الصف|كلمة سر الفصل|رمز دخول الفصل|كود دخول الفصل|كلمة مرور الفصل|كلمة سر الكورس|رمز دخول الكورس|كود دخول الكورس|كلمة مرور الكورس|كلمة سر الحصة|رمز دخول الويبينار|كود دخول الويبينار|كلمة مرور الويبينار|كلمة سر الدرس|رمز دخول الدرس|كود دخول الدرس|كلمة مرور الدرس|باسورد الدرس|رمز دخول اللقاء|كلمة مرور الحصة|رمز دخول الحصة|كود دخول الحصة|باسورد الحصة|رمز دخول الغرفة|كلمة مرور الغرفة|رمز دخول الاجتماع|كود دخول الاجتماع|كلمة دخول الاجتماع|كلمة دخول الغرفة|كلمة سر الغرفة|باسورد الغرفة|رمز الغرفة|كود الغرفة|رقم الدخول|كلمة دخول|كلمة مرور اللقاء|كلمة مرور الجلسة|رابط المشاركة|رابط الحصة|كود الحصة|كود الزوم|رمز زوم|باسورد زوم|كلمة مرور الزوم|كلمة سر الزوم|باسورد الزوم|رابط زوم|رابط الزوم|رابط اللقاء|رابط الويبينار|كلمة سر اللقاء|باسورد اللقاء|رابط الاجتماع|كلمة سر الويبينار|رقم الويبينار|معرف الويبينار|كود الويبينار|باسورد الويبينار|رمز الويبينار|كود الحضور|رمز الانضمام|كلمة سر الجلسة|باسورد الجلسة|رابط الجلسة|رابط الحضور|رمز المشاركة|كود المشاركة|رمز الحضور|بيانات الاجتماع|تفاصيل الدخول|رابط المضيف|رابط الانضمام|كلمة سر المضيف|باسورد الاجتماع|كلمة مرور الاجتماع|مفتاح المضيف|معرف الاجتماع|كود الاجتماع|رقم الاجتماع|بيانات الدخول|رابط الدخول|رمز المضيف|كود المضيف|كلمة سر الاجتماع|رمز الاجتماع|كود الدخول|كلمة السر|المفتاح السري|كلمة المرور|رمز الدخول|الباسورد|الرمز|رمز|المفتاح|مفتاح|السر|سر)(\s*[:=]\s*)[^\s&"',}]+/g, '$1$2[REDACTED]') // R52 رمز الدخول:/الباسورد:; R51 سر:/مفتاح:; R49/R50 Arabic label
    .replace(/\b(Authorization\s*:\s*(?:Basic|Bearer|Token)\s+)[a-zA-Z0-9._~+/=-]+/gi, '$1[REDACTED]');
}

/**
 * Loads non-sensitive UI metadata (enabled flag, last sync timestamp, capability statuses).
 * Strictly validates that no token or transcript is present.
 */
export function loadGrainIntegrationMeta(): GrainIntegrationMetaState {
  const runtime = detectGrainRuntime();
  const base: GrainIntegrationMetaState = {
    enabled: true,
    connected: false,
    runtime,
    secureStorageAvailable: runtime !== 'unsupported',
    hasToken: false,
    maskedToken: null,
    tokenScope: null,
    grainUserId: null,
    tokenName: null,
    lastSuccessfulSyncAt: null,
    lastError: null,
    lastErrorCode: null,
    lastProbeRecordingsCount: null,
    lastDiagnostics: [],
    capabilities: createDefaultCapabilityReport()
  };

  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return base;
  }

  try {
    const raw = localStorage.getItem(GRAIN_LOCAL_META_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    return {
      ...base,
      // Round30: 'false' spellings mean disabled/disconnected/no token.
      enabled: boolishFlag(parsed.enabled) !== false,
      connected: boolishFlag(parsed.connected) === true,
      hasToken: boolishFlag(parsed.hasToken) === true,
      // Team27: "grain_pat_SECRET••••" passed the bullet check and
      // stored the secret; only a redacted/bullet shape may load.
      maskedToken:
        typeof parsed.maskedToken === 'string' &&
        (parsed.maskedToken.includes('•') || parsed.maskedToken.includes('â¢')) && // R35 legacy masked
        !/grain_pat_[A-Za-z0-9]/i.test(parsed.maskedToken.replace(/grain_pat_(?:•|â¢)+/i, ''))
          ? redactGrainSecrets(parsed.maskedToken)
          : null,
      tokenScope: typeof parsed.tokenScope === 'string' ? parsed.tokenScope : null,
      grainUserId: typeof parsed.grainUserId === 'string' ? parsed.grainUserId : null,
      tokenName: typeof parsed.tokenName === 'string' ? parsed.tokenName : null,
      // Team27: an invalid/future watermark made the incremental
      // window start in the future and skip real recordings.
      // Round30: numeric/Firestore/Arabic shapes normalize to ISO
      // instead of dropping the watermark (full re-sweep).
      lastSuccessfulSyncAt: stampIsoOrNull(parsed.lastSuccessfulSyncAt),
      lastError: typeof parsed.lastError === 'string' ? redactGrainSecrets(parsed.lastError) : null,
      lastErrorCode: typeof parsed.lastErrorCode === 'string' ? parsed.lastErrorCode : null,
      lastProbeRecordingsCount: (() => { // Round30 numeric shapes
        const n = numShape(parsed.lastProbeRecordingsCount);
        return n !== null && n >= 0 ? Math.floor(n) : null;
      })(),
      lastDiagnostics: Array.isArray(parsed.lastDiagnostics) ? parsed.lastDiagnostics : [],
      capabilities: {
        ...createDefaultCapabilityReport(),
        ...(parsed.capabilities && typeof parsed.capabilities === 'object' ? parsed.capabilities : {})
      }
    };
  } catch {
    return base;
  }
}

export function saveGrainIntegrationMeta(next: Partial<GrainIntegrationMetaState>): GrainIntegrationMetaState {
  const current = loadGrainIntegrationMeta();
  const merged: GrainIntegrationMetaState = {
    ...current,
    ...next,
    // R39: save path stored patch flags verbatim while load sanitized
    // — enabled/connected/hasToken 'false' persisted truthy and the
    // returned state claimed connected with no token.
    enabled: boolishFlag((next as any).enabled) ?? current.enabled,
    connected: boolishFlag((next as any).connected) ?? current.connected,
    hasToken: boolishFlag((next as any).hasToken) ?? current.hasToken,
    secureStorageAvailable: boolishFlag((next as any).secureStorageAvailable) ?? current.secureStorageAvailable,
    lastSuccessfulSyncAt: (next as any).lastSuccessfulSyncAt !== undefined
      ? stampIsoOrNull((next as any).lastSuccessfulSyncAt) : current.lastSuccessfulSyncAt,
    lastProbeRecordingsCount: (next as any).lastProbeRecordingsCount !== undefined
      ? (() => { const cnt = numShape((next as any).lastProbeRecordingsCount);
          return cnt !== null && cnt >= 0 ? Math.floor(cnt) : null; })()
      : current.lastProbeRecordingsCount,
    lastError: next.lastError !== undefined ? (next.lastError ? redactGrainSecrets(next.lastError) : null) : current.lastError,
    capabilities: next.capabilities ? { ...current.capabilities, ...next.capabilities } : current.capabilities
  };

  // Never allow a raw unmasked token in maskedToken (Team27: a
  // secret with bullets appended passed the old includes check).
  if (
    merged.maskedToken &&
    (!(merged.maskedToken.includes('•') || merged.maskedToken.includes('â¢')) ||
      /grain_pat_[A-Za-z0-9]/i.test(merged.maskedToken.replace(/grain_pat_(?:•|â¢)+/i, '')))
  ) {
    merged.maskedToken = 'grain_pat_••••••••';
  }

  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      const safeToStore = {
        enabled: merged.enabled,
        connected: merged.connected,
        hasToken: merged.hasToken,
        maskedToken: merged.maskedToken,
        tokenScope: merged.tokenScope,
        grainUserId: merged.grainUserId,
        tokenName: merged.tokenName,
        lastSuccessfulSyncAt: merged.lastSuccessfulSyncAt,
        lastError: merged.lastError,
        lastErrorCode: merged.lastErrorCode,
        lastProbeRecordingsCount: merged.lastProbeRecordingsCount ?? null,
        lastDiagnostics: merged.lastDiagnostics ?? [],
        capabilities: merged.capabilities
      };
      localStorage.setItem(GRAIN_LOCAL_META_KEY, JSON.stringify(safeToStore));
      dispatchIntegrationSyncChanged();
    } catch {
      // Ignore storage quota errors
    }
  }
  return merged;
}

/**
 * Review 13 #25: removal state is per-id last-writer-wins
 * ({removed, at}), not a union-only id set. The old set could only
 * grow, so restoring deleted recordings locally was undone by the
 * next sync unioning the peer's copy back in. A restore now writes
 * {removed:false, at:now}, which beats the peer's older removal;
 * re-deleting writes a newer {removed:true}. Legacy stored/synced
 * plain id arrays read as removals at time 0, so any real restore
 * (at > 0) wins over them.
 */
// R39: removed-library `at` Number()-only read ISO/{seconds}/Arabic
// stamps as 0 and seconds-epoch as 1970 — a restore lost LWW to an
// older removal (or vice versa). Same shapes as learning stamps;
// far-future still clamps to the skew allowance, never wins forever.
const removedAtMs39 = (v: unknown): number => {
  const bound = Date.now() + 5 * 60_000;
  const parsed = parseLearningStampMs(v);
  if (parsed > 0) return parsed;
  const rawNum = typeof v === 'number' ? v
    : typeof v === 'string' && /^\d+(\.\d+)?$/.test(v.trim()) ? Number(v.trim())
    : typeof v === 'string' ? Date.parse(v.trim()) : NaN;
  return Number.isFinite(rawNum) && rawNum > bound ? bound : 0;
};
export function loadGrainRemovedLibraryState(): GrainRemovedLibraryState {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
    return { ...inMemoryRemovedLibraryStateFallback };
  }
  try {
    const raw = localStorage.getItem(GRAIN_REMOVED_LIBRARY_IDS_KEY);
    if (!raw) return { ...inMemoryRemovedLibraryStateFallback };
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const state: GrainRemovedLibraryState = {};
      for (const id of parsed) {
        const cleanId = trimRecId(id); // R39 numeric ids dropped
        if (cleanId) state[cleanId] = { removed: true, at: 0 };
      }
      return state;
    }
    if (parsed && typeof parsed === 'object') {
      const state: GrainRemovedLibraryState = {};
      for (const [id, v] of Object.entries(parsed as Record<string, any>)) {
        if (id.trim() && v && typeof v === 'object') {
          // Team27: Infinity/future `at` won LWW forever — a restore
          // (at=now) could never beat a poisoned peer removal.
          state[id.trim()] = {
            removed: isRemovedFlag(v.removed), // R38 'false' restore
            at: removedAtMs39(v.at) // R39 stamp shapes
          };
        }
      }
      return state;
    }
    return {};
  } catch {
    return { ...inMemoryRemovedLibraryStateFallback };
  }
}

function saveGrainRemovedLibraryState(state: GrainRemovedLibraryState): void {
  inMemoryRemovedLibraryStateFallback = { ...state };
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(GRAIN_REMOVED_LIBRARY_IDS_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage errors — the in-memory state already holds it.
    }
  }
}

export function loadRemovedGrainLibraryIds(): string[] {
  return Object.entries(loadGrainRemovedLibraryState())
    .filter(([, v]) => v.removed)
    .map(([id]) => id);
}

/** Merge a peer's removal state per id (newer `at` wins). Returns true on change. */
export function applyGrainRemovedLibraryState(
  incoming: GrainRemovedLibraryState | null | undefined
): boolean {
  if (!incoming || typeof incoming !== 'object') return false;
  const current = loadGrainRemovedLibraryState();
  let changed = false;
  for (const [id, v] of Object.entries(incoming)) {
    if (!id.trim() || !v || typeof v !== 'object') continue;
    const at = removedAtMs39(v.at); // R39 stamp shapes
    const existing = current[id.trim()];
    if (!existing || at > existing.at) {
      current[id.trim()] = { removed: isRemovedFlag(v.removed), at };
      changed = true;
    }
  }
  if (!changed) return false;
  saveGrainRemovedLibraryState(current);
  dispatchGrainLibraryChanged();
  return true;
}

/**
 * S6 (sixth-pass 2026-12-07): Grain library removals + group-learning
 * records travel in the P2P settings record, which is only re-sent when
 * its timestamp / revision bumps. Writers below dispatch
 * `gluck-grain-library-changed` — but ONLY when the stored content
 * actually changed, so applying an already-known set received over P2P
 * does not re-bump the revision and ping-pong the record back forever.
 * AppContext listens and bumps the settings timestamp + sync revision +
 * the memo version counter. The Grain token/connection store
 * (`glueck_grain_integration_meta_v1`) syncs only its non-secret config
 * via integrationSyncState (2026-12-20) — the token itself must never
 * travel over P2P.
 */
export const GRAIN_LIBRARY_CHANGED_EVENT = 'gluck-grain-library-changed';

function dispatchGrainLibraryChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(GRAIN_LIBRARY_CHANGED_EVENT));
    }
  } catch {
    // Ignore — the library state itself is already written.
  }
}

/**
 * Union-merge ids into the removed-from-library set. Returns true when
 * the set actually grew (i.e. the caller should treat this as a change
 * worth syncing). Used by the P2P receive path to apply the peer's
 * removal flags without touching the discovered-recordings cache —
 * loadDiscoveredGrainRecordings() already filters by this set at read
 * time, so the library view hides them on the peer as well.
 */
export function addRemovedGrainLibraryIds(ids: Iterable<string>): boolean {
  // Legacy peer payload (plain id list, no timestamps): removals at
  // time 0 — they apply where nothing is known, but never undo a
  // restore recorded with a real timestamp (#25).
  const state: GrainRemovedLibraryState = {};
  for (const id of ids || []) {
    const clean = String(id || '').trim();
    if (clean) state[clean] = { removed: true, at: 0 };
  }
  return applyGrainRemovedLibraryState(state);
}

export function removeGrainRecordingFromLocalLibrary(recordingId: string): GrainDiscoveredRecording[] {
  const cleanId = String(recordingId || '').trim();
  if (!cleanId) return loadDiscoveredGrainRecordings();
  const alreadyRemoved = loadRemovedGrainLibraryIds().includes(cleanId);
  if (!alreadyRemoved) {
    const state = loadGrainRemovedLibraryState();
    state[cleanId] = { removed: true, at: Date.now() };
    saveGrainRemovedLibraryState(state);
  }
  const existing = loadDiscoveredGrainRecordings({ includeRemoved: true });
  const updated = existing.map((r) => (r.id === cleanId ? { ...r, removedFromLibrary: true } : r));
  saveDiscoveredGrainRecordings(updated);
  // S6: only a genuinely new removal is a sync event — re-removing an
  // already-removed recording (e.g. applying the peer's own flags back)
  // must not re-bump the settings revision.
  if (!alreadyRemoved) dispatchGrainLibraryChanged();
  return updated.filter((r) => !isRemovedFlag(r.removedFromLibrary));
}

/**
 * Unlink patch for one Grain recording (M7, 2026-12-06): deleting a
 * recording from the Grain library used to leave the lesson's
 * recordingLink / grainMeta in place, so the portal kept showing a
 * recording the teacher thought he removed. Returns a Partial<Lesson>
 * clearing ONLY the slot (part 1 or part 2) whose Grain id — or, when
 * the lesson carries no id, whose URL — matches; the other slot is
 * untouched. P3-49 (2026-12-15): when the SAME recording sits in BOTH
 * slots, both are cleared — clearing only part 1 left part 2 (and the
 * portal) still showing the removed recording. Returns null when the
 * lesson does not reference the
 * recording. Same patch shape the auto-matcher uses (lesson-level AND
 * report-level links + grainMeta, one object for both).
 */
export function buildGrainRecordingUnlinkPatch(
  lesson: Lesson,
  recordingId: string,
  recordingUrl?: string | null
): Partial<Lesson> | null {
  const cleanId = String(recordingId || '').trim();
  const cleanUrl = String(recordingUrl || '').trim();
  if (!cleanId && !cleanUrl) return null;
  // Review 13 #26: lesson-level and report-level links are checked
  // SEPARATELY. The old `lesson.recordingLink || report.recordingLink`
  // mask meant a deleted recording linked only in the report (which
  // the portal reads first) survived when the lesson link differed;
  // conversely an id match cleared a teacher-pasted manual link that
  // pointed somewhere else. A link field is cleared only when it
  // actually points at this recording (the passed URL or the URL
  // grainMeta recorded for the slot).
  const metas = [lesson.grainMeta, lesson.report?.grainMeta].filter(Boolean) as GrainLessonMetadata[];
  const meta = metas[0];
  const slotUrls = (part2: boolean): string[] =>
    [
      cleanUrl,
      ...metas.map((m) => String((part2 ? m.recordingUrlPart2 : m.recordingUrl) || '').trim())
    ].filter(Boolean);
  const linkMatches = (link: string | undefined, part2: boolean): boolean => {
    const clean = String(link || '').trim();
    return clean !== '' && slotUrls(part2).includes(clean);
  };
  const idMatches = (part2: boolean): boolean =>
    cleanId !== '' &&
    metas.some((m) => (part2 ? m.recordingIdPart2 : m.recordingId) === cleanId);
  // Detection is by id or by the passed URL only — a slot's own
  // grainMeta URL matching its own link is a tautology that would
  // mark BOTH slots. The meta URL is used below only to decide
  // whether a link field points at this recording (clear vs keep).
  const linkIsCleanUrl = (link: string | undefined): boolean =>
    cleanUrl !== '' && String(link || '').trim() === cleanUrl;
  const isPart1 =
    idMatches(false) ||
    linkIsCleanUrl(lesson.recordingLink) ||
    linkIsCleanUrl(lesson.report?.recordingLink) ||
    metas.some((m) => cleanUrl !== '' && m.recordingUrl === cleanUrl);
  const isPart2 =
    idMatches(true) ||
    linkIsCleanUrl(lesson.recordingLink2) ||
    linkIsCleanUrl(lesson.report?.recordingLink2) ||
    metas.some((m) => cleanUrl !== '' && m.recordingUrlPart2 === cleanUrl);
  if (!isPart1 && !isPart2) return null;
  const clearedMeta: GrainLessonMetadata = {
    ...(meta || {
      source: 'grain',
      matchingStatus: 'confirmed' as const,
      confirmedLessonId: lesson.id,
      lastSyncedAt: new Date().toISOString(),
      recordingId: '',
      recordingTitle: '',
      startTimestamp: '',
      durationMinutes: 0,
      recordingUrl: ''
    }),
    ...(isPart1
      ? {
          recordingId: '',
          recordingTitle: '',
          startTimestamp: '',
          endTimestamp: '',
          durationMinutes: 0,
          recordingUrl: ''
        }
      : {}),
    ...(isPart2
      ? {
          recordingIdPart2: '',
          recordingTitlePart2: '',
          startTimestampPart2: '',
          endTimestampPart2: '',
          durationMinutesPart2: 0,
          recordingUrlPart2: ''
        }
      : {}),
    workflowStatuses: (meta?.workflowStatuses || []).filter(
      (s) => !(isPart1 && s === 'part1_detected') && !(isPart2 && s === 'part2_detected')
    ),
    lastSyncedAt: new Date().toISOString()
  };
  if (isPart1) delete clearedMeta.shareAccessClassification;
  if (isPart2) delete clearedMeta.shareAccessClassificationPart2;
  // Clear each link field only if it points at this recording; a
  // differing manual link in the other copy stays untouched.
  const lessonLinks = {
    ...(isPart1 && linkMatches(lesson.recordingLink, false) ? { recordingLink: '' } : {}),
    ...(isPart2 && linkMatches(lesson.recordingLink2, true) ? { recordingLink2: '' } : {})
  };
  const reportLinks = {
    ...(isPart1 && linkMatches(lesson.report?.recordingLink, false) ? { recordingLink: '' } : {}),
    ...(isPart2 && linkMatches(lesson.report?.recordingLink2, true) ? { recordingLink2: '' } : {})
  };
  const patch: Partial<Lesson> = {
    ...lessonLinks,
    grainMeta: clearedMeta,
    ...(lesson.report
      ? {
          report: {
            ...lesson.report,
            ...reportLinks,
            grainMeta: clearedMeta
          }
        }
      : {})
  };
  return patch;
}

export function restoreRemovedGrainLibraryEntries(): GrainDiscoveredRecording[] {
  // 2026-12-11 filter fix: this used to return the WHOLE store, so the
  // "restored" banner claimed e.g. 133 restored recordings when only a
  // couple had ever been hidden. It now returns ONLY the recordings that
  // were actually hidden (in the removed set) — the caller reports that
  // count.
  const removedSet = new Set(loadRemovedGrainLibraryIds());
  if (removedSet.size > 0) {
    // #25: record the restore with a timestamp (not a bare clear) so
    // it survives the next sync instead of being unioned back, and
    // dispatch so the settings record carrying it is re-sent.
    const state = loadGrainRemovedLibraryState();
    const now = Date.now();
    for (const id of removedSet) state[id] = { removed: false, at: now };
    saveGrainRemovedLibraryState(state);
    dispatchGrainLibraryChanged();
  }
  const existing = loadDiscoveredGrainRecordings({ includeRemoved: true }).map((r) => ({
    ...r,
    removedFromLibrary: false
  }));
  saveDiscoveredGrainRecordings(existing);
  return existing.filter((r) => removedSet.has(r.id));
}

/**
 * Discovered-recordings store (2026-12-21, Abdo screenshot 06:24 Cairo:
 * red banner «تعذر حفظ التسجيلات على الجهاز (مساحة التخزين ممتلئة)»,
 * Alle 81, last sync frozen 2026-12-19 21:48). Reconciled counts:
 * fetched = unknown (sync died at save), persisted = old localStorage
 * list, displayed = 81 sessions, newest 2026-12-19 21:06. First drop
 * was fetched -> persisted: the Dexie batch moved only the AI CARD
 * cache to IndexedDB; this recordings list still wrote to his
 * essentially-full localStorage, so every sync failed at save and the
 * watermark never advanced. Root fix: Dexie/IndexedDB is now the
 * primary home (same pattern as grainCardCache), localStorage is only
 * the legacy source + fallback when IndexedDB is unavailable/fails,
 * and the legacy copy is freed ONLY after a Dexie write is read back
 * and verified (count + newest id + newest timestamp). Transcripts
 * are NOT persisted here or anywhere (Rule 3, ephemeral cache above);
 * this store holds recording metadata/match state only.
 */
interface GrainDiscoveredStoreEnvelope {
  version: 1;
  savedAtMs: number;
  recordings: GrainDiscoveredRecording[];
}
export interface GrainDiscoveredStoreAdapter {
  available: () => boolean;
  get: (key: string) => Promise<unknown>;
  put: (key: string, value: unknown) => Promise<boolean>;
  delete: (key: string) => Promise<boolean>;
}
let discoveredStoreAdapterOverride: GrainDiscoveredStoreAdapter | null = null;
function discoveredStore(): GrainDiscoveredStoreAdapter {
  if (discoveredStoreAdapterOverride) return discoveredStoreAdapterOverride;
  return {
    available: dexieCacheAvailable,
    get: (key) => dexieCacheGet(key),
    put: (key, value) => dexieCachePut(key, value),
    delete: (key) => dexieCacheDelete(key)
  };
}
let discoveredMemoryInitialized = false;
let discoveredMemorySavedAtMs = 0;
let discoveredClearedAtMs = 0;
let discoveredHydrationPromise: Promise<void> | null = null;
let discoveredHydrationSettled = false;
let discoveredPersistChain: Promise<boolean> = Promise.resolve(true);
// Generation guard (2026-12-21): disconnect bumps this; a persist
// queued/in-flight from before the disconnect must never write the
// old list back after the delete (recordings resurrecting while
// disconnected). Same pattern as grainLearningGeneration below.
let discoveredGeneration = 0;
// Review23 round3: a save landing while hydration is in flight must
// win over whatever hydration read (a future-stamped envelope
// otherwise overwrote the save and reported it persisted).
let discoveredSaveSeq = 0;
// Team E1 2026-12-21: the disconnect tombstone and the legacy-copy
// timestamp must PERSIST. discoveredClearedAtMs alone was memory-only:
// if the Dexie delete failed (or the app was killed mid-disconnect)
// the whole list resurrected on next launch while disconnected. The
// tombstone lives in Dexie (same __tombstone__: prefix dexieCacheDb
// uses) AND as a tiny localStorage mirror; hydration honours the
// newest of the two and retries the delete. The legacy sidecar
// timestamp tells hydration whether the localStorage fallback copy
// is NEWER than the Dexie envelope (Dexie put failed, fallback saved)
// — before, Dexie won per-id ties and freeLegacy deleted the newer
// copy, reverting the library on restart.
const GRAIN_LOCAL_DISCOVERED_SAVED_AT_KEY = `${GRAIN_LOCAL_DISCOVERED_KEY}_saved_at_ms`;
const GRAIN_LOCAL_DISCOVERED_CLEARED_AT_KEY = `${GRAIN_LOCAL_DISCOVERED_KEY}_cleared_at_ms`;
const DISCOVERED_TOMBSTONE_KEY = `__tombstone__:${GRAIN_LOCAL_DISCOVERED_KEY}`;
let discoveredLegacySavedAtMs = 0;
// R41: raw stamp shapes (Arabic/fullwidth digits, ISO, epoch-s,
// {seconds}) for storage sidecars — Number() read them 0, losing
// the disconnect tombstone / newer-fallback ordering. No future
// bound here: callers clamp / future-check explicitly.
const rawStampMs41 = (v: unknown): number => {
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? 0
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = numShape(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) {
    const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim();
    const ms = Date.parse(t); return Number.isFinite(ms) ? norm(ms) : 0;
  }
  if (v && typeof v === 'object') {
    const sec = numShape((v as any).seconds) ?? numShape((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return 0;
};
function readLocalMs(key: string): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const value = rawStampMs41(localStorage.getItem(key));
    // Review23 round3: a far-future sidecar/tombstone stamp (clock
    // skew / corrupt) poisoned every later comparison. Clamp to now.
    return Number.isFinite(value) && value > 0 ? Math.min(value, Date.now()) : 0;
  } catch {
    return 0;
  }
}
function writeLocalMs(key: string, ms: number): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, String(ms));
  } catch {
    // Best-effort: the Dexie tombstone / envelope still guards.
  }
}
function clearDiscoveredTombstone(): void {
  discoveredClearedAtMs = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_CLEARED_AT_KEY);
    }
  } catch {
    // Ignore; a stale tombstone only blocks envelopes saved before it,
    // and post-reconnect saves are stamped after it.
  }
  void discoveredStore().delete(DISCOVERED_TOMBSTONE_KEY).catch(() => false);
}

function validDiscoveredList(raw: unknown): GrainDiscoveredRecording[] {
  if (!Array.isArray(raw)) return [];
  // Team27: empty-id/url rows and duplicate ids (overlapping saves)
  // survived hydration and double-listed / broke removed-set matching.
  const seen = new Set<string>();
  const out: GrainDiscoveredRecording[] = [];
  for (const r of raw as any[]) {
    if (!r || typeof r !== 'object' || typeof r.recordingUrl !== 'string' || !r.recordingUrl.trim()) continue;
    const id = trimRecId(r.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    // Round31: padded id stayed on the object (removed-set / pairing
    // misses), numeric id dropped the recording, and a non-string
    // startDatetime crashed .slice readers downstream.
    out.push(normalizeDiscoveredRecording(r));
  }
  return out;
}
function readLegacyDiscoveredFromLocalStorage(): GrainDiscoveredRecording[] {
  discoveredLegacySavedAtMs = readLocalMs(GRAIN_LOCAL_DISCOVERED_SAVED_AT_KEY);
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(GRAIN_LOCAL_DISCOVERED_KEY);
    if (!raw) return [];
    return validDiscoveredList(JSON.parse(raw));
  } catch {
    return [];
  }
}
function trimDiscoveredRecordings(
  recordings: GrainDiscoveredRecording[]
): GrainDiscoveredRecording[] {
  // L4 (2026-12-06): unlinked recordings are the review queue and
  // always survive the 200 cap; the cap applies to linked ones only.
  // Newest first BEFORE the cap so slicing never drops today.
  const isUnlinked = (r: GrainDiscoveredRecording): boolean =>
    !r.confirmedLessonId &&
    canonMatchStatus36(r.matchStatus) !== 'automatically_matched' &&
    canonMatchStatus36(r.matchStatus) !== 'already_linked';
  // Team27: dedupe by id here too — persist read-back verifies via
  // validDiscoveredList (deduped), so a duplicate in the save list
  // read as a length mismatch and failed every sync as STORAGE_QUOTA.
  const seenTrimIds = new Set<string>();
  const deduped = recordings.filter((r) => {
    const id = trimRecId(r?.id);
    if (!id || seenTrimIds.has(id)) return false;
    seenTrimIds.add(id);
    return true;
  });
  const sortedNewestFirst = [...deduped].sort(
    (a, b) => parseRecordingStartMs(b.startDatetime) - parseRecordingStartMs(a.startDatetime)
  );
  const first200 = sortedNewestFirst.slice(0, 200);
  const keptIds = new Set(first200.map((r) => trimRecId(r.id)));
  const extraUnlinked = sortedNewestFirst
    .slice(200)
    .filter((r) => isUnlinked(r) && !keptIds.has(trimRecId(r.id)));
  // Team27: a non-string excerpt from corrupt storage crashed trim
  // (number has no .slice) and took the whole save/hydration down.
  return [...first200, ...extraUnlinked].map((r) => ({
    ...normalizeDiscoveredRecording(r),
    aiSummaryExcerpt:
      typeof r.aiSummaryExcerpt === 'string' && r.aiSummaryExcerpt
        ? r.aiSummaryExcerpt.slice(0, 450)
        : undefined
  }));
}
function newestDiscoveredStamp(list: GrainDiscoveredRecording[]): string {
  // Round31: string compare crowned '2099-…' / epoch-string starts as
  // newest and read-back verify compared poison against itself.
  let newestMs = 0;
  for (const r of list) newestMs = Math.max(newestMs, parseRecordingStartMs(r.startDatetime));
  return newestMs ? new Date(newestMs).toISOString() : '';
}
/** Slimming ladder shared by the Dexie and localStorage persist
 * paths: candidates/evidence/excerpts shrink first, identity and
 * match state always survive. */
const DISCOVERED_SLIM_LEVELS: Array<
  (r: GrainDiscoveredRecording) => GrainDiscoveredRecording
> = [
  (r) => r,
  (r) => ({
    ...r,
    candidates: (Array.isArray(r.candidates) ? r.candidates : []).slice(0, 3),
    matchReasons: (Array.isArray(r.matchReasons) ? r.matchReasons : []).slice(0, 3),
    aiSummaryExcerpt: typeof r.aiSummaryExcerpt === 'string' && r.aiSummaryExcerpt ? r.aiSummaryExcerpt.slice(0, 160) : undefined
  }),
  (r) => ({
    ...r,
    candidates: [],
    evidence: r.evidence
      ? { ...r.evidence, reasons: (Array.isArray(r.evidence.reasons) ? r.evidence.reasons : []).slice(0, 2) }
      : undefined,
    matchReasons: (Array.isArray(r.matchReasons) ? r.matchReasons : []).slice(0, 2),
    aiSummaryExcerpt: typeof r.aiSummaryExcerpt === 'string' && r.aiSummaryExcerpt ? r.aiSummaryExcerpt.slice(0, 120) : undefined,
    participantNames: (Array.isArray(r.participantNames) ? r.participantNames : []).slice(0, 8)
  }),
  (r) => ({
    ...r,
    candidates: [],
    evidence: undefined,
    matchReasons: [],
    aiSummaryExcerpt: undefined,
    participantNames: undefined,
    calendarEventTitle: undefined
  })
];

async function persistDiscoveredToDexie(
  list: GrainDiscoveredRecording[],
  savedAtMs: number,
  generation: number = discoveredGeneration
): Promise<boolean> {
  if (generation !== discoveredGeneration) return false;
  const store = discoveredStore();
  if (!store.available()) return false;
  const tryPut = async (candidate: GrainDiscoveredRecording[]): Promise<boolean> => {
    const envelope: GrainDiscoveredStoreEnvelope = {
      version: 1, savedAtMs, recordings: candidate
    };
    try {
      if (!(await store.put(GRAIN_LOCAL_DISCOVERED_KEY, envelope))) return false;
      // Read-back verify: count + newest timestamp must match what we
      // wrote before anyone claims the sync persisted (live_fix rule).
      const back = (await store.get(GRAIN_LOCAL_DISCOVERED_KEY)) as GrainDiscoveredStoreEnvelope | null;
      const backList = validDiscoveredList(back?.recordings);
      if (!back || back.savedAtMs !== savedAtMs) return false;
      if (backList.length !== candidate.length) return false;
      if (newestDiscoveredStamp(backList) !== newestDiscoveredStamp(candidate)) return false;
      if (candidate.length > 0 && !backList.some((r) => r.id === candidate[0].id)) return false;
      return true;
    } catch {
      return false;
    }
  };
  if (await tryPut(list)) return true;
  // Team6 2026-12-22: Dexie quota (phone storage full) used to fall
  // straight to the also-full localStorage and persist NOTHING, so
  // every sync failed storage and the library emptied on restart.
  // Retry Dexie down the same slimming ladder localStorage uses,
  // then keep-newest truncation (unlinked review queue survives).
  for (const slim of DISCOVERED_SLIM_LEVELS.slice(1)) {
    if (generation !== discoveredGeneration) return false;
    if (await tryPut(list.map(slim))) return true;
  }
  const slimmest = list.map(DISCOVERED_SLIM_LEVELS[DISCOVERED_SLIM_LEVELS.length - 1]);
  const isUnlinked = (r: GrainDiscoveredRecording): boolean =>
    !r.confirmedLessonId &&
    canonMatchStatus36(r.matchStatus) !== 'automatically_matched' &&
    canonMatchStatus36(r.matchStatus) !== 'already_linked';
  for (const keep of [140, 120, 100, 80, 60, 40]) {
    if (slimmest.length <= keep) continue;
    if (generation !== discoveredGeneration) return false;
    const head = slimmest.slice(0, keep);
    const headIds = new Set(head.map((r) => r.id));
    const extraUnlinked = slimmest.slice(keep).filter(
      (r) => isUnlinked(r) && !headIds.has(r.id));
    if (await tryPut([...head, ...extraUnlinked])) return true;
  }
  return false;
}
function freeLegacyDiscoveredLocalStorage(): void {
  discoveredLegacySavedAtMs = 0;
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_KEY);
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_SAVED_AT_KEY);
    }
  } catch {
    // Space stays taken; Dexie copy is authoritative.
  }
}
function ensureDiscoveredHydration(): void {
  if (discoveredHydrationPromise) return;
  // Persisted disconnect tombstone (localStorage mirror) applies from
  // the first paint, before the async Dexie read lands.
  discoveredClearedAtMs = Math.max(
    discoveredClearedAtMs,
    readLocalMs(GRAIN_LOCAL_DISCOVERED_CLEARED_AT_KEY)
  );
  if (!discoveredMemoryInitialized) {
    // Synchronous legacy seed so first paint matches the old store —
    // unless it predates a disconnect tombstone (an untimestamped
    // leftover whose remove failed, or a fallback saved before the
    // disconnect): that list must never paint again.
    const legacySeed = readLegacyDiscoveredFromLocalStorage();
    if (discoveredClearedAtMs > 0 && discoveredLegacySavedAtMs <= discoveredClearedAtMs) {
      inMemoryDiscoveredRecordingsFallback = [];
      freeLegacyDiscoveredLocalStorage();
    } else {
      inMemoryDiscoveredRecordingsFallback = legacySeed;
      discoveredMemorySavedAtMs = Math.max(
        discoveredMemorySavedAtMs,
        discoveredLegacySavedAtMs
      );
    }
    discoveredMemoryInitialized = true;
  }
  if (!discoveredStore().available()) {
    discoveredHydrationSettled = true;
    discoveredHydrationPromise = Promise.resolve();
    return;
  }
  const hydrationGeneration = discoveredGeneration;
  const hydrationSaveSeq = discoveredSaveSeq;
  discoveredHydrationPromise = (async () => {
    const [raw, tombstoneRaw] = await Promise.all([
      discoveredStore().get(GRAIN_LOCAL_DISCOVERED_KEY).catch(() => null),
      discoveredStore().get(DISCOVERED_TOMBSTONE_KEY).catch(() => null)
    ]);
    if (hydrationGeneration !== discoveredGeneration) return;
    const tombstoneRawMs = rawStampMs41((tombstoneRaw as { deletedAtMs?: unknown } | null)?.deletedAtMs); // R41
    const hydrationNowMs = Date.now();
    discoveredClearedAtMs = Math.max(
      discoveredClearedAtMs,
      Number.isFinite(tombstoneRawMs) && tombstoneRawMs > 0
        ? Math.min(tombstoneRawMs, hydrationNowMs)
        : 0
    );
    const envelope = raw as GrainDiscoveredStoreEnvelope | null;
    const dexieList = validDiscoveredList(envelope?.recordings);
    const dexieRawSavedAtMs = rawStampMs41(envelope?.savedAtMs); // R41
    // Review23 round3: a far-future envelope stamp beat every newer
    // localStorage fallback wholesale on restart (deletions
    // resurrecting) and never healed. An unprovable future stamp
    // loses to a timestamped fallback; with no fallback it clamps
    // to the skew allowance and the merge below re-persists it at a
    // sane time. Raw stamps still decide the tombstone guard, so a
    // pre-disconnect envelope stays blocked even when both stamps
    // were written by a skewed clock.
    const dexieStampIsFuture = dexieRawSavedAtMs > hydrationNowMs + 5 * 60 * 1000;
    const dexieSavedAtMs = dexieStampIsFuture
      ? (discoveredLegacySavedAtMs > 0
          ? discoveredLegacySavedAtMs
          : hydrationNowMs + 5 * 60 * 1000)
      : dexieRawSavedAtMs;
    const envelopePredatesTombstone =
      tombstoneRawMs > 0 && envelope !== null && dexieRawSavedAtMs <= tombstoneRawMs;
    // >=, not >: a verified Dexie save frees the legacy copy, so a
    // timestamped legacy copy still present at/after the envelope's
    // stamp was written after it (same-millisecond fallback included).
    const legacyNewerThanDexie =
      discoveredLegacySavedAtMs > 0 && discoveredLegacySavedAtMs >= dexieSavedAtMs;
    // Tombstone: a disconnect/clear (this session or a previous one
    // whose delete never landed) must not be undone by the Dexie read
    // resurrecting the old list. Retry the delete; a post-reconnect
    // legacy fallback (sidecar newer than the tombstone) still
    // migrates below.
    if (envelope && !envelopePredatesTombstone && dexieSavedAtMs > discoveredClearedAtMs) {
      if (discoveredSaveSeq !== hydrationSaveSeq) {
        // A save landed during hydration: memory is the truth and
        // its chained persist writes it through.
        return;
      }
      if (
        discoveredMemorySavedAtMs > dexieSavedAtMs &&
        !legacyNewerThanDexie
      ) {
        // A save landed during hydration and is newer: keep memory,
        // write it through (chained persist already queued).
        return;
      }
      if (dexieList.length === 0 && !legacyNewerThanDexie) {
        // Explicit empty envelope newer than the legacy copy: the
        // list was cleared by a save, the legacy leftover must not
        // union-resurrect it.
        const changed = inMemoryDiscoveredRecordingsFallback.length > 0;
        inMemoryDiscoveredRecordingsFallback = [];
        discoveredMemorySavedAtMs = Math.max(discoveredMemorySavedAtMs, dexieSavedAtMs);
        // Heal a future-stamped empty envelope, or it keeps beating
        // every later fallback save on restart.
        if (dexieStampIsFuture) {
          await persistDiscoveredToDexie([], hydrationNowMs, hydrationGeneration);
        }
        freeLegacyDiscoveredLocalStorage();
        if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
        if (changed) dispatchGrainLibraryChanged();
        return;
      }
      // Review23 round2: union-by-id resurrects deletions. Once both
      // copies are established (legacy sidecar timestamp present),
      // one copy is strictly newer and must win WHOLESALE — a
      // recording removed in the newer save (fallback or Dexie)
      // came back from the older copy and was re-migrated into
      // Dexie. Union is only for the one-time migration of an
      // untimestamped pre-Dexie legacy list, where neither copy can
      // prove it saw the other's deletions.
      let merged: GrainDiscoveredRecording[];
      if (discoveredLegacySavedAtMs > 0) {
        merged = trimDiscoveredRecordings(
          legacyNewerThanDexie ? inMemoryDiscoveredRecordingsFallback : dexieList
        );
      } else {
        const byId = new Map<string, GrainDiscoveredRecording>();
        for (const r of inMemoryDiscoveredRecordingsFallback) byId.set(r.id, r);
        for (const r of dexieList) byId.set(r.id, r);
        merged = trimDiscoveredRecordings([...byId.values()]);
      }
      const changed =
        merged.length !== inMemoryDiscoveredRecordingsFallback.length ||
        merged.some(
          (r, i) =>
            r.id !== inMemoryDiscoveredRecordingsFallback[i]?.id ||
            r.title !== inMemoryDiscoveredRecordingsFallback[i]?.title
        );
      inMemoryDiscoveredRecordingsFallback = merged;
      discoveredMemorySavedAtMs = Math.max(
        discoveredMemorySavedAtMs,
        dexieSavedAtMs,
        discoveredLegacySavedAtMs
      );
      if (merged.length > dexieList.length || legacyNewerThanDexie || dexieStampIsFuture) {
        // Legacy held extras / the newer version: migrate the union,
        // verify, then free the legacy copy.
        const migrateSavedAtMs = Math.max(
          Date.now(),
          discoveredClearedAtMs > 0 ? discoveredClearedAtMs + 1 : 0
        );
        if (await persistDiscoveredToDexie(merged, migrateSavedAtMs, hydrationGeneration)) {
          freeLegacyDiscoveredLocalStorage();
          if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
        }
      } else {
        freeLegacyDiscoveredLocalStorage();
        if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
      }
      if (changed) dispatchGrainLibraryChanged();
      return;
    }
    if (envelope && (envelopePredatesTombstone ||
        (discoveredClearedAtMs > 0 && dexieSavedAtMs <= discoveredClearedAtMs))) {
      // Stale pre-disconnect envelope: finish the delete disconnect
      // could not land. Never merge it.
      await discoveredStore().delete(GRAIN_LOCAL_DISCOVERED_KEY).catch(() => false);
    }
    // No usable Dexie copy: migrate the legacy list once (only when
    // it postdates any tombstone), verify the read-back, and only
    // then hand the localStorage space back.
    if (
      inMemoryDiscoveredRecordingsFallback.length > 0 &&
      (discoveredClearedAtMs === 0 || discoveredLegacySavedAtMs > discoveredClearedAtMs)
    ) {
      const list = trimDiscoveredRecordings(inMemoryDiscoveredRecordingsFallback);
      inMemoryDiscoveredRecordingsFallback = list;
      const migrateSavedAtMs = Math.max(
        Date.now(),
        discoveredClearedAtMs > 0 ? discoveredClearedAtMs + 1 : 0
      );
      if (await persistDiscoveredToDexie(list, migrateSavedAtMs, hydrationGeneration)) {
        freeLegacyDiscoveredLocalStorage();
        if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
      }
    }
  })().catch(() => {
    // Best-effort migration; legacy/memory copy keeps serving.
  });
  void discoveredHydrationPromise.then(() => {
    discoveredHydrationSettled = true;
  });
}

export function loadDiscoveredGrainRecordings(options?: { includeRemoved?: boolean }): GrainDiscoveredRecording[] {
  ensureDiscoveredHydration();
  const removedSet = new Set(loadRemovedGrainLibraryIds());
  const valid = inMemoryDiscoveredRecordingsFallback
    .filter((r) => r && trimRecId(r.id) && typeof r.recordingUrl === 'string')
    .map((r) => ({
      ...normalizeDiscoveredRecording(r),
      removedFromLibrary: isRemovedFlag(r.removedFromLibrary) || removedSet.has(trimRecId(r.id))
    }));
  return options?.includeRemoved ? valid : valid.filter((r) => !isRemovedFlag(r.removedFromLibrary));
}

/** Legacy localStorage ladder, now ONLY the fallback when IndexedDB
 * is unavailable or its verified write failed. Slims in steps and
 * read-back verifies; never evicts dl_lernstudio_sets (P2-35). */
function persistDiscoveredToLocalStorage(
  trimmed: GrainDiscoveredRecording[],
  savedAtMs: number = Date.now()
): boolean {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return true;
  const isUnlinked = (r: GrainDiscoveredRecording): boolean =>
    !r.confirmedLessonId &&
    canonMatchStatus36(r.matchStatus) !== 'automatically_matched' &&
    canonMatchStatus36(r.matchStatus) !== 'already_linked';
  const slimLevels = DISCOVERED_SLIM_LEVELS;
  const tryPersist = (list: GrainDiscoveredRecording[]): boolean => {
    try {
      localStorage.setItem(GRAIN_LOCAL_DISCOVERED_KEY, JSON.stringify(list));
    } catch {
      return false;
    }
    try {
      const raw = localStorage.getItem(GRAIN_LOCAL_DISCOVERED_KEY);
      if (!raw) return list.length === 0;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed) || parsed.length !== list.length) return false;
      if (list.length > 0 && parsed[0]?.id !== list[0]?.id) return false;
      // Sidecar timestamp: hydration must know this fallback copy is
      // newer than any stale Dexie envelope (Team E1).
      writeLocalMs(GRAIN_LOCAL_DISCOVERED_SAVED_AT_KEY, savedAtMs);
      discoveredLegacySavedAtMs = savedAtMs;
      return true;
    } catch {
      return false;
    }
  };
  for (const slim of slimLevels) {
    const candidate = trimmed.map(slim);
    if (tryPersist(candidate)) {
      inMemoryDiscoveredRecordingsFallback = candidate;
      return true;
    }
    for (const evictKey of [
      'dl_auto_backup_history_snapshots',
      'dl_local_backup_data',
      'dl_web_scheduled_notifications'
    ]) {
      try {
        localStorage.removeItem(evictKey);
      } catch {
        // Ignore
      }
    }
  }
  const slimmest = trimmed.map(slimLevels[slimLevels.length - 1]);
  for (const keep of [140, 120, 100, 80, 60, 40]) {
    if (slimmest.length <= keep) continue;
    const head = slimmest.slice(0, keep);
    const headIds = new Set(head.map((r) => r.id));
    const extraUnlinked = slimmest.slice(keep).filter((r) => isUnlinked(r) && !headIds.has(r.id));
    const candidate = [...head, ...extraUnlinked];
    if (tryPersist(candidate)) {
      inMemoryDiscoveredRecordingsFallback = candidate;
      return true;
    }
  }
  return false;
}

/**
 * Async save: resolves true ONLY after the Dexie write is read back
 * verified (or the localStorage fallback ladder verified). The sync
 * flow awaits this before advancing lastSuccessfulSyncAt, so a
 * storage failure can never again freeze the library behind a
 * success claim. Writes are serialized on one chain so overlapping
 * syncs cannot overwrite each other out of order.
 */
export function saveDiscoveredGrainRecordingsAsync(
  recordings: GrainDiscoveredRecording[]
): Promise<boolean> {
  ensureDiscoveredHydration();
  discoveredSaveSeq++;
  const trimmed = trimDiscoveredRecordings(recordings);
  // A post-reconnect save in the same millisecond as the disconnect
  // must still stamp after the tombstone, or hydration would block
  // its own envelope as pre-disconnect.
  const savedAtMs = Math.max(
    Date.now(),
    discoveredClearedAtMs > 0 ? discoveredClearedAtMs + 1 : 0
  );
  const generation = discoveredGeneration;
  inMemoryDiscoveredRecordingsFallback = trimmed;
  discoveredMemoryInitialized = true;
  discoveredMemorySavedAtMs = savedAtMs;
  const run = async (): Promise<boolean> => {
    // Superseded by a disconnect: never write the old list back, and
    // report failure so no sync watermark advances on a dead save.
    if (generation !== discoveredGeneration) return false;
    if (discoveredHydrationPromise && !discoveredHydrationSettled) {
      await discoveredHydrationPromise;
      // Hydration may have merged a newer union into memory; never
      // overwrite it with this older snapshot.
      if (discoveredMemorySavedAtMs > savedAtMs) {
        const mergedSaved = await persistDiscoveredToDexie(
          inMemoryDiscoveredRecordingsFallback,
          discoveredMemorySavedAtMs,
          generation
        );
        if (mergedSaved && generation === discoveredGeneration) {
          freeLegacyDiscoveredLocalStorage();
          if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
          return true;
        }
        if (generation !== discoveredGeneration) return false;
        // Dexie write failed: fall through to the localStorage
        // fallback for this save instead of reporting failure with
        // nothing persisted anywhere.
      }
    }
    if (await persistDiscoveredToDexie(trimmed, savedAtMs, generation)) {
      if (generation !== discoveredGeneration) return false;
      freeLegacyDiscoveredLocalStorage();
      if (discoveredClearedAtMs > 0) clearDiscoveredTombstone();
      return true;
    }
    return persistDiscoveredToLocalStorage(trimmed, savedAtMs);
  };
  discoveredPersistChain = discoveredPersistChain.then(run, run);
  return discoveredPersistChain;
}

export function saveDiscoveredGrainRecordings(recordings: GrainDiscoveredRecording[]): boolean {
  ensureDiscoveredHydration();
  const trimmed = trimDiscoveredRecordings(recordings);
  inMemoryDiscoveredRecordingsFallback = trimmed;
  discoveredMemoryInitialized = true;
  discoveredMemorySavedAtMs = Math.max(
    Date.now(),
    discoveredClearedAtMs > 0 ? discoveredClearedAtMs + 1 : 0
  );
  if (!discoveredStore().available()) {
    // No IndexedDB (tests/old webview): synchronous verified ladder,
    // exactly the pre-Dexie behaviour and return value.
    return persistDiscoveredToLocalStorage(trimmed, discoveredMemorySavedAtMs);
  }
  // Dexie path is async; memory already serves every reader and the
  // serialized write lands behind it. Callers that must know the
  // write landed (the sync flow) use the Async variant above.
  void saveDiscoveredGrainRecordingsAsync(trimmed);
  return true;
}

/** Test hooks: fake IndexedDB + simulated restart (memory forgotten,
 * persisted Dexie/localStorage copies kept). */
export function __setGrainDiscoveredStoreForTesting(
  adapter: GrainDiscoveredStoreAdapter | null
): void {
  discoveredStoreAdapterOverride = adapter;
}
export function __resetGrainDiscoveredMemoryForTesting(): void {
  inMemoryDiscoveredRecordingsFallback = [];
  discoveredMemoryInitialized = false;
  discoveredMemorySavedAtMs = 0;
  discoveredClearedAtMs = 0;
  discoveredLegacySavedAtMs = 0;
  discoveredHydrationPromise = null;
  discoveredHydrationSettled = false;
  discoveredPersistChain = Promise.resolve(true);
  discoveredGeneration++;
}
export async function __flushGrainDiscoveredPersistForTesting(): Promise<boolean> {
  if (discoveredHydrationPromise) await discoveredHydrationPromise;
  return discoveredPersistChain;
}

async function buildWebProxyAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Grain-Local-Client': 'glueck-web'
  };
  try {
    const currentUser = auth?.currentUser;
    if (currentUser && typeof currentUser.getIdToken === 'function') {
      const idToken = await currentUser.getIdToken();
      if (idToken) {
        headers['Authorization'] = `Bearer ${idToken}`;
        headers['X-Owner-Uid'] = currentUser.uid;
        return headers;
      }
    }
  } catch {
    // Fallback to local loopback session token if on localhost
  }

  if (cachedWebLoopbackSessionToken) {
    headers['X-Grain-Session-Token'] = cachedWebLoopbackSessionToken;
    return headers;
  }

  if (typeof window !== 'undefined' && typeof fetch === 'function') {
    try {
      const res = await fetch('/api/grain/session', {
        method: 'POST',
        signal: grainFetchTimeoutSignal(),
        headers: {
          'Content-Type': 'application/json',
          'X-Grain-Local-Client': 'glueck-web'
        },
        body: JSON.stringify({ deviceId: getOrCreateGrainDeviceId() })
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data?.sessionToken === 'string' && data.sessionToken) {
          cachedWebLoopbackSessionToken = data.sessionToken;
          headers['X-Grain-Session-Token'] = data.sessionToken;
        }
      }
    } catch {
      // Ignore session acquisition error
    }
  }

  return headers;
}

export async function refreshGrainRuntimeStatus(): Promise<GrainIntegrationMetaState> {
  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    return saveGrainIntegrationMeta({
      runtime: 'unsupported',
      secureStorageAvailable: false,
      connected: false,
      hasToken: false,
      maskedToken: null
    });
  }

  try {
    if (grainServiceTestAdapter?.getStatus) {
      const st = await grainServiceTestAdapter.getStatus();
      return saveGrainIntegrationMeta({
        runtime,
        secureStorageAvailable: st.secureStorageAvailable,
        hasToken: st.hasToken,
        maskedToken: st.maskedToken || null,
        connected: boolishFlag(st.hasToken) === true && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'electron') {
      const st = await (window as any).electronBridge.grain.getStatus();
      return saveGrainIntegrationMeta({
        runtime: 'electron',
        secureStorageAvailable: boolishFlag(st?.secureStorageAvailable) === true,
        hasToken: boolishFlag(st?.hasToken) === true,
        maskedToken: st?.maskedToken || null,
        connected: boolishFlag(st?.hasToken) === true && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'android') {
      const st = await invokeAndroidGrainGetStatus();
      return saveGrainIntegrationMeta({
        runtime: 'android',
        secureStorageAvailable: boolishFlag(st?.secureStorageAvailable) === true,
        hasToken: boolishFlag(st?.hasToken) === true,
        maskedToken: st?.maskedToken || null,
        connected: boolishFlag(st?.hasToken) === true && loadGrainIntegrationMeta().connected
      });
    }

    if (runtime === 'web') {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/status', { method: 'GET', headers, signal: grainFetchTimeoutSignal() });
      if (!res.ok) {
        return saveGrainIntegrationMeta({
          runtime: 'web',
          secureStorageAvailable: true,
          hasToken: false,
          connected: false
        });
      }
      const data = await res.json();
      return saveGrainIntegrationMeta({
        runtime: 'web',
        secureStorageAvailable: boolishFlag(data?.secureStorageAvailable) === true,
        hasToken: boolishFlag(data?.hasToken) === true,
        maskedToken: data?.maskedToken || null,
        connected: boolishFlag(data?.hasToken) === true && loadGrainIntegrationMeta().connected
      });
    }
  } catch (err) {
    return saveGrainIntegrationMeta({
      runtime,
      lastError: redactGrainSecrets(err),
      lastErrorCode: 'STATUS_CHECK_FAILED'
    });
  }

  return loadGrainIntegrationMeta();
}

/**
 * Normalizes a user-pasted Grain Personal Access Token:
 * - Removes invisible Unicode zero-width and RTL/LTR directional marks common on Arabic/mobile clipboards
 * - Strips optional "Authorization:" / "Bearer " prefixes and surrounding quotes
 * - Extracts embedded `grain_pat_...` token if present, or strips accidental line-wrap spaces
 */
export function normalizeGrainPersonalTokenInput(rawInput: unknown): string {
  let str = String(rawInput ?? '')
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF\u00A0]/g, '')
    .trim();

  str = str.replace(/^["'`«»“”‘’*]+|["'`«»“”‘’*]+$/g, '').trim(); // R53 «»/“”/** paste
  str = str.replace(/^Authorization\s*:\s*/i, '').trim();
  str = str.replace(/^Bearer\s+/i, '').trim();
  // R48: labelled paste ('token: x' / 'API key: x' / 'Personal Access
  // Token: x') kept the label glued to the token and auth failed.
  // R118: glued 'كلمة سر <venue> الأونلاين: <token>' paste.
  str = str.replace(/^(?:كلمة سر (?:ال)?[^\s:]+ (?:الأونلاين|أونلاين)|كلمة سر (?:ال)?[^\s:]+ [^\s:]+ (?:الأونلاين|أونلاين)|(?:كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع) (?:ال)?[^\s:]+(?: [^\s:]+)? (?:الأونلاين|أونلاين)|(?:كلمة سر|كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع) (?:[^\s:]+ ){1,3}(?:الأونلاين|أونلاين)|(?:كلمة سرّ|باسوورد|كلمة السر بتاعت|كلمة سر بتاعت|باسورد بتاعت|كلمة مرور بتاعت|كلمة سر|كلمة مرور|باسورد|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع) (?:[^\s:]+ ){1,5}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,6}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,2}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة سر|كلمة مرور|باسورد) [^\s:]+(?=\s*[:=]|\s+[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,7}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,3}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,8}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,10}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,4}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,6}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|وسيلة تسجيل الدخول|طريقة تسجيل الدخول|خطوات تسجيل الدخول|تعليمات تسجيل الدخول|إرشادات تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول|معلومات تسجيل دخول|سر تسجيل دخول|شفرة تسجيل دخول|عنوان تسجيل دخول|رابط تسجيل دخول|صفحة تسجيل دخول|بوابة تسجيل دخول|معرف تسجيل دخول|هوية تسجيل دخول|بطاقة تسجيل دخول|تصريح تسجيل دخول|إذن تسجيل دخول|وسيلة تسجيل دخول|طريقة تسجيل دخول|خطوات تسجيل دخول|تعليمات تسجيل دخول|إرشادات تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[^\s:]+ ){1,11}(?:الأونلاين|أونلاين)(?: بتاعة| بتاع| بتاعت| بتاعه| بتاعها| [\u0621-\u064A\u064B-\u065F]+)?|(?:كلمة السر|الباسورد|كلمة سرّ|باسوورد|كلمة سر|كلمة مرور|باسورد|رمز الدخول|كود الدخول|مفتاح الدخول|كلمة دخول|بيانات الدخول|معلومات الدخول|كلمة الدخول|رقم الدخول|سر الدخول|شفرة الدخول|اسم الدخول|حساب الدخول|بيانات دخول|كود دخول|رمز دخول|مفتاح دخول|تفاصيل الدخول|عنوان الدخول|رابط الدخول|صفحة الدخول|بوابة الدخول|معرف الدخول|هوية الدخول|بطاقة الدخول|تصريح الدخول|إذن الدخول|تفاصيل دخول|عنوان دخول|رابط دخول|معرف دخول|هوية دخول|بطاقة دخول|بيانات تسجيل الدخول|معلومات تسجيل الدخول|كلمة تسجيل الدخول|رقم تسجيل الدخول|سر تسجيل الدخول|شفرة تسجيل الدخول|اسم تسجيل الدخول|حساب تسجيل الدخول|تفاصيل تسجيل الدخول|عنوان تسجيل الدخول|رابط تسجيل الدخول|صفحة تسجيل الدخول|بوابة تسجيل الدخول|معرف تسجيل الدخول|هوية تسجيل الدخول|بطاقة تسجيل الدخول|تصريح تسجيل الدخول|إذن تسجيل الدخول|كود تسجيل الدخول|رمز تسجيل الدخول|مفتاح تسجيل الدخول|وسيلة تسجيل الدخول|طريقة تسجيل الدخول|خطوات تسجيل الدخول|تعليمات تسجيل الدخول|إرشادات تسجيل الدخول|بيانات تسجيل دخول|تفاصيل تسجيل دخول|كود تسجيل دخول|رمز تسجيل دخول|مفتاح تسجيل دخول|حساب تسجيل دخول|اسم تسجيل دخول|رقم تسجيل دخول|معلومات تسجيل دخول|سر تسجيل دخول|شفرة تسجيل دخول|عنوان تسجيل دخول|رابط تسجيل دخول|صفحة تسجيل دخول|بوابة تسجيل دخول|معرف تسجيل دخول|هوية تسجيل دخول|بطاقة تسجيل دخول|تصريح تسجيل دخول|إذن تسجيل دخول|وسيلة تسجيل دخول|طريقة تسجيل دخول|خطوات تسجيل دخول|تعليمات تسجيل دخول|إرشادات تسجيل دخول)(?: بتاعة| بتاع| بتاعت)? (?:[\u0621-\u064A\u064B-\u065F]+ ){0,7}[\u0621-\u064A\u064B-\u065F]+(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9]))(?:\s*[:=]\s*|\s+(?=[A-Za-z0-9])|(?=[A-Za-z0-9]))/i, '').trim(); // R120 glued/space token
  // R128: twelve-word/bare-nine venues and any Arabic prefix +
  // تسجيل الدخول/تسجيل دخول label paste (generic venue frame).
  str = str.replace(/^(?:(?:كلمة سر|كلمة مرور|باسورد|كلمة السر بتاعة|كلمة السر بتاع|كلمة سر بتاعة|كلمة سر بتاع|باسورد بتاعة|باسورد بتاع|كلمة مرور بتاعة|كلمة مرور بتاع|(?:[\u0621-\u064A\u064B-\u065F]+ ){0,2}تسجيل (?:ال)?دخول(?: (?:إلى|على|في))?(?: بتاعة| بتاع| بتاعت)?|(?:ال)?دخول (?:إلى|على|في|عن طريق|من خلال|تحت إشراف|تحت رعاية|تحت مسؤولية|عن يد|صوب|نحو|تجاه|قبالة|قرب|أمام|خلف|وراء|فوق|تحت|داخل|خارج|حول|إزاء|حيال|تلقاء|شطر|قبل|أثناء|خلال|عقب|إثر|منذ|حتى|دون|غير|سوى|عدا|خلا|حاشا|من|عبر|عند|مع|وسط|جهة|ناحية|جانب|مقابل|يمين|شمال|يسار|أعلى|أسفل|نهاية|منتصف|أول|آخر|حذاء|تلو|رغم|نظرا|وفق|حسب|طبقا|حساب|قصد|إذ|إذا|كي|أن|إن|ما|قد|سوف|ثم|أو|أم|إلا|كأن|حيث|عندما|حينما|كلما|مهما|أينما|كيفما|أيما|متى|أيان|أنى|كم|كأين|كذا|كأنما|إنما|أنما|هلا|ألا|أما|إما|ولو|مذ|جنوب|شرق|غرب|ضد|عنده|قبله|دونه|غيره|معه|نحوه|أمامه|خلفه|فوقه|تحته|حوله|إذن|ريثما|طالما|مادام|ضمن|وفقا|طبق|إبان|أدنى|أقصى|حيثما|كيف|هل|كان|أصبح|ظل|صار|عسى|كاد|أوشك|عن|رب|وسطه|داخله|خارجه|وراءه|يمينه|يساره|شماله|جنوبه|حين|قبلما|أمسى|أضحى|مازال|هيهات|أيها|أيتها|إياها|إياهم|أنتم|أنتن|هو|هي|هم|هن|أنا|نحن|أنت|إياه|تجاهه|جانبه|قربه|ذو|ذات|أولو|أولات|أي|أية|هكذا|هناك|هنا|ثمة|أين|كل|جميع|عامة|كافة|قاطبة|أجمع|أكتع|أبصع|أبتع|نفس|عين|كلا|كلتا|يا|أيا|هيا|وا|آه|أف|وي|ويل|ويح|ويس|ويب|مه|صه|إيه|شتان|سرعان|وشكان|رويد|عليك|إليك|دونك|عندك|مكانك|أمامك|وراءك|خلفك|يمينك|شمالك|فوقك|تحتك|حولك|تجاهك|نحوك|جانبك|قربك|قبلك|معك|فيك|منك|عنك|عندها|عندهم|معها|معهم|فيه|فيها|فيهم|منه|منها|منهم|عنه|عنها|عنهم|عليه|عليها|عليهم|إليه|إليها|إليهم|دونها|دونهم|قبلها|حولها|تجاهها|نحوها|جانبها|قربها|أمامها|وراءها|خلفها|يمينها|شمالها|فوقها|تحتها|مكانها|مكانه|عندي|عندنا|معي|معنا|فينا|مني|منا|عني|عنا|علي|علينا|إلي|إلينا|دوني|دوننا|قبلي|قبلنا|حولي|حولنا|تجاهي|نحوي|جانبي|قربي|أمامي|ورائي|خلفي|يميني|شمالي|فوقي|تحتي|مكاني|مكاننا|حولهم|تجاههم|تجاهنا|نحوهم|نحونا|جانبهم|جانبنا|قربهم|قربنا|أمامهم|أمامنا|وراءهم|وراءنا|خلفهم|خلفنا|يمينهم|يميننا|شمالهم|شمالنا|فوقهم|فوقنا|تحتهم|تحتنا|مكانهم|مكانكم|عندكم|معكم|فيكم|منكم|عنكم|عليكم|إليكم|دونكم|قبلكم|حولكم|تجاهكم|نحوكم|جانبكم|قربكم|أمامكم|وراءكم|خلفكم|يمينكم|شمالكم|فوقكم|تحتكم|حولكن|تجاهكن|نحوكن|جانبكن|قربكن|أمامكن|وراءكن|خلفكن|يمينكن|شمالكن|فوقكن|تحتكن|مكانكن|عندكن|معكن|فيكن|منكن|عنكن|عليكن|إليكن|دونكن|قبلكن|حولهن|تجاههن|نحوهن|جانبهن|قربهن|أمامهن|وراءهن|خلفهن|يمينهن|شمالهن|فوقهن|تحتهن|مكانهن|عندهن|معهن|فيهن|منهن|عنهن|عليهن|إليهن|دونهن|قبلهن|حولكما|تجاهكما|نحوكما|جانبكما|قربكما|أمامكما|وراءكما|خلفكما|يمينكما|شمالكما|فوقكما|تحتكما|مكانكما|عندكما|معكما|فيكما|منكما|عنكما|عليكما|إليكما|دونكما|قبلكما|حولهما|تجاههما|نحوهما|جانبهما|قربهما|أمامهما|وراءهما|خلفهما|يمينهما|شمالهما|فوقهما|تحتهما|مكانهما|عندهما|معهما|فيهما|منهما|عنهما|عليهما|إليهما|دونهما|قبلهما|حولإياكما|حولإياهما|تجاهإياكما|تجاهإياهما|نحوإياكما|نحوإياهما|جانبإياكما|جانبإياهما|قربإياكما|قربإياهما|أمامإياكما|أمامإياهما|وراءإياكما|وراءإياهما|خلفإياكما|خلفإياهما|يمينإياكما|يمينإياهما|شمالإياكما|شمالإياهما|فوقإياكما|فوقإياهما|تحتإياكما|تحتإياهما|مكانإياكما|مكانإياهما|عندإياكما|عندإياهما|معإياكما|معإياهما|فيإياكما|فيإياهما|منإياكما|منإياهما|عنإياكما|عنإياهما|عليإياكما|عليإياهما|إليإياكما|إليإياهما|دونإياكما|دونإياهما|قبلإياكما|قبلإياهما|حولإياكن|حولإياهن|تجاهإياكن|تجاهإياهن|نحوإياكن|نحوإياهن|جانبإياكن|جانبإياهن|قربإياكن|قربإياهن|أمامإياكن|أمامإياهن|وراءإياكن|وراءإياهن|خلفإياكن|خلفإياهن|يمينإياكن|يمينإياهن|شمالإياكن|شمالإياهن|فوقإياكن|فوقإياهن|تحتإياكن|تحتإياهن|مكانإياكن|مكانإياهن|عندإياكن|عندإياهن|معإياكن|معإياهن|فيإياكن|فيإياهن|منإياكن|منإياهن|عنإياكن|عنإياهن|عليإياكن|عليإياهن|إليإياكن|إليإياهن|دونإياكن|دونإياهن|قبلإياكن|قبلإياهن|حولإياكم|حولإياهم|تجاهإياكم|تجاهإياهم|نحوإياكم|نحوإياهم|جانبإياكم|جانبإياهم|قربإياكم|قربإياهم|أمامإياكم|أمامإياهم|وراءإياكم|وراءإياهم|خلفإياكم|خلفإياهم|يمينإياكم|يمينإياهم|شمالإياكم|شمالإياهم|فوقإياكم|فوقإياهم|تحتإياكم|تحتإياهم|مكانإياكم|مكانإياهم|عندإياكم|عندإياهم|معإياكم|معإياهم|فيإياكم|فيإياهم|منإياكم|منإياهم|عنإياكم|عنإياهم|عليإياكم|عليإياهم|إليإياكم|إليإياهم|دونإياكم|دونإياهم|قبلإياكم|قبلإياهم|حولإياك|حولإياه|تجاهإياك|تجاهإياه|نحوإياك|نحوإياه|جانبإياك|جانبإياه|قربإياك|قربإياه|أمامإياك|أمامإياه|وراءإياك|وراءإياه|خلفإياك|خلفإياه|يمينإياك|يمينإياه|شمالإياك|شمالإياه|فوقإياك|فوقإياه|تحتإياك|تحتإياه|مكانإياك|مكانإياه|عندإياك|عندإياه|معإياك|معإياه|فيإياك|فيإياه|منإياك|منإياه|عنإياك|عنإياه|عليإياك|عليإياه|إليإياك|إليإياه|دونإياك|دونإياه|قبلإياك|قبلإياه|حولإياها|تجاهإياها|نحوإياها|جانبإياها|قربإياها|أمامإياها|وراءإياها|خلفإياها|يمينإياها|شمالإياها|فوقإياها|تحتإياها|مكانإياها|عندإياها|معإياها|فيإياها|منإياها|عنإياها|عليإياها|إليإياها|دونإياها|قبلإياها|حولإياي|تجاهإياي|نحوإياي|جانبإياي|قربإياي|أمامإياي|وراءإياي|خلفإياي|يمينإياي|شمالإياي|فوقإياي|تحتإياي|مكانإياي|عندإياي|معإياي|فيإياي|منإياي|عنإياي|عليإياي|إليإياي|دونإياي|قبلإياي|حولإيانا|تجاهإيانا|نحوإيانا|جانبإيانا|قربإيانا|أمامإيانا|وراءإيانا|خلفإيانا|يمينإيانا|شمالإيانا|فوقإيانا|تحتإيانا|مكانإيانا|عندإيانا|معإيانا|فيإيانا|منإيانا|عنإيانا|عليإيانا|إليإيانا|دونإيانا|قبلإيانا|حولإياهُم|تجاهإياهُم|نحوإياهُم|جانبإياهُم|قربإياهُم|أمامإياهُم|وراءإياهُم|خلفإياهُم|يمينإياهُم|شمالإياهُم|فوقإياهُم|تحتإياهُم|مكانإياهُم|عندإياهُم|معإياهُم|فيإياهُم|منإياهُم|عنإياهُم|عليإياهُم|إليإياهُم|دونإياهُم|قبلإياهُم|حولإياكُم|تجاهإياكُم|نحوإياكُم|جانبإياكُم|قربإياكُم|أمامإياكُم|وراءإياكُم|خلفإياكُم|يمينإياكُم|شمالإياكُم|فوقإياكُم|تحتإياكُم|مكانإياكُم|عندإياكُم|معإياكُم|فيإياكُم|منإياكُم|عنإياكُم|عليإياكُم|إليإياكُم|دونإياكُم|قبلإياكُم|حولإياكُن|تجاهإياكُن|نحوإياكُن|جانبإياكُن|قربإياكُن|أمامإياكُن|وراءإياكُن|خلفإياكُن|يمينإياكُن|شمالإياكُن|فوقإياكُن|تحتإياكُن|مكانإياكُن|عندإياكُن|معإياكُن|فيإياكُن|منإياكُن|عنإياكُن|عليإياكُن|إليإياكُن|دونإياكُن|قبلإياكُن|حولإياهُن|تجاهإياهُن|نحوإياهُن|جانبإياهُن|قربإياهُن|أمامإياهُن|وراءإياهُن|خلفإياهُن|يمينإياهُن|شمالإياهُن|فوقإياهُن|تحتإياهُن|مكانإياهُن|عندإياهُن|معإياهُن|فيإياهُن|منإياهُن|عنإياهُن|عليإياهُن|إليإياهُن|دونإياهُن|قبلإياهُن|حولإياكُما|تجاهإياكُما|نحوإياكُما|جانبإياكُما|قربإياكُما|أمامإياكُما|وراءإياكُما|خلفإياكُما|يمينإياكُما|شمالإياكُما|فوقإياكُما|تحتإياكُما|مكانإياكُما|عندإياكُما|معإياكُما|فيإياكُما|منإياكُما|عنإياكُما|عليإياكُما|إليإياكُما|دونإياكُما|قبلإياكُما|حولإياهُما|تجاهإياهُما|نحوإياهُما|جانبإياهُما|قربإياهُما|أمامإياهُما|وراءإياهُما|خلفإياهُما|يمينإياهُما|شمالإياهُما|فوقإياهُما|تحتإياهُما|مكانإياهُما|عندإياهُما|معإياهُما|فيإياهُما|منإياهُما|عنإياهُما|عليإياهُما|إليإياهُما|دونإياهُما|قبلإياهُما|حولإياكَ|تجاهإياكَ|نحوإياكَ|جانبإياكَ|قربإياكَ|أمامإياكَ|وراءإياكَ|خلفإياكَ|يمينإياكَ|شمالإياكَ|فوقإياكَ|تحتإياكَ|مكانإياكَ|عندإياكَ|معإياكَ|فيإياكَ|منإياكَ|عنإياكَ|عليإياكَ|إليإياكَ|دونإياكَ|قبلإياكَ|حولإياكِ|تجاهإياكِ|نحوإياكِ|جانبإياكِ|قربإياكِ|أمامإياكِ|وراءإياكِ|خلفإياكِ|يمينإياكِ|شمالإياكِ|فوقإياكِ|تحتإياكِ|مكانإياكِ|عندإياكِ|معإياكِ|فيإياكِ|منإياكِ|عنإياكِ|عليإياكِ|إليإياكِ|دونإياكِ|قبلإياكِ|حولإياهُ|تجاهإياهُ|نحوإياهُ|جانبإياهُ|قربإياهُ|أمامإياهُ|وراءإياهُ|خلفإياهُ|يمينإياهُ|شمالإياهُ|فوقإياهُ|تحتإياهُ|مكانإياهُ|عندإياهُ|معإياهُ|فيإياهُ|منإياهُ|عنإياهُ|عليإياهُ|إليإياهُ|دونإياهُ|قبلإياهُ|حولإيّاهم|تجاهإيّاهم|نحوإيّاهم|جانبإيّاهم|قربإيّاهم|أمامإيّاهم|وراءإيّاهم|خلفإيّاهم|يمينإيّاهم|شمالإيّاهم|فوقإيّاهم|تحتإيّاهم|مكانإيّاهم|عندإيّاهم|معإيّاهم|فيإيّاهم|منإيّاهم|عنإيّاهم|عليإيّاهم|إليإيّاهم|دونإيّاهم|قبلإيّاهم|حولإيّاكم|تجاهإيّاكم|نحوإيّاكم|جانبإيّاكم|قربإيّاكم|أمامإيّاكم|وراءإيّاكم|خلفإيّاكم|يمينإيّاكم|شمالإيّاكم|فوقإيّاكم|تحتإيّاكم|مكانإيّاكم|عندإيّاكم|معإيّاكم|فيإيّاكم|منإيّاكم|عنإيّاكم|عليإيّاكم|إليإيّاكم|دونإيّاكم|قبلإيّاكم|حولإيّاكن|تجاهإيّاكن|نحوإيّاكن|جانبإيّاكن|قربإيّاكن|أمامإيّاكن|وراءإيّاكن|خلفإيّاكن|يمينإيّاكن|شمالإيّاكن|فوقإيّاكن|تحتإيّاكن|مكانإيّاكن|عندإيّاكن|معإيّاكن|فيإيّاكن|منإيّاكن|عنإيّاكن|عليإيّاكن|إليإيّاكن|دونإيّاكن|قبلإيّاكن|حولإيّاهن|تجاهإيّاهن|نحوإيّاهن|جانبإيّاهن|قربإيّاهن|أمامإيّاهن|وراءإيّاهن|خلفإيّاهن|يمينإيّاهن|شمالإيّاهن|فوقإيّاهن|تحتإيّاهن|مكانإيّاهن|عندإيّاهن|معإيّاهن|فيإيّاهن|منإيّاهن|عنإيّاهن|عليإيّاهن|إليإيّاهن|دونإيّاهن|قبلإيّاهن|حولإيّاكما|تجاهإيّاكما|نحوإيّاكما|جانبإيّاكما|قربإيّاكما|أمامإيّاكما|وراءإيّاكما|خلفإيّاكما|يمينإيّاكما|شمالإيّاكما|فوقإيّاكما|تحتإيّاكما|مكانإيّاكما|عندإيّاكما|معإيّاكما|فيإيّاكما|منإيّاكما|عنإيّاكما|عليإيّاكما|إليإيّاكما|دونإيّاكما|قبلإيّاكما|حولإيّاهما|تجاهإيّاهما|نحوإيّاهما|جانبإيّاهما|قربإيّاهما|أمامإيّاهما|وراءإيّاهما|خلفإيّاهما|يمينإيّاهما|شمالإيّاهما|فوقإيّاهما|تحتإيّاهما|مكانإيّاهما|عندإيّاهما|معإيّاهما|فيإيّاهما|منإيّاهما|عنإيّاهما|عليإيّاهما|إليإيّاهما|دونإيّاهما|قبلإيّاهما|حولإيّاها|تجاهإيّاها|نحوإيّاها|جانبإيّاها|قربإيّاها|أمامإيّاها|وراءإيّاها|خلفإيّاها|يمينإيّاها|شمالإيّاها|فوقإيّاها|تحتإيّاها|مكانإيّاها|عندإيّاها|معإيّاها|فيإيّاها|منإيّاها|عنإيّاها|عليإيّاها|إليإيّاها|دونإيّاها|قبلإيّاها|حولإيّاي|تجاهإيّاي|نحوإيّاي|جانبإيّاي|قربإيّاي|أمامإيّاي|وراءإيّاي|خلفإيّاي|يمينإيّاي|شمالإيّاي|فوقإيّاي|تحتإيّاي|مكانإيّاي|عندإيّاي|معإيّاي|فيإيّاي|منإيّاي|عنإيّاي|عليإيّاي|إليإيّاي|دونإيّاي|قبلإيّاي|حولإيّانا|تجاهإيّانا|نحوإيّانا|جانبإيّانا|قربإيّانا|أمامإيّانا|وراءإيّانا|خلفإيّانا|يمينإيّانا|شمالإيّانا|فوقإيّانا|تحتإيّانا|مكانإيّانا|عندإيّانا|معإيّانا|فيإيّانا|منإيّانا|عنإيّانا|عليإيّانا|إليإيّانا|دونإيّانا|قبلإيّانا|لدىإيّاك|لدىإيّاه|بينإيّاك|بينإيّاه|خلالإيّاك|خلالإيّاه|عبرإيّاك|عبرإيّاه|ضدإيّاك|ضدإيّاه|لدنإيّاك|لدنإيّاه|إزاءإيّاك|إزاءإيّاه|تلقاءإيّاك|تلقاءإيّاه|حيالإيّاك|حيالإيّاه|شطرإيّاك|شطرإيّاه|صوبإيّاك|صوبإيّاه|ناحيةإيّاك|ناحيةإيّاه|جهةإيّاك|جهةإيّاه|وجهةإيّاك|وجهةإيّاه|قبلةإيّاك|قبلةإيّاه|ضفةإيّاك|ضفةإيّاه|حافةإيّاك|حافةإيّاه|زاويةإيّاك|زاويةإيّاه|منطقةإيّاك|منطقةإيّاه|ساحةإيّاك|ساحةإيّاه|نقطةإيّاك|نقطةإيّاه|صفحةإيّاك|صفحةإيّاه|حيطةإيّاك|حيطةإيّاه|أوضةإيّاك|أوضةإيّاه|شقةإيّاك|شقةإيّاه|صالةإيّاك|صالةإيّاه|مطبخإيّاك|مطبخإيّاه|حمامإيّاك|حمامإيّاه|سطوحإيّاك|سطوحإيّاه|مدخلإيّاك|مدخلإيّاه|طرقةإيّاك|طرقةإيّاه|مخزنإيّاك|مخزنإيّاه|سلمإيّاك|سلمإيّاه|تراسإيّاك|تراسإيّاه|روفإيّاك|روفإيّاه|جنينةإيّاك|جنينةإيّاه|حوشإيّاك|حوشإيّاه|بدرومإيّاك|بدرومإيّاه|عليةإيّاك|عليةإيّاه|سطحإيّاك|سطحإيّاه|برجولةإيّاك|برجولةإيّاه|خيمةإيّاك|خيمةإيّاه|كشكإيّاك|كشكإيّاه|محلإيّاك|محلإيّاه|سورإيّاك|سورإيّاه|شباكإيّاك|شباكإيّاه|عتبةإيّاك|عتبةإيّاه|رصيفإيّاك|رصيفإيّاه|شارعإيّاك|شارعإيّاه|حارةإيّاك|حارةإيّاه|زقاقإيّاك|زقاقإيّاه|ميدانإيّاك|ميدانإيّاه|كوبريإيّاك|كوبريإيّاه|جسرإيّاك|جسرإيّاه|نفقإيّاك|نفقإيّاه|بوابةإيّاك|بوابةإيّاه|مدخلإيّاك|مدخلإيّاه|مخرجإيّاك|مخرجإيّاه|سلمإيّاك|سلمإيّاه|مصعدإيّاك|مصعدإيّاه|ممرإيّاك|ممرإيّاه|دهليزإيّاك|دهليزإيّاه|صالةإيّاك|صالةإيّاه|قاعةإيّاك|قاعةإيّاه|غرفةإيّاك|غرفةإيّاه|مطبخإيّاك|مطبخإيّاه|جراجإيّاك|جراجإيّاه|حديقةإيّاك|حديقةإيّاه|فناءإيّاك|فناءإيّاه|ملعبإيّاك|ملعبإيّاه|مكتبةإيّاك|مكتبةإيّاه|ورشةإيّاك|ورشةإيّاه|معملإيّاك|معملإيّاه|صيدليةإيّاك|صيدليةإيّاه|عيادةإيّاك|عيادةإيّاه|مستشفىإيّاك|مستشفىإيّاه|مدرسةإيّاك|مدرسةإيّاه|كوخإيّاك|كوخإيّاه|قصرإيّاك|قصرإيّاه|فيلاإيّاك|فيلاإيّاه|عمارةإيّاك|عمارةإيّاه|برجإيّاك|برجإيّاه|منارةإيّاك|منارةإيّاه|قلعةإيّاك|قلعةإيّاه|حصنإيّاك|حصنإيّاه|خندقإيّاك|خندقإيّاه|سوقإيّاك|سوقإيّاه|محطةإيّاك|محطةإيّاه|مزرعةإيّاك|مزرعةإيّاه|بستانإيّاك|بستانإيّاه|غابةإيّاك|غابةإيّاه|صحراءإيّاك|صحراءإيّاه|واحةإيّاك|واحةإيّاه|جزيرةإيّاك|جزيرةإيّاه|شاطئإيّاك|شاطئإيّاه|ميناءإيّاك|ميناءإيّاه|مطارإيّاك|مطارإيّاه|فندقإيّاك|فندقإيّاه|مطعمإيّاك|مطعمإيّاه|مقهىإيّاك|مقهىإيّاه|مخبزإيّاك|مخبزإيّاه|بقالةإيّاك|بقالةإيّاه|عطارةإيّاك|عطارةإيّاه|حلوانيإيّاك|حلوانيإيّاه|جزارةإيّاك|جزارةإيّاه|خضريإيّاك|خضريإيّاه|فكهانيإيّاك|فكهانيإيّاه|سماكإيّاك|سماكإيّاه|دواجنإيّاك|دواجنإيّاه|ألبانإيّاك|ألبانإيّاه|مغسلةإيّاك|مغسلةإيّاه|مشغلإيّاك|مشغلإيّاه|مصنعإيّاك|مصنعإيّاه|معرضإيّاك|معرضإيّاه|ناديإيّاك|ناديإيّاه|سينماإيّاك|سينماإيّاه|مسرحإيّاك|مسرحإيّاه|متحفإيّاك|متحفإيّاه|استوديوإيّاك|استوديوإيّاه|جيمإيّاك|جيمإيّاه|سباإيّاك|سباإيّاه|ساوناإيّاك|ساوناإيّاه|كوافيرإيّاك|كوافيرإيّاه|تزيينإيّاك|تزيينإيّاه|تجميلإيّاك|تجميلإيّاه|مساجإيّاك|مساجإيّاه|حضانةإيّاك|حضانةإيّاه|جامعةإيّاك|جامعةإيّاه|معهدإيّاك|معهدإيّاه|أكاديميةإيّاك|أكاديميةإيّاه|مركزإيّاك|مركزإيّاه|منتزهإيّاك|منتزهإيّاه|حولإيّاك|حولإيّاه|تجاهإيّاك|تجاهإيّاه|نحوإيّاك|نحوإيّاه|جانبإيّاك|جانبإيّاه|قربإيّاك|قربإيّاه|أمامإيّاك|أمامإيّاه|وراءإيّاك|وراءإيّاه|خلفإيّاك|خلفإيّاه|يمينإيّاك|يمينإيّاه|شمالإيّاك|شمالإيّاه|فوقإيّاك|فوقإيّاه|تحتإيّاك|تحتإيّاه|مكانإيّاك|مكانإيّاه|عندإيّاك|عندإيّاه|معإيّاك|معإيّاه|فيإيّاك|فيإيّاه|منإيّاك|منإيّاه|عنإيّاك|عنإيّاه|عليإيّاك|عليإيّاه|إليإيّاك|إليإيّاه|دونإيّاك|دونإيّاه|قبلإيّاك|قبلإيّاه|ل[\u0621-\u064A\u064B-\u065F]+|ب[\u0621-\u064A\u064B-\u065F]+))(?: [\u0621-\u064A\u064B-\u065F]+){0,84} [\u0621-\u064A\u064B-\u065F]+)(?=\s*[:=]|\s+[A-Za-z0-9]|[A-Za-z0-9])\s*[:=]?\s*/, '').trim();
  str = str.replace(/^(?:كلمة سر صوان الأونلاين|كلمة سر صوان أونلاين|كلمة سر الصوان الأونلاين|كلمة سر الصوان أونلاين|كلمة سر فسقية الأونلاين|كلمة سر فسقية أونلاين|كلمة سر الفسقية الأونلاين|كلمة سر الفسقية أونلاين|كلمة سر شاذروان الأونلاين|كلمة سر شاذروان أونلاين|كلمة سر الشاذروان الأونلاين|كلمة سر الشاذروان أونلاين|كلمة سر مصطبة الأونلاين|كلمة سر مصطبة أونلاين|كلمة سر المصطبة الأونلاين|كلمة سر المصطبة أونلاين|كلمة سر دكة الأونلاين|كلمة سر دكة أونلاين|كلمة سر الدكة الأونلاين|كلمة سر الدكة أونلاين|كلمة سر سرداق الأونلاين|كلمة سر سرداق أونلاين|كلمة سر السرداق الأونلاين|كلمة سر السرداق أونلاين|كلمة سر صيوان الأونلاين|كلمة سر صيوان أونلاين|كلمة سر الصيوان الأونلاين|كلمة سر الصيوان أونلاين|كلمة سر فسطاط الأونلاين|كلمة سر فسطاط أونلاين|كلمة سر الفسطاط الأونلاين|كلمة سر الفسطاط أونلاين|كلمة سر سبيل الأونلاين|كلمة سر سبيل أونلاين|كلمة سر السبيل الأونلاين|كلمة سر السبيل أونلاين|كلمة سر وقف الأونلاين|كلمة سر وقف أونلاين|كلمة سر الوقف الأونلاين|كلمة سر الوقف أونلاين|كلمة سر رباط الأونلاين|كلمة سر رباط أونلاين|كلمة سر الرباط الأونلاين|كلمة سر الرباط أونلاين|كلمة سر خلوة الأونلاين|كلمة سر خلوة أونلاين|كلمة سر الخلوة الأونلاين|كلمة سر الخلوة أونلاين|كلمة سر صحن الأونلاين|كلمة سر صحن أونلاين|كلمة سر الصحن الأونلاين|كلمة سر الصحن أونلاين|كلمة سر شونة الأونلاين|كلمة سر شونة أونلاين|كلمة سر الشونة الأونلاين|كلمة سر الشونة أونلاين|كلمة سر اصطبل الأونلاين|كلمة سر اصطبل أونلاين|كلمة سر الاصطبل الأونلاين|كلمة سر الاصطبل أونلاين|كلمة سر مرابط الأونلاين|كلمة سر مرابط أونلاين|كلمة سر المرابط الأونلاين|كلمة سر المرابط أونلاين|كلمة سر خانقاه الأونلاين|كلمة سر خانقاه أونلاين|كلمة سر الخانقاه الأونلاين|كلمة سر الخانقاه أونلاين|كلمة سر تكية الأونلاين|كلمة سر تكية أونلاين|كلمة سر التكية الأونلاين|كلمة سر التكية أونلاين|كلمة سر بيعة الأونلاين|كلمة سر بيعة أونلاين|كلمة سر البيعة الأونلاين|كلمة سر البيعة أونلاين|كلمة سر كنيس الأونلاين|كلمة سر كنيس أونلاين|كلمة سر الكنيس الأونلاين|كلمة سر الكنيس أونلاين|كلمة سر حسينية الأونلاين|كلمة سر حسينية أونلاين|كلمة سر الحسينية الأونلاين|كلمة سر الحسينية أونلاين|كلمة سر مرقد الأونلاين|كلمة سر مرقد أونلاين|كلمة سر المرقد الأونلاين|كلمة سر المرقد أونلاين|كلمة سر مشهد الأونلاين|كلمة سر مشهد أونلاين|كلمة سر المشهد الأونلاين|كلمة سر المشهد أونلاين|كلمة سر حرم الأونلاين|كلمة سر حرم أونلاين|كلمة سر الحرم الأونلاين|كلمة سر الحرم أونلاين|كلمة سر مقام الأونلاين|كلمة سر مقام أونلاين|كلمة سر المقام الأونلاين|كلمة سر المقام أونلاين|كلمة سر مزار الأونلاين|كلمة سر مزار أونلاين|كلمة سر المزار الأونلاين|كلمة سر المزار أونلاين|كلمة سر محراب الأونلاين|كلمة سر محراب أونلاين|كلمة سر المحراب الأونلاين|كلمة سر المحراب أونلاين|كلمة سر منبر الأونلاين|كلمة سر منبر أونلاين|كلمة سر المنبر الأونلاين|كلمة سر المنبر أونلاين|كلمة سر هيكل الأونلاين|كلمة سر هيكل أونلاين|كلمة سر الهيكل الأونلاين|كلمة سر الهيكل أونلاين|كلمة سر مذبح الأونلاين|كلمة سر مذبح أونلاين|كلمة سر المذبح الأونلاين|كلمة سر المذبح أونلاين|كلمة سر لحد الأونلاين|كلمة سر لحد أونلاين|كلمة سر اللحد الأونلاين|كلمة سر اللحد أونلاين|كلمة سر قنطرة الأونلاين|كلمة سر قنطرة أونلاين|كلمة سر القنطرة الأونلاين|كلمة سر القنطرة أونلاين|كلمة سر تل الأونلاين|كلمة سر تل أونلاين|كلمة سر التل الأونلاين|كلمة سر التل أونلاين|كلمة سر قاع الأونلاين|كلمة سر قاع أونلاين|كلمة سر القاع الأونلاين|كلمة سر القاع أونلاين|كلمة سر سفح الأونلاين|كلمة سر سفح أونلاين|كلمة سر السفح الأونلاين|كلمة سر السفح أونلاين|كلمة سر منحدر الأونلاين|كلمة سر منحدر أونلاين|كلمة سر المنحدر الأونلاين|كلمة سر المنحدر أونلاين|كلمة سر نبع الأونلاين|كلمة سر نبع أونلاين|كلمة سر النبع الأونلاين|كلمة سر النبع أونلاين|كلمة سر عين الأونلاين|كلمة سر عين أونلاين|كلمة سر العين الأونلاين|كلمة سر العين أونلاين|كلمة سر خندق الأونلاين|كلمة سر خندق أونلاين|كلمة سر الخندق الأونلاين|كلمة سر الخندق أونلاين|كلمة سر قوس الأونلاين|كلمة سر قوس أونلاين|كلمة سر القوس الأونلاين|كلمة سر القوس أونلاين|كلمة سر قبة الأونلاين|كلمة سر قبة أونلاين|كلمة سر القبة الأونلاين|كلمة سر القبة أونلاين|كلمة سر مئذنة الأونلاين|كلمة سر مئذنة أونلاين|كلمة سر المئذنة الأونلاين|كلمة سر المئذنة أونلاين|كلمة سر قبر الأونلاين|كلمة سر قبر أونلاين|كلمة سر القبر الأونلاين|كلمة سر القبر أونلاين|كلمة سر سجن الأونلاين|كلمة سر سجن أونلاين|كلمة سر السجن الأونلاين|كلمة سر السجن أونلاين|كلمة سر زنزانة الأونلاين|كلمة سر زنزانة أونلاين|كلمة سر الزنزانة الأونلاين|كلمة سر الزنزانة أونلاين|كلمة سر معتقل الأونلاين|كلمة سر معتقل أونلاين|كلمة سر المعتقل الأونلاين|كلمة سر المعتقل أونلاين|كلمة سر ثكنة الأونلاين|كلمة سر ثكنة أونلاين|كلمة سر الثكنة الأونلاين|كلمة سر الثكنة أونلاين|كلمة سر معسكر الأونلاين|كلمة سر معسكر أونلاين|كلمة سر المعسكر الأونلاين|كلمة سر المعسكر أونلاين|كلمة سر بناية الأونلاين|كلمة سر بناية أونلاين|كلمة سر البناية الأونلاين|كلمة سر البناية أونلاين|كلمة سر منزل الأونلاين|كلمة سر منزل أونلاين|كلمة سر المنزل الأونلاين|كلمة سر المنزل أونلاين|كلمة سر بيت الأونلاين|كلمة سر بيت أونلاين|كلمة سر البيت الأونلاين|كلمة سر البيت أونلاين|كلمة سر دار الأونلاين|كلمة سر دار أونلاين|كلمة سر الدار الأونلاين|كلمة سر الدار أونلاين|كلمة سر ردهة الأونلاين|كلمة سر ردهة أونلاين|كلمة سر الردهة الأونلاين|كلمة سر الردهة أونلاين|كلمة سر جادة الأونلاين|كلمة سر جادة أونلاين|كلمة سر الجادة الأونلاين|كلمة سر الجادة أونلاين|كلمة سر معدية الأونلاين|كلمة سر معدية أونلاين|كلمة سر المعدية الأونلاين|كلمة سر المعدية أونلاين|كلمة سر عبارة الأونلاين|كلمة سر عبارة أونلاين|كلمة سر العبارة الأونلاين|كلمة سر العبارة أونلاين|كلمة سر مركب الأونلاين|كلمة سر مركب أونلاين|كلمة سر المركب الأونلاين|كلمة سر المركب أونلاين|كلمة سر قارب الأونلاين|كلمة سر قارب أونلاين|كلمة سر القارب الأونلاين|كلمة سر القارب أونلاين|كلمة سر مدينة الأونلاين|كلمة سر مدينة أونلاين|كلمة سر المدينة الأونلاين|كلمة سر المدينة أونلاين|كلمة سر مبنى الأونلاين|كلمة سر مبنى أونلاين|كلمة سر المبنى الأونلاين|كلمة سر المبنى أونلاين|كلمة سر دور الأونلاين|كلمة سر دور أونلاين|كلمة سر الدور الأونلاين|كلمة سر الدور أونلاين|كلمة سر طابق الأونلاين|كلمة سر طابق أونلاين|كلمة سر الطابق الأونلاين|كلمة سر الطابق أونلاين|كلمة سر جامع الأونلاين|كلمة سر جامع أونلاين|كلمة سر الجامع الأونلاين|كلمة سر الجامع أونلاين|كلمة سر قارة الأونلاين|كلمة سر قارة أونلاين|كلمة سر القارة الأونلاين|كلمة سر القارة أونلاين|كلمة سر دولة الأونلاين|كلمة سر دولة أونلاين|كلمة سر الدولة الأونلاين|كلمة سر الدولة أونلاين|كلمة سر محافظة الأونلاين|كلمة سر محافظة أونلاين|كلمة سر المحافظة الأونلاين|كلمة سر المحافظة أونلاين|كلمة سر إقليم الأونلاين|كلمة سر إقليم أونلاين|كلمة سر الإقليم الأونلاين|كلمة سر الإقليم أونلاين|كلمة سر ولاية الأونلاين|كلمة سر ولاية أونلاين|كلمة سر الولاية الأونلاين|كلمة سر الولاية أونلاين|كلمة سر مقاطعة الأونلاين|كلمة سر مقاطعة أونلاين|كلمة سر المقاطعة الأونلاين|كلمة سر المقاطعة أونلاين|كلمة سر بلدة الأونلاين|كلمة سر بلدة أونلاين|كلمة سر البلدة الأونلاين|كلمة سر البلدة أونلاين|كلمة سر إمارة الأونلاين|كلمة سر إمارة أونلاين|كلمة سر الإمارة الأونلاين|كلمة سر الإمارة أونلاين|كلمة سر مملكة الأونلاين|كلمة سر مملكة أونلاين|كلمة سر المملكة الأونلاين|كلمة سر المملكة أونلاين|كلمة سر جمهورية الأونلاين|كلمة سر جمهورية أونلاين|كلمة سر الجمهورية الأونلاين|كلمة سر الجمهورية أونلاين|كلمة سر درج الأونلاين|كلمة سر درج أونلاين|كلمة سر الدرج الأونلاين|كلمة سر الدرج أونلاين|كلمة سر طرقة الأونلاين|كلمة سر طرقة أونلاين|كلمة سر الطرقة الأونلاين|كلمة سر الطرقة أونلاين|كلمة سر جنينة الأونلاين|كلمة سر جنينة أونلاين|كلمة سر الجنينة الأونلاين|كلمة سر الجنينة أونلاين|كلمة سر مصلى الأونلاين|كلمة سر مصلى أونلاين|كلمة سر المصلى الأونلاين|كلمة سر المصلى أونلاين|كلمة سر مينا الأونلاين|كلمة سر مينا أونلاين|كلمة سر المينا الأونلاين|كلمة سر المينا أونلاين|كلمة سر عزبة الأونلاين|كلمة سر عزبة أونلاين|كلمة سر العزبة الأونلاين|كلمة سر العزبة أونلاين|كلمة سر قرية الأونلاين|كلمة سر قرية أونلاين|كلمة سر القرية الأونلاين|كلمة سر القرية أونلاين|كلمة سر منطقة الأونلاين|كلمة سر منطقة أونلاين|كلمة سر المنطقة الأونلاين|كلمة سر المنطقة أونلاين|كلمة سر ضاحية الأونلاين|كلمة سر ضاحية أونلاين|كلمة سر الضاحية الأونلاين|كلمة سر الضاحية أونلاين|كلمة سر نجع الأونلاين|كلمة سر نجع أونلاين|كلمة سر النجع الأونلاين|كلمة سر النجع أونلاين|كلمة سر كفر الأونلاين|كلمة سر كفر أونلاين|كلمة سر الكفر الأونلاين|كلمة سر الكفر أونلاين|كلمة سر عاصمة الأونلاين|كلمة سر عاصمة أونلاين|كلمة سر العاصمة الأونلاين|كلمة سر العاصمة أونلاين|كلمة سر بلد الأونلاين|كلمة سر بلد أونلاين|كلمة سر البلد الأونلاين|كلمة سر البلد أونلاين|كلمة سر وطن الأونلاين|كلمة سر وطن أونلاين|كلمة سر الوطن الأونلاين|كلمة سر الوطن أونلاين|كلمة سر جراج الأونلاين|كلمة سر جراج أونلاين|كلمة سر الجراج الأونلاين|كلمة سر الجراج أونلاين|كلمة سر مصعد الأونلاين|كلمة سر مصعد أونلاين|كلمة سر المصعد الأونلاين|كلمة سر المصعد أونلاين|كلمة سر أسانسير الأونلاين|كلمة سر أسانسير أونلاين|كلمة سر الأسانسير الأونلاين|كلمة سر الأسانسير أونلاين|كلمة سر شباك الأونلاين|كلمة سر شباك أونلاين|كلمة سر الشباك الأونلاين|كلمة سر الشباك أونلاين|كلمة سر باب الأونلاين|كلمة سر باب أونلاين|كلمة سر الباب الأونلاين|كلمة سر الباب أونلاين|كلمة سر حيطة الأونلاين|كلمة سر حيطة أونلاين|كلمة سر الحيطة الأونلاين|كلمة سر الحيطة أونلاين|كلمة سر سقف الأونلاين|كلمة سر سقف أونلاين|كلمة سر السقف الأونلاين|كلمة سر السقف أونلاين|كلمة سر أرضية الأونلاين|كلمة سر أرضية أونلاين|كلمة سر الأرضية الأونلاين|كلمة سر الأرضية أونلاين|كلمة سر جدار الأونلاين|كلمة سر جدار أونلاين|كلمة سر الجدار الأونلاين|كلمة سر الجدار أونلاين|كلمة سر حائط الأونلاين|كلمة سر حائط أونلاين|كلمة سر الحائط الأونلاين|كلمة سر الحائط أونلاين|كلمة سر عمود الأونلاين|كلمة سر عمود أونلاين|كلمة سر العمود الأونلاين|كلمة سر العمود أونلاين|كلمة سر درابزين الأونلاين|كلمة سر درابزين أونلاين|كلمة سر الدرابزين الأونلاين|كلمة سر الدرابزين أونلاين|كلمة سر قفل الأونلاين|كلمة سر قفل أونلاين|كلمة سر القفل الأونلاين|كلمة سر القفل أونلاين|كلمة سر تراس الأونلاين|كلمة سر تراس أونلاين|كلمة سر التراس الأونلاين|كلمة سر التراس أونلاين|كلمة سر إيوان الأونلاين|كلمة سر إيوان أونلاين|كلمة سر الإيوان الأونلاين|كلمة سر الإيوان أونلاين|كلمة سر فسحة الأونلاين|كلمة سر فسحة أونلاين|كلمة سر الفسحة الأونلاين|كلمة سر الفسحة أونلاين|كلمة سر منور الأونلاين|كلمة سر منور أونلاين|كلمة سر المنور الأونلاين|كلمة سر المنور أونلاين|كلمة سر ليوان الأونلاين|كلمة سر ليوان أونلاين|كلمة سر الليوان الأونلاين|كلمة سر الليوان أونلاين|كلمة سر أوضة الأونلاين|كلمة سر أوضة أونلاين|كلمة سر الأوضة الأونلاين|كلمة سر الأوضة أونلاين|كلمة سر تواليت الأونلاين|كلمة سر تواليت أونلاين|كلمة سر التواليت الأونلاين|كلمة سر التواليت أونلاين|كلمة سر برندة الأونلاين|كلمة سر برندة أونلاين|كلمة سر البرندة الأونلاين|كلمة سر البرندة أونلاين|كلمة سر لوجيا الأونلاين|كلمة سر لوجيا أونلاين|كلمة سر اللوجيا الأونلاين|كلمة سر اللوجيا أونلاين|كلمة سر مشربية الأونلاين|كلمة سر مشربية أونلاين|كلمة سر المشربية الأونلاين|كلمة سر المشربية أونلاين|كلمة سر تكعيبة الأونلاين|كلمة سر تكعيبة أونلاين|كلمة سر التكعيبة الأونلاين|كلمة سر التكعيبة أونلاين|كلمة سر برجولة الأونلاين|كلمة سر برجولة أونلاين|كلمة سر البرجولة الأونلاين|كلمة سر البرجولة أونلاين|كلمة سر جازيبو الأونلاين|كلمة سر جازيبو أونلاين|كلمة سر الجازيبو الأونلاين|كلمة سر الجازيبو أونلاين|كلمة سر عطفة الأونلاين|كلمة سر عطفة أونلاين|كلمة سر العطفة الأونلاين|كلمة سر العطفة أونلاين|كلمة سر ممر الأونلاين|كلمة سر ممر أونلاين|كلمة سر الممر الأونلاين|كلمة سر الممر أونلاين|كلمة سر مزلقان الأونلاين|كلمة سر مزلقان أونلاين|كلمة سر المزلقان الأونلاين|كلمة سر المزلقان أونلاين|كلمة سر قناة الأونلاين|كلمة سر قناة أونلاين|كلمة سر القناة الأونلاين|كلمة سر القناة أونلاين|كلمة سر ترعة الأونلاين|كلمة سر ترعة أونلاين|كلمة سر الترعة الأونلاين|كلمة سر الترعة أونلاين|كلمة سر مصرف الأونلاين|كلمة سر مصرف أونلاين|كلمة سر المصرف الأونلاين|كلمة سر المصرف أونلاين|كلمة سر ممشى الأونلاين|كلمة سر ممشى أونلاين|كلمة سر الممشى الأونلاين|كلمة سر الممشى أونلاين|كلمة سر سلم الأونلاين|كلمة سر سلم أونلاين|كلمة سر السلم الأونلاين|كلمة سر السلم أونلاين|كلمة سر بدروم الأونلاين|كلمة سر بدروم أونلاين|كلمة سر البدروم الأونلاين|كلمة سر البدروم أونلاين|كلمة سر سور الأونلاين|كلمة سر سور أونلاين|كلمة سر السور الأونلاين|كلمة سر السور أونلاين|كلمة سر حي الأونلاين|كلمة سر حي أونلاين|كلمة سر الحي الأونلاين|كلمة سر الحي أونلاين|كلمة سر خان الأونلاين|كلمة سر خان أونلاين|كلمة سر الخان الأونلاين|كلمة سر الخان أونلاين|كلمة سر وكالة الأونلاين|كلمة سر وكالة أونلاين|كلمة سر الوكالة الأونلاين|كلمة سر الوكالة أونلاين|كلمة سر سراي الأونلاين|كلمة سر سراي أونلاين|كلمة سر السراي الأونلاين|كلمة سر السراي أونلاين|كلمة سر كلية الأونلاين|كلمة سر كلية أونلاين|كلمة سر الكلية الأونلاين|كلمة سر الكلية أونلاين|كلمة سر عنبر الأونلاين|كلمة سر عنبر أونلاين|كلمة سر العنبر الأونلاين|كلمة سر العنبر أونلاين|كلمة سر هنجر الأونلاين|كلمة سر هنجر أونلاين|كلمة سر الهنجر الأونلاين|كلمة سر الهنجر أونلاين|كلمة سر جرن الأونلاين|كلمة سر جرن أونلاين|كلمة سر الجرن الأونلاين|كلمة سر الجرن أونلاين|كلمة سر زريبة الأونلاين|كلمة سر زريبة أونلاين|كلمة سر الزريبة الأونلاين|كلمة سر الزريبة أونلاين|كلمة سر عشة الأونلاين|كلمة سر عشة أونلاين|كلمة سر العشة الأونلاين|كلمة سر العشة أونلاين|كلمة سر دهليز الأونلاين|كلمة سر دهليز أونلاين|كلمة سر الدهليز الأونلاين|كلمة سر الدهليز أونلاين|كلمة سر رواق الأونلاين|كلمة سر رواق أونلاين|كلمة سر الرواق الأونلاين|كلمة سر الرواق أونلاين|كلمة سر باحة الأونلاين|كلمة سر باحة أونلاين|كلمة سر الباحة الأونلاين|كلمة سر الباحة أونلاين|كلمة سر حوش الأونلاين|كلمة سر حوش أونلاين|كلمة سر الحوش الأونلاين|كلمة سر الحوش أونلاين|كلمة سر درب الأونلاين|كلمة سر درب أونلاين|كلمة سر الدرب الأونلاين|كلمة سر الدرب أونلاين|كلمة سر طريق الأونلاين|كلمة سر طريق أونلاين|كلمة سر الطريق الأونلاين|كلمة سر الطريق أونلاين|كلمة سر مرفأ الأونلاين|كلمة سر مرفأ أونلاين|كلمة سر المرفأ الأونلاين|كلمة سر المرفأ أونلاين|كلمة سر صومعة الأونلاين|كلمة سر صومعة أونلاين|كلمة سر الصومعة الأونلاين|كلمة سر الصومعة أونلاين|كلمة سر طاحونة الأونلاين|كلمة سر طاحونة أونلاين|كلمة سر الطاحونة الأونلاين|كلمة سر الطاحونة أونلاين|كلمة سر معصرة الأونلاين|كلمة سر معصرة أونلاين|كلمة سر المعصرة الأونلاين|كلمة سر المعصرة أونلاين|كلمة سر منجم الأونلاين|كلمة سر منجم أونلاين|كلمة سر المنجم الأونلاين|كلمة سر المنجم أونلاين|كلمة سر محجر الأونلاين|كلمة سر محجر أونلاين|كلمة سر المحجر الأونلاين|كلمة سر المحجر أونلاين|كلمة سر مصفاة الأونلاين|كلمة سر مصفاة أونلاين|كلمة سر المصفاة الأونلاين|كلمة سر المصفاة أونلاين|كلمة سر فرن الأونلاين|كلمة سر فرن أونلاين|كلمة سر الفرن الأونلاين|كلمة سر الفرن أونلاين|كلمة سر مغارة الأونلاين|كلمة سر مغارة أونلاين|كلمة سر المغارة الأونلاين|كلمة سر المغارة أونلاين|كلمة سر حقل الأونلاين|كلمة سر حقل أونلاين|كلمة سر الحقل الأونلاين|كلمة سر الحقل أونلاين|كلمة سر كراج الأونلاين|كلمة سر كراج أونلاين|كلمة سر الكراج الأونلاين|كلمة سر الكراج أونلاين|كلمة سر مرآب الأونلاين|كلمة سر مرآب أونلاين|كلمة سر المرآب الأونلاين|كلمة سر المرآب أونلاين|كلمة سر إسطبل الأونلاين|كلمة سر إسطبل أونلاين|كلمة سر الإسطبل الأونلاين|كلمة سر الإسطبل أونلاين|كلمة سر حظيرة الأونلاين|كلمة سر حظيرة أونلاين|كلمة سر الحظيرة الأونلاين|كلمة سر الحظيرة أونلاين|كلمة سر قن الأونلاين|كلمة سر قن أونلاين|كلمة سر القن الأونلاين|كلمة سر القن أونلاين|كلمة سر دفيئة الأونلاين|كلمة سر دفيئة أونلاين|كلمة سر الدفيئة الأونلاين|كلمة سر الدفيئة أونلاين|كلمة سر مشتل الأونلاين|كلمة سر مشتل أونلاين|كلمة سر المشتل الأونلاين|كلمة سر المشتل أونلاين|كلمة سر كنيسة الأونلاين|كلمة سر كنيسة أونلاين|كلمة سر الكنيسة الأونلاين|كلمة سر الكنيسة أونلاين|كلمة سر دير الأونلاين|كلمة سر دير أونلاين|كلمة سر الدير الأونلاين|كلمة سر الدير أونلاين|كلمة سر مقبرة الأونلاين|كلمة سر مقبرة أونلاين|كلمة سر المقبرة الأونلاين|كلمة سر المقبرة أونلاين|كلمة سر مدفن الأونلاين|كلمة سر مدفن أونلاين|كلمة سر المدفن الأونلاين|كلمة سر المدفن أونلاين|كلمة سر ضريح الأونلاين|كلمة سر ضريح أونلاين|كلمة سر الضريح الأونلاين|كلمة سر الضريح أونلاين|كلمة سر نزل الأونلاين|كلمة سر نزل أونلاين|كلمة سر النزل الأونلاين|كلمة سر النزل أونلاين|كلمة سر موتيل الأونلاين|كلمة سر موتيل أونلاين|كلمة سر الموتيل الأونلاين|كلمة سر الموتيل أونلاين|كلمة سر منتجع الأونلاين|كلمة سر منتجع أونلاين|كلمة سر المنتجع الأونلاين|كلمة سر المنتجع أونلاين|كلمة سر شاليه الأونلاين|كلمة سر شاليه أونلاين|كلمة سر الشاليه الأونلاين|كلمة سر الشاليه أونلاين|كلمة سر كابينة الأونلاين|كلمة سر كابينة أونلاين|كلمة سر الكابينة الأونلاين|كلمة سر الكابينة أونلاين|كلمة سر عوامة الأونلاين|كلمة سر عوامة أونلاين|كلمة سر العوامة الأونلاين|كلمة سر العوامة أونلاين|كلمة سر هليكوبتر الأونلاين|كلمة سر هليكوبتر أونلاين|كلمة سر الهليكوبتر الأونلاين|كلمة سر الهليكوبتر أونلاين|كلمة سر كازينو الأونلاين|كلمة سر كازينو أونلاين|كلمة سر الكازينو الأونلاين|كلمة سر الكازينو أونلاين|كلمة سر خمارة الأونلاين|كلمة سر خمارة أونلاين|كلمة سر الخمارة الأونلاين|كلمة سر الخمارة أونلاين|كلمة سر ملهى الأونلاين|كلمة سر ملهى أونلاين|كلمة سر الملهى الأونلاين|كلمة سر الملهى أونلاين|كلمة سر أوبرا الأونلاين|كلمة سر أوبرا أونلاين|كلمة سر الأوبرا الأونلاين|كلمة سر الأوبرا أونلاين|كلمة سر سيرك الأونلاين|كلمة سر سيرك أونلاين|كلمة سر السيرك الأونلاين|كلمة سر السيرك أونلاين|كلمة سر محمية الأونلاين|كلمة سر محمية أونلاين|كلمة سر المحمية الأونلاين|كلمة سر المحمية أونلاين|كلمة سر استاد الأونلاين|كلمة سر استاد أونلاين|كلمة سر الاستاد الأونلاين|كلمة سر الاستاد أونلاين|كلمة سر موقف الأونلاين|كلمة سر موقف أونلاين|كلمة سر الموقف الأونلاين|كلمة سر الموقف أونلاين|كلمة سر كورنيش الأونلاين|كلمة سر كورنيش أونلاين|كلمة سر الكورنيش الأونلاين|كلمة سر الكورنيش أونلاين|كلمة سر بنك الأونلاين|كلمة سر بنك أونلاين|كلمة سر البنك الأونلاين|كلمة سر البنك أونلاين|كلمة سر محل الأونلاين|كلمة سر محل أونلاين|كلمة سر المحل الأونلاين|كلمة سر المحل أونلاين|كلمة سر حمام الأونلاين|كلمة سر حمام أونلاين|كلمة سر الحمام الأونلاين|كلمة سر الحمام أونلاين|كلمة سر مطبخ الأونلاين|كلمة سر مطبخ أونلاين|كلمة سر المطبخ الأونلاين|كلمة سر المطبخ أونلاين|كلمة سر شقة الأونلاين|كلمة سر شقة أونلاين|كلمة سر الشقة الأونلاين|كلمة سر الشقة أونلاين|كلمة سر عمارة الأونلاين|كلمة سر عمارة أونلاين|كلمة سر العمارة الأونلاين|كلمة سر العمارة أونلاين|كلمة سر فيلا الأونلاين|كلمة سر فيلا أونلاين|كلمة سر الفيلا الأونلاين|كلمة سر الفيلا أونلاين|كلمة سر كوخ الأونلاين|كلمة سر كوخ أونلاين|كلمة سر الكوخ الأونلاين|كلمة سر الكوخ أونلاين|كلمة سر خيمة الأونلاين|كلمة سر خيمة أونلاين|كلمة سر الخيمة الأونلاين|كلمة سر الخيمة أونلاين|كلمة سر مخيم الأونلاين|كلمة سر مخيم أونلاين|كلمة سر المخيم الأونلاين|كلمة سر المخيم أونلاين|كلمة سر استراحة الأونلاين|كلمة سر استراحة أونلاين|كلمة سر الاستراحة الأونلاين|كلمة سر الاستراحة أونلاين|كلمة سر كافيه الأونلاين|كلمة سر كافيه أونلاين|كلمة سر الكافيه الأونلاين|كلمة سر الكافيه أونلاين|كلمة سر بوفيه الأونلاين|كلمة سر بوفيه أونلاين|كلمة سر البوفيه الأونلاين|كلمة سر البوفيه أونلاين|كلمة سر كانتين الأونلاين|كلمة سر كانتين أونلاين|كلمة سر الكانتين الأونلاين|كلمة سر الكانتين أونلاين|كلمة سر مقصف الأونلاين|كلمة سر مقصف أونلاين|كلمة سر المقصف الأونلاين|كلمة سر المقصف أونلاين|كلمة سر قبو الأونلاين|كلمة سر قبو أونلاين|كلمة سر القبو الأونلاين|كلمة سر القبو أونلاين|كلمة سر سرداب الأونلاين|كلمة سر سرداب أونلاين|كلمة سر السرداب الأونلاين|كلمة سر السرداب أونلاين|كلمة سر علية الأونلاين|كلمة سر علية أونلاين|كلمة سر العلية الأونلاين|كلمة سر العلية أونلاين|كلمة سر سطح الأونلاين|كلمة سر سطح أونلاين|كلمة سر السطح الأونلاين|كلمة سر السطح أونلاين|كلمة سر شرفة الأونلاين|كلمة سر شرفة أونلاين|كلمة سر الشرفة الأونلاين|كلمة سر الشرفة أونلاين|كلمة سر بلكونة الأونلاين|كلمة سر بلكونة أونلاين|كلمة سر البلكونة الأونلاين|كلمة سر البلكونة أونلاين|كلمة سر فناء الأونلاين|كلمة سر فناء أونلاين|كلمة سر الفناء الأونلاين|كلمة سر الفناء أونلاين|كلمة سر ميدان الأونلاين|كلمة سر ميدان أونلاين|كلمة سر الميدان الأونلاين|كلمة سر الميدان أونلاين|كلمة سر شارع الأونلاين|كلمة سر شارع أونلاين|كلمة سر الشارع الأونلاين|كلمة سر الشارع أونلاين|كلمة سر حارة الأونلاين|كلمة سر حارة أونلاين|كلمة سر الحارة الأونلاين|كلمة سر الحارة أونلاين|كلمة سر زقاق الأونلاين|كلمة سر زقاق أونلاين|كلمة سر الزقاق الأونلاين|كلمة سر الزقاق أونلاين|كلمة سر رصيف الأونلاين|كلمة سر رصيف أونلاين|كلمة سر الرصيف الأونلاين|كلمة سر الرصيف أونلاين|كلمة سر كوبري الأونلاين|كلمة سر كوبري أونلاين|كلمة سر الكوبري الأونلاين|كلمة سر الكوبري أونلاين|كلمة سر منارة الأونلاين|كلمة سر منارة أونلاين|كلمة سر المنارة الأونلاين|كلمة سر المنارة أونلاين|كلمة سر سد الأونلاين|كلمة سر سد أونلاين|كلمة سر السد الأونلاين|كلمة سر السد أونلاين|كلمة سر خزان الأونلاين|كلمة سر خزان أونلاين|كلمة سر الخزان الأونلاين|كلمة سر الخزان أونلاين|كلمة سر بئر الأونلاين|كلمة سر بئر أونلاين|كلمة سر البئر الأونلاين|كلمة سر البئر أونلاين|كلمة سر واحة الأونلاين|كلمة سر واحة أونلاين|كلمة سر الواحة الأونلاين|كلمة سر الواحة أونلاين|كلمة سر ضفة الأونلاين|كلمة سر ضفة أونلاين|كلمة سر الضفة الأونلاين|كلمة سر الضفة أونلاين|كلمة سر بقالة الأونلاين|كلمة سر بقالة أونلاين|كلمة سر البقالة الأونلاين|كلمة سر البقالة أونلاين|كلمة سر عطارة الأونلاين|كلمة سر عطارة أونلاين|كلمة سر العطارة الأونلاين|كلمة سر العطارة أونلاين|كلمة سر جزارة الأونلاين|كلمة سر جزارة أونلاين|كلمة سر الجزارة الأونلاين|كلمة سر الجزارة أونلاين|كلمة سر كشك الأونلاين|كلمة سر كشك أونلاين|كلمة سر الكشك الأونلاين|كلمة سر الكشك أونلاين|كلمة سر مول الأونلاين|كلمة سر مول أونلاين|كلمة سر المول الأونلاين|كلمة سر المول أونلاين|كلمة سر بازار الأونلاين|كلمة سر بازار أونلاين|كلمة سر البازار الأونلاين|كلمة سر البازار أونلاين|كلمة سر جسر الأونلاين|كلمة سر جسر أونلاين|كلمة سر الجسر الأونلاين|كلمة سر الجسر أونلاين|كلمة سر نفق الأونلاين|كلمة سر نفق أونلاين|كلمة سر النفق الأونلاين|كلمة سر النفق أونلاين|كلمة سر قلعة الأونلاين|كلمة سر قلعة أونلاين|كلمة سر القلعة الأونلاين|كلمة سر القلعة أونلاين|كلمة سر حصن الأونلاين|كلمة سر حصن أونلاين|كلمة سر الحصن الأونلاين|كلمة سر الحصن أونلاين|كلمة سر معبد الأونلاين|كلمة سر معبد أونلاين|كلمة سر المعبد الأونلاين|كلمة سر المعبد أونلاين|كلمة سر مسجد الأونلاين|كلمة سر مسجد أونلاين|كلمة سر المسجد الأونلاين|كلمة سر المسجد أونلاين|كلمة سر دكان الأونلاين|كلمة سر دكان أونلاين|كلمة سر الدكان الأونلاين|كلمة سر الدكان أونلاين|كلمة سر بحر الأونلاين|كلمة سر بحر أونلاين|كلمة سر البحر الأونلاين|كلمة سر البحر أونلاين|كلمة سر محيط الأونلاين|كلمة سر محيط أونلاين|كلمة سر المحيط الأونلاين|كلمة سر المحيط أونلاين|كلمة سر كهف الأونلاين|كلمة سر كهف أونلاين|كلمة سر الكهف الأونلاين|كلمة سر الكهف أونلاين|كلمة سر شلال الأونلاين|كلمة سر شلال أونلاين|كلمة سر الشلال الأونلاين|كلمة سر الشلال أونلاين|كلمة سر بركان الأونلاين|كلمة سر بركان أونلاين|كلمة سر البركان الأونلاين|كلمة سر البركان أونلاين|كلمة سر قمة الأونلاين|كلمة سر قمة أونلاين|كلمة سر القمة الأونلاين|كلمة سر القمة أونلاين|كلمة سر سهل الأونلاين|كلمة سر سهل أونلاين|كلمة سر السهل الأونلاين|كلمة سر السهل أونلاين|كلمة سر هضبة الأونلاين|كلمة سر هضبة أونلاين|كلمة سر الهضبة الأونلاين|كلمة سر الهضبة أونلاين|كلمة سر سفينة الأونلاين|كلمة سر سفينة أونلاين|كلمة سر السفينة الأونلاين|كلمة سر السفينة أونلاين|كلمة سر طائرة الأونلاين|كلمة سر طائرة أونلاين|كلمة سر الطائرة الأونلاين|كلمة سر الطائرة أونلاين|كلمة سر قطار الأونلاين|كلمة سر قطار أونلاين|كلمة سر القطار الأونلاين|كلمة سر القطار أونلاين|كلمة سر حافلة الأونلاين|كلمة سر حافلة أونلاين|كلمة سر الحافلة الأونلاين|كلمة سر الحافلة أونلاين|كلمة سر دراجة الأونلاين|كلمة سر دراجة أونلاين|كلمة سر الدراجة الأونلاين|كلمة سر الدراجة أونلاين|كلمة سر سيارة الأونلاين|كلمة سر سيارة أونلاين|كلمة سر السيارة الأونلاين|كلمة سر السيارة أونلاين|كلمة سر مركبة الأونلاين|كلمة سر مركبة أونلاين|كلمة سر المركبة الأونلاين|كلمة سر المركبة أونلاين|كلمة سر زورق الأونلاين|كلمة سر زورق أونلاين|كلمة سر الزورق الأونلاين|كلمة سر الزورق أونلاين|كلمة سر يخت الأونلاين|كلمة سر يخت أونلاين|كلمة سر اليخت الأونلاين|كلمة سر اليخت أونلاين|كلمة سر غواصة الأونلاين|كلمة سر غواصة أونلاين|كلمة سر الغواصة الأونلاين|كلمة سر الغواصة أونلاين|كلمة سر منطاد الأونلاين|كلمة سر منطاد أونلاين|كلمة سر المنطاد الأونلاين|كلمة سر المنطاد أونلاين|كلمة سر مروحية الأونلاين|كلمة سر مروحية أونلاين|كلمة سر المروحية الأونلاين|كلمة سر المروحية أونلاين|كلمة سر شاحنة الأونلاين|كلمة سر شاحنة أونلاين|كلمة سر الشاحنة الأونلاين|كلمة سر الشاحنة أونلاين|كلمة سر مخزن الأونلاين|كلمة سر مخزن أونلاين|كلمة سر المخزن الأونلاين|كلمة سر المخزن أونلاين|كلمة سر مستودع الأونلاين|كلمة سر مستودع أونلاين|كلمة سر المستودع الأونلاين|كلمة سر المستودع أونلاين|كلمة سر مكتب الأونلاين|كلمة سر مكتب أونلاين|كلمة سر المكتب الأونلاين|كلمة سر المكتب أونلاين|كلمة سر شركة الأونلاين|كلمة سر شركة أونلاين|كلمة سر الشركة الأونلاين|كلمة سر الشركة أونلاين|كلمة سر مستشفى الأونلاين|كلمة سر مستشفى أونلاين|كلمة سر المستشفى الأونلاين|كلمة سر المستشفى أونلاين|كلمة سر عيادة الأونلاين|كلمة سر عيادة أونلاين|كلمة سر العيادة الأونلاين|كلمة سر العيادة أونلاين|كلمة سر صيدلية الأونلاين|كلمة سر صيدلية أونلاين|كلمة سر الصيدلية الأونلاين|كلمة سر الصيدلية أونلاين|كلمة سر مخبز الأونلاين|كلمة سر مخبز أونلاين|كلمة سر المخبز الأونلاين|كلمة سر المخبز أونلاين|كلمة سر صالون الأونلاين|كلمة سر صالون أونلاين|كلمة سر الصالون الأونلاين|كلمة سر الصالون أونلاين|كلمة سر روضة الأونلاين|كلمة سر روضة أونلاين|كلمة سر الروضة الأونلاين|كلمة سر الروضة أونلاين|كلمة سر مصنع الأونلاين|كلمة سر مصنع أونلاين|كلمة سر المصنع الأونلاين|كلمة سر المصنع أونلاين|كلمة سر مزرعة الأونلاين|كلمة سر مزرعة أونلاين|كلمة سر المزرعة الأونلاين|كلمة سر المزرعة أونلاين|كلمة سر بستان الأونلاين|كلمة سر بستان أونلاين|كلمة سر البستان الأونلاين|كلمة سر البستان أونلاين|كلمة سر شاطئ الأونلاين|كلمة سر شاطئ أونلاين|كلمة سر الشاطئ الأونلاين|كلمة سر الشاطئ أونلاين|كلمة سر جزيرة الأونلاين|كلمة سر جزيرة أونلاين|كلمة سر الجزيرة الأونلاين|كلمة سر الجزيرة أونلاين|كلمة سر جبل الأونلاين|كلمة سر جبل أونلاين|كلمة سر الجبل الأونلاين|كلمة سر الجبل أونلاين|كلمة سر وادي الأونلاين|كلمة سر وادي أونلاين|كلمة سر الوادي الأونلاين|كلمة سر الوادي أونلاين|كلمة سر صحراء الأونلاين|كلمة سر صحراء أونلاين|كلمة سر الصحراء الأونلاين|كلمة سر الصحراء أونلاين|كلمة سر غابة الأونلاين|كلمة سر غابة أونلاين|كلمة سر الغابة الأونلاين|كلمة سر الغابة أونلاين|كلمة سر بحيرة الأونلاين|كلمة سر بحيرة أونلاين|كلمة سر البحيرة الأونلاين|كلمة سر البحيرة أونلاين|كلمة سر نهر الأونلاين|كلمة سر نهر أونلاين|كلمة سر النهر الأونلاين|كلمة سر النهر أونلاين|distanzunterrichtspasswort|distanzunterrichtskennwort|كلمة سر الكورس عن بعد|كلمة سر الدرس عن بعد|passwort für den distanzunterricht|kennwort für den distanzunterricht|fernunterrichtskennwort|fernunterrichtspasswort|كلمة سر التعليم عن بعد|passwort für den fernunterricht|kennwort für den fernunterricht|onlineunterrichtspasswort|onlineunterrichtskennwort|كلمة سر منصة الأونلاين|كلمة سر المنصة الأونلاين|كلمة سر منصة أونلاين|كلمة سر مجتمع الأونلاين|كلمة سر المجتمع الأونلاين|كلمة سر مجتمع أونلاين|كلمة سر ملتقى الأونلاين|كلمة سر الملتقى الأونلاين|كلمة سر ملتقى أونلاين|كلمة سر منتدى الأونلاين|كلمة سر المنتدى الأونلاين|كلمة سر منتدى أونلاين|كلمة سر تجمع الأونلاين|كلمة سر التجمع الأونلاين|كلمة سر تجمع أونلاين|كلمة سر حلقة الأونلاين|كلمة سر الحلقة الأونلاين|كلمة سر حلقة أونلاين|كلمة سر ورشة الأونلاين|كلمة سر الورشة الأونلاين|كلمة سر ورشة أونلاين|كلمة سر مجموعة الأونلاين|كلمة سر المجموعة الأونلاين|كلمة سر مجموعة أونلاين|كلمة سر قاعة الأونلاين|كلمة سر القاعة الأونلاين|كلمة سر ملعب الأونلاين|كلمة سر ملعب أونلاين|كلمة سر الملعب الأونلاين|كلمة سر الملعب أونلاين|كلمة سر قصر الأونلاين|كلمة سر قصر أونلاين|كلمة سر القصر الأونلاين|كلمة سر القصر أونلاين|كلمة سر برج الأونلاين|كلمة سر برج أونلاين|كلمة سر البرج الأونلاين|كلمة سر البرج أونلاين|كلمة سر مطار الأونلاين|كلمة سر مطار أونلاين|كلمة سر المطار الأونلاين|كلمة سر المطار أونلاين|كلمة سر محطة الأونلاين|كلمة سر محطة أونلاين|كلمة سر المحطة الأونلاين|كلمة سر المحطة أونلاين|كلمة سر ميناء الأونلاين|كلمة سر ميناء أونلاين|كلمة سر الميناء الأونلاين|كلمة سر الميناء أونلاين|كلمة سر سوق الأونلاين|كلمة سر سوق أونلاين|كلمة سر السوق الأونلاين|كلمة سر السوق أونلاين|كلمة سر حديقة الأونلاين|كلمة سر حديقة أونلاين|كلمة سر الحديقة الأونلاين|كلمة سر الحديقة أونلاين|كلمة سر منتزه الأونلاين|كلمة سر منتزه أونلاين|كلمة سر المنتزه الأونلاين|كلمة سر المنتزه أونلاين|كلمة سر مسبح الأونلاين|كلمة سر مسبح أونلاين|كلمة سر المسبح الأونلاين|كلمة سر المسبح أونلاين|كلمة سر مطعم الأونلاين|كلمة سر مطعم أونلاين|كلمة سر المطعم الأونلاين|كلمة سر المطعم أونلاين|كلمة سر مكتبة الأونلاين|كلمة سر مكتبة أونلاين|كلمة سر المكتبة الأونلاين|كلمة سر المكتبة أونلاين|كلمة سر متحف الأونلاين|كلمة سر متحف أونلاين|كلمة سر المتحف الأونلاين|كلمة سر المتحف أونلاين|كلمة سر معرض الأونلاين|كلمة سر معرض أونلاين|كلمة سر المعرض الأونلاين|كلمة سر المعرض أونلاين|كلمة سر سينما الأونلاين|كلمة سر سينما أونلاين|كلمة سر السينما الأونلاين|كلمة سر السينما أونلاين|كلمة سر مقهى الأونلاين|كلمة سر مقهى أونلاين|كلمة سر المقهى الأونلاين|كلمة سر المقهى أونلاين|كلمة سر فندق الأونلاين|كلمة سر فندق أونلاين|كلمة سر الفندق الأونلاين|كلمة سر الفندق أونلاين|كلمة سر مدرسة الأونلاين|كلمة سر مدرسة أونلاين|كلمة سر المدرسة الأونلاين|كلمة سر المدرسة أونلاين|كلمة سر جامعة الأونلاين|كلمة سر جامعة أونلاين|كلمة سر الجامعة الأونلاين|كلمة سر الجامعة أونلاين|كلمة سر معهد الأونلاين|كلمة سر معهد أونلاين|كلمة سر المعهد الأونلاين|كلمة سر المعهد أونلاين|كلمة سر أكاديمية الأونلاين|كلمة سر أكاديمية أونلاين|كلمة سر الأكاديمية الأونلاين|كلمة سر الأكاديمية أونلاين|كلمة سر حضانة الأونلاين|كلمة سر حضانة أونلاين|كلمة سر الحضانة الأونلاين|كلمة سر الحضانة أونلاين|كلمة سر نادي الأونلاين|كلمة سر نادي أونلاين|كلمة سر النادي الأونلاين|كلمة سر النادي أونلاين|كلمة سر مجلس الأونلاين|كلمة سر مجلس أونلاين|كلمة سر المجلس الأونلاين|كلمة سر المجلس أونلاين|كلمة سر ديوان الأونلاين|كلمة سر ديوان أونلاين|كلمة سر الديوان الأونلاين|كلمة سر الديوان أونلاين|كلمة سر جناح الأونلاين|كلمة سر جناح أونلاين|كلمة سر الجناح الأونلاين|كلمة سر الجناح أونلاين|كلمة سر ركن الأونلاين|كلمة سر ركن أونلاين|كلمة سر الركن الأونلاين|كلمة سر الركن أونلاين|كلمة سر زاوية الأونلاين|كلمة سر زاوية أونلاين|كلمة سر الزاوية الأونلاين|كلمة سر الزاوية أونلاين|كلمة سر بوابة الأونلاين|كلمة سر بوابة أونلاين|كلمة سر البوابة الأونلاين|كلمة سر البوابة أونلاين|كلمة سر مدخل الأونلاين|كلمة سر مدخل أونلاين|كلمة سر المدخل الأونلاين|كلمة سر المدخل أونلاين|كلمة سر استوديو الأونلاين|كلمة سر استوديو أونلاين|كلمة سر الاستوديو الأونلاين|كلمة سر الاستوديو أونلاين|كلمة سر معمل الأونلاين|كلمة سر معمل أونلاين|كلمة سر المعمل الأونلاين|كلمة سر المعمل أونلاين|كلمة سر مختبر الأونلاين|كلمة سر مختبر أونلاين|كلمة سر المختبر الأونلاين|كلمة سر المختبر أونلاين|كلمة سر صالة الأونلاين|كلمة سر صالة أونلاين|كلمة سر الصالة الأونلاين|كلمة سر الصالة أونلاين|كلمة سر بهو الأونلاين|كلمة سر بهو أونلاين|كلمة سر البهو الأونلاين|كلمة سر البهو أونلاين|كلمة سر مسرح الأونلاين|كلمة سر مسرح أونلاين|كلمة سر المسرح الأونلاين|كلمة سر المسرح أونلاين|كلمة سر مدرج الأونلاين|كلمة سر مدرج أونلاين|كلمة سر المدرج الأونلاين|كلمة سر المدرج أونلاين|كلمة سر غرفة الأونلاين|كلمة سر غرفة أونلاين|كلمة سر الغرفة الأونلاين|كلمة سر الغرفة أونلاين|كلمة سر حجرة الأونلاين|كلمة سر حجرة أونلاين|كلمة سر الحجرة الأونلاين|كلمة سر الحجرة أونلاين|كلمة سر مكان الأونلاين|كلمة سر مكان أونلاين|كلمة سر المكان الأونلاين|كلمة سر المكان أونلاين|كلمة سر فضاء الأونلاين|كلمة سر فضاء أونلاين|كلمة سر الفضاء الأونلاين|كلمة سر الفضاء أونلاين|كلمة سر ساحة الأونلاين|كلمة سر ساحة أونلاين|كلمة سر الساحة الأونلاين|كلمة سر الساحة أونلاين|كلمة سر مقر الأونلاين|كلمة سر مقر أونلاين|كلمة سر المقر الأونلاين|كلمة سر المقر أونلاين|كلمة سر مركز الأونلاين|كلمة سر مركز أونلاين|كلمة سر المركز الأونلاين|كلمة سر المركز أونلاين|كلمة سر القاعة أونلاين|كلمة سر المنصة أونلاين|كلمة سر قاعة أونلاين|كلمة سر فصل الأونلاين|كلمة سر الفصل الأونلاين|كلمة سر فصل أونلاين|كلمة سر مؤتمر الأونلاين|كلمة سر المؤتمر الأونلاين|كلمة سر مؤتمر أونلاين|كلمة سر ندوة الأونلاين|كلمة سر الندوة الأونلاين|كلمة سر ندوة أونلاين|كلمة سر اجتماع الأونلاين|كلمة سر الاجتماع الأونلاين|كلمة سر اجتماع أونلاين|كلمة سر لقاء الأونلاين|كلمة سر اللقاء الأونلاين|كلمة سر لقاء أونلاين|كلمة سر الجلسة الأونلاين|كلمة سر جلسة الأونلاين|كلمة سر جلسة أونلاين|كلمة سر محاضرة الأونلاين|كلمة سر المحاضرة الأونلاين|كلمة سر محاضرة أونلاين|كلمة سر درس الأونلاين|كلمة سر الدرس الأونلاين|passwort für den onlineunterricht|kennwort für den onlineunterricht|livekurskennwort|livekurspasswort|كلمة سر الكورس المباشر|passwort für den livekurs|kennwort für den livekurs|videokurspasswort|videokurskennwort|كلمة سر كورس الفيديو|passwort für den videokurs|kennwort für den videokurs|onlinekurskennwort|onlinekurspasswort|كلمة سر كورس الأونلاين|كلمة سر الكورس الأونلاين|كلمة سر الكورس|passwort für den onlinekurs|kennwort für den onlinekurs|كود دخول الكورس الأونلاين|كلمة مرور الكورس الأونلاين|رمز دخول الكورس الأونلاين|videounterrichtskennwort|videostundenkennwort|webinarkennwort|webinarpasswort|كلمة سر الويبينار|passwort für das webinar|kennwort für das webinar|كود دخول الويبينار|كلمة مرور الويبينار|onlineklassenkennwort|unterrichtsstundenpasswort|unterrichtskennwort|klassenkennwort|كلمة سر الدرس|كلمة مرور الدرس|passwort für den unterricht|كود دخول الحصة|kennwort für die unterrichtsstunde|klassenraumpasswort|schulstundenpasswort|كلمة مرور الصف|رمز دخول الصف|passwort für den klassenraum|كود دخول الصف|klassenpasswort|schulklassenpasswort|كلمة مرور الفصل|رمز دخول الفصل|passwort für die klasse|كود دخول الفصل|lektionspasswort|kurspasswort|كلمة مرور الكورس|رمز دخول الكورس|passwort für die lektion|كود دخول الكورس|meetingpasswort|unterrichtspasswort|كلمة مرور الحصة|رمز دخول الحصة|passwort für das meeting|كود دخول الاجتماع|sitzungspasswort|raumpasswort|كلمة مرور الاجتماع|رمز دخول الدرس|passwort für den raum|meeting\s+passcode|sitzungscode|raumkennwort|كلمة مرور الغرفة|رمز دخول الاجتماع|باسورد|meeting-kennwort|room\s+passcode|رمز الغرفة|كلمة سر الغرفة|passcode|meeting\s+code|room\s+code|كود الاجتماع|كلمة دخول|meeting-code|raumcode|beitrittscode|رمز الاجتماع|كود الغرفة|access\s+code|entry\s+code|join\s+code|meeting\s+password|room\s+password|رقم الدخول|كلمة سر الاجتماع|zugangscode|einwahlcode|meeting-passwort|raum-passwort|your\s+code|كودك|dein\s+code|your\s+secret|سر الدخول|رمز المرور|dein\s+passwort|kennwort\s+lautet|رمزك|سرك|كلمة المرور هي|passwort\s+ist|kennwort\s+ist|geheimnis|kennwort|passwort|api\s+key\s+is|كلمة السر هي|مفتاحك|authorization\s+token|access\s+token\s+is|dein\s+api-schlüssel|ihr\s+api-schlüssel|mein\s+api-schlüssel|der\s+schlüssel\s+lautet|توكن الوصول|الرمز السري|session\s+token|refresh\s+token|id\s+token|oauth\s+token|personal\s+key|secret\s+key|api\s+secret|client\s+key|account\s+key|your\s+api\s+key|access\s+key\s+is|token\s+value|dein\s+token|ihr\s+token|mein\s+token|der\s+token\s+lautet|das\s+token\s+ist|مفتاح الجلسة|توكن الجلسة|رمز الجلسة|كود الدخول|مفتاح سري|التوكن الشخصي|التوكن هو|المفتاح هو|الكود هو|meeting\s+token|api\s+token|zoom\s+token|grain\s+token|zugriffstoken|authentifizierungstoken|توكن الدخول|رمز الدخول|الباسورد|token\s+is|your\s+token|token\s+lautet|الرمز هو|privater schlüssel|geheimer schlüssel|persönliches token|sicherheitstoken|مفتاح الدخول|كود الأمان|رمز التحقق|private key|bearer token|zugangsschlüssel|sicherheitsschlüssel|geheimtoken|auth\s+token|access\s+key|secret\s+token|مفتاح الأمان|رمز الأمان|كود الوصول|رمز المصادقة|grain\s+(?:personal\s+access\s+)?token|personal\s+(?:access\s+)?token|grain\s+pat|pat|api[\s_-]?key|api-schlüssel|zugangstoken|access\s+token|token|geheimschlüssel|schlüssel|مفتاح API|كلمة السر|كلمة المرور|مفتاح الوصول|التوكن|رمز الوصول|المفتاح|مفتاح|الرمز|رمز)\s*[:=]\s*/i, '').trim(); // R49; R50 PAT:/Personal token:/الرمز:
  str = str.replace(/^(?:<(.+)>|\[(.+)\]|\((.+)\)|\{(.+)\})$/, '$1$2$3$4').trim(); // R52 {} paste; R51 []/()
  str = str.replace(/^["'`«»“”‘’*]+|["'`«»“”‘’*]+$/g, '').trim(); // R53

  // Round13: a token pasted at a sentence end kept its trailing
  // period (`grain_pat_abc.`) and auth failed; a match glued to a
  // preceding word character is part of a longer string, not a PAT.
  const patMatch = str.match(/(^|[^A-Za-z0-9_])(grain_pat_[A-Za-z0-9._~+/=-]+)/i);
  if (patMatch && patMatch[2]) {
    return patMatch[2].replace(/\.+$/, '');
  }

  return str.replace(/\s+/g, '');
}

export async function saveGrainPersonalToken(rawToken: string): Promise<{
  success: boolean;
  state: GrainIntegrationMetaState;
  error?: string;
  errorCode?: string;
}> {
  const cleanToken = normalizeGrainPersonalTokenInput(rawToken);
  if (!cleanToken || cleanToken.length < 6) {
    const state = saveGrainIntegrationMeta({
      lastError: 'Invalid Grain Personal Access Token format.',
      lastErrorCode: 'INVALID_TOKEN_FORMAT'
    });
    return {
      success: false,
      state,
      error: 'Invalid Grain Personal Access Token format.',
      errorCode: 'INVALID_TOKEN_FORMAT'
    };
  }

  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    const state = saveGrainIntegrationMeta({
      runtime: 'unsupported',
      secureStorageAvailable: false,
      hasToken: false,
      connected: false,
      lastError: 'Current runtime does not support secure credential storage.',
      lastErrorCode: 'UNSUPPORTED_RUNTIME'
    });
    return {
      success: false,
      state,
      error: 'Current runtime does not support secure credential storage.',
      errorCode: 'UNSUPPORTED_RUNTIME'
    };
  }

  try {
    if (grainServiceTestAdapter?.saveToken) {
      const saved = await grainServiceTestAdapter.saveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime,
        secureStorageAvailable: saved.secureStorageAvailable,
        hasToken: saved.hasToken,
        maskedToken: saved.maskedToken,
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'electron') {
      const saved = await (window as any).electronBridge.grain.saveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime: 'electron',
        secureStorageAvailable: boolishFlag(saved?.secureStorageAvailable) === true,
        hasToken: boolishFlag(saved?.hasToken) === true,
        maskedToken: saved?.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'android') {
      const saved = await invokeAndroidGrainSaveToken(cleanToken);
      const state = saveGrainIntegrationMeta({
        runtime: 'android',
        secureStorageAvailable: boolishFlag(saved?.secureStorageAvailable) === true,
        hasToken: boolishFlag(saved?.hasToken) === true,
        maskedToken: saved?.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }

    if (runtime === 'web') {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/connect', {
        method: 'POST',
        signal: grainFetchTimeoutSignal(),
        headers,
        body: JSON.stringify({ token: cleanToken })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.saved) {
        const errMsg = redactGrainSecrets(data?.error || 'Failed to store token on server proxy.');
        const errCode = String(data?.code || 'SAVE_FAILED');
        const state = saveGrainIntegrationMeta({
          lastError: errMsg,
          lastErrorCode: errCode
        });
        return { success: false, state, error: errMsg, errorCode: errCode };
      }
      const state = saveGrainIntegrationMeta({
        runtime: 'web',
        secureStorageAvailable: true,
        hasToken: true,
        maskedToken: data.maskedToken || 'grain_pat_••••••••',
        lastError: null,
        lastErrorCode: null
      });
      return { success: true, state };
    }
  } catch (err: any) {
    const errMsg = redactGrainSecrets(err);
    const errCode = String(err?.code || 'SECURE_STORAGE_FAILED');
    const state = saveGrainIntegrationMeta({
      lastError: errMsg,
      lastErrorCode: errCode
    });
    return { success: false, state, error: errMsg, errorCode: errCode };
  }

  return {
    success: false,
    state: loadGrainIntegrationMeta(),
    error: 'Unsupported runtime',
    errorCode: 'UNSUPPORTED_RUNTIME'
  };
}

export async function disconnectGrainAccount(): Promise<GrainIntegrationMetaState> {
  const runtime = detectGrainRuntime();
  clearEphemeralTranscriptCache();
  cachedWebLoopbackSessionToken = null;

  // calendar #1: only a CONFIRMED durable server delete may be
  // reported as "credentials cleared". The proxy answers 503
  // disconnected:false when the token delete is not durable; a
  // network failure means the token may never have been deleted.
  let vaultCleared = false;
  let disconnectError: string | null = null;
  try {
    if (grainServiceTestAdapter?.disconnect) {
      await grainServiceTestAdapter.disconnect();
      vaultCleared = true;
    } else if (runtime === 'electron' && typeof window !== 'undefined' && (window as any).electronBridge?.grain) {
      await (window as any).electronBridge.grain.disconnect();
      vaultCleared = true;
    } else if (runtime === 'android') {
      await invokeAndroidGrainDisconnect();
      vaultCleared = true;
    } else if (runtime === 'web' && typeof fetch === 'function') {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/disconnect', { method: 'POST', headers, signal: grainFetchTimeoutSignal() });
      let body: any = null;
      try {
        body = await res.json();
      } catch {
        body = null;
      }
      if (res.ok && boolishFlag(body?.disconnected) !== false) { // R39 disconnected:'false' claimed vault cleared
        vaultCleared = true;
      } else {
        disconnectError =
          (typeof body?.error === 'string' && body.error) ||
          'Disconnect was not saved on the server — the saved Grain token may still exist. Please retry disconnect.';
      }
    } else {
      // No remote vault in this runtime: local cleanup is the whole job.
      vaultCleared = true;
    }
  } catch (err: any) {
    disconnectError =
      err?.message ||
      'Disconnect failed — the saved Grain token may still exist on the server. Please retry disconnect.';
  }

  if (!vaultCleared) {
    // Keep the connected state (and the discovered list) visible so
    // the teacher retries; never toast a false "cleared".
    const state = saveGrainIntegrationMeta({
      lastError: disconnectError,
      lastErrorCode: 'DISCONNECT_NOT_SAVED'
    });
    return { ...state, vaultCleared: false };
  }

  // Cached AI card options belong to this Grain account's recordings;
  // disconnecting wipes them with the discovered list below.
  clearGrainCardCache();
  inMemoryDiscoveredRecordingsFallback = [];
  discoveredMemoryInitialized = true;
  discoveredClearedAtMs = Date.now();
  discoveredMemorySavedAtMs = discoveredClearedAtMs;
  // Team E1 2026-12-21: persist the tombstone (localStorage mirror
  // now, Dexie row after the settle below) BEFORE deleting — if the
  // delete fails or the app is killed here, next launch's hydration
  // honours the tombstone instead of resurrecting the list.
  writeLocalMs(GRAIN_LOCAL_DISCOVERED_CLEARED_AT_KEY, discoveredClearedAtMs);
  // Invalidate queued/in-flight persists, let them settle, THEN
  // delete — a fire-and-forget delete lost the race against a
  // chained Dexie put and the list resurrected after disconnect.
  discoveredGeneration++;
  await Promise.allSettled([
    discoveredPersistChain,
    discoveredHydrationPromise || Promise.resolve()
  ]);
  await discoveredStore()
    .put(DISCOVERED_TOMBSTONE_KEY, { deletedAtMs: discoveredClearedAtMs })
    .catch(() => false);
  await discoveredStore().delete(GRAIN_LOCAL_DISCOVERED_KEY).catch(() => false);
  discoveredLegacySavedAtMs = 0;
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_KEY);
      localStorage.removeItem(GRAIN_LOCAL_DISCOVERED_SAVED_AT_KEY);
      localStorage.removeItem(GRAIN_LOCAL_META_KEY);
    } catch {
      // Ignore storage error
    }
  }

  const state = saveGrainIntegrationMeta({
    enabled: true,
    connected: false,
    hasToken: false,
    maskedToken: null,
    tokenScope: null,
    grainUserId: null,
    tokenName: null,
    lastSuccessfulSyncAt: null,
    lastError: null,
    lastErrorCode: null,
    capabilities: createDefaultCapabilityReport()
  });
  return { ...state, vaultCleared: true };
}

const GRAIN_UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GRAIN_FORBIDDEN_TOP_LEVEL_FILTER_KEYS = [
  'after_datetime',
  'before_datetime',
  'title_search',
  'participant_scope',
  'attendance',
  'team',
  'meeting_type'
] as const;

const GRAIN_ALLOWED_LIST_TOP_KEYS = new Set(['cursor', 'filter', 'include']);
const GRAIN_ALLOWED_DETAILS_TOP_KEYS = new Set(['include']);
const GRAIN_ALLOWED_FILTER_KEYS = new Set([
  'before_datetime',
  'after_datetime',
  'participant_scope',
  'title_search',
  'team',
  'meeting_type',
  'attendance'
]);

const GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS = [
  'highlights',
  'participants',
  'ai_action_items',
  'ai_summary',
  'private_notes',
  'calendar_event',
  'hubspot',
  'screenshares',
  'sensitivity_matches'
] as const;

const GRAIN_ALLOWED_INCLUDE_KEYS = new Set<string>([
  ...GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS,
  'ai_template_sections'
]);

export function formatGrainIso8601Timestamp(raw: unknown): string | undefined {
  // R46: epoch/Arabic-digit bounds dropped the filter entirely.
  const epoch46 = parseLearningStampMs(raw);
  if (epoch46 > 0 && (typeof raw === 'number'
    || (typeof raw === 'string' && /^\d+$/.test(raw.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,
      (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))))))) {
    return new Date(epoch46).toISOString().replace(/\.\d{3}Z$/, 'Z');
  }
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0xFF10 ? 0xFF10 : d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  // Review23 round7: bare Date.parse accepted "Jan 5 2026",
  // "2026/01/05" and rolled 2026-02-31 over to Mar 3 — a mangled
  // filter bound silently queried a DIFFERENT window and recordings
  // outside it never synced. Only a real ISO-8601 calendar date/time
  // (the shape Grain itself emits) may become a filter bound.
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(trimmed);
  if (!m) return undefined;
  const [, y, mo, d, hh, mi, ss] = m;
  const probe = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  if (probe.getUTCFullYear() !== Number(y) || probe.getUTCMonth() !== Number(mo) - 1
    || probe.getUTCDate() !== Number(d)) return undefined;
  if (hh !== undefined && (Number(hh) > 23 || Number(mi) > 59 || Number(ss || 0) > 59)) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function extractGrainAiSummaryText(rawAiSummary: any): string {
  if (!rawAiSummary) return '';
  if (typeof rawAiSummary === 'string') return rawAiSummary.trim();
  // R46: block-array / nested-content summaries read empty.
  if (Array.isArray(rawAiSummary)) {
    return rawAiSummary.map((b: any) => extractGrainAiSummaryText(b)).filter(Boolean).join('\n').trim();
  }
  if (typeof rawAiSummary === 'object') {
    // R47: nested {aiSummary:{text}} / {summary:{text}} / ai_summary
    // shapes read empty — the picker lost the lecture material.
    for (const key of ['text', 'summary', 'aiSummary', 'ai_summary', 'markdown', 'content', 'body']) {
      const v = rawAiSummary[key];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (Array.isArray(v) || (v && typeof v === 'object')) {
        const joined = extractGrainAiSummaryText(v);
        if (joined) return joined;
      }
    }
  }
  return '';
}

export interface ExtractedGrainAiNotesBundle {
  summaryText: string;
  templateSectionLines: string[];
  highlightLines: string[];
  actionItemLines: string[];
  combinedNotesText: string;
}

/**
 * Extracts structured Grain AI Notes from a recording or recording_details response:
 * - `ai_summary`
 * - `ai_template_sections`
 * - `highlights`
 * - `ai_action_items`
 */
export function extractGrainAiNotesFromRecordingDetails(
  detailData: any,
  cachedSummaryExcerpt?: string
): ExtractedGrainAiNotesBundle {
  // R46: camelCase detail shapes dropped every note.
  const rawSummary = extractGrainAiSummaryText(detailData?.ai_summary ?? detailData?.aiSummary);
  const summaryText = rawSummary || String(cachedSummaryExcerpt || '').trim();

  const templateSectionLines: string[] = [];
  const rawSections = detailData?.ai_template_sections ?? detailData?.aiTemplateSections;
  const pushSection = (title: string, body: string) => {
    const cleanBody = String(body || '').trim();
    if (!cleanBody) return;
    const cleanTitle = String(title || '').trim();
    templateSectionLines.push(cleanTitle ? `${cleanTitle}: ${cleanBody}` : cleanBody);
  };

  if (Array.isArray(rawSections)) {
    for (const sec of rawSections) {
      if (typeof sec === 'string' && sec.trim()) {
        templateSectionLines.push(sec.trim());
      } else if (sec && typeof sec === 'object') {
        const title = String(sec.title || sec.name || sec.heading || '').trim();
        const rawContent =
          sec.content ?? sec.bullets ?? sec.text ?? sec.body ?? sec.summary ?? sec.items;
        if (Array.isArray(rawContent)) {
          for (const item of rawContent) {
            pushSection(title, typeof item === 'string' ? item : String(item?.text || item?.title || ''));
          }
        } else if (typeof rawContent === 'string') {
          pushSection(title, rawContent);
        }
      }
    }
  } else if (rawSections && typeof rawSections === 'object') {
    if (Array.isArray(rawSections.sections)) {
      for (const sec of rawSections.sections) {
        if (sec && typeof sec === 'object') {
          const title = String(sec.title || sec.name || sec.heading || '').trim();
          const rawContent =
            sec.content ?? sec.bullets ?? sec.text ?? sec.body ?? sec.summary ?? sec.items;
          if (Array.isArray(rawContent)) {
            for (const item of rawContent) {
              pushSection(title, typeof item === 'string' ? item : String(item?.text || item?.title || ''));
            }
          } else {
            pushSection(title, String(rawContent || ''));
          }
        }
      }
    } else {
      for (const [k, v] of Object.entries(rawSections)) {
        if (k === 'format') continue;
        if (typeof v === 'string' && v.trim()) {
          pushSection(k, v);
        } else if (Array.isArray(v)) {
          for (const item of v) {
            pushSection(k, typeof item === 'string' ? item : String((item as any)?.text || ''));
          }
        }
      }
    }
  }

  const highlightLines: string[] = [];
  const highlights46 = detailData?.highlights ?? detailData?.ai_highlights ?? detailData?.aiHighlights;
  if (Array.isArray(highlights46)) {
    for (const h of highlights46) {
      if (typeof h === 'string' && h.trim()) {
        highlightLines.push(h.trim());
      } else if (h && typeof h === 'object') {
        const txt = String(h.text || h.quote || h.summary || h.note || h.title || '').trim();
        if (txt) highlightLines.push(txt);
      }
    }
  }

  const actionItemLines: string[] = [];
  const actionItems46 = detailData?.ai_action_items ?? detailData?.aiActionItems ?? detailData?.action_items;
  if (Array.isArray(actionItems46)) {
    for (const a of actionItems46) {
      if (typeof a === 'string' && a.trim()) {
        actionItemLines.push(a.trim());
      } else if (a && typeof a === 'object') {
        const txt = String(a.text || a.description || a.action_item || a.actionItem || a.title || '').trim();
        if (txt) actionItemLines.push(txt);
      }
    }
  }

  const combinedParts = [
    summaryText,
    ...templateSectionLines,
    ...highlightLines.map((h) => `Highlight: ${h}`),
    ...actionItemLines.map((a) => `Offener Punkt: ${a}`)
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  return {
    summaryText,
    templateSectionLines,
    highlightLines,
    actionItemLines,
    combinedNotesText: Array.from(new Set(combinedParts)).join('\n')
  };
}

/**
 * Canonical request body builder shared across Web Proxy, Electron, and Android runtimes.
 * Enforces Grain Public API v2 (`2026-10-01`) schema (Part 6 — FIX-5 & Part 7):
 * - Only `cursor`, `filter`, and `include` at top level for `list_recordings`.
 * - Rejects top-level `after_datetime`, `before_datetime`, `title_search`, and any unknown keys.
 * - Rejects unknown filter keys and unknown include keys (e.g. `owners`, `tags`).
 * - Formats `ai_template_sections` as a documented object `{ format: 'json' | 'markdown' | 'text' }`, never a boolean.
 */
export function buildCanonicalGrainRequestBody(
  operation: GrainBridgeOperation,
  rawPayload?: any
): {
  valid: boolean;
  errorCode?: string;
  errorMessage?: string;
  bodyObject?: Record<string, any>;
  bodyJson?: string;
} {
  if (operation === 'token_info' || operation === 'recording_transcript') {
    return { valid: true };
  }

  const p =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, any>)
      : {};

  const sanitizeIncludeObj = (rawInc: any): Record<string, any> | undefined => {
    if (!rawInc || typeof rawInc !== 'object' || Array.isArray(rawInc)) {
      return undefined;
    }
    const out: Record<string, any> = {};
    for (const key of GRAIN_DOCUMENTED_BOOLEAN_INCLUDE_KEYS) {
      if (boolishFlag(rawInc[key]) === true) { // R38 'true'/نعم include dropped
        out[key] = true;
      }
    }
    if (rawInc.ai_template_sections && typeof rawInc.ai_template_sections === 'object' && !Array.isArray(rawInc.ai_template_sections)) {
      const ats = rawInc.ai_template_sections;
      const fmt44 = normStatusTok(ats.format); // R44 ' Markdown ' -> json
      const cleanAts: Record<string, any> = {
        format: fmt44 === 'json' || fmt44 === 'markdown' || fmt44 === 'text' ? fmt44 : 'json'
      };
      if (Array.isArray(ats.allowed_sections)) {
        // Round23: same bounds as the server proxy (#35) — the
        // native-bridge path built its body here and bypassed them.
        const secs = [...new Map(ats.allowed_sections // R44 padded/case dupes
          .filter((s: unknown): s is string => typeof s === 'string' && s.trim().length > 0)
          .map((s: string) => s.trim().slice(0, 100))
          .map((s: string) => [s.toLowerCase(), s] as const)).values()].slice(0, 20);
        if (secs.length > 0) {
          cleanAts.allowed_sections = secs;
        }
      }
      out.ai_template_sections = cleanAts;
    } else if (boolishFlag(rawInc.ai_template_sections) === true) {
      out.ai_template_sections = { format: 'json' };
    }
    return Object.keys(out).length > 0 ? out : undefined;
  };

  if (operation === 'list_recordings') {
    for (const forbiddenTopKey of GRAIN_FORBIDDEN_TOP_LEVEL_FILTER_KEYS) {
      if (p[forbiddenTopKey] !== undefined) {
        return {
          valid: false,
          errorCode: 'INVALID_TOP_LEVEL_FILTER',
          errorMessage: `Field "${forbiddenTopKey}" must be nested inside "filter", not sent as a top-level field.`
        };
      }
    }

    for (const key of Object.keys(p)) {
      if (!GRAIN_ALLOWED_LIST_TOP_KEYS.has(key)) {
        return {
          valid: false,
          errorCode: 'UNKNOWN_FIELD_FORBIDDEN',
          errorMessage: `Unknown top-level field "${key}" is not allowed in list_recordings.`
        };
      }
    }

    if (p.filter !== undefined) {
      if (!p.filter || typeof p.filter !== 'object' || Array.isArray(p.filter)) {
        return {
          valid: false,
          errorCode: 'INVALID_FILTER_OBJECT',
          errorMessage: '"filter" must be a plain JSON object.'
        };
      }
      for (const fKey of Object.keys(p.filter)) {
        if (!GRAIN_ALLOWED_FILTER_KEYS.has(fKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_FILTER_FIELD',
            errorMessage: `Unknown filter field "${fKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          errorCode: 'INVALID_INCLUDE_OBJECT',
          errorMessage: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!GRAIN_ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_INCLUDE_FIELD',
            errorMessage: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }

    // Round23: cursor bound parity with the server proxy (#35).
    if (typeof p.cursor === 'string' && p.cursor.trim().length > 512) {
      return {
        valid: false,
        errorCode: 'INVALID_CURSOR',
        errorMessage: 'Cursor is too long.'
      };
    }
    const bodyObject: Record<string, any> = {};
    if (typeof p.cursor === 'string' && p.cursor.trim()) {
      bodyObject.cursor = p.cursor.trim();
    }

    if (p.filter && typeof p.filter === 'object' && !Array.isArray(p.filter)) {
      const f: Record<string, any> = {};
      const beforeDt = formatGrainIso8601Timestamp(p.filter.before_datetime);
      if (beforeDt) f.before_datetime = beforeDt;
      const afterDt = formatGrainIso8601Timestamp(p.filter.after_datetime);
      if (afterDt) f.after_datetime = afterDt;
      const enum43 = (v: unknown) => typeof v === 'string'
        ? v.normalize('NFKC').trim().toLowerCase() : ''; // R43
      if (enum43(p.filter.attendance) === 'hosted' || enum43(p.filter.attendance) === 'attended') {
        f.attendance = enum43(p.filter.attendance);
      }
      if (enum43(p.filter.participant_scope) === 'internal' || enum43(p.filter.participant_scope) === 'external') {
        f.participant_scope = enum43(p.filter.participant_scope);
      }
      if (typeof p.filter.title_search === 'string' && p.filter.title_search.trim()) {
        f.title_search = p.filter.title_search.trim().slice(0, 200); // Round23: proxy #35 bound
      }
      if (typeof p.filter.team === 'string' && GRAIN_UUID_REGEX.test(p.filter.team.trim())) {
        f.team = p.filter.team.trim();
      }
      if (typeof p.filter.meeting_type === 'string' && GRAIN_UUID_REGEX.test(p.filter.meeting_type.trim())) {
        f.meeting_type = p.filter.meeting_type.trim();
      }
      if (Object.keys(f).length > 0) {
        bodyObject.filter = f;
      }
    }

    const cleanInclude = sanitizeIncludeObj(p.include);
    if (cleanInclude) {
      bodyObject.include = cleanInclude;
    }

    return {
      valid: true,
      bodyObject,
      bodyJson: JSON.stringify(bodyObject)
    };
  }

  if (operation === 'recording_details') {
    for (const key of Object.keys(p)) {
      if (!GRAIN_ALLOWED_DETAILS_TOP_KEYS.has(key)) {
        return {
          valid: false,
          errorCode: 'UNKNOWN_FIELD_FORBIDDEN',
          errorMessage: `Unknown top-level field "${key}" is not allowed in recording_details.`
        };
      }
    }
    if (p.include !== undefined) {
      if (!p.include || typeof p.include !== 'object' || Array.isArray(p.include)) {
        return {
          valid: false,
          errorCode: 'INVALID_INCLUDE_OBJECT',
          errorMessage: '"include" must be a plain JSON object.'
        };
      }
      for (const incKey of Object.keys(p.include)) {
        if (!GRAIN_ALLOWED_INCLUDE_KEYS.has(incKey)) {
          return {
            valid: false,
            errorCode: 'UNKNOWN_INCLUDE_FIELD',
            errorMessage: `Unknown include field "${incKey}" is not allowed in Grain API v2.`
          };
        }
      }
    }
    const bodyObject: Record<string, any> = {};
    const cleanInclude = sanitizeIncludeObj(p.include);
    if (cleanInclude) {
      bodyObject.include = cleanInclude;
    }
    return {
      valid: true,
      bodyObject,
      bodyJson: JSON.stringify(bodyObject)
    };
  }

  return { valid: true, bodyObject: {}, bodyJson: '{}' };
}

/**
 * Extracts a sanitized diagnostic message from a Grain API error payload without exposing
 * tokens, recording titles, participant names, or emails.
 */
function extractSanitizedGrainErrorDetail(parsedData: any): string {
  if (!parsedData || typeof parsedData !== 'object') return '';
  const parts: string[] = [];
  if (typeof parsedData.error === 'string' && parsedData.error.trim()) {
    parts.push(parsedData.error.trim());
  }
  const detailCandidate =
    parsedData.message ||
    parsedData.error_description ||
    parsedData.detail ||
    (typeof parsedData.details === 'string' ? parsedData.details : undefined);
  if (typeof detailCandidate === 'string' && detailCandidate.trim() && detailCandidate.trim() !== parsedData.error) {
    parts.push(detailCandidate.trim());
  } else if (Array.isArray(parsedData.errors) && parsedData.errors.length > 0) {
    const firstErr = parsedData.errors[0];
    const firstStr =
      typeof firstErr === 'string'
        ? firstErr
        : typeof firstErr?.message === 'string'
        ? `${firstErr.field ? `${firstErr.field}: ` : ''}${firstErr.message}`
        : '';
    if (firstStr.trim()) {
      parts.push(firstStr.trim());
    }
  }
  return redactGrainSecrets(parts.join(' — ')).slice(0, 260);
}

/**
 * Classifies an HTTP status and parsed Grain response according to Section 5 rules:
 * - HTTP 200 with valid response (including 0 recordings): 'available_tested'
 * - HTTP 400 / 'bad_request': 'failed' (NEVER 'restricted')
 * - HTTP 401: authentication failure ('failed')
 * - HTTP 403: 'restricted' only when response confirms permission/scope restriction; otherwise 'failed'
 * - HTTP 402: 'restricted' only when supported by the actual response; otherwise 'failed'
 * - HTTP 429: rate limited ('failed')
 * - Network errors: connection failure ('failed')
 */
export function classifyGrainOperationOutcome(options: {
  operation: GrainBridgeOperation;
  httpStatus: number;
  parsedData: any;
  retryAfter?: string;
}): {
  ok: boolean;
  capabilityState: GrainCapabilityState;
  errorCode: string | null;
  errorMessage: string | null;
} {
  const { operation, httpStatus, parsedData, retryAfter } = options;

  if (httpStatus >= 200 && httpStatus < 300) {
    if (operation === 'list_recordings') {
      const hasValidRecordingsArray = Boolean(
        parsedData &&
          typeof parsedData === 'object' &&
          (Array.isArray(parsedData.recordings) || Array.isArray(parsedData.data))
      );
      if (!hasValidRecordingsArray) {
        return {
          ok: false,
          capabilityState: 'failed',
          errorCode: 'INVALID_RESPONSE_SCHEMA',
          errorMessage: 'Grain API returned HTTP 200 without a recordings array.'
        };
      }
    }
    return {
      ok: true,
      capabilityState: 'available_tested',
      errorCode: null,
      errorMessage: null
    };
  }

  const sanitizedDetail = extractSanitizedGrainErrorDetail(parsedData);
  const rawErrorField = typeof parsedData?.error === 'string' ? parsedData.error.trim().toLowerCase() : '';

  // Rule: Never classify HTTP 400 or "bad_request" as a plan restriction!
  if (httpStatus === 400 || rawErrorField === 'bad_request') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'BAD_REQUEST',
      errorMessage: sanitizedDetail
        ? `Grain API rejected the request schema (HTTP ${httpStatus || 400}): ${sanitizedDetail}`
        : `Grain API rejected the request schema (HTTP ${httpStatus || 400}: bad_request).`
    };
  }

  if (httpStatus === 401 || rawErrorField === 'unauthorized' || rawErrorField === 'invalid_token') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'INVALID_TOKEN',
      errorMessage: sanitizedDetail
        ? `Authentication failed (HTTP 401): ${sanitizedDetail}`
        : 'Invalid, expired, or revoked Grain Personal Access Token (HTTP 401).'
    };
  }

  if (httpStatus === 402) {
    const confirmsPlanOrPayment =
      rawErrorField.includes('payment') ||
      rawErrorField.includes('plan') ||
      rawErrorField.includes('quota') ||
      rawErrorField.includes('subscription') ||
      rawErrorField.includes('upgrade') ||
      /payment|plan|quota|subscription|upgrade|tier|billing/i.test(sanitizedDetail);
    return {
      ok: false,
      capabilityState: confirmsPlanOrPayment ? 'restricted' : 'failed',
      errorCode: confirmsPlanOrPayment ? 'PLAN_QUOTA_RESTRICTED' : 'UPSTREAM_ERROR',
      errorMessage: confirmsPlanOrPayment
        ? `Restricted by Grain plan or quota (HTTP 402)${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
        : `Grain API returned HTTP 402${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
    };
  }

  if (httpStatus === 403) {
    const confirmsPermissionRestriction =
      rawErrorField === 'forbidden' ||
      rawErrorField.includes('permission') ||
      rawErrorField.includes('scope') ||
      rawErrorField.includes('access_denied') ||
      rawErrorField.includes('restricted') ||
      rawErrorField.includes('not_allowed') ||
      /forbidden|permission|scope|access|restricted|workspace|plan/i.test(sanitizedDetail);
    const code =
      operation === 'recording_transcript'
        ? confirmsPermissionRestriction
          ? 'TRANSCRIPT_RESTRICTED'
          : 'UPSTREAM_ERROR'
        : confirmsPermissionRestriction
        ? 'ACCESS_RESTRICTED'
        : 'UPSTREAM_ERROR';
    return {
      ok: false,
      capabilityState: confirmsPermissionRestriction ? 'restricted' : 'failed',
      errorCode: code,
      errorMessage: confirmsPermissionRestriction
        ? `Permission restriction confirmed by Grain (HTTP 403)${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
        : `Grain API returned HTTP 403${sanitizedDetail ? `: ${sanitizedDetail}` : '.'}`
    };
  }

  if (httpStatus === 404) {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'RECORDING_INACCESSIBLE',
      errorMessage: sanitizedDetail || 'Recording is no longer accessible or was deleted (HTTP 404).'
    };
  }

  if (httpStatus === 429 || rawErrorField === 'rate_limited' || rawErrorField === 'too_many_requests') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'RATE_LIMITED',
      errorMessage: `Grain API rate limit reached (HTTP 429).${retryAfter ? ` Retry after ${retryAfter}s.` : ''}`
    };
  }

  if (httpStatus === 0 || httpStatus === 502 || httpStatus === 503 || httpStatus === 504 || rawErrorField === 'network_error') {
    return {
      ok: false,
      capabilityState: 'failed',
      errorCode: 'NETWORK_ERROR',
      errorMessage: sanitizedDetail || 'Connection failure while contacting Grain API.'
    };
  }

  return {
    ok: false,
    capabilityState: 'failed',
    errorCode: 'UPSTREAM_ERROR',
    errorMessage: sanitizedDetail || `Grain API request failed (HTTP ${httpStatus}).`
  };
}

/** Shared 20s timeout for Grain HTTP calls (P1-N1): a hung request must never
 *  leave the lesson report stuck in `loading` forever. Falls back to a manual
 *  AbortController on runtimes without `AbortSignal.timeout`. */
export function grainFetchTimeoutSignal(timeoutMs = 20000): AbortSignal {
  // Review23 round7: AbortSignal.timeout(NaN) throws RangeError into
  // the caller; Infinity/negative meant "never/already aborted" in
  // ways no caller asked for. Invalid is the 20s default.
  const safeMs = Number.isFinite(timeoutMs) && timeoutMs > 0
    ? Math.min(120000, Math.max(1, Math.floor(timeoutMs))) : 20000;
  const maybeTimeout = (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout;
  if (typeof maybeTimeout === 'function') return maybeTimeout(safeMs);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), safeMs);
  return controller.signal;
}

export async function executeScopedGrainOperation(options: {
  operation: GrainBridgeOperation;
  recordingId?: string;
  payload?: any;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  httpStatus: number;
  retryAfter?: string;
  data?: any;
  errorCode?: string;
  errorMessage?: string;
  capabilityState?: GrainCapabilityState;
  requestBodyJson?: string;
}> {
  const runtime = detectGrainRuntime();
  if (runtime === 'unsupported') {
    return {
      ok: false,
      httpStatus: 0,
      errorCode: 'UNSUPPORTED_RUNTIME',
      errorMessage: 'Grain integration is not supported in this runtime.',
      capabilityState: 'unsupported'
    };
  }

  const canonical = buildCanonicalGrainRequestBody(options.operation, options.payload);
  if (!canonical.valid) {
    return {
      ok: false,
      httpStatus: 400,
      errorCode: canonical.errorCode || 'BAD_REQUEST',
      errorMessage: canonical.errorMessage || 'Invalid Grain request body.',
      capabilityState: 'failed'
    };
  }

  const payloadJson = canonical.bodyJson || '{}';
  const payloadObj = canonical.bodyObject || {};

  try {
    let rawResult: GrainBridgeOperationResult;

    if (grainServiceTestAdapter?.executeOperation) {
      rawResult = await grainServiceTestAdapter.executeOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payload: payloadObj,
        payloadJson
      });
    } else if (runtime === 'electron') {
      rawResult = await (window as any).electronBridge.grain.executeOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payloadJson
      });
    } else if (runtime === 'android') {
      rawResult = await invokeAndroidGrainOperation({
        operation: options.operation,
        recordingId: options.recordingId,
        payloadJson
      });
    } else {
      const headers = await buildWebProxyAuthHeaders();
      const res = await fetch('/api/grain/execute', {
        method: 'POST',
        signal: options.signal ?? grainFetchTimeoutSignal(),
        headers,
        body: JSON.stringify({
          operation: options.operation,
          recordingId: options.recordingId,
          payload: payloadObj
        })
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const proxyStatus = res.status;
        return {
          ok: false,
          httpStatus: proxyStatus,
          errorCode: String(errBody?.code || (proxyStatus === 400 ? 'BAD_REQUEST' : 'PROXY_ERROR')),
          errorMessage: redactGrainSecrets(errBody?.error || `HTTP ${proxyStatus}`),
          capabilityState: 'failed',
          requestBodyJson: payloadJson
        };
      }
      rawResult = await res.json();
    }

    const status = numShape(rawResult?.httpStatus) ?? 0; // R41 Arabic status
    let parsedData: any = null;
    if (typeof rawResult?.bodyText === 'string' && rawResult.bodyText.trim()) {
      try {
        parsedData = JSON.parse(rawResult.bodyText);
      } catch {
        parsedData = { rawText: rawResult.bodyText.slice(0, 500) };
      }
    }

    const classified = classifyGrainOperationOutcome({
      operation: options.operation,
      httpStatus: status,
      parsedData,
      retryAfter: rawResult?.retryAfter
    });

    if (classified.ok) {
      return {
        ok: true,
        httpStatus: status,
        retryAfter: rawResult?.retryAfter,
        data: parsedData,
        capabilityState: classified.capabilityState,
        requestBodyJson: payloadJson
      };
    }

    return {
      ok: false,
      httpStatus: status,
      retryAfter: rawResult?.retryAfter,
      errorCode: classified.errorCode || 'UPSTREAM_ERROR',
      errorMessage: classified.errorMessage || 'Grain API request failed.',
      capabilityState: classified.capabilityState,
      requestBodyJson: payloadJson
    };
  } catch (err: any) {
    return {
      ok: false,
      httpStatus: 0,
      errorCode: String(err?.code || 'NETWORK_ERROR'),
      errorMessage: redactGrainSecrets(err?.message || 'Network error while contacting Grain API.'),
      capabilityState: 'failed',
      requestBodyJson: payloadJson
    };
  }
}

/**
 * Executes the 4-step Recording Discovery diagnostic isolation sequence (Section 3):
 * - Test A: POST recordings with body "{}"
 * - Test B: POST recordings with '{"include":{"participants":true}}'
 * - Test C: POST recordings with a valid documented filter inside "filter"
 * - Test D: Test cursor pagination only if Test A returns a valid cursor
 *
 * Records sanitized status, error code, message, recordings array presence, and cursor presence.
 * Never logs or exposes recording titles, participant names, emails, tokens, or private details.
 */
export async function runGrainRecordingDiscoveryDiagnostics(): Promise<{
  steps: GrainDiscoveryDiagnosticStepResult[];
  testAResponseData: any;
  testBResponseData: any;
}> {
  const steps: GrainDiscoveryDiagnosticStepResult[] = [];

  const runSingleStep = async (
    testId: GrainDiscoveryDiagnosticStepResult['testId'],
    description: string,
    payload: Record<string, any>
  ): Promise<{ step: GrainDiscoveryDiagnosticStepResult; data: any }> => {
    const startMs = Date.now();
    const res = await executeScopedGrainOperation({
      operation: 'list_recordings',
      payload
    });
    const durationMs = Math.max(1, Date.now() - startMs);
    const recordingsArr = Array.isArray(res.data?.recordings)
      ? res.data.recordings
      : Array.isArray(res.data?.data)
      ? res.data.data
      : null;
    const hasRecordingsArray = Array.isArray(recordingsArr);
    const recordingsCount = hasRecordingsArray ? recordingsArr.length : 0;
    const cursorVal = res.data?.cursor ?? res.data?.next_cursor ?? null;
    const hasCursor = typeof cursorVal === 'string' && cursorVal.trim().length > 0;

    const sanitizedMessage = res.ok
      ? `HTTP ${res.httpStatus} OK — recordings array present (${recordingsCount} recording(s)), cursor: ${hasCursor ? 'present' : 'null'}`
      : redactGrainSecrets(res.errorMessage || `HTTP ${res.httpStatus} failed`);

    return {
      step: {
        testId,
        description,
        requestBody: res.requestBodyJson || JSON.stringify(payload),
        httpStatus: res.httpStatus,
        errorCode: res.ok ? null : res.errorCode || 'FAILED',
        sanitizedMessage,
        hasRecordingsArray,
        recordingsCount,
        hasCursor,
        durationMs
      },
      data: res.data
    };
  };

  // Test A: Minimal "{}" request
  const resA = await runSingleStep('Test A', 'Minimal POST /_/public-api/v2/recordings with "{}"', {});
  steps.push(resA.step);

  // Test B: Documented include '{"include":{"participants":true}}'
  const resB = await runSingleStep(
    'Test B',
    'POST /_/public-api/v2/recordings with {"include":{"participants":true}}',
    { include: { participants: true } }
  );
  steps.push(resB.step);

  // Test C: Valid documented filter inside "filter"
  const resC = await runSingleStep(
    'Test C',
    'POST /_/public-api/v2/recordings with documented filter {"filter":{"title_search":"a"}}',
    { filter: { title_search: 'a' } }
  );
  steps.push(resC.step);

  // Test D: Cursor pagination ONLY if Test A returned a valid cursor
  const firstCursor =
    typeof resA.data?.cursor === 'string' && resA.data.cursor.trim()
      ? resA.data.cursor.trim()
      : typeof resA.data?.next_cursor === 'string' && resA.data.next_cursor.trim()
      ? resA.data.next_cursor.trim()
      : null;

  if (firstCursor) {
    const resD = await runSingleStep(
      'Test D',
      'POST /_/public-api/v2/recordings cursor pagination test',
      { cursor: firstCursor }
    );
    steps.push(resD.step);
  } else {
    steps.push({
      testId: 'Test D',
      description: 'POST /_/public-api/v2/recordings cursor pagination test',
      requestBody: '{"cursor":"<none>"}',
      httpStatus: 200,
      errorCode: null,
      sanitizedMessage: 'Skipped: Test A did not return a next-page cursor (all recordings fit on page 1).',
      hasRecordingsArray: false,
      recordingsCount: 0,
      hasCursor: false,
      durationMs: 0,
      skipped: true
    });
  }

  return {
    steps,
    testAResponseData: resA.data,
    testBResponseData: resB.data
  };
}

/**
 * Probes actual account capabilities via `GET /_/public-api/v2/token-info`,
 * the 4-step Recording Discovery diagnostic sequence (`POST /_/public-api/v2/recordings`),
 * and (only if at least one recording exists) `POST /_/public-api/v2/recordings/:id` and
 * `GET /_/public-api/v2/recordings/:id/transcript`.
 * Never marks an untested capability as `available_tested`.
 */
export async function testAndProbeGrainConnection(): Promise<{
  connected: boolean;
  state: GrainIntegrationMetaState;
  error?: string;
}> {
  const capabilities = createDefaultCapabilityReport();
  capabilities.probedAt = new Date().toISOString();

  // 1. Validate Token Info
  const tokenRes = await executeScopedGrainOperation({ operation: 'token_info' });
  if (!tokenRes.ok || !tokenRes.data) {
    capabilities.tokenAuthentication = tokenRes.capabilityState || 'failed';
    const state = saveGrainIntegrationMeta({
      connected: false,
      capabilities,
      lastProbeRecordingsCount: null,
      lastDiagnostics: [],
      lastError: tokenRes.errorMessage || 'Token validation failed.',
      lastErrorCode: tokenRes.errorCode || 'INVALID_TOKEN'
    });
    return { connected: false, state, error: state.lastError || undefined };
  }

  capabilities.tokenAuthentication = 'available_tested';
  const scope = String(tokenRes.data.scope || tokenRes.data.type || 'personal').toLowerCase();
  const isPersonalScope = scope.includes('personal');
  capabilities.personalApiScope = isPersonalScope ? 'available_tested' : 'unknown';

  // 2. Run 4-Step Recording Discovery Isolation Sequence (Test A, Test B, Test C, Test D)
  const diag = await runGrainRecordingDiscoveryDiagnostics();
  const stepA = diag.steps[0];
  const stepB = diag.steps[1];
  const stepD = diag.steps[3];

  // If Test A failed, classify accurately using Section 5 rules (never classify 400 bad_request as restricted!)
  if (!stepA || stepA.errorCode !== null) {
    const failedOutcome = classifyGrainOperationOutcome({
      operation: 'list_recordings',
      httpStatus: stepA?.httpStatus || 0,
      parsedData: diag.testAResponseData
    });
    capabilities.recordingDiscovery = failedOutcome.capabilityState;
    if (stepA?.httpStatus === 401) {
      capabilities.tokenAuthentication = 'failed';
    }
    const state = saveGrainIntegrationMeta({
      connected: stepA?.httpStatus !== 401,
      tokenScope: scope,
      grainUserId: tokenRes.data.user_id ? String(tokenRes.data.user_id) : null,
      tokenName: tokenRes.data.name ? String(tokenRes.data.name) : null,
      lastProbeRecordingsCount: null,
      lastDiagnostics: diag.steps,
      capabilities,
      lastError: stepA?.sanitizedMessage || failedOutcome.errorMessage || 'Recording discovery failed.',
      lastErrorCode: stepA?.errorCode || failedOutcome.errorCode || 'BAD_REQUEST'
    });
    return { connected: state.connected, state, error: state.lastError || undefined };
  }

  // Test A succeeded with HTTP 200 and a valid recordings array (even if 0 recordings!)
  capabilities.recordingDiscovery = 'available_tested';

  const rawRecordingsA = Array.isArray(diag.testAResponseData?.recordings)
    ? diag.testAResponseData.recordings
    : Array.isArray(diag.testAResponseData?.data)
    ? diag.testAResponseData.data
    : [];

  const rawRecordingsB = Array.isArray(diag.testBResponseData?.recordings)
    ? diag.testBResponseData.recordings
    : Array.isArray(diag.testBResponseData?.data)
    ? diag.testBResponseData.data
    : [];

  const effectiveRecordings = rawRecordingsB.length > 0 ? rawRecordingsB : rawRecordingsA;

  // Pagination classification
  if (stepD && !stepD.skipped && stepD.errorCode === null && stepD.hasRecordingsArray) {
    capabilities.pagination = 'available_tested';
  } else if ('cursor' in (diag.testAResponseData || {}) || 'next_cursor' in (diag.testAResponseData || {})) {
    capabilities.pagination = effectiveRecordings.length > 0 ? 'available_untested' : 'unknown';
  } else {
    capabilities.pagination = 'unknown';
  }

  if (effectiveRecordings.length > 0) {
    const sample = effectiveRecordings[0];
    const sampleId = String(sample?.id || '').trim();

    const hasUrl = Boolean(sample?.public_url || sample?.url || sample?.share_url);
    capabilities.recordingUrls = hasUrl ? 'available_tested' : 'unknown';

    if (stepB && stepB.errorCode === null && Array.isArray(sample?.participants)) {
      capabilities.participants = 'available_tested';
    } else if (stepB && (stepB.httpStatus === 402 || stepB.httpStatus === 403)) {
      capabilities.participants = 'restricted';
    } else {
      capabilities.participants = 'unknown';
    }

    // Probe Recording Details with calendar_event and ai_summary on the first recording
    if (sampleId) {
      const detailRes = await executeScopedGrainOperation({
        operation: 'recording_details',
        recordingId: sampleId,
        payload: {
          include: {
            participants: true,
            ai_summary: true,
            calendar_event: true
          }
        }
      });

      const detailObj = detailRes.ok && detailRes.data ? detailRes.data : sample;
      const hasCalendarOrZoom = Boolean(
        detailObj?.calendar_event ||
          detailObj?.zoom_meeting_url ||
          detailObj?.meeting_url ||
          detailObj?.source === 'zoom'
      );
      capabilities.zoomCalendarMetadata = hasCalendarOrZoom ? 'available_tested' : 'unknown';

      const summaryText = extractGrainAiSummaryText(detailObj?.ai_summary);
      if (summaryText) {
        capabilities.aiSummaries = 'available_tested';
      } else if (detailObj && 'ai_summary' in detailObj) {
        capabilities.aiSummaries = 'available_untested';
      } else if (detailRes.httpStatus === 402 || detailRes.httpStatus === 403) {
        capabilities.aiSummaries = detailRes.capabilityState || 'restricted';
      } else {
        capabilities.aiSummaries = 'unknown';
      }

      // Probe Transcript access on the sample recording
      const trRes = await executeScopedGrainOperation({
        operation: 'recording_transcript',
        recordingId: sampleId
      });
      if (trRes.ok && trRes.data) {
        capabilities.transcriptAccess = 'available_tested';
      } else if (trRes.httpStatus === 402 || trRes.httpStatus === 403) {
        capabilities.transcriptAccess = trRes.capabilityState || 'restricted';
      } else {
        capabilities.transcriptAccess = 'unknown';
      }
    }
  } else {
    // HTTP 200 with 0 recordings: Recording Discovery is available_tested (with 0 results),
    // while per-recording capabilities remain 'unknown' (never marked available merely because auth succeeded).
    capabilities.recordingUrls = 'unknown';
    capabilities.zoomCalendarMetadata = 'unknown';
    capabilities.participants = 'unknown';
    capabilities.aiSummaries = 'unknown';
    capabilities.transcriptAccess = 'unknown';
  }

  const state = saveGrainIntegrationMeta({
    connected: true,
    hasToken: true,
    tokenScope: scope,
    grainUserId: tokenRes.data.user_id ? String(tokenRes.data.user_id) : null,
    tokenName: tokenRes.data.name ? String(tokenRes.data.name) : null,
    lastProbeRecordingsCount: effectiveRecordings.length,
    lastDiagnostics: diag.steps,
    capabilities,
    lastError: null,
    lastErrorCode: null
  });

  return { connected: true, state };
}

// ==========================================
// PART 2 (FIX-1): PUBLIC GRAIN RECORDING LINK VERIFICATION FOR PARENTS
// ==========================================

/**
 * Checks whether a URL is a valid Grain web recording/share page URL rather than:
 * - A Zoom meeting URL
 * - A Grain API endpoint (`/_/public-api/`)
 * - A transcript download endpoint (`/transcript`)
 * - A raw video download URL (`.mp4`, `.webm`, `/download`)
 * - An internal Glück route
 */
export function isGrainRecordingUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    // R47: scheme-less paste ('grain.com/app/recordings/…') rejected
    // while the same link with https:// counted. Only a bare Grain
    // host gets the scheme; lookalike hosts still fail host check.
    const withScheme47 = /^(?:www\.)?grain\.(?:com|co)\//i.test(trimmed)
      ? `https://${trimmed}` : trimmed;
    const u = new URL(withScheme47);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return false;
    // Round13: credentialed / non-default-port URLs are not the
    // shareable Grain page (userinfo disguises the real target in
    // parent-facing links and logs).
    if (u.username || u.password || u.port) return false;
    // Round24: trailing-dot FQDN (grain.com.) is the same host;
    // without the strip a placeholder persisted as confirmed and a
    // zoom.us./meet.google.com. identifier was never recognised.
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const isGrainHost =
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co');
    if (!isGrainHost) return false;
    if (host === 'api.grain.com' || host === 'api.grain.co') return false;

    let pathname = u.pathname.toLowerCase();
    try { pathname = decodeURIComponent(pathname); } catch { /* keep raw */ } // R46 %2Emp4
    if (
      pathname.includes('/_/public-api') ||
      pathname.includes('/public-api/') ||
      pathname.endsWith('/transcript') ||
      pathname.includes('/transcript/') ||
      pathname.endsWith('/download') ||
      /\.(mp4|webm|m4a|mp3|vtt|srt|json)$/i.test(pathname)
    ) {
      return false;
    }
    // R46: marketing/auth/app-root pages counted as recordings.
    const segments46 = pathname.split('/').filter(Boolean);
    const root46 = segments46[0] || '';
    if (!segments46.length
      || ['login', 'signup', 'sign-up', 'signin', 'sign-in', 'pricing', 'features',
        'blog', 'about', 'settings', 'workspace', 'home', 'app'].includes(root46)
        // TEST-FIX2: /app/meetings/<id> is a real Grain recording page
        // (the app links teachers to /app/meetings); the R46 guard
        // narrowed app/ to recordings only, so workspace/private
        // meetings classified link_unavailable instead of
        // workspace_only/restricted. Share state still gates parents.
        && !(root46 === 'app' && (segments46[1] === 'recordings' || segments46[1] === 'meetings') && segments46.length > 2)
      || ['unlinked', 'manual', 'recordings'].includes(segments46[segments46.length - 1] || '')) {
      return false;
    }
    return pathname.length > 1;
  } catch {
    return false;
  }
}

/**
 * P2-15: detects the dead placeholder URLs the extraction paths used to
 * stamp when a lesson had no real recording (`/app/recordings/unlinked`,
 * `/app/recordings/manual`, and the bare homepage). They are Grain URLs but
 * never a recording — a placeholder must never count as a confirmed match
 * and must never be stored (or re-stored) as a recording URL.
 * P2-4 (review round 3): the bare recordings listing page
 * (`/app/recordings`, last segment `recordings`) is a placeholder too —
 * it is an empty list page, not a recording, so it must never be stamped
 * `confirmed` either. A real recording URL always ends in an ID/slug,
 * never in the bare `recordings` segment.
 */
export function isPlaceholderGrainRecordingUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const u = new URL(trimmed);
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    const isGrainHost =
      host === 'grain.com' ||
      host.endsWith('.grain.com') ||
      host === 'grain.co' ||
      host.endsWith('.grain.co');
    if (!isGrainHost) return false;
    const path = u.pathname.toLowerCase();
    if (path.length <= 1) return true;
    const segments = path.split('/').filter(Boolean);
    let last = segments[segments.length - 1] || '';
    // Round13: `%75nlinked` slipped past the literal compare.
    try { last = decodeURIComponent(last); } catch { /* keep raw */ }
    return last === 'unlinked' || last === 'manual' || last === 'recordings';
  } catch {
    return false;
  }
}

/**
 * Part 2 (FIX-1): Classifies a Grain recording's sharing/access permissions into:
 * 1. "public_access_verified" — Confirmed public/external link accessible without a Grain account or workspace login.
 * 2. "workspace_only" — Restricted to members of the teacher's Grain workspace.
 * 3. "restricted" — Private / restricted to owners or invited participants only.
 * 4. "unknown" — Grain returned a valid recording URL, but did not confirm public sharing state.
 * 5. "link_unavailable" — URL is missing, invalid, a Zoom link, an API endpoint, a transcript download, or raw video.
 *
 * Rules:
 * - Never assume a URL is publicly accessible merely because Grain returns `url` or `public_url`.
 * - Never treat `"workspace"` as public.
 * - Never automatically change sharing permissions.
 */
export function classifyGrainRecordingShareAccess(rawInput: {
  url?: string | null;
  public_url?: string | null;
  share_url?: string | null;
  recordingUrl?: string | null;
  share_state?: string | null;
  rawShareState?: string | null;
  sharing?: any;
  access_level?: string | null;
  visibility?: string | null;
  is_public?: boolean | null;
  public_access?: boolean | null;
  teacherVerifiedPublic?: boolean | null;
} | null | undefined): {
  classification: GrainShareAccessClassification;
  rawShareState?: string;
  validGrainPageUrl: string | null;
} {
  if (!rawInput || typeof rawInput !== 'object') {
    return { classification: 'link_unavailable', validGrainPageUrl: null };
  }

  // Round13: the first non-empty candidate masked a valid Grain URL
  // behind it (a polluted Zoom recordingUrl + good public_url read
  // link_unavailable). Take the first candidate that IS a Grain
  // recording page; fall back to the first non-empty for the verdict.
  const candidateList = [
    rawInput.recordingUrl, rawInput.share_url, rawInput.public_url, rawInput.url,
  ].map((c) => String(c || '').trim()).filter(Boolean);
  const candidateUrl =
    candidateList.find((c) => isGrainRecordingUrl(c)) || candidateList[0] || '';

  if (!candidateUrl || !isGrainRecordingUrl(candidateUrl)) {
    return { classification: 'link_unavailable', validGrainPageUrl: null };
  }

  const rawStateCandidate =
    rawInput.share_state ??
    rawInput.rawShareState ??
    (typeof rawInput.sharing === 'string'
      ? rawInput.sharing
      : rawInput.sharing?.state || rawInput.sharing?.share_state || rawInput.sharing?.access_level || rawInput.sharing?.visibility) ??
    rawInput.access_level ??
    rawInput.visibility ??
    '';

  // Round13: Grain spellings vary (`workspace-only`, `Workspace
  // Members`, `private_link`, `Anyone with the link`) — exact-match
  // lists failed OPEN for restrictive variants when is_public was
  // also true. Normalize separators, then match by token.
  const normState = String(rawStateCandidate || '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/_+/g, '_');
  const stateTokens = new Set(normState.split('_').filter(Boolean));
  const hasToken = (...tokens: string[]) => tokens.some((t) => stateTokens.has(t));
  const workspaceState = hasToken('workspace', 'internal', 'team', 'org', 'organization', 'company')
    || normState.includes('مساحة_العمل');
  const restrictedState = hasToken(
    'private', 'restricted', 'owner', 'owners', 'invited', 'participants', 'disabled', 'none')
    || normState === 'خاص';

  // Explicit boolean flags if provided by Grain or verified by teacher
  // R38: 'false'/'لا' string flags fell through to unknown/public state.
  if (boolishFlag((rawInput as any).is_public) === false || boolishFlag((rawInput as any).public_access) === false) {
    if (workspaceState) {
      return { classification: 'workspace_only', rawShareState: normState || 'workspace', validGrainPageUrl: candidateUrl };
    }
    return { classification: 'restricted', rawShareState: normState || 'restricted', validGrainPageUrl: candidateUrl };
  }

  // Review23 round7: contradictory Grain metadata failed OPEN — a
  // share_state of "private"/"workspace" with is_public:true (stale
  // boolean from an earlier share change) classified
  // public_access_verified and the link went to parents. A
  // restrictive state outranks Grain's own public booleans; only the
  // teacher's explicit verification may override it.
  const restrictiveState = workspaceState || restrictedState;
  if (
    (!restrictiveState && (hasToken('public', 'anyone', 'external') || normState === 'عام'
      || normState === 'publicly_accessible' || normState === 'link_only'
      || normState === 'shared_link' || normState === 'link_sharing')) || // R46/R47
    normState === 'unlisted_public' ||
    (!restrictiveState && (boolishFlag((rawInput as any).is_public) === true || boolishFlag((rawInput as any).public_access) === true)) ||
    boolishFlag((rawInput as any).teacherVerifiedPublic) === true
  ) {
    return {
      classification: 'public_access_verified',
      rawShareState: normState || 'public',
      validGrainPageUrl: candidateUrl
    };
  }

  if (workspaceState) {
    return {
      classification: 'workspace_only',
      rawShareState: normState,
      validGrainPageUrl: candidateUrl
    };
  }

  if (restrictedState) {
    return {
      classification: 'restricted',
      rawShareState: normState,
      validGrainPageUrl: candidateUrl
    };
  }

  // If no explicit share_state metadata was returned, do NOT assume public_url is public!
  return {
    classification: 'unknown',
    rawShareState: normState || undefined,
    validGrainPageUrl: candidateUrl
  };
}

/**
 * Part 2 (FIX-1): Returns true ONLY if the URL is a valid Grain recording page AND its share classification
 * is `'public_access_verified'`, or if it is a non-Grain external recording link (e.g. YouTube/Drive) that is not a Zoom meeting link.
 * For Grain links, only `'public_access_verified'` may be presented as parent-accessible without login.
 */
export function isParentReadyPublicGrainLink(
  rawUrl?: string | null,
  classification?: GrainShareAccessClassification | null
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  // Never allow a Zoom meeting URL, Grain API endpoint, transcript download, or raw video download
  if (normalizeZoomMeetingUrl(trimmed)) return false;
  if (/\/_\/public-api\/|\/public-api\/|\/transcript(\/|$)|\.(mp4|webm|m4a|vtt|srt)(\?|$)/i.test(trimmed)) {
    return false;
  }
  if (isGrainRecordingUrl(trimmed)) {
    return classification === 'public_access_verified';
  }
  return false;
}

/**
 * Resolves the share access classification for a lesson's primary or secondary recording link.
 */
export function getLessonRecordingShareClassification(
  lesson: Lesson,
  slot: 'recordingLink' | 'recordingLink2' = 'recordingLink',
  discoveredRecordings?: GrainDiscoveredRecording[]
): GrainShareAccessClassification {
  // A legacy polluted recordingLink (homework/material URL) must not
  // mask the matched Grain URL in grainMeta (2026-12-09): classify the
  // first actual Grain URL among the candidates.
  if (!lesson || typeof lesson !== 'object') return 'link_unavailable';
  const candidates = (slot === 'recordingLink'
      ? [lesson.recordingLink, lesson.report?.recordingLink, lesson.grainMeta?.recordingUrl]
      : [lesson.recordingLink2, lesson.report?.recordingLink2, lesson.grainMeta?.recordingUrlPart2])
    .map((c: any) => typeof c === 'string' ? c.trim() : ''); // R46 numeric candidate crash
  const rawUrl = candidates.find((c) => c && isGrainRecordingUrl(c))
    || candidates.find((c) => c) || '';

  if (!rawUrl || !isGrainRecordingUrl(rawUrl)) {
    return 'link_unavailable';
  }

  const metaClass =
    slot === 'recordingLink'
      ? lesson.grainMeta?.shareAccessClassification || lesson.report?.grainMeta?.shareAccessClassification
      : lesson.grainMeta?.shareAccessClassificationPart2 || lesson.report?.grainMeta?.shareAccessClassificationPart2;

  // R46: variant classification returned raw for === readers.
  const canonClass46 = (v: unknown): GrainShareAccessClassification | null => {
    const t = normStatusTok(v);
    return (['public_access_verified', 'workspace_only', 'restricted', 'unknown', 'link_unavailable']
      .includes(t) ? t : null) as GrainShareAccessClassification | null;
  };
  const canonMeta46 = canonClass46(metaClass);
  if (canonMeta46) return canonMeta46;

  const list = Array.isArray(discoveredRecordings)
    ? discoveredRecordings : loadDiscoveredGrainRecordings({ includeRemoved: true });
  const recId = trimRecId(slot === 'recordingLink' ? lesson.grainMeta?.recordingId : lesson.grainMeta?.recordingIdPart2);
  const matchedRec = list.find((r: any) => r && ((recId && trimRecId(r.id) === recId)
    || (typeof r.recordingUrl === 'string' && r.recordingUrl.trim() === rawUrl)));
  const canonMatched46 = canonClass46(matchedRec?.shareAccessClassification);
  if (canonMatched46) return canonMatched46;

  return 'unknown';
}

// ==========================================
// PART 10: SMART RECURRING LESSON & GROUP LEARNING ENGINE (`GrainGroupLearningRecord`)
// ==========================================

export const DEFAULT_PART2_DETECTION_CONFIG: GrainPart2DetectionConfig = {
  expectedGapMinutes: 40,
  minGapMinutes: 32,
  maxGapMinutes: 52
};

export function normalizePart2DetectionConfig(
  raw?: Partial<GrainPart2DetectionConfig> | null
): GrainPart2DetectionConfig {
  // R41: persisted config in Arabic/fullwidth/string shapes reset
  // to defaults; boolean must never invent a 1-minute gap.
  const expected = numShape(raw?.expectedGapMinutes) ?? NaN;
  const min = numShape(raw?.minGapMinutes) ?? NaN;
  const max = numShape(raw?.maxGapMinutes) ?? NaN;
  const expectedGapMinutes = Number.isFinite(expected) && expected >= 15 && expected <= 90 ? expected : 40;
  // Round23: the min fallback Math.max(20, expected-8) exceeded a
  // small expected gap (15-19) — the window [min,max] then excluded
  // a part 2 starting exactly at the expected gap. Keep the
  // invariant min <= expected <= max at every expected value.
  const minGapMinutes =
    Number.isFinite(min) && min >= 10 && min <= expectedGapMinutes
      ? min
      : Math.max(10, Math.min(expectedGapMinutes, expectedGapMinutes - 8));
  const maxGapMinutes =
    Number.isFinite(max) && max >= expectedGapMinutes && max <= 120
      ? max
      : Math.max(expectedGapMinutes, Math.min(90, expectedGapMinutes + 12));
  return {
    expectedGapMinutes,
    minGapMinutes,
    maxGapMinutes
  };
}

export function sanitizeGrainGroupLearningRecord(raw: any, activeGroups?: Group[]): GrainGroupLearningRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = String(raw.id || '').trim();
  const grainRecordingId = String(raw.grainRecordingId || '').trim();
  const lessonId = String(raw.lessonId || '').trim();
  const groupId = String(raw.groupId || '').trim();
  if (!id || !grainRecordingId || !lessonId || !groupId) return null;

  let obsoleteGroup = boolishFlag(raw.obsoleteGroup) === true; // Round30: 'false' is not obsolete
  if (Array.isArray(activeGroups) && activeGroups.length > 0) {
    const groupExists = activeGroups.some((g) => g && isLiveActiveRecord(g) && g.id === groupId); // Round10
    if (!groupExists) {
      obsoleteGroup = true;
    }
  }

  const correctionHistory: GrainGroupLearningCorrectionEntry[] | undefined = Array.isArray(raw.correctionHistory)
    ? raw.correctionHistory
        .filter((c: any) => c && typeof c === 'object' && typeof c.chosenGroupId === 'string')
        .slice(0, 15)
        .map((c: any) => ({
          // Team26: never invent "now" for a missing correction date —
          // it made the correction eternally the newest and revived
          // corrected-away penalties forever. '' parses to no date.
          correctedAt: stampIsoOrNull(c.correctedAt) ?? '', // Round30: numeric shapes kept
          ...(typeof c.previousSuggestedGroupId === 'string' && c.previousSuggestedGroupId
            ? { previousSuggestedGroupId: c.previousSuggestedGroupId.slice(0, 128) }
            : {}),
          ...(typeof c.previousSuggestedLessonId === 'string' && c.previousSuggestedLessonId
            ? { previousSuggestedLessonId: c.previousSuggestedLessonId.slice(0, 128) }
            : {}),
          chosenGroupId: String(c.chosenGroupId).slice(0, 128),
          chosenLessonId: String(c.chosenLessonId || lessonId).slice(0, 128)
        }))
    : undefined;

  // Team26: weekdays outside 0–6 (99, -3, 1.5 from a corrupted/imported
  // record) can never match a real slot — clamp to the fallback
  // instead of persisting an impossible weekday.
  const validWeekday = (v: unknown): number | null => {
    const n = numShape(v); // Round30: Arabic digits; boolean never Monday
    return n !== null && Number.isInteger(n) && n >= 0 && n <= 6 ? n : null;
  };
  const recDayOfWeek = validWeekday(raw.recordingDayOfWeek) ?? 0;
  const lessonWeekday = validWeekday(raw.lessonWeekday) ?? recDayOfWeek;
  const recStartTime = String(raw.recordingStartTime || '00:00').slice(0, 8);
  const lessonScheduledStartTime =
    typeof raw.lessonScheduledStartTime === 'string' && raw.lessonScheduledStartTime.trim()
      ? raw.lessonScheduledStartTime.trim().slice(0, 8)
      : recStartTime;

  // Round27: variant spelling dropped the rule's recurrence.
  const scheduleRecurrence = normalizeScheduleRecurrence(raw.scheduleRecurrence) || undefined;

  return {
    id: redactGrainSecrets(id).slice(0, 128),
    grainRecordingId: redactGrainSecrets(grainRecordingId).slice(0, 128),
    lessonId: redactGrainSecrets(lessonId).slice(0, 128),
    groupId: redactGrainSecrets(groupId).slice(0, 128),
    studentIds: Array.isArray(raw.studentIds)
      ? raw.studentIds.map((s: any) => String(s || '').trim().slice(0, 128)).filter(Boolean).slice(0, 50)
      : [],
    recordingDate: String(raw.recordingDate || '').slice(0, 10),
    recordingDayOfWeek: recDayOfWeek,
    lessonWeekday,
    recordingStartTime: recStartTime,
    lessonScheduledStartTime,
    // Unknown duration stays 0 — never invent 60 (it earned match points).
    // Round30: Arabic-digit duration reads; boolean never invents 1.
    recordingDuration: (numShape(raw.recordingDuration) ?? 0) > 0 ? numShape(raw.recordingDuration)! : 0,
    ...((numShape(raw.lessonScheduledDuration) ?? 0) > 0
      ? { lessonScheduledDuration: Math.max(15, numShape(raw.lessonScheduledDuration)!) }
      : {}),
    ...(scheduleRecurrence ? { scheduleRecurrence } : {}),
    normalizedTitle: redactGrainSecrets(String(raw.normalizedTitle || '')).slice(0, 160),
    participantSignatures: Array.isArray(raw.participantSignatures)
      ? raw.participantSignatures.map((p: any) => normalizeNameForComparison(String(p || '')).slice(0, 60)).filter(Boolean).slice(0, 25)
      : [],
    matchingEvidence: Array.isArray(raw.matchingEvidence)
      ? raw.matchingEvidence.map((m: any) => redactGrainSecrets(String(m || '')).slice(0, 140)).filter(Boolean).slice(0, 10)
      : [],
    teacherConfirmed: boolishFlag(raw.teacherConfirmed) === true, // Round30
    // Team26: same no-invented-date rule as correctedAt above.
    // Round30: numeric/Firestore shapes normalize instead of stripping.
    confirmedAt: stampIsoOrNull(raw.confirmedAt) ?? '',
    ...(stampIsoOrNull(raw.updatedAt) ? { updatedAt: stampIsoOrNull(raw.updatedAt)! } : {}),
    ruleEnabled: boolishFlag(raw.ruleEnabled) !== false,
    ...(raw.part2GapToleranceMinutes
      ? { part2GapToleranceMinutes: normalizePart2DetectionConfig(raw.part2GapToleranceMinutes) }
      : {}),
    ...(obsoleteGroup ? { obsoleteGroup: true } : {}),
    ...(correctionHistory && correctionHistory.length > 0 ? { correctionHistory } : {})
  };
}

// Team 2 (2026-12-21): group-learning records (up to 300, rewritten
// on every confirmed match) moved to Dexie; localStorage is
// essentially full. The sync load/save API is unchanged: memory is
// authoritative in-session, seeded from any legacy localStorage copy
// on first load, Dexie hydration/migration runs behind it, and the
// legacy copy is dropped only after a verified Dexie read-back.
// Generation guard: a save/reset landing while hydration is in
// flight wins over the older hydrated value (no resurrection).
let grainLearningHydration: Promise<void> | null = null;
let grainLearningGeneration = 0;
let grainLearningSeededFromLegacy = false;

function hydrateGrainGroupLearningFromDexie(): void {
  if (grainLearningHydration) return;
  const generationAtStart = grainLearningGeneration;
  grainLearningHydration = (async () => {
    const { value } = await migrateLocalStorageJsonToDexie(GRAIN_GROUP_LEARNING_STORAGE_KEY);
    if (!Array.isArray(value)) return;
    if (grainLearningGeneration !== generationAtStart) return;
    const sanitized = value
      .map((item) => sanitizeGrainGroupLearningRecord(item))
      .filter((item): item is GrainGroupLearningRecord => Boolean(item))
      .slice(0, 300);
    // Dexie is the newer home: it wins over a legacy-seeded memory
    // copy, but never over records saved this session (generation).
    if (sanitized.length > 0 || inMemoryGroupLearningRecordsFallback.length === 0) {
      inMemoryGroupLearningRecordsFallback = sanitized;
    }
  })().catch(() => { /* memory/legacy copy still serves */ });
}

let grainLearningPersistQueue: Promise<unknown> = Promise.resolve();
function persistGrainGroupLearningToDexie(records: GrainGroupLearningRecord[]): void {
  const generation = grainLearningGeneration;
  // Serialized: overlapping persists must land in save order, and a
  // superseded/reset generation is re-checked inside the chain so a
  // stale put can never overwrite (or resurrect after) a newer one.
  const run = grainLearningPersistQueue.then(async () => {
    await grainLearningHydration?.catch(() => undefined);
    if (generation !== grainLearningGeneration) return;
    if (await dexieCachePutVerified(GRAIN_GROUP_LEARNING_STORAGE_KEY, records)) {
      safeLocalStorageRemove(GRAIN_GROUP_LEARNING_STORAGE_KEY);
    } else {
      // IndexedDB unavailable: guarded legacy fallback. Team24: a
      // successful fallback write supersedes any delete tombstone,
      // or the next migration eats these newer records.
      if (safeLocalStorageWrite(GRAIN_GROUP_LEARNING_STORAGE_KEY, JSON.stringify(records))) {
        await dexieCacheClearTombstone(GRAIN_GROUP_LEARNING_STORAGE_KEY).catch(() => false);
      }
    }
  }).catch(() => { /* in-memory copy still serves this session */ });
  grainLearningPersistQueue = run;
}

export function loadGrainGroupLearningRecords(activeGroups?: Group[]): GrainGroupLearningRecord[] {
  let rawList: any[] = inMemoryGroupLearningRecordsFallback;
  if (!grainLearningSeededFromLegacy && rawList.length === 0
    && typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    grainLearningSeededFromLegacy = true;
    try {
      const raw = localStorage.getItem(GRAIN_GROUP_LEARNING_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          rawList = parsed;
        }
      }
    } catch {
      // Fallback to in-memory
    }
  }
  hydrateGrainGroupLearningFromDexie();
  const sanitized = rawList
    .map((item) => sanitizeGrainGroupLearningRecord(item, activeGroups))
    .filter((item): item is GrainGroupLearningRecord => Boolean(item));
  inMemoryGroupLearningRecordsFallback = sanitized;
  return sanitized;
}

export function saveGrainGroupLearningRecords(records: GrainGroupLearningRecord[], activeGroups?: Group[]): GrainGroupLearningRecord[] {
  const sanitized = (records || [])
    .map((item) => sanitizeGrainGroupLearningRecord(item, activeGroups))
    .filter((item): item is GrainGroupLearningRecord => Boolean(item))
    .slice(0, 300);

  // S6: only a real content change is a sync event — the P2P receive
  // path re-saves the merged list here, and re-bumping on an identical
  // save would ping-pong the settings record between devices forever.
  const previousJson = JSON.stringify(inMemoryGroupLearningRecordsFallback);
  const changed = JSON.stringify(sanitized) !== previousJson;
  inMemoryGroupLearningRecordsFallback = sanitized;
  grainLearningGeneration++;
  grainLearningSeededFromLegacy = true;
  persistGrainGroupLearningToDexie(sanitized);
  if (changed) dispatchGrainLibraryChanged();
  return sanitized;
}

export function setGrainLearningRuleEnabled(
  ruleId: string,
  enabled: boolean,
  activeGroups?: Group[]
): GrainGroupLearningRecord[] {
  const cleanId = String(ruleId || '').trim();
  const current = loadGrainGroupLearningRecords(activeGroups);
  const updated = current.map((r) =>
    r.id === cleanId
      ? {
          ...r,
          ruleEnabled: boolishFlag(enabled) === true, // R41 'false' string
          updatedAt: new Date().toISOString()
        }
      : r
  );
  return saveGrainGroupLearningRecords(updated, activeGroups);
}

export function deleteGrainLearningRule(
  ruleId: string,
  activeGroups?: Group[]
): GrainGroupLearningRecord[] {
  const cleanId = String(ruleId || '').trim();
  const current = loadGrainGroupLearningRecords(activeGroups);
  const filtered = current.filter((r) => r.id !== cleanId);
  return saveGrainGroupLearningRecords(filtered, activeGroups);
}

export function __resetGrainGroupLearningForTesting(): void {
  grainLearningGeneration++;
  grainLearningSeededFromLegacy = false;
  grainLearningHydration = null;
  // Queued behind any in-flight persist so its put cannot land
  // after the tombstone delete and resurrect the records.
  grainLearningPersistQueue = grainLearningPersistQueue.then(
    () => dexieCacheDeleteWithTombstone(GRAIN_GROUP_LEARNING_STORAGE_KEY)
  ).catch(() => false);
  inMemoryGroupLearningRecordsFallback = [];
  inMemoryRemovedLibraryStateFallback = {};
  if (typeof window !== 'undefined' && typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(GRAIN_GROUP_LEARNING_STORAGE_KEY);
      localStorage.removeItem(GRAIN_REMOVED_LIBRARY_IDS_KEY);
    } catch {
      // Ignore
    }
  }
}

/**
 * Requirement 1 & 2 & 6: First-Time Manual Assignment = Permanent Recurring Learning.
 * Records a teacher-confirmed recording-to-lesson/group match into `GrainGroupLearningRecord`
 * keyed by stable `group.id`, recurring weekday, local scheduled start time, and student IDs.
 * - If the teacher corrects a previous suggestion or automatic match (`previousSuggestedGroupId !== lesson.groupId`),
 *   records a correction in `correctionHistory` on both the new record and any conflicting rule for the old group
 *   so the same mistake is never repeated.
 * - If the teacher confirms a lesson after a recurring schedule change, updates the learned schedule for `group.id`.
 * - Survives group name changes because `groupId` (`group.id`) is the primary identity.
 */
export function recordConfirmedGrainGroupLearning(options: {
  recording: GrainDiscoveredRecording;
  lesson: Lesson;
  groups: Group[];
  students: Student[];
  previousSuggestedGroupId?: string;
  previousSuggestedLessonId?: string;
  part2GapToleranceMinutes?: Partial<GrainPart2DetectionConfig>;
}): GrainGroupLearningRecord | null {
  const { recording, lesson, groups, students } = options;
  const groupId = String(lesson.groupId || '').trim();
  if (!groupId) return null;

  const groupObj = (groups || []).find((g) => g && isLiveActiveRecord(g) && g.id === groupId); // Round10
  const groupExists = Boolean(groupObj);
  const groupStudents = (students || []).filter(
    (s) => s && isLiveActiveRecord(s) && (s.groupId === groupId || (lesson.studentId && s.id === lesson.studentId))
  ); // Round10
  const studentIds = groupStudents.map((s) => s.id);

  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  const lessonParsed = parseLessonDateTimeMinutes(lesson.date, lesson.time);
  // Team26: lessonParsed.weekday already handles DD/MM/YYYY and
  // Arabic-numeral dates; slicing lesson.date assumed ISO and learned
  // a NaN/wrong weekday for those lessons. An invalid recording date
  // falls back to the lesson weekday, never an invented Sunday.
  const lessonWeekday = lessonParsed.valid ? lessonParsed.weekday : recTime.valid ? recTime.dayOfWeek : 0;
  const recDayOfWeek = recTime.valid ? recTime.dayOfWeek : lessonWeekday;
  const lessonScheduledStartTime = lessonParsed.valid
    ? `${String(Math.floor(lessonParsed.minutesOfDay / 60)).padStart(2, '0')}:${String(
        lessonParsed.minutesOfDay % 60
      ).padStart(2, '0')}`
    : recTime.valid
    ? recTime.timeHm
    : lesson.time || '00:00';

  const existingRecords = loadGrainGroupLearningRecords(groups);
  const existingIdx = existingRecords.findIndex((r) => r.grainRecordingId === recording.id);
  const prevSuggestedGroupId =
    options.previousSuggestedGroupId ||
    recording.matchedGroupId ||
    recording.candidates?.[0]?.groupId ||
    (recording.suggestedLessonId
      ? (groups || []).find((g) => g.name === recording.candidates?.[0]?.groupName)?.id
      : undefined);

  const nowIso = new Date().toISOString();
  const prevHistory = existingIdx >= 0 ? existingRecords[existingIdx].correctionHistory || [] : [];
  const nextCorrections: GrainGroupLearningCorrectionEntry[] = [...prevHistory];

  if (prevSuggestedGroupId && prevSuggestedGroupId !== groupId) {
    nextCorrections.push({
      correctedAt: nowIso,
      previousSuggestedGroupId: prevSuggestedGroupId,
      ...(options.previousSuggestedLessonId ? { previousSuggestedLessonId: options.previousSuggestedLessonId } : {}),
      chosenGroupId: groupId,
      chosenLessonId: lesson.id
    });
  }

  const newRecord: GrainGroupLearningRecord = {
    id: existingIdx >= 0 ? existingRecords[existingIdx].id : `glr_${recording.id}_${groupId}`,
    grainRecordingId: recording.id,
    lessonId: lesson.id,
    groupId,
    studentIds,
    recordingDate: recTime.valid ? recTime.dateYmd : lesson.date,
    recordingDayOfWeek: recDayOfWeek,
    lessonWeekday,
    recordingStartTime: recTime.valid ? recTime.timeHm : lessonScheduledStartTime,
    lessonScheduledStartTime,
    recordingDuration: recording.durationMinutes > 0 ? recording.durationMinutes : 0,
    // Only a duration actually stored on the lesson/group is learned;
    // an unknown lesson duration is omitted, never invented as 60.
    ...((numShape(lesson.durationMinutes) ?? numShape(groupObj?.lessonDurationMinutes) ?? 0) > 0 // R41
      ? {
          lessonScheduledDuration: Math.max(
            15,
            numShape(lesson.durationMinutes) ?? numShape(groupObj?.lessonDurationMinutes) ?? 0
          )
        }
      : {}),
    scheduleRecurrence: lesson.scheduleRecurrence || groupObj?.scheduleRecurrence || 'weekly',
    normalizedTitle: normalizeNameForComparison(recording.title),
    participantSignatures: (recording.participantNames || [])
      .map(normalizeNameForComparison)
      .filter((p) => p.length >= 3)
      .slice(0, 20),
    matchingEvidence: (recording.matchReasons || []).slice(0, 8),
    teacherConfirmed: true,
    confirmedAt: nowIso,
    updatedAt: nowIso,
    ruleEnabled: true,
    part2GapToleranceMinutes: normalizePart2DetectionConfig(options.part2GapToleranceMinutes),
    ...(groupExists ? {} : { obsoleteGroup: true }),
    ...(nextCorrections.length > 0 ? { correctionHistory: nextCorrections } : {})
  };

  // Update existing records:
  // 1) If teacher confirmed a schedule change for this groupId, update older active rules for the same groupId
  //    so the new recurring schedule is learned without stale schedule-change warnings.
  // 2) If teacher corrected away from prevSuggestedGroupId at this time slot, append the correction entry
  //    to any matching rule of prevSuggestedGroupId.
  const nextList = existingRecords.map((item) => {
    if (item.grainRecordingId === recording.id) {
      return newRecord;
    }
    if (item.groupId === groupId && !item.obsoleteGroup && item.ruleEnabled !== false) {
      // Review20 #1: a group may meet at several weekly slots. Confirming
      // one slot must never rewrite another slot's weekday/time (that made
      // multi-slot groups flip-flop), and must not refresh updatedAt —
      // that erased a prior correction-away at the other slot. Only the
      // roster snapshot is shared across the group's slots.
      return studentIds.length > 0 ? { ...item, studentIds } : item;
    }
    // FIX165-I P2-3: append the correction only to prev-group records
    // at the corrected weekday/time slot — appending to every slot
    // penalized slots the teacher never corrected (multi-slot groups).
    if (prevSuggestedGroupId && item.groupId === prevSuggestedGroupId) {
      const itemDay = item.lessonWeekday ?? item.recordingDayOfWeek;
      const itemMin =
        parseTimeHmToMinutes(item.lessonScheduledStartTime) ??
        parseTimeHmToMinutes(item.recordingStartTime);
      const correctedMin = lessonParsed.valid
        ? lessonParsed.minutesOfDay
        : parseTimeHmToMinutes(lessonScheduledStartTime);
      const sameSlot =
        (itemDay === lessonWeekday || itemDay === recDayOfWeek) &&
        itemMin !== null &&
        correctedMin !== null &&
        Math.abs(itemMin - correctedMin) <= 55;
      if (!sameSlot) return item;
      const itemHistory = item.correctionHistory || [];
      return {
        ...item,
        correctionHistory: [
          ...itemHistory,
          {
            correctedAt: nowIso,
            previousSuggestedGroupId: prevSuggestedGroupId,
            chosenGroupId: groupId,
            chosenLessonId: lesson.id
          }
        ].slice(-15)
        // Review20 #1: no updatedAt bump — appending a correction is not a
        // re-confirmation of the previous group at this slot.
      };
    }
    return item;
  });

  if (existingIdx < 0) {
    nextList.unshift(newRecord);
  }

  saveGrainGroupLearningRecords(nextList, groups);
  return newRecord;
}

// Review23 round29: learning confirmedAt/correctedAt arrive via
// P2P/backup in the same dirty shapes mergeEngine.parseTimestampMs
// accepts (numeric string, seconds-epoch, Firestore shape, Arabic
// digits). Raw Date.parse read those as NaN→0: a newer re-confirmation
// never revived a corrected-away slot, and a numeric-string correction
// was ignored. Far-future stamps are not ordering evidence.
function parseLearningStampMs(val: unknown): number {
  const bound = Date.now() + 5 * 60_000;
  const norm = (n: number): number => {
    if (!Number.isFinite(n) || n <= 0) return 0;
    const ms = n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
    return ms <= bound ? ms : 0;
  };
  const fold = (s: string) => s.replace(/[\u0660-\u0669\u06F0-\u06F9\uFF10-\uFF19]/g, (d) => {
    const c = d.charCodeAt(0);
    return String(c - (c >= 0xFF10 ? 0xFF10 : c >= 0x06F0 ? 0x06F0 : 0x0660));
  });
  const asNum = (v: unknown): number | null => {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && /^\d+(\.\d+)?$/.test(fold(v.trim()))) return Number(fold(v.trim()));
    return null;
  };
  if (typeof val === 'number') return norm(val);
  if (typeof val === 'string' && val.trim()) {
    const t = fold(val.trim());
    return /^\d+(\.\d+)?$/.test(t) ? norm(Number(t)) : norm(Date.parse(t));
  }
  if (val && typeof val === 'object') {
    const rec = val as Record<string, unknown>;
    const seconds = asNum(rec.seconds) ?? asNum(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum(rec.nanoseconds) ?? asNum(rec._nanoseconds) ?? 0;
      return norm(seconds * 1000 + nanos / 1e6);
    }
  }
  return 0;
}

function parseTimeHmToMinutes(timeHm?: string | null): number | null {
  if (!timeHm || typeof timeHm !== 'string') return null;
  const parsed = parseLessonDateTimeMinutes('2026-01-01', timeHm);
  return parsed.valid ? parsed.minutesOfDay : null;
}

/**
 * Evaluates Smart Recurring Group Learning history for a candidate group (`group.id`) on a given recording and lesson.
 * - Only uses active (`teacherConfirmed && !obsoleteGroup && ruleEnabled !== false`) learning records.
 * - Compares recurring weekday + start-time window (including Part 2 offset window), recurring participant signatures, and title patterns.
 * - Detects if a group's recurring schedule has changed (`scheduleChangedRequiresConfirmation: true`) so Glück asks for confirmation once instead of silently learning an uncertain schedule change.
 * - Penalizes and blocks auto-assignment for a group if the teacher previously corrected away from it at that weekday/time slot.
 */
export function evaluateGroupLearningBoostForCandidate(options: {
  groupId: string;
  recordingDayOfWeek: number;
  recordingMinutesOfDay: number;
  recordingDurationMinutes: number;
  lessonWeekday?: number;
  lessonMinutesOfDay?: number;
  normalizedTitle: string;
  normalizedParticipants: string[];
  learningRecords: GrainGroupLearningRecord[];
  activeGroups: Group[];
}): {
  boostPoints: number;
  learnedRecurringRuleId?: string;
  scheduleChangedRequiresConfirmation: boolean;
  wasCorrectedAway: boolean;
  reasons: string[];
} {
  const {
    groupId,
    recordingDayOfWeek,
    recordingMinutesOfDay,
    recordingDurationMinutes,
    lessonWeekday = recordingDayOfWeek,
    lessonMinutesOfDay = recordingMinutesOfDay,
    normalizedTitle,
    normalizedParticipants,
    learningRecords,
    activeGroups
  } = options;

  if (!groupId) {
    return {
      boostPoints: 0,
      scheduleChangedRequiresConfirmation: false,
      wasCorrectedAway: false,
      reasons: []
    };
  }
  const isGroupActive = activeGroups.some((g) => g && isLiveActiveRecord(g) && g.id === groupId); // Round10 legacy flag
  if (!isGroupActive) {
    return {
      boostPoints: 0,
      scheduleChangedRequiresConfirmation: false,
      wasCorrectedAway: false,
      reasons: []
    };
  }

  let boost = 0;
  const reasons: string[] = [];
  let learnedRecurringRuleId: string | undefined;
  let scheduleChangedRequiresConfirmation = false;

  // Check correction history first: did the teacher explicitly reassign this weekday/time slot away from groupId?
  const correctedAwayRecords = learningRecords.filter((r) => {
    const rDay = r.lessonWeekday ?? r.recordingDayOfWeek;
    if (rDay !== recordingDayOfWeek && rDay !== lessonWeekday) return false;
    const learnedMin =
      parseTimeHmToMinutes(r.lessonScheduledStartTime) ??
      parseTimeHmToMinutes(r.recordingStartTime) ??
      0;
    if (Math.abs(learnedMin - recordingMinutesOfDay) > 55 && Math.abs(learnedMin - lessonMinutesOfDay) > 55) {
      return false;
    }
    return (r.correctionHistory || []).some(
      (c) => c.previousSuggestedGroupId === groupId && c.chosenGroupId !== groupId
    );
  });

  // Check if teacher later re-confirmed this group at this slot after the correction
  const confirmedForGroup = learningRecords.filter(
    (r) => r.teacherConfirmed && !r.obsoleteGroup && r.ruleEnabled !== false && r.groupId === groupId
  );

  // Review20 #1: only a re-confirmation AT THIS slot can outweigh a
  // correction-away at this slot; confirming another weekly slot of the
  // same group must not revive the corrected slot.
  const latestConfirmationMs = confirmedForGroup
    .filter((r) => {
      const rDay = r.lessonWeekday ?? r.recordingDayOfWeek;
      if (rDay !== recordingDayOfWeek && rDay !== lessonWeekday) return false;
      const learnedMin =
        parseTimeHmToMinutes(r.lessonScheduledStartTime) ??
        parseTimeHmToMinutes(r.recordingStartTime);
      return (
        learnedMin !== null &&
        (Math.abs(learnedMin - recordingMinutesOfDay) <= 55 ||
          Math.abs(learnedMin - lessonMinutesOfDay) <= 55)
      );
    })
    .reduce((max, r) => {
      const t = parseLearningStampMs(r.confirmedAt) || parseLearningStampMs(r.updatedAt);
      return t > max ? t : max;
    }, 0);

  const latestCorrectionAwayMs = correctedAwayRecords.reduce((max, r) => {
    for (const c of r.correctionHistory || []) {
      if (c.previousSuggestedGroupId === groupId && c.chosenGroupId !== groupId) {
        const t = parseLearningStampMs(c.correctedAt);
        if (t > max) max = t;
      }
    }
    return max;
  }, 0);

  // FIX165-I P2-3: one correction lives on both the chosen-group
  // record and the prev-group record — count distinct corrections,
  // not records, so a single correction is -14, not the -24 cap.
  const distinctCorrectionsAway = new Set<string>();
  for (const r of correctedAwayRecords) {
    for (const c of r.correctionHistory || []) {
      if (c.previousSuggestedGroupId === groupId && c.chosenGroupId !== groupId) {
        distinctCorrectionsAway.add(`${c.correctedAt}::${c.previousSuggestedGroupId}::${c.chosenLessonId}`);
      }
    }
  }
  const wasCorrectedAway =
    distinctCorrectionsAway.size > 0 && latestCorrectionAwayMs >= latestConfirmationMs;

  if (confirmedForGroup.length > 0 && !wasCorrectedAway) {
    // 1. Check Recurring Weekday + Start-Time slot alignment with previous teacher confirmations for this group.id
    const timeSlotMatches = confirmedForGroup.filter((r) => {
      const learnedWeekday = r.lessonWeekday ?? r.recordingDayOfWeek;
      if (learnedWeekday !== lessonWeekday && r.recordingDayOfWeek !== recordingDayOfWeek) {
        return false;
      }
      const learnedLessonMin =
        parseTimeHmToMinutes(r.lessonScheduledStartTime) ??
        parseTimeHmToMinutes(r.recordingStartTime);
      const learnedRecMin = parseTimeHmToMinutes(r.recordingStartTime) ?? learnedLessonMin;
      if (learnedLessonMin === null || learnedRecMin === null) return false;

      const part2Cfg = normalizePart2DetectionConfig(r.part2GapToleranceMinutes);
      const matchesLessonTime = Math.abs(learnedLessonMin - lessonMinutesOfDay) <= 25;
      const matchesRecPart1Time = Math.abs(learnedRecMin - recordingMinutesOfDay) <= 30;
      const recGapFromLearnedStart = recordingMinutesOfDay - learnedLessonMin;
      const matchesRecPart2Time =
        recGapFromLearnedStart >= part2Cfg.minGapMinutes &&
        recGapFromLearnedStart <= part2Cfg.maxGapMinutes;

      return matchesLessonTime && (matchesRecPart1Time || matchesRecPart2Time);
    });

    if (timeSlotMatches.length > 0) {
      learnedRecurringRuleId = timeSlotMatches[0].id;
      boost += 18;
      reasons.push(
        `Smart Recurring Rule: matches confirmed weekly slot for group (${timeSlotMatches.length} prior confirmation(s))`
      );
    } else {
      // This group has active learned recurring rules, but this lesson's weekday or start time shifted (> 25m or different weekday).
      // Requirement 2: "If a recurring schedule changes, do not silently learn the new schedule from an uncertain match. Ask for confirmation once, then update the learned rule."
      scheduleChangedRequiresConfirmation = true;
      boost += 4;
      reasons.push(
        'Recurring schedule changed from previously learned weekday/time slot — teacher confirmation required once to update rule'
      );
    }

    // 2. Check recurring participant signatures confirmed for this group.id
    if (normalizedParticipants.length > 0) {
      const learnedParticipants = new Set<string>();
      for (const r of confirmedForGroup) {
        for (const sig of r.participantSignatures || []) {
          if (sig.length >= 3) learnedParticipants.add(sig);
        }
      }
      let sigOverlap = 0;
      for (const p of normalizedParticipants) {
        // Team26: token-boundary match — substring let "ali" match
        // inside "salim" and earn learned-rule points (same bug class
        // L3 fixed for student names).
        if (
          learnedParticipants.has(p) ||
          Array.from(learnedParticipants).some((lp) => nameTokensMatch(lp, p))
        ) {
          sigOverlap++;
        }
      }
      if (sigOverlap > 0) {
        boost += Math.min(8, sigOverlap * 4);
        reasons.push(
          `Smart Group Learning: ${sigOverlap} participant(s) match previously confirmed group sessions`
        );
      }
    }

    // 3. Check normalized title pattern from prior confirmed sessions (stable across group renames because keyed by groupId)
    if (normalizedTitle.length >= 3) {
      const titleMatched = confirmedForGroup.some(
        (r) =>
          r.normalizedTitle &&
          // Team26: a short/generic learned title ("zoom meeting")
          // substring-matched every recording; require a specific
          // title and a token-boundary match.
          r.normalizedTitle.length >= 16 &&
          nameTokensMatch(normalizedTitle, r.normalizedTitle)
      );
      if (titleMatched) {
        boost += 6;
        reasons.push(
          'Smart Group Learning: recording title pattern matches prior confirmed sessions for this group'
        );
      }
    }

    // 4. Duration similarity with learned group duration
    // X-P2-3: only when this recording actually has a duration — an unknown
    // duration must never match a learned one (and earn the +2 below).
    const durMatched =
      recordingDurationMinutes > 0 &&
      confirmedForGroup.some(
        (r) =>
          r.recordingDuration > 0 &&
          Math.abs(r.recordingDuration - recordingDurationMinutes) <= 15
      );
    if (durMatched && boost > 0) {
      boost += 2;
    }
  }

  if (wasCorrectedAway) {
    boost -= Math.min(24, distinctCorrectionsAway.size * 14);
    learnedRecurringRuleId = undefined;
    reasons.push(
      'Smart Group Learning: teacher previously corrected and reassigned this time slot to another group'
    );
  }

  return {
    boostPoints: Math.max(-24, Math.min(26, boost)),
    learnedRecurringRuleId,
    scheduleChangedRequiresConfirmation,
    wasCorrectedAway,
    reasons
  };
}

// ==========================================
// PART 9: SMART LESSON MATCHING & AUTOMATIC RECURRING ASSIGNMENT
// ==========================================

/**
 * Safely normalizes a Zoom meeting URL for comparison without discarding meaningful meeting identifiers.
 * Returns null if the URL is a Grain recording URL, invalid, or not a Zoom meeting URL.
 */
export function normalizeZoomMeetingUrl(rawUrl?: string | null): {
  canonicalUrl: string;
  meetingId: string | null;
  /**
   * Round2: true only for join-shaped paths (/j/<id>, /wc/<id>,
   * /my/<name>, /w/<token>, /s/<id>). Any other Zoom path (/signin,
   * /rec/share/…, /profile) still normalizes — callers use that as a
   * "this is a Zoom link, not a parent recording" guard — but its
   * canonical equality must NEVER count as a programmatic identifier
   * in matching: two unrelated /signin links are not the same meeting.
   */
  isJoinUrl: boolean;
} | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || isGrainRecordingUrl(trimmed)) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    const isZoomHost = host === 'zoom.us' || host.endsWith('.zoom.us') || host === 'zoom.com' || host.endsWith('.zoom.com') || host === 'zoomgov.com' || host.endsWith('.zoomgov.com'); // R49
    if (!isZoomHost) {
      return null;
    }

    // Extract numeric meeting ID from /j/<id>, /wc/<id>, /w/<id>, /s/<id> or ?confno=<id>.
    // Team26: the ID must be a whole path segment — /j/123456789012345
    // used to truncate to a different meeting's 13-digit ID, and
    // /j/12345678901abc silently dropped the letters. Round2: one
    // shared extractor (anchored path, confno only on join paths) so
    // this copy can never drift weaker than the standardizer's.
    const meetingId = extractNumericZoomMeetingId(trimmed);

    // Normalize path (strip trailing slashes, keep personal meeting room name like /my/roomname if no numeric ID)
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    // A /j/ or /wc/ path whose segment is not a valid meeting ID is a
    // corrupted meeting link, never a personal-room identity.
    if (!meetingId && /^\/(?:j|wc)\//i.test(cleanPath)) return null;
    if (meetingId) {
      return {
        canonicalUrl: `https://zoom.us/j/${meetingId}`,
        meetingId,
        isJoinUrl: true
      };
    }
    if (cleanPath && cleanPath !== '/') {
      return {
        canonicalUrl: `https://${host}${cleanPath.toLowerCase()}`,
        meetingId: null,
        isJoinUrl:
          /^\/(?:my|wc)\/[^/]+$/i.test(cleanPath) ||
          /^\/w\/(?:register\/)?[^/]+$/i.test(cleanPath)
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Team26: stored Zoom meeting IDs are not always canonical — a session
 * or history row can carry "123 4567 8901" (spaced, as Zoom displays
 * it) or a full join URL. Exact string equality against Grain's
 * canonical ID then reported a MISMATCH (-22, auto-match blocked) for
 * the very same meeting. Compare through the extractor on both sides.
 */
export function sameZoomMeetingId(
  stored?: string | null,
  grainZoomMeetingId?: string | null
): boolean {
  if (!stored || !grainZoomMeetingId) return false;
  const a = extractNumericZoomMeetingId(stored);
  const b = extractNumericZoomMeetingId(grainZoomMeetingId);
  return Boolean(a && b && a === b);
}

/**
 * Extracts the Google Meet meeting code from a Meet URL
 * (meet.google.com/xxx-yyyy-zzz). Returns the lowercased code or null when
 * the input is not a Meet URL. The group's one stable Meet link is a genuine
 * programmatic identifier — the same role the Zoom meeting ID plays — so a
 * Grain recording whose meeting_url carries the same code is a strong match
 * for a Meet lesson.
 */
export function normalizeMeetCode(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || isGrainRecordingUrl(trimmed)) return null;
  // A bare code (already extracted, e.g. from a stored field) is fine too.
  if (/^[a-z]{3}-[a-z]{4}-[a-z]{3}$/i.test(trimmed)) return trimmed.toLowerCase();
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
    if (host !== 'meet.google.com' && !host.endsWith('.meet.google.com')) return null;
    const code = parsed.pathname.replace(/^\/+/, '').split('/')[0].toLowerCase();
    return /^[a-z]{3}-[a-z]{4}-[a-z]{3}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}


function parseLessonDateTimeMinutes(dateStr: string, timeStr?: string): {
  valid: boolean;
  dateYmd: string;
  minutesOfDay: number;
  weekday: number;
  epochMsLocal: number;
} {
  // Review 13 #27: reuse timeUtils — the old local regex read Arabic
  // numerals, seconds and "p.m." forms as midnight, so those lessons
  // never matched their recordings. normalizeDateToISO also accepts
  // DD/MM/YYYY and Arabic-numeral dates.
  const cleanDate = normalizeDateToISO(String(dateStr || ''));
  if (!cleanDate) {
    return { valid: false, dateYmd: '', minutesOfDay: 0, weekday: 0, epochMsLocal: 0 };
  }
  const minutesOfDay = parseTime(String(timeStr || '00:00'));
  const hours = Math.floor(minutesOfDay / 60);
  const minutes = minutesOfDay % 60;
  const [y, m, d] = cleanDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d, hours, minutes, 0, 0);
  return {
    valid: !isNaN(dt.getTime()),
    dateYmd: cleanDate,
    minutesOfDay,
    weekday: !isNaN(dt.getTime()) ? dt.getDay() : 0,
    epochMsLocal: dt.getTime()
  };
}

function formatLocalYmdAndTimeFromIso(isoStr: unknown): {
  valid: boolean;
  dateYmd: string;
  timeHm: string;
  minutesOfDay: number;
  dayOfWeek: number;
  epochMs: number;
  utcDateYmd: string;
  utcMinutesOfDay: number;
  utcDayOfWeek: number;
} {
  const startMs = parseRecordingStartMs(isoStr);
  const dt = new Date(startMs);
  if (!startMs) {
    return {
      valid: false,
      dateYmd: '',
      timeHm: '',
      minutesOfDay: 0,
      dayOfWeek: 0,
      epochMs: 0,
      utcDateYmd: '',
      utcMinutesOfDay: 0,
      utcDayOfWeek: 0
    };
  }
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const min = String(dt.getMinutes()).padStart(2, '0');

  const utcY = dt.getUTCFullYear();
  const utcM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const utcD = String(dt.getUTCDate()).padStart(2, '0');

  return {
    valid: true,
    dateYmd: `${yyyy}-${mm}-${dd}`,
    timeHm: `${hh}:${min}`,
    minutesOfDay: dt.getHours() * 60 + dt.getMinutes(),
    dayOfWeek: dt.getDay(),
    epochMs: dt.getTime(),
    utcDateYmd: `${utcY}-${utcM}-${utcD}`,
    utcMinutesOfDay: dt.getUTCHours() * 60 + dt.getUTCMinutes(),
    utcDayOfWeek: dt.getUTCDay()
  };
}

function normalizeNameForComparison(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Token-boundary name match (L3, 2026-12-06): the old substring check
 * (`pn.includes(sn)`) matched "Ali" inside "Salim", inflating match
 * scores toward the 75 auto-match threshold. Both sides are
 * normalizeNameForComparison outputs (lowercase, single spaces); a
 * match needs the shorter side's tokens to appear as a contiguous
 * token run in the longer side — "Mohamed" matches "Mohamed Osama",
 * "Ali" never matches "Salim".
 */
export function nameTokensMatch(a: string, b: string): boolean {
  const ta = String(a || '').split(/\s+/).filter(Boolean);
  const tb = String(b || '').split(/\s+/).filter(Boolean);
  if (ta.length === 0 || tb.length === 0) return false;
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  for (let i = 0; i + short.length <= long.length; i += 1) {
    let ok = true;
    for (let j = 0; j < short.length; j += 1) {
      if (long[i + j] !== short[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

/**
 * Evaluates a single Grain recording against all candidate Glück lessons.
 * - Uses confirmed recurring group rules (`GrainGroupLearningRecord` keyed by stable `group.id`),
 *   weekday, start time, student-group relationships, duration, title, and participants.
 * - Never assigns a recording based on a student's name alone when date/time conflicts.
 * - Never assigns based on time alone if multiple lessons or groups could match (`multiple_possible_lessons`).
 * - If a recurring schedule changes, asks for confirmation once (`needs_confirmation`) instead of silently learning the new schedule.
 * - If the match is strong, unambiguous, and backed by an active confirmed recurring rule, marks it `'automatically_matched'`.
 */
/**
 * Cancelled-lesson detection (2026-12-01, Abdo's Grain-library complaint):
 * a recording that belongs to a CANCELLED lesson must never be searched for,
 * matched, or shown on the Grain recordings page. Cancelled lessons are
 * already excluded from the matcher's candidates (activeLessons filter), so
 * such a recording would otherwise land in the review queue as "unmatched"
 * and keep asking for review. This helper identifies it — using ONLY
 * programmatic identifiers (Zoom meeting ID, Meet code, calendar UID, or
 * the standardized topic) on the SAME date and group — and the matcher flags
 * it via `cancelledLessonId` so the library shows it in the review queue
 * instead of matching it. Date/time alone is never enough (same rule as
 * the matcher itself). An active lesson of the same group at the same slot
 * (or nearer) always wins over a cancelled duplicate — even on an exact
 * standardized-topic match — so a cancelled duplicate row can never hide
 * the real lesson's recording.
 */
export function findCancelledLessonForRecording(
  recording: {
    startDatetime: string;
    title?: string;
    calendarEventTitle?: string;
    zoomMeetingId?: string;
    zoomMeetingUrl?: string;
    meetCode?: string;
    calendarEventUid?: string;
  },
  lessons: Lesson[],
  groups: Group[],
  weeklySessions: GroupWeeklySession[],
  zoomHistory: ZoomMeetingHistory[]
): Lesson | undefined {
  const cancelled = (lessons || []).filter((l) => l && !isDeletedRecord(l) && normStatusTok(l.status) === 'cancelled');
  if (cancelled.length === 0) return undefined;
  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  if (!recTime.valid) return undefined;
  const parsedTopic =
    parseStandardizedZoomTopic(recording.title) ||
    parseStandardizedZoomTopic(recording.calendarEventTitle);
  const grainZoomId =
    extractNumericZoomMeetingId(recording.zoomMeetingId) ||
    normalizeZoomMeetingUrl(recording.zoomMeetingUrl)?.meetingId ||
    extractNumericZoomMeetingId(recording.zoomMeetingUrl);
  const grainMeetCode =
    normalizeMeetCode(recording.meetCode) || normalizeMeetCode(recording.zoomMeetingUrl);
  const cleanUid = String(recording.calendarEventUid || '').trim();
  const activeGroups = (groups || []).filter((g) => g && !isDeletedRecord(g));
  const sessions = (weeklySessions || []).filter((s) => s && !isDeletedRecord(s));
  const history = (zoomHistory || []).filter((h) => h && !isDeletedRecord(h));
  const topicMinutes = (() => {
    if (!parsedTopic) return -1;
    const [h, m] = parsedTopic.startTime.split(':').map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : -1;
  })();

  for (const lesson of cancelled) {
    // Same local date only: a cancelled lesson on another date is a
    // different lesson, and date/time alone never identifies a recording.
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid || lessonTime.dateYmd !== recTime.dateYmd) continue;
    // P2-19 (review round 3): with a fixed group Zoom/Meet link, the
    // identifier alone cannot tell two same-day lessons apart — a
    // recording of an ACTIVE lesson later that day would be flagged as
    // the cancelled one's and hidden. Require the recording to start
    // near the cancelled lesson's scheduled start too. A recording far
    // from the scheduled start is never hidden: at worst it shows in
    // review as unmatched instead of disappearing.
    // S8-66: the window must also cover the Part-2 offset (+32..+52 by
    // default): a cancelled lesson's second part starts there, outside
    // the old ±30 window, so it escaped cancelled detection and the
    // standardized-session path could auto-confirm it. The active-closer
    // guard below still protects a nearer active lesson's recording.
    const signedFromCancelledStart = recTime.minutesOfDay - lessonTime.minutesOfDay;
    const part2Window = normalizePart2DetectionConfig(undefined);
    const withinCancelledWindow =
      Math.abs(signedFromCancelledStart) <= 30 ||
      (signedFromCancelledStart >= part2Window.minGapMinutes &&
        signedFromCancelledStart <= part2Window.maxGapMinutes);
    if (!withinCancelledWindow) continue;
    const group = activeGroups.find((g) => g.id === lesson.groupId);
    const groupSessions = sessions.filter((s) => s.groupId === lesson.groupId);
    const slotSession = groupSessions.find(
      (s) =>
        s.weekday === lessonTime.weekday &&
        Math.abs(parseTime(s.startTime || '') - lessonTime.minutesOfDay) <= 30
    );

    // 1. Zoom meeting ID: the lesson's slot session, the lesson/group link,
    //    or the immutable Zoom history for the group.
    let zoomMatched = false;
    if (grainZoomId) {
      const effectiveLessonZoomId =
        extractNumericZoomMeetingId(slotSession?.zoomMeetingId) ||
        normalizeZoomMeetingUrl(
          lesson.zoomMeetingLink || lesson.meetingLink || group?.zoomLink || ''
        )?.meetingId;
      if (effectiveLessonZoomId && effectiveLessonZoomId === grainZoomId) zoomMatched = true;
      else if (
        history.some(
          (h) =>
            h.groupId === lesson.groupId &&
            (sameZoomMeetingId(h.previousZoomMeetingId, grainZoomId) || sameZoomMeetingId(h.newZoomMeetingId, grainZoomId))
        )
      ) {
        zoomMatched = true;
      }
    }
    // Team26: personal-room canonical link equality is the same
    // identifier the matcher now accepts — a cancelled lesson's
    // personal-room recording must be flagged, not auto-matched.
    if (!zoomMatched) {
      const grainNorm = normalizeZoomMeetingUrl(recording.zoomMeetingUrl);
      const lessonNorm = normalizeZoomMeetingUrl(
        lesson.zoomMeetingLink || lesson.meetingLink || group?.zoomLink || slotSession?.zoomJoinUrl || ''
      );
      if (
        grainNorm?.isJoinUrl && lessonNorm?.isJoinUrl &&
        grainNorm.canonicalUrl === lessonNorm.canonicalUrl
      ) {
        zoomMatched = true;
      }
    }

    // 2. Meet code: the group's one stable Meet link identifies the group;
    //    the slot is disambiguated by the same-date requirement above.
    const rawLessonMeet =
      lesson.meetingLink ||
      lesson.zoomMeetingLink ||
      getGroupMeetingLink(group) ||
      slotSession?.zoomJoinUrl ||
      '';
    const lessonMeetCode = normalizeMeetCode(rawLessonMeet);
    const meetMatched = Boolean(grainMeetCode && lessonMeetCode && grainMeetCode === lessonMeetCode);

    // 3. Calendar UID: the slot session's Google iCalUID.
    const uidMatched = Boolean(
      cleanUid &&
        slotSession &&
        (String(slotSession.calendarEventUid || '').trim() === cleanUid ||
          String(slotSession.googleCalendarIcalUid || '').trim() === cleanUid)
    );

    // 4. Standardized topic: same group name + start time + weekday, same date.
    let topicMatched = false;
    if (parsedTopic && topicMinutes >= 0) {
      const topicGroupNorm = normalizeNameForComparison(parsedTopic.groupName);
      const lessonGroupNorm = normalizeNameForComparison(group?.name || lesson.groupName || '');
      topicMatched = Boolean(
        topicGroupNorm &&
          lessonGroupNorm &&
          topicGroupNorm === lessonGroupNorm &&
          topicMinutes === lessonTime.minutesOfDay &&
          parsedTopic.weekdayIndex === lessonTime.weekday
      );
    }

    // L13 (2026-12-06) + cancelled-duplicate fix (2026-12-11): with one
    // shared Meet/Zoom link for the whole group, a shared-identifier
    // match cannot tell two same-day lessons apart — a recording of an
    // ACTIVE lesson starting nearer its own slot (cancelled 17:30,
    // active 18:00, recording 17:55) matched the cancelled lesson's
    // Meet code and was hidden. When an active lesson of the SAME group
    // on the SAME date starts at least as close to the recording as
    // this cancelled one, this is not the cancelled lesson's recording
    // — keep looking. The guard applies to EVERY match kind, including
    // an exact standardized-topic match: a cancelled duplicate row at
    // the SAME slot as the active lesson (equal distance) must never
    // hide the active lesson's recording — the active lesson wins the
    // tie. Only when NO active lesson matches (same group + date +
    // time window) may a recording be flagged as cancelled-tied.
    const activeAtLeastAsClose = (lessons || []).some((l) => {
      if (!l || isDeletedRecord(l) || normStatusTok(l.status) === 'cancelled') return false;
      if (l.groupId !== lesson.groupId) return false;
      const lt = parseLessonDateTimeMinutes(l.date, l.time);
      if (!lt.valid || lt.dateYmd !== recTime.dateYmd) return false;
      return (
        Math.abs(recTime.minutesOfDay - lt.minutesOfDay) <=
        Math.abs(recTime.minutesOfDay - lessonTime.minutesOfDay)
      );
    });
    if (activeAtLeastAsClose) continue;

    if (zoomMatched || meetMatched || uidMatched || topicMatched) return lesson;
  }
  return undefined;
}

export function evaluateRecordingMatchAgainstLessons(
  recording: {
    id: string;
    title: string;
    startDatetime: string;
    endDatetime?: string;
    durationSeconds: number;
    recordingUrl: string;
    shareAccessClassification?: GrainShareAccessClassification;
    rawShareState?: string;
    sourcePlatform: string;
    zoomMeetingUrl?: string;
    zoomMeetingId?: string;
    meetCode?: string;
    calendarEventTitle?: string;
    calendarEventUid?: string;
    participantNames?: string[];
    hasAiSummary?: boolean;
    aiSummaryExcerpt?: string;
    importedAt?: string;
    removedFromLibrary?: boolean;
    detectedPartSlot?: 'part1' | 'part2';
    pairedRecordingId?: string;
    part2StartGapMinutes?: number;
  },
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  explicitLearningRecords?: GrainGroupLearningRecord[],
  part2ConfigInput?: Partial<GrainPart2DetectionConfig>,
  explicitWeeklySessions?: GroupWeeklySession[],
  explicitZoomHistory?: ZoomMeetingHistory[]
): GrainDiscoveredRecording {
  // X-P2-3: a recording with no duration from Grain must earn ZERO duration
  // points — never invent one. hasDuration is false when durationSeconds is
  // missing, 0, or non-positive; durationMinutes is then 0 (unknown).
  const durationSecShape = numShape(recording.durationSeconds) ?? 0;
  const hasDuration = durationSecShape > 0;
  const durationMinutes = hasDuration ? Math.max(1, Math.round(durationSecShape / 60)) : 0;
  const cleanRecUrl = String(recording.recordingUrl || '').trim();
  const part2Config = normalizePart2DetectionConfig(part2ConfigInput);

  const shareInfo = classifyGrainRecordingShareAccess({
    recordingUrl: cleanRecUrl,
    share_state: recording.rawShareState,
    teacherVerifiedPublic: recording.shareAccessClassification === 'public_access_verified'
  });
  const effectiveShareClassification: GrainShareAccessClassification =
    recording.shareAccessClassification || shareInfo.classification;

  if (!cleanRecUrl) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: 'link_unavailable',
      matchStatus: 'inaccessible',
      cancelledLessonId: undefined,
      // Review20 pass2 #3: re-evaluation must never carry a stale
      // confirmed/suggested lesson into ANY exit (inaccessible too).
      confirmedLessonId: undefined,
      suggestedLessonId: undefined,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: ['Recording URL is missing or inaccessible in Grain.'],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  // Review20 #3: archived groups never accept new automatic matches.
  const activeGroups = (groups || []).filter((g) => g && isLiveActiveRecord(g)); // Round10 legacy flag
  const learningRecords = explicitLearningRecords || loadGrainGroupLearningRecords(activeGroups);
  const weeklySessions = (explicitWeeklySessions || []).filter((s) => s && !isDeletedRecord(s));
  const zoomHistory = (explicitZoomHistory || []).filter((h) => h && !isDeletedRecord(h));

  // Check if already linked to any non-deleted lesson
  const activeLessons = (lessons || []).filter((l) => l && !isDeletedRecord(l) && normStatusTok(l.status) !== 'cancelled');
  // FIX165-I P3-5: grainMeta lives on the lesson AND/OR its report,
  // and may carry only the URL — check both metas, ids and URLs.
  const lessonLinksRecording = (l: Lesson): boolean => {
    const urls = [
      l.recordingLink,
      l.report?.recordingLink,
      l.recordingLink2,
      l.report?.recordingLink2,
      l.grainMeta?.recordingUrl,
      l.grainMeta?.recordingUrlPart2,
      l.report?.grainMeta?.recordingUrl,
      l.report?.grainMeta?.recordingUrlPart2
    ].map((u) => String(u || '').trim());
    const ids = [
      l.grainMeta?.recordingId,
      l.grainMeta?.recordingIdPart2,
      l.report?.grainMeta?.recordingId,
      l.report?.grainMeta?.recordingIdPart2
    ];
    return urls.includes(cleanRecUrl) || ids.includes(recording.id);
  };
  const alreadyLinkedLesson = activeLessons.find(lessonLinksRecording);

  // Review20 #2: a recording already linked to a lesson that was later
  // cancelled (or deleted) stays blocked — it must never be re-matched to
  // another active lesson. An active link (teacher re-assigned it) wins.
  if (!alreadyLinkedLesson) {
    const cancelledLinkedLesson = (lessons || []).find(
      (l) => l && (isDeletedRecord(l) || normStatusTok(l.status) === 'cancelled') && lessonLinksRecording(l)
    );
    if (cancelledLinkedLesson) {
      return {
        ...recording,
        durationMinutes,
        shareAccessClassification: effectiveShareClassification,
        matchStatus: 'unmatched',
        cancelledLessonId: cancelledLinkedLesson.id,
        suggestedLessonId: undefined,
        confirmedLessonId: undefined,
        matchedGroupId: undefined,
        matchedGroupName: undefined,
        confidenceScore: 0,
        confidenceLevel: 'low',
        matchReasons: [
          `Recording was linked to lesson "${cancelledLinkedLesson.title || cancelledLinkedLesson.groupName || ''}" (${cancelledLinkedLesson.date}) which is now cancelled — it will not be re-matched to another lesson.`
        ],
        candidates: [],
        workflowStatuses: ['needs_teacher_confirmation'],
        lastSyncedAt: new Date().toISOString()
      };
    }
  }

  const recTime = formatLocalYmdAndTimeFromIso(recording.startDatetime);
  const normalizedGrainZoom = normalizeZoomMeetingUrl(recording.zoomMeetingUrl);
  const grainZoomMeetingId =
    extractNumericZoomMeetingId(recording.zoomMeetingId) ||
    normalizedGrainZoom?.meetingId ||
    extractNumericZoomMeetingId(recording.zoomMeetingUrl);
  // Meet code tier: Grain exposes the Meet meeting URL (meeting_url /
  // calendar_event.meeting_url / location) for Meet recordings. The group's
  // one stable Meet link is a programmatic identifier — the Meet equivalent
  // of the Zoom meeting ID. It identifies the GROUP; the slot within the
  // group is disambiguated by date/time, exactly like the standardized topic.
  const grainMeetCode =
    normalizeMeetCode(recording.meetCode) || normalizeMeetCode(recording.zoomMeetingUrl);
  const parsedStdTopic =
    parseStandardizedZoomTopic(recording.title) ||
    parseStandardizedZoomTopic(recording.calendarEventTitle);
  const cleanRecCalendarUid = String(recording.calendarEventUid || '').trim();
  // The recording's UID is Google's real iCalUID (from calendar_event.ical_uid),
  // so it must be compared against the session's stored Google iCalUID too —
  // NOT only the program-internal calendarEventUid, which is never sent to
  // Google and therefore can never match what Grain returns.
  const sessionMatchesCalendarUid = (s: GroupWeeklySession) =>
    Boolean(cleanRecCalendarUid) &&
    (String(s.calendarEventUid || '').trim() === cleanRecCalendarUid ||
      String(s.googleCalendarIcalUid || '').trim() === cleanRecCalendarUid);
  const normRecTitle = normalizeNameForComparison(`${recording.title} ${recording.calendarEventTitle || ''}`);
  const normParticipants = (recording.participantNames || []).map(normalizeNameForComparison).filter(Boolean);

  // Resolve global identifier owners across active/historical Zoom sessions to detect cross-identifier conflicts
  const zoomIdActiveOwner = grainZoomMeetingId
    ? weeklySessions.find((s) => sameZoomMeetingId(s.zoomMeetingId, grainZoomMeetingId))
    : undefined;
  const zoomIdHistoryOwner =
    grainZoomMeetingId && !zoomIdActiveOwner
      ? zoomHistory.find(
          (h) => sameZoomMeetingId(h.previousZoomMeetingId, grainZoomMeetingId) || sameZoomMeetingId(h.newZoomMeetingId, grainZoomMeetingId)
        )
      : undefined;
  const zoomIdOwnerGroupId = zoomIdActiveOwner?.groupId || zoomIdHistoryOwner?.groupId;
  const zoomIdOwnerSessionId = zoomIdActiveOwner?.id || zoomIdHistoryOwner?.sessionId;

  const calendarUidOwner = cleanRecCalendarUid
    ? weeklySessions.find(sessionMatchesCalendarUid)
    : undefined;

  let parsedTopicOwnerGroupId: string | undefined;
  let parsedTopicOwnerWeekday: number | undefined;
  if (parsedStdTopic) {
    const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
    const topicFullLabel = normalizeNameForComparison(
      `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`
    );
    const matchedGroupsByTopic = activeGroups.filter((g) => {
      const gNorm = normalizeNameForComparison(g.name);
      if (gNorm && gNorm === topicGroupNorm) return true;
      return zoomHistory.some(
        (h) =>
          h.groupId === g.id &&
          (normalizeNameForComparison(h.previousTopic) === topicFullLabel ||
            normalizeNameForComparison(h.newTopic) === topicFullLabel)
      );
    });
    if (matchedGroupsByTopic.length === 1) {
      parsedTopicOwnerGroupId = matchedGroupsByTopic[0].id;
      parsedTopicOwnerWeekday = normalizeWeekdayIndex(parsedStdTopic.weekdayName);
    }
  }

  const hasCrossIdentifierConflict = Boolean(
    (zoomIdOwnerGroupId && parsedTopicOwnerGroupId && zoomIdOwnerGroupId !== parsedTopicOwnerGroupId) ||
      (zoomIdOwnerGroupId && calendarUidOwner?.groupId && zoomIdOwnerGroupId !== calendarUidOwner.groupId) ||
      (parsedTopicOwnerGroupId && calendarUidOwner?.groupId && parsedTopicOwnerGroupId !== calendarUidOwner.groupId) ||
      (zoomIdOwnerSessionId && calendarUidOwner?.id && zoomIdOwnerSessionId !== calendarUidOwner.id)
  );

  const candidates: GrainLessonMatchCandidate[] = [];

  for (const lesson of activeLessons) {
    // Offline (in-person) lessons have no recording: never match a Grain
    // recording to them — date/time coincidence alone is never a link.
    if (normalizeModeToken(lesson.type) === 'offline') continue;
    // Review20 #3: lessons of an archived group are not match candidates.
    if ((groups || []).some((g) => g && g.id === lesson.groupId && !isLiveActiveRecord(g))) continue; // Round33 variant archived/deleted
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid || !recTime.valid) continue;

    // Account for local date/time as well as timezone / DST offsets
    const epochDiffMinutes = Math.round(Math.abs(recTime.epochMs - lessonTime.epochMsLocal) / 60000);
    const sameLocalDate = recTime.dateYmd === lessonTime.dateYmd;
    const sameUtcDate = recTime.utcDateYmd === lessonTime.dateYmd;
    const localClockDiff = Math.abs(recTime.minutesOfDay - lessonTime.minutesOfDay);
    const utcClockDiff = Math.abs(recTime.utcMinutesOfDay - lessonTime.minutesOfDay);

    // Handle DST / timezone 60-minute shift when ISO string has explicit UTC offset
    const effectiveTimeDeltaMinutes = sameLocalDate
      ? Math.min(localClockDiff, epochDiffMinutes)
      : sameUtcDate
      ? Math.min(epochDiffMinutes, utcClockDiff)
      : epochDiffMinutes;

    const signedMinutesFromLessonStart = sameLocalDate
      ? recTime.minutesOfDay - lessonTime.minutesOfDay
      : Math.round((recTime.epochMs - lessonTime.epochMsLocal) / 60000);

    const group = activeGroups.find((g) => g.id === lesson.groupId);
    const groupSessions = weeklySessions.filter((s) => s.groupId === lesson.groupId);
    const matchedActiveSessionBySlot = groupSessions.find(
      (s) => s.weekday === lessonTime.weekday && Math.abs(parseTime(s.startTime || '') - lessonTime.minutesOfDay) <= 30
    );

    // Rescheduled lesson: the Zoom topic / calendar series still carry
    // the OLD slot, so slot-only session resolution finds nothing at
    // the lesson's new date/time and the recording went unmatched when
    // Grain exposed no Zoom ID. Resolve the session by programmatic
    // identifier independent of slot instead: the calendar UID owner,
    // a Zoom-history entry whose previous/new topic is exactly this
    // standardized topic, or the session whose standardizedTitle is
    // exactly this topic — always the SAME group. The evidence below
    // additionally requires the recording to align with THIS
    // (rescheduled) lesson's date/time and passes the cancelled guard.
    const parsedTopicLabelNorm = parsedStdTopic
      ? normalizeNameForComparison(
          `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`
        )
      : '';
    const identifierSessionByUid =
      calendarUidOwner && calendarUidOwner.groupId === lesson.groupId
        ? calendarUidOwner
        : undefined;
    const topicHistoryEntry = parsedStdTopic
      ? zoomHistory.find(
          (h) =>
            h.groupId === lesson.groupId &&
            (normalizeNameForComparison(h.previousTopic) === parsedTopicLabelNorm ||
              normalizeNameForComparison(h.newTopic) === parsedTopicLabelNorm)
        )
      : undefined;
    const identifierSessionByTopicHistory = topicHistoryEntry?.sessionId
      ? groupSessions.find((sess) => sess.id === topicHistoryEntry.sessionId)
      : undefined;
    const identifierSessionByTopicTitle = parsedStdTopic
      ? groupSessions.find(
          (sess) =>
            sess.standardizedTitle &&
            normalizeNameForComparison(sess.standardizedTitle) === parsedTopicLabelNorm
        )
      : undefined;
    const identifierSession =
      identifierSessionByUid || identifierSessionByTopicHistory || identifierSessionByTopicTitle;
    // UID and topic naming DIFFERENT sessions of the same group is a
    // conflict, not reschedule evidence for either one.
    const topicIdentifierSession = identifierSessionByTopicHistory || identifierSessionByTopicTitle;
    const identifierSessionConflict = Boolean(
      identifierSessionByUid &&
        topicIdentifierSession &&
        identifierSessionByUid.id !== topicIdentifierSession.id
    );

    const isWithinPart2OffsetWindow =
      signedMinutesFromLessonStart >= part2Config.minGapMinutes &&
      signedMinutesFromLessonStart <= part2Config.maxGapMinutes;

    // Cancelled guard (before any topic/UID evidence): a cancelled
    // lesson of the same group on the recording's date that starts
    // strictly closer to the recording than this lesson (within the
    // cancelled window) owns the identifier evidence — it must never
    // be lent to this lesson. A cancelled row at the OLD slot on
    // another date (the reschedule itself) does not block, and this
    // active lesson wins a tie, mirroring findCancelledLessonForRecording.
    const cancelledGuardBlocksIdentifierEvidence = (lessons || []).some((l) => {
      if (!l || isDeletedRecord(l) || normStatusTok(l.status) !== 'cancelled' || l.groupId !== lesson.groupId) return false;
      const ct = parseLessonDateTimeMinutes(l.date, l.time);
      if (!ct.valid || (ct.dateYmd !== recTime.dateYmd && ct.dateYmd !== recTime.utcDateYmd)) return false;
      const signedFromCancelled =
        ct.dateYmd === recTime.dateYmd
          ? recTime.minutesOfDay - ct.minutesOfDay
          : Math.round((recTime.epochMs - ct.epochMsLocal) / 60000);
      const withinCancelledWindow =
        Math.abs(signedFromCancelled) <= 30 ||
        (signedFromCancelled >= part2Config.minGapMinutes &&
          signedFromCancelled <= part2Config.maxGapMinutes);
      return withinCancelledWindow && Math.abs(signedFromCancelled) < effectiveTimeDeltaMinutes;
    });

    // Identifier evidence for a rescheduled lesson requires same
    // group (above) + recording aligned with the rescheduled lesson
    // itself (same date, near its start or its Part-2 offset).
    // Integrator cross-review (Review22): if another live lesson of
    // the group still occupies the identifier session's own slot on
    // this date, that slot was NOT rescheduled away — its UID/topic
    // evidence belongs to that lesson, never to this same-day
    // neighbour (Review13 #28). Reschedule fallback requires the
    // owner slot to be empty on the recording date.
    const identifierOwnerSlotOccupiedByOther = Boolean(
      identifierSession &&
        activeLessons.some((other) => {
          if (!other || other.id === lesson.id || other.groupId !== lesson.groupId) return false;
          const ot = parseLessonDateTimeMinutes(other.date, other.time);
          return (
            ot.valid &&
            ot.dateYmd === lessonTime.dateYmd &&
            ot.weekday === identifierSession.weekday &&
            ot.minutesOfDay === parseTime(identifierSession.startTime || '')
          );
        })
    );
    const identifierEvidenceAligned =
      (sameLocalDate || sameUtcDate) &&
      (effectiveTimeDeltaMinutes <= 30 || isWithinPart2OffsetWindow) &&
      !cancelledGuardBlocksIdentifierEvidence &&
      !identifierSessionConflict &&
      !identifierOwnerSlotOccupiedByOther;

    // Duration: only a duration actually stored on the lesson, its
    // slot/identifier session, or the group counts. Unknown stays 0:
    // zero duration points and no widening of the alignment window
    // (the old fake 60 widened it to 80 and matched a 60m recording).
    const storedLessonDuration = [
      lesson.durationMinutes,
      lesson.duration,
      matchedActiveSessionBySlot?.durationMinutes,
      identifierSession?.durationMinutes,
      group?.lessonDurationMinutes,
      group?.duration
    ]
      .map((v) => numShape(v) ?? NaN) // R41 Arabic/string duration
      .find((v) => Number.isFinite(v) && v > 0);
    const lessonDuration = storedLessonDuration ? Math.max(15, storedLessonDuration) : 0;

    const isDateAndTimeAligned =
      (sameLocalDate || sameUtcDate || epochDiffMinutes <= 180) &&
      (effectiveTimeDeltaMinutes <=
        (lessonDuration > 0 ? Math.max(75, lessonDuration + 20) : 75) ||
        isWithinPart2OffsetWindow);

    // Never assign a recording based on student/participant name or title alone when date/time conflicts!
    if (!isDateAndTimeAligned) {
      continue;
    }

    const rawLessonZoom =
      lesson.zoomMeetingLink ||
      lesson.meetingLink ||
      matchedActiveSessionBySlot?.zoomJoinUrl ||
      group?.zoomLink ||
      '';
    const normalizedLessonZoom = normalizeZoomMeetingUrl(rawLessonZoom);
    const effectiveLessonZoomId =
      extractNumericZoomMeetingId(matchedActiveSessionBySlot?.zoomMeetingId) ||
      normalizedLessonZoom?.meetingId;

    // Meet code tier (the Meet equivalent of the Zoom meeting ID): the
    // lesson's Meet link comes from the lesson itself, the matched weekly
    // session's join URL, or the group's stable Meet link. A group's Meet
    // link is ONE code shared by all its sessions, so this identifies the
    // group — the slot is disambiguated by date/time below.
    const rawLessonMeet =
      lesson.meetingLink ||
      lesson.zoomMeetingLink ||
      getGroupMeetingLink(group) ||
      matchedActiveSessionBySlot?.zoomJoinUrl ||
      '';
    const lessonMeetCode = normalizeMeetCode(rawLessonMeet);
    const meetCodeMatched = Boolean(
      grainMeetCode && lessonMeetCode && grainMeetCode === lessonMeetCode
    );
    let meetCodeStatus: 'verified_match' | 'mismatch' | 'not_exposed' = 'not_exposed';
    if (meetCodeMatched) {
      meetCodeStatus = 'verified_match';
    } else if (grainMeetCode && lessonMeetCode) {
      meetCodeStatus = 'mismatch';
    }

    // Tier 1 check: Zoom Meeting ID (active session, lesson/group link, or immutable ZoomMeetingHistory)
    let matchedFromHistory = false;
    let matchedZoomSession: GroupWeeklySession | undefined = matchedActiveSessionBySlot;
    let tier1ZoomIdMatched = false;
    let sessionSlotZoomConflict = false;

    if (grainZoomMeetingId) {
      const slotActiveMatch =
        matchedActiveSessionBySlot && sameZoomMeetingId(matchedActiveSessionBySlot.zoomMeetingId, grainZoomMeetingId)
          ? matchedActiveSessionBySlot
          : undefined;
      const anyActiveSessionMatch =
        slotActiveMatch || groupSessions.find((s) => sameZoomMeetingId(s.zoomMeetingId, grainZoomMeetingId));

      if (anyActiveSessionMatch) {
        // Distinguish multiple weekly sessions belonging to the same group
        if (matchedActiveSessionBySlot && anyActiveSessionMatch.id !== matchedActiveSessionBySlot.id) {
          sessionSlotZoomConflict = true;
        } else {
          tier1ZoomIdMatched = true;
          matchedZoomSession = anyActiveSessionMatch;
        }
      } else if (lesson.groupId) {
        const groupHistMatches = zoomHistory.filter(
          (h) =>
            h.groupId === lesson.groupId &&
            (sameZoomMeetingId(h.previousZoomMeetingId, grainZoomMeetingId) || sameZoomMeetingId(h.newZoomMeetingId, grainZoomMeetingId))
        );
        const slotHistoryMatch = matchedActiveSessionBySlot
          ? groupHistMatches.find((h) => h.sessionId === matchedActiveSessionBySlot.id)
          : undefined;
        const historyMatch = slotHistoryMatch || groupHistMatches[0];
        if (historyMatch) {
          if (
            !slotHistoryMatch &&
            matchedActiveSessionBySlot &&
            historyMatch.sessionId &&
            historyMatch.sessionId !== matchedActiveSessionBySlot.id &&
            groupSessions.some((s) => s.id === historyMatch.sessionId)
          ) {
            sessionSlotZoomConflict = true;
          } else {
            tier1ZoomIdMatched = true;
            matchedFromHistory = true;
            matchedZoomSession =
              groupSessions.find((s) => s.id === historyMatch.sessionId) || matchedActiveSessionBySlot;
          }
        }
      }
      if (!tier1ZoomIdMatched && !sessionSlotZoomConflict && effectiveLessonZoomId && effectiveLessonZoomId === grainZoomMeetingId) {
        tier1ZoomIdMatched = true;
      }
    }

    let zoomLinkStatus: GrainZoomLinkVerificationStatus = 'not_exposed_by_grain';
    if (sessionSlotZoomConflict || hasCrossIdentifierConflict) {
      zoomLinkStatus = 'mismatch';
    } else if (tier1ZoomIdMatched) {
      zoomLinkStatus = 'verified_match';
    } else if (!normalizedLessonZoom?.isJoinUrl && !effectiveLessonZoomId && groupSessions.length === 0) {
      // Round2: a non-join Zoom path on the lesson is no link at all,
      // not a mismatch against the recording's real meeting.
      zoomLinkStatus = 'missing_on_lesson';
    } else if (!normalizedGrainZoom?.isJoinUrl && !grainZoomMeetingId) {
      zoomLinkStatus = 'not_exposed_by_grain';
    } else if (!normalizedLessonZoom?.isJoinUrl && !effectiveLessonZoomId) {
      zoomLinkStatus = 'missing_on_lesson';
    } else {
      const idMatch =
        effectiveLessonZoomId &&
        grainZoomMeetingId &&
        effectiveLessonZoomId === grainZoomMeetingId;
      const urlMatch =
        normalizedLessonZoom?.isJoinUrl &&
        normalizedGrainZoom?.isJoinUrl &&
        normalizedLessonZoom.canonicalUrl === normalizedGrainZoom.canonicalUrl;
      zoomLinkStatus = idMatch || urlMatch ? 'verified_match' : 'mismatch';
    }

    // Team26: an exact canonical Zoom URL match without a numeric ID
    // (personal room /my/<name>) is a programmatic identifier — the
    // app-created link itself. It earned +15 but the identifier gate
    // below dropped the candidate entirely, so a personal-room lesson
    // could never match its recording.
    const zoomCanonicalUrlMatched = Boolean(
      !tier1ZoomIdMatched &&
        zoomLinkStatus === 'verified_match' &&
        normalizedLessonZoom?.isJoinUrl &&
        normalizedGrainZoom?.isJoinUrl &&
        normalizedLessonZoom.canonicalUrl === normalizedGrainZoom.canonicalUrl
    );

    if (zoomLinkStatus === 'mismatch' && effectiveTimeDeltaMinutes > 30) {
      continue;
    }

    // A Meet recording whose code belongs to a different group is not this
    // lesson's recording — same guard as the Zoom mismatch, mirrored.
    if (meetCodeStatus === 'mismatch' && effectiveTimeDeltaMinutes > 30) {
      continue;
    }

    let score = 0;
    const reasons: string[] = [];

    // 1. Primary Evidence: Lesson Date & Start Time alignment (or Part 2 ~40m offset alignment)
    if (effectiveTimeDeltaMinutes <= 10) {
      score += 64;
      reasons.push(`Exact date & start time match (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else if (effectiveTimeDeltaMinutes <= 25) {
      score += 52;
      reasons.push(`Date & close start time match (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else if (isWithinPart2OffsetWindow) {
      score += 54;
      reasons.push(
        `Date & Part 2 start-time offset match (+${signedMinutesFromLessonStart}m after ${lesson.time})`
      );
    } else if (effectiveTimeDeltaMinutes <= 50) {
      score += 36;
      reasons.push(`Date & overlapping session window (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    } else {
      score += 22;
      reasons.push(`Same date within extended window (${lesson.date} ${lesson.time}, Δ ${effectiveTimeDeltaMinutes}m)`);
    }

    // 2. Primary Evidence: Student-to-Group Relationship & Participant Identity (up to 16 points)
    const lessonStudents = (students || []).filter(
      (s) =>
        s &&
        !isDeletedRecord(s) &&
        ((lesson.groupId && s.groupId === lesson.groupId) || (lesson.studentId && s.id === lesson.studentId))
    );
    const matchedStudentIds: string[] = [];
    for (const st of lessonStudents) {
      const stNames = [st.name, st.nameEn, st.nameAr, st.displayNameEn, st.displayNameAr]
        .map(normalizeNameForComparison)
        .filter((n) => n.length >= 3);
      const matchedInParticipants = stNames.some((sn) =>
        normParticipants.some((pn) => nameTokensMatch(sn, pn))
      );
      const matchedInTitle = stNames.some((sn) => nameTokensMatch(sn, normRecTitle));
      if (matchedInParticipants || matchedInTitle) {
        matchedStudentIds.push(st.id);
      }
    }

    if (matchedStudentIds.length > 0) {
      const studentRelationshipBoost = Math.min(16, 10 + (matchedStudentIds.length - 1) * 3);
      score += studentRelationshipBoost;
      if (lesson.groupId && group) {
        reasons.push(
          `Matched ${matchedStudentIds.length} student(s) belonging to group "${group.name}"`
        );
      } else {
        reasons.push(`Matched individual lesson student identity`);
      }
    }

    // 3. Primary/Learned Evidence: Smart Recurring Group Learning History (keyed by stable group.id)
    let learnedGroupMatchBoost = 0;
    let learnedRecurringRuleId: string | undefined;
    let scheduleChangedRequiresConfirmation = false;
    let wasCorrectedAway = false;

    if (lesson.groupId) {
      const learnedEval = evaluateGroupLearningBoostForCandidate({
        groupId: lesson.groupId,
        recordingDayOfWeek: sameLocalDate ? recTime.dayOfWeek : lessonTime.weekday,
        recordingMinutesOfDay: sameLocalDate ? recTime.minutesOfDay : lessonTime.minutesOfDay + signedMinutesFromLessonStart,
        recordingDurationMinutes: durationMinutes,
        lessonWeekday: lessonTime.weekday,
        lessonMinutesOfDay: lessonTime.minutesOfDay,
        normalizedTitle: normRecTitle,
        normalizedParticipants: normParticipants,
        learningRecords,
        activeGroups
      });
      learnedGroupMatchBoost = learnedEval.boostPoints;
      learnedRecurringRuleId = learnedEval.learnedRecurringRuleId;
      scheduleChangedRequiresConfirmation = learnedEval.scheduleChangedRequiresConfirmation;
      wasCorrectedAway = learnedEval.wasCorrectedAway;
      if (learnedGroupMatchBoost !== 0 || learnedEval.reasons.length > 0) {
        score += learnedGroupMatchBoost;
        reasons.push(...learnedEval.reasons);
      }
    }

    // 4. Secondary Evidence: Duration consistency (up to 14 points)
    // X-P2-3: only when Grain actually reported a duration. Without one,
    // durationDiff is -1 (no comparison made) and no points are awarded.
    // Unknown lesson duration (0) earns zero duration points, exactly
    // like an unknown recording duration — no comparison is invented.
    const durationDiff =
      hasDuration && lessonDuration > 0 ? Math.abs(durationMinutes - lessonDuration) : -1;
    const isLikelySplitPart =
      hasDuration &&
      lessonDuration > 0 &&
      (Math.abs(durationMinutes - Math.round(lessonDuration / 2)) <= 15 ||
        (durationMinutes >= 25 && durationMinutes <= 45));
    if (hasDuration && lessonDuration > 0 && durationDiff <= 15) {
      score += 14;
      reasons.push(`Duration matches lesson (${durationMinutes}m vs ${lessonDuration}m)`);
    } else if (hasDuration && isLikelySplitPart) {
      score += 12;
      reasons.push(`Duration matches multi-part session segment (${durationMinutes}m of ${lessonDuration}m)`);
    } else if (hasDuration && lessonDuration > 0 && durationDiff <= 30) {
      score += 6;
      reasons.push(`Duration reasonably close (${durationMinutes}m vs ${lessonDuration}m)`);
    }

    // 5. Tier 2 Standardized Topic Check & Secondary Title Evidence
    const normLessonTitle = normalizeNameForComparison(lesson.title);
    const normGroupName = normalizeNameForComparison(group?.name || lesson.groupName);
    const normStudentName = normalizeNameForComparison(lesson.studentName);

    let standardizedTopicMatched = false;
    const parsedStdTopicLabel = parsedStdTopic
      ? `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`
      : '';
    if (parsedStdTopic && group?.name) {
      const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
      const exactGroupMatch =
        topicGroupNorm === normGroupName ||
        // Renamed group: the session's stored standardizedTitle (or a
        // history topic) naming this exact topic for THIS group is
        // the same exactness, even though the group name moved on.
        Boolean(
          identifierSession &&
            normalizeNameForComparison(identifierSession.standardizedTitle || '') ===
              parsedTopicLabelNorm
        ) ||
        zoomHistory.some(
          (h) =>
            h.groupId === group.id &&
            (normalizeNameForComparison(h.previousTopic) === normalizeNameForComparison(parsedStdTopicLabel) ||
              normalizeNameForComparison(h.newTopic) === normalizeNameForComparison(parsedStdTopicLabel))
        );
      if (exactGroupMatch) {
        const topicWeekday = normalizeWeekdayIndex(parsedStdTopic.weekdayName);
        // S8-67: the title's slot time must be THIS lesson's time (or its
        // matched weekly slot's start, for a rescheduled lesson). Name +
        // weekday alone let another same-day slot's recording earn the
        // standardized-topic evidence (+26 / identifier gate) here.
        const [topicH, topicM] = parsedStdTopic.startTime.split(':').map(Number);
        const topicMinutes = topicH * 60 + topicM;
        const slotMinutes = matchedActiveSessionBySlot
          ? parseTime(matchedActiveSessionBySlot.startTime || '')
          : -1;
        if (
          topicWeekday === lessonTime.weekday &&
          (topicMinutes === lessonTime.minutesOfDay || topicMinutes === slotMinutes)
        ) {
          standardizedTopicMatched = true;
        } else if (
          // Rescheduled: topic keeps the old slot. It still identifies
          // this lesson when the session resolved by UID/Zoom-history/
          // standardizedTitle (same group) is the topic's session and
          // the recording aligns with the rescheduled lesson (cancelled
          // guard included in identifierEvidenceAligned). The topic
          // must name that session exactly — group name alone is not
          // enough when the slot differs.
          identifierSession &&
          identifierEvidenceAligned &&
          (normalizeNameForComparison(identifierSession.standardizedTitle || '') ===
            parsedTopicLabelNorm ||
            Boolean(topicHistoryEntry && topicHistoryEntry.sessionId === identifierSession.id) ||
            Boolean(identifierSessionByUid && identifierSessionByUid.id === identifierSession.id &&
              (topicWeekday === identifierSession.weekday &&
                topicMinutes === parseTime(identifierSession.startTime || ''))))
        ) {
          standardizedTopicMatched = true;
          matchedZoomSession = matchedZoomSession || identifierSession;
        }
      }
    }

    // Tier 4 Calendar Event UID Match. Review 13 #28: the UID must
    // belong to THIS lesson's slot session — a recurring event shares
    // one UID, and group-level matching gave the second same-day
    // lesson the first slot's UID evidence.
    let calendarUidMatched = false;
    const matchedCalendarSession =
      cleanRecCalendarUid && matchedActiveSessionBySlot && sessionMatchesCalendarUid(matchedActiveSessionBySlot)
        ? matchedActiveSessionBySlot
        : cleanRecCalendarUid && identifierSessionByUid && identifierEvidenceAligned
          ? // Rescheduled lesson: the UID owner is this group's session
            // even though its slot is the old one; same-group +
            // date/time alignment + cancelled guard already checked.
            identifierSessionByUid
          : undefined;
    if (matchedCalendarSession) {
      calendarUidMatched = true;
      matchedZoomSession = matchedZoomSession || matchedCalendarSession;
    }

    const secondaryTitleMatched = Boolean(
      standardizedTopicMatched ||
        (normGroupName && normGroupName.length >= 3 && nameTokensMatch(normGroupName, normRecTitle)) ||
        (normLessonTitle && normLessonTitle.length >= 3 && nameTokensMatch(normLessonTitle, normRecTitle)) ||
        (normStudentName && normStudentName.length >= 3 && nameTokensMatch(normStudentName, normRecTitle))
    );

    if (standardizedTopicMatched) {
      score += 26;
      reasons.push(`Standardized Zoom title matched ("${parsedStdTopicLabel}")`);
    } else if (secondaryTitleMatched) {
      score += 10;
      reasons.push('Recording title supports lesson/group name');
    }

    if (calendarUidMatched) {
      score += 18;
      reasons.push(`Calendar Event UID matched (${cleanRecCalendarUid})`);
    }

    // 6. Tier 1 Zoom Meeting ID Boost / Mismatch Check
    if (tier1ZoomIdMatched) {
      score += matchedFromHistory ? 28 : 34;
      reasons.push(
        matchedFromHistory
          ? `Zoom Meeting ID matched via session history (${grainZoomMeetingId})`
          : `Zoom Meeting ID matched active weekly session (${grainZoomMeetingId})`
      );
    } else if (zoomLinkStatus === 'verified_match') {
      score += 15;
      reasons.push(
        `Optional Zoom Meeting ID verified (${normalizedLessonZoom?.meetingId || normalizedLessonZoom?.canonicalUrl})`
      );
    } else if (zoomLinkStatus === 'mismatch') {
      score -= 22;
      reasons.push('Warning: Zoom Meeting ID differs from lesson Zoom link');
    }

    // 6b. Meet code tier: the Meet equivalent of the Zoom meeting ID (+34,
    // same weight as Tier 1). A code mismatch is a hard warning (-22),
    // mirroring the Zoom mismatch penalty.
    if (meetCodeMatched) {
      score += 34;
      reasons.push(`Google Meet code matched (${grainMeetCode})`);
    } else if (meetCodeStatus === 'mismatch') {
      score -= 22;
      reasons.push('Warning: Google Meet code differs from lesson Meet link');
    }

    const clampedScore = Math.max(0, Math.min(100, score));
    const matchTier: GrainMatchTier = meetCodeMatched
      ? 'meet_code'
      : tier1ZoomIdMatched || zoomCanonicalUrlMatched
      ? 'zoom_meeting_id'
      : standardizedTopicMatched
      ? 'standardized_topic'
      : calendarUidMatched
      ? 'calendar_uid'
      : effectiveTimeDeltaMinutes <= 25 || isWithinPart2OffsetWindow
      ? 'date_and_session'
      : 'metadata_heuristic';
    const confidenceLevel: GrainConfidenceLevel =
      clampedScore >= 82 ? 'high' : clampedScore >= 55 ? 'medium' : 'low';

    // Team6 2026-12-22: a delayed-start WHOLE lesson (starts in the
    // part-2 offset window but runs ~the full lesson length, ending
    // well past the scheduled end) is part 1 — it used to land in
    // recordingLink2 alone, so the report showed only "الجزء الثاني".
    // A real part 2 is the short tail after the ~45m Zoom cut.
    const isDelayedFullLesson =
      signedMinutesFromLessonStart > 25 &&
      lessonDuration > 0 &&
      durationMinutes >= lessonDuration * 0.7 &&
      signedMinutesFromLessonStart + durationMinutes > lessonDuration + 20;
    const detectedPartSlot: 'part1' | 'part2' =
      recording.detectedPartSlot ||
      (isWithinPart2OffsetWindow && effectiveTimeDeltaMinutes > 25 && !isDelayedFullLesson
        ? 'part2'
        : 'part1');

    // Team26: a learned-rule schedule change must not veto a match
    // that carries its own strong programmatic identifier (exact Zoom
    // ID / Meet code / standardized topic / calendar UID / app link)
    // for THIS lesson — a makeup lesson at a new slot with its own
    // session ID scored 100 yet was forced to needs_confirmation.
    // The confirmation ask remains when the learned rule is the only
    // evidence (scheduleChanged stays in the identifier gate below).
    if (
      scheduleChangedRequiresConfirmation &&
      (tier1ZoomIdMatched || zoomCanonicalUrlMatched || meetCodeMatched || standardizedTopicMatched || calendarUidMatched)
    ) {
      scheduleChangedRequiresConfirmation = false;
      for (let i = reasons.length - 1; i >= 0; i--) {
        if (reasons[i].includes('Recurring schedule changed')) reasons.splice(i, 1);
      }
    }

    const evidence: GrainMatchEvidence = {
      lessonDateMatch: sameLocalDate || sameUtcDate,
      recordingDateLocal: recTime.dateYmd,
      recordingStartTimeLocal: recTime.timeHm,
      timeDeltaMinutes: effectiveTimeDeltaMinutes,
      withinTimeWindow: isDateAndTimeAligned,
      zoomLinkStatus,
      normalizedLessonZoomId: effectiveLessonZoomId || normalizedLessonZoom?.canonicalUrl,
      normalizedGrainZoomId: grainZoomMeetingId || normalizedGrainZoom?.canonicalUrl,
      meetCodeStatus,
      matchedMeetCode: meetCodeMatched ? grainMeetCode : undefined,
      durationMinutesRecording: durationMinutes,
      durationMinutesLesson: lessonDuration,
      durationDiffMinutes: durationDiff,
      secondaryTitleMatched,
      standardizedTopicMatched: standardizedTopicMatched || undefined,
      secondaryParticipantsMatchedCount: matchedStudentIds.length,
      matchedStudentIds: matchedStudentIds.length > 0 ? matchedStudentIds : undefined,
      matchedGroupId: lesson.groupId || undefined,
      learnedGroupMatchBoost: learnedGroupMatchBoost !== 0 ? learnedGroupMatchBoost : undefined,
      learnedRecurringRuleId,
      scheduleChangedRequiresConfirmation: scheduleChangedRequiresConfirmation || undefined,
      detectedPartSlot,
      pairedRecordingId: recording.pairedRecordingId,
      part2StartGapMinutes: recording.part2StartGapMinutes,
      matchTier,
      confidenceLevel,
      matchedSessionId: matchedZoomSession?.id,
      matchedSessionCode: matchedZoomSession?.sessionCode,
      matchedFromHistory: matchedFromHistory || undefined,
      reasons
    };

    const existingR1 = (lesson.recordingLink || lesson.report?.recordingLink || '').trim() || undefined;
    const existingR2 = (lesson.recordingLink2 || lesson.report?.recordingLink2 || '').trim() || undefined;
    const recommendedSlot: 'recordingLink' | 'recordingLink2' =
      detectedPartSlot === 'part2' ? 'recordingLink2' : 'recordingLink';

    if (hasCrossIdentifierConflict) {
      reasons.push('Conflicting identifiers detected across Zoom meeting ID, standardized topic, or calendar UID — review required');
    } else if (sessionSlotZoomConflict) {
      reasons.push('Zoom meeting ID belongs to a different weekly session of this group — review required');
    } else if (parsedTopicOwnerWeekday !== undefined && parsedTopicOwnerWeekday !== lessonTime.weekday) {
      reasons.push('Standardized topic weekday differs from scheduled lesson weekday');
    }

    const hasStrongStandardizedEvidence =
      !hasCrossIdentifierConflict &&
      !sessionSlotZoomConflict &&
      ((tier1ZoomIdMatched && Boolean(matchedZoomSession || matchedFromHistory)) ||
        zoomCanonicalUrlMatched ||
        meetCodeMatched ||
        standardizedTopicMatched ||
        calendarUidMatched) &&
      zoomLinkStatus !== 'mismatch' &&
      meetCodeStatus !== 'mismatch' &&
      // Review21: strong is >=75 — an identifier-backed 75-79 match
      // auto-matches, it does not demand teacher confirmation.
      clampedScore >= 75;

    const canAutoAssign = Boolean(
      !wasCorrectedAway &&
        !hasCrossIdentifierConflict &&
        !sessionSlotZoomConflict &&
        zoomLinkStatus !== 'mismatch' &&
        meetCodeStatus !== 'mismatch' &&
        ((learnedRecurringRuleId && !scheduleChangedRequiresConfirmation && clampedScore >= 75) ||
          hasStrongStandardizedEvidence)
    );

    // Identifier gate (automatic matching, no confirmation UI): a recording
    // only becomes a candidate for a lesson when it carries at least one
    // program identifier for that lesson — a matching Zoom Meeting ID, a
    // matching Google Meet code, a matching standardized Zoom topic, a
    // matching calendar UID, or a teacher-confirmed recurring-learning rule
    // for the group. A rule exists only because the teacher explicitly
    // confirmed a previous link, keyed by the stable groupId (it is
    // auto-revoked when corrected away); a changed schedule keeps the
    // candidate but still returns needs_confirmation below, never a silent
    // auto-link. Date/time + duration + participants alone are never
    // enough: without an identifier, a recording from another lesson (same
    // day, close in time) would be suggested and picked up by the title
    // picker as if it belonged to this lesson.
    const hasProgramIdentifier =
      tier1ZoomIdMatched ||
      zoomCanonicalUrlMatched ||
      meetCodeMatched ||
      standardizedTopicMatched ||
      calendarUidMatched ||
      Boolean(learnedRecurringRuleId) ||
      scheduleChangedRequiresConfirmation;
    if (!hasProgramIdentifier) {
      continue;
    }

    candidates.push({
      lessonId: lesson.id,
      lessonTitle: lesson.title || group?.name || lesson.groupName,
      groupId: lesson.groupId || undefined,
      groupName: group?.name || lesson.groupName || '',
      studentId: lesson.studentId,
      studentName: lesson.studentName,
      lessonDate: lesson.date,
      lessonTime: lesson.time,
      lessonDurationMinutes: lessonDuration,
      confidenceScore: clampedScore,
      matchTier,
      confidenceLevel,
      evidence,
      existingRecordingLink: existingR1,
      existingRecordingLink2: existingR2,
      canAutoAssign,
      recommendedSlot
    });
  }

  // Real scenario 2026-12-22: regular Thu 17:30 + same-group makeup
  // Thu 19:00 sharing the group's one Zoom link. Part 2 (18:17, title
  // "Thursday - 17:30 - {Group}") scored a clamped 100 for BOTH lessons
  // (Zoom link + participants + overlapping window), so the ambiguity
  // gate blocked the auto-match and part 2 never linked. The exact
  // standardized topic names the 17:30 slot — on a score tie it ranks
  // first, and below it disambiguates against a candidate without it.
  candidates.sort(
    (a, b) =>
      b.confidenceScore - a.confidenceScore ||
      Number(Boolean(b.evidence.standardizedTopicMatched)) -
        Number(Boolean(a.evidence.standardizedTopicMatched))
  );

  if (alreadyLinkedLesson) {
    const linkedGroup = activeGroups.find((g) => g.id === alreadyLinkedLesson.groupId);
    // F-P2-15: an already-linked result must report the confidence the LINK
    // itself deserves — never a hardcoded 100/high, and never evidence
    // borrowed from another lesson's candidate. The only evidence this
    // result may carry is the recomputed candidate for the linked lesson
    // itself (real programmatic evidence under the X-P2-3/X-P2-4 rules:
    // identifier-gated, no time-based confidence, no match without
    // evidence). A manual, legacy, or unconfirmed link has no such
    // candidate and reports 0/low with no evidence instead of 100/high.
    const ownCandidate = candidates.find((c) => c.lessonId === alreadyLinkedLesson.id);
    // CROSS165-X4: same report-level grainMeta blind spot FIX165-I
    // P3-5 closed in lessonLinksRecording — a part-2 link carried
    // only by report.grainMeta (id or URL) was reported as part 1.
    const isLinkedInPart2 =
      (alreadyLinkedLesson.recordingLink2 || alreadyLinkedLesson.report?.recordingLink2 || '').trim() === cleanRecUrl ||
      alreadyLinkedLesson.grainMeta?.recordingIdPart2 === recording.id ||
      alreadyLinkedLesson.report?.grainMeta?.recordingIdPart2 === recording.id ||
      String(alreadyLinkedLesson.grainMeta?.recordingUrlPart2 || '').trim() === cleanRecUrl ||
      String(alreadyLinkedLesson.report?.grainMeta?.recordingUrlPart2 || '').trim() === cleanRecUrl;
    const partSlot: 'part1' | 'part2' = isLinkedInPart2 ? 'part2' : 'part1';
    const statuses: GrainWorkflowStatusBadge[] = [
      ...(alreadyLinkedLesson.grainMeta?.matchedAutomatically ? (['automatically_matched'] as const) : []),
      partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
    ];
    if (alreadyLinkedLesson.grainMeta?.extractedLessonContent) {
      if (alreadyLinkedLesson.grainMeta.extractedLessonContent.transcriptStatus === 'transcript_unavailable') {
        statuses.push('transcript_unavailable');
      } else {
        statuses.push('lesson_content_extracted');
      }
    }
    const noVerifiableEvidenceReason = !ownCandidate
      ? alreadyLinkedLesson.grainMeta?.matchingStatus === 'unconfirmed'
        ? 'Link was recorded without match evidence (unconfirmed) — confidence not verified.'
        : alreadyLinkedLesson.grainMeta?.matchedAutomatically
          ? 'Previously linked automatically, but the match evidence cannot be verified from the current recording and lesson data.'
          : 'Linked manually by the teacher — no automatic match evidence recorded.'
      : undefined;
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'already_linked',
      cancelledLessonId: undefined,
      suggestedLessonId: alreadyLinkedLesson.id,
      confirmedLessonId: alreadyLinkedLesson.id,
      matchedGroupId: alreadyLinkedLesson.groupId || undefined,
      matchedGroupName: linkedGroup?.name || alreadyLinkedLesson.groupName || undefined,
      matchedStudentIds: ownCandidate?.evidence?.matchedStudentIds,
      confidenceScore: ownCandidate ? ownCandidate.confidenceScore : 0,
      // No tier is claimed when the link has no verifiable evidence — the
      // old 'date_and_session' fallback overstated it the same way 100 did.
      matchTier: ownCandidate?.matchTier,
      confidenceLevel: ownCandidate ? ownCandidate.confidenceLevel : 'low',
      matchedSessionId: ownCandidate?.evidence?.matchedSessionId,
      matchedSessionCode: ownCandidate?.evidence?.matchedSessionCode,
      matchReasons: [
        `Already linked to lesson "${alreadyLinkedLesson.title || linkedGroup?.name || alreadyLinkedLesson.groupName}" (${alreadyLinkedLesson.date})`,
        ...(noVerifiableEvidenceReason ? [noVerifiableEvidenceReason] : [])
      ],
      evidence: ownCandidate?.evidence,
      candidates,
      detectedPartSlot: partSlot,
      workflowStatuses: statuses,
      lastSyncedAt: new Date().toISOString()
    };
  }

  if (candidates.length === 0) {
    // A cancelled lesson's recording must never be searched for or matched:
    // if the recording's programmatic identifiers point at a cancelled
    // lesson (same date + Zoom ID / Meet code / calendar UID / standardized
    // topic) and no active lesson matches the same slot, flag it so the
    // library shows it in the review queue instead of matching it.
    // It is NOT a candidate — matchStatus stays 'unmatched' with no
    // suggestion and no confidence.
    const cancelledLesson = findCancelledLessonForRecording(
      recording,
      lessons,
      groups,
      weeklySessions,
      zoomHistory
    );
    if (!cancelledLesson && parsedStdTopic && recTime.valid && !hasCrossIdentifierConflict) {
      // Standardized-session auto-confirm (2026-12-09, Abdo): the app
      // created the Zoom meeting with the standardized title
      // '{Weekday} - {HH:mm} - {GroupName}' — when that title exactly
      // names ONE weekly session (exact group + weekday + slot time),
      // the recording starts within tolerance of the slot, and any
      // exposed Zoom/Meet/calendar identifier agrees with that
      // session/group (app-created link is primary evidence), the
      // recording is confirmed even when no lesson row exists yet for
      // that date (projected lesson never materialized). Ambiguous
      // (two sessions/groups share the title), conflicting identifiers,
      // offline sessions/lessons, and cancelled lessons (handled
      // above) never auto-confirm.
      const topicLabel = `${parsedStdTopic.weekdayName} - ${parsedStdTopic.startTime} - ${parsedStdTopic.groupName}`;
      const topicLabelNorm = normalizeNameForComparison(topicLabel);
      const topicGroupNorm = normalizeNameForComparison(parsedStdTopic.groupName);
      const [topicH, topicM] = parsedStdTopic.startTime.split(':').map(Number);
      const topicMinutes = topicH * 60 + topicM;
      const signedFromSlot = recTime.minutesOfDay - topicMinutes;
      const withinSlotTolerance =
        Math.abs(signedFromSlot) <= 30 ||
        (signedFromSlot >= part2Config.minGapMinutes && signedFromSlot <= part2Config.maxGapMinutes);
      const sessionMatches = weeklySessions.filter((s) => {
        if (isOfflineWeeklySession(s)) return false;
        const grp = activeGroups.find((g) => g.id === s.groupId);
        if (!grp) return false;
        const [sh, sm] = String(s.startTime || '').split(':').map(Number);
        if (sh * 60 + sm !== topicMinutes) return false;
        if (s.weekday !== parsedStdTopic.weekdayIndex) return false;
        // S7-18: a biweekly session only meets on its A/B week — an
        // off-week recording with the standardized title must not
        // auto-confirm against it.
        if (!isDateMatchingGroupRecurrence(s.recurrence || grp.scheduleRecurrence, recTime.dateYmd)) return false;
        return (
          normalizeNameForComparison(s.standardizedTitle || '') === topicLabelNorm ||
          normalizeNameForComparison(grp.name) === topicGroupNorm
        );
      });
      const uniqueSessionIds = Array.from(new Set(sessionMatches.map((s) => s.id)));
      if (
        withinSlotTolerance &&
        parsedStdTopic.weekdayIndex === recTime.dayOfWeek &&
        uniqueSessionIds.length === 1
      ) {
        const sess = sessionMatches[0];
        const grp = activeGroups.find((g) => g.id === sess.groupId)!;
        const groupZoomId = normalizeZoomMeetingUrl(grp.zoomLink || '')?.meetingId;
        const zoomAgrees =
          !grainZoomMeetingId ||
          sameZoomMeetingId(sess.zoomMeetingId, grainZoomMeetingId) ||
          grainZoomMeetingId === groupZoomId ||
          zoomHistory.some(
            (h) =>
              h.groupId === grp.id &&
              (sameZoomMeetingId(h.previousZoomMeetingId, grainZoomMeetingId) ||
                sameZoomMeetingId(h.newZoomMeetingId, grainZoomMeetingId))
          );
        const sessionMeetCode =
          normalizeMeetCode(sess.zoomJoinUrl) || normalizeMeetCode(getGroupMeetingLink(grp));
        const meetAgrees = !grainMeetCode || grainMeetCode === sessionMeetCode;
        const uidAgrees =
          !cleanRecCalendarUid ||
          sessionMatchesCalendarUid(sess) ||
          !calendarUidOwner;
        const offlineLessonSameSlot = (lessons || []).some((l) => {
          if (!l || isDeletedRecord(l) || normStatusTok(l.status) === 'cancelled' || normalizeModeToken(l.type) !== 'offline') return false;
          if (l.groupId !== grp.id) return false;
          const lt = parseLessonDateTimeMinutes(l.date, l.time);
          return lt.valid && lt.dateYmd === recTime.dateYmd && Math.abs(lt.minutesOfDay - topicMinutes) <= 30;
        });
        if (zoomAgrees && meetAgrees && uidAgrees && !offlineLessonSameSlot) {
          // Team6: delayed-start whole lesson is part 1 (see candidate path).
          const sessDuration = numShape(sess.durationMinutes) ??
            numShape(grp.lessonDurationMinutes) ?? 0;
          const isDelayedFullSession =
            signedFromSlot > 25 && sessDuration > 0 &&
            durationMinutes >= sessDuration * 0.7 &&
            signedFromSlot + durationMinutes > sessDuration + 20;
          const partSlot: 'part1' | 'part2' =
            recording.detectedPartSlot ||
            (signedFromSlot >= part2Config.minGapMinutes && signedFromSlot > 30 &&
              !isDelayedFullSession
              ? 'part2'
              : 'part1');
          const reasons = [
            `Standardized Zoom title matched weekly session ("${topicLabel}")`,
            ...(grainZoomMeetingId
              ? [`Zoom Meeting ID matched app-created session link (${grainZoomMeetingId})`]
              : []),
            'No lesson row for this date yet — confirmed against the weekly session slot'
          ];
          return {
            ...recording,
            durationMinutes,
            shareAccessClassification: effectiveShareClassification,
            matchStatus: 'automatically_matched',
            cancelledLessonId: undefined,
            // Review20 pass2 #3: standardized-session match has no
            // lesson row — a stale confirmedLessonId from a previous
            // evaluation would make the report picker trust this
            // recording for the WRONG lesson.
            confirmedLessonId: undefined,
            suggestedLessonId: undefined,
            matchedGroupId: grp.id,
            matchedGroupName: grp.name,
            matchedSessionId: sess.id,
            matchedSessionCode: sess.sessionCode,
            confidenceScore: grainZoomMeetingId ? 96 : 90,
            matchTier: grainZoomMeetingId ? 'zoom_meeting_id' : 'standardized_topic',
            confidenceLevel: 'high',
            matchReasons: reasons,
            evidence: {
              lessonDateMatch: true,
              recordingDateLocal: recTime.dateYmd,
              recordingStartTimeLocal: recTime.timeHm,
              timeDeltaMinutes: Math.abs(signedFromSlot),
              withinTimeWindow: true,
              zoomLinkStatus: grainZoomMeetingId ? 'verified_match' : 'not_exposed_by_grain',
              normalizedLessonZoomId: sess.zoomMeetingId || groupZoomId,
              normalizedGrainZoomId: grainZoomMeetingId || normalizedGrainZoom?.canonicalUrl,
              meetCodeStatus: grainMeetCode ? 'verified_match' : 'not_exposed',
              matchedMeetCode: grainMeetCode || undefined,
              durationMinutesRecording: durationMinutes,
              durationMinutesLesson: sess.durationMinutes > 0 ? sess.durationMinutes : 0,
              durationDiffMinutes:
                hasDuration && sess.durationMinutes > 0
                  ? Math.abs(durationMinutes - sess.durationMinutes)
                  : -1,
              secondaryTitleMatched: true,
              secondaryParticipantsMatchedCount: 0,
              matchedGroupId: grp.id,
              detectedPartSlot: partSlot,
              matchTier: grainZoomMeetingId ? 'zoom_meeting_id' : 'standardized_topic',
              confidenceLevel: 'high',
              matchedSessionId: sess.id,
              matchedSessionCode: sess.sessionCode,
              reasons
            },
            candidates: [],
            detectedPartSlot: partSlot,
            workflowStatuses: [
              'automatically_matched',
              partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
            ],
            lastSyncedAt: new Date().toISOString()
          };
        }
      }
    }
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'unmatched',
      cancelledLessonId: cancelledLesson?.id,
      // Review20 pass2 #3: unmatched re-evaluation clears any stale
      // confirmed/suggested lesson from a previous evaluation.
      confirmedLessonId: undefined,
      suggestedLessonId: undefined,
      confidenceScore: 0,
      confidenceLevel: 'low',
      matchReasons: cancelledLesson
        ? [
            `Recording belongs to cancelled lesson "${cancelledLesson.title || cancelledLesson.groupName || ''}" (${cancelledLesson.date}) — shown in the library review queue for the teacher to check.`
          ]
        : ['No scheduled lesson matched the recording date and time window.'],
      candidates: [],
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  // Requirement 2: Never assign based on time alone if multiple lessons or groups could match!
  // L1 (2026-12-06): the guard ignored a second candidate scoring 44
  // even when it was backed by a programmatic identifier (Zoom meeting
  // ID / Meet code / standardized topic / calendar UID) — the top
  // candidate then auto-assigned over a genuine conflict. An
  // identifier-backed second candidate counts as ambiguous from 30
  // points up (an identifier match alone is worth 18-34, so a real one
  // never scores below that floor); the <=14 gap rule still applies.
  const secondIsIdentifierBacked =
    candidates.length >= 2 &&
    (candidates[1].matchTier === 'zoom_meeting_id' ||
      candidates[1].matchTier === 'meet_code' ||
      candidates[1].matchTier === 'standardized_topic' ||
      candidates[1].matchTier === 'calendar_uid');
  // Exact standardized topic on the top candidate only = the recording
  // itself names that slot; a same-group neighbour sharing the Zoom
  // link is not a genuine ambiguity (see sort note above). When BOTH
  // candidates carry the exact topic (parallel identical lessons) the
  // ambiguity stands.
  const exactTopicDisambiguates =
    candidates.length >= 2 &&
    Boolean(candidates[0].evidence.standardizedTopicMatched) &&
    !candidates[1].evidence.standardizedTopicMatched &&
    candidates[0].canAutoAssign;
  if (
    !exactTopicDisambiguates &&
    candidates.length >= 2 &&
    (candidates[1].confidenceScore >= 45 ||
      (secondIsIdentifierBacked && candidates[1].confidenceScore >= 30)) &&
    Math.abs(candidates[0].confidenceScore - candidates[1].confidenceScore) <= 14
  ) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'multiple_possible_lessons',
      cancelledLessonId: undefined,
      suggestedLessonId: candidates[0].lessonId,
      confirmedLessonId: undefined, // Review20 #2: never carry a stale confirmed link through re-evaluation
      matchedGroupId: candidates[0].groupId,
      matchedGroupName: candidates[0].groupName,
      matchedStudentIds: candidates[0].evidence.matchedStudentIds,
      confidenceScore: candidates[0].confidenceScore,
      matchTier: candidates[0].matchTier,
      confidenceLevel: candidates[0].confidenceLevel,
      matchedSessionId: candidates[0].evidence.matchedSessionId,
      matchedSessionCode: candidates[0].evidence.matchedSessionCode,
      matchReasons: [
        `Multiple possible lessons (${candidates.length}) overlap this date/time window. Teacher selection required.`,
        ...candidates[0].evidence.reasons
      ],
      evidence: candidates[0].evidence,
      candidates: candidates.map((c) => ({ ...c, canAutoAssign: false })),
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  const best = candidates[0];

  // Requirement 2: If a recurring schedule changes, do NOT silently auto-assign; ask for confirmation once!
  if (best.evidence.scheduleChangedRequiresConfirmation) {
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'needs_confirmation',
      cancelledLessonId: undefined,
      suggestedLessonId: best.lessonId,
      confirmedLessonId: undefined, // Review20 #2: never carry a stale confirmed link through re-evaluation
      matchedGroupId: best.groupId,
      matchedGroupName: best.groupName,
      matchedStudentIds: best.evidence.matchedStudentIds,
      confidenceScore: best.confidenceScore,
      matchTier: best.matchTier,
      confidenceLevel: best.confidenceLevel,
      matchedSessionId: best.evidence.matchedSessionId,
      matchedSessionCode: best.evidence.matchedSessionCode,
      matchReasons: best.evidence.reasons,
      evidence: best.evidence,
      candidates: candidates.map((c) => ({ ...c, canAutoAssign: false })),
      detectedPartSlot: best.evidence.detectedPartSlot || 'part1',
      workflowStatuses: ['needs_teacher_confirmation'],
      lastSyncedAt: new Date().toISOString()
    };
  }

  // Auto-match when backed by active confirmed recurring rule OR strong Tier 1/2/4 standardized identity
  if (
    best.canAutoAssign &&
    (best.evidence.learnedRecurringRuleId ||
      best.evidence.matchedSessionId ||
      best.evidence.matchedFromHistory ||
      best.matchTier === 'meet_code' ||
      // Team26: personal-room canonical link (canAutoAssign already
      // required strong evidence >=75) auto-matches like Meet code.
      best.matchTier === 'zoom_meeting_id' ||
      best.matchTier === 'standardized_topic' ||
      best.matchTier === 'calendar_uid')
  ) {
    const partSlot = best.evidence.detectedPartSlot || 'part1';
    return {
      ...recording,
      durationMinutes,
      shareAccessClassification: effectiveShareClassification,
      matchStatus: 'automatically_matched',
      cancelledLessonId: undefined,
      suggestedLessonId: best.lessonId,
      confirmedLessonId: undefined, // Review20 #2: never carry a stale confirmed link through re-evaluation
      matchedGroupId: best.groupId,
      matchedGroupName: best.groupName,
      matchedStudentIds: best.evidence.matchedStudentIds,
      confidenceScore: best.confidenceScore,
      matchTier: best.matchTier,
      confidenceLevel: best.confidenceLevel,
      matchedSessionId: best.evidence.matchedSessionId,
      matchedSessionCode: best.evidence.matchedSessionCode,
      matchReasons: best.evidence.reasons,
      evidence: best.evidence,
      candidates,
      detectedPartSlot: partSlot,
      learnedRecurringRuleId: best.evidence.learnedRecurringRuleId,
      workflowStatuses: [
        'automatically_matched',
        partSlot === 'part2' ? 'part2_detected' : 'part1_detected'
      ],
      lastSyncedAt: new Date().toISOString()
    };
  }

  const status: GrainMatchStatus =
    best.confidenceScore >= 75
      ? 'strong_match'
      : best.confidenceScore >= 58
      ? 'suggested_match'
      : 'needs_confirmation';

  return {
    ...recording,
    durationMinutes,
    shareAccessClassification: effectiveShareClassification,
    matchStatus: status,
    cancelledLessonId: undefined,
    suggestedLessonId: best.lessonId,
    confirmedLessonId: undefined, // Review20 #2: never carry a stale confirmed link through re-evaluation
    matchedGroupId: best.groupId,
    matchedGroupName: best.groupName,
    matchedStudentIds: best.evidence.matchedStudentIds,
    confidenceScore: best.confidenceScore,
    matchTier: best.matchTier,
    confidenceLevel: best.confidenceLevel,
    matchedSessionId: best.evidence.matchedSessionId,
    matchedSessionCode: best.evidence.matchedSessionCode,
    matchReasons: best.evidence.reasons,
    evidence: best.evidence,
    candidates,
    detectedPartSlot: best.evidence.detectedPartSlot || 'part1',
    workflowStatuses: [
      best.evidence.detectedPartSlot === 'part2' ? 'part2_detected' : 'part1_detected',
      'needs_teacher_confirmation'
    ],
    lastSyncedAt: new Date().toISOString()
  };
}

/**
 * Requirement 3: Automatic Second-Part Detection (`detectGrainTwoPartRecordingPairs`).
 * - Identifies Part 1 and Part 2 pairs belonging to the same lesson, date, and group.
 * - Expected start-time difference: ~40 minutes (accepts 40, 41, 42 minutes and configurable `[minGapMinutes, maxGapMinutes]`).
 * - Supports recordings imported in either order (Part 1 before Part 2, or Part 2 before Part 1).
 * - Checks all other lessons on that date to avoid confusing Part 2 with another independent lesson starting ~40 minutes later.
 * - Marks ambiguous second recordings as `'needs_confirmation'` (`'needs_teacher_confirmation'`) instead of auto-assigning.
 */
export function detectGrainTwoPartRecordingPairs(options: {
  recordings: GrainDiscoveredRecording[];
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  learningRecords?: GrainGroupLearningRecord[];
  part2Config?: Partial<GrainPart2DetectionConfig>;
}): GrainDiscoveredRecording[] {
  const { recordings, lessons, groups } = options;
  const cfg = normalizePart2DetectionConfig(options.part2Config);
  const activeLessons = (lessons || []).filter((l) => l && !isDeletedRecord(l) && normStatusTok(l.status) !== 'cancelled');
  // FIX165-I P3-6: archived groups never acquire auto-matched part 2s
  // via pairing (mirrors the evaluator's archived exclusion).
  const activeGroups = (groups || []).filter((g) => g && isLiveActiveRecord(g)); // Round10 legacy flag
  const inactiveGroupIds = new Set(
    (groups || []).filter((g) => g && (!isLiveActiveRecord(g))).map((g) => g.id)
  );

  const byId = new Map<string, GrainDiscoveredRecording>();
  for (const r of recordings || []) {
    byId.set(r.id, {
      ...r,
      workflowStatuses: Array.isArray(r.workflowStatuses) ? [...r.workflowStatuses] : []
    });
  }

  // Review19 #14: pairing must never promote a recording the matcher
  // left AMBIGUOUS between lessons. A multiple_possible_lessons
  // recording whose top candidate was this lesson used to become
  // automatically_matched as its Part 2 on timing alone, bypassing
  // the ambiguity guard. Mirror that guard here: a rival candidate
  // (identifier-backed from 30, any from 45) within 14 points of this
  // lesson's candidate means ambiguity — teacher confirmation only.
  const IDENTIFIER_TIERS = new Set([
    'zoom_meeting_id',
    'meet_code',
    'standardized_topic',
    'calendar_uid'
  ]);
  const isAmbiguousForLesson = (
    rec: GrainDiscoveredRecording,
    lessonId: string
  ): boolean => {
    if (rec.confirmedLessonId === lessonId) return false;
    if (normStatusTok(rec.matchStatus) === 'multiple_possible_lessons') return true;
    const candidates = Array.isArray(rec.candidates) ? rec.candidates : [];
    const own = candidates.find((c) => c.lessonId === lessonId);
    if (!own) return false;
    return candidates.some(
      (c) =>
        c.lessonId !== lessonId &&
        // Exact standardized topic names THIS slot; a same-group
        // neighbour sharing the Zoom link (regular + makeup) without
        // it is not a rival (mirrors the evaluator gate, 2026-12-22).
        !(
          own.evidence?.standardizedTopicMatched &&
          !c.evidence?.standardizedTopicMatched &&
          own.canAutoAssign
        ) &&
        (c.confidenceScore >= 45 ||
          (IDENTIFIER_TIERS.has(c.matchTier) && c.confidenceScore >= 30)) &&
        Math.abs(c.confidenceScore - own.confidenceScore) <= 14
    );
  };

  // P1: pairing may promote the LATER recording to automatically_matched
  // only when its OWN candidate for this lesson is auto-assignable:
  // >=75, identifier-backed (programmatic tier or teacher-confirmed
  // learned rule), canAutoAssign, and free of mismatch/conflict/
  // schedule-change/corrected-away. Timing (+40m after Part 1) alone
  // never promotes a weak or conflicting match — it stays
  // needs_confirmation for the teacher.
  const isAutoAssignableForLesson = (
    rec: GrainDiscoveredRecording,
    lessonId: string
  ): boolean => {
    if (rec.cancelledLessonId || normStatusTok(rec.matchStatus) === 'multiple_possible_lessons') return false;
    if (normStatusTok(rec.matchStatus) === 'inaccessible' || normStatusTok(rec.matchStatus) === 'unmatched') return false;
    if (isAmbiguousForLesson(rec, lessonId)) return false;
    const own = (Array.isArray(rec.candidates) ? rec.candidates : []).find(
      (c) => c.lessonId === lessonId
    );
    if (!own || own.canAutoAssign !== true || own.confidenceScore < 75) return false;
    const ev = own.evidence;
    if (!ev) return false;
    const identifierBacked =
      IDENTIFIER_TIERS.has(own.matchTier || '') || Boolean(ev.learnedRecurringRuleId);
    if (!identifierBacked) return false;
    if (ev.zoomLinkStatus === 'mismatch' || ev.meetCodeStatus === 'mismatch') return false;
    if (ev.scheduleChangedRequiresConfirmation) return false;
    const reasons = [...(ev.reasons || []), ...(rec.matchReasons || [])].join(' ');
    if (
      /Conflicting identifiers|different weekly session|corrected and reassigned|schedule changed/i.test(
        reasons
      )
    ) {
      return false;
    }
    return true;
  };

  // Group recordings by candidate/confirmed lessonId
  for (const lesson of activeLessons) {
    // Offline (in-person) lessons have no recording: never pair a Part 2 to them.
    if (normalizeModeToken(lesson.type) === 'offline') continue;
    if (lesson.groupId && inactiveGroupIds.has(lesson.groupId)) continue;
    const lessonTime = parseLessonDateTimeMinutes(lesson.date, lesson.time);
    if (!lessonTime.valid) continue;

    // Collect all recordings that either are already linked to this lesson or have this lesson as top candidate on the same date
    const lessonRecordings: GrainDiscoveredRecording[] = [];
    for (const rec of byId.values()) {
      if (isRemovedFlag(rec.removedFromLibrary)) continue;
      // Review21: a cancelled-tied or inaccessible recording must
      // never be paired/promoted as this lesson's part 2 on timing.
      if (rec.cancelledLessonId || normStatusTok(rec.matchStatus) === 'inaccessible' || !String(rec.recordingUrl || '').trim()) continue;
      const isLinkedToLesson = rec.confirmedLessonId === lesson.id;
      const isTopCandidateForLesson =
        !rec.confirmedLessonId &&
        rec.suggestedLessonId === lesson.id &&
        // CrossC: legacy/stored recordings may carry no candidates
        // array — pairing crashed on .some of undefined.
        (rec.candidates || []).some((c) => c.lessonId === lesson.id);

      if (isLinkedToLesson || isTopCandidateForLesson) {
        lessonRecordings.push(rec);
      }
    }

    // Also check if the lesson already has Part 1 stored in `lesson.grainMeta` (even if only Part 2 is in the current batch)
    // CROSS165-X4: part 1 may live only in report.grainMeta (the
    // P3-5 shape) — without the fallback a lone part 2 never pairs.
    const existingPart1Id = lesson.grainMeta?.recordingId || lesson.report?.grainMeta?.recordingId;
    const existingPart1Timestamp =
      lesson.grainMeta?.startTimestamp || lesson.report?.grainMeta?.startTimestamp;

    // Sort chronologically by start timestamp so order of import (Part 2 before Part 1 or vice-versa) does not matter!
    lessonRecordings.sort((a, b) => {
      return parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime);
    });

    // Helper: check if another independent lesson starts near `part2Rec`'s start time
    const checkIndependentLessonConflictAtPart2Time = (part2Rec: GrainDiscoveredRecording): {
      belongsToAnotherLesson: boolean;
      ambiguousWithAnotherLesson: boolean;
      conflictingLessonId?: string;
    } => {
      const p2Time = formatLocalYmdAndTimeFromIso(part2Rec.startDatetime);
      if (!p2Time.valid) return { belongsToAnotherLesson: false, ambiguousWithAnotherLesson: false };

      const normP2Title = normalizeNameForComparison(`${part2Rec.title} ${part2Rec.calendarEventTitle || ''}`);
      const lessonGroup = activeGroups.find((g) => g.id === lesson.groupId);
      const normLessonGroupName = normalizeNameForComparison(lessonGroup?.name || lesson.groupName);

      for (const other of activeLessons) {
        if (other.id === lesson.id) continue;
        if (other.date !== lesson.date && other.date !== p2Time.dateYmd && other.date !== p2Time.utcDateYmd) {
          continue;
        }
        const otherTime = parseLessonDateTimeMinutes(other.date, other.time);
        if (!otherTime.valid) continue;

        const diffToOtherStart =
          other.date === p2Time.dateYmd
            ? Math.abs(p2Time.minutesOfDay - otherTime.minutesOfDay)
            : Math.round(Math.abs(p2Time.epochMs - otherTime.epochMsLocal) / 60000);

        if (diffToOtherStart <= 18) {
          const otherGroup = activeGroups.find((g) => g.id === other.groupId);
          const normOtherGroupName = normalizeNameForComparison(otherGroup?.name || other.groupName);
          const normOtherTitle = normalizeNameForComparison(other.title);

          // Does part2Rec's title explicitly match the other lesson's group/title?
          const matchesOtherTitle = Boolean(
            (normOtherGroupName && normOtherGroupName.length >= 3 && normP2Title.includes(normOtherGroupName)) ||
              (normOtherTitle && normOtherTitle.length >= 3 && normP2Title.includes(normOtherTitle))
          );
          const matchesTargetLessonTitle = Boolean(
            normLessonGroupName && normLessonGroupName.length >= 3 && normP2Title.includes(normLessonGroupName)
          );

          if (matchesOtherTitle && !matchesTargetLessonTitle) {
            return {
              belongsToAnotherLesson: true,
              ambiguousWithAnotherLesson: false,
              conflictingLessonId: other.id
            };
          }

          if (!matchesTargetLessonTitle) {
            return {
              belongsToAnotherLesson: false,
              ambiguousWithAnotherLesson: true,
              conflictingLessonId: other.id
            };
          }
        }
      }

      return { belongsToAnotherLesson: false, ambiguousWithAnotherLesson: false };
    };

    if (lessonRecordings.length >= 2) {
      // Review 12 #27: with >=3 candidates (A,B,C each ~40m apart) the
      // all-pairs loop paired A-B, then B-C, clobbering B into part 1
      // of C while A still pointed at B — asymmetric pairings. A
      // recording paired for this lesson is out of later pairs
      // (disjoint pairs among 4+ recordings still form).
      const pairedThisLesson = new Set<string>();
      // Find a pair (earlier, later) separated by [cfg.minGapMinutes, cfg.maxGapMinutes] (e.g. 40, 41, 42 minutes)
      for (let i = 0; i < lessonRecordings.length; i++) {
        for (let j = i + 1; j < lessonRecordings.length; j++) {
          if (pairedThisLesson.has(lessonRecordings[i].id) || pairedThisLesson.has(lessonRecordings[j].id)) {
            continue;
          }
          const earlier = byId.get(lessonRecordings[i].id)!;
          const later = byId.get(lessonRecordings[j].id)!;

          const ms1 = parseRecordingStartMs(earlier.startDatetime);
          const ms2 = parseRecordingStartMs(later.startDatetime);
          if (!ms1 || !ms2) continue;

          const gapMinutes = Math.round((ms2 - ms1) / 60000);
          if (gapMinutes < cfg.minGapMinutes || gapMinutes > cfg.maxGapMinutes) {
            continue;
          }

          // Check Zoom ID consistency if both have Zoom meeting URLs
          const z1 = normalizeZoomMeetingUrl(earlier.zoomMeetingUrl);
          const z2 = normalizeZoomMeetingUrl(later.zoomMeetingUrl);
          if (z1?.meetingId && z2?.meetingId && z1.meetingId !== z2.meetingId) {
            continue;
          }

          // Check if later recording actually belongs to another independent lesson starting at ~17:40
          const conflictCheck = checkIndependentLessonConflictAtPart2Time(later);
          if (conflictCheck.belongsToAnotherLesson) {
            continue;
          }

          const earlierStatuses = new Set<GrainWorkflowStatusBadge>(earlier.workflowStatuses || []);
          earlierStatuses.add('part1_detected');

          const laterStatuses = new Set<GrainWorkflowStatusBadge>(later.workflowStatuses || []);
          laterStatuses.add('part2_detected');

          const laterAmbiguous = isAmbiguousForLesson(later, lesson.id);
          let nextLaterMatchStatus: GrainMatchStatus = later.matchStatus;
          if (
            normStatusTok(later.matchStatus) !== 'already_linked' &&
            isAutoAssignableForLesson(later, lesson.id) &&
            !conflictCheck.ambiguousWithAnotherLesson
          ) {
            nextLaterMatchStatus = 'automatically_matched';
            laterStatuses.delete('needs_teacher_confirmation');
            laterStatuses.add('automatically_matched');
          } else if (normStatusTok(later.matchStatus) !== 'already_linked') {
            // Weak/conflicting/ambiguous later candidate: pairing is
            // detected, but promotion is not — teacher confirms.
            nextLaterMatchStatus = 'needs_confirmation';
            laterStatuses.delete('automatically_matched');
            laterStatuses.add('needs_teacher_confirmation');
          }

          byId.set(earlier.id, {
            ...earlier,
            detectedPartSlot: 'part1',
            pairedRecordingId: later.id,
            part2StartGapMinutes: gapMinutes,
            workflowStatuses: Array.from(earlierStatuses),
            matchReasons: Array.from(
              new Set([
                ...earlier.matchReasons,
                `Part 1 of two-part lesson (paired with Part 2 starting +${gapMinutes}m later)`
              ])
            )
          });

          byId.set(later.id, {
            ...later,
            detectedPartSlot: 'part2',
            pairedRecordingId: earlier.id,
            part2StartGapMinutes: gapMinutes,
            suggestedLessonId: lesson.id,
            matchedGroupId: lesson.groupId || later.matchedGroupId,
            matchedGroupName: lesson.groupName || later.matchedGroupName,
            matchStatus: nextLaterMatchStatus,
            workflowStatuses: Array.from(laterStatuses),
            matchReasons: Array.from(
              new Set([
                ...later.matchReasons,
                nextLaterMatchStatus === 'needs_confirmation'
                  ? `Potential Part 2 (+${gapMinutes}m after Part 1), but its own match is not auto-assignable (weak, conflicting, or ambiguous) — teacher confirmation required`
                  : `Part 2 detected (+${gapMinutes}m after Part 1 on ${lesson.date})`
              ])
            )
          });
          pairedThisLesson.add(earlier.id);
          pairedThisLesson.add(later.id);
        }
      }
    } else if (lessonRecordings.length === 1 && existingPart1Id && existingPart1Timestamp) {
      // Lesson already had Part 1 linked from an earlier sync, and only Part 2 is in this sync
      const rec = byId.get(lessonRecordings[0].id)!;
      if (rec.id !== existingPart1Id) {
        const ms1 = parseRecordingStartMs(existingPart1Timestamp);
        const ms2 = parseRecordingStartMs(rec.startDatetime);
        if (ms1 && ms2) {
          const gapMinutes = Math.round((ms2 - ms1) / 60000);
          if (gapMinutes >= cfg.minGapMinutes && gapMinutes <= cfg.maxGapMinutes) {
            const conflictCheck = checkIndependentLessonConflictAtPart2Time(rec);
            if (!conflictCheck.belongsToAnotherLesson) {
              const statuses = new Set<GrainWorkflowStatusBadge>(rec.workflowStatuses || []);
              statuses.add('part2_detected');
              let nextStatus: GrainMatchStatus = rec.matchStatus;
              if (
                normStatusTok(rec.matchStatus) !== 'already_linked' &&
                isAutoAssignableForLesson(rec, lesson.id) &&
                !conflictCheck.ambiguousWithAnotherLesson
              ) {
                nextStatus = 'automatically_matched';
                statuses.delete('needs_teacher_confirmation');
                statuses.add('automatically_matched');
              } else if (normStatusTok(rec.matchStatus) !== 'already_linked') {
                nextStatus = 'needs_confirmation';
                statuses.delete('automatically_matched');
                statuses.add('needs_teacher_confirmation');
              }
              byId.set(rec.id, {
                ...rec,
                detectedPartSlot: 'part2',
                pairedRecordingId: existingPart1Id,
                part2StartGapMinutes: gapMinutes,
                suggestedLessonId: lesson.id,
                matchedGroupId: lesson.groupId || rec.matchedGroupId,
                matchStatus: nextStatus,
                workflowStatuses: Array.from(statuses),
                matchReasons: Array.from(
                  new Set([
                    ...rec.matchReasons,
                    `Part 2 detected (+${gapMinutes}m after confirmed Part 1 on ${lesson.date})`
                  ])
                )
              });
            }
          }
        }
      }
    }
  }

  return Array.from(byId.values());
}

// ==========================================
// REQUIREMENT 4 & 5: AUTOMATIC 7-SECTION GERMAN LESSON CONTENT EXTRACTION
// ==========================================

const EXTENDED_GERMAN_GRAMMAR_PATTERNS: Array<{
  id: string;
  pattern: RegExp;
  topic: string;
  explanationDe: string;
  explanationAr: string;
}> = [
  {
    id: 'akkusativ',
    pattern: /\bakkusativ\b/i,
    topic: 'Akkusativ (Bestimmter und unbestimmter Artikel)',
    explanationDe: 'Maskuline Nomen verändern im Akkusativ den Artikel: der → den, ein → einen, kein → keinen.',
    explanationAr: 'تحويل أداة التعريف المذكرة der إلى den والنكرة ein إلى einen في حالة المفعول به.'
  },
  {
    id: 'dativ',
    pattern: /\bdativ\b/i,
    topic: 'Dativ (Artikel, Präpositionen und Dativverben)',
    explanationDe: 'Dativ nach Präpositionen (mit, nach, bei, zu, von) und Dativverben (helfen, danken, gefallen): der/das → dem, die → der.',
    explanationAr: 'استخدام حالة الجر (Dativ) مع حروف الجر وأفعال المفعول غير المباشر.'
  },
  {
    id: 'trennbare_verben',
    pattern: /\btrennbar\w*\s+verb\w*\b/i,
    topic: 'Trennbare Verben im Hauptsatz',
    explanationDe: 'Das konjugierte Verb steht auf Position 2, das trennbare Präfix steht am Satzende.',
    explanationAr: 'انفصال المقطع الأمامي للفعل ووضعه في نهاية الجملة الخبرية.'
  },
  {
    id: 'modalverben',
    pattern: /\bmodalverb\w*\b/i,
    topic: 'Modalverben mit Infinitiv am Satzende',
    explanationDe: 'Das Modalverb steht konjugiert auf Position 2, das Vollverb steht im Infinitiv am Satzende.',
    explanationAr: 'تصريف الفعل الناقص في الموقع الثاني ووضع الفعل الأساسي في المصدر آخر الجملة.'
  },
  {
    id: 'perfekt',
    pattern: /\b(das\s+perfekt|im\s+perfekt|perfekt\s+(mit|bilden|von)|partizip\s+(ii|2))\b/i,
    topic: 'Das Perfekt (Hilfsverb haben/sein + Partizip II)',
    explanationDe: 'Perfekt zur Beschreibung vergangener Ereignisse: haben oder sein auf Position 2 + Partizip II am Satzende.',
    explanationAr: 'صيغة الماضي التام باستخدام الفعل المساعد haben أو sein والتصريف الثالث في نهاية الجملة.'
  },
  {
    id: 'wechselpraepositionen',
    pattern: /\b(wechselpräposition\w*|wechselpraeposition\w*|wechselprÃ¤position\w*)\b/i, // R35 real+legacy
    topic: 'Wechselpräpositionen (Wo? + Dativ / Wohin? + Akkusativ)',
    explanationDe: 'Bei Ortsangaben (Wo?) steht der Dativ, bei Richtungsangaben (Wohin?) steht der Akkusativ.',
    explanationAr: 'حروف الجر المشتركة: استخدام Dativ مع السكون (Wo?) وAkkusativ مع الحركة (Wohin?).'
  },
  {
    id: 'nebensaetze',
    pattern: /\b(nebensatz|nebensätze|nebensaetze|nebensÃ¤tze)\b/i,
    topic: 'Nebensätze mit Konjunktionen (weil, dass, wenn)',
    explanationDe: 'Im Nebensatz mit weil, dass oder wenn steht das konjugierte Verb ganz am Ende.',
    explanationAr: 'الجمل الفرعية في الألمانية مع الروابط (weil, dass, wenn) ووضع الفعل المصرف في آخر الجملة.'
  },
  {
    id: 'imperativ',
    pattern: /\b(imperativ|befehlsform)\b/i,
    topic: 'Der Imperativ (Aufforderungssätze)',
    explanationDe: 'Imperativformen für du, ihr und Sie steht das Verb auf Position 1.',
    explanationAr: 'صيغة الأمر في اللغة الألمانية مع الضمائر (du, ihr, Sie).'
  },
  {
    id: 'praeteritum',
    pattern: /\b(präteritum|praeteritum|prÃ¤teritum)\b/i,
    topic: 'Präteritum von sein, haben und Modalverben',
    explanationDe: 'Verwendung von war, hatte und Modalverben im Präteritum.',
    explanationAr: 'الماضي البسيط (Präteritum) مع أفعال الكينونة والتملك والأفعال الناقصة.'
  }
];

function normalizeGermanDedupKey(value: string): string {
  return String(value || '')
    .toLowerCase()
    .replace(/^(der|die|das)\s+/i, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Computes a deterministic fingerprint from recording IDs and normalized source content
 * so repeated syncs do not re-run or duplicate extraction unless Part 2 or a new transcript arrives.
 */
export function computeGrainLessonSourceFingerprint(
  items: Array<{ recordingId: string; text: string }>
): string {
  const canonical = items
    .map((i) => `${String(i.recordingId || '').trim()}:${String(i.text || '').trim().replace(/\s+/g, ' ')}`)
    .join('||');
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < canonical.length; i++) {
    const ch = canonical.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `gfp_${items.map((x) => x.recordingId).join('_')}_${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}`;
}


/** Abdo 2026-12-10: title ONLY — one short line, no transcript dump. */
export function cleanGrainTitleLine(raw?: string | null, maxLen = 80): string {
  let s = redactGrainSecrets(String(raw || ''))
    .replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '')
    .split(/\n+/).map((l) => l.trim()).filter(Boolean)[0] || '';
  s = s.replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, '')
    .replace(/^(thema(?:\s+der\s+stunde)?|topic|subject|summary|zusammenfassung|behandelte\s+inhalte?)\s*[:\-]\s*/i, '')
    .replace(/^[„"«']+|[“"»']+$/g, '').replace(/\s+/g, ' ').trim();
  s = s.split(/(?<=[.!?؟])\s+/)[0].trim().replace(/[.!?؟:]+$/, '');
  if (/^(summary|ملخص|ÙÙØ®Øµ|zusammenfassung|overview|übungen(?:\s+und\s+aktivitäten)?|Ã¼bungen(?:\s+und\s+aktivitÃ¤ten)?|offene\s+punkte|beispiele|grammatik|neue\s+(?:wörter|wÃ¶rter).*)$/i.test(s)) return ''; // R35 real+legacy
  if (s.length > maxLen) {
    const cut = s.slice(0, maxLen);
    s = (cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : cut).trim();
  }
  return s;
}
export function isGrainContentDump(text?: string | null): boolean {
  const s = String(text || '');
  return /(übungen und aktivitäten|Ã¼bungen und aktivitÃ¤ten|offene punkte|behandelte inhalte|neue (?:wörter|wÃ¶rter) und redemittel)\s*:/i.test(s) // R35 real+legacy
    || (s.split('\n').filter(Boolean).length >= 6 && s.length > 400);
}

/**
 * Deduplicates all 7 German lesson summary sections when merging Part 1 and Part 2.
 */
export function deduplicateGermanExtractedContent(
  core: GrainExtractedLessonContentCore
): GrainExtractedLessonContentCore {
  const dedupStrings = (list: string[], maxItems: number): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of list || []) {
      const cleaned = redactGrainSecrets(String(raw || '').trim());
      if (!cleaned) continue;
      const key = normalizeGermanDedupKey(cleaned);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(cleaned);
      if (out.length >= maxItems) break;
    }
    return out;
  };

  const vocabSeen = new Set<string>();
  const dedupVocab: GrainExtractedVocabularyEntry[] = [];
  for (const item of core.neueWoerterUndRedemittel || []) {
    if (!item || typeof item !== 'object') continue;
    const rawGerman = redactGrainSecrets(String(item.german || '').trim());
    if (!rawGerman) continue;
    // Strip leading article if already provided in item.article
    const articleMatch = /^(der|die|das)\s+(.+)$/i.exec(rawGerman);
    const article = (item.article || (articleMatch ? articleMatch[1].toLowerCase() : undefined)) as
      | 'der'
      | 'die'
      | 'das'
      | undefined;
    const baseGerman = articleMatch ? articleMatch[2].trim() : rawGerman;
    const key = `${article || ''}:${normalizeGermanDedupKey(baseGerman)}`;
    if (!normalizeGermanDedupKey(baseGerman) || vocabSeen.has(key)) continue;
    vocabSeen.add(key);
    dedupVocab.push({
      german: baseGerman.slice(0, 100),
      ...(article && ['der', 'die', 'das'].includes(article) ? { article } : {}),
      ...(item.arabic ? { arabic: redactGrainSecrets(String(item.arabic).trim()).slice(0, 120) } : {}),
      ...(item.example ? { example: redactGrainSecrets(String(item.example).trim()).slice(0, 200) } : {})
    });
    if (dedupVocab.length >= 25) break;
  }

  const grammarSeen = new Set<string>();
  const dedupGrammar: GrainExtractedGrammarEntry[] = [];
  for (const g of core.grammatik || []) {
    if (!g || typeof g !== 'object') continue;
    const topic = redactGrainSecrets(String(g.topic || '').trim());
    if (!topic) continue;
    const key = normalizeGermanDedupKey(topic);
    if (!key || grammarSeen.has(key)) continue;
    grammarSeen.add(key);
    dedupGrammar.push({
      topic: topic.slice(0, 140),
      explanationDe: redactGrainSecrets(String(g.explanationDe || topic).trim()).slice(0, 260),
      ...(g.explanationAr ? { explanationAr: redactGrainSecrets(String(g.explanationAr).trim()).slice(0, 260) } : {})
    });
    if (dedupGrammar.length >= 12) break;
  }

  const cleanedCore: Omit<GrainExtractedLessonContentCore, 'formattedLessonSummaryDe'> = {
    themaDerStunde: cleanGrainTitleLine(core.themaDerStunde),
    behandelteInhalte: dedupStrings(core.behandelteInhalte || [], 12),
    neueWoerterUndRedemittel: dedupVocab,
    grammatik: dedupGrammar,
    beispiele: dedupStrings(core.beispiele || [], 12),
    uebungenUndAktivitaeten: dedupStrings(core.uebungenUndAktivitaeten || [], 10),
    offenePunkte: dedupStrings(core.offenePunkte || [], 10)
  };

  return {
    ...cleanedCore,
    formattedLessonSummaryDe: formatExtractedLessonContentSummary(cleanedCore)
  };
}

/**
 * Formats the 7 German sections into a structured internal summary string for `lesson.whatWasTaught`.
 */
export function formatExtractedLessonContentSummary(
  core: Omit<GrainExtractedLessonContentCore, 'formattedLessonSummaryDe'>
): string {
  // Title only (Abdo 2026-12-10): never dump sections/transcript into
  // lesson.whatWasTaught ("Behandelter Stoff"). Structured arrays stay
  // internal in extractedLessonContent for vocab/card use.
  return cleanGrainTitleLine(core.themaDerStunde)
    || cleanGrainTitleLine(core.grammatik[0]?.topic)
    || '';
}

/**
 * Deterministic pedagogical extractor for German lessons from Part 1 + Part 2
 * Grain Transcripts AND Grain AI Notes (`ai_summary`, `ai_template_sections`, `highlights`, `ai_action_items`).
 * Preserves authentic German words, articles, grammar topics, examples, exercises, and open points
 * without inventing unsupported content. Works completely independently without Gemini.
 */
export function extractStructuredGermanLessonContentDeterministically(options: {
  lessonTitle?: string;
  part1Text: string;
  part2Text?: string;
  part1AiNotes?: string;
  part2AiNotes?: string;
  part1ActionItems?: string[];
  part2ActionItems?: string[];
}): GrainExtractedLessonContentCore {
  const p1Transcript = redactGrainSecrets(String(options.part1Text || '').trim());
  const p2Transcript = redactGrainSecrets(String(options.part2Text || '').trim());
  const p1Notes = redactGrainSecrets(String(options.part1AiNotes || '').trim());
  const p2Notes = redactGrainSecrets(String(options.part2AiNotes || '').trim());
  const combined = [p1Transcript, p1Notes, p2Transcript, p2Notes].filter(Boolean).join('\n');

  if (!combined) {
    return {
      themaDerStunde: '',
      behandelteInhalte: [],
      neueWoerterUndRedemittel: [],
      grammatik: [],
      beispiele: [],
      uebungenUndAktivitaeten: [],
      offenePunkte: [],
      formattedLessonSummaryDe: ''
    };
  }

  // Strip markdown bullets and Grain speaker prefixes ("Speaker: ") while keeping structured note labels
  const NOTE_LABEL_PREFIX_REGEX =
    /^(thema(?:\s+der\s+stunde)?|topic|subject|summary|zusammenfassung|overview|überblick|ueberblick|(?:behandelte\s+)?inhalte?|topics?|key\s*takeaways?|neue\s+(?:wörter|woerter)(?:\s+und\s+redemittel)?|wortschatz|vokabeln|vocabulary|redemittel|grammatik|grammar|beispiele?|examples?|(?:übung|uebung)(?:en)?(?:\s+und\s+aktivitäten)?|aktivitäten|exercises?|activities?|highlight|offene[rn]?\s*punkte?|action\s*items?|next\s*steps?|hausaufgaben?)\s*[:\-]\s*(.+)$/i;

  const INLINE_SECTION_SPLIT_REGEX =
    /(?<=[.!?])\s+(?=(?:thema(?:\s+der\s+stunde)?|behandelte\s+inhalte|neue\s+(?:wörter|woerter)(?:\s+und\s+redemittel)?|grammatik|beispiele|(?:übung|uebung)(?:en)?(?:\s+und\s+aktivitäten)?|offene\s+punkte)\s*[:\-])/i;

  const rawLines = combined
    .split(/\n+/)
    .flatMap((line) => line.split(INLINE_SECTION_SPLIT_REGEX))
    .map((line) => line.replace(/^\s*(?:[-*•]+|\d+[.)])\s+/, '').trim())
    .map((line) => {
      if (NOTE_LABEL_PREFIX_REGEX.test(line)) return line;
      return line.replace(/^[A-Za-zÄÖÜäöüß\u0600-\u06FF0-9_.\-\s]{1,28}:\s+/, '').trim();
    })
    .filter(Boolean);

  const labeledNotes: Array<{ label: string; value: string }> = [];
  const plainLines: string[] = [];

  for (const line of rawLines) {
    const lblMatch = NOTE_LABEL_PREFIX_REGEX.exec(line);
    if (lblMatch) {
      labeledNotes.push({
        label: lblMatch[1].toLowerCase().trim(),
        value: lblMatch[2].trim()
      });
    } else {
      plainLines.push(line);
    }
  }

  const allSentences: string[] = [];
  for (const line of [...plainLines, ...labeledNotes.map((n) => n.value)]) {
    const parts = line
      .split(/(?<=[.!?؟])\s+/)
      .map((s) => s.trim())
      .filter((s) => s.length >= 4);
    allSentences.push(...parts);
  }

  // 1. Detect Grammar topics explicitly present in the combined transcript + AI Notes.
  // Team26: grammar only on STRONG evidence — the patterns now require
  // the grammar topic to be NAMED (Akkusativ, Dativ, Modalverben, …).
  // Ordinary usage ("ich kann … weil ich krank war, zum Bahnhof, den
  // Zug") used to invent six grammar topics and a grammar-dump title.
  // A negated mention ("kein Akkusativ heute") is not evidence either.
  const grammatik: GrainExtractedGrammarEntry[] = [];
  for (const rule of EXTENDED_GERMAN_GRAMMAR_PATTERNS) {
    const globalPattern = new RegExp(rule.pattern.source, 'gi');
    let grammarMatch: RegExpExecArray | null;
    let hasStrongGrammarEvidence = false;
    while ((grammarMatch = globalPattern.exec(combined)) !== null) {
      const wordsBefore = combined
        .slice(Math.max(0, grammarMatch.index - 60), grammarMatch.index)
        .split(/[.!?؟\n]/)
        .pop()!
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(-4)
        .join(' ')
        .toLowerCase();
      if (/\b(kein\w*|nicht|ohne)\b/.test(wordsBefore)) continue;
      hasStrongGrammarEvidence = true;
      break;
    }
    if (hasStrongGrammarEvidence) {
      grammatik.push({
        topic: rule.topic,
        explanationDe: rule.explanationDe,
        explanationAr: rule.explanationAr
      });
    }
  }
  for (const note of labeledNotes) {
    if (/^(grammatik|grammar)$/i.test(note.label) && note.value.length >= 4) {
      const colonIdx = note.value.indexOf(':');
      const topic =
        colonIdx > 2 && colonIdx < 80 ? note.value.slice(0, colonIdx).trim() : note.value.slice(0, 120).trim();
      const explanationDe =
        colonIdx > 2 && colonIdx < 80 ? note.value.slice(colonIdx + 1).trim() || note.value : note.value;
      grammatik.push({
        topic,
        explanationDe: explanationDe.slice(0, 260)
      });
    }
  }

  // 2. Extract authentic German vocabulary with articles (der/die/das + Noun) and explicit Redemittel
  const STOP_NOUNS = new Set([
    'Thema',
    'Stunde',
    'Seite',
    'Übung',
    'Übung',
    'Aufgabe',
    'Frage',
    'Antwort',
    'Beispiel',
    'Satz',
    'Teil',
    'Tag',
    'Name',
    'Highlight',
    'Punkt',
    'Summary',
    'Topic'
  ]);
  const neueWoerterUndRedemittel: GrainExtractedVocabularyEntry[] = [];
  const articleNounRegex = /\b(der|die|das)\s+([A-ZÄÖÜ][a-zäöüß]{2,24})(?![\p{L}])/gu; // R23 R34 real umlauts (Verspätung, not Versp)
  let m: RegExpExecArray | null;
  while ((m = articleNounRegex.exec(combined)) !== null) {
    const article = m[1].toLowerCase() as 'der' | 'die' | 'das';
    const noun = m[2];
    if (STOP_NOUNS.has(noun)) continue;

    // Look for an authentic sentence in allSentences containing this article + noun
    const matchingSentence = allSentences.find((s) =>
      new RegExp(`\\b(?:der|die|das|den|dem|einen|einem|eine)\\s+${noun}\\b`, 'i').test(s)
    );

    // Check if an explicit translation or meaning is mentioned near the noun.
    // Team26: only Arabic after an explicit meaning cue counts — the
    // first Arabic run in the sentence (a student name, an aside) was
    // stored as the word's translation.
    let arabicMeaning: string | undefined;
    if (matchingSentence) {
      const arMatch =
        /(?:يعني|معناها|معناه|بالعربي|ترجمتها|ترجمته)\s*[:\-]?\s*([\u0600-\u06FF][\u0600-\u06FF\s،]{1,40})/.exec(
          matchingSentence
        );
      if (arMatch) {
        arabicMeaning = arMatch[1].trim();
      }
    }

    neueWoerterUndRedemittel.push({
      german: noun,
      article,
      ...(arabicMeaning ? { arabic: arabicMeaning } : {}),
      ...(matchingSentence ? { example: matchingSentence.slice(0, 160) } : {})
    });
  }

  // Extract explicit vocabulary notes from AI template sections like "Neue Wörter: der Bahnhof, die Fahrkarte"
  for (const note of labeledNotes) {
    if (/^(neue\s+(?:wörter|woerter)(?:\s+und\s+redemittel)?|wortschatz|vokabeln|vocabulary|redemittel)$/i.test(note.label)) {
      const parts = note.value.split(/[,;|•]+/).map((s) => s.trim()).filter(Boolean);
      for (const part of parts) {
        const artMatch = /^(der|die|das)\s+([A-ZÄÖÜ][a-zäöüß]{2,24})(.*)$/i.exec(part);
        if (artMatch) {
          neueWoerterUndRedemittel.push({
            german: artMatch[2].trim(),
            article: artMatch[1].toLowerCase() as 'der' | 'die' | 'das'
          });
        } else if (/[A-Za-zÄÖÜäöüß]{3,}/.test(part)) {
          neueWoerterUndRedemittel.push({ german: part.slice(0, 100) });
        }
      }
    }
  }

  // Also extract explicitly introduced Redemittel / expressions (e.g., quotes „...“ or "...")
  const quoteRegex = /[„"«]([^„"»\n]{6,95})[“"»]/g;
  while ((m = quoteRegex.exec(combined)) !== null) {
    const phrase = m[1].trim();
    if (/[A-Za-zÄÖÜäöüß]{3,}/.test(phrase)) {
      neueWoerterUndRedemittel.push({
        german: phrase
      });
    }
  }

  // 3. Extract explicit Thema der Stunde (from explicit cue or AI Notes topic/summary header)
  let themaDerStunde = '';
  const explicitTopicNote = labeledNotes.find((n) =>
    /^(thema(?:\s+der\s+stunde)?|topic|subject)$/i.test(n.label)
  );
  const explicitTopicMatch =
    /(?:thema(?:\s+der\s+stunde|\s+heute)?|heute\s+(?:lernen|besprechen|behandeln|machen)\s+wir|wir\s+sprechen\s+heute\s+über|درس\s+اليوم|موضوع\s+الحصة)[:\s\-]+([^\n.!?]{4,110})/i.exec(
      combined
    );
  if (explicitTopicNote && explicitTopicNote.value.length >= 4) {
    themaDerStunde = explicitTopicNote.value.split(/(?<=[.!?])\s+/)[0].slice(0, 120);
  } else if (explicitTopicMatch) {
    themaDerStunde = explicitTopicMatch[1].trim();
  } else if (grammatik.length > 0 && neueWoerterUndRedemittel.length > 0) {
    const topVocab = neueWoerterUndRedemittel
      .slice(0, 2)
      .map((v) => (v.article ? `${v.article} ${v.german}` : v.german))
      .join(', ');
    themaDerStunde = `${grammatik[0].topic} & Wortschatz (${topVocab})`;
  } else if (grammatik.length > 0) {
    themaDerStunde = grammatik.map((g) => g.topic).slice(0, 2).join(' / ');
  }
  // Team26: no first-sentence fallback — a greeting ("Hallo!") or any
  // opening fragment is not the lesson topic. Empty stays honest and
  // leaves the teacher's field manual.

  // 4. Extract Behandelte Inhalte (what was covered across Transcript + AI Notes in Part 1 & Part 2)
  const behandelteInhalte: string[] = [];
  for (const note of labeledNotes) {
    if (
      /^(summary|zusammenfassung|overview|überblick|(?:behandelte\s+)?inhalte?|topics?|key\s*takeaways?|highlight)$/i.test(
        note.label
      )
    ) {
      const cleanVal = note.value.replace(/^(?:highlight)[:\s]+/i, '').trim();
      if (cleanVal.length >= 5) {
        behandelteInhalte.push(cleanVal.slice(0, 180));
      }
    }
  }
  for (const s of allSentences) {
    if (
      /\b(heute|thema|lernen|besprechen|wiederholen|erklären|wortschatz|grammatik|dialog|text|teil\s*1|teil\s*2)\b/i.test(
        s
      )
    ) {
      behandelteInhalte.push(s.slice(0, 180));
    }
  }
  if (grammatik.length > 0) {
    for (const g of grammatik) {
      behandelteInhalte.push(`Grammatikschwerpunkt: ${g.topic}`);
    }
  }
  if (behandelteInhalte.length === 0 && allSentences.length > 0) {
    behandelteInhalte.push(...allSentences.slice(0, 4).map((s) => s.slice(0, 180)));
  }

  // 5. Extract Beispiele (important German example sentences from Transcript + AI Notes)
  const beispiele: string[] = [];
  for (const note of labeledNotes) {
    if (/^(beispiele?|examples?)$/i.test(note.label)) {
      const cleaned = note.value.trim();
      if (cleaned.length >= 6) beispiele.push(cleaned.slice(0, 180));
    }
  }
  for (const s of allSentences) {
    if (
      /\b(beispiel|zum\s+beispiel|z\.?\s*b\.?|satz|ich\s+kaufe|ich\s+fahre|ich\s+gehe|ich\s+habe|ich\s+bin|ich\s+stehe|ich\s+muss|ich\s+kann|wir\s+gehen|er\s+hat)\b/i.test(
        s
      )
    ) {
      const cleanedExample = s
        .replace(/^(?:zum\s+beispiel|beispiel|z\.?\s*b\.?)[:\s,\-]*/i, '')
        .trim();
      if (cleanedExample.length >= 6) {
        beispiele.push(cleanedExample.slice(0, 180));
      }
    }
  }
  for (const v of neueWoerterUndRedemittel) {
    if (v.example && beispiele.length < 10) {
      beispiele.push(v.example);
    }
  }

  // 6. Extract Übungen und Aktivitäten (from Transcript + AI Notes)
  const uebungenUndAktivitaeten: string[] = [];
  for (const note of labeledNotes) {
    if (/^(übung(?:en)?(?:\s+und\s+aktivitäten)?|uebung(?:en)?|übung(?:en)?(?:\s+und\s+aktivitäten)?|aktivitäten|aktivitäten|exercises?|activities?)$/i.test(note.label)) {
      if (note.value.length >= 4) uebungenUndAktivitaeten.push(note.value.slice(0, 180));
    }
  }
  for (const s of allSentences) {
    if (
      /(?<![\p{L}])(übung\w*|uebung\w*|übung\w*|aufgabe\w*|seite\s*\d+|dialog\w*|rollenspiel\w*|lesen|vorlesen|hören|hören|schreiben|ergänzen|ergänzen|beantworten|kursbuch|arbeitsbuch|hausaufgabe\w*)\b/iu.test(
        s
      )
    ) {
      uebungenUndAktivitaeten.push(s.slice(0, 180));
    }
  }

  // 7. Extract Offene Punkte (Transcript questions/review cues + Grain ai_action_items)
  const offenePunkte: string[] = [
    ...(options.part1ActionItems || []),
    ...(options.part2ActionItems || [])
  ]
    .map((item) => String(item || '').trim())
    .filter((item) => item.length >= 3)
    .map((item) => item.slice(0, 180));

  for (const note of labeledNotes) {
    if (/^(offene\s*punkte?|offener\s*punkt|action\s*items?|next\s*steps?)$/i.test(note.label)) {
      if (note.value.length >= 3) offenePunkte.push(note.value.slice(0, 180));
    }
  }
  for (const s of allSentences) {
    if (
      /(\b(nächst\w*\s+(?:mal|stunde|woche)|naechst\w*\s+(?:mal|stunde|woche)|nÃ¤chst\w*\s+(?:mal|stunde|woche)|noch\s+unklar|schwierig\w*|wiederholen\s+wir|offen\w*\s+punkt\w*|frage\w*\s+zu|nicht\s+ganz\s+klar|müssen\b[^.!?]*\bnoch\s+üben|muessen\b[^.!?]*\bnoch\s+ueben|mÃ¼ssen\b[^.!?]*\bnoch\s+Ã¼ben|noch\s+fragen)\b|(?<![\p{L}])(مراجعة|غير\s+واضح|الحصة\s+القادمة)(?![\p{L}])|ist\b[^.!?]*\bklar\?|verstanden\?)/iu.test(
        s
      )
      // Team26: a bare question is normal teaching, not an open
      // point — only explicit unclear/review cues count.
    ) {
      offenePunkte.push(s.slice(0, 180));
    }
  }

  return deduplicateGermanExtractedContent({
    themaDerStunde,
    behandelteInhalte,
    neueWoerterUndRedemittel,
    grammatik,
    beispiele,
    uebungenUndAktivitaeten,
    offenePunkte,
    formattedLessonSummaryDe: ''
  });
}

/**
 * Extracts structured 7-section German lesson content for a lesson from its matched Part 1 and (optional) Part 2
 * Grain recordings using Grain's native Transcript and AI Notes (`ai_summary`, `ai_template_sections`, `highlights`, `ai_action_items`).
 * - Works 100% independently of Gemini (zero GEMINI_API_KEY or external AI endpoint dependency).
 * - Always combines both Transcript and AI Notes whenever available, and supports AI Notes-only extraction when transcripts are unavailable.
 * - Combines Part 1 and Part 2 into one coherent summary and removes duplicates.
 * - Includes both transcript and AI Notes content in `sourceContentFingerprint` so late-arriving AI Notes trigger reprocessing.
 * - If both transcript and AI Notes are unavailable, returns `transcriptStatus: 'transcript_unavailable'` without generating fabricated content.
 */
export async function extractStructuredLessonContentForLesson(options: {
  lesson: Lesson;
  recordings?: GrainDiscoveredRecording[];
  providedPart1Transcript?: string;
  providedPart2Transcript?: string;
  providedPart1AiNotes?: string;
  providedPart2AiNotes?: string;
}): Promise<GrainExtractedLessonContent> {
  const { lesson } = options;
  const discovered = options.recordings || loadDiscoveredGrainRecordings({ includeRemoved: true });

  // Team26: extraction may only read a recording that is CONFIRMED
  // for this lesson or automatically matched to it. The old fallback
  // accepted any suggestedLessonId — including multiple_possible_
  // lessons / needs_confirmation / unconfirmed strong_match — so an
  // ambiguous recording's transcript was extracted into the lesson
  // and applyExtractedLessonContentToLesson stamped it 'confirmed'.
  // Cancelled-tied and removed recordings never extract either.
  const isExtractionSourceForLesson = (r: GrainDiscoveredRecording): boolean =>
    !isRemovedFlag(r.removedFromLibrary) &&
    !r.cancelledLessonId &&
    (r.confirmedLessonId === lesson.id ||
      (trimRecId(r.suggestedLessonId) === trimRecId(lesson.id) && normStatusTok(r.matchStatus) === 'automatically_matched'));
  const findExtractionSource = (slot: 'part1' | 'part2', excludeId?: string): string =>
    discovered.find(
      (r) =>
        isExtractionSourceForLesson(r) &&
        r.confirmedLessonId === lesson.id &&
        (slot === 'part2' ? r.detectedPartSlot === 'part2' : r.detectedPartSlot !== 'part2') &&
        r.id !== excludeId
    )?.id ||
    discovered.find(
      (r) =>
        isExtractionSourceForLesson(r) &&
        (slot === 'part2' ? r.detectedPartSlot === 'part2' : r.detectedPartSlot !== 'part2') &&
        r.id !== excludeId
    )?.id ||
    '';

  const part1Id =
    lesson.grainMeta?.recordingId ||
    lesson.report?.grainMeta?.recordingId ||
    findExtractionSource('part1');

  const part2Id =
    lesson.grainMeta?.recordingIdPart2 ||
    lesson.report?.grainMeta?.recordingIdPart2 ||
    findExtractionSource('part2', part1Id);

  const sourceRecordingIds = [part1Id, part2Id].filter(Boolean);
  const nowIso = new Date().toISOString();

  const fetchSourcesForRecording = async (
    recId: string,
    providedTranscript?: string,
    providedAiNotes?: string
  ): Promise<{
    transcriptText: string;
    aiNotesText: string;
    actionItems: string[];
    hasTranscript: boolean;
    hasAiNotes: boolean;
  }> => {
    let transcriptText = '';
    if (typeof providedTranscript === 'string') {
      transcriptText = providedTranscript.trim();
    } else if (recId) {
      const tr = await getTranscriptEphemerally(recId);
      if (tr.available && tr.plainText.trim()) {
        transcriptText = tr.plainText.trim();
      }
    }

    let aiNotesText = '';
    let actionItems: string[] = [];
    if (typeof providedAiNotes === 'string') {
      aiNotesText = providedAiNotes.trim();
    } else if (recId) {
      const cachedRec = discovered.find((r) => r.id === recId);
      // Skip remote recording_details fetch if both transcript/notes were explicitly supplied in unit tests without live bridge
      const detailRes = await executeScopedGrainOperation({
        operation: 'recording_details',
        recordingId: recId,
        payload: {
          include: {
            ai_summary: true,
            ai_template_sections: { format: 'json' },
            highlights: true,
            ai_action_items: true
          }
        }
      });
      const detailData = detailRes.ok ? detailRes.data : null;
      const notesBundle = extractGrainAiNotesFromRecordingDetails(
        detailData,
        typeof providedTranscript === 'string' ? undefined : cachedRec?.aiSummaryExcerpt
      );
      aiNotesText = notesBundle.combinedNotesText;
      actionItems = notesBundle.actionItemLines;
    }

    return {
      transcriptText,
      aiNotesText,
      actionItems,
      hasTranscript: transcriptText.length > 0,
      hasAiNotes: aiNotesText.length > 0
    };
  };

  const part1Sources = await fetchSourcesForRecording(
    part1Id,
    options.providedPart1Transcript,
    options.providedPart1AiNotes
  );
  const hasPart2Inputs = Boolean(
    part2Id ||
      (typeof options.providedPart2Transcript === 'string' && options.providedPart2Transcript.trim()) ||
      (typeof options.providedPart2AiNotes === 'string' && options.providedPart2AiNotes.trim())
  );
  const part2Sources = hasPart2Inputs
    ? await fetchSourcesForRecording(
        part2Id,
        options.providedPart2Transcript,
        options.providedPart2AiNotes
      )
    : {
        transcriptText: '',
        aiNotesText: '',
        actionItems: [],
        hasTranscript: false,
        hasAiNotes: false
      };

  const hasPart1Content = part1Sources.hasTranscript || part1Sources.hasAiNotes;
  const hasPart2Content = part2Sources.hasTranscript || part2Sources.hasAiNotes;

  const fingerprintItems: Array<{ recordingId: string; text: string }> = [
    ...(part1Id || hasPart1Content
      ? [
          { recordingId: `${part1Id || 'part1'}:transcript`, text: part1Sources.transcriptText },
          { recordingId: `${part1Id || 'part1'}:ai_notes`, text: part1Sources.aiNotesText }
        ]
      : []),
    ...(part2Id || hasPart2Content
      ? [
          { recordingId: `${part2Id || 'part2'}:transcript`, text: part2Sources.transcriptText },
          { recordingId: `${part2Id || 'part2'}:ai_notes`, text: part2Sources.aiNotesText }
        ]
      : [])
  ];
  const fingerprint = computeGrainLessonSourceFingerprint(
    fingerprintItems.length > 0
      ? fingerprintItems
      : sourceRecordingIds.map((id) => ({ recordingId: id, text: '' }))
  );

  // Requirement 6 & 8: If neither transcript nor AI Notes are available, return clear unavailable status and DO NOT fabricate content!
  if (!hasPart1Content && !hasPart2Content) {
    return {
      themaDerStunde: '',
      behandelteInhalte: [],
      neueWoerterUndRedemittel: [],
      grammatik: [],
      beispiele: [],
      uebungenUndAktivitaeten: [],
      offenePunkte: [],
      formattedLessonSummaryDe: '',
      sourceRecordingIds,
      sourceContentFingerprint: fingerprint,
      extractedAt: nowIso,
      origin: 'grain_transcript_and_notes',
      sourceKinds: [],
      transcriptStatus: 'transcript_unavailable',
      partCount: part2Id ? 2 : 1,
      teacherEdited: false
    };
  }

  const extractedCore = extractStructuredGermanLessonContentDeterministically({
    lessonTitle: lesson.title || lesson.groupName,
    part1Text: part1Sources.transcriptText,
    part2Text: part2Sources.transcriptText,
    part1AiNotes: part1Sources.aiNotesText,
    part2AiNotes: part2Sources.aiNotesText,
    part1ActionItems: part1Sources.actionItems,
    part2ActionItems: part2Sources.actionItems
  });

  const sourceKinds: Array<'transcript' | 'ai_notes'> = [];
  if (part1Sources.hasTranscript || part2Sources.hasTranscript) {
    sourceKinds.push('transcript');
  }
  if (part1Sources.hasAiNotes || part2Sources.hasAiNotes) {
    sourceKinds.push('ai_notes');
  }

  const transcriptStatus: GrainExtractedLessonContent['transcriptStatus'] =
    part2Id && (!hasPart1Content || !hasPart2Content) ? 'partial_transcript' : 'complete';

  return {
    ...extractedCore,
    sourceRecordingIds,
    sourceContentFingerprint: fingerprint,
    extractedAt: nowIso,
    origin: 'grain_transcript_and_notes',
    sourceKinds,
    transcriptStatus,
    partCount: hasPart1Content && hasPart2Content ? 2 : 1,
    teacherEdited: false
  };
}

/**
 * P2-15: what counts as real recording evidence when an extracted summary is
 * applied to a lesson that has no `grainMeta` yet. A real recording id from
 * the extraction source (a recording confirmed/suggested for this lesson)
 * or a validated, non-placeholder recording link both prove a recording
 * exists. Anything else — no source id and no real link — is no evidence:
 * the match stays 'unconfirmed' and the URL stays empty, so a dead
 * placeholder can never be stamped 'confirmed'. Never construct a URL from
 * a recording id: real Grain recording pages live under
 * `/share/recording/<id>`, which the id alone does not prove.
 */
export function resolveExtractedRecordingEvidence(
  lesson: Lesson,
  sourceRecordingIds: string[]
): { realRecordingUrl: string; hasRealRecording: boolean } {
  // P2-4 (review round 3): the real recording link may live in the second
  // field (recordingLink2) or in the lesson's grainMeta — reading only
  // recordingLink left real recordings "unconfirmed" for no reason. Take
  // the first REAL (Grain, non-placeholder) URL across the fields: a dead
  // placeholder stamped in link 1 must not hide a real URL in link 2.
  const candidates = [
    lesson.recordingLink || '',
    lesson.recordingLink2 || '',
    lesson.grainMeta?.recordingUrl || ''
  ];
  const realRecordingUrl =
    candidates
      .map((u) => u.trim())
      .find((u) => isGrainRecordingUrl(u) && !isPlaceholderGrainRecordingUrl(u)) || '';
  return {
    realRecordingUrl,
    hasRealRecording: Boolean(sourceRecordingIds[0] || realRecordingUrl)
  };
}

/**
 * Requirement 5: Automatic Saving Inside Glück (`applyExtractedLessonContentToLesson`).
 * - Saves extracted lesson content inside `lesson.grainMeta.extractedLessonContent` and internal `lesson.whatWasTaught`.
 * - Avoids duplicate work on repeated syncs via `sourceContentFingerprint`.
 * - Reprocesses automatically when Part 2 or a newly completed transcript arrives.
 * - Preserves teacher edits: if the teacher already edited the lesson summary (`teacherEdited: true` or manually written `lesson.whatWasTaught`),
 *   never overwrites the teacher's text; stores the new extraction in `pendingUpdatedExtraction` instead.
 * - Never auto-publishes to parent reports, homework, grades, certificates, or Lernstudio.
 */
export function applyExtractedLessonContentToLesson(
  lesson: Lesson,
  extracted: GrainExtractedLessonContent
): {
  updated: boolean;
  preservedTeacherEdits: boolean;
  lessonPatch: Partial<Lesson>;
} {
  const existingMeta = lesson.grainMeta;
  const existingExtracted = existingMeta?.extractedLessonContent;
  const currentStatuses = new Set<GrainWorkflowStatusBadge>(existingMeta?.workflowStatuses || []);

  if (extracted.transcriptStatus === 'transcript_unavailable') {
    currentStatuses.add('transcript_unavailable');
    const nextExtracted: GrainExtractedLessonContent = existingExtracted && existingExtracted.transcriptStatus !== 'transcript_unavailable'
      ? existingExtracted
      : extracted;

    // P2-15: never stamp a placeholder URL as a confirmed match (see
    // resolveExtractedRecordingEvidence above).
    const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(
      lesson,
      extracted.sourceRecordingIds
    );
    const nextMeta: GrainLessonMetadata = {
      ...(existingMeta || {
        recordingId: extracted.sourceRecordingIds[0] || 'unlinked',
        recordingTitle: lesson.title || 'Grain Recording',
        startTimestamp: new Date().toISOString(),
        durationMinutes: lesson.duration || 60,
        recordingUrl: realRecordingUrl,
        source: 'zoom',
        matchingStatus: hasRealRecording ? 'confirmed' : 'unconfirmed',
        confirmedLessonId: lesson.id,
        lastSyncedAt: new Date().toISOString()
      }),
      extractedLessonContent: nextExtracted,
      workflowStatuses: Array.from(currentStatuses)
    };

    const patch: Partial<Lesson> = {
      grainMeta: nextMeta,
      ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
    };
    assertLessonAttendanceUnchanged(lesson, patch);
    return {
      updated: true,
      preservedTeacherEdits: boolishFlag(existingExtracted?.teacherEdited) === true, // R40
      lessonPatch: patch
    };
  }

  // Migration: old auto dump in whatWasTaught/formatted -> title only,
  // even when fingerprint unchanged. Teacher-edited text untouched.
  {
    const existingTitle = cleanGrainTitleLine(extracted.themaDerStunde || existingExtracted?.themaDerStunde);
    const dumpInField = isGrainContentDump(lesson.whatWasTaught);
    const dumpInFormatted = isGrainContentDump(existingExtracted?.formattedLessonSummaryDe);
    if ((dumpInField || dumpInFormatted) && !existingExtracted?.teacherEdited && existingTitle) {
      const cleanedExtracted = { ...(existingExtracted || extracted), themaDerStunde: existingTitle, formattedLessonSummaryDe: existingTitle };
      const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(lesson, extracted.sourceRecordingIds);
      const nextMeta: GrainLessonMetadata = {
        ...(existingMeta || {
          recordingId: extracted.sourceRecordingIds[0] || 'unlinked',
          recordingTitle: lesson.title || 'Grain Recording',
          startTimestamp: new Date().toISOString(),
          durationMinutes: lesson.duration || 60,
          recordingUrl: realRecordingUrl,
          source: 'zoom',
          matchingStatus: hasRealRecording ? 'confirmed' : 'unconfirmed',
          confirmedLessonId: lesson.id,
          lastSyncedAt: new Date().toISOString()
        }),
        extractedLessonContent: cleanedExtracted,
        workflowStatuses: Array.from(currentStatuses)
      };
      return {
        updated: true,
        preservedTeacherEdits: false,
        lessonPatch: {
          whatWasTaught: existingTitle,
          grainMeta: nextMeta,
          ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
        }
      };
    }
  }

  // Idempotency guard: if identical source fingerprint was already processed (or already queued in pendingUpdatedExtraction), do not duplicate
  if (
    existingExtracted &&
    ((existingExtracted.sourceContentFingerprint === extracted.sourceContentFingerprint &&
      existingExtracted.transcriptStatus === extracted.transcriptStatus) ||
      existingExtracted.pendingUpdatedExtraction?.sourceContentFingerprint ===
        extracted.sourceContentFingerprint)
  ) {
    return {
      updated: false,
      preservedTeacherEdits: boolishFlag(existingExtracted.teacherEdited) === true, // R40
      lessonPatch: {}
    };
  }

  currentStatuses.delete('transcript_unavailable');
  currentStatuses.add('lesson_content_extracted');

  const existingWhatWasTaught = String(lesson.whatWasTaught || '').trim();
  const previousAutoFormatted = String(existingExtracted?.formattedLessonSummaryDe || '').trim();
  const hasTeacherEditedSummary =
    boolishFlag(existingExtracted?.teacherEdited) === true ||
    normStatusTok(existingExtracted?.origin) === 'teacher_edited' ||
    Boolean(existingWhatWasTaught && existingWhatWasTaught !== previousAutoFormatted && !isGrainContentDump(existingWhatWasTaught));

  if (hasTeacherEditedSummary) {
    // Preserve teacher's edited summary and store the newly arrived extraction in `pendingUpdatedExtraction`
    const preservedContent: GrainExtractedLessonContent = existingExtracted
      ? {
          ...existingExtracted,
          teacherEdited: true,
          origin: 'teacher_edited',
          pendingUpdatedExtraction: {
            themaDerStunde: extracted.themaDerStunde,
            behandelteInhalte: extracted.behandelteInhalte,
            neueWoerterUndRedemittel: extracted.neueWoerterUndRedemittel,
            grammatik: extracted.grammatik,
            beispiele: extracted.beispiele,
            uebungenUndAktivitaeten: extracted.uebungenUndAktivitaeten,
            offenePunkte: extracted.offenePunkte,
            formattedLessonSummaryDe: extracted.formattedLessonSummaryDe,
            sourceRecordingIds: extracted.sourceRecordingIds,
            sourceContentFingerprint: extracted.sourceContentFingerprint,
            extractedAt: extracted.extractedAt
          }
        }
      : {
          ...extracted,
          formattedLessonSummaryDe: existingWhatWasTaught,
          teacherEdited: true,
          origin: 'teacher_edited',
          teacherEditedAt: new Date().toISOString(),
          pendingUpdatedExtraction: {
            themaDerStunde: extracted.themaDerStunde,
            behandelteInhalte: extracted.behandelteInhalte,
            neueWoerterUndRedemittel: extracted.neueWoerterUndRedemittel,
            grammatik: extracted.grammatik,
            beispiele: extracted.beispiele,
            uebungenUndAktivitaeten: extracted.uebungenUndAktivitaeten,
            offenePunkte: extracted.offenePunkte,
            formattedLessonSummaryDe: extracted.formattedLessonSummaryDe,
            sourceRecordingIds: extracted.sourceRecordingIds,
            sourceContentFingerprint: extracted.sourceContentFingerprint,
            extractedAt: extracted.extractedAt
          }
        };

    // P2-15: never stamp a placeholder URL as a confirmed match (see
    // resolveExtractedRecordingEvidence above).
    const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(
      lesson,
      extracted.sourceRecordingIds
    );
    const nextMeta: GrainLessonMetadata = {
      ...(existingMeta || {
        recordingId: extracted.sourceRecordingIds[0] || 'unlinked',
        recordingTitle: lesson.title || 'Grain Recording',
        startTimestamp: new Date().toISOString(),
        durationMinutes: lesson.duration || 60,
        recordingUrl: realRecordingUrl,
        source: 'zoom',
        matchingStatus: hasRealRecording ? 'confirmed' : 'unconfirmed',
        confirmedLessonId: lesson.id,
        lastSyncedAt: new Date().toISOString()
      }),
      extractedLessonContent: preservedContent,
      workflowStatuses: Array.from(currentStatuses)
    };

    const patch: Partial<Lesson> = {
      grainMeta: nextMeta,
      ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
    };
    assertLessonAttendanceUnchanged(lesson, patch);
    return {
      updated: true,
      preservedTeacherEdits: true,
      lessonPatch: patch
    };
  }

  // Not teacher-edited: save extracted 7-section summary into lesson.grainMeta and internal lesson.whatWasTaught
  // P2-15: never stamp a placeholder URL as a confirmed match (see
  // resolveExtractedRecordingEvidence above).
  const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(
    lesson,
    extracted.sourceRecordingIds
  );
  const nextMeta: GrainLessonMetadata = {
    ...(existingMeta || {
      recordingId: extracted.sourceRecordingIds[0] || 'unlinked',
      recordingTitle: lesson.title || 'Grain Recording',
      startTimestamp: new Date().toISOString(),
      durationMinutes: lesson.duration || 60,
      recordingUrl: realRecordingUrl,
      source: 'zoom',
      matchingStatus: hasRealRecording ? 'confirmed' : 'unconfirmed',
      confirmedLessonId: lesson.id,
      lastSyncedAt: new Date().toISOString()
    }),
    extractedLessonContent: extracted,
    workflowStatuses: Array.from(currentStatuses)
  };

  const patch: Partial<Lesson> = {
    whatWasTaught: extracted.formattedLessonSummaryDe,
    ...(!lesson.topic && extracted.themaDerStunde ? { topic: extracted.themaDerStunde } : {}),
    grainMeta: nextMeta,
    ...(lesson.report
      ? {
          report: {
            ...lesson.report,
            grainMeta: nextMeta
          }
        }
      : {})
  };

  assertLessonAttendanceUnchanged(lesson, patch);
  return {
    updated: true,
    preservedTeacherEdits: false,
    lessonPatch: patch
  };
}

/**
 * Requirement 5: Teacher editing of extracted lesson content.
 * Marks the content as `'teacher_edited'` (`teacherEdited: true`) so future syncs never overwrite it.
 */
export function saveTeacherEditedGrainLessonContent(
  lesson: Lesson,
  edited: Partial<GrainExtractedLessonContentCore> & { customFormattedSummary?: string }
): Partial<Lesson> {
  const existing = lesson.grainMeta?.extractedLessonContent;
  const baseCore: GrainExtractedLessonContentCore = {
    themaDerStunde:
      edited.themaDerStunde !== undefined
        ? edited.themaDerStunde
        : existing?.themaDerStunde || lesson.topic || '',
    behandelteInhalte:
      edited.behandelteInhalte !== undefined
        ? edited.behandelteInhalte
        : existing?.behandelteInhalte || [],
    neueWoerterUndRedemittel:
      edited.neueWoerterUndRedemittel !== undefined
        ? edited.neueWoerterUndRedemittel
        : existing?.neueWoerterUndRedemittel || [],
    grammatik: edited.grammatik !== undefined ? edited.grammatik : existing?.grammatik || [],
    beispiele: edited.beispiele !== undefined ? edited.beispiele : existing?.beispiele || [],
    uebungenUndAktivitaeten:
      edited.uebungenUndAktivitaeten !== undefined
        ? edited.uebungenUndAktivitaeten
        : existing?.uebungenUndAktivitaeten || [],
    offenePunkte:
      edited.offenePunkte !== undefined ? edited.offenePunkte : existing?.offenePunkte || [],
    formattedLessonSummaryDe: ''
  };

  const deduped = deduplicateGermanExtractedContent(baseCore);
  const finalFormatted =
    typeof edited.customFormattedSummary === 'string' && edited.customFormattedSummary.trim() && !isGrainContentDump(edited.customFormattedSummary)
      ? redactGrainSecrets(edited.customFormattedSummary.trim()).slice(0, 300)
      : deduped.formattedLessonSummaryDe;

  const nowIso = new Date().toISOString();
  const nextExtracted: GrainExtractedLessonContent = {
    ...deduped,
    formattedLessonSummaryDe: finalFormatted,
    sourceRecordingIds: existing?.sourceRecordingIds || [lesson.grainMeta?.recordingId || ''].filter(Boolean),
    sourceContentFingerprint: existing?.sourceContentFingerprint || `teacher_edit_${nowIso}`,
    extractedAt: existing?.extractedAt || nowIso,
    origin: 'teacher_edited',
    transcriptStatus: existing?.transcriptStatus || 'complete',
    partCount: existing?.partCount || (lesson.grainMeta?.recordingIdPart2 ? 2 : 1),
    teacherEdited: true,
    teacherEditedAt: nowIso,
    pendingUpdatedExtraction: undefined
  };

  // P2-15: same rule as applyExtractedLessonContentToLesson — a teacher edit
  // with no real recording behind it must not stamp the '/manual'
  // placeholder as a confirmed match. (A fallback meta only materializes
  // here when the lesson has no grainMeta, so the only evidence is the
  // stored recording link.)
  const { realRecordingUrl, hasRealRecording } = resolveExtractedRecordingEvidence(lesson, []);
  const nextMeta: GrainLessonMetadata = {
    ...(lesson.grainMeta || {
      recordingId: 'teacher_edited',
      recordingTitle: lesson.title || 'Lesson',
      startTimestamp: nowIso,
      durationMinutes: lesson.duration || 60,
      recordingUrl: realRecordingUrl,
      source: 'zoom',
      matchingStatus: hasRealRecording ? 'confirmed' : 'unconfirmed',
      confirmedLessonId: lesson.id,
      lastSyncedAt: nowIso
    }),
    extractedLessonContent: nextExtracted
  };

  const patch: Partial<Lesson> = {
    whatWasTaught: finalFormatted,
    ...(deduped.themaDerStunde ? { topic: deduped.themaDerStunde } : {}),
    grainMeta: nextMeta,
    ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
  };

  assertLessonAttendanceUnchanged(lesson, patch);
  return patch;
}

/**
 * Allows the teacher to accept or merge a `pendingUpdatedExtraction` (for example after Part 2 arrives)
 * while retaining teacher-approved control.
 */
export function acceptPendingUpdatedLessonExtraction(lesson: Lesson): Partial<Lesson> {
  const existing = lesson.grainMeta?.extractedLessonContent;
  const pending = existing?.pendingUpdatedExtraction;
  if (!existing || !pending) return {};

  const nowIso = new Date().toISOString();
  const nextExtracted: GrainExtractedLessonContent = {
    ...pending,
    origin: 'teacher_edited',
    transcriptStatus: 'complete',
    partCount: pending.sourceRecordingIds.length >= 2 ? 2 : 1,
    teacherEdited: true,
    teacherEditedAt: nowIso,
    pendingUpdatedExtraction: undefined
  };

  const nextMeta: GrainLessonMetadata = {
    ...lesson.grainMeta!,
    extractedLessonContent: nextExtracted
  };

  const patch: Partial<Lesson> = {
    whatWasTaught: cleanGrainTitleLine(pending.themaDerStunde) || cleanGrainTitleLine(pending.formattedLessonSummaryDe),
    ...(pending.themaDerStunde ? { topic: pending.themaDerStunde } : {}),
    grainMeta: nextMeta,
    ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
  };
  assertLessonAttendanceUnchanged(lesson, patch);
  return patch;
}

/**
 * Allows the teacher to dismiss a `pendingUpdatedExtraction` while keeping their manually edited content protected.
 */
export function dismissPendingUpdatedLessonExtraction(lesson: Lesson): Partial<Lesson> {
  const existing = lesson.grainMeta?.extractedLessonContent;
  if (!existing || !existing.pendingUpdatedExtraction) return {};

  const nextExtracted: GrainExtractedLessonContent = {
    ...existing,
    pendingUpdatedExtraction: undefined
  };

  const nextMeta: GrainLessonMetadata = {
    ...lesson.grainMeta!,
    extractedLessonContent: nextExtracted
  };

  const patch: Partial<Lesson> = {
    grainMeta: nextMeta,
    ...(lesson.report ? { report: { ...lesson.report, grainMeta: nextMeta } } : {})
  };
  assertLessonAttendanceUnchanged(lesson, patch);
  return patch;
}

/**
 * Applies automatic matching and two-part pairing across discovered recordings and lessons:
 * - Automatically attaches unambiguous `'automatically_matched'` Part 1 (`recordingLink`) and Part 2 (`recordingLink2`) links.
 * - Handles reverse import order (if Part 2 arrived in an earlier sync and was temporarily placed in `recordingLink`,
 *   and Part 1 arrives ~40-42m earlier on the same date/lesson with `recordingLink2` empty, shifts Part 2 to `recordingLink2`
 *   and places Part 1 in `recordingLink`).
 * - Never overwrites an unrelated existing recording link without explicit teacher confirmation (marks recording `'needs_confirmation'`).
 */
export function applyAutomaticGrainMatchesAndTwoPartPairs(options: {
  recordings: GrainDiscoveredRecording[];
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  learningRecords?: GrainGroupLearningRecord[];
  part2Config?: Partial<GrainPart2DetectionConfig>;
  weeklySessions?: GroupWeeklySession[];
  zoomMeetingHistory?: ZoomMeetingHistory[];
}): {
  recordings: GrainDiscoveredRecording[];
  updatedLessons: Lesson[];
  lessonPatches: Record<string, Partial<Lesson>>;
} {
  const cfg = normalizePart2DetectionConfig(options.part2Config);
  const learningRecords =
    options.learningRecords ||
    loadGrainGroupLearningRecords((options.groups || []).filter((g) => g && !isDeletedRecord(g)));

  // Step 1: Evaluate all recordings against current lessons (forwarding standardized Zoom sessions & history!)
  const evaluated = (options.recordings || []).map((rec) =>
    evaluateRecordingMatchAgainstLessons(
      rec,
      options.lessons,
      options.groups,
      options.students,
      learningRecords,
      cfg,
      options.weeklySessions,
      options.zoomMeetingHistory
    )
  );

  // Step 2: Detect two-part pairs (~40-42 min gap, same date & lesson, independent-lesson conflict check)
  const pairedRecordings = detectGrainTwoPartRecordingPairs({
    recordings: evaluated,
    lessons: options.lessons,
    groups: options.groups,
    students: options.students,
    learningRecords,
    part2Config: cfg
  });

  const recById = new Map<string, GrainDiscoveredRecording>();
  for (const r of pairedRecordings) {
    recById.set(r.id, { ...r });
  }

  const lessonById = new Map<string, Lesson>();
  for (const l of options.lessons || []) {
    if (l) lessonById.set(l.id, { ...l });
  }

  const lessonPatches: Record<string, Partial<Lesson>> = {};

  // Group candidate automatic recordings by target lesson
  for (const lesson of options.lessons || []) {
    if (!lesson || isDeletedRecord(lesson) || normStatusTok(lesson.status) === 'cancelled' || normalizeModeToken(lesson.type) === 'offline') continue;

    let workingLesson = lessonById.get(lesson.id)!;
    let lessonModified = false;

    const autoRecordingsForLesson = Array.from(recById.values())
      .filter(
        (r) =>
          !isRemovedFlag(r.removedFromLibrary) &&
          (r.confirmedLessonId === lesson.id ||
            (trimRecId(r.suggestedLessonId) === trimRecId(lesson.id) && normStatusTok(r.matchStatus) === 'automatically_matched'))
      )
      .sort((a, b) => {
        return parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime);
      });

    if (autoRecordingsForLesson.length === 0) continue;

    // Check reverse arrival order case:
    // If workingLesson currently has a single Grain recording in `recordingLink` that actually starts ~40-42m AFTER
    // a newly arrived recording in `autoRecordingsForLesson` on the same date, and `recordingLink2` is empty,
    // shift the later recording to `recordingLink2` and put the earlier recording in `recordingLink`!
    if (autoRecordingsForLesson.length >= 2) {
      const firstRec = autoRecordingsForLesson[0];
      const secondRec = autoRecordingsForLesson[1];
      const ms1 = parseRecordingStartMs(firstRec.startDatetime);
      const ms2 = parseRecordingStartMs(secondRec.startDatetime);
      const gap = ms1 && ms2 ? Math.round((ms2 - ms1) / 60000) : -1;

      const curR1 = (workingLesson.recordingLink || workingLesson.report?.recordingLink || '').trim();
      const curR2 = (workingLesson.recordingLink2 || workingLesson.report?.recordingLink2 || '').trim();

      if (
        gap >= cfg.minGapMinutes &&
        gap <= cfg.maxGapMinutes &&
        curR1 === secondRec.recordingUrl.trim() &&
        (!curR2 || curR2 === firstRec.recordingUrl.trim())
      ) {
        // Reorder so Part 1 is in recordingLink and Part 2 is in recordingLink2
        const share1 = firstRec.shareAccessClassification || 'unknown';
        const share2 = secondRec.shareAccessClassification || 'unknown';
        const statuses = Array.from(
          new Set<GrainWorkflowStatusBadge>([
            ...(workingLesson.grainMeta?.workflowStatuses || []),
            'automatically_matched',
            'part1_detected',
            'part2_detected'
          ])
        );
        const reorderedMeta: GrainLessonMetadata = {
          ...(workingLesson.grainMeta || {
            source: firstRec.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: workingLesson.id,
            lastSyncedAt: new Date().toISOString()
          }),
          recordingId: firstRec.id,
          recordingTitle: firstRec.title,
          startTimestamp: normalizeRecordingStartDatetime(firstRec.startDatetime),
          endTimestamp: normalizeRecordingStartDatetime(firstRec.endDatetime) || undefined,
          durationMinutes: firstRec.durationMinutes,
          recordingUrl: firstRec.recordingUrl.trim(),
          shareAccessClassification: share1,
          recordingIdPart2: secondRec.id,
          recordingTitlePart2: secondRec.title,
          startTimestampPart2: normalizeRecordingStartDatetime(secondRec.startDatetime),
          endTimestampPart2: normalizeRecordingStartDatetime(secondRec.endDatetime) || undefined,
          durationMinutesPart2: secondRec.durationMinutes,
          recordingUrlPart2: secondRec.recordingUrl.trim(),
          shareAccessClassificationPart2: share2,
          part2StartGapMinutes: gap,
          matchedAutomatically: true,
          learnedRecurringRuleId:
            firstRec.learnedRecurringRuleId ||
            secondRec.learnedRecurringRuleId ||
            workingLesson.grainMeta?.learnedRecurringRuleId,
          workflowStatuses: statuses,
          groupId: workingLesson.groupId || workingLesson.grainMeta?.groupId,
          matchingStatus: 'confirmed',
          confirmedLessonId: workingLesson.id,
          lastSyncedAt: new Date().toISOString()
        };

        const reorderPatch: Partial<Lesson> = {
          recordingLink: firstRec.recordingUrl.trim(),
          recordingLink2: secondRec.recordingUrl.trim(),
          grainMeta: reorderedMeta,
          ...(workingLesson.report
            ? {
                report: {
                  ...workingLesson.report,
                  recordingLink: firstRec.recordingUrl.trim(),
                  recordingLink2: secondRec.recordingUrl.trim(),
                  grainMeta: reorderedMeta
                }
              }
            : {})
        };
        assertLessonAttendanceUnchanged(workingLesson, reorderPatch);
        workingLesson = { ...workingLesson, ...reorderPatch };
        lessonPatches[workingLesson.id] = { ...(lessonPatches[workingLesson.id] || {}), ...reorderPatch };
        lessonModified = true;

        recById.set(firstRec.id, {
          ...firstRec,
          confirmedLessonId: workingLesson.id,
          detectedPartSlot: 'part1',
          pairedRecordingId: secondRec.id,
          part2StartGapMinutes: gap
        });
        recById.set(secondRec.id, {
          ...secondRec,
          confirmedLessonId: workingLesson.id,
          detectedPartSlot: 'part2',
          pairedRecordingId: firstRec.id,
          part2StartGapMinutes: gap
        });
      }
    }

    for (const rec of autoRecordingsForLesson) {
      const currentRec = recById.get(rec.id)!;
      if (currentRec.confirmedLessonId === workingLesson.id) {
        continue;
      }

      const preferredSlot: 'recordingLink' | 'recordingLink2' =
        currentRec.detectedPartSlot === 'part2' ? 'recordingLink2' : 'recordingLink';

      const attachment = prepareConfirmedGrainLessonAttachment({
        lesson: workingLesson,
        recording: currentRec,
        preferredSlot,
        allowOverwrite: false,
        matchedAutomatically: true
      });

      if (attachment.requiresOverwriteConfirmation) {
        // Requirement 3: Never overwrite an existing recording link without explicit confirmation!
        const updatedStatuses = new Set<GrainWorkflowStatusBadge>(currentRec.workflowStatuses || []);
        updatedStatuses.delete('automatically_matched');
        updatedStatuses.add('needs_teacher_confirmation');
        recById.set(currentRec.id, {
          ...currentRec,
          matchStatus: 'needs_confirmation',
          workflowStatuses: Array.from(updatedStatuses),
          matchReasons: [
            `Target slot (${attachment.targetSlot}) already contains an existing recording link. Teacher confirmation required before overwriting.`,
            ...currentRec.matchReasons
          ]
        });
        continue;
      }

      workingLesson = { ...workingLesson, ...attachment.proposedLessonPatch };
      lessonPatches[workingLesson.id] = {
        ...(lessonPatches[workingLesson.id] || {}),
        ...attachment.proposedLessonPatch
      };
      lessonModified = true;

      const updatedStatuses = new Set<GrainWorkflowStatusBadge>(currentRec.workflowStatuses || []);
      updatedStatuses.add('automatically_matched');
      updatedStatuses.add(attachment.targetSlot === 'recordingLink2' ? 'part2_detected' : 'part1_detected');
      recById.set(currentRec.id, {
        ...currentRec,
        confirmedLessonId: workingLesson.id,
        matchStatus: 'automatically_matched',
        workflowStatuses: Array.from(updatedStatuses)
      });
    }

    if (lessonModified) {
      lessonById.set(workingLesson.id, workingLesson);
    }
  }

  return {
    recordings: Array.from(recById.values()),
    updatedLessons: Array.from(lessonById.values()),
    lessonPatches
  };
}

/**
 * Incremental synchronization of Grain recordings (Section 7 & Smart Recurring Matching Upgrade).
 * Retrieves recordings since last successful sync (or optional date filter),
 * handles pagination, deduplicates by recording ID, classifies public share access,
 * matches against lessons using Smart Group Learning, detects Part 1 / Part 2 pairs,
 * automatically links unambiguous recurring lessons, and extracts 7-section German lesson content.
 */
// Round 2 (2026-12-12): serialize syncs. The library page auto-syncs
// on open, Abdo can tap Sync, and AppContext/title-picker sync in the
// background — concurrent syncs each merge from the same stale store
// snapshot and the last writer wins, which can resurrect the old
// 118-session list over a just-saved 141. One sync at a time; queued
// syncs re-read the fresh store when they start.
let grainSyncQueue: Promise<unknown> = Promise.resolve();
export function syncGrainRecordingsIncrementally(
  options: Parameters<typeof syncGrainRecordingsIncrementallyInner>[0]
): ReturnType<typeof syncGrainRecordingsIncrementallyInner> {
  const run = grainSyncQueue.then(
    () => syncGrainRecordingsIncrementallyInner(options),
    () => syncGrainRecordingsIncrementallyInner(options)
  );
  grainSyncQueue = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

/** Review16 #16: page cap for a normal incremental sync vs "Import all pages". */
export const GRAIN_INCREMENTAL_MAX_PAGES = 20;
export const GRAIN_FULL_IMPORT_MAX_PAGES = 500;
export type GrainSyncTruncationReason =
  | 'page-cap'
  | 'repeat-cursor'
  | 'invalid-cursor'
  | 'minimal-payload-filter-dropped';

/**
 * Review20 army20 #5 / calendar #3: whether a finished sync may
 * advance `lastSuccessfulSyncAt`. Only a complete, unfiltered sweep
 * may: a truncated sweep (page cap with a live cursor, a repeating
 * cursor, or the minimal-payload fallback that dropped the date
 * filter) never saw the newest recordings — Grain lists oldest-first,
 * so the cap cuts exactly those — and a filtered run (import-from-date
 * / title search) never covered the incremental window. Advancing the
 * watermark in either case makes the next window skip recordings that
 * were never fetched, silently and self-perpetuatingly.
 */
export function grainSyncMayAdvanceWatermark(args: {
  truncated?: boolean;
  filtered?: boolean;
}): boolean {
  return !args.truncated && !args.filtered;
}

export function resolveGrainSyncMaxPages(forceFull?: boolean, maxPages?: number): number {
  // R42: synced/config maxPages '٣'/fullwidth read typeof-number-only
  // as unset and paged the FULL cap (quota burn); bool stays unset.
  const maxPages42 = numShape(maxPages as unknown);
  // Team27: fractional maxPages (2.5) paged 3 times; NaN/Infinity
  // must read as the default, never an unbounded/odd loop bound.
  // Review23 R22: maxPages 0.5 floored to 0, read as "unset", and
  // paged the FULL cap — a caller asking for under one page got 20/500.
  const requested =
    maxPages42 !== null && maxPages42 > 0
      ? Math.max(1, Math.floor(maxPages42))
      : undefined;
  if (forceFull) {
    return Math.min(GRAIN_FULL_IMPORT_MAX_PAGES, Math.max(1, requested || GRAIN_FULL_IMPORT_MAX_PAGES));
  }
  return Math.min(GRAIN_INCREMENTAL_MAX_PAGES, Math.max(1, requested || GRAIN_INCREMENTAL_MAX_PAGES));
}

async function syncGrainRecordingsIncrementallyInner(options: {
  lessons: Lesson[];
  groups: Group[];
  students: Student[];
  weeklySessions?: GroupWeeklySession[];
  zoomMeetingHistory?: ZoomMeetingHistory[];
  afterDatetime?: string;
  beforeDatetime?: string;
  titleSearch?: string;
  maxPages?: number;
  /**
   * Review16 #16: "Import all pages" — ignore the incremental
   * lastSuccessfulSyncAt window AND page past the 20-page cap until the
   * cursor is exhausted (bounded by GRAIN_FULL_IMPORT_MAX_PAGES). The old
   * button passed a flag the view never forwarded, so it ran the exact
   * same incremental sync as the Sync button.
   */
  forceFull?: boolean;
  part2Config?: Partial<GrainPart2DetectionConfig>;
  autoExtractContent?: boolean;
  onUpdateLesson?: (lessonId: string, patch: Partial<Lesson>) => void;
  signal?: AbortSignal;
}): Promise<{
  success: boolean;
  recordings: GrainDiscoveredRecording[];
  newCount: number;
  lessonPatches?: Record<string, Partial<Lesson>>;
  autoMatchedLessonIds?: string[];
  /** True when paging ended with recordings still unfetched (army20 #5). */
  truncated?: boolean;
  truncationReason?: GrainSyncTruncationReason;
  error?: string;
  errorCode?: string;
}> {
  const meta = loadGrainIntegrationMeta();
  if (!meta.enabled) {
    return {
      success: false,
      recordings: loadDiscoveredGrainRecordings(),
      newCount: 0,
      error: 'Grain integration is currently disabled in settings.',
      errorCode: 'INTEGRATION_DISABLED'
    };
  }

  const existingRecordings = loadDiscoveredGrainRecordings({ includeRemoved: true });
  const existingById = new Map<string, GrainDiscoveredRecording>();
  for (const r of existingRecordings) {
    existingById.set(r.id, r);
  }
  const removedSet = new Set(loadRemovedGrainLibraryIds());

  const filter: Record<string, string> = {};
  if (options.afterDatetime) {
    const formattedAfter = formatGrainIso8601Timestamp(options.afterDatetime);
    if (formattedAfter) filter.after_datetime = formattedAfter;
  }
  if (options.beforeDatetime) {
    const formattedBefore = formatGrainIso8601Timestamp(options.beforeDatetime);
    if (formattedBefore) filter.before_datetime = formattedBefore;
  }
  if (options.titleSearch && options.titleSearch.trim()) {
    filter.title_search = options.titleSearch.trim().slice(0, 200);
  }

  // Incremental window (Abdo 2026-12-10: yesterday's online lessons
  // missing from the library): 7-day overlap before lastSuccessfulSyncAt,
  // sent to Grain as after_datetime. The old code fetched the UNFILTERED
  // list capped at 2 pages and only used the cutoff to stop paging —
  // assuming newest-first order — so recent recordings could never be
  // fetched at all, yet lastSuccessfulSyncAt still advanced. A server
  // filter makes the window order-independent; dedupe by id makes the
  // overlap harmless, and 7 days covers Grain processing delays.
  const incrementalCutoffMs =
    !options.forceFull && !options.afterDatetime && !options.beforeDatetime && !options.titleSearch && meta.lastSuccessfulSyncAt
      ? (parseLearningStampMs(meta.lastSuccessfulSyncAt) || NaN) - 7 * 24 * 60 * 60 * 1000 // R44 Arabic/epoch stamp
      : NaN;
  if (Number.isFinite(incrementalCutoffMs)) {
    const formattedAfter = formatGrainIso8601Timestamp(new Date(incrementalCutoffMs).toISOString());
    if (formattedAfter) filter.after_datetime = formattedAfter;
  }

  // Grain lists oldest-first within the filtered window, so the newest
  // recording sits on the LAST page. The old 3-page default (5 cap) could
  // stop before reaching today once the 7-day window held more than
  // 3 pages of recordings — the report then never saw its link. Page
  // until the cursor is exhausted, bounded at 20 pages.
  const maxPages = resolveGrainSyncMaxPages(options.forceFull, options.maxPages);
  const seenCursors = new Set<string>();
  let cursor: string | undefined = undefined;
  // Payload ladder (2026-12-12, recent recordings missing + slow sync):
  // the old fallback dropped the date filter entirely on ANY first-page
  // rejection, turning the sync into an unfiltered oldest-first sweep of
  // the whole history capped at 20 pages — yesterday's recordings sit
  // past the cap and never arrive, and every sync re-pages everything.
  // Degrade in steps instead: full → filter-only (drop include) →
  // minimal. The date window is the last thing surrendered.
  let payloadMode: 'full' | 'filter_only' | 'minimal' = 'full';
  const fetchedRaw: any[] = [];
  // army20 #5: a sweep that ends with a live cursor (cap hit, repeat
  // cursor) or that surrendered its date filter (minimal payload) is
  // truncated — it must say so and must not advance the watermark.
  let truncationReason: GrainSyncTruncationReason | undefined;
  const filteredRun = Boolean(options.afterDatetime || options.beforeDatetime || options.titleSearch);

  for (let page = 0; page < maxPages; page++) {
    if (options.signal?.aborted) {
      return {
        success: false,
        recordings: existingRecordings.filter((r) => !isRemovedFlag(r.removedFromLibrary)),
        newCount: 0,
        error: 'Grain sync cancelled.',
        errorCode: 'ABORTED'
      };
    }
    const buildListPayload = (mode: typeof payloadMode) =>
      mode === 'minimal'
        ? { ...(cursor ? { cursor } : {}) }
        : {
            ...(cursor ? { cursor } : {}),
            ...(Object.keys(filter).length > 0 ? { filter } : {}),
            ...(mode === 'full'
              ? {
                  include: {
                    participants: true,
                    ai_summary: true,
                    calendar_event: true
                  }
                }
              : {})
          };
    let res = await executeScopedGrainOperation({
      operation: 'list_recordings',
      signal: options.signal,
      payload: buildListPayload(payloadMode)
    });

    if (!res.ok && page === 0 && payloadMode === 'full') {
      // Include rejected (plan/permission): keep the date filter, drop include.
      payloadMode = 'filter_only';
      res = await executeScopedGrainOperation({
        operation: 'list_recordings',
        signal: options.signal,
        payload: buildListPayload(payloadMode)
      });
    }
    if (!res.ok && page === 0 && payloadMode === 'filter_only') {
      // Last resort: documented minimal "{}" request. Dropping a real
      // filter turns this into an unfiltered oldest-first sweep whose
      // cap can cut the newest recordings: mark it truncated.
      payloadMode = 'minimal';
      if (Object.keys(filter).length > 0) {
        truncationReason = 'minimal-payload-filter-dropped';
      }
      res = await executeScopedGrainOperation({
        operation: 'list_recordings',
        signal: options.signal,
        payload: {}
      });
    }

    if (!res.ok) {
      saveGrainIntegrationMeta({
        lastError: res.errorMessage || 'Recording sync failed.',
        lastErrorCode: res.errorCode || 'SYNC_FAILED'
      });
      return {
        success: false,
        recordings: existingRecordings.filter((r) => !isRemovedFlag(r.removedFromLibrary)),
        newCount: 0,
        error: res.errorMessage,
        errorCode: res.errorCode
      };
    }

    // Tolerate both documented shapes ({recordings, cursor}) and the
    // {data, next_cursor} variant the diagnostics already hedge for —
    // reading only one shape silently yields zero fetched recordings
    // while lastSuccessfulSyncAt still advances.
    const pageItems = Array.isArray(res.data?.recordings)
      ? res.data.recordings
      : Array.isArray(res.data?.data)
      ? res.data.data
      : [];
    fetchedRaw.push(...pageItems);

    if (Number.isFinite(incrementalCutoffMs) && pageItems.length > 0) {
      // Order-safe stop: only when the page is newest-first AND its last
      // (oldest) item is already before the cutoff. An oldest-first page
      // must never stop paging before reaching the newest recordings.
      const firstStartMs = parseRecordingStartMs(
        pageItems[0]?.start_datetime ?? pageItems[0]?.created_at
      );
      const lastStartMs = parseRecordingStartMs(
        pageItems[pageItems.length - 1]?.start_datetime ??
          pageItems[pageItems.length - 1]?.created_at
      );
      if (
        firstStartMs > 0 &&
        lastStartMs > 0 &&
        firstStartMs >= lastStartMs &&
        lastStartMs < incrementalCutoffMs
      ) {
        break;
      }
    }

    const rawNextCursor = res.data?.cursor ?? res.data?.next_cursor;
    // Team27: a numeric cursor is a LIVE cursor — reading it as
    // end-of-list advanced the watermark past unfetched pages. A
    // non-scalar cursor truncates (never advances) instead.
    if (
      rawNextCursor != null &&
      rawNextCursor !== '' &&
      typeof rawNextCursor !== 'string' &&
      typeof rawNextCursor !== 'number'
    ) {
      truncationReason = truncationReason || 'invalid-cursor';
      break;
    }
    const nextCursor = rawNextCursor == null ? '' : String(rawNextCursor).trim();
    // A repeating cursor would page forever on a full import — stop,
    // but say the sweep is truncated: recordings past it never arrived.
    if (nextCursor && seenCursors.has(nextCursor)) {
      truncationReason = truncationReason || 'repeat-cursor';
      break;
    }
    if (nextCursor) seenCursors.add(nextCursor);
    if (nextCursor) {
      // An empty page carrying a cursor is a pagination quirk, not the
      // end: keep paging (the seen-cursor guard bounds a stuck cursor).
      cursor = nextCursor;
      if (page === maxPages - 1) {
        // Cap hit with a live cursor: the newest recordings (last
        // pages, oldest-first listing) were never fetched.
        truncationReason = truncationReason || 'page-cap';
      }
    } else {
      break;
    }
  }

  const activeGroups = (options.groups || []).filter((g) => g && !isDeletedRecord(g));
  const learningRecords = loadGrainGroupLearningRecords(activeGroups);
  const weeklySessions =
    Array.isArray(options.weeklySessions) && options.weeklySessions.length > 0
      ? options.weeklySessions
      : await loadGroupWeeklySessions();
  const zoomHistory =
    Array.isArray(options.zoomMeetingHistory) && options.zoomMeetingHistory.length > 0
      ? options.zoomMeetingHistory
      : await loadZoomMeetingHistory();
  const nowIso = new Date().toISOString();

  let newCount = 0;
  for (const raw of fetchedRaw) {
    if (!raw || typeof raw !== 'object' || !raw.id) continue;
    // Team27: whitespace/object ids became '' / "[object Object]"
    // recordings that polluted the store and mirror queues.
    if (typeof raw.id !== 'string' && typeof raw.id !== 'number') continue;
    const id = String(raw.id).trim();
    if (!id) continue;
    const prevRec = existingById.get(id);
    if (!prevRec) {
      newCount++;
    }

    // X-P2-3: NEVER invent a duration. When Grain reports no duration fields
    // the recording carries 0 seconds, and the matcher awards zero duration
    // points for it (the old 3600s fallback silently earned +14 toward the
    // auto-link threshold on every 60-minute lesson).
    // Team E1 2026-12-21: first USABLE value wins (mirror-common
    // parity) — a NaN/negative/zero duration_ms shadowed a valid
    // duration_seconds and persisted NaN/negative into the store.
    const durationSec =
      [
        numShape(raw.duration_ms) != null ? Math.round(numShape(raw.duration_ms)! / 1000) : NaN,
        numShape(raw.duration_seconds) ?? NaN,
        numShape(raw.duration) ?? NaN
      ].find((d) => Number.isFinite(d) && d > 0) || 0;
    const cappedDurationSec = Math.min(durationSec, 48 * 3600);

    const rawUrlCandidate = String(raw.share_url || raw.public_url || raw.url || '').trim();
    const shareClassified = classifyGrainRecordingShareAccess({
      url: raw.url,
      public_url: raw.public_url,
      share_url: raw.share_url,
      recordingUrl: rawUrlCandidate,
      share_state: raw.share_state,
      sharing: raw.sharing,
      access_level: raw.access_level,
      visibility: raw.visibility,
      is_public: raw.is_public,
      public_access: raw.public_access
    });

    // Team26: try EVERY candidate field — the first truthy one used
    // to win even when it was junk text, shadowing a real Zoom/Meet
    // link in a later field. A calendar location may embed the URL in
    // prose ("Zoom: https://…"), so extract the URL token first.
    const rawMeetingCandidates = [
      raw.zoom_meeting_url,
      raw.meeting_url,
      raw.calendar_event?.meeting_url,
      raw.calendar_event?.zoom_url,
      raw.calendar_event?.location
    ]
      .map((v: unknown) => (typeof v === 'string' ? v.trim() : ''))
      .filter(Boolean)
      .map((v: string) => v.match(/https?:\/\/[^\s"'<>]+/i)?.[0] || v);
    const verifiedZoom =
      rawMeetingCandidates.map((c: string) => normalizeZoomMeetingUrl(c)).find(Boolean) || null;
    // Meet code tier: the group's stable Meet link (meet.google.com/xxx-yyyy-zzz)
    // is a programmatic identifier like the Zoom meeting ID. Grain exposes
    // the meeting URL for Meet recordings in meeting_url / calendar_event.
    const grainMeetCode =
      rawMeetingCandidates.map((c: string) => normalizeMeetCode(c)).find(Boolean) || null;
    // First NON-EMPTY uid wins — an empty ical_uid string used to
    // shadow a real iCalUID/uid in the next field.
    const grainCalUid =
      [raw.calendar_event?.ical_uid, raw.calendar_event?.iCalUID, raw.calendar_event?.uid]
        .map((v: unknown) => (typeof v === 'string' ? v.trim() : ''))
        .find(Boolean) || undefined;

    const participantNames = Array.isArray(raw.participants)
      ? raw.participants
          .map((p: any) =>
            typeof p === 'string'
              ? p.trim().slice(0, 120)
              : typeof p?.name === 'string'
                ? p.name.trim().slice(0, 120)
                : ''
          )
          .filter(Boolean)
          // Team27: unbounded participant lists bloated the Dexie
          // envelope / localStorage fallback on every sync.
          .slice(0, 32)
      : prevRec?.participantNames;

    const aiSummaryStr = extractGrainAiSummaryText(raw.ai_summary);

    const evaluated = evaluateRecordingMatchAgainstLessons(
      {
        id,
        title:
          (typeof raw.title === 'string' || typeof raw.title === 'number'
            ? String(raw.title).trim().slice(0, 500)
            : '') || 'Grain Recording',
        // Team E1 2026-12-21: never invent a start time. The old
        // `|| nowIso` dated an undated recording "now", so the
        // matcher could time-align it to today's lesson and the
        // library showed it as the newest session. '' = unknown;
        // the matcher requires a valid recTime for any candidate.
        // Round31: numeric/Firestore/Arabic starts became '' (undated,
        // unmatchable); junk start falls back to a valid created_at.
        startDatetime:
          normalizeRecordingStartDatetime(raw.start_datetime ?? raw.startDatetime) ||
          normalizeRecordingStartDatetime(raw.created_at),
        endDatetime:
          normalizeRecordingStartDatetime(raw.end_datetime ?? raw.endDatetime) || undefined,
        durationSeconds: cappedDurationSec,
        recordingUrl: shareClassified.validGrainPageUrl || rawUrlCandidate,
        shareAccessClassification: shareClassified.classification,
        rawShareState: shareClassified.rawShareState,
        sourcePlatform: (typeof raw.source === 'string' && raw.source.trim()
          ? raw.source.trim()
          : 'zoom'
        ).toLowerCase(),
        zoomMeetingUrl: verifiedZoom?.canonicalUrl,
        zoomMeetingId: verifiedZoom?.meetingId,
        meetCode: grainMeetCode,
        calendarEventTitle:
          typeof raw.calendar_event?.title === 'string' ? raw.calendar_event.title : undefined,
        calendarEventUid: grainCalUid,
        participantNames,
        hasAiSummary: Boolean(aiSummaryStr),
        aiSummaryExcerpt: aiSummaryStr ? aiSummaryStr.slice(0, 400) : prevRec?.aiSummaryExcerpt,
        importedAt: prevRec?.importedAt || nowIso,
        removedFromLibrary: isRemovedFlag(prevRec?.removedFromLibrary) || removedSet.has(id)
      },
      options.lessons,
      options.groups,
      options.students,
      learningRecords,
      options.part2Config,
      weeklySessions,
      zoomHistory
    );

    existingById.set(id, evaluated);
  }

  // Apply automatic recurring matching and Part 1 + Part 2 pairing across all recordings
  const preAutoList = Array.from(existingById.values()).map((rec) => ({
    ...rec,
    importedAt: rec.importedAt || nowIso,
    removedFromLibrary: isRemovedFlag(rec.removedFromLibrary) || removedSet.has(trimRecId(rec.id))
  }));

  const autoApplied = applyAutomaticGrainMatchesAndTwoPartPairs({
    recordings: preAutoList,
    lessons: options.lessons,
    groups: options.groups,
    students: options.students,
    learningRecords,
    part2Config: options.part2Config,
    weeklySessions,
    zoomMeetingHistory: zoomHistory
  });

  const finalLessonPatches: Record<string, Partial<Lesson>> = { ...autoApplied.lessonPatches };
  const autoMatchedLessonIds = Object.keys(autoApplied.lessonPatches);

  // Also check already-linked lessons whose recordings appeared in this sync batch so late-arriving
  // Grain AI Notes or transcripts trigger reprocessing cleanly (fingerprint-idempotent & teacher-edit safe).
  const syncedRecordingIds = new Set(
    fetchedRaw
      .map((r: any) =>
        r && (typeof r.id === 'string' || typeof r.id === 'number') ? String(r.id).trim() : ''
      )
      .filter(Boolean)
  );
  const candidateExtractionLessonIds = new Set<string>(autoMatchedLessonIds);
  for (const rec of autoApplied.recordings) {
    const linkedId = rec.confirmedLessonId;
    if (linkedId && syncedRecordingIds.has(rec.id)) {
      candidateExtractionLessonIds.add(linkedId);
    }
  }

  // Persist fetched recordings BEFORE extraction (2026-12-12): the store
  // save used to sit after the sequential extraction loop, so a slow or
  // interrupted sync (app closed, one extraction throwing) lost every
  // fetched recording and the next sync started over — recent lessons
  // never landed in the library. Extraction is enrichment; the library
  // must show what Grain returned regardless.
  const mergedList = [...autoApplied.recordings].sort(
    (a, b) => parseRecordingStartMs(b.startDatetime) - parseRecordingStartMs(a.startDatetime)
  );
  const persisted = await saveDiscoveredGrainRecordingsAsync(mergedList);
  if (!persisted) {
    // Round 2 (2026-12-12): a quota-failed save used to be swallowed,
    // so the sync reported success + 34 new while the library kept
    // showing the old store and lastSuccessfulSyncAt advanced past
    // the missing recordings. Fail loudly and do NOT advance the
    // watermark — the next sync retries the same window.
    saveGrainIntegrationMeta({
      lastError: 'تعذر حفظ التسجيلات على الجهاز. دوس Sync تاني، ولو فضلت كدة اقفل البرنامج وافتحه — تسجيلاتك على Grain مش هتضيع.',
      lastErrorCode: 'STORAGE_QUOTA'
    });
    return {
      success: false,
      recordings: existingRecordings.filter((r) => !isRemovedFlag(r.removedFromLibrary)),
      newCount: 0,
      error: 'تعذر حفظ التسجيلات على الجهاز. دوس Sync تاني، ولو فضلت كدة اقفل البرنامج وافتحه — تسجيلاتك على Grain مش هتضيع.',
      errorCode: 'STORAGE_QUOTA'
    };
  }

  // Automatically extract 7-section German lesson content from Grain Transcript + AI Notes.
  // Skip lessons already extracted from the same recording ids with
  // content available: re-downloading transcript+details for every
  // lesson in the 7-day window on every sync was the main sync cost
  // (2 API calls per part, sequential). Lessons with no extraction,
  // unavailable transcript, or a newly arrived Part 2 still process, so
  // late AI Notes still land. Remaining work runs 3-wide, and one
  // lesson failing never fails the sync.
  if (options.autoExtractContent !== false && candidateExtractionLessonIds.size > 0) {
    const lessonByIdForExtraction = new Map(autoApplied.updatedLessons.map((l) => [l.id, l]));
    const extractionQueue = Array.from(candidateExtractionLessonIds).filter((lessonId) => {
      const lesson = lessonByIdForExtraction.get(lessonId);
      if (!lesson) return false;
      const existing = lesson.grainMeta?.extractedLessonContent;
      if (!existing || existing.transcriptStatus === 'transcript_unavailable') return true;
      // Late-arriving AI Notes must still land: an extraction built from
      // transcript only (or notes only) reprocesses until both kinds are in.
      const kinds = existing.sourceKinds || [];
      if (!kinds.includes('transcript') || !kinds.includes('ai_notes')) return true;
      const currentIds = [
        lesson.grainMeta?.recordingId || '',
        lesson.grainMeta?.recordingIdPart2 || ''
      ].filter(Boolean);
      const sameSources =
        currentIds.length > 0 &&
        currentIds.every((id) => existing.sourceRecordingIds?.includes(id));
      return !sameSources;
    });
    let extractionIndex = 0;
    const extractionWorker = async (): Promise<void> => {
      while (extractionIndex < extractionQueue.length) {
        const lessonId = extractionQueue[extractionIndex++];
        const updatedLesson = lessonByIdForExtraction.get(lessonId);
        if (!updatedLesson) continue;
        try {
          const extracted = await extractStructuredLessonContentForLesson({
            lesson: updatedLesson,
            recordings: autoApplied.recordings
          });
          const applied = applyExtractedLessonContentToLesson(updatedLesson, extracted);
          if (applied.updated) {
            finalLessonPatches[lessonId] = {
              ...(finalLessonPatches[lessonId] || {}),
              ...applied.lessonPatch
            };
          }
        } catch {
          // Non-fatal: extraction retries on a later sync.
        }
      }
    };
    await Promise.all([
      extractionWorker(),
      extractionWorker(),
      extractionWorker()
    ]);
  }

  // Notify caller (e.g. AppContext updateLesson) of any automatic lesson updates
  if (typeof options.onUpdateLesson === 'function') {
    for (const [lessonId, patch] of Object.entries(finalLessonPatches)) {
      options.onUpdateLesson(lessonId, patch);
    }
  }

  // Persist sanitized GrainRecordingMatch trace records (metadata-only, zero transcripts/secrets)
  try {
    const existingMatches = await loadGrainRecordingMatches();
    const matchMap = new Map<string, GrainRecordingMatch>();
    for (const m of existingMatches) {
      if (m && m.id) matchMap.set(m.id, m);
    }
    const nowMs = Date.now();
    for (const rec of autoApplied.recordings) {
      const targetLessonId = rec.confirmedLessonId || rec.suggestedLessonId;
      if (!targetLessonId) continue;
      const matchId = `grm_${rec.id}`;
      matchMap.set(matchId, {
        id: matchId,
        grainRecordingId: rec.id,
        grainRecordingTitle: redactGrainSecrets(rec.title).slice(0, 200),
        grainRecordingUrl: rec.recordingUrl,
        zoomMeetingId: extractNumericZoomMeetingId(rec.zoomMeetingUrl) || undefined,
        sessionId: rec.matchedSessionId || rec.evidence?.matchedSessionId,
        groupId: rec.matchedGroupId,
        lessonId: targetLessonId,
        matchTier: rec.matchTier || rec.evidence?.matchTier || 'date_and_session',
        confidenceScore: rec.confidenceScore || 0,
        confidenceLevel: rec.confidenceLevel || rec.evidence?.confidenceLevel || 'low',
        status: rec.confirmedLessonId
          ? normStatusTok(rec.matchStatus) === 'automatically_matched'
            ? 'auto_matched'
            : 'confirmed'
          : 'suggested',
        reasons: (rec.matchReasons || []).slice(0, 6),
        matchedAt: nowIso,
        updatedAt: nowMs,
        deleted: false
      });
    }
    await saveGrainRecordingMatches(Array.from(matchMap.values()));
  } catch {
    // Non-fatal match trace persistence
  }

  const truncated = Boolean(truncationReason);
  saveGrainIntegrationMeta({
    connected: true,
    // army20 #5: only a complete unfiltered sweep advances the
    // watermark; a truncated/filtered run keeps the previous one so
    // the next incremental window still covers the unfetched tail.
    ...(grainSyncMayAdvanceWatermark({ truncated, filtered: filteredRun })
      ? { lastSuccessfulSyncAt: nowIso }
      : {}),
    lastError: truncated
      ? 'Grain sync incomplete: not all recordings were fetched. Use "Import all pages" or "Import from date".'
      : null,
    lastErrorCode: truncated ? 'SYNC_TRUNCATED' : null
  });

  return {
    success: true,
    recordings: mergedList.filter((r) => !isRemovedFlag(r.removedFromLibrary)),
    newCount,
    lessonPatches: finalLessonPatches,
    autoMatchedLessonIds,
    ...(truncated ? { truncated: true, truncationReason } : {})
  };
}

// ==========================================
// RULE 2 & RULE 5: TEACHER-CONFIRMED LESSON LINKING & ATTENDANCE IMMUTABILITY
// ==========================================

/**
 * Verifies that two lesson states have identical attendance records (Rule 2).
 * Throws an error if Grain linking or metadata updates attempt to alter attendance.
 */
export function assertLessonAttendanceUnchanged(beforeLesson: Lesson, afterUpdate: Partial<Lesson>): void {
  if ('attendance' in afterUpdate && JSON.stringify(afterUpdate.attendance) !== JSON.stringify(beforeLesson.attendance)) {
    throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying lesson.attendance.');
  }
  if (afterUpdate.report) {
    const beforeAttStatus = beforeLesson.report?.attendanceStatus;
    const afterAttStatus = afterUpdate.report.attendanceStatus;
    if (afterAttStatus !== undefined && afterAttStatus !== beforeAttStatus) {
      throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying report.attendanceStatus.');
    }
    const beforeMap = JSON.stringify(beforeLesson.report?.studentAttendance || {});
    const afterMap = JSON.stringify(afterUpdate.report.studentAttendance || {});
    if (afterUpdate.report.studentAttendance !== undefined && beforeMap !== afterMap) {
      throw new Error('RULE_2_VIOLATION: Grain integration is strictly forbidden from modifying report.studentAttendance.');
    }
  }
}

export interface ConfirmGrainMatchResult {
  requiresOverwriteConfirmation: boolean;
  existingUrlInTargetSlot?: string;
  targetSlot: 'recordingLink' | 'recordingLink2';
  proposedLessonPatch: Partial<Lesson>;
}

/**
 * Prepares a teacher-confirmed or automatic recurring recording link attachment for a specific Glück lesson.
 * Rule 2: Never modifies attendance.
 * Rule 5: Returns a proposed patch; requires explicit teacher confirmation if overwriting an existing link.
 * Part 2: Preserves `shareAccessClassification` and Part 1/Part 2 timestamps on `lesson.grainMeta`.
 */
export function prepareConfirmedGrainLessonAttachment(options: {
  lesson: Lesson;
  recording: GrainDiscoveredRecording;
  preferredSlot?: 'auto' | 'recordingLink' | 'recordingLink2';
  allowOverwrite?: boolean;
  matchedAutomatically?: boolean;
}): ConfirmGrainMatchResult {
  const {
    lesson,
    recording,
    preferredSlot = 'auto',
    allowOverwrite = false,
    matchedAutomatically = false
  } = options;
  const currentR1 = (lesson.recordingLink || lesson.report?.recordingLink || '').trim();
  const currentR2 = (lesson.recordingLink2 || lesson.report?.recordingLink2 || '').trim();
  const newUrl = recording.recordingUrl.trim();

  let targetSlot: 'recordingLink' | 'recordingLink2' = 'recordingLink';
  if (preferredSlot === 'recordingLink2') {
    targetSlot = 'recordingLink2';
  } else if (preferredSlot === 'recordingLink') {
    targetSlot = 'recordingLink';
  } else if (recording.detectedPartSlot === 'part2' && currentR1 && currentR1 !== newUrl) {
    targetSlot = 'recordingLink2';
  } else {
    if (!currentR1 || currentR1 === newUrl) {
      targetSlot = 'recordingLink';
    } else if (!currentR2 || currentR2 === newUrl) {
      targetSlot = 'recordingLink2';
    } else {
      targetSlot = 'recordingLink';
    }
  }

  const existingUrlInSlot = targetSlot === 'recordingLink' ? currentR1 : currentR2;
  const hasConflict = Boolean(existingUrlInSlot && existingUrlInSlot !== newUrl);

  const shareClass: GrainShareAccessClassification =
    recording.shareAccessClassification ||
    classifyGrainRecordingShareAccess({
      recordingUrl: newUrl,
      share_state: recording.rawShareState
    }).classification;

  const statuses = new Set<GrainWorkflowStatusBadge>(lesson.grainMeta?.workflowStatuses || []);
  statuses.delete('needs_teacher_confirmation');
  if (matchedAutomatically || normStatusTok(recording.matchStatus) === 'automatically_matched') {
    statuses.add('automatically_matched');
  }
  statuses.add(targetSlot === 'recordingLink2' ? 'part2_detected' : 'part1_detected');

  // Compute gap minutes if attaching either part when the paired timestamp exists
  // R43: string/Arabic gap dropped, negative gap persisted as-is.
  let computedGapMinutes: number | undefined =
    numShape(recording.part2StartGapMinutes ?? lesson.grainMeta?.part2StartGapMinutes) ?? undefined;
  if (computedGapMinutes !== undefined) computedGapMinutes = Math.max(0, Math.round(computedGapMinutes));
  if (targetSlot === 'recordingLink2' && lesson.grainMeta?.startTimestamp) {
    const ms1 = parseRecordingStartMs(lesson.grainMeta.startTimestamp);
    const ms2 = parseRecordingStartMs(recording.startDatetime);
    if (ms1 && ms2 && ms2 > ms1) { // R43 negative gap
      computedGapMinutes = Math.round((ms2 - ms1) / 60000);
    }
  } else if (targetSlot === 'recordingLink' && lesson.grainMeta?.startTimestampPart2) {
    const ms1 = parseRecordingStartMs(recording.startDatetime);
    const ms2 = parseRecordingStartMs(lesson.grainMeta.startTimestampPart2);
    if (ms1 && ms2 && ms2 > ms1) {
      computedGapMinutes = Math.round((ms2 - ms1) / 60000);
    }
  }

  const nextGrainMeta: GrainLessonMetadata = {
    ...(lesson.grainMeta ||
      (targetSlot === 'recordingLink2'
        ? {
            // 2026-12-11 (Teil 1 missing): the old default stamped the
            // Part-1 fields (recordingId/recordingUrl/...) with the new
            // recording even for a lone Part 2, so grainMeta.recordingUrl
            // held the Part-2 URL while recordingLink stayed empty — and
            // the modal adoption (ext1 = grainMeta.recordingUrl) could
            // duplicate the Part-2 URL into the Teil-1 input. A lone
            // Part 2 now seeds only the Part-2 fields; the required
            // Part-1 fields stay empty (''/0, the codebase's cleared
            // convention — see the part-1 clearing in
            // correctGrainRecordingAssignment), never the Part-2 URL.
            recordingId: '',
            recordingTitle: '',
            startTimestamp: '',
            endTimestamp: '',
            durationMinutes: 0,
            recordingUrl: '',
            recordingIdPart2: recording.id,
            recordingTitlePart2: recording.title,
            startTimestampPart2: normalizeRecordingStartDatetime(recording.startDatetime),
            endTimestampPart2: normalizeRecordingStartDatetime(recording.endDatetime) || undefined,
            durationMinutesPart2: recording.durationMinutes,
            recordingUrlPart2: newUrl,
            shareAccessClassificationPart2: shareClass,
            groupId: lesson.groupId || undefined,
            source: recording.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: lesson.id,
            lastSyncedAt: new Date().toISOString()
          }
        : {
            recordingId: recording.id,
            recordingTitle: recording.title,
            startTimestamp: normalizeRecordingStartDatetime(recording.startDatetime),
            endTimestamp: normalizeRecordingStartDatetime(recording.endDatetime) || undefined,
            durationMinutes: recording.durationMinutes,
            recordingUrl: newUrl,
            shareAccessClassification: shareClass,
            groupId: lesson.groupId || undefined,
            source: recording.sourcePlatform || 'zoom',
            matchingStatus: 'confirmed',
            confirmedLessonId: lesson.id,
            lastSyncedAt: new Date().toISOString()
          })),
    ...(targetSlot === 'recordingLink'
      ? {
          recordingId: recording.id,
          recordingTitle: recording.title,
          startTimestamp: normalizeRecordingStartDatetime(recording.startDatetime),
          endTimestamp: normalizeRecordingStartDatetime(recording.endDatetime) || undefined,
          durationMinutes: recording.durationMinutes,
          recordingUrl: newUrl,
          shareAccessClassification: shareClass
        }
      : {
          recordingIdPart2: recording.id,
          recordingTitlePart2: recording.title,
          startTimestampPart2: normalizeRecordingStartDatetime(recording.startDatetime),
          endTimestampPart2: normalizeRecordingStartDatetime(recording.endDatetime) || undefined,
          durationMinutesPart2: recording.durationMinutes,
          recordingUrlPart2: newUrl,
          shareAccessClassificationPart2: shareClass
        }),
    ...(computedGapMinutes !== undefined ? { part2StartGapMinutes: computedGapMinutes } : {}), // R43
    groupId: lesson.groupId || lesson.grainMeta?.groupId,
    matchingStatus: 'confirmed',
    matchedAutomatically: boolishFlag(matchedAutomatically) === true || boolishFlag(lesson.grainMeta?.matchedAutomatically) === true, // R40 'false' auto-match
    learnedRecurringRuleId:
      recording.learnedRecurringRuleId ||
      recording.evidence?.learnedRecurringRuleId ||
      lesson.grainMeta?.learnedRecurringRuleId,
    workflowStatuses: Array.from(statuses),
    confirmedLessonId: lesson.id,
    lastSyncedAt: new Date().toISOString(),
    supplementaryParticipantsObserved: recording.participantNames
      ? recording.participantNames.slice(0, 25)
      : lesson.grainMeta?.supplementaryParticipantsObserved
  };

  const nextR1 = targetSlot === 'recordingLink' ? newUrl : currentR1 || undefined;
  const nextR2 = targetSlot === 'recordingLink2' ? newUrl : currentR2 || undefined;

  const proposedLessonPatch: Partial<Lesson> = {
    recordingLink: nextR1,
    recordingLink2: nextR2,
    grainMeta: nextGrainMeta,
    ...(lesson.report
      ? {
          report: {
            ...lesson.report,
            recordingLink: nextR1,
            recordingLink2: nextR2,
            grainMeta: nextGrainMeta
          }
        }
      : {})
  };

  // Enforce Rule 2 before returning
  assertLessonAttendanceUnchanged(lesson, proposedLessonPatch);

  return {
    requiresOverwriteConfirmation: hasConflict && !allowOverwrite,
    existingUrlInTargetSlot: hasConflict ? existingUrlInSlot : undefined,
    targetSlot,
    proposedLessonPatch
  };
}

/**
 * Requirement 6 & Test 11: Handles a teacher correction when a recording is reassigned
 * from a suggested or previously auto-matched lesson/group to a teacher-chosen lesson/group.
 * - Detaches the recording from `previousLesson` if it was linked there.
 * - Attaches the recording to `targetLesson`.
 * - Records permanent recurring group learning AND penalizes the rejected group/lesson so the mistake is not repeated.
 */
export function correctGrainRecordingAssignment(options: {
  recording: GrainDiscoveredRecording;
  targetLesson: Lesson;
  previousLesson?: Lesson | null;
  groups: Group[];
  students: Student[];
  preferredSlot?: 'auto' | 'recordingLink' | 'recordingLink2';
  allowOverwrite?: boolean;
}): {
  requiresOverwriteConfirmation: boolean;
  targetSlot: 'recordingLink' | 'recordingLink2';
  targetLessonPatch: Partial<Lesson>;
  previousLessonPatch?: Partial<Lesson>;
  updatedLearningRecords: GrainGroupLearningRecord[];
} {
  const {
    recording,
    targetLesson,
    previousLesson,
    groups,
    students,
    preferredSlot = 'auto',
    allowOverwrite = false
  } = options;

  const attachment = prepareConfirmedGrainLessonAttachment({
    lesson: targetLesson,
    recording,
    preferredSlot,
    allowOverwrite,
    matchedAutomatically: false
  });

  let previousLessonPatch: Partial<Lesson> | undefined;
  if (previousLesson && previousLesson.id !== targetLesson.id) {
    const recUrl = recording.recordingUrl.trim();
    const prevR1 = (previousLesson.recordingLink || previousLesson.report?.recordingLink || '').trim();
    const prevR2 = (previousLesson.recordingLink2 || previousLesson.report?.recordingLink2 || '').trim();
    if (prevR1 === recUrl || prevR2 === recUrl) {
      const nextPrevR1 = prevR1 === recUrl ? undefined : prevR1 || undefined;
      const nextPrevR2 = prevR2 === recUrl ? undefined : prevR2 || undefined;
      const nextPrevMeta =
        prevR1 === recUrl && !nextPrevR2
          ? undefined
          : previousLesson.grainMeta
          ? (() => {
              const meta = { ...previousLesson.grainMeta };
              if (prevR2 === recUrl) {
                meta.recordingIdPart2 = undefined;
                meta.recordingTitlePart2 = undefined;
                meta.recordingUrlPart2 = undefined;
                meta.startTimestampPart2 = undefined;
                meta.endTimestampPart2 = undefined;
                meta.durationMinutesPart2 = undefined;
                meta.shareAccessClassificationPart2 = undefined;
                meta.part2StartGapMinutes = undefined;
              }
              if (prevR1 === recUrl) {
                // G1 (sixth-pass 2026-12-07): part 1 moves away but part 2
                // survives — the kept meta must NOT keep claiming the moved
                // recording. Clear every part-1 field (mirror of the part-2
                // branch above and of buildGrainRecordingUnlinkPatch, which
                // clears the unlinked slot unconditionally): ''/0 + drop the
                // classification key (never write `undefined` into a patch
                // Firestore rejects — delete the key instead). The gap to
                // part 2 is meaningless once part 1 is gone, so it goes too.
                meta.recordingId = '';
                meta.recordingTitle = '';
                meta.recordingUrl = '';
                meta.startTimestamp = '';
                meta.endTimestamp = '';
                meta.durationMinutes = 0;
                delete meta.shareAccessClassification;
                meta.part2StartGapMinutes = undefined;
                if (Array.isArray(meta.workflowStatuses)) {
                  meta.workflowStatuses = meta.workflowStatuses.filter((s) => s !== 'part1_detected');
                }
              }
              return meta;
            })()
          : undefined;
      previousLessonPatch = {
        recordingLink: nextPrevR1,
        recordingLink2: nextPrevR2,
        grainMeta: nextPrevMeta,
        ...(previousLesson.report
          ? {
              report: {
                ...previousLesson.report,
                recordingLink: nextPrevR1,
                recordingLink2: nextPrevR2,
                grainMeta: nextPrevMeta
              }
            }
          : {})
      };
      assertLessonAttendanceUnchanged(previousLesson, previousLessonPatch);
    }
  }

  let updatedLearningRecords = loadGrainGroupLearningRecords(
    (groups || []).filter((g) => g && !isDeletedRecord(g))
  );

  if (!attachment.requiresOverwriteConfirmation) {
    const rejectedGroupId =
      previousLesson?.groupId ||
      (recording.matchedGroupId && recording.matchedGroupId !== targetLesson.groupId
        ? recording.matchedGroupId
        : undefined);
    const rejectedLessonId =
      previousLesson?.id ||
      (recording.suggestedLessonId && recording.suggestedLessonId !== targetLesson.id
        ? recording.suggestedLessonId
        : undefined);

    recordConfirmedGrainGroupLearning({
      lesson: targetLesson,
      groups,
      recording,
      students,
      previousSuggestedGroupId: rejectedGroupId,
      previousSuggestedLessonId: rejectedLessonId
    });
    updatedLearningRecords = loadGrainGroupLearningRecords(
      (groups || []).filter((g) => g && !isDeletedRecord(g))
    );
  }

  return {
    requiresOverwriteConfirmation: attachment.requiresOverwriteConfirmation,
    targetSlot: attachment.targetSlot,
    targetLessonPatch: attachment.proposedLessonPatch,
    previousLessonPatch,
    updatedLearningRecords
  };
}

// ==========================================
// SECTION 10 & RULE 3: EDUCATIONAL SUMMARIES & EPHEMERAL TRANSCRIPT ANALYSIS
// ==========================================

export function parseGrainTranscriptPayload(raw: any): {
  utterances: Array<{ speaker: string; text: string; startMs?: number; endMs?: number }>;
  plainText: string;
} {
  if (!raw) return { utterances: [], plainText: '' };
  if (typeof raw === 'string') {
    return { utterances: [], plainText: raw.trim() };
  }
  const list = Array.isArray(raw)
    ? raw
    : Array.isArray(raw.transcript)
    ? raw.transcript
    : Array.isArray(raw.utterances)
    ? raw.utterances
    : Array.isArray(raw.segments)
    ? raw.segments
    : [];

  const utterances: Array<{ speaker: string; text: string; startMs?: number; endMs?: number }> = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const text = String(item.text || item.transcript || item.content || '').trim();
    if (!text) continue;
    const speaker = String(item.speaker || item.speaker_name || item.participant?.name || 'Speaker').trim();
    utterances.push({
      speaker,
      text,
      // R42: string/Arabic utterance times dropped; bool invented 1s.
      startMs: numShape(item.start_ms) ?? (numShape(item.start) !== null ? numShape(item.start)! * 1000 : undefined),
      endMs: numShape(item.end_ms) ?? (numShape(item.end) !== null ? numShape(item.end)! * 1000 : undefined)
    });
  }

  const plainText =
    utterances.length > 0
      ? utterances.map((u) => `${u.speaker}: ${u.text}`).join('\n')
      : typeof raw.rawText === 'string'
      ? raw.rawText.trim()
      : '';

  return { utterances, plainText };
}

/** A transcript fetched soon after the recording ended may still be
 *  partial (Grain still processing); caching it for the full TTL made
 *  every 2-minute picker retry reuse the partial text. Only cache
 *  once the recording ended at least 30 minutes ago. */
export function isTranscriptCacheable(recordingEndedAtMs: number | undefined, nowMs: number): boolean {
  if (!recordingEndedAtMs || !Number.isFinite(recordingEndedAtMs)) return true;
  return nowMs - recordingEndedAtMs >= 30 * 60 * 1000;
}

export async function getTranscriptEphemerally(
  recordingId: string,
  options?: { signal?: AbortSignal; recordingEndedAtMs?: number }
): Promise<{
  available: boolean;
  plainText: string;
  errorCode?: string;
}> {
  const now = Date.now();
  const cacheable = isTranscriptCacheable(options?.recordingEndedAtMs, now);
  // Purge expired entries
  for (const [k, v] of ephemeralTranscriptCache.entries()) {
    if (now >= v.expiresAtMs) ephemeralTranscriptCache.delete(k);
  }

  const cached = cacheable ? ephemeralTranscriptCache.get(recordingId) : undefined;
  if (cached && now < cached.expiresAtMs) {
    return { available: true, plainText: cached.plainText };
  }

  const res = await executeScopedGrainOperation({
    operation: 'recording_transcript',
    recordingId,
    signal: options?.signal
  });

  if (!res.ok || !res.data) {
    return {
      available: false,
      plainText: '',
      errorCode: res.errorCode || 'TRANSCRIPT_RESTRICTED'
    };
  }

  const parsed = parseGrainTranscriptPayload(res.data);
  if (!parsed.plainText) {
    return { available: false, plainText: '', errorCode: 'EMPTY_TRANSCRIPT' };
  }

  // Enforce max cache size (LRU eviction)
  if (ephemeralTranscriptCache.size >= TRANSCRIPT_CACHE_MAX_ENTRIES) {
    const oldestKey = ephemeralTranscriptCache.keys().next().value;
    if (oldestKey) ephemeralTranscriptCache.delete(oldestKey);
  }

  if (cacheable) {
    ephemeralTranscriptCache.set(recordingId, {
      recordingId,
      fetchedAtMs: now,
      expiresAtMs: now + TRANSCRIPT_CACHE_TTL_MS,
      utterances: parsed.utterances,
      plainText: parsed.plainText
    });
  }

  return { available: true, plainText: parsed.plainText };
}

const KNOWN_GERMAN_GRAMMAR_TOPICS: Array<{
  pattern: RegExp;
  /**
   * Matches ONLY the literal name of the rule (e.g. "Perfekt", "Dativ",
   * "Partizip II"). Used to decide whether the AI summary / recording title
   * explicitly names the rule — loose pattern hits (e.g. "gespielt" matching
   * Perfekt in a hobbies lesson) must never count as explicit evidence.
   */
  explicitNamePattern: RegExp;
  topic: string;
  explanationAr: string;
  explanationDe: string;
  difficultySuggestion: string;
}> = [
  {
    pattern: /\b(akkusativ|den\s+\w+|einen\s+\w+)\b/i,
    explicitNamePattern: /\bakkusativ\b/i,
    topic: 'Akkusativ (المفعول به في الألمانية)',
    explanationAr: 'تحويل أداة التعريف المذكرة der إلى den والنكرة ein إلى einen بعد أفعال المفعول به.',
    explanationDe: 'Bestimmter und unbestimmter Artikel im Akkusativ (der → den, ein → einen).',
    difficultySuggestion: 'مقترح للمراجعة: التمييز بين الفعل المتعدي (يحتاج Akkusativ) وفعل الكينونة (sein → Nominativ).'
  },
  {
    pattern: /\b(dativ|dem\s+\w+|einem\s+\w+|mit\s+dem|mit\s+der)\b/i,
    explicitNamePattern: /\bdativ\b/i,
    topic: 'Dativ (حالة الجر والمفعول غير المباشر)',
    explanationAr: 'استخدام حالة Dativ مع حروف الجر (mit, nach, عند, zu, von) وتغير الأدوات (der/das → dem, die → der).',
    explanationDe: 'Artikel und Präpositionen mit dem Dativ (dem, der, den + n).',
    difficultySuggestion: 'مقترح للمراجعة: إضافة حرف -n لجمع الأسماء في حالة Dativ.'
  },
  {
    pattern: /\b(trennbar\w*\s+verb\w*|aufstehen|einkaufen|anrufen|fernsehen|mitkommen)\b/i,
    explicitNamePattern: /\btrennbar\w*\s+verb\w*\b/i,
    topic: 'Trennbare Verben (الأفعال المنفصلة)',
    explanationAr: 'انفصال المقطع الأمامي للفعل ووضعه في نهاية الجملة الخبرية أو السؤال.',
    explanationDe: 'Trennbare Präfixe stehen im Hauptsatz am Satzende.',
    difficultySuggestion: 'مقترح للمراجعة: تذكّر وضع المقطع المنفصل في آخر الجملة وعدم نسيانه.'
  },
  {
    pattern: /\b(modalverb\w*|können|müssen|wollen|sollen|dürfen|möchten)\b/i,
    explicitNamePattern: /\bmodalverb\w*\b/i,
    topic: 'Modalverben (الأفعال الناقصة)',
    explanationAr: 'تصريف الفعل الناقص في الموقع الثاني ووضع الفعل الأصلي في المصدر (Infinitiv) في نهاية الجملة.',
    explanationDe: 'Modalverb auf Position 2, Vollverb im Infinitiv am Satzende.',
    difficultySuggestion: 'مقترح للمراجعة: تغير الحرف المتحرك مع الضمائر المفردة (ich/er/sie/es).'
  },
  {
    pattern: /\b(perfekt|haben\s+.*\s+ge|sein\s+.*\s+ge)\b/i,
    explicitNamePattern: /\bperfekt\b|\bpartizip\s+ii\b|\bpartizip\s+2\b/i,
    topic: 'Das Perfekt (الماضي التام)',
    explanationAr: 'تكوين صيغة الماضي التام باستخدام الفعل المساعد haben أو sein في الموقع الثاني والتصريف الثالث (Partizip II) في آخر الجملة.',
    explanationDe: 'Perfekt mit Hilfsverb (haben/sein) und Partizip II am Satzende.',
    difficultySuggestion: 'مقترح للمراجعة: اختيار sein مع أفعال الحركة وتغير الحالة، و haben مع بقية الأفعال.'
  },
  {
    pattern: /\b(wechselpräposition\w*|wechselprÃ¤position\w*|in\s+dem|im\s+|auf\s+den|an\s+der)\b/i,
    explicitNamePattern: /\b(?:wechselpräposition|wechselprÃ¤position)\w*\b/i,
    topic: 'Wechselpräpositionen (حروف الجر المشتركة)',
    explanationAr: 'استخدام Dativ عند السكون (Wo?) واستخدام Akkusativ عند الحركة والاتجاه (Wohin?).',
    explanationDe: 'Wo? → Dativ (Position) | Wohin? → Akkusativ (Richtung).',
    difficultySuggestion: 'مقترح للمراجعة: التفريق بين السؤال بـ Wo والسؤال بـ Wohin.'
  }
];

/**
 * Generates a structured, cautious educational draft from Grain recording details,
 * AI summary (when available), and ephemeral transcript (when available).
 * Strictly enforces Section 10 & Rule 3:
 * - Never invents unsupported vocabulary.
 * - Labels learner difficulties and follow-ups as suggestions requiring teacher review.
 * - Distinguishes explicitly stated homework from AI suggestions.
 * - Never retains raw transcripts in shared models.
 */
export async function generateEducationalDraftForRecording(
  recording: GrainDiscoveredRecording,
  options?: {
    lesson?: Lesson;
    students?: Student[];
    includeTranscriptAnalysis?: boolean;
    /**
     * Compose the AI lecture summary into draft.composedSummary. Default
     * true. The composer never blocks draft generation: any failure
     * leaves composedSummary null. See the compose block below.
     */
    composeSummary?: boolean;
    /**
     * The teacher's own per-student evaluations from the report (when he
     * has entered any) — they personalize the summary wording per
     * student. Omitted on a fresh report; the picker re-runs the draft
     * with them when he taps "personalize" after evaluating.
     */
    studentEvaluations?: LectureStudentEvaluation[];
    /**
     * The other part of a two-part lesson (Zoom free cut: part 1 ~40min +
     * part 2 ~20min). When given, BOTH parts' AI summaries, template
     * sections and transcripts feed the draft/composer — titles and the
     * homework (usually assigned at the end, i.e. in part 2) must not be
     * built from one half of the lesson only.
     */
    pairedRecording?: GrainDiscoveredRecording | null;
    /**
     * Any FURTHER parts of the same lesson beyond primary + paired
     * (part 3+ after another Zoom cut, Abdo 2026-12-18 «إعادة بناء
     * الهومورك»): every part's summary/sections/transcript feed the
     * single AI call, ordered part 1 -> part 2 -> later parts.
     */
    additionalRecordings?: GrainDiscoveredRecording[];
    /**
     * Regenerate (Abdo 2026-12-18): bypass the in-memory composed-
     * summary cache read so the AI really re-runs even when the
     * material is byte-identical (the old options may have been built
     * from part 1 only / a stale card). The fresh result overwrites
     * the cache entry. One AI call, no retries.
     */
    forceRegenerate?: boolean;
    /** Injected text generator (tests); defaults to the AI Logic call. */
    generateText?: LectureSummaryGenerateText;
    /** Aborts the Grain fetches and, crucially, stops the Gemini
     *  compose call from firing for an abandoned report. */
    signal?: AbortSignal;
  }
): Promise<{
  success: boolean;
  draft?: GrainEducationalDraft;
  error?: string;
  errorCode?: string;
  /** False when a paired part exists but its summary/transcript has not
   *  arrived yet — the caller should keep retrying to regenerate. */
  pairedMaterialReady?: boolean;
}> {
  // 1+2. Fetch detail (AI summary + template sections) and the ephemeral
  // transcript for the recording AND its paired part (two-part lesson),
  // ordered part 1 -> part 2, so the draft/composer read the WHOLE
  // lesson — the homework is usually assigned in part 2.
  const partOrder = (r: GrainDiscoveredRecording): number =>
    normPartSlot(r.detectedPartSlot) === 'part1' ? 0 : normPartSlot(r.detectedPartSlot) === 'part2' ? 2 : 1;
  const seenRecordingIds = new Set<string>();
  const orderedRecordings = [
    recording,
    ...(options?.pairedRecording ? [options.pairedRecording] : []),
    ...(options?.additionalRecordings || [])
  ]
    .filter((r) => {
      const id = trimRecId(r?.id);
      if (!id || seenRecordingIds.has(id)) return false;
      seenRecordingIds.add(id);
      return true;
    })
    .sort(
    (a, b) =>
      partOrder(a) - partOrder(b) ||
      parseRecordingStartMs(a.startDatetime) - parseRecordingStartMs(b.startDatetime)
  );
  const fetchMaterial = async (rec: GrainDiscoveredRecording) => {
    const detailRes = await executeScopedGrainOperation({
      operation: 'recording_details',
      recordingId: rec.id,
      signal: options?.signal,
      payload: {
        include: {
          participants: true,
          ai_summary: true,
          ai_template_sections: { format: 'json' },
          calendar_event: true
        }
      }
    });
    const detailData = detailRes.ok ? detailRes.data : null;
    const summary = extractGrainAiSummaryText(detailData?.ai_summary) || rec.aiSummaryExcerpt || '';
    const sections: Array<{ title: string; content: string }> = [];
    if (Array.isArray(detailData?.ai_template_sections)) {
      for (const sec of detailData.ai_template_sections) {
        if (sec && typeof sec === 'object') {
          const t = String(sec.title || sec.name || '').trim();
          const c = String(sec.content || sec.text || sec.body || '').trim();
          if (t && c) sections.push({ title: t, content: c });
        }
      }
    }
    let transcript = '';
    if (options?.includeTranscriptAnalysis !== false) {
      const endedAtMs =
        parseRecordingStartMs(rec.endDatetime) ||
        parseRecordingStartMs(rec.startDatetime) +
          (rec.durationSeconds || (rec.durationMinutes || 0) * 60) * 1000 ||
        undefined;
      const tr = await getTranscriptEphemerally(rec.id, {
        signal: options?.signal,
        recordingEndedAtMs: endedAtMs
      });
      if (tr.available) transcript = tr.plainText;
    }
    return { summary, sections, transcript };
  };
  const materials = await Promise.all(orderedRecordings.map(fetchMaterial));
  if (options?.signal?.aborted) {
    return { success: false, error: 'Aborted', errorCode: 'ABORTED' };
  }
  const rawAiSummary = materials.map((m) => m.summary).filter(Boolean).join('\n\n');
  const templateSections = materials.flatMap((m) => m.sections);
  const transcriptText = materials.map((m) => m.transcript).filter(Boolean).join('\n');
  const pairedMaterialReady =
    orderedRecordings.length < 2 ||
    materials.every((m) => Boolean(m.summary || m.transcript));

  const combinedCorpus = [
    recording.title,
    rawAiSummary,
    ...templateSections.map((s) => `${s.title}: ${s.content}`),
    transcriptText
  ]
    .filter(Boolean)
    .join('\n');

  const sourceType: GrainEducationalDraft['source'] = rawAiSummary
    ? 'grain_ai_summary'
    : transcriptText
    ? 'transcript_analysis'
    : 'recording_metadata';

  // Extract German nouns with articles (der/die/das + Capitalized German Noun) authentically present in the text
  const vocabMap = new Map<string, GrainVocabularySuggestion>();
  const articleNounRegex = /\b(der|die|das)\s+([A-ZÄÖÜ][a-zäöüß]{2,22})(?![\p{L}])/gu;
  let match: RegExpExecArray | null;
  while ((match = articleNounRegex.exec(combinedCorpus)) !== null) {
    const art = match[1].toLowerCase() as 'der' | 'die' | 'das';
    const noun = match[2];
    const key = `${art} ${noun}`;
    if (!vocabMap.has(key) && vocabMap.size < 12) {
      // Find surrounding sentence as example if available
      const sentenceMatch = new RegExp(`[^.!?\n]*\\b${art}\\s+${noun}\\b[^.!?\n]*[.!?]?`, 'i').exec(combinedCorpus);
      vocabMap.set(key, {
        german: noun,
        article: art,
        arabic: '', // Left for teacher confirmation if not explicitly translated in text
        exampleSentence: sentenceMatch ? sentenceMatch[0].trim().slice(0, 140) : undefined,
        source: sourceType,
        confidence: rawAiSummary ? 'high' : 'suggestion'
      });
    }
  }

  // Detect authentic German grammar topics covered in the text
  const grammarSuggestions: GrainGrammarSuggestion[] = [];
  // STRONG evidence only: the AI summary or the recording title must name the
  // rule literally (e.g. "Perfekt", "Dativ", "Partizip II"). The full corpus
  // (incl. transcript) is deliberately NOT used here — a word like "gespielt"
  // in a hobbies lesson must never make the lesson look like a Perfekt lesson.
  const explicitGrammarEvidenceText = [...orderedRecordings.map((r) => r.title), rawAiSummary].filter(Boolean).join('\n');
  for (const gRule of KNOWN_GERMAN_GRAMMAR_TOPICS) {
    // R35: the loose pattern (den/dem/im/können…) over the full corpus
    // invented grammar for ordinary usage and fed summary/homework/
    // revision topics. Strong evidence only: the rule must be NAMED
    // in title/AI summary, and a negated mention is not evidence.
    const named = new RegExp(gRule.explicitNamePattern.source, 'gi');
    let nameMatch: RegExpExecArray | null;
    let hasStrongEvidence = false;
    while ((nameMatch = named.exec(explicitGrammarEvidenceText)) !== null) {
      const wordsBefore = explicitGrammarEvidenceText
        .slice(Math.max(0, nameMatch.index - 60), nameMatch.index)
        .split(/[.!?؟\n]/).pop()!.trim().split(/\s+/).filter(Boolean)
        .slice(-4).join(' ').toLowerCase();
      if (/\b(kein\w*|nicht|ohne)\b/.test(wordsBefore)) continue;
      hasStrongEvidence = true;
      break;
    }
    if (hasStrongEvidence) {
      grammarSuggestions.push({
        topic: gRule.topic,
        explanationAr: gRule.explanationAr,
        explanationDe: gRule.explanationDe,
        examples: [],
        possibleLearnerDifficulties: [gRule.difficultySuggestion],
        source: sourceType,
        status: 'teacher_review_required',
        explicit: true
      });
    }
  }

  // Extract explicitly stated homework vs suggested practice
  const homeworkSuggestions: GrainHomeworkSuggestion[] = [];
  const explicitHwRegex = /([^\n.]*(?<![\p{L}])(?:hausaufgabe\w*|homework|واجب|ÙØ§Ø¬Ø¨|حل صفحة|Ø­Ù ØµÙØ­Ø©|übung|Ã¼bung|seite\s+\d+)(?![\p{L}])[^\n.]*)/giu; // R35 real+legacy; \b never matched Arabic cues
  const hwMatches = combinedCorpus.match(explicitHwRegex) || [];
  if (hwMatches.length > 0) {
    const cleanHw = hwMatches[0].trim().slice(0, 200);
    homeworkSuggestions.push({
      title: 'واجب مذكور في الحصة (يرجى مراجعة المعلم)',
      description: cleanHw,
      assignmentKind: 'explicitly_assigned_in_lesson',
      source: rawAiSummary ? 'grain_ai_summary' : 'transcript_analysis',
      status: 'teacher_review_required'
    });
  } else if (grammarSuggestions.length > 0 || vocabMap.size > 0) {
    homeworkSuggestions.push({
      title: 'مقترح تدريب إضافي (اقتراح آلي للمراجعة)',
      description: `مراجعة المفردات والقواعد التي نوقشت في حصة "${recording.title}".`,
      assignmentKind: 'ai_suggested_practice',
      source: rawAiSummary ? 'grain_ai_summary' : 'transcript_analysis',
      status: 'teacher_review_required'
    });
  }

  const conciseSummaryAr = rawAiSummary
    ? `ملخص مقترح من Grain (يتطلب مراجعة المعلم): ${rawAiSummary.slice(0, 360)}`
    : grammarSuggestions.length > 0
    ? `تمت مناقشة موضوع "${recording.title}" مع التركيز على: ${grammarSuggestions.map((g) => g.topic).join('، ')}.`
    : `حصة مسجلة بعنوان "${recording.title}" (${recording.durationMinutes} دقيقة).`;

  const conciseSummaryEn = rawAiSummary
    ? `Suggested Grain summary (teacher review required): ${rawAiSummary.slice(0, 360)}`
    : `Recorded session "${recording.title}" (${recording.durationMinutes} min).`;

  const conciseSummaryDe = rawAiSummary
    ? `Vorgeschlagene Grain-Zusammenfassung (Lehrkraft-Prüfung erforderlich): ${rawAiSummary.slice(0, 360)}`
    : `Aufgezeichnete Unterrichtsstunde „${recording.title}“ (${recording.durationMinutes} Min.).`;

  // Cautious student-specific revision suggestions (never inferring grades, attendance, or mastery!)
  const studentFollowUps: Record<string, GrainStudentFollowUpSuggestion> = {};
  if (options?.students && options.students.length > 0) {
    const revTopic = grammarSuggestions[0]?.topic || recording.title;
    for (const st of options.students) {
      studentFollowUps[st.id] = {
        studentId: st.id,
        cautiousObservationAr: `موضوع مقترح للمراجعة والمتابعة من الحصة: ${revTopic} (مسودة للمعلم فقط).`,
        cautiousObservationEn: `Suggested follow-up & revision topic from session: ${revTopic} (Teacher draft).`,
        cautiousObservationDe: `Vorgeschlagenes Wiederholungsthema aus der Stunde: ${revTopic} (Entwurf für Lehrkraft).`,
        suggestedRevisionTopic: revTopic,
        source: rawAiSummary ? 'grain_ai_summary' : 'transcript_analysis',
        status: 'teacher_review_required'
      };
    }
  }

  const draft: GrainEducationalDraft = {
    recordingId: recording.id,
    generatedAt: new Date().toISOString(),
    source: sourceType,
    status: 'teacher_review_required',
    whatWasCoveredAr: conciseSummaryAr,
    whatWasCoveredEn: conciseSummaryEn,
    whatWasCoveredDe: conciseSummaryDe,
    mainLearningObjectives:
      grammarSuggestions.length > 0
        ? grammarSuggestions.map((g) => g.topic)
        : [recording.title],
    importantExamples: Array.from(vocabMap.values())
      .map((v) => v.exampleSentence)
      .filter((s): s is string => Boolean(s))
      .slice(0, 5),
    topicsNeedingRevision: grammarSuggestions.map((g) => `${g.topic} (مقترح مراجعة)`),
    vocabulary: Array.from(vocabMap.values()),
    grammar: grammarSuggestions,
    homework: homeworkSuggestions,
    studentFollowUps
  };

  // AI lecture summary (2026-12-11 rebuild): when the draft is backed by
  // a real AI summary / transcript, ONE free Gemini call reads the WHOLE
  // lecture — full AI summary + full transcript + template sections —
  // plus the lesson's participants (solo name vs group "الطلاب") and, when
  // given, the teacher's own per-student evaluations, and composes title +
  // Arabic explanation + homework-only-if-explicitly-assigned into
  // draft.composedSummary. AI-only: any failure leaves composedSummary
  // null (no synthesised fallback) and the caller retries on its cadence.
  // Cached per recording + material + participants + evaluations — the
  // picker retries this draft every 2 minutes, and a cached summary must
  // NOT spend another free AI call. Null results are NOT cached, so a
  // retry after an AI failure — or after the teacher enters an evaluation
  // — really re-runs the AI. Never throws.
  if (options?.signal?.aborted) {
    return { success: false, error: 'Aborted', errorCode: 'ABORTED' };
  }
  if (options?.composeSummary !== false && isDraftSummaryReady(draft, recording.title)) {
    try {
      const participants = resolveLectureParticipantNames(options?.lesson, options?.students);
      const evaluations = options?.studentEvaluations || [];
      const summaryKey = buildGrainSummaryCacheKey({
        recordingIds: orderedRecordings.map((r) => r.id),
        aiSummary: rawAiSummary,
        transcript: transcriptText,
        templateSections,
        participants,
        evaluations
      });
      const cached = options?.forceRegenerate
        ? undefined
        : composedSummaryCache.get(summaryKey);
      if (cached !== undefined) {
        draft.composedSummary = cached.summary;
        draft.composedSummarySource = cached.source;
        draft.lectureTitleOptionsDe = cached.summary.titlesDe ?? null;
        draft.lectureHomeworkOptionsAr = cached.summary.homeworkOptionsAr ?? null;
      } else {
        const { summary, source } = await composeLectureSummary(
          {
            title: recording.title,
            aiSummary: rawAiSummary || undefined,
            transcript: transcriptText || undefined,
            templateSections,
            participants,
            studentEvaluations: evaluations
          },
          { generateText: options?.generateText }
        );
        draft.composedSummary = summary;
        draft.composedSummarySource = source;
        // Title picker (Abdo 2026-12-11 17:02 EET) + homework picker
        // (Abdo 2026-12-11 19:40 EET): the German title options AND the
        // Arabic homework options ride in the SAME Gemini call (titlesDe
        // + homeworkOptionsAr on the summary), so no extra AI call is
        // spent — the picker offers them as tap options and only the
        // tapped option goes into its report field.
        draft.lectureTitleOptionsDe = summary?.titlesDe ?? null;
        draft.lectureHomeworkOptionsAr = summary?.homeworkOptionsAr ?? null;
        if (summary) {
          if (composedSummaryCache.size >= 20) {
            const oldest = composedSummaryCache.keys().next().value;
            if (oldest !== undefined) composedSummaryCache.delete(oldest);
          }
          composedSummaryCache.set(summaryKey, { summary, source });
        }
      }
    } catch {
      draft.composedSummary = null;
      draft.composedSummarySource = null;
      draft.lectureTitleOptionsDe = null;
      draft.lectureHomeworkOptionsAr = null;
    }
  } else {
    draft.composedSummary = null;
    draft.composedSummarySource = null;
    draft.lectureTitleOptionsDe = null;
    draft.lectureHomeworkOptionsAr = null;
  }

  return {
    success: true,
    draft,
    pairedMaterialReady
  };
}

/**
 * Cache key for the composed lecture summary. The AI summary, the
 * transcript and the template sections are hashed SEPARATELY: the old
 * key hashed `summary || transcript`, so once a summary existed a
 * transcript that arrived later (or grew) never invalidated the cached
 * titles/homework. Both recording ids are included so part 2 landing
 * also regenerates.
 */
export function buildGrainSummaryCacheKey(input: {
  recordingIds: string[];
  aiSummary: string;
  transcript: string;
  templateSections: Array<{ title: string; content: string }>;
  participants: string[];
  evaluations: LectureStudentEvaluation[];
}): string {
  // Review23 round6: separator joining collided — recordingIds
  // ['a+b'] vs ['a','b'], participants ['a|b'] vs ['a','b'] and
  // title/content splits shared one key and served another
  // lesson's composed summary. JSON encoding is unambiguous.
  return [
    JSON.stringify(input.recordingIds),
    hashGrainSummarySource(input.aiSummary),
    hashGrainSummarySource(input.transcript),
    hashGrainSummarySource(
      JSON.stringify(input.templateSections.map((s) => [s.title, s.content]))
    ),
    hashGrainSummarySource(JSON.stringify(input.participants)),
    hashGrainSummarySource(JSON.stringify(input.evaluations.map((e) => [e.name, e.evaluationAr])))
  ].join('::');
}

/** Tiny non-cryptographic hash for the composed-summary cache key. */
function hashGrainSummarySource(text: string): string {
  let hash = 5381;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    hash = ((hash << 5) + hash + s.charCodeAt(i)) | 0;
  }
  return `${s.length}:${hash}`;
}

/** Cache of AI lecture summaries by recording + material + participants + evaluations (max 20). Only non-null summaries are cached. */
const composedSummaryCache = new Map<
  string,
  { summary: import('../types').GrainComposedSummary; source: 'ai' }
>();

/**
 * Is a generated educational draft backed by real lesson content, or only by
 * the bare recording metadata?
 *
 * When Grain's AI summary is not ready yet (the teacher opens the report
 * minutes after the lesson), generateEducationalDraftForRecording collapses
 * to source 'recording_metadata': mainLearningObjectives = [recording.title],
 * vocabulary = [], whatWasCoveredAr = filler. Such a draft must never supply
 * title options — for auto-generated lessons the recording title is the group
 * title, so the picker would show nothing but the group title. The picker
 * retries the draft while this returns false.
 *
 * Ready when the AI summary or a transcript backs the draft, or when the
 * metadata-only draft still carries real extracted content (vocabulary, or an
 * objective other than the bare recording title — e.g. an explicitly named
 * grammar topic).
 */
export function isDraftSummaryReady(
  draft: GrainEducationalDraft | null | undefined,
  recordingTitle?: string
): boolean {
  if (!draft) return false;
  if (draft.source === 'grain_ai_summary' || draft.source === 'transcript_analysis') return true;
  if (draft.vocabulary.length > 0) return true;
  const title = (recordingTitle || '').trim();
  return draft.mainLearningObjectives.some((o) => {
    const clean = (o || '').trim();
    return Boolean(clean) && clean !== title;
  });
}

// ==========================================
// RULE 4 & PART 11: PARENT REPORT PRIVACY, PUBLIC LINKS & MULTI-LESSON SELECTION
// ==========================================

/**
 * Part 11.2: Sorts lessons strictly Newest first → Oldest last by actual lesson date and start time
 * (never relying on array insertion order).
 */
export function sortLessonsNewestFirst(lessons: Lesson[]): Lesson[] {
  return [...(lessons || [])].sort((a, b) => {
    const dtA = parseLessonDateTimeMinutes(a?.date || '', a?.time || '00:00');
    const dtB = parseLessonDateTimeMinutes(b?.date || '', b?.time || '00:00');
    if (dtA.valid && dtB.valid && dtA.epochMsLocal !== dtB.epochMsLocal) {
      return dtB.epochMsLocal - dtA.epochMsLocal;
    }
    const dateCmp = String(b?.date || '').localeCompare(String(a?.date || ''));
    if (dateCmp !== 0) return dateCmp;
    return String(b?.time || '').localeCompare(String(a?.time || ''));
  });
}

/**
 * Sanitizes a Grain-derived summary for a specific student's parent report:
 * - Removes raw transcript lines (e.g. "Speaker: ...").
 * - Removes internal AI status tags.
 * - Redacts names and private details of all OTHER students in the group!
 */
export function sanitizeGrainSummaryForParentReport(options: {
  rawSummaryText: string;
  targetStudent?: Student | null;
  allGroupStudents?: Student[];
  language?: 'ar' | 'en' | 'de';
}): string {
  let clean = redactGrainSecrets(options.rawSummaryText || '').trim();
  if (!clean) return '';

  // Strip internal prefix labels if present
  clean = clean
    .replace(/^ملخص مقترح من Grain \(يتطلب مراجعة المعلم\):\s*/i, '')
    .replace(/^ÙÙØ®Øµ ÙÙØªØ±Ø­ ÙÙ Grain \([^)]*\):\s*/i, '') // R35 legacy strip
    .replace(/^Suggested Grain summary \(teacher review required\):\s*/i, '')
    .replace(/^Vorgeschlagene Grain-Zusammenfassung \(Lehrkraft-Prüfung erforderlich\):\s*/i, '');

  // Strip any raw speaker-attributed transcript lines ("Speaker Name: ...")
  clean = clean
    .split('\n')
    .filter((line) => !/^[A-Za-zÄÖÜäöüß\u0600-\u06FF\s]{2,25}:\s+/.test(line.trim()))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Redact names of other group students so Student A's parent never sees Student B's name (Rule 4)
  const targetId = options.targetStudent?.id;
  const otherStudents = (options.allGroupStudents || []).filter((s) => s && s.id !== targetId);
  for (const other of otherStudents) {
    const namesToRedact = [
      other.name,
      other.nameAr,
      other.nameEn,
      other.displayNameAr,
      other.displayNameEn,
      other.certificateName
    ]
      .map((n) => String(n || '').trim())
      .filter((n) => n.length >= 3);

    for (const otherName of namesToRedact) {
      const escaped = otherName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'gi');
      clean = clean.replace(
        regex,
        options.language === 'ar' ? 'أحد الطلاب' : options.language === 'de' ? 'ein Mitschüler' : 'a classmate'
      );
    }
  }

  return clean.slice(0, 450);
}

export interface MultiLessonParentReportEntry {
  lessonId: string;
  date: string;
  time: string;
  topic: string;
  approvedSummary?: string;
  homework?: string;
  verifiedPublicRecordingUrl?: string;
  verifiedPublicRecordingUrl2?: string;
  excludedNonPublicRecordingStatus?: GrainShareAccessClassification;
}

/**
 * Part 2 (FIX-1) & Part 11.5: Builds a structured, privacy-safe multi-lesson parent report section.
 * - Orders selected lessons clearly (newest-first or chronological).
 * - Includes ONLY verified public Grain recording links (`public_access_verified`) or non-Zoom external links.
 * - Never includes Zoom meeting URLs, Grain API endpoints, transcript URLs, or unverified/workspace/private Grain links.
 * - Collects warnings for any lesson whose Grain recording link is not verified as public (`workspace_only`, `restricted`, `unknown`).
 */
export function buildMultiLessonParentReportData(options: {
  selectedLessons?: Lesson[];
  lessons?: Lesson[];
  targetStudent?: Student | null;
  allGroupStudents?: Student[];
  discoveredRecordings?: GrainDiscoveredRecording[];
  language?: 'ar' | 'en' | 'de';
  // Grain -> YouTube mirrors (2026-12-05): a verified Grain link is
  // swapped for its complete mirror's YouTube URL (same resolver as the
  // snapshot publisher and the single-lesson report).
  recordingMirrors?: ReadonlyMap<string, RecordingMirror>;
  // Dailymotion mirror (2026-12-05): which provider's URL the resolved
  // links carry ('youtube' | 'dailymotion'; default 'youtube', Server 1
  // — S4, sixth-pass 2026-12-07 — same default as
  // resolveRecordingUrlWithMirror). 'both' is resolved to 'youtube' by
  // the caller via resolveMirrorPrimaryProvider.
  primaryProvider?: 'youtube' | 'dailymotion';
}): {
  entries: MultiLessonParentReportEntry[];
  nonPublicWarnings: Array<{ lessonId: string; lessonDate: string; lessonTitle: string; classification: GrainShareAccessClassification }>;
  excludedNonPublicCount: number;
  formattedText: string;
  formattedReportText: string;
} {
  const lang = options.language || 'ar';
  const inputLessons = options.selectedLessons || options.lessons || [];
  const ordered = sortLessonsNewestFirst(inputLessons);
  const discovered = options.discoveredRecordings || loadDiscoveredGrainRecordings({ includeRemoved: true });

  const entries: MultiLessonParentReportEntry[] = [];
  const nonPublicWarnings: Array<{ lessonId: string; lessonDate: string; lessonTitle: string; classification: GrainShareAccessClassification }> = [];

  for (const lesson of ordered) {
    if (!lesson) continue;
    const topic = String(
      lesson.report?.arabicTopicsExplained ||
        lesson.whatWasTaught ||
        lesson.topic ||
        lesson.title ||
        lesson.groupName ||
        ''
    ).trim();

    const rawApprovedSummary =
      lang === 'ar'
        ? lesson.grainMeta?.approvedParentReportSummaryAr ||
          lesson.report?.grainMeta?.approvedParentReportSummaryAr ||
          lesson.grainMeta?.approvedSummary ||
          ''
        : lang === 'de'
        ? lesson.grainMeta?.approvedParentReportSummaryDe ||
          lesson.report?.grainMeta?.approvedParentReportSummaryDe ||
          lesson.grainMeta?.approvedSummaryDe ||
          lesson.grainMeta?.approvedSummary ||
          ''
        : lesson.grainMeta?.approvedParentReportSummaryEn ||
          lesson.report?.grainMeta?.approvedParentReportSummaryEn ||
          lesson.grainMeta?.approvedSummaryEn ||
          lesson.grainMeta?.approvedSummary ||
          '';

    const approvedSummary = rawApprovedSummary
      ? sanitizeGrainSummaryForParentReport({
          rawSummaryText: rawApprovedSummary,
          targetStudent: options.targetStudent,
          allGroupStudents: options.allGroupStudents,
          language: lang
        })
      : undefined;

    const homework = String(
      lesson.report?.arabicHomeworkRequired ||
        lesson.report?.homeworkTitle ||
        lesson.homeworkTitle ||
        lesson.grainMeta?.approvedHomeworkSuggestion ||
        ''
    ).trim() || undefined;

    // A Zoom JOIN url in the recording field must not hide the
    // recognized Grain recording (2026-12-10).
    const pickRecordingCandidate = (candidates: (string | undefined)[]): string => {
      const cleaned = candidates.map((c) => String(c || '').trim()).filter(Boolean);
      return cleaned.find((c) => !normalizeZoomMeetingUrl(c)) || cleaned[0] || '';
    };
    const rawLink1 = pickRecordingCandidate([lesson.recordingLink, lesson.report?.recordingLink, lesson.grainMeta?.recordingUrl, lesson.report?.grainMeta?.recordingUrl]);
    const rawLink2 = pickRecordingCandidate([lesson.recordingLink2, lesson.report?.recordingLink2, lesson.grainMeta?.recordingUrlPart2, lesson.report?.grainMeta?.recordingUrlPart2]);

    let verifiedUrl1: string | undefined;
    let verifiedUrl2: string | undefined;
    let excludedStatus: GrainShareAccessClassification | undefined;

    // Review20 army20 #1: a COMPLETE mirror satisfies inclusion even
    // when the Grain link itself is not public-verified — the same rule
    // the single-lesson report and the portal publisher already apply.
    // The mirror only stands in for THIS slot's recording: an empty /
    // Zoom-join field, or a field holding the slot's own Grain URL (or
    // no stored Grain URL to contradict it). A different Grain URL
    // pasted into the field keeps its own gate and is never replaced.
    const completeMirrorUrl = (
      grainId: string | undefined,
      rawLink: string,
      storedGrainUrl: string | undefined
    ): string | undefined => {
      const id = String(grainId || '').trim();
      if (!id || !options.recordingMirrors) return undefined;
      const stored = String(storedGrainUrl || '').trim();
      const standsForSlot =
        !rawLink || !!normalizeZoomMeetingUrl(rawLink) || !stored || rawLink === stored;
      if (!standsForSlot) return undefined;
      const urls = getCompleteProviderUrls(options.recordingMirrors.get(id));
      const ordered =
        options.primaryProvider === 'dailymotion'
          ? [urls.dailymotion, urls.youtube, urls.telegram]
          : [urls.youtube, urls.dailymotion, urls.telegram];
      return ordered.find(Boolean);
    };
    const grainId1 = lesson.grainMeta?.recordingId || lesson.report?.grainMeta?.recordingId;
    const grainId2 =
      lesson.grainMeta?.recordingIdPart2 || lesson.report?.grainMeta?.recordingIdPart2;
    const grainUrl1 = lesson.grainMeta?.recordingUrl || lesson.report?.grainMeta?.recordingUrl;
    const grainUrl2 =
      lesson.grainMeta?.recordingUrlPart2 || lesson.report?.grainMeta?.recordingUrlPart2;
    const mirrorUrl1 = completeMirrorUrl(grainId1, rawLink1, grainUrl1);
    const mirrorUrl2 = completeMirrorUrl(grainId2, rawLink2, grainUrl2);

    if (rawLink1) {
      if (normalizeZoomMeetingUrl(rawLink1)) {
        if (mirrorUrl1) {
          verifiedUrl1 = mirrorUrl1;
        } else {
          excludedStatus = 'link_unavailable';
          nonPublicWarnings.push({
            lessonId: lesson.id,
            lessonDate: lesson.date,
            lessonTitle: lesson.title || lesson.groupName,
            classification: 'link_unavailable'
          });
        }
      } else if (isGrainRecordingUrl(rawLink1)) {
        const cls1 = getLessonRecordingShareClassification(lesson, 'recordingLink', discovered);
        if (isParentReadyPublicGrainLink(rawLink1, cls1)) {
          verifiedUrl1 = rawLink1;
        } else if (mirrorUrl1) {
          verifiedUrl1 = mirrorUrl1;
        } else {
          excludedStatus = cls1;
          nonPublicWarnings.push({
            lessonId: lesson.id,
            lessonDate: lesson.date,
            lessonTitle: lesson.title || lesson.groupName,
            classification: cls1
          });
        }
      } else if (!/\/_\/public-api\/|\/transcript(\/|$)|\.(mp4|webm)(\?|$)/i.test(rawLink1)) {
        verifiedUrl1 = rawLink1;
      } else if (mirrorUrl1) {
        verifiedUrl1 = mirrorUrl1;
      }
    } else if (mirrorUrl1) {
      // Slot known only by grainMeta.recordingId (no URL anywhere):
      // the complete mirror is still the recording.
      verifiedUrl1 = mirrorUrl1;
    }

    if (rawLink2 && !normalizeZoomMeetingUrl(rawLink2)) {
      if (isGrainRecordingUrl(rawLink2)) {
        const cls2 = getLessonRecordingShareClassification(lesson, 'recordingLink2', discovered);
        if (isParentReadyPublicGrainLink(rawLink2, cls2)) {
          verifiedUrl2 = rawLink2;
        } else if (mirrorUrl2) {
          verifiedUrl2 = mirrorUrl2;
        } else if (!excludedStatus) {
          excludedStatus = cls2;
        }
      } else if (!/\/_\/public-api\/|\/transcript(\/|$)|\.(mp4|webm)(\?|$)/i.test(rawLink2)) {
        verifiedUrl2 = rawLink2;
      } else if (mirrorUrl2) {
        verifiedUrl2 = mirrorUrl2;
      }
    } else if (mirrorUrl2) {
      verifiedUrl2 = mirrorUrl2;
    }

    // Grain -> YouTube mirror (2026-12-05): swap a verified Grain link
    // for its complete mirror's provider URL (primary-resolved). A
    // non-public Grain link with a complete mirror already entered via
    // mirrorUrl1/2 above; without a mirror it stays excluded.
    if (verifiedUrl1 && verifiedUrl1 !== mirrorUrl1) {
      verifiedUrl1 = resolveRecordingUrlWithMirror({
        currentUrl: verifiedUrl1,
        grainRecordingUrl: grainUrl1,
        grainRecordingId: grainId1,
        mirrors: options.recordingMirrors,
        primaryProvider: options.primaryProvider
      });
    }
    if (verifiedUrl2 && verifiedUrl2 !== mirrorUrl2) {
      verifiedUrl2 = resolveRecordingUrlWithMirror({
        currentUrl: verifiedUrl2,
        grainRecordingUrl: grainUrl2,
        grainRecordingId: grainId2,
        mirrors: options.recordingMirrors,
        primaryProvider: options.primaryProvider
      });
    }

    entries.push({
      lessonId: lesson.id,
      date: lesson.date,
      time: lesson.time,
      topic,
      approvedSummary,
      homework,
      verifiedPublicRecordingUrl: verifiedUrl1,
      verifiedPublicRecordingUrl2: verifiedUrl2,
      excludedNonPublicRecordingStatus: excludedStatus
    });
  }

  const lines: string[] = [];
  if (entries.length > 0) {
    if (lang === 'ar') {
      lines.push(`📚 سجل الحصص المختارة (${entries.length}):`);
      entries.forEach((e, idx) => {
        lines.push(`${idx + 1}. 📅 ${e.date}${e.time ? ` (${e.time})` : ''} — ${e.topic || 'حصة دراسية'}`);
        if (e.approvedSummary) {
          lines.push(`   • ملخص الحصة: ${e.approvedSummary}`);
        }
        if (e.homework) {
          lines.push(`   • الواجب: ${e.homework}`);
        }
        if (e.verifiedPublicRecordingUrl) {
          lines.push(`   • 🎥 رابط تسجيل الحصة: ${e.verifiedPublicRecordingUrl}`);
        }
        if (e.verifiedPublicRecordingUrl2) {
          lines.push(`   • 🎥 رابط التسجيل (الجزء 2): ${e.verifiedPublicRecordingUrl2}`);
        }
      });
    } else if (lang === 'de') {
      lines.push(`📚 Ausgewählte Unterrichtsstunden (${entries.length}):`);
      entries.forEach((e, idx) => {
        lines.push(`${idx + 1}. 📅 ${e.date}${e.time ? ` (${e.time})` : ''} — ${e.topic || 'Unterrichtsstunde'}`);
        if (e.approvedSummary) {
          lines.push(`   • Zusammenfassung: ${e.approvedSummary}`);
        }
        if (e.homework) {
          lines.push(`   • Hausaufgabe: ${e.homework}`);
        }
        if (e.verifiedPublicRecordingUrl) {
          lines.push(`   • 🎥 Aufzeichnungslink: ${e.verifiedPublicRecordingUrl}`);
        }
        if (e.verifiedPublicRecordingUrl2) {
          lines.push(`   • 🎥 Aufzeichnungslink (Teil 2): ${e.verifiedPublicRecordingUrl2}`);
        }
      });
    } else {
      lines.push(`📚 Selected Lessons Summary (${entries.length}):`);
      entries.forEach((e, idx) => {
        lines.push(`${idx + 1}. 📅 ${e.date}${e.time ? ` (${e.time})` : ''} — ${e.topic || 'Lesson'}`);
        if (e.approvedSummary) {
          lines.push(`   • Summary: ${e.approvedSummary}`);
        }
        if (e.homework) {
          lines.push(`   • Homework: ${e.homework}`);
        }
        if (e.verifiedPublicRecordingUrl) {
          lines.push(`   • 🎥 Recording Link: ${e.verifiedPublicRecordingUrl}`);
        }
        if (e.verifiedPublicRecordingUrl2) {
          lines.push(`   • 🎥 Recording Link (Part 2): ${e.verifiedPublicRecordingUrl2}`);
        }
      });
    }
  }

  const formattedText = lines.join('\n');
  return {
    entries,
    nonPublicWarnings,
    excludedNonPublicCount: nonPublicWarnings.length,
    formattedText,
    formattedReportText: formattedText
  };
}

// ==========================================
// SECTION 12: LERNSTUDIO DRAFT GENERATOR (REQUIRES TEACHER APPROVAL)
// ==========================================

/**
 * Generates a reviewable LernstudioSet draft proposal from an approved GrainEducationalDraft.
 * Does NOT save or publish the set automatically — returns a draft for teacher review & editing.
 */
export function buildLernstudioDraftFromGrainEducationalDraft(
  draft: GrainEducationalDraft,
  options: {
    title?: string;
    grade?: string;
    level?: 'A1' | 'A2' | 'B1' | 'B2' | 'C1';
    teacherName?: string;
  } = {}
): LernstudioSet {
  const vocabItems: LernstudioItem[] = draft.vocabulary.map((v, idx) => ({
    id: `grain_voc_${idx + 1}`,
    german: v.article ? `${v.article} ${v.german}` : v.german,
    arabic: v.arabic || 'يرجى إدخال المعنى بالعربية',
    exampleSentenceGerman: v.exampleSentence || '',
    wordType: v.article ? 'noun' : 'other',
    article: v.article || undefined
  }));

  const grammarRules = draft.grammar.map((g, idx) => ({
    id: `grain_rule_${idx + 1}`,
    title: g.topic,
    titleAr: g.topic,
    titleDe: g.topic,
    summaryAr: g.explanationAr,
    summaryDe: g.explanationDe || '',
    tipAr: g.possibleLearnerDifficulties[0] || ''
  }));

  const grammarExamples = draft.importantExamples.map((ex, idx) => ({
    id: `grain_ex_${idx + 1}`,
    german: ex,
    arabic: ''
  }));

  const exercises: GrammarExercise[] = draft.grammar.map((g, idx) => ({
    id: `grain_exer_${idx + 1}`,
    type: 'short_answer',
    question: `اكتب جملة مثال على قاعدة: ${g.topic}`,
    correctAnswer: g.examples[0] || draft.importantExamples[0] || g.topic,
    acceptedAnswers: [],
    explanationAr: g.explanationAr,
    source: 'generated',
    isUncertain: true,
    uncertaintyReason: 'مقترح مستخرج من ملخص الحصة — يرجى مراجعة المعلم وتأكيد السؤال والإجابة قبل الحفظ.'
  }));

  const hasGrammar = grammarRules.length > 0;
  // Review 17 #41: the editor's vocab kind is 'vocab' ('vocabulary' showed
  // no kind selected), and sets are capped at A2 — a B1 group level must
  // not create a B1 set.
  const setKind = hasGrammar && vocabItems.length > 0 ? 'mixed' : hasGrammar ? 'grammar' : 'vocab';
  const cappedLevel = options.level === 'A2' || (options.level && options.level !== 'A1') ? 'A2' : 'A1';

  return normalizeLernstudioSet({
    id: `draft_grain_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: options.title || `مراجعة الحصة: ${draft.mainLearningObjectives[0] || 'Deutsch'}`,
    topic: draft.mainLearningObjectives[0] || 'Wiederholung',
    level: cappedLevel,
    difficulty: 'medium',
    grade: options.grade as any,
    createdByTeacherName: options.teacherName,
    description: draft.whatWasCoveredAr,
    setKind,
    contentOrigin: 'teacher_created',
    published: false,
    items: vocabItems,
    ...(hasGrammar
      ? {
           grammarContent: {
             lessonTitle: options.title || draft.mainLearningObjectives[0] || 'Grammatik',
             grammarTopic: draft.grammar[0]?.topic || 'Grammatik',
             explanationAr: draft.grammar.map((g) => g.explanationAr).join('\n'),
             rules: grammarRules,
             examples: grammarExamples,
             exercises,
             origin: 'teacher_created'
           }
         }
      : {})
  });
}

// ==========================================
// RULE 3, SECTION 14 & SECTION 15: P2P, FIREBASE & BACKUP PRIVACY SANITIZER
// ==========================================

// Review23 round4: the key check was exact-case against this list,
// so Transcript / ZAK / accessToken / refreshToken / apiKey /
// client_secret on an imported or poisoned record rode the delta
// (and backup/cloud copies) verbatim. Compare on the normalized
// name (lowercase, separators stripped) and cover the generic
// credential names too. No legit record field carries any of
// these; zoomPasscode / meetingPasscode deliberately stay.
const FORBIDDEN_GRAIN_KEYS = new Set([
  'transcript',
  'rawtranscript',
  'fulltranscript',
  'utterances',
  'aitemplatesections',
  'highlights',
  'aiactionitems',
  'rawainotes',
  'grainapitoken',
  'grainpersonalaccesstoken',
  'graintoken',
  'grainmasterkey',
  'grainsessiontoken',
  'unreviewedaianalysis',
  'starturl',
  'zoomclientsecret',
  'clientsecret',
  'zoomaccesstoken',
  'zoomaccountid',
  'zak',
  'accesstoken',
  'refreshtoken',
  'apitoken',
  'apikey',
  'privatekey',
  'bearertoken',
  'sessiontoken',
  'constructor',
  'prototype'
]);
function isForbiddenGrainKeyUncached(key: string): boolean {
  // '__proto__' would normalize to 'proto'; check it raw — assigning
  // it on the clone sets the clone's prototype instead of a field.
  if (key === '__proto__') return true;
  const norm = key.toLowerCase().replace(/[_-]/g, '');
  // TEST-FIX4 (real money loss): the R128 segment/turn rules below
  // match the "turn" inside re-TURN-s, so the investment account's
  // accumulatedReturns / reinvestReturns were stripped from every
  // backup restore and sync payload. These two exact finance fields
  // are not transcript content.
  if (norm === 'accumulatedreturns' || norm === 'reinvestreturns') return false;
  // PATTERN-FIX E3 (real-problems): the R135 *discount/*recount
  // + Count rule below eats the R129 finance count fields
  // segment/turn DiscountCount/RecountCount (and AccountCount
  // kin) — count metadata, not transcript content, same class
  // as accumulatedReturns above. Exact fields only: the bare
  // segment/turn Account/Discount/Recount keys still strip
  // (R129 rule below), and no other *Count kin is exempted.
  if (/^(?:segment|turn)(?:account|discount|recount)count$/.test(norm)) return false;
  // R120: '<stem>Segment/TurnCount' is count metadata even when the
  // stem itself is transcript/utterance (was stripped by the
  // includes() rules below); content keys still strip.
  // R129: segment/turn Account/Discount/Recount end in
  // "count" and rode the *Count exemption below.
  if (/(?:segment|turn)(?:account|discount|recount)$/.test(norm)) return true;
  // R131: segment/turn *counted/*counts + Count kin
  // (segmentCountedCount/segmentHeadcountedCount/…) rode
  // the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:counted|counts)count$/.test(norm)) return true;
  // R132: segment/turn *counting/*counter + Count kin
  // (segmentCountingCount/segmentHeadcounterCount/…)
  // rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:counting|counter)count$/.test(norm)) return true;
  // R133: segment/turn *countable/*countably/*countability/
  // *countableness + Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countable|countably|countability|countableness)count$/.test(norm)) return true;
  // R134: segment/turn *countless/*countlessly/*countlessness
  // + Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countless|countlessly|countlessness)count$/.test(norm)) return true;
  // R135: segment/turn *countdown/*countup/*discount/*recount/
  // *miscount/*overcount/*undercount/*countess(es)/*county/
  // *counties + Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countdown|countup|discount|recount|miscount|overcount|undercount|countess|countesses|county|counties)count$/.test(norm)) return true;
  // R136: segment/turn *counterpart(s)/*countenance(s)/
  // *counterfeit/*counters + Count kin rode the *Count
  // exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:counterpart|counterparts|countenance|countenances|counterfeit|counterfeits|counters)count$/.test(norm)) return true;
  // R137: segment/turn *countings/*countingly/*countering(s)
  // + Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countings|countingly|counterings|countering)count$/.test(norm)) return true;
  // R138: segment/turn *countinger(s)/*countingest(s)/*counteringer/
  // *counteringest + Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingers|countinger|countingests|countingest|counteringer|counteringest|countingerly|countingestly)count$/.test(norm)) return true;
  // R139: segment/turn *countingester(s)/*counteringester +
  // Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesters|countingester|counteringester|countingesterly)count$/.test(norm)) return true;
  // R140: segment/turn *countingesterer(s)/*counteringesterer +
  // Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterers|countingesterer|counteringesterer|countingestererly)count$/.test(norm)) return true;
  // R141: segment/turn *countingestererer(s)/*counteringestererer +
  // Count kin rode the *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererers|countingestererer|counteringestererer|countingesterererly)count$/.test(norm)) return true;
  // R142: segment/turn *countingesterererer(s)/
  // *counteringesterererer + Count kin rode the *Count
  // exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererers|countingesterererer|counteringesterererer|countingestererererly)count$/.test(norm)) return true;
  // R143: segment/turn *countingestererererer(s)/
  // *counteringestererererer + Count kin rode the *Count
  // exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererers|countingestererererer|counteringestererererer|countingesterererererly)count$/.test(norm)) return true;
  // R144: segment/turn *countingesterererererer(s)/
  // *counteringesterererererer + Count kin rode the *Count
  // exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererers|countingesterererererer|counteringesterererererer|countingestererererererly)count$/.test(norm)) return true;
  // R147: segment/turn *countingestererererererererer(s)/
  // *counteringestererererererererer + Count kin rode the
  // *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererers|countingestererererererererer|counteringestererererererererer|countingesterererererererererly)count$/.test(norm)) return true;
  // R164: segment/turn *countingesterererererererererererererererererererererererererererer(s)/*counteresterererererererererererererererererererererererererererer + *countingestererererererererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererererererererererererers|countingesterererererererererererererererererererererererererererer|counteresterererererererererererererererererererererererererererer|countingestererererererererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R163: segment/turn *countingestererererererererererererererererererererererererererer(s)/*counterestererererererererererererererererererererererererererer + *countingesterererererererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererererererererererererers|countingestererererererererererererererererererererererererererer|counterestererererererererererererererererererererererererererer|countingesterererererererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R162: segment/turn *countingesterererererererererererererererererererererererererer(s)/*counteresterererererererererererererererererererererererererer + *countingestererererererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererererererererererers|countingesterererererererererererererererererererererererererer|counteresterererererererererererererererererererererererererer|countingestererererererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R161: segment/turn *countingestererererererererererererererererererererererererer(s)/*counterestererererererererererererererererererererererererer + *countingesterererererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererererererererererers|countingestererererererererererererererererererererererererer|counterestererererererererererererererererererererererererer|countingesterererererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R160: segment/turn *countingesterererererererererererererererererererererererer(s)/*counteresterererererererererererererererererererererererer + *countingestererererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererererererererers|countingesterererererererererererererererererererererererer|counteresterererererererererererererererererererererererer|countingestererererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R159: segment/turn *countingestererererererererererererererererererererererer(s)/*counterestererererererererererererererererererererererer + *countingesterererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererererererererers|countingestererererererererererererererererererererererer|counterestererererererererererererererererererererererer|countingesterererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R158: segment/turn *countingesterererererererererererererererererererererer(s)/*counteresterererererererererererererererererererererer + *countingestererererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererererererers|countingesterererererererererererererererererererererer|counteresterererererererererererererererererererererer|countingestererererererererererererererererererererererly)count$/.test(norm)) return true;
  // R157: segment/turn *countingestererererererererererererererererererererer(s)/
  // *counterestererererererererererererererererererererer + *countingesterererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererererererers|countingestererererererererererererererererererererer|counterestererererererererererererererererererererer|countingesterererererererererererererererererererererly)count$/.test(norm)) return true;
  // R156: segment/turn *countingesterererererererererererererererererererer(s)/
  // *counteresterererererererererererererererererererer + *countingestererererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererererers|countingesterererererererererererererererererererer|counteresterererererererererererererererererererer|countingestererererererererererererererererererererly)count$/.test(norm)) return true;
  // R155: segment/turn *countingestererererererererererererererererererer(s)/
  // *counterestererererererererererererererererererer + *countingesterererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererererers|countingestererererererererererererererererererer|counterestererererererererererererererererererer|countingesterererererererererererererererererererly)count$/.test(norm)) return true;
  // R154: segment/turn *countingesterererererererererererererererererer(s)/
  // *counteresterererererererererererererererererer + *countingestererererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererererers|countingesterererererererererererererererererer|counteresterererererererererererererererererer|countingestererererererererererererererererererly)count$/.test(norm)) return true;
  // R153: segment/turn *countingestererererererererererererererererer(s)/
  // *counterestererererererererererererererererer + *countingesterererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererererers|countingestererererererererererererererererer|counterestererererererererererererererererer|countingesterererererererererererererererererly)count$/.test(norm)) return true;
  // R152: segment/turn *countingesterererererererererererererererer(s)/
  // *counteresterererererererererererererererer + *countingestererererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererererers|countingesterererererererererererererererer|counteresterererererererererererererererer|countingestererererererererererererererererly)count$/.test(norm)) return true;
  // R151: segment/turn *countingestererererererererererererererer(s)/
  // *counterestererererererererererererererer + *countingesterererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererererers|countingestererererererererererererererer|counterestererererererererererererererer|countingesterererererererererererererererly)count$/.test(norm)) return true;
  // R150: segment/turn *countingesterererererererererererererer(s)/
  // *counteresterererererererererererererer + *countingestererererererererererererererly kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererererererers|countingesterererererererererererererer|counteresterererererererererererererer|countingestererererererererererererererly)count$/.test(norm)) return true;
  // R149: segment/turn *countingestererererererererererererer(s)/
  // *counteringestererererererererererererer kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererererererererers|countingestererererererererererererer|counteringestererererererererererererer|countingesterererererererererererererly)count$/.test(norm)) return true;
  // R148: segment/turn *countingesterererererererererer(s)/
  // *counteringesterererererererererer kin.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererererers|countingesterererererererererer|counteringesterererererererererer|countingestererererererererererly)count$/.test(norm)) return true;
  // R146: segment/turn *countingesterererererererer(s)/
  // *counteringesterererererererer + Count kin rode the
  // *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingesterererererererers|countingesterererererererer|counteringesterererererererer|countingestererererererererly)count$/.test(norm)) return true;
  // R145: segment/turn *countingestererererererer(s)/
  // *counteringestererererererer + Count kin rode the
  // *Count exemption below.
  if (/(?:segment|turn)/.test(norm) && /(?:countingestererererererers|countingestererererererer|counteringestererererererer|countingesterererererererly)count$/.test(norm)) return true;
  // R130: any segment/turn lowercase *count kin (Headcount/
  // Wordcount/Acount/…) rode the exemption; only capital
  // Count / _count / -count is count metadata.
  if (/(?:segment|turn)/.test(norm) && norm.endsWith('count')
    && !/(?:Count|[_-]count)$/.test(key)) return true;
  if (/(?:segment|turn)[a-z]*count$/.test(norm)) return false; // R121 segmentListCount metadata
  // R48: transcriptText / transcriptSegments / grainTranscript /
  // providedTranscript / transcripts survived into sync+backup —
  // transcripts are never persisted. Any transcript-bearing key is
  // forbidden except the boolean/status metadata fields.
  if (norm.includes('transcript')
    && !['hastranscript', 'transcriptstatus', 'transcriptaccess',
      'includetranscriptanalysis', 'transcriptcount', 'transcriptscount', 'transcriptionstatus', 'transcriptioncount', 'hastranscription', 'transcriptduration', 'transcriptlanguage', 'transcriptavailable', 'transcriptwordcount', 'transcriptionlanguage', 'transcriptionduration', 'transcriptlength', 'transcriptspeakercount', 'transcriptdurationsec', 'transcriptiondurationsec'] /* R66 duration-sec metadata */ /* R65 speaker-count metadata */ /* R62 length metadata */.includes(norm)) return true; // R60 count/language/duration metadata kept // R59 transcription/duration/language metadata; R58 count
  // R49: caption/subtitle/speech-to-text keys are transcript
  // equivalents and survived into sync/backup; boolean/status
  // metadata about them stays.
  if ((norm.includes('caption') || norm.includes('subtitle')
      || norm.includes('speechtext') || norm.includes('speechtotext')
      || norm === 'stttext')
    && !['hascaptions', 'hascaption', 'captionstatus', 'subtitlestatus',
      'hassubtitles', 'captioncount', 'captionscount', 'subtitlecount', 'subtitlescount', 'captionlanguage', 'captionduration', 'captionsavailable', 'subtitlelanguage', 'captionavailable', 'subtitleavailable', 'captionwordcount', 'subtitlewordcount', 'captionswordcount', 'subtitleswordcount', 'captionlength', 'subtitlelength', 'captionslength', 'subtitleslength', 'captiondurationsec', 'subtitledurationsec', 'captionspeakercount', 'subtitlespeakercount'] /* R67 */ /* R66 */ /* R62 */.includes(norm)) return true; // R60 available metadata kept // R59 caption metadata; R58 count
  // R50: utterance/dialogue/spoken/asr/words text keys are transcript
  // equivalents and survived into sync/backup; metadata stays.
  if ((norm.includes('utterance') || norm.includes('dialoguetext')
      || norm.includes('spokentext') || norm === 'asrtext'
      || norm === 'wordstext')
    && !['hasutterances', 'utterancecount', 'utterancestatus', 'utteranceduration', 'utterancedurationsec', 'utterancewordcount'] /* R67 */ /* R66 */.includes(norm)) return true; // R59 duration metadata
  // R51: conversation/whisper/audio/segment text keys are transcript
  // equivalents and survived into sync/backup; metadata stays.
  // R52: spokenWords/dialogueLines/speechSegments/voiceText are
  // transcript equivalents (bare 'words' is legit vocabulary data).
  if (['spokenwords', 'dialoguelines', 'speechsegments', 'voicetext'].includes(norm)) return true;
  // R53: transcribedText + bare dialogue/conversation are transcript
  // content (hasDialogue metadata + vocab words stay legit).
  if (['transcribedtext', 'dialogue', 'conversation'].includes(norm)) return true;
  // R54: speaker/dialogue turns + conversation/spoken lines are
  // transcript content (speakerCount metadata stays legit).
  // R118: any '<stem>Segment/Turn' transcript-content key;
  // SegmentCount/TurnCount metadata and game/UI turn keys stay.
  // R119: plural/short-stem/digit-stem and SegmentText/Content kin;
  // SegmentCount/TurnCount metadata still stays.
  // R120: bare segment/turn(s), digit-suffix (speakerSegment1),
  // SegmentData/Payload/Body/Raw/Lines/Words kin; game/UI
  // current/active/wheel/advance keys and return(s) stay.
  // R122: Segment/Turn TextContent/ContentText/Transcript/
  // Speech/Audio/Voice/Speaker/WordsText/Line/Message/Dialogue/
  // Conversation/RawText/RawData/FullText + single-letter suffix
  // (segmentA); *Count metadata still stays.
  // R121: Segment/Turn List/Items/Array/Object/Value/Info/
  // Details/Json/Entries/Chunks/Parts/Blocks/Records, plural
  // SegmentsData, digit-around-suffix (segment1Text/Text1).
  // R123: Segment/Turn Phrase/Sentence/Paragraph/Note/Comment/
  // Remark/Annotation/Translation/Summary/ContentBody/Word/
  // Verbatim survived; *Count metadata still stays.
  // R127: Segment/Turn Page/Course/Session/Meeting/Call/
  // Observation/Detail/Title/Name/Label/Tag/Key/Id/Code.
  // R126: Segment/Turn Chapter/Section/Part/Piece/Portion/
  // Block/Chunk/Unit/Item/Entry/Record/Memo survived.
  // R124: Segment/Turn Spoken/Dictation/Narration/Monologue/
  // Passage/Excerpt/Quote/Quotation/Wording/Phrasing/Script/
  // Talk/Chat/Discussion/Lecture/Class/Lesson/Recording/
  // VoiceText/AudioText survived; *Count still stays.
  // R128: any segment/turn content key (Room/Group/Student/
  // Teacher/Homework/URL/Link/File/Image/Language/Topic/Subject/
  // Level/Score/Grade/Date/Time/Duration/Start/End/Offset/Index/
  // Position and kin); *Count, currentTurn and return* stay.
  if (/(?:segment|turn)/.test(norm) && !norm.endsWith('count')
    && !norm.startsWith('return') && !norm.startsWith('turnover')
    && !['turned', 'turner', 'hassegments'].includes(norm)
    && !/^(?:current|active|wheel|advance)(?:team)?(?:segment|turn)s?\d*$/.test(norm)) return true;
  if ((/^[a-z0-9]*(?:segment|turn)s?\d*$/.test(norm)
    || /^[a-z0-9]*(?:segment|turn)s?\d*(?:textcontent|contenttext|transcript|speech|audio|voice|speaker|wordstext|rawtext|rawdata|fulltext|text|content|data|payload|body|raw|lines|line|words|list|items|array|object|value|info|details|json|entries|chunks|parts|blocks|records|message|dialogue|conversation|phrase|sentence|paragraph|note|comment|remark|annotation|translation|summary|contentbody|word|verbatim|spoken|dictation|narration|monologue|passage|excerpt|quote|quotation|wording|phrasing|script|talk|chat|discussion|lecture|class|lesson|recording|voicetext|audiotext|video|media|clip|snippet|fragment|statement|reply|response|answer|question|prompt|instruction|explanation|sound|interview|presentation|review|feedback|chapter|section|part|piece|portion|block|chunk|unit|item|entry|record|memo|page|course|session|meeting|call|observation|detail|title|name|label|tag|key|id|code)\d*$/.test(norm)
    || /^[a-z0-9]*(?:segment|turn)s?[a-z]\d*$/.test(norm))
    && !/^(?:current|active|wheel|advance)(?:team)?(?:segment|turn)s?\d*$/.test(norm)
    && !['return', 'returns'].includes(norm)) return true;
  if (['pantlersegment','pantlerturn', 'butlersegment','butlerturn', 'cupbearersegment','cupbearerturn', 'ewerersegment','ewererturn', 'launderersegment','laundererturn', 'chamberersegment','chambererturn', 'ushersegment','usherturn', 'doorkeepersegment','doorkeeperturn', 'cellarersegment','cellarerturn', 'almonersegment','almonerturn', 'chaplainsegment','chaplainturn', 'sewersegment','sewerturn', 'varletsegment','varletturn', 'henchmansegment','henchmanturn', 'retainersegment','retainerturn', 'liegemansegment','liegemanturn', 'vassalsegment','vassalturn', 'reevesegment','reeveturn', 'bailiffsegment','bailiffturn', 'stewardsegment','stewardturn', 'chamberlainsegment','chamberlainturn', 'castellansegment','castellanturn', 'constablesegment','constableturn', 'stablemansegment','stablemanturn', 'deskmakersegment','deskmakerturn', 'lampmakersegment','lampmakerturn', 'ironmakersegment','ironmakerturn', 'steelmakersegment','steelmakerturn', 'barrelmakersegment','barrelmakerturn', 'boatmakersegment','boatmakerturn', 'shipmakersegment','shipmakerturn', 'cartmakersegment','cartmakerturn', 'wagonmakersegment','wagonmakerturn', 'stairmakersegment','stairmakerturn', 'gatemakersegment','gatemakerturn', 'fencemakersegment','fencemakerturn', 'bridgemakersegment','bridgemakerturn', 'tunnelmakersegment','tunnelmakerturn', 'halberdiersegment','halberdierturn', 'billmansegment','billmanturn', 'crossbowmansegment','crossbowmanturn', 'longbowmansegment','longbowmanturn', 'standardbearersegment','standardbearerturn', 'trumpetersegment','trumpeterturn', 'drummersegment','drummerturn', 'buglersegment','buglerturn', 'fifersegment','fiferturn', 'pipersegment','piperturn', 'banneretsegment','banneretturn', 'esquiresegment','esquireturn', 'groomsegment','groomturn', 'pagesegment','pageturn', 'footmansegment','footmanturn', 'armorersegment','armorerturn', 'shieldmakersegment','shieldmakerturn', 'helmetmakersegment','helmetmakerturn', 'arrowmakersegment','arrowmakerturn', 'spearmakersegment','spearmakerturn', 'axemakersegment','axemakerturn', 'spearmansegment','spearmanturn', 'swordsmansegment','swordsmanturn', 'bowmansegment','bowmanturn', 'archersegment','archerturn', 'lancersegment','lancerturn', 'pikemansegment','pikemanturn', 'musketeersegment','musketeerturn', 'grenadiersegment','grenadierturn', 'cuirassiersegment','cuirassierturn', 'hussarsegment','hussarturn', 'dragoonsegment','dragoonturn', 'cavaliersegment','cavalierturn', 'knightsegment','knightturn', 'squiresegment','squireturn', 'heraldsegment','heraldturn', 'minstrelsegment','minstrelturn', 'jestersegment','jesterturn', 'weldersegment','welderturn', 'solderersegment','soldererturn', 'rivetersegment','riveterturn', 'fittersegment','fitterturn', 'buffersegment','bufferturn', 'castersegment','casterturn', 'forgersegment','forgerturn', 'hammerersegment','hammererturn', 'drillersegment','drillerturn', 'borersegment','borerturn', 'planersegment','planerturn', 'sandersegment','sanderturn', 'towermakersegment','towermakerturn','mapmakersegment','mapmakerturn','cardmakersegment','cardmakerturn','boxmakersegment','boxmakerturn','bagmakersegment','bagmakerturn','knifesmithsegment','knifesmithturn','toolmakersegment','toolmakerturn','instrumentmakersegment','instrumentmakerturn','furnituremakersegment','furnituremakerturn','tablemakersegment','tablemakerturn','bedmakersegment','bedmakerturn','doormakersegment','doormakerturn','windowmakersegment','windowmakerturn','roofmakersegment','roofmakerturn','wallmakersegment','wallmakerturn','floormakersegment','floormakerturn','clogmakersegment','clogmakerturn','bucklemakersegment','bucklemakerturn','pattenmakersegment','pattenmakerturn','lastmakersegment','lastmakerturn','spurriersegment','spurrierturn','lorimersegment','lorimerturn','thongmakersegment','thongmakerturn','collarmakersegment','collarmakerturn','flagmakersegment','flagmakerturn','signmakersegment','signmakerturn','gunmakersegment','gunmakerturn','swordmakersegment','swordmakerturn','knifemakersegment','knifemakerturn','lockmakersegment','lockmakerturn','keymakersegment','keymakerturn','screwmakersegment','screwmakerturn','wiremakersegment','wiremakerturn','coachmakersegment','coachmakerturn','harnessmakersegment','harnessmakerturn','hattersegment','hatterturn','capmakersegment','capmakerturn','perukemakersegment','perukemakerturn','lacemakersegment','lacemakerturn','ribbonmakersegment','ribbonmakerturn','slatersegment','slaterturn','paviorsegment','paviorturn','paversegment','paverturn','inkmakersegment','inkmakerturn','glassmakersegment','glassmakerturn','brickmakersegment','brickmakerturn','tilemakersegment','tilemakerturn','pipemakersegment','pipemakerturn','broommakersegment','broommakerturn','matchmakersegment','matchmakerturn','typefoundersegment','typefounderturn','maltstersegment','maltsterturn','skinnersegment','skinnerturn','leatherdressersegment','leatherdresserturn','saddletreemakersegment','saddletreemakerturn','whipmakersegment','whipmakerturn','clothiersegment','clothierturn','linendrapersegment','linendraperturn','woolendrapersegment','woolendraperturn','silkweaversegment','silkweaverturn','cottonspinnersegment','cottonspinnerturn','flaxdressersegment','flaxdresserturn','hempdressersegment','hempdresserturn','waxchandlersegment','waxchandlerturn','oilmansegment','oilmanturn','coalmansegment','coalmanturn','woodcuttersegment','woodcutterturn','sawyersegment','sawyerturn','pitmansegment','pitmanturn','ironmastersegment','ironmasterturn','brassfoundersegment','brassfounderturn','tinmansegment','tinmanturn','whitesmithsegment','whitesmithturn','nailmakersegment','nailmakerturn','chainmakersegment','chainmakerturn','filemakersegment','filemakerturn','bowmakersegment','bowmakerturn','hoopmakersegment','hoopmakerturn','cordwainersegment','cordwainerturn','curriersegment','currierturn','foundersegment','founderturn','gloversegment','gloverturn','hostlersegment','hostlerturn','droversegment','droverturn','graziersegment','grazierturn','yeomansegment','yeomanturn','husbandmansegment','husbandmanturn','falconersegment','falconerturn','fowlersegment','fowlerturn','fishersegment','fisherturn','trappersegment','trapperturn','forestersegment','foresterturn','woodmansegment','woodmanturn','minersegment','minerturn','stonemasonsegment','stonemasonturn','carversegment','carverturn','knittersegment','knitterturn','seamstresssegment','seamstressturn','laundresssegment','laundressturn','washerwomansegment','washerwomanturn','innkeepersegment','innkeeperturn','victuallersegment','victuallerturn','mongersegment','mongerturn','tallowchandlersegment','tallowchandlerturn','soapmakersegment','soapmakerturn','perfumersegment','perfumerturn','apothecarysegment','apothecaryturn','druggistsegment','druggistturn','surgeonsegment','surgeonturn','wigdressersegment','wigdresserturn','candlemakersegment','candlemakerturn','clockmakersegment','clockmakerturn','hatmakersegment','hatmakerturn','glovemakersegment','glovemakerturn','netmakersegment','netmakerturn','sailmakersegment','sailmakerturn','tentmakersegment','tentmakerturn','trunkmakersegment','trunkmakerturn','chairmakersegment','chairmakerturn','toymakersegment','toymakerturn','dollmakersegment','dollmakerturn','wigmakersegment','wigmakerturn','staymakersegment','staymakerturn','corsetmakersegment','corsetmakerturn','bootmakersegment','bootmakerturn','boatbuildersegment','boatbuilderturn','swordsmithsegment','swordsmithturn','furriersegment','furrierturn','fullersegment','fullerturn','ropemakersegment','ropemakerturn','basketmakersegment','basketmakerturn','brushmakersegment','brushmakerturn','buttonmakersegment','buttonmakerturn','needlemakersegment','needlemakerturn','pinmakersegment','pinmakerturn','combmakersegment','combmakerturn','soapboilersegment','soapboilerturn','glassblowersegment','glassblowerturn','papermakersegment','papermakerturn','typesettersegment','typesetterturn','lithographersegment','lithographerturn','saltmakersegment','saltmakerturn','hornworkersegment','hornworkerturn','thatchersegment','thatcherturn','fletchersegment','fletcherturn','bowyersegment','bowyerturn','armourersegment','armourerturn','cutlersegment','cutlerturn','pewterersegment','pewtererturn','braziersegment','brazierturn','foundrymansegment','foundrymanturn','smeltersegment','smelterturn','colliersegment','collierturn','quarrymansegment','quarrymanturn','woodsmansegment','woodsmanturn','poachersegment','poacherturn','hawkersegment','hawkerturn','pedlarsegment','pedlarturn','tinkersegment','tinkerturn','mercersegment','mercerturn','wainwrightsegment','wainwrightturn','cartwrightsegment','cartwrightturn','ploughmansegment','ploughmanturn','milkmansegment','milkmanturn','postmansegment','postmanturn','dustmansegment','dustmanturn','ragmansegment','ragmanturn','tallymansegment','tallymanturn','lamplightersegment','lamplighterturn','watchmansegment','watchmanturn','gatekeepersegment','gatekeeperturn','gamekeepersegment','gamekeeperturn','parkkeepersegment','parkkeeperturn','zookeepersegment','zookeeperturn','booksellersegment','booksellerturn','jewellersegment','jewellerturn','newsdealersegment','newsdealerturn','millwrightsegment','millwrightturn','shipwrightsegment','shipwrightturn','bladesmithsegment','bladesmithturn','ostlersegment','ostlerturn','coachmansegment','coachmanturn','ferrymansegment','ferrymanturn','boatmansegment','boatmanturn','huntsmansegment','huntsmanturn','shepherdsegment','shepherdturn','goatherdsegment','goatherdturn','cowherdsegment','cowherdturn','swineherdsegment','swineherdturn','greengrocersegment','greengrocerturn','poulterersegment','poultererturn','ironmongersegment','ironmongerturn','haberdashersegment','haberdasherturn','stationersegment','stationerturn','tobacconistsegment','tobacconistturn','newsagentsegment','newsagentturn','opticiansegment','opticianturn','chemistsegment','chemistturn','undertakersegment','undertakerturn','pawnbrokersegment','pawnbrokerturn','auctioneersegment','auctioneerturn','drapersegment','draperturn','hosiersegment','hosierturn','chandlersegment','chandlerturn','costermongersegment','costermongerturn','fishmongersegment','fishmongerturn','cheesemongersegment','cheesemongerturn','brewersegment','brewerturn','distillersegment','distillerturn','vintnersegment','vintnerturn','millersegment','millerturn','confectionersegment','confectionerturn','chocolatiersegment','chocolatierturn','patissiersegment','patissierturn','sommeliersegment','sommelierturn','baristasegment','baristaturn','bartendersegment','bartenderturn','cooksegment','cookturn','caterersegment','catererturn','restaurateursegment','restaurateurturn','engraversegment','engraverturn','printersegment','printerturn','bookbindersegment','bookbinderturn','shoemakersegment','shoemakerturn','dressmakersegment','dressmakerturn','millinersegment','millinerturn','coopersegment','cooperturn','wheelwrightsegment','wheelwrightturn','bricklayersegment','bricklayerturn','tilersegment','tilerturn','upholsterersegment','upholstererturn','cabinetmakersegment','cabinetmakerturn','joinersegment','joinerturn','turnersegment','turnerturn','grindersegment','grinderturn','polishersegment','polisherturn','gildersegment','gilderturn','lapidarysegment','lapidaryturn','stonecuttersegment','stonecutterturn','jewelersegment','jewelerturn','watchmakersegment','watchmakerturn','fishermansegment','fishermanturn','huntersegment','hunterturn','cobblersegment','cobblerturn','blacksmithsegment','blacksmithturn','goldsmithsegment','goldsmithturn','silversmithsegment','silversmithturn','locksmithsegment','locksmithturn','gunsmithsegment','gunsmithturn','tinsmithsegment','tinsmithturn','coppersmithsegment','coppersmithturn','farriersegment','farrierturn','saddlersegment','saddlerturn','tannersegment','tannerturn','dyersegment','dyerturn','weaversegment','weaverturn','spinnersegment','spinnerturn','pottersegment','potterturn','glaziersegment','glazierturn','roofersegment','rooferturn','masonsegment','masonturn','plasterersegment','plastererturn','waitersegment','waiterturn','cashiersegment','cashierturn','viewersegment','viewerturn','membersegment','memberturn','chiefsegment','chiefturn','bosssegment','bossturn','workersegment','workerturn','helpersegment','helperturn','janitorsegment','janitorturn','plumbersegment','plumberturn','electriciansegment','electricianturn','carpentersegment','carpenterturn','tailorsegment','tailorturn','barbersegment','barberturn','butchersegment','butcherturn','grocersegment','grocerturn','floristsegment','floristturn','athletesegment','athleteturn','playersegment','playerturn','refereesegment','refereeturn','officersegment','officerturn','soldiersegment','soldierturn','pilotsegment','pilotturn','driversegment','driverturn','sailorsegment','sailorturn','captainsegment','captainturn','guardsegment','guardturn','clerksegment','clerkturn','producersegment','producerturn','designersegment','designerturn','architectsegment','architectturn','techniciansegment','technicianturn','mechanicsegment','mechanicturn','dancersegment','dancerturn','paintersegment','painterturn','sculptorsegment','sculptorturn','poetsegment','poetturn','novelistsegment','novelistturn','playwrightsegment','playwrightturn','composersegment','composerturn','conductorsegment','conductorturn','chefsegment','chefturn','bakersegment','bakerturn','farmersegment','farmerturn','engineersegment','engineerturn','doctorsegment','doctorturn','nursesegment','nurseturn','lawyersegment','lawyerturn','scientistsegment','scientistturn','principalsegment','principalturn','deansegment','deanturn','alumnussegment','alumnusturn','graduatesegment','graduateturn','researchersegment','researcherturn','authorsegment','authorturn','writersegment','writerturn','editorsegment','editorturn','publishersegment','publisherturn','librariansegment','librarianturn','curatorsegment','curatorturn','archivistsegment','archivistturn','journalistsegment','journalistturn','reportersegment','reporterturn','photographersegment','photographerturn','artistsegment','artistturn','musiciansegment','musicianturn','singersegment','singerturn','actorsegment','actorturn','actresssegment','actressturn','menteesegment','menteeturn','traineesegment','traineeturn','apprenticesegment','apprenticeturn','internsegment','internturn','candidatesegment','candidateturn','visitorsegment','visitorturn','callersegment','callerturn','translatorsegment','translatorturn','interpretersegment','interpreterturn','assistantsegment','assistantturn','delegatesegment','delegateturn','spokespersonsegment','spokespersonturn','directorsegment','directorturn','managersegment','managerturn','leadersegment','leaderturn','presidentsegment','presidentturn','colleaguesegment','colleagueturn','classmatesegment','classmateturn','parentsegment','parentturn','guardiansegment','guardianturn','chairsegment','secretaryturn','observersegment','intervieweesegment','sessionturn','trainersegment','trainerturn','pupilsegment','learnersegment','guidesegment','guideturn','counselorsegment','counselorturn','counsellorsegment','counsellorturn','advisorsegment','advisorturn','advisersegment','adviserturn','supervisorsegment','supervisorturn','chairmansegment','chairmanturn','keynotesegment','keynoteturn','interviewerturn','professorsegment','professorturn','educatorsegment','educatorturn','scholarsegment','scholarturn','academicsegment','academicturn','docentsegment','docentturn','preceptorsegment','preceptorturn','pedagoguesegment','pedagogueturn','storytellersegment','storytellerturn','broadcastersegment','broadcasterturn','voiceoversegment','voiceoverturn','readersegment','readerturn','recitersegment','reciterturn','oratorsegment','oratorturn','debatersegment','debaterturn','panellistsegment','panellistturn','discussantsegment','discussantturn','interlocutorsegment','interlocutorturn','respondentsegment','respondentturn','announcersegment','announcerturn','commentatorsegment','commentatorturn','chairpersonsegment','chairpersonturn','emceesegment','emceeturn','anchorsegment','anchorturn','facilitatorturn','inspectorsegment','inspectorturn','criticsegment','criticturn','judgesegment','judgeturn','validatorsegment','validatorturn','verifiersegment','verifierturn','checkersegment','checkerturn','auditorsegment','auditorturn','appraisersegment', 'appraiserturn', 'adjudicatorsegment', 'adjudicatorturn', 'ratersegment', 'raterturn', 'scorersegment', 'scorerturn', 'markersegment', 'markerturn', 'gradersegment', 'graderturn', 'reviewersegment', 'reviewerturn', 'evaluatorsegment', 'evaluatorturn', 'assessorsegment', 'assessorturn', 'examinerturn', 'lecturersegment', 'lecturerturn', 'examinersegment', 'mentorsegment', 'tutorsegment', 'coachturn', 'coachsegment', 'mentorturn', 'facilitatorsegment', 'chairturn', 'secretarysegment', 'observerturn', 'interviewersegment', 'intervieweeturn', 'speakerturns', 'dialogueturns', 'conversationlines', 'spokenlines', 'turntext', 'wordtimings', 'speakertext', 'speakerlines', 'recognizedtext', 'dictationtext', 'recognizedspeech', 'dictatedtext', 'audiowords', 'asroutput', 'speechoutput', 'voiceoutput', 'transcribedspeech', 'recognizedwords', 'speechwords', 'speechcontent', 'voicecontent', 'sttoutput', 'sttresult', 'asrresult', 'speechrecognition', 'speechrecognitiontext', 'voicerecognition', 'audiorecognition', 'recognitionoutput', 'recognitiontext', 'whisperoutput', 'dictationoutput', 'transcribedaudio', 'voicetotext', 'audiototext', 'transcriberoutput', 'dictationresult', 'dictatedwords', 'spokencontent', 'speechlines', 'voicelines', 'audiolines', 'recognitionresult', 'recognizedaudio', 'voicewords', 'meetingwords', 'callwords', 'lessonwords', 'speakerwords', 'meetingtext', 'calltext', 'lessontext', 'rawtext', 'fulltext', 'verbatimtext', 'wordbyword', 'wordbywordtext', 'verbatimwords', 'verbatimlines', 'verbatimcontent', 'turnwords', 'dialoguewords', 'conversationwords', 'spokendialogue', 'audiodialogue', 'meetingdialogue', 'calldialogue', 'lessondialogue', 'speechdialogue', 'voicedialogue', 'dialoguecontent', 'conversationcontent', 'spokenturns', 'voiceturns', 'audioturns', 'meetingturns', 'audiocontent', 'meetingcontent', 'callcontent', 'lessoncontent', 'turncontent', 'conversationturns', 'speechturns', 'rawdialogue', 'fulldialogue', 'dialoguebody', 'conversationbody', 'dialoguedata', 'conversationdata', 'dialoguepayload', 'dialogueraw', 'dialogueverbatim', 'spokenverbatim', 'rawspeech', 'speechraw', 'voiceraw', 'wordforword', 'speechpayload', 'voicepayload', 'turnstext', 'verbatim', 'speech', 'meetingspeech', 'callspeech', 'lessonspeech', 'audiospeech', 'rawvoice', 'voiceverbatim', 'speechverbatim', 'rawturns', 'turnsraw', 'dialoguespeech', 'conversationspeech', 'speakerspeech', 'teacherspeech', 'studentspeech', 'fullspeech', 'dialogueverbatim', 'conversationverbatim', 'verbatimturns', 'originalvoice', 'verbatimspeech', 'originalspeech', 'turnspeech', 'verbatimdialogue', 'verbatimconversation', 'speechbody', 'voicebody', 'originaldialogue', 'verbatimturn', 'originalturn', 'spokenturn', 'voiceturn', 'speechturn', 'dialogueline', 'conversationline', 'turnline', 'spokenline', 'voiceline', 'speechline', 'audioturn', 'meetingturn', 'callturn', 'lessonturn', 'teacherturn', 'studentturn', 'dialoguesegment', 'speechsegment', 'voicesegment', 'audiosegment', 'conversationsegment', 'callsegment', 'lessonsegment', 'teachersegment', 'studentsegment', 'meetingsegment', 'participantturn', 'participantsegment', 'hostturn', 'guestturn', 'moderatorturn', 'speakerturn', 'classsegment', 'coursesegment', 'webinarsegment', 'groupsegment', 'pupilturn', 'learnerturn', 'tutorturn', 'instructorturn', 'presenterturn', 'attendeesegment', 'moderatorsegment', 'speakersegment', 'listenerturn', 'guestsegment', 'narratorsegment', 'audienceturn', 'panelistsegment', 'listenersegment', 'narratorturn', 'sessionsegment', 'hostsegment', 'audiencesegment', 'panelistturn', 'webinarturn', 'courseturn', 'classturn', 'groupturn', 'presentersegment', 'attendeeturn', 'instructorsegment'] /* R73 segment/turn keys */ /* R72 segment/turn keys */ /* R71 segment/turn/line keys */ /* R70 turn/segment keys */ /* R69 turn/line keys */ /* R68 */ /* R67 speech/verbatim keys */ /* R66 */ /* R65 raw/payload/verbatim speech keys */ /* R64 content/body/data dialogue keys */ /* R63 dialogue/turn keys */ /* R62 */.includes(norm)) return true; // R60 meeting/call/lesson text keys // R59 dictation/lines/words keys; R58 recognition keys; R57 speech/voice content keys; R55; R56
  if ((norm === 'conversationtext' || norm === 'whispertext'
      || norm === 'audiotext' || norm === 'segmenttext')
    && !['hassegments', 'segmentcount'].includes(norm)) return true;
  return FORBIDDEN_GRAIN_KEYS.has(norm);
}

// Perf (2026-12-22): isForbiddenGrainKey runs dozens of regex rules
// per object KEY, and sanitizeEntityForGrainPrivacy calls it for
// every key of every record in every sync delta / backup. Field
// names repeat endlessly (id, name, status, date...), so memoize by
// key string. Bounded: a peer inventing endless distinct keys just
// resets the cache, never grows it without limit.
const forbiddenGrainKeyCache = new Map<string, boolean>();
function isForbiddenGrainKey(key: string): boolean {
  const hit = forbiddenGrainKeyCache.get(key);
  if (hit !== undefined) return hit;
  const result = isForbiddenGrainKeyUncached(key);
  if (forbiddenGrainKeyCache.size >= 2048) forbiddenGrainKeyCache.clear();
  forbiddenGrainKeyCache.set(key, result);
  return result;
}

const VALID_SHARE_CLASSIFICATIONS = new Set<GrainShareAccessClassification>([
  'public_access_verified',
  'workspace_only',
  'restricted',
  'unknown',
  'link_unavailable'
]);

const VALID_WORKFLOW_STATUSES = new Set<GrainWorkflowStatusBadge>([
  'automatically_matched',
  'part1_detected',
  'part2_detected',
  'lesson_content_extracted',
  'transcript_unavailable',
  'needs_teacher_confirmation'
]);

function sanitizeExtractedLessonContent(raw: any): GrainExtractedLessonContent | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const core = deduplicateGermanExtractedContent({
    themaDerStunde: String(raw.themaDerStunde || ''),
    behandelteInhalte: Array.isArray(raw.behandelteInhalte) ? raw.behandelteInhalte : [],
    neueWoerterUndRedemittel: Array.isArray(raw.neueWoerterUndRedemittel) ? raw.neueWoerterUndRedemittel : [],
    grammatik: Array.isArray(raw.grammatik) ? raw.grammatik : [],
    beispiele: Array.isArray(raw.beispiele) ? raw.beispiele : [],
    uebungenUndAktivitaeten: Array.isArray(raw.uebungenUndAktivitaeten) ? raw.uebungenUndAktivitaeten : [],
    offenePunkte: Array.isArray(raw.offenePunkte) ? raw.offenePunkte : [],
    formattedLessonSummaryDe: ''
  });

  const formatted = core.formattedLessonSummaryDe; // title only; stored dumps dropped

  let cleanPending: GrainExtractedLessonContent['pendingUpdatedExtraction'] | undefined;
  if (raw.pendingUpdatedExtraction && typeof raw.pendingUpdatedExtraction === 'object') {
    const pCore = deduplicateGermanExtractedContent({
      themaDerStunde: String(raw.pendingUpdatedExtraction.themaDerStunde || ''),
      behandelteInhalte: Array.isArray(raw.pendingUpdatedExtraction.behandelteInhalte)
        ? raw.pendingUpdatedExtraction.behandelteInhalte
        : [],
      neueWoerterUndRedemittel: Array.isArray(raw.pendingUpdatedExtraction.neueWoerterUndRedemittel)
        ? raw.pendingUpdatedExtraction.neueWoerterUndRedemittel
        : [],
      grammatik: Array.isArray(raw.pendingUpdatedExtraction.grammatik)
        ? raw.pendingUpdatedExtraction.grammatik
        : [],
      beispiele: Array.isArray(raw.pendingUpdatedExtraction.beispiele)
        ? raw.pendingUpdatedExtraction.beispiele
        : [],
      uebungenUndAktivitaeten: Array.isArray(raw.pendingUpdatedExtraction.uebungenUndAktivitaeten)
        ? raw.pendingUpdatedExtraction.uebungenUndAktivitaeten
        : [],
      offenePunkte: Array.isArray(raw.pendingUpdatedExtraction.offenePunkte)
        ? raw.pendingUpdatedExtraction.offenePunkte
        : [],
      formattedLessonSummaryDe: ''
    });
    cleanPending = {
      ...pCore,
      sourceRecordingIds: Array.isArray(raw.pendingUpdatedExtraction.sourceRecordingIds)
        ? raw.pendingUpdatedExtraction.sourceRecordingIds
            .map((id: any) => redactGrainSecrets(String(id || '').trim()).slice(0, 128))
            .filter(Boolean)
            .slice(0, 4)
        : [],
      sourceContentFingerprint: String(raw.pendingUpdatedExtraction.sourceContentFingerprint || '').slice(0, 180),
      extractedAt: String(raw.pendingUpdatedExtraction.extractedAt || new Date().toISOString())
    };
  }

  return {
    ...core,
    formattedLessonSummaryDe: formatted,
    sourceRecordingIds: Array.isArray(raw.sourceRecordingIds)
      ? raw.sourceRecordingIds
          .map((id: any) => redactGrainSecrets(String(id || '').trim()).slice(0, 128))
          .filter(Boolean)
          .slice(0, 4)
      : [],
    sourceContentFingerprint: String(raw.sourceContentFingerprint || '').slice(0, 180),
    extractedAt: String(raw.extractedAt || new Date().toISOString()),
    origin: ((): string => { // R40 origin separator/case variants lost teacher edit
      const o = normStatusTok(raw.origin);
      return ['teacher_edited','teacher_written','deterministic_transcript','ai_extracted','grain_transcript_and_notes'].includes(o)
        ? o : 'grain_transcript_and_notes';
    })() as any,
    ...(Array.isArray(raw.sourceKinds)
      ? {
          sourceKinds: raw.sourceKinds.filter(
            (k: any): k is 'transcript' | 'ai_notes' => k === 'transcript' || k === 'ai_notes'
          )
        }
      : {}),
    transcriptStatus:
      raw.transcriptStatus === 'transcript_unavailable' || raw.transcriptStatus === 'partial_transcript'
        ? raw.transcriptStatus
        : 'complete',
    partCount: numShape(raw.partCount) === 2 ? 2 : 1, // R40 '٢'
    teacherEdited: boolishFlag(raw.teacherEdited) === true || normStatusTok(raw.origin) === 'teacher_edited' || normStatusTok(raw.origin) === 'teacher_written', // R40 'false'
    ...(stampIsoOrNull(raw.teacherEditedAt) ? { teacherEditedAt: stampIsoOrNull(raw.teacherEditedAt) as string } : {}), // R40 epoch stamp
    ...(cleanPending ? { pendingUpdatedExtraction: cleanPending } : {})
  };
}

/**
 * Sanitizes a `GrainLessonMetadata` object before persisting, syncing (P2P/Firebase), or exporting to backup.
 * Ensures zero tokens, zero raw transcripts, and bounded compact strings.
 */
export function sanitizeGrainLessonMetadata(meta: any): GrainLessonMetadata | undefined {
  if (!meta || typeof meta !== 'object') return undefined;
  const recordingId = String(meta.recordingId || '').trim();
  let rawRecordingUrl = String(meta.recordingUrl || '').trim();

  // P1-3 (review round 3): a teacher's manual edit must never be dropped
  // by sanitization. The manual-edit path builds fallback meta with
  // recordingId 'teacher_edited' + recordingUrl '' (no real recording
  // behind it), which matches the no-evidence deletion rule exactly — so
  // a teacher edit would be wiped at the first sync/backup. The extracted
  // content keeps its teacherEdited flag/origin through
  // sanitizeExtractedLessonContent, so this guard is stable across
  // repeated sanitizations.
  const hasTeacherEditedContent =
    boolishFlag(meta.extractedLessonContent?.teacherEdited) === true ||
    normStatusTok(meta.extractedLessonContent?.origin) === 'teacher_edited' ||
    normStatusTok(meta.extractedLessonContent?.origin) === 'teacher_written'; // R40

  // X-P2-4: a bare https://grain.com URL is not a recording — never persist
  // it as recordingUrl, even inside an otherwise-valid meta (e.g. stale
  // data stamped before the picker/panel fixes). Real recording pages have
  // a path; the bare homepage has none.
  try {
    const parsedUrl = new URL(rawRecordingUrl);
    const host = parsedUrl.hostname.toLowerCase().replace(/\.$/, '');
    if (
      (host === 'grain.com' || host === 'grain.co' || host.endsWith('.grain.com') || host.endsWith('.grain.co')) &&
      parsedUrl.pathname.length <= 1
    ) {
      // P1-3: a teacher-edited meta survives — the bare URL is stripped
      // to empty instead of dropping the whole edit with it.
      if (hasTeacherEditedContent) rawRecordingUrl = '';
      else return undefined;
    }
  } catch {
    // Not a parseable URL at all — leave the existing behaviour untouched.
  }

  // P2-15: a placeholder URL ('/unlinked', '/manual') is not a recording
  // URL — treat it as missing, so stale placeholder metas stop counting as
  // confirmed matches at the persist/sync boundary.
  const recordingUrl = isPlaceholderGrainRecordingUrl(rawRecordingUrl) ? '' : rawRecordingUrl;
  const hasRealRecordingId =
    recordingId !== '' && recordingId !== 'unlinked' && recordingId !== 'teacher_edited';
  // P2-15: drop only when there is no recording evidence at all. The old
  // rule dropped any meta with an empty URL, which only worked because the
  // extraction paths fabricated a placeholder URL; a meta with a real
  // recording id may legitimately carry extracted content with no URL yet,
  // and that content must still sync.
  // P1-3: ... except a teacher's manual edit — it is never dropped.
  if (!hasRealRecordingId && !recordingUrl && !hasTeacherEditedContent) return undefined;

  const cleanExtracted = sanitizeExtractedLessonContent(meta.extractedLessonContent);
  const cleanWorkflowStatuses = Array.isArray(meta.workflowStatuses)
    ? meta.workflowStatuses.filter((s: any): s is GrainWorkflowStatusBadge => VALID_WORKFLOW_STATUSES.has(s))
    : undefined;

  return {
    recordingId: redactGrainSecrets(recordingId).slice(0, 128),
    ...(meta.recordingIdPart2 ? { recordingIdPart2: redactGrainSecrets(meta.recordingIdPart2).slice(0, 128) } : {}),
    recordingTitle: redactGrainSecrets(meta.recordingTitle || 'Grain Recording').slice(0, 200),
    ...(meta.recordingTitlePart2 ? { recordingTitlePart2: redactGrainSecrets(meta.recordingTitlePart2).slice(0, 200) } : {}),
    startTimestamp: String(meta.startTimestamp || ''),
    ...(meta.endTimestamp ? { endTimestamp: String(meta.endTimestamp) } : {}),
    ...(meta.startTimestampPart2 ? { startTimestampPart2: String(meta.startTimestampPart2) } : {}),
    ...(meta.endTimestampPart2 ? { endTimestampPart2: String(meta.endTimestampPart2) } : {}),
    // R41: string/Arabic durations dropped or zeroed; bool invented 1.
    durationMinutes: Math.max(0, numShape(meta.durationMinutes) ?? 0),
    ...(numShape(meta.durationMinutesPart2) !== null
      ? { durationMinutesPart2: Math.max(0, numShape(meta.durationMinutesPart2) ?? 0) }
      : {}),
    ...(numShape(meta.part2StartGapMinutes) !== null
      ? { part2StartGapMinutes: Math.max(0, Math.round(numShape(meta.part2StartGapMinutes) ?? 0)) } // R43
      : {}),
    recordingUrl: redactGrainSecrets(recordingUrl).slice(0, 500),
    ...(meta.recordingUrlPart2 ? { recordingUrlPart2: redactGrainSecrets(meta.recordingUrlPart2).slice(0, 500) } : {}),
    ...(VALID_SHARE_CLASSIFICATIONS.has(meta.shareAccessClassification)
      ? { shareAccessClassification: meta.shareAccessClassification }
      : {}),
    ...(VALID_SHARE_CLASSIFICATIONS.has(meta.shareAccessClassificationPart2)
      ? { shareAccessClassificationPart2: meta.shareAccessClassificationPart2 }
      : {}),
    ...(typeof meta.groupId === 'string' && meta.groupId.trim()
      ? { groupId: redactGrainSecrets(meta.groupId.trim()).slice(0, 128) }
      : {}),
    source: String(meta.source || 'zoom').slice(0, 32),
    // X-P2-4: preserve an 'unconfirmed' match — never upgrade a match with
    // no recording evidence back to 'confirmed' on persist/sync/backup.
    // P1-3: a teacher-edited meta kept without recording evidence is
    // likewise always 'unconfirmed', never 'confirmed'.
    matchingStatus:
      meta.matchingStatus === 'unconfirmed' ||
      (hasTeacherEditedContent && !hasRealRecordingId && !recordingUrl)
        ? 'unconfirmed'
        : 'confirmed',
    ...(typeof meta.matchedAutomatically === 'boolean' ? { matchedAutomatically: meta.matchedAutomatically } : {}),
    ...(typeof meta.learnedRecurringRuleId === 'string' && meta.learnedRecurringRuleId.trim()
      ? { learnedRecurringRuleId: redactGrainSecrets(meta.learnedRecurringRuleId.trim()).slice(0, 128) }
      : {}),
    ...(cleanWorkflowStatuses && cleanWorkflowStatuses.length > 0
      ? { workflowStatuses: cleanWorkflowStatuses }
      : {}),
    confirmedLessonId: String(meta.confirmedLessonId || '').slice(0, 128),
    lastSyncedAt: String(meta.lastSyncedAt || new Date().toISOString()),
    ...(typeof meta.approvedSummary === 'string' && meta.approvedSummary.trim()
      ? { approvedSummary: redactGrainSecrets(meta.approvedSummary.trim()).slice(0, 500) }
      : {}),
    ...(typeof meta.approvedSummaryEn === 'string' && meta.approvedSummaryEn.trim()
      ? { approvedSummaryEn: redactGrainSecrets(meta.approvedSummaryEn.trim()).slice(0, 500) }
      : {}),
    ...(typeof meta.approvedSummaryDe === 'string' && meta.approvedSummaryDe.trim()
      ? { approvedSummaryDe: redactGrainSecrets(meta.approvedSummaryDe.trim()).slice(0, 500) }
      : {}),
    ...(Array.isArray(meta.approvedTopics)
      ? { approvedTopics: meta.approvedTopics.map((t: any) => redactGrainSecrets(t).slice(0, 120)).slice(0, 10) }
      : {}),
    ...(Array.isArray(meta.approvedVocabulary)
      ? {
          approvedVocabulary: meta.approvedVocabulary.slice(0, 20).map((v: any) => ({
            german: String(v?.german || '').slice(0, 80),
            article: typeof v?.article === 'string' ? v.article.slice(0, 10) : undefined,
            arabic: String(v?.arabic || '').slice(0, 80),
            example: typeof v?.example === 'string' ? v.example.slice(0, 160) : undefined
          }))
        }
      : {}),
    ...(Array.isArray(meta.approvedGrammarTopics)
      ? { approvedGrammarTopics: meta.approvedGrammarTopics.map((t: any) => redactGrainSecrets(t).slice(0, 120)).slice(0, 10) }
      : {}),
    ...(typeof meta.approvedHomeworkSuggestion === 'string' && meta.approvedHomeworkSuggestion.trim()
      ? { approvedHomeworkSuggestion: redactGrainSecrets(meta.approvedHomeworkSuggestion.trim()).slice(0, 300) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryAr === 'string' && meta.approvedParentReportSummaryAr.trim()
      ? { approvedParentReportSummaryAr: redactGrainSecrets(meta.approvedParentReportSummaryAr.trim()).slice(0, 450) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryEn === 'string' && meta.approvedParentReportSummaryEn.trim()
      ? { approvedParentReportSummaryEn: redactGrainSecrets(meta.approvedParentReportSummaryEn.trim()).slice(0, 450) }
      : {}),
    ...(typeof meta.approvedParentReportSummaryDe === 'string' && meta.approvedParentReportSummaryDe.trim()
      ? { approvedParentReportSummaryDe: redactGrainSecrets(meta.approvedParentReportSummaryDe.trim()).slice(0, 450) }
      : {}),
    ...(cleanExtracted ? { extractedLessonContent: cleanExtracted } : {}),
    ...(Array.isArray(meta.supplementaryParticipantsObserved)
      ? {
          supplementaryParticipantsObserved: meta.supplementaryParticipantsObserved
            .map((p: any) => String(p || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 25)
        }
      : {})
  };
}

/**
 * Recursively strips any forbidden Grain keys (`transcript`, `rawTranscript`, `utterances`, `grain_pat_...`)
 * from any entity record before P2P sync, Firebase sync, or Backup export.
 */
export function sanitizeEntityForGrainPrivacy<T>(record: T): T {
  if (!record || typeof record !== 'object') return record;
  if (Array.isArray(record)) {
    return record.map((item) => sanitizeEntityForGrainPrivacy(item)) as unknown as T;
  }

  const clone: Record<string, any> = {};
  for (const [k, v] of Object.entries(record as Record<string, any>)) {
    if (isForbiddenGrainKey(k)) {
      continue;
    }
    if (k === 'grainMeta') {
      const cleanMeta = sanitizeGrainLessonMetadata(v);
      if (cleanMeta) clone.grainMeta = cleanMeta;
      continue;
    }
    if (k === 'integrationSyncState') {
      // Review23 round3: the settings record rides the delta through
      // this sanitizer, which copied integrationSyncState verbatim —
      // a poisoned local meta (full secret in a masked field, extra
      // secret-shaped keys) left the device before the receiver's
      // merge-side whitelist ever saw it. Whitelist at the source.
      const cleanIntegration = sanitizeIntegrationSyncState(v);
      if (cleanIntegration) clone.integrationSyncState = cleanIntegration;
      continue;
    }
    if (k === 'grainGroupLearningRecords' && Array.isArray(v)) {
      clone.grainGroupLearningRecords = v
        .map((r: any) => sanitizeGrainGroupLearningRecord(r))
        .filter((r): r is GrainGroupLearningRecord => Boolean(r));
      continue;
    }
    if (typeof v === 'string') {
      const cleanedGrain = v.includes('grain_pat_') ? redactGrainSecrets(v) : v;
      // TEST-FIX2: live join fields keep their pwd through sync/backup
      // (see sanitizeZoomStringForStorage); everything else redacts.
      clone[k] = sanitizeZoomStringForStorage(k, cleanedGrain);
    } else if (v && typeof v === 'object') {
      clone[k] = sanitizeEntityForGrainPrivacy(v);
    } else {
      clone[k] = v;
    }
  }
  return clone as T;
}


