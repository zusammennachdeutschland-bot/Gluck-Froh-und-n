/**
 * Auto Payment Detection — Phase 1 + 1.5 service (2026-12-11, plan §4–§6).
 *
 * On-device only. NOTHING here leaves the phone:
 * - Detected transfers + the learned sender→student map live in local
 *   storage keys `dl_detected_payments_v1` / `dl_sender_payment_map_v1`
 *   (same localforage/localStorage pattern as the rest of the app).
 *   They are NEVER written to Firestore and NEVER synced (no sync key
 *   references them anywhere).
 * - The full SMS text is never stored — only the extracted fields the
 *   parsers return (amount, sender name, reference, date, account last-4).
 * - Detected payments are purged after 90 days (plan §7).
 * - NOTHING in this file records a payment. Recording happens only from
 *   the teacher's tap on a confirmation card, through the existing
 *   manual path. This service only suggests.
 *
 * Phase 1.5 (2026-12-11): message understanding is AI-first when the
 * free Gemini path is available (Abdo approved AI understanding of
 * transfer messages, Arabic or English, for InstaPay and Vodafone Cash),
 * with the regex parsers as the offline fallback. The AI call receives
 * the message text through the existing free Gemini path only, for
 * whitelisted senders only; the AI answer is validated and any failure
 * falls through to regex — the scan never blocks on AI.
 */

import { Capacitor, registerPlugin } from '@capacitor/core';
import { storage } from './storageService';
import {
  isKnownInstaPaySender,
  parseInstaPaySms,
  hasInstaPayArabicMarkers,
  hasInstaPayEnglishMarkers,
} from '../utils/instapaySmsParser';
import {
  hasVodafoneCashTransferMarkers,
  isKnownVodafoneCashSender,
  normalizePhoneDigits,
  parseVodafoneCashSms,
} from '../utils/vodafoneCashSmsParser';
import {
  normalizeTransferReference,
  parseTransferMessageWithAi,
  type AiGenerateText,
  type AiParsedTransfer,
} from '../utils/transferMessageAiParser';
import { isAiLogicConfigured } from './aiLogicService';
import { normalizeSearchText } from '../utils/nameUtils';
import { normalizeDateToISO } from '../utils/timeUtils';
import type { DuePaymentCycle } from '../utils/paymentUtils';
import type { Student } from '../types';

export const DETECTED_PAYMENTS_STORAGE_KEY = 'dl_detected_payments_v1';
export const SENDER_PAYMENT_MAP_STORAGE_KEY = 'dl_sender_payment_map_v1';
/** Manual scan window (plan §8/§11 Phase 1): last 7 days only. */
export const SCAN_WINDOW_DAYS = 7;
/** Detected payments are kept 90 days max, then purged (plan §7). */
export const DETECTED_RETENTION_DAYS = 90;

export type DetectionConfidence = 'learned' | 'suggested' | 'unknown';

/** Transfer channels the service understands (Phase 1.5 adds Vodafone Cash + AI-detected bank). */
export type TransferSource = 'instapay' | 'vodafonecash' | 'bank';

/**
 * One parsed transfer, whatever understood it (AI first, regex fallback).
 * Only extracted fields — the message text never reaches this shape.
 */
export interface ParsedTransfer {
  source: TransferSource;
  amount: number;
  senderName: string;
  senderNameNormalized: string;
  /** Alphanumeric reference / txn id, lower-cased — the dedup key. */
  reference: string;
  transferDateIso: string;
  /** Last 4 digits of the receiving account (InstaPay), when present. */
  accountLast4?: string;
  /** Sender wallet phone, 11 digits (Vodafone Cash). */
  senderPhone?: string;
  /** Receiving wallet number (Vodafone Cash), when present. */
  walletNumber?: string;
  senderId: string;
  /** Which layer understood the message. */
  parsedBy?: 'ai' | 'regex';
}

/** Display label for a channel (used by the Finance card). */
export function transferChannelLabel(source: TransferSource): string {
  if (source === 'vodafonecash') return 'Vodafone Cash';
  if (source === 'bank') return 'Bank';
  return 'InstaPay';
}

/**
 * Review17 #3: which finance account a detected transfer most likely
 * landed in — the confirmation card's picker default. An account
 * whose number ends with the transfer's last-4 wins; otherwise the
 * channel decides (Vodafone Cash → wallet, InstaPay/bank → bank).
 * Undefined when nothing matches: the caller falls back to the
 * default account, and the teacher can always pick another.
 */
export function suggestTransferAccountId(
  transfer: Pick<DetectedTransfer, 'source' | 'accountLast4'>,
  accounts: Array<{ id: string; type?: string; accountNumber?: string; deleted?: boolean; isActive?: boolean; currency?: string }>
): string | undefined {
  // Review19 #7: a detected transfer is EGP money. A suspended account
  // takes no new operations (pay-time resolution would silently move
  // the money to a different account than the card shows), and a
  // foreign-currency account must never book the EGP amount 1:1.
  const live = (accounts || []).filter(a =>
    a && !a.deleted && a.isActive !== false
    && (a.currency || 'EGP').toUpperCase() === 'EGP');
  const last4 = String(transfer?.accountLast4 || '').replace(/\D/g, '');
  if (last4.length === 4) {
    const byNumber = live.find(a =>
      String(a.accountNumber || '').replace(/\D/g, '').endsWith(last4));
    if (byNumber) return byNumber.id;
  }
  const wantedType = transfer?.source === 'vodafonecash' ? 'wallet' : 'bank';
  return live.find(a => a.type === wantedType)?.id;
}

