// DIAG-FLIP (temporary) — diagnostic logging for the lesson flip-back bug.
// Added 2026-12-08: Abdo is on Build #854 (commit 696fe858, L-D1/L-D2/L-D3
// dedup fix live) and the problem is STILL the same, so the twin is lost by
// something that is NOT same-id dedup and NOT caught by the L-D3 post-write
// guard. This module only OBSERVES: every line goes to console.log AND to
// an in-memory ring buffer (last 300 lines) that Abdo can export from
// Settings → About & Version ("تصدير سجل التشخيص") and send back.
// ZERO behavior change anywhere: no save/merge/dedup logic is touched.
// To remove: delete this file, its import in AppContext.tsx /
// AppUpdateCard.tsx, and every line marked `// DIAG-FLIP (temporary)`.
import { APP_BUILD_NUMBER } from '../shared/appVersion';
import {
  saveToPhoneSubfolderAndRegister,
  shareFileNative
} from '../services/downloadedFilesService';

const DIAG_FLIP_PREFIX = '[diag-flip]';
const DIAG_FLIP_MAX_LINES = 300;

// Milliseconds since the app (WebView) launched — performance.now() IS ms
// since page load, so the +Nms stamp times the ~1 s flip exactly.
const DIAG_FLIP_T0 =
  typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : 0;

let diagFlipBuffer: string[] = [];
let diagFlipScanned = false;
// Today-statuses seen at the previous fullLessonsRef assignment, so a
// completion that vanishes between two assignments is logged as a DROP.
let diagFlipPrevToday = new Map<string, string>();

function diagFlipNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return Math.max(0, Math.round(performance.now() - DIAG_FLIP_T0));
  }
  return 0;
}

function diagFlipPad(n: number): string {
  return String(n).padStart(2, '0');
}

function diagFlipTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${diagFlipPad(d.getMonth() + 1)}-${diagFlipPad(d.getDate())}`;
}

function diagFlipToTs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

/** Short, still-identifiable id for log lines (ids are long l_auto_… strings). */
export function diagFlipShortId(id: unknown): string {
  const s = String(id ?? '');
  if (!s) return '?';
  return s.length > 20 ? `…${s.slice(-20)}` : s;
}

function diagFlipWho(lesson: any): string {
  const name = lesson?.groupName || lesson?.studentName || lesson?.title || '';
  return name ? String(name).slice(0, 24) : '';
}

/** Core logger: one `[diag-flip] +Nms <msg>` line to console + ring buffer. */
export function diagFlipLog(msg: string): void {
  // Round18: one call = one physical line — a group name/status with
  // a newline forged extra [diag-flip] lines in the exported log.
  const flat = String(msg ?? '').replace(/[\r\n\u2028\u2029]+/g, ' ');
  const line = `${DIAG_FLIP_PREFIX} +${diagFlipNowMs()}ms ${flat}`;
  diagFlipBuffer.push(line);
  if (diagFlipBuffer.length > DIAG_FLIP_MAX_LINES) {
    diagFlipBuffer.splice(0, diagFlipBuffer.length - DIAG_FLIP_MAX_LINES);
  }
  try {
    console.log(line);
  } catch {
    // Logging must never break the app.
  }
}

/** Copy of the buffered lines (oldest first). */
export function diagFlipGetLines(): string[] {
  return [...diagFlipBuffer];
}

/** Test-only reset. */
export function diagFlipClear(): void {
  diagFlipBuffer = [];
  diagFlipScanned = false;
  diagFlipPrevToday = new Map();
}

/**
 * Log one fullLessonsRef assignment: site tag, total count, today's lessons
 * (who/time/status), plus a DROP line for any lesson that was completed or
 * cancelled at the previous assignment and is now scheduled or gone.
 */
export function diagFlipRefAssign(site: string, list: any[]): void {
  const safe = Array.isArray(list) ? list : [];
  const today = diagFlipTodayKey();
  const todays = safe.filter(
    (l) => l && l.id && l.date && String(l.date).slice(0, 10) === today
  );
  const now = new Map<string, string>();
  for (const l of todays) {
    // Round18: duplicate-id twins — a completed/cancelled copy must
    // not be hidden by a scheduled copy seen first (that twin loss is
    // exactly what this log exists to catch).
    const id = String(l.id);
    const status = String(l.status);
    const prev = now.get(id);
    if (!prev || ((status === 'completed' || status === 'cancelled') && prev !== 'completed' && prev !== 'cancelled')) {
      now.set(id, status);
    }
  }
  for (const [id, prevStatus] of diagFlipPrevToday) {
    const cur = now.get(id);
    if (
      (prevStatus === 'completed' || prevStatus === 'cancelled') &&
      cur !== prevStatus
    ) {
      diagFlipLog(
        `REF ${site} DROP id=${diagFlipShortId(id)} was=${prevStatus} now=${cur ?? 'MISSING'} n=${safe.length}`
      );
    }
  }
  diagFlipPrevToday = now;
  const summary =
    todays
      .map(
        (l) =>
          `${diagFlipWho(l) || diagFlipShortId(l.id)}@${l.time || '?'}:${l.status}`
      )
      .join(' ') || '-';
  diagFlipLog(`REF ${site} n=${safe.length} today[${todays.length}]=${summary}`);
}

/**
 * Log one updateFullLessonsStorage op: input vs output counts, plus a DROPS
 * line for any lesson that was completed/cancelled (or had a report) in the
 * input and comes out scheduled, report-less, or missing.
 */
export function diagFlipStorageOp(
  label: string,
  beforeList: any[],
  afterList: any[]
): void {
  const before = new Map<string, any>();
  for (const l of Array.isArray(beforeList) ? beforeList : []) {
    if (l && l.id && !before.has(String(l.id))) before.set(String(l.id), l);
  }
  const after = new Map<string, any>();
  for (const l of Array.isArray(afterList) ? afterList : []) {
    if (l && l.id && !after.has(String(l.id))) after.set(String(l.id), l);
  }
  const events: string[] = [];
  for (const [id, b] of before) {
    const a = after.get(id);
    if (!a) {
      events.push(`${diagFlipShortId(id)} ${b.status}->MISSING`);
    } else if (
      (b.status === 'completed' || b.status === 'cancelled') &&
      a.status !== b.status
    ) {
      events.push(`${diagFlipShortId(id)} ${b.status}->${a.status}`);
    } else if (b.status === 'completed' && b.report && !a.report) {
      events.push(`${diagFlipShortId(id)} report-lost`);
    }
  }
  if (events.length > 0) {
    diagFlipLog(
      `WRITE ${label} in=${before.size} out=${after.size} DROPS: ${events.join(' | ')}`
    );
  } else {
    diagFlipLog(`WRITE ${label} in=${before.size} out=${after.size} ok`);
  }
}

/**
 * Log the merge decision for every lesson that is completed/cancelled on
 * either side of a mergeLessonListsMonotonically call (or whose merged
 * status differs from the existing one): existing vs incoming status +
 * updatedAt, which branch the timestamps imply, and the merged result.
 */
export function diagFlipMergeDecisions(
  existingList: any[],
  incomingList: any[],
  mergedList: any[],
  mode: string
): void {
  const byId = (list: any[]): Map<string, any> => {
    const m = new Map<string, any>();
    for (const l of Array.isArray(list) ? list : []) {
      if (l && l.id && !m.has(String(l.id))) m.set(String(l.id), l);
    }
    return m;
  };
  const ex = byId(existingList);
  const inc = byId(incomingList);
  const mg = byId(mergedList);
  // Hang hunt 2026-12-24: this used to console.log one line per
  // completed/cancelled lesson on EVERY lessons-effect run (measured
  // 300 log calls for a 450-lesson active window; each console.log
  // crosses the WebView bridge on device) and flooded the 300-line
  // ring buffer, evicting the lines that matter. Aggregate: one
  // summary line per merge that has anything interesting (a merge
  // with nothing completed/cancelled/downgraded stays silent, as
  // before — otherwise the summary itself floods the buffer) +
  // individual lines only for downgrades / one-side-only completed
  // lessons (the flip-back signal), capped.
  let interestingCount = 0;
  let downgradeCount = 0;
  const detailLines: string[] = [];
  const logOne = (id: string, e: any, i: any): void => {
    const m = mg.get(id);
    const eTs = e ? diagFlipToTs(e.updatedAt) : 0;
    const iTs = i ? diagFlipToTs(i.updatedAt) : 0;
    const branch =
      !e || !i
        ? 'one-side-only'
        : eTs > iTs
          ? 'existing-newer'
          : eTs === iTs
            ? 'equal'
            : 'incoming-newer';
    const downgrade =
      e && m && m.status !== e.status ? ` DOWNGRADE->${m.status}` : '';
    if (downgrade) downgradeCount++;
    if ((downgrade || branch === 'one-side-only') && detailLines.length < 20) {
      detailLines.push(
        `MERGE ${mode} id=${diagFlipShortId(id)} ex=${e ? `${e.status}@${eTs}` : 'ABSENT'} inc=${i ? `${i.status}@${iTs}` : 'ABSENT'} branch=${branch} merged=${m ? m.status : 'MISSING'}${downgrade}`
      );
    }
  };
  for (const [id, e] of ex) {
    const i = inc.get(id);
    if (!i) continue;
    const interesting =
      e.status === 'completed' ||
      e.status === 'cancelled' ||
      i.status === 'completed' ||
      i.status === 'cancelled' ||
      (mg.get(id) && mg.get(id).status !== e.status);
    if (interesting) { interestingCount++; logOne(id, e, i); }
  }
  for (const [id, i] of inc) {
    if (!ex.has(id) && (i.status === 'completed' || i.status === 'cancelled')) {
      interestingCount++;
      logOne(id, undefined, i);
    }
  }
  for (const line of detailLines) diagFlipLog(line);
  if (interestingCount > 0) {
    diagFlipLog(
      `MERGE ${mode} summary interesting=${interestingCount} downgrades=${downgradeCount} ex=${ex.size} inc=${inc.size} merged=${mg.size}`
    );
  }
}

/**
 * One-time startup scan of the RAW stored dl_lessons list (before any
 * dedup): how many records, how many duplicate ids, and for each duplicate
 * the order + statuses. Settles the duplicate question on the live device.
 */
export function diagFlipScanDuplicates(list: any[]): void {
  if (diagFlipScanned) return;
  diagFlipScanned = true;
  const safe = Array.isArray(list) ? list : [];
  const byId = new Map<string, any[]>();
  for (const l of safe) {
    if (!l || !l.id) continue;
    const key = String(l.id);
    const arr = byId.get(key);
    if (arr) arr.push(l);
    else byId.set(key, [l]);
  }
  let dupIds = 0;
  for (const [id, copies] of byId) {
    if (copies.length < 2) continue;
    dupIds++;
    const detail = copies
      .map(
        (c, i) =>
          `[${i}]${c.status}${c.report ? '+report' : ''}${c.deleted ? '+deleted' : ''}`
      )
      .join(' ');
    diagFlipLog(`SCAN dup id=${diagFlipShortId(id)} x${copies.length} ${detail}`);
  }
  diagFlipLog(
    `SCAN startup n=${safe.length} unique=${byId.size} dupIds=${dupIds} ${dupIds === 0 ? 'no-duplicates' : ''}`
  );
}

/**
 * Export the buffered log: writes a .txt file with the app build number +
 * timestamp in the header (same save helper the backup export uses), then
 * opens the native share sheet so Abdo can send it (e.g. WhatsApp) without
 * a computer. Returns 'shared' when the sheet opened, 'saved' when the
 * user dismissed it (file is still on the phone under Downloaded Files),
 * 'failed' when the file could not even be written.
 */
export async function diagFlipExportLog(): Promise<{
  fileName: string;
  result: 'shared' | 'saved' | 'failed';
  lines: number;
}> {
  const lines = diagFlipGetLines();
  const now = new Date();
  const stamp = `${now.getFullYear()}${diagFlipPad(now.getMonth() + 1)}${diagFlipPad(now.getDate())}_${diagFlipPad(now.getHours())}${diagFlipPad(now.getMinutes())}`;
  const fileName = `diag-flip-log_build-${APP_BUILD_NUMBER}_${stamp}.txt`;
  const header = [
    'Gluck — lesson flip-back diagnostic log (TEMPORARY build)',
    `build: ${APP_BUILD_NUMBER}`,
    `exported: ${now.toISOString()} (local: ${now.toLocaleString()})`,
    `lines: ${lines.length}`,
    'How to read: REF = a fullLessonsRef assignment (the writer). WRITE = one',
    'updateFullLessonsStorage op (input -> output). MERGE = one [lessons]-effect',
    'or cloud merge decision for a completed/cancelled lesson. SAVE/CANCEL =',
    'the save or cancel call (found = lesson was stored, twin = a copy was',
    'prepended for a projected lesson). GUARD = the L-D3 post-write check.',
    'DROP/DOWNGRADE = a completion that vanished — the line right above it',
    'names the writer that did it. +Nms = milliseconds since app launch.',
    '---'
  ].join('\n');
  const text = `${header}\n${lines.join('\n')}\n`;
  try {
    const rec = await saveToPhoneSubfolderAndRegister({
      title: 'سجل تشخيص قلب الحصص',
      fileName,
      category: 'backups',
      actionType: 'export_data',
      format: 'txt',
      textContent: text,
      showNativeToast: false
    });
    const shareResult = await shareFileNative(
      rec.nativeUri,
      fileName,
      'سجل تشخيص قلب الحصص'
    );
    return {
      fileName,
      result:
        shareResult === 'shared'
          ? 'shared'
          : shareResult === 'cancelled'
            ? 'saved'
            : 'failed',
      lines: lines.length
    };
  } catch {
    return { fileName, result: 'failed', lines: lines.length };
  }
}
