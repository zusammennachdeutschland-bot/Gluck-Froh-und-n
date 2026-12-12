// Grain AI notes: extracted content, transcripts, educational drafts, reports.

import { GrainDiscoveredRecording, GrainEducationalDraft, GrainExtractedGrammarEntry, GrainExtractedLessonContent, GrainExtractedLessonContentCore, GrainExtractedVocabularyEntry, GrainGrammarSuggestion, GrainHomeworkSuggestion, GrainLessonMetadata, GrainShareAccessClassification, GrainStudentFollowUpSuggestion, GrainVocabularySuggestion, GrainWorkflowStatusBadge, Lesson, Student } from '../../types';
import { LernstudioSet, LernstudioItem, GrammarExercise } from '../../types/lernstudio';
import { normalizeLernstudioSet } from '../../shared/grammarEngine';
import { composeLectureSummary, resolveLectureParticipantNames, type LectureStudentEvaluation, type LectureSummaryGenerateText } from '../grainSummaryComposer';
import { resolveRecordingUrlWithMirror, type RecordingMirror } from '../../shared/recordingMirrors';
import type { ExtractedGrainAiNotesBundle, MultiLessonParentReportEntry } from './types';
import { redactGrainSecrets, executeScopedGrainOperation } from './api';
import { loadDiscoveredGrainRecordings, isGrainRecordingUrl, isPlaceholderGrainRecordingUrl, isParentReadyPublicGrainLink, getLessonRecordingShareClassification } from './library';
import { normalizeZoomMeetingUrl, parseLessonDateTimeMinutes, computeGrainLessonSourceFingerprint, assertLessonAttendanceUnchanged } from './matching';

const TRANSCRIPT_CACHE_TTL_MS = 10 * 60 * 1000;

// 10 minutes max retention

const TRANSCRIPT_CACHE_MAX_ENTRIES = 5;

// Ephemeral in-memory transcript cache (Rule 3: NEVER persisted to localStorage, IndexedDB, P2P, Firebase, or Backups)
interface EphemeralTranscriptEntry {
  recordingId: string;
  fetchedAtMs: number;
  expiresAtMs: number;
  utterances: Array<{ speaker: string; text: string; startMs?: number; endMs?: number }>;
  plainText: string;
}

const ephemeralTranscriptCache = new Map<string, EphemeralTranscriptEntry>();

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