/** Sender-ID check (legacy for InstaPay + Vodafone Cash). NOTE: this
 * is NO LONGER sufficient for InstaPay — InstaPay notices arrive from
 * the bank (CIB), so the scan never pre-filters on it; content decides
 * (see parseTransferMessage). Kept for callers that only have a sender. */
export function isKnownTransferSender(senderId?: string | null): boolean {
  return isKnownInstaPaySender(senderId) || isKnownVodafoneCashSender(senderId);
}

export interface DetectedTransfer {
  /** Dedup key: the lower-cased alphanumeric reference. */
  id: string;
  source: TransferSource;
  amount: number;
  senderName: string;
  senderNameNormalized: string;
  reference: string;
  transferDateIso: string;
  accountLast4?: string;
  senderPhone?: string;
  walletNumber?: string;
  senderId: string;
  detectedAtMs: number;
  status: 'pending' | 'confirmed' | 'dismissed';
  /** Student filled by the learned map / name suggestion, if any. */
  suggestedStudentId?: string;
  confidence: DetectionConfidence;
  /** Due cycle the amount exactly matches, when one exists. */
  matchedCycleId?: string;
  /** All due cycles the transfer is suggested to cover (siblings case:
   * one transfer paying several family members' cycles at once). */
  matchedCycleIds?: string[];
  /** What the suggested coverage is (see findCycleCoverage). */
  coverageKind?: CoverageKind;
  /** PaymentRecord id created on confirmation, when confirmed. */
  confirmedPaymentId?: string;
  /** Review 2026-12-16 (#6): allocations already recorded for this
   * transfer before a partial failure. A retry must skip these cycles
   * and split only the unrecorded remainder — re-splitting the full
   * amount over the remaining cycle recorded 1800 for a 1200 transfer. */
  recordedAllocations?: { cycleId: string; studentId: string; amount: number }[];
}

export interface SenderPaymentMapping {
  /** Fingerprint: source + sender identity (phone for wallets, name + last-4 for banks). */
  senderKey: string;
  source: TransferSource;
  senderName: string;
  senderNameNormalized: string;
  accountLast4?: string;
  senderPhone?: string;
  studentId: string;
  firstSeenAtMs: number;
  lastSeenAtMs: number;
  /** Consecutive confirmations for this sender→student pair. */
  confirmCount: number;
  lastAmount: number;
}

/**
 * Fingerprint of a sender (plan §6): per-SENDER, not per-name — the same
 * name from a different account is a different sender until confirmed.
 * Wallet senders are keyed by phone (plan §3); bank senders by
 * normalized name + account last-4.
 */
export function buildSenderKey(
  source: TransferSource,
  senderNameNormalized: string,
  accountLast4?: string,
  senderPhone?: string
): string {
  if (senderPhone) return `${source}:${normalizePhoneDigits(senderPhone)}`;
  return `${source}:${senderNameNormalized}:${accountLast4 || '----'}`;
}

export function senderKeyForTransfer(transfer: ParsedTransfer): string {
  return buildSenderKey(
    transfer.source,
    transfer.senderNameNormalized,
    transfer.accountLast4,
    transfer.senderPhone
  );
}

// ---------------------------------------------------------------------------
// Store (injectable so tests run on a memory store, not device storage)
// ---------------------------------------------------------------------------

export interface DetectionStore {
  loadDetected(): Promise<DetectedTransfer[]>;
  saveDetected(list: DetectedTransfer[]): Promise<void>;
  loadMappings(): Promise<SenderPaymentMapping[]>;
  saveMappings(list: SenderPaymentMapping[]): Promise<void>;
}

export const localDetectionStore: DetectionStore = {
  async loadDetected() {
    return (await storage.getItem<DetectedTransfer[]>(DETECTED_PAYMENTS_STORAGE_KEY)) || [];
  },
  async saveDetected(list) {
    await storage.setItem(DETECTED_PAYMENTS_STORAGE_KEY, list);
  },
  async loadMappings() {
    return (await storage.getItem<SenderPaymentMapping[]>(SENDER_PAYMENT_MAP_STORAGE_KEY)) || [];
  },
  async saveMappings(list) {
    await storage.setItem(SENDER_PAYMENT_MAP_STORAGE_KEY, list);
  },
};

/** In-memory store for tests / web preview. */
export function createMemoryDetectionStore(
  initial?: { detected?: DetectedTransfer[]; mappings?: SenderPaymentMapping[] }
): DetectionStore & { detected: DetectedTransfer[]; mappings: SenderPaymentMapping[] } {
  const state = {
    detected: [...(initial?.detected || [])],
    mappings: [...(initial?.mappings || [])],
  };
  return {
    ...state,
    async loadDetected() {
      return [...state.detected];
    },
    async saveDetected(list) {
      state.detected = [...list];
    },
    async loadMappings() {
      return [...state.mappings];
    },
    async saveMappings(list) {
      state.mappings = [...list];
    },
  };
}

// ---------------------------------------------------------------------------
// Matching (§5)
// ---------------------------------------------------------------------------

export interface StudentSuggestion {
  studentId?: string;
  confidence: DetectionConfidence;
}

/**
 * Suggests a student for a transfer: the learned map first; otherwise a
 * parent-name match (the sender's normalized name contains the parent's
 * normalized name, or vice versa — a 4-part sender name vs a 2-part
 * parent name). A name alone never yields more than 'suggested'.
 */
export function suggestStudentForTransfer(
  transfer: ParsedTransfer,
  students: Student[],
  mappings: SenderPaymentMapping[]
): StudentSuggestion {
  const learned = mappings.find((m) => m.senderKey === senderKeyForTransfer(transfer));
  if (learned) {
    const student = (students || []).find((s) => s && s.id === learned.studentId && !s.deleted && s.status !== 'archived');
    if (student) return { studentId: student.id, confidence: 'learned' };
    // Learned student is gone (archived/deleted) — fall through to name match.
  }
  const senderNorm = transfer.senderNameNormalized;
  const active = (students || []).filter((s) => s && !s.deleted && s.status !== 'archived');
  // Wallet senders: the sender phone matching a parent's phone is a
  // suggestion (plan §5) — a phone is stronger than a bare name.
  const senderPhone = transfer.senderPhone ? normalizePhoneDigits(transfer.senderPhone) : '';
  if (senderPhone) {
    const byPhone = active.find(
      (s) => normalizePhoneDigits(s.parentPhone) === senderPhone
    );
    if (byPhone) return { studentId: byPhone.id, confidence: 'suggested' };
  }
  if (!senderNorm) return { confidence: 'unknown' };
  for (const student of active) {
    const parentNorm = normalizeSearchText(student.parentName);
    if (!parentNorm) continue;
    if (senderNorm.includes(parentNorm) || parentNorm.includes(senderNorm)) {
      return { studentId: student.id, confidence: 'suggested' };
    }
    // First-two-words match (parent recorded as 2-part, sender as 4-part).
    const parentTokens = parentNorm.split(/\s+/).filter(Boolean);
    if (parentTokens.length >= 2) {
      const twoPart = parentTokens.slice(0, 2).join(' ');
      if (senderNorm.includes(twoPart)) return { studentId: student.id, confidence: 'suggested' };
    }
  }
  return { confidence: 'unknown' };
}

/** Due cycles of one student, in the order calculateDuePaymentCycles gave them. */
export function dueCyclesForStudent(cycles: DuePaymentCycle[], studentId: string): DuePaymentCycle[] {
  return (cycles || []).filter((c) => c && c.studentId === studentId);
}

/**
 * The due cycle the transfer amount settles exactly (plan §5 'confirmed'
 * level). A partial / advance amount matches nothing — the card shows the
 * «amount does not match a due debt» warning instead of guessing.
 */
export function findExactDueCycle(
  transfer: ParsedTransfer,
  cycles: DuePaymentCycle[]
): DuePaymentCycle | undefined {
  if (!transfer || transfer.amount <= 0) return undefined;
  return (cycles || []).find(
    (c) => c && Math.abs(Number(c.amountDue) - transfer.amount) < 0.005
  );
}

/**
 * Siblings coverage (2026-12-11): one transfer from a parent may pay
 * for BOTH siblings at once (e.g. 2× one cycle), so exact-amount
 * matching against a single cycle misses real payments.
 *
 * Siblings = active students sharing the same normalized parent phone
 * as the suggested student (the family). Coverage is computed over
 * the family's due cycles (amountDue > 0 only — a cycle with no price
 * is never covered; missing price is 0 and 0 never matches), oldest
 * first. The oldest-first prefix wins when it is exact; otherwise an
 * exact subset is searched (bounded DFS, earliest cycles preferred)
 * so e.g. 500+600+400 with a 1000 transfer still finds 600+400
 * instead of reporting 'partial' (P2-14):
 * - total == amount and >1 student involved → 'siblings'
 * - total == amount and one student → 'exact'
 * - amount > total of ALL family due cycles → 'overpay' (covers them
 *   all; `leftover` is the advance remainder)
 * - amount < the first due cycle → 'partial' (no coverage suggested)
 * - no due cycles / amount <= 0 → 'none'
 *
 * This is a SUGGESTION only — the teacher picks the covered cycles on
 * the confirmation card. Late-lesson / arrears matching is out of scope.
 */
export type CoverageKind = 'exact' | 'siblings' | 'overpay' | 'partial' | 'none';

export interface CycleCoverage {
  kind: CoverageKind;
  cycles: DuePaymentCycle[];
  /** Sum of the covered cycles' amountDue. */
  total: number;
  /** transfer amount − total, > 0 only for 'overpay'. */
  leftover: number;
}

export function familyStudentsFor(studentId: string, students: Student[]): Student[] {
  const self = (students || []).find((s) => s && s.id === studentId);
  if (!self) return [];
  const phone = normalizePhoneDigits(self.parentPhone || '');
  const active = (students || []).filter((s) => s && !s.deleted && s.status !== 'archived');
  if (!phone) return [self];
  const family = active.filter((s) => normalizePhoneDigits(s.parentPhone || '') === phone);
  return family.length > 0 ? family : [self];
}