export function extractGrainAiSummaryText(rawAiSummary: any): string {
  if (!rawAiSummary) return '';
  if (typeof rawAiSummary === 'string') return rawAiSummary.trim();
  if (typeof rawAiSummary === 'object') {
    if (typeof rawAiSummary.text === 'string' && rawAiSummary.text.trim()) {
      return rawAiSummary.text.trim();
    }
    if (typeof rawAiSummary.summary === 'string' && rawAiSummary.summary.trim()) {
      return rawAiSummary.summary.trim();
    }
    if (typeof rawAiSummary.markdown === 'string' && rawAiSummary.markdown.trim()) {
      return rawAiSummary.markdown.trim();
    }
  }
  return '';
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
  const rawSummary = extractGrainAiSummaryText(detailData?.ai_summary);
  const summaryText = rawSummary || String(cachedSummaryExcerpt || '').trim();

  const templateSectionLines: string[] = [];
  const rawSections = detailData?.ai_template_sections;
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
  if (Array.isArray(detailData?.highlights)) {
    for (const h of detailData.highlights) {
      if (typeof h === 'string' && h.trim()) {
        highlightLines.push(h.trim());
      } else if (h && typeof h === 'object') {
        const txt = String(h.text || h.quote || h.summary || h.note || h.title || '').trim();
        if (txt) highlightLines.push(txt);
      }
    }
  }

  const actionItemLines: string[] = [];
  if (Array.isArray(detailData?.ai_action_items)) {
    for (const a of detailData.ai_action_items) {
      if (typeof a === 'string' && a.trim()) {
        actionItemLines.push(a.trim());
      } else if (a && typeof a === 'object') {
        const txt = String(a.text || a.description || a.action_item || a.title || '').trim();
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
    pattern: /\b(akkusativ|den\s+[A-ZÄÖÜ]\w+|einen\s+[A-ZÄÖÜ]\w+|keinen\s+[A-ZÄÖÜ]\w+)\b/i,
    topic: 'Akkusativ (Bestimmter und unbestimmter Artikel)',
    explanationDe: 'Maskuline Nomen verändern im Akkusativ den Artikel: der → den, ein → einen, kein → keinen.',
    explanationAr: 'تحويل أداة التعريف المذكرة der إلى den والنكرة ein إلى einen في حالة المفعول به.'
  },
  {
    id: 'dativ',
    pattern: /\b(dativ|mit\s+dem\b|mit\s+der\b|zu\s+dem\b|zum\b|zur\b|bei\s+dem\b|nach\s+dem\b|helfen|danken|gefallen)\b/i,
    topic: 'Dativ (Artikel, Präpositionen und Dativverben)',
    explanationDe: 'Dativ nach Präpositionen (mit, nach, bei, zu, von) und Dativverben (helfen, danken, gefallen): der/das → dem, die → der.',
    explanationAr: 'استخدام حالة الجر (Dativ) مع حروف الجر وأفعال المفعول غير المباشر.'
  },
  {
    id: 'trennbare_verben',
    pattern: /\b(trennbar\w*\s+verb\w*|aufstehen|steh\w*\s+.*\s+auf|einkaufen|kauf\w*\s+.*\s+ein|anrufen|ruf\w*\s+.*\s+an|fernsehen|mitkommen|zurückkommen)\b/i,
    topic: 'Trennbare Verben im Hauptsatz',
    explanationDe: 'Das konjugierte Verb steht auf Position 2, das trennbare Präfix steht am Satzende.',
    explanationAr: 'انفصال المقطع الأمامي للفعل ووضعه في نهاية الجملة الخبرية.'
  },
  {
    id: 'modalverben',
    pattern: /\b(modalverb\w*|können|kannst|kann|müssen|musst|muss|wollen|willst|will|sollen|dürfen|darfst|darf|möchten|möchte)\b/i,
    topic: 'Modalverben mit Infinitiv am Satzende',
    explanationDe: 'Das Modalverb steht konjugiert auf Position 2, das Vollverb steht im Infinitiv am Satzende.',
    explanationAr: 'تصريف الفعل الناقص في الموقع الثاني ووضع الفعل الأساسي في المصدر آخر الجملة.'
  },
  {
    id: 'perfekt',
    pattern: /\b(perfekt|partizip\s+ii|partizip\s+2)/i,
    topic: 'Das Perfekt (Hilfsverb haben/sein + Partizip II)',
    explanationDe: 'Perfekt zur Beschreibung vergangener Ereignisse: haben oder sein auf Position 2 + Partizip II am Satzende.',
    explanationAr: 'صيغة الماضي التام باستخدام الفعل المساعد haben أو sein والتصريف الثالث في نهاية الجملة.'
  },
  {
    id: 'wechselpraepositionen',
    pattern: /\b(wechselpräposition\w*|wohin\b|in\s+den\b|auf\s+den\b|an\s+den\b|in\s+dem\b|auf\s+dem\b|an\s+dem\b)\b/i,
    topic: 'Wechselpräpositionen (Wo? + Dativ / Wohin? + Akkusativ)',
    explanationDe: 'Bei Ortsangaben (Wo?) steht der Dativ, bei Richtungsangaben (Wohin?) steht der Akkusativ.',
    explanationAr: 'حروف الجر المشتركة: استخدام Dativ مع السكون (Wo?) وAkkusativ مع الحركة (Wohin?).'
  },
  {
    id: 'nebensaetze',
    pattern: /\b(nebensatz|nebensätze|weil\b|dass\b|wenn\b|obwohl\b|verb\s+am\s+ende)\b/i,
    topic: 'Nebensätze mit Konjunktionen (weil, dass, wenn)',
    explanationDe: 'Im Nebensatz mit weil, dass oder wenn steht das konjugierte Verb ganz am Ende.',
    explanationAr: 'الجمل الفرعية في الألمانية مع الروابط (weil, dass, wenn) ووضع الفعل المصرف في آخر الجملة.'
  },
  {
    id: 'imperativ',
    pattern: /\b(imperativ|befehlsform|bitte\s+les\w*|bitte\s+schreib\w*|sprechen\s+sie|lies\b|sprich\b|gib\b)\b/i,
    topic: 'Der Imperativ (Aufforderungssätze)',
    explanationDe: 'Imperativformen für du, ihr und Sie steht das Verb auf Position 1.',
    explanationAr: 'صيغة الأمر في اللغة الألمانية مع الضمائر (du, ihr, Sie).'
  },
  {
    id: 'praeteritum',
    pattern: /\b(präteritum|war\b|waren\b|hatte\b|hatten\b|konnte\b|musste\b|wollte\b)\b/i,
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

/** Abdo 2026-12-10: title ONLY — one short line, no transcript dump. */
export function cleanGrainTitleLine(raw?: string | null, maxLen = 80): string {
  let s = redactGrainSecrets(String(raw || ''))
    .replace(/\*\*/g, '').replace(/__/g, '').replace(/`/g, '')
    .split(/\n+/).map((l) => l.trim()).filter(Boolean)[0] || '';
  s = s.replace(/^#{1,6}\s+/, '').replace(/^[-*•]\s+/, '')
    .replace(/^(thema(?:\s+der\s+stunde)?|topic|subject|summary|zusammenfassung|behandelte\s+inhalte?)\s*[:\-]\s*/i, '')
    .replace(/^[„"«']+|[“"»']+$/g, '').replace(/\s+/g, ' ').trim();
  s = s.split(/(?<=[.!?؟])\s+/)[0].trim().replace(/[.!?؟:]+$/, '');
  if (/^(summary|ملخص|zusammenfassung|overview|übungen(?:\s+und\s+aktivitäten)?|offene\s+punkte|beispiele|grammatik|neue\s+wörter.*)$/i.test(s)) return '';
  if (s.length > maxLen) {
    const cut = s.slice(0, maxLen);
    s = (cut.includes(' ') ? cut.slice(0, cut.lastIndexOf(' ')) : cut).trim();
  }
  return s;
}

export function isGrainContentDump(text?: string | null): boolean {
  const s = String(text || '');
  return /(übungen und aktivitäten|offene punkte|behandelte inhalte|neue wörter und redemittel)\s*:/i.test(s)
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
    /^(thema(?:\s+der\s+stunde)?|topic|subject|summary|zusammenfassung|overview|überblick|(?:behandelte\s+)?inhalte?|topics?|key\s*takeaways?|neue\s+wörter(?:\s+und\s+redemittel)?|wortschatz|vokabeln|vocabulary|redemittel|grammatik|grammar|beispiele?|examples?|übung(?:en)?(?:\s+und\s+aktivitäten)?|aktivitäten|exercises?|activities?|highlight|offene[rn]?\s*punkte?|action\s*items?|next\s*steps?|hausaufgaben?)\s*[:\-]\s*(.+)$/i;

  const INLINE_SECTION_SPLIT_REGEX =
    /(?<=[.!?])\s+(?=(?:thema(?:\s+der\s+stunde)?|behandelte\s+inhalte|neue\s+wörter(?:\s+und\s+redemittel)?|grammatik|beispiele|übung(?:en)?(?:\s+und\s+aktivitäten)?|offene\s+punkte)\s*[:\-])/i;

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

  // 1. Detect Grammar topics explicitly present in the combined transcript + AI Notes
  const grammatik: GrainExtractedGrammarEntry[] = [];
  for (const rule of EXTENDED_GERMAN_GRAMMAR_PATTERNS) {
    if (rule.pattern.test(combined)) {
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
  const articleNounRegex = /\b(der|die|das)\s+([A-ZÄÖÜ][a-zäöüß]{2,24})\b/g;
  let m: RegExpExecArray | null;
  while ((m = articleNounRegex.exec(combined)) !== null) {
    const article = m[1].toLowerCase() as 'der' | 'die' | 'das';
    const noun = m[2];
    if (STOP_NOUNS.has(noun)) continue;

    // Look for an authentic sentence in allSentences containing this article + noun
    const matchingSentence = allSentences.find((s) =>
      new RegExp(`\\b(?:der|die|das|den|dem|einen|einem|eine)\\s+${noun}\\b`, 'i').test(s)
    );

    // Check if an explicit translation or meaning is mentioned near the noun
    let arabicMeaning: string | undefined;
    if (matchingSentence) {
      const arMatch = /([\u0600-\u06FF][\u0600-\u06FF\s،]{2,40})/.exec(matchingSentence);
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
    if (/^(neue\s+wörter(?:\s+und\s+redemittel)?|wortschatz|vokabeln|vocabulary|redemittel)$/i.test(note.label)) {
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
  } else if (options.lessonTitle && options.lessonTitle.trim()) {
    themaDerStunde = `${options.lessonTitle.trim()}: ${(allSentences[0] || '').slice(0, 80)}`.replace(/:\s*$/, '');
  } else {
    themaDerStunde = (allSentences[0] || '').slice(0, 110);
  }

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
    if (/^(übung(?:en)?(?:\s+und\s+aktivitäten)?|aktivitäten|exercises?|activities?)$/i.test(note.label)) {
      if (note.value.length >= 4) uebungenUndAktivitaeten.push(note.value.slice(0, 180));
    }
  }
  for (const s of allSentences) {
    if (
      /\b(übung\w*|aufgabe\w*|seite\s*\d+|dialog\w*|rollenspiel\w*|lesen|vorlesen|hören|schreiben|ergänzen|beantworten|kursbuch|arbeitsbuch|hausaufgabe\w*)\b/i.test(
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
      /\b(nächst\w*\s+(?:mal|stunde|woche)|noch\s+unklar|schwierig\w*|wiederholen\s+wir|offen\w*\s+punkt\w*|frage\w*\s+zu|nicht\s+ganz\s+klar|müssen\s+wir\s+noch\s+üben|مراجعة|غير\s+واضح|الحصة\s+القادمة)\b/i.test(
        s
      ) ||
      s.endsWith('?')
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

  const part1Id =
    lesson.grainMeta?.recordingId ||
    discovered.find(
      (r) =>
        (r.confirmedLessonId === lesson.id || r.suggestedLessonId === lesson.id) &&
        r.detectedPartSlot !== 'part2'
    )?.id ||
    '';

  const part2Id =
    lesson.grainMeta?.recordingIdPart2 ||
    discovered.find(
      (r) =>
        (r.confirmedLessonId === lesson.id || r.suggestedLessonId === lesson.id) &&
        r.detectedPartSlot === 'part2' &&
        r.id !== part1Id
    )?.id ||
    '';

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
      preservedTeacherEdits: Boolean(existingExtracted?.teacherEdited),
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
      preservedTeacherEdits: Boolean(existingExtracted.teacherEdited),
      lessonPatch: {}
    };
  }

  currentStatuses.delete('transcript_unavailable');
  currentStatuses.add('lesson_content_extracted');

  const existingWhatWasTaught = String(lesson.whatWasTaught || '').trim();
  const previousAutoFormatted = String(existingExtracted?.formattedLessonSummaryDe || '').trim();
  const hasTeacherEditedSummary =
    Boolean(existingExtracted?.teacherEdited) ||
    existingExtracted?.origin === 'teacher_edited' ||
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

// ==========================================
// SECTION 10 & RULE 3: EDUCATIONAL SUMMARIES & EPHEMERAL TRANSCRIPT ANALYSIS
// ==========================================

function parseGrainTranscriptPayload(raw: any): {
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
      startMs: typeof item.start_ms === 'number' ? item.start_ms : typeof item.start === 'number' ? item.start * 1000 : undefined,
      endMs: typeof item.end_ms === 'number' ? item.end_ms : typeof item.end === 'number' ? item.end * 1000 : undefined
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

export async function getTranscriptEphemerally(recordingId: string): Promise<{
  available: boolean;
  plainText: string;
  errorCode?: string;
}> {
  const now = Date.now();
  // Purge expired entries
  for (const [k, v] of ephemeralTranscriptCache.entries()) {
    if (now >= v.expiresAtMs) ephemeralTranscriptCache.delete(k);
  }

  const cached = ephemeralTranscriptCache.get(recordingId);
  if (cached && now < cached.expiresAtMs) {
    return { available: true, plainText: cached.plainText };
  }

  const res = await executeScopedGrainOperation({
    operation: 'recording_transcript',
    recordingId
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

  ephemeralTranscriptCache.set(recordingId, {
    recordingId,
    fetchedAtMs: now,
    expiresAtMs: now + TRANSCRIPT_CACHE_TTL_MS,
    utterances: parsed.utterances,
    plainText: parsed.plainText
  });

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
    pattern: /\b(wechselpräposition\w*|in\s+dem|im\s+|auf\s+den|an\s+der)\b/i,
    explicitNamePattern: /\bwechselpräposition\w*\b/i,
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
    /** Injected text generator (tests); defaults to the AI Logic call. */
    generateText?: LectureSummaryGenerateText;
  }
): Promise<{
  success: boolean;
  draft?: GrainEducationalDraft;
  error?: string;
  errorCode?: string;
}> {
  // 1. Fetch detailed recording object from Grain using documented v2 include schema
  const detailRes = await executeScopedGrainOperation({
    operation: 'recording_details',
    recordingId: recording.id,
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
  const extractedDetailSummary = extractGrainAiSummaryText(detailData?.ai_summary);
  const rawAiSummary = extractedDetailSummary || recording.aiSummaryExcerpt || '';

  const templateSections: Array<{ title: string; content: string }> = [];
  if (Array.isArray(detailData?.ai_template_sections)) {
    for (const sec of detailData.ai_template_sections) {
      if (sec && typeof sec === 'object') {
        const t = String(sec.title || sec.name || '').trim();
        const c = String(sec.content || sec.text || sec.body || '').trim();
        if (t && c) templateSections.push({ title: t, content: c });
      }
    }
  }

  // 2. Optionally fetch transcript ephemerally if requested and supported
  let transcriptText = '';
  if (options?.includeTranscriptAnalysis !== false) {
    const tr = await getTranscriptEphemerally(recording.id);
    if (tr.available) {
      transcriptText = tr.plainText;
    }
  }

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
  const articleNounRegex = /\b(der|die|das)\s+([A-ZÄÖÜ][a-zäöüß]{2,22})\b/g;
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
  const explicitGrammarEvidenceText = [recording.title, rawAiSummary].filter(Boolean).join('\n');
  for (const gRule of KNOWN_GERMAN_GRAMMAR_TOPICS) {
    if (gRule.pattern.test(combinedCorpus)) {
      grammarSuggestions.push({
        topic: gRule.topic,
        explanationAr: gRule.explanationAr,
        explanationDe: gRule.explanationDe,
        examples: [],
        possibleLearnerDifficulties: [gRule.difficultySuggestion],
        source: sourceType,
        status: 'teacher_review_required',
        explicit: gRule.explicitNamePattern.test(explicitGrammarEvidenceText)
      });
    }
  }

  // Extract explicitly stated homework vs suggested practice
  const homeworkSuggestions: GrainHomeworkSuggestion[] = [];
  const explicitHwRegex = /([^\n.]*\b(?:hausaufgabe\w*|homework|واجب|حل صفحة|übung|seite\s+\d+)\b[^\n.]*)/gi;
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
  if (options?.composeSummary !== false && isDraftSummaryReady(draft, recording.title)) {
    try {
      const participants = resolveLectureParticipantNames(options?.lesson, options?.students);
      const evaluations = options?.studentEvaluations || [];
      const summaryKey = [
        recording.id,
        hashGrainSummarySource(rawAiSummary || transcriptText),
        hashGrainSummarySource(participants.join('|')),
        hashGrainSummarySource(evaluations.map((e) => `${e.name}:${e.evaluationAr}`).join('|'))
      ].join('::');
      const cached = composedSummaryCache.get(summaryKey);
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
    draft
  };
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
  { summary: import('../../types').GrainComposedSummary; source: 'ai' }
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

    if (rawLink1) {
      if (normalizeZoomMeetingUrl(rawLink1)) {
        excludedStatus = 'link_unavailable';
        nonPublicWarnings.push({
          lessonId: lesson.id,
          lessonDate: lesson.date,
          lessonTitle: lesson.title || lesson.groupName,
          classification: 'link_unavailable'
        });
      } else if (isGrainRecordingUrl(rawLink1)) {
        const cls1 = getLessonRecordingShareClassification(lesson, 'recordingLink', discovered);
        if (isParentReadyPublicGrainLink(rawLink1, cls1)) {
          verifiedUrl1 = rawLink1;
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
      }
    }

    if (rawLink2 && !normalizeZoomMeetingUrl(rawLink2)) {
      if (isGrainRecordingUrl(rawLink2)) {
        const cls2 = getLessonRecordingShareClassification(lesson, 'recordingLink2', discovered);
        if (isParentReadyPublicGrainLink(rawLink2, cls2)) {
          verifiedUrl2 = rawLink2;
        } else if (!excludedStatus) {
          excludedStatus = cls2;
        }
      } else if (!/\/_\/public-api\/|\/transcript(\/|$)|\.(mp4|webm)(\?|$)/i.test(rawLink2)) {
        verifiedUrl2 = rawLink2;
      }
    }

    // Grain -> YouTube mirror (2026-12-05): swap a verified Grain link
    // for its complete mirror's YouTube URL. The inclusion decision
    // above is unchanged — a non-public Grain link stays excluded even
    // when a mirror exists; the swap only changes the URL that is sent.
    if (verifiedUrl1) {
      verifiedUrl1 = resolveRecordingUrlWithMirror({
        currentUrl: verifiedUrl1,
        grainRecordingUrl: lesson.grainMeta?.recordingUrl,
        grainRecordingId: lesson.grainMeta?.recordingId,
        mirrors: options.recordingMirrors,
        primaryProvider: options.primaryProvider
      });
    }
    if (verifiedUrl2) {
      verifiedUrl2 = resolveRecordingUrlWithMirror({
        currentUrl: verifiedUrl2,
        grainRecordingUrl: lesson.grainMeta?.recordingUrlPart2,
        grainRecordingId: lesson.grainMeta?.recordingIdPart2,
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
  const setKind = hasGrammar && vocabItems.length > 0 ? 'mixed' : hasGrammar ? 'grammar' : 'vocabulary';

  return normalizeLernstudioSet({
    id: `draft_grain_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    title: options.title || `مراجعة الحصة: ${draft.mainLearningObjectives[0] || 'Deutsch'}`,
    topic: draft.mainLearningObjectives[0] || 'Wiederholung',
    level: options.level || 'A1',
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