export function findCycleCoverage(
  amount: number,
  cycles: DuePaymentCycle[]
): CycleCoverage {
  const none: CycleCoverage = { kind: 'none', cycles: [], total: 0, leftover: 0 };
  if (!amount || amount <= 0) return none;
  const due = (cycles || []).filter((c) => c && Number(c.amountDue) > 0);
  if (due.length === 0) return none;
  const picked: DuePaymentCycle[] = [];
  let total = 0;
  for (const cycle of due) {
    if (total >= amount - 0.005) break;
    picked.push(cycle);
    total += Number(cycle.amountDue);
  }
  const exactResult = (cycles: DuePaymentCycle[], sum: number): CycleCoverage => ({
    kind: new Set(cycles.map((c) => c.studentId)).size > 1 ? 'siblings' : 'exact',
    cycles,
    total: sum,
    leftover: 0,
  });
  if (Math.abs(total - amount) < 0.005) return exactResult(picked, total);
  const allTotal = due.reduce((sum, c) => sum + Number(c.amountDue), 0);
  if (allTotal < amount - 0.005) {
    // Every family due cycle is covered and money is left over.
    return { kind: 'overpay', cycles: due, total: allTotal, leftover: amount - allTotal };
  }
  // P2-14: exact-subset search (cents, include-earliest-first DFS
  // with suffix-sum pruning, node-bounded; family cycle lists are
  // small, and past the bound we keep the old 'partial' answer).
  const targetCents = Math.round(amount * 100);
  const cents = due.map((c) => Math.round(Number(c.amountDue) * 100));
  const suffix: number[] = new Array(due.length + 1).fill(0);
  for (let i = due.length - 1; i >= 0; i--) suffix[i] = suffix[i + 1] + cents[i];
  let nodes = 0;
  const chosen: number[] = [];
  const search = (idx: number, sumCents: number): boolean => {
    if (sumCents === targetCents) return chosen.length > 0;
    if (idx >= due.length || sumCents > targetCents) return false;
    if (sumCents + suffix[idx] < targetCents) return false;
    if (++nodes > 100000) return false;
    chosen.push(idx);
    if (search(idx + 1, sumCents + cents[idx])) return true;
    chosen.pop();
    return search(idx + 1, sumCents);
  };
  if (due.length <= 64 && search(0, 0)) {
    const cycles = chosen.map((i) => due[i]);
    return exactResult(cycles, cycles.reduce((sum, c) => sum + Number(c.amountDue), 0));
  }
  // No exact subset: the transfer does not settle a whole set of cycles.
  return { kind: 'partial', cycles: [], total: 0, leftover: 0 };
}

/**
 * Day filter (2026-12-11): the picker lists are crowded, so the teacher
 * can narrow them to one day. A cycle counts for a day when any of its
 * lessonDates falls on that day (labels are `DD/MM/YYYY (Session n/m)`
 * or raw ISO `YYYY-MM-DD`).
 */
export function cycleHasLessonOnDay(cycle: DuePaymentCycle, dayIso: string): boolean {
  if (!cycle || !dayIso) return false;
  for (const label of cycle.lessonDates || []) {
    if (!label || typeof label !== 'string') continue;
    const match = label.match(/(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{1,2}-\d{1,2})/);
    if (!match) continue;
    if (normalizeDateToISO(match[1]) === dayIso) return true;
  }
  return false;
}

/**
 * Splits one transfer amount across the selected cycles, oldest first:
 * each cycle gets its full amountDue until the money runs out. Used by
 * the confirmation card so one tap records one payment per cycle.
 */
export function splitAmountAcrossCycles(
  amount: number,
  cycles: DuePaymentCycle[]
): Array<{ cycle: DuePaymentCycle; amountPaid: number }> {
  let remaining = Math.max(0, Number(amount) || 0);
  const out: Array<{ cycle: DuePaymentCycle; amountPaid: number }> = [];
  for (const cycle of cycles || []) {
    if (remaining <= 0) break;
    const due = Math.max(0, Number(cycle.amountDue) || 0);
    if (due <= 0) continue;
    const paid = Math.min(remaining, due);
    out.push({ cycle, amountPaid: paid });
    remaining -= paid;
  }
  // Review 2026-12-15 P1-5: overpay leftover rides on the LAST cycle
  // — the card promises it stays as an advance, and
  // the cycle-payment path converts the excess over the cycle due
  // into advance credit. Dropping it here made the money vanish.
  if (remaining > 0 && out.length > 0) {
    out[out.length - 1] = {
      ...out[out.length - 1],
      amountPaid: Math.round((out[out.length - 1].amountPaid + remaining) * 100) / 100,
    };
  }
  return out;
}

// ---------------------------------------------------------------------------
// Ingest + dedup + retention
// ---------------------------------------------------------------------------

export interface IngestSummary {
  added: number;
  duplicates: number;
  rejectedZero: number;
  purged: number;
}

export function purgeOldDetected(
  list: DetectedTransfer[],
  nowMs: number = Date.now()
): { kept: DetectedTransfer[]; purged: number } {
  const cutoff = nowMs - DETECTED_RETENTION_DAYS * 24 * 60 * 60 * 1000;
  const kept = list.filter((d) => (d.detectedAtMs || 0) >= cutoff);
  return { kept, purged: list.length - kept.length };
}

/**
 * Ingests parsed transfers: dedups by reference, rejects amount 0,
 * purges entries older than 90 days. Returns only extracted fields —
 * the caller never passes message text in, so none can be stored.
 */
export async function ingestParsedTransfers(
  store: DetectionStore,
  transfers: ParsedTransfer[],
  students: Student[],
  cycles: DuePaymentCycle[],
  nowMs: number = Date.now()
): Promise<IngestSummary> {
  const existing = await store.loadDetected();
  const mappings = await store.loadMappings();
  const { kept, purged } = purgeOldDetected(existing, nowMs);
  const seenRefs = new Set(kept.map((d) => normalizeTransferReference(d.reference)));
  let added = 0;
  let duplicates = 0;
  let rejectedZero = 0;
  const next = [...kept];
  for (const transfer of transfers || []) {
    if (!transfer || transfer.amount <= 0) {
      rejectedZero += 1;
      continue;
    }
    const refKey = normalizeTransferReference(transfer.reference);
    if (seenRefs.has(refKey)) {
      duplicates += 1;
      continue;
    }
    seenRefs.add(refKey);
    const suggestion = suggestStudentForTransfer(transfer, students, mappings);
    // Siblings coverage (2026-12-11): one transfer may pay for both
    // siblings at once, so match across the whole family (same parent
    // phone), not just the suggested student's own cycles.
    const familyIds = suggestion.studentId
      ? new Set(familyStudentsFor(suggestion.studentId, students).map((s) => s.id))
      : new Set<string>();
    const familyCycles = suggestion.studentId
      ? (cycles || []).filter((c) => c && familyIds.has(c.studentId))
      : [];
    const coverage = suggestion.studentId
      ? findCycleCoverage(transfer.amount, familyCycles)
      : { kind: 'none' as const, cycles: [] as DuePaymentCycle[], total: 0, leftover: 0 };
    const exactCycle = coverage.cycles.length > 0 ? coverage.cycles[0] : undefined;
    next.push({
      id: refKey,
      source: transfer.source,
      amount: transfer.amount,
      senderName: transfer.senderName,
      senderNameNormalized: transfer.senderNameNormalized,
      reference: refKey,
      transferDateIso: transfer.transferDateIso,
      ...(transfer.accountLast4 ? { accountLast4: transfer.accountLast4 } : {}),
      ...(transfer.senderPhone ? { senderPhone: transfer.senderPhone } : {}),
      ...(transfer.walletNumber ? { walletNumber: transfer.walletNumber } : {}),
      senderId: transfer.senderId,
      detectedAtMs: nowMs,
      status: 'pending',
      ...(suggestion.studentId ? { suggestedStudentId: suggestion.studentId } : {}),
      confidence: suggestion.confidence,
      ...(exactCycle ? { matchedCycleId: exactCycle.id } : {}),
      ...(coverage.cycles.length > 0
        ? {
            matchedCycleIds: coverage.cycles.map((c) => c.id),
            coverageKind: coverage.kind,
          }
        : {}),
    });
    added += 1;
  }
  await store.saveDetected(next);
  return { added, duplicates, rejectedZero, purged };
}

// ---------------------------------------------------------------------------
// Learned map: learn / correct / delete / clear (§6)
// ---------------------------------------------------------------------------

/**
 * Learns (or reinforces) a sender→student link after the teacher confirms
 * a payment. A correction — confirming a DIFFERENT student for a known
 * sender — replaces the link and resets the count to 1.
 */
export async function learnSenderMapping(
  store: DetectionStore,
  transfer: ParsedTransfer,
  studentId: string,
  nowMs: number = Date.now()
): Promise<SenderPaymentMapping> {
  const mappings = await store.loadMappings();
  const senderKey = senderKeyForTransfer(transfer);
  const idx = mappings.findIndex((m) => m.senderKey === senderKey);
  if (idx >= 0) {
    const prev = mappings[idx];
    const corrected = prev.studentId !== studentId;
    const updated: SenderPaymentMapping = {
      ...prev,
      studentId,
      senderName: transfer.senderName,
      senderNameNormalized: transfer.senderNameNormalized,
      ...(transfer.accountLast4 ? { accountLast4: transfer.accountLast4 } : {}),
      ...(transfer.senderPhone ? { senderPhone: transfer.senderPhone } : {}),
      lastSeenAtMs: nowMs,
      confirmCount: corrected ? 1 : prev.confirmCount + 1,
      lastAmount: transfer.amount,
    };
    mappings[idx] = updated;
    await store.saveMappings(mappings);
    return updated;
  }
  const created: SenderPaymentMapping = {
    senderKey,
    source: transfer.source,
    senderName: transfer.senderName,
    senderNameNormalized: transfer.senderNameNormalized,
    ...(transfer.accountLast4 ? { accountLast4: transfer.accountLast4 } : {}),
    ...(transfer.senderPhone ? { senderPhone: transfer.senderPhone } : {}),
    studentId,
    firstSeenAtMs: nowMs,
    lastSeenAtMs: nowMs,
    confirmCount: 1,
    lastAmount: transfer.amount,
  };
  await store.saveMappings([...mappings, created]);
  return created;
}

export async function deleteSenderMapping(
  store: DetectionStore,
  senderKey: string
): Promise<void> {
  const mappings = await store.loadMappings();
  await store.saveMappings(mappings.filter((m) => m.senderKey !== senderKey));
}

/** Kill switch: forgets everything the map ever learned (§6). */
export async function clearAllSenderMappings(store: DetectionStore): Promise<void> {
  await store.saveMappings([]);
}

/** #6: what a (re)confirm still has to record for this transfer. */
export function remainingTransferAllocations(
  transfer: Pick<DetectedTransfer, 'amount' | 'recordedAllocations'>,
  selected: DuePaymentCycle[]
): { amountLeft: number; cycles: DuePaymentCycle[] } {
  const recorded = transfer.recordedAllocations || [];
  const recordedCycleIds = new Set(recorded.map(r => r.cycleId));
  const recordedTotal = recorded.reduce((sum, r) => sum + (Number(r.amount) || 0), 0);
  return {
    amountLeft: Math.max(0, Math.round(((Number(transfer.amount) || 0) - recordedTotal) * 100) / 100),
    cycles: (selected || []).filter(c => !recordedCycleIds.has(c.id)),
  };
}

/** #6: persist one recorded allocation immediately, before the next. */
export async function recordTransferAllocation(
  store: DetectionStore,
  reference: string,
  allocation: { cycleId: string; studentId: string; amount: number }
): Promise<void> {
  const list = await store.loadDetected();
  const refKey = normalizeTransferReference(reference);
  await store.saveDetected(
    list.map((d) => {
      if (normalizeTransferReference(d.id) !== refKey && normalizeTransferReference(d.reference) !== refKey) return d;
      const existing = d.recordedAllocations || [];
      if (existing.some(r => r.cycleId === allocation.cycleId)) return d;
      return { ...d, recordedAllocations: [...existing, allocation] };
    })
  );
}

export async function markDetectedConfirmed(
  store: DetectionStore,
  reference: string,
  confirmedPaymentId?: string
): Promise<void> {
  const list = await store.loadDetected();
  const refKey = normalizeTransferReference(reference);
  await store.saveDetected(
    list.map((d) =>
      normalizeTransferReference(d.id) === refKey || normalizeTransferReference(d.reference) === refKey
        ? { ...d, status: 'confirmed' as const, ...(confirmedPaymentId ? { confirmedPaymentId } : {}) }
        : d
    )
  );
}

export async function markDetectedDismissed(
  store: DetectionStore,
  reference: string
): Promise<void> {
  const list = await store.loadDetected();
  const refKey = normalizeTransferReference(reference);
  await store.saveDetected(
    list.map((d) =>
      normalizeTransferReference(d.id) === refKey || normalizeTransferReference(d.reference) === refKey
        ? { ...d, status: 'dismissed' as const }
        : d
    )
  );
}

// ---------------------------------------------------------------------------
// SMS access — plugin abstraction (Capacitor/Android; graceful on web)
// ---------------------------------------------------------------------------

export interface SmsMessage {
  sender: string;
  body: string;
  receivedAtMs: number;
}

export interface SmsReader {
  /** False on web / when the native plugin is unavailable. */
  isAvailable(): boolean;
  checkPermission(): Promise<{ granted: boolean }>;
  /** Requested in context (from the scan button), never at install. */
  requestPermission(): Promise<{ granted: boolean }>;
  listMessages(sinceMs: number): Promise<SmsMessage[]>;
}

const SmsReaderPlugin = registerPlugin<any>('SmsReader');

// Native wiring (2026-12-11, apk-590 bug): SmsReaderPlugin is a LOCAL
// plugin, not an npm package, so Capacitor's capacitor.plugins.json
// auto-load never sees it — it MUST be registered in MainActivity
// (registerPlugin(SmsReaderPlugin.class)). Without that line the plugin
// is never instantiated and every call below throws Unimplemented,
// which these catch blocks turn into { granted: false } — so the scan
// reports "permission not granted" and the Android dialog never
// appears, exactly the apk-590 symptom. See
// src/tests/paymentSmsPermission20261211.test.ts, which pins the
// registration so this can never silently regress again.

function parseSmsPermissionResult(res: any): { granted: boolean } {
  const granted = res?.sms === 'granted' || res?.granted === true;
  return { granted };
}

/**
 * Capacitor SMS reader. On Android it talks to the native SmsReaderPlugin
 * (android/.../SmsReaderPlugin.java — Telephony SMS inbox, last-N-days
 * query, whitelisted senders only). On web there is no SMS inbox, so
 * isAvailable() is false and the UI falls back to manual paste.
 */
export const capacitorSmsReader: SmsReader = {
  isAvailable(): boolean {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  },
  async checkPermission() {
    if (!this.isAvailable()) return { granted: false };
    try {
      return parseSmsPermissionResult(await SmsReaderPlugin.checkPermissions());
    } catch {
      return { granted: false };
    }
  },
  async requestPermission() {
    if (!this.isAvailable()) return { granted: false };
    try {
      return parseSmsPermissionResult(await SmsReaderPlugin.requestPermissions());
    } catch {
      return { granted: false };
    }
  },
  async listMessages(sinceMs: number) {
    const res = await SmsReaderPlugin.listMessages({ sinceMs });
    const messages = Array.isArray(res?.messages) ? res.messages : [];
    return messages
      .filter((m: any) => m && typeof m.body === 'string')
      .map((m: any) => ({
        sender: String(m.sender || ''),
        body: m.body,
        receivedAtMs: Number(m.receivedAtMs || 0),
      }));
  },
};

export interface ScanSummary extends IngestSummary {
  scanned: number;
  parsed: number;
  ignoredSenders: number;
  /** How many of the parsed transfers the AI understood (0 when AI is off). */
  aiParsed: number;
  permissionGranted: boolean;
  available: boolean;
}

export interface AiScanOptions {
  /**
   * Injected text generator for the AI layer (tests pass a mock).
   * When omitted, the free Gemini path is used — only when it is
   * configured; otherwise the scan silently stays regex-only.
   */
  generateText?: AiGenerateText;
  /** false disables the AI layer entirely (regex only). Default true. */
  enabled?: boolean;
}

/**
 * Parses ONE message, AI first when the free Gemini path is available,
 * regex fallback otherwise.
 *
 * Content-based InstaPay (2026-12-11, CIB fix): there is NO sender
 * named "InstaPay" on the teacher's phone — InstaPay notices arrive
 * from his bank (CIB). So the sender ID is never a gate for InstaPay.
 * As agreed with the teacher, the AI is the PRIMARY path: the message
 * is understood by the free Gemini path (which also LEARNS — a
 * confirmed sender→student link auto-fills the student next time).
 * The regex is only the offline FALLBACK when the AI is unavailable
 * or its answer is invalid. A lightweight marker gate runs before any
 * AI call — only a body carrying the instant-transfer wording may
 * reach Gemini; an unknown sender's OTP/ad never reaches it and is
 * never stored. English wording (no regex shape collected yet) may
 * reach the AI only when it carries the strict English markers; the
 * AI answer is still fully validated and any failure means null.
 * An AI answer whose channel disagrees with the content is rejected
 * and falls through to regex. Any AI failure (offline, quota, invalid
 * answer) falls through to regex — the scan never blocks on AI.
 */
export async function parseTransferMessage(
  sender: string,
  body: string,
  receivedAtMs: number = Date.now(),
  aiOpts?: AiScanOptions | null
): Promise<ParsedTransfer | null> {
  const isVfCash = isKnownVodafoneCashSender(sender);
  if (isVfCash) {
    const expected: TransferSource = 'vodafonecash';
    // Content gate (review16 #3), mirroring the InstaPay marker gate:
    // only transfer-like Vodafone mail may reach the AI — OTP /
    // balance / promo / outbound messages from a Vodafone sender are
    // never sent externally. They still fall to the regex below,
    // which rejects anything that is not the strict transfer shape.
    const aiEnabled =
      aiOpts !== null && aiOpts?.enabled !== false && hasVodafoneCashTransferMarkers(body);
    if (aiEnabled) {
      let ai: AiParsedTransfer | null = null;
      try {
        if (aiOpts?.generateText) {
          ai = await parseTransferMessageWithAi(body, {
            generateText: aiOpts.generateText,
            senderId: sender,
            receivedAtMs,
          });
        } else if (isAiLogicConfigured()) {
          ai = await parseTransferMessageWithAi(body, {
            senderId: sender,
            receivedAtMs,
          });
        }
      } catch {
        ai = null;
      }
      if (ai && ai.source === expected) {
        return { ...ai, parsedBy: 'ai' as const };
      }
    }
    const result = parseVodafoneCashSms(sender, body, receivedAtMs);
    return result.ok ? { ...result.transfer, parsedBy: 'regex' as const } : null;
  }

  // InstaPay, content-based, AI FIRST (as agreed): the marker gate is
  // the only offline check before Gemini — OTP/ads never reach the AI.
  // The strict regex is only the fallback when the AI is unavailable
  // or its answer is invalid.
  if (!hasInstaPayArabicMarkers(body) && !hasInstaPayEnglishMarkers(body)) return null;

  const aiEnabled = aiOpts !== null && aiOpts?.enabled !== false;
  if (aiEnabled) {
    let ai: AiParsedTransfer | null = null;
    try {
      if (aiOpts?.generateText) {
        ai = await parseTransferMessageWithAi(body, {
          generateText: aiOpts.generateText,
          senderId: sender,
          receivedAtMs,
        });
      } else if (isAiLogicConfigured()) {
        ai = await parseTransferMessageWithAi(body, {
          senderId: sender,
          receivedAtMs,
        });
      }
    } catch {
      ai = null;
    }
    // The AI channel must agree with the content; a mismatch (e.g. an
    // InstaPay SMS the model calls a bank transfer) is rejected.
    if (ai && ai.source === 'instapay') {
      return { ...ai, parsedBy: 'ai' as const };
    }
  }

  // Regex fallback (Arabic only) when the AI is unavailable/invalid.
  // English has no regex shape yet — without a valid AI answer it is null.
  const regexResult = parseInstaPaySms(sender, body, receivedAtMs);
  if (!regexResult.ok) return null;
  return { ...regexResult.transfer, parsedBy: 'regex' as const };
}

/**
 * Manual scan (Phase 1 + 1.5, content-based InstaPay since 2026-12-11):
 * last 7 days. No sender pre-filter for InstaPay — InstaPay notices
 * arrive from the bank (CIB), so every message is content-checked by
 * parseTransferMessage (strict regex gate before any AI call); only
 * messages that parse as transfers are counted, the rest are ignored.
 * Requests the SMS permission in context when needed; never at install.
 */
export async function scanTransferMessages(
  reader: SmsReader,
  store: DetectionStore,
  students: Student[],
  cycles: DuePaymentCycle[],
  opts?: { nowMs?: number; daysBack?: number; ai?: AiScanOptions | null }
): Promise<ScanSummary> {
  const nowMs = opts?.nowMs ?? Date.now();
  const daysBack = opts?.daysBack ?? SCAN_WINDOW_DAYS;
  if (!reader.isAvailable()) {
    return {
      scanned: 0, parsed: 0, ignoredSenders: 0, aiParsed: 0,
      added: 0, duplicates: 0, rejectedZero: 0, purged: 0,
      permissionGranted: false, available: false,
    };
  }
  let permission = await reader.checkPermission();
  if (!permission.granted) permission = await reader.requestPermission();
  if (!permission.granted) {
    return {
      scanned: 0, parsed: 0, ignoredSenders: 0, aiParsed: 0,
      added: 0, duplicates: 0, rejectedZero: 0, purged: 0,
      permissionGranted: false, available: true,
    };
  }
  const sinceMs = nowMs - daysBack * 24 * 60 * 60 * 1000;
  const messages = await reader.listMessages(sinceMs);
  let ignoredSenders = 0;
  let aiParsed = 0;
  const parsed: ParsedTransfer[] = [];
  for (const msg of messages) {
    // No sender pre-filter: InstaPay is content-based (CIB fix) — the
    // content check inside parseTransferMessage decides, and only a
    // strict transfer shape may reach the AI layer.
    const transfer = await parseTransferMessage(
      msg.sender,
      msg.body,
      msg.receivedAtMs,
      opts?.ai ?? undefined
    );
    if (transfer) {
      if (transfer.parsedBy === 'ai') aiParsed += 1;
      parsed.push(transfer);
    } else {
      ignoredSenders += 1;
    }
  }
  const ingest = await ingestParsedTransfers(store, parsed, students, cycles, nowMs);
  return {
    scanned: messages.length,
    parsed: parsed.length,
    ignoredSenders,
    aiParsed,
    ...ingest,
    permissionGranted: true,
    available: true,
  };
}

/**
 * Web fallback: paste one SMS text manually (also the testing path).
 * Content-based for InstaPay (CIB fix): the InstaPay shape is tried
 * first whatever the sender ID is — an InstaPay sender never parses a
 * Vodafone Cash text and vice versa. Vodafone Cash still gates on its
 * sender IDs (the wallet identity is the sender).
 * (The async paste path below is the lenient one: the teacher pasted
 * the text himself, so it tries both formats when the AI is off.)
 */
export function parsePastedSmsText(
  text: string,
  senderId: string = 'InstaPay',
  receivedAtMs: number = Date.now()
): { ok: true; transfer: ParsedTransfer } | { ok: false; reason: string } {
  // NOTE: this tsconfig sets strictNullChecks:false, which defeats
  // discriminated-union narrowing on `ok` — hence the cast for the
  // failure reason (same pattern the Phase 1 tests use).
  const asInstapay = parseInstaPaySms(senderId, text, receivedAtMs);
  if (asInstapay.ok) {
    return { ok: true, transfer: { ...asInstapay.transfer, parsedBy: 'regex' as const } };
  }
  if (isKnownVodafoneCashSender(senderId)) {
    const result = parseVodafoneCashSms(senderId, text, receivedAtMs);
    return result.ok
      ? { ok: true, transfer: { ...result.transfer, parsedBy: 'regex' as const } }
      : { ok: false, reason: (result as { ok: false; reason: string }).reason };
  }
  return { ok: false, reason: (asInstapay as { ok: false; reason: string }).reason };
}

/**
 * Pasted-text path, AI first: the teacher pasted the message himself,
 * so the AI layer runs without a sender whitelist (the AI channel must
 * still be instapay / vodafonecash / bank and the answer validated).
 * Any AI failure falls through to the regex paste parser above.
 */
export async function parsePastedSmsTextWithAi(
  text: string,
  opts?: AiScanOptions | null
): Promise<{ ok: true; transfer: ParsedTransfer } | { ok: false; reason: string }> {
  const trimmed = (text || '').trim();
  if (!trimmed) return { ok: false, reason: 'not_a_transfer' };
  const aiEnabled = opts !== null && opts?.enabled !== false;
  if (aiEnabled) {
    let ai: AiParsedTransfer | null = null;
    try {
      if (opts?.generateText) {
        ai = await parseTransferMessageWithAi(trimmed, { generateText: opts.generateText });
      } else if (isAiLogicConfigured()) {
        ai = await parseTransferMessageWithAi(trimmed, {});
      }
    } catch {
      ai = null;
    }
    if (ai) {
      const senderId =
        ai.source === 'instapay' ? 'InstaPay' : ai.source === 'vodafonecash' ? 'VF-Cash' : 'Bank';
      return { ok: true, transfer: { ...ai, senderId, parsedBy: 'ai' as const } };
    }
  }
  // Regex fallback: the teacher pasted this text himself, so both
  // formats are tried with their canonical sender IDs.
  const asInstapay = parsePastedSmsText(trimmed, 'InstaPay');
  if (asInstapay.ok) return asInstapay;
  return parsePastedSmsText(trimmed, 'VF-Cash');
}
