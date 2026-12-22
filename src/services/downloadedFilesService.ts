import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Toast } from '@capacitor/toast';
import { buildWhatsAppUrl, openWhatsAppUrl } from '../utils/phoneUtils';
import { escapeHtml } from '../utils/securityUtils';
import { wirePrintWindow } from '../utils/printWindow';
import { storage } from './storageService';

export const APP_ROOT_FOLDER = 'Gluck_Lernstudio';

export type DownloadedFileCategory =
  | 'worksheets'       // أوراق العمل والسيتات
  | 'certificates'     // الشهادات والتكريمات
  | 'parent_reports'   // تقارير الحصص وأولياء الأمور
  | 'schedules'        // الجداول المدرسية والحصص
  | 'school_plans'     // الخطط الأسبوعية وزيارات المتابعة والخطط العلاجية
  | 'finance'          // المالية والإيصالات
  | 'backups';         // النسخ الاحتياطية وجهات الاتصال

export type DownloadedFileActionType =
  | 'whatsapp'
  | 'print'
  | 'download_pdf'
  | 'download_image'
  | 'export_data';

export type DownloadedFileFormat =
  | 'pdf'
  | 'png'
  | 'jpg'
  | 'txt'
  | 'html'
  | 'ics'
  | 'json'
  | 'csv'
  | 'vcf';

export const SUBFOLDER_BY_CATEGORY: Record<DownloadedFileCategory, string> = {
  worksheets: 'Worksheets',
  certificates: 'Certificates',
  parent_reports: 'Parent_Reports',
  schedules: 'Schedules',
  school_plans: 'School_Plans_And_Visits',
  finance: 'Finance_And_Receipts',
  backups: 'Backups_And_Contacts'
};

export const CATEGORY_LABELS_AR: Record<DownloadedFileCategory, string> = {
  worksheets: 'أوراق العمل والسيتات',
  certificates: 'الشهادات والتكريمات',
  parent_reports: 'تقارير الحصص وأولياء الأمور',
  schedules: 'الجداول المدرسية والحصص',
  school_plans: 'الخطط الأسبوعية والزيارات',
  finance: 'الإيصالات والمالية',
  backups: 'النسخ الاحتياطية وجهات الاتصال'
};

export interface DownloadedFileRecord {
  id: string;
  title: string;
  fileName: string;
  category: DownloadedFileCategory;
  subFolder: string;
  fullStoragePath: string; // e.g. Documents/Gluck_Lernstudio/Certificates/Zertifikat_Ahmed.pdf
  nativeUri?: string;
  /**
   * M17: the Capacitor directory the file was ACTUALLY written to. The
   * save path falls back Documents → ExternalStorage → Data → Cache, so
   * the delete path must know which one won — the old code always tried
   * Documents and left the file on disk whenever a fallback had applied.
   */
  storageDirectory?: Directory;
  actionType: DownloadedFileActionType;
  format: DownloadedFileFormat;
  createdAt: string; // ISO string
  dateStr: string;   // YYYY-MM-DD
  studentId?: string;
  studentName?: string;
  groupId?: string;
  groupName?: string;
  recipientPhone?: string;
  textContent?: string;       // Stored text for reports/receipts/messages
  previewDataUrl?: string;    // Compact preview or data URL if small enough
  fileSizeBytes?: number;
  /**
   * S10 (sixth pass): true when this entry arrived over P2P from the paired
   * device. The file itself lives on that device's disk, not here — the
   * entry is listed only. Never share / delete-from-disk a remote entry.
   */
  remoteOnly?: boolean;
  /** R20-syncfix (army15 #3): original origin of a remoteOnly entry,
   * preserved so it is not re-stamped as this device's new record
   * (and re-sent) after every unrelated local edit. */
  originDeviceId?: string;
  originRevision?: number;
}

const STORAGE_KEY_DOWNLOADED_FILES = 'gluck_downloaded_files_registry_v1';
const MAX_STORED_RECORDS = 350;

/**
 * Sanitizes a filename so it is safe across Android, Windows, macOS, and Linux filesystems.
 */
export function sanitizeStorageFileName(rawName: string, ext?: string): string {
  // R23 R11: dot-only names ('..', '...') survived as traversal/hidden
  // filenames, and a junk ext ('../../evil') injected path segments.
  let cleaned = String(rawName || 'File')
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/^\.+/, '')
    // R23R17: trailing dots/spaces are stripped by Windows/Android
    // filesystems, so 'Report.' + '.pdf' became 'Report..pdf' on disk
    // and 'Report. ' collided with 'Report'.
    .replace(/[. ]+$/, '');
  if (!cleaned) cleaned = 'File';

  let result = cleaned;
  if (ext) {
    const cleanExt = String(ext).replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (cleanExt && !cleaned.toLowerCase().endsWith(`.${cleanExt}`)) {
      result = `${cleaned}.${cleanExt}`;
    }
  }
  // R23R17: reserved Windows device names (CON/PRN/AUX/NUL/COM1-9/
  // LPT1-9, with or without extension) cannot be created at all.
  const dotIdx = result.indexOf('.');
  const stem = dotIdx >= 0 ? result.slice(0, dotIdx) : result;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(stem)) {
    result = `${stem}_${dotIdx >= 0 ? result.slice(dotIdx) : ''}`;
  }
  // R23R17: one filename component caps at 255 BYTES — a long Arabic
  // title (2 bytes/char) passed a char check and the native write
  // failed. Truncate the stem, preserving the extension.
  const encoder = new TextEncoder();
  if (encoder.encode(result).length > 255) {
    const lastDot = result.lastIndexOf('.');
    const suffix = lastDot > 0 && result.length - lastDot <= 11 ? result.slice(lastDot) : '';
    const budget = 255 - encoder.encode(suffix).length;
    let stemPart = suffix ? result.slice(0, lastDot) : result;
    while (stemPart && encoder.encode(stemPart).length > budget) {
      stemPart = stemPart.slice(0, -1);
    }
    result = `${stemPart.replace(/[. ]+$/, '') || 'File'}${suffix}`;
  }
  return result;
}

/**
 * Review 14 #60: two certificates for the same student/title, or two
 * group report cards in the same second, generated the same file name
 * and the native write silently overwrote the older file (its registry
 * record then pointed at the newer content). Suffix ` (2)`, ` (3)`…
 * until the name is free among the taken names.
 */
export function uniqueStorageFileName(fileName: string, takenNames: Iterable<string>): string {
  // R23R17: a bare string taken-list iterated char-by-char, a junk
  // fileName crashed, and 'Report.pdf ' (trailing space the
  // filesystem strips) did not count as taken — the "unique" name
  // then overwrote the existing file.
  const name = typeof fileName === 'string' && fileName.trim()
    ? fileName.trim().replace(/[. ]+$/, '') || 'File'
    : 'File';
  const fold = (n: unknown) => (typeof n === 'string'
    ? n.trim().replace(/[. ]+$/, '').toLowerCase()
    : '');
  const taken = new Set(
    Array.from(
      takenNames && typeof takenNames !== 'string' ? takenNames : [],
      fold
    )
  ); // R23 R11 junk taken rows crashed on toLowerCase
  if (!taken.has(fold(name))) return name;
  const dot = name.lastIndexOf('.');
  const base = (dot > 0 ? name.slice(0, dot) : name).replace(/ \(\d+\)$/, '');
  const ext = dot > 0 ? name.slice(dot) : '';
  for (let i = 2; ; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (!taken.has(fold(candidate))) return candidate;
  }
}

/**
 * Ensures the root folder `Gluck_Lernstudio` and the category subfolder exist on the device.
 */
export async function ensureAppSubfolderExists(
  category: DownloadedFileCategory
): Promise<{ directory: Directory; folderPath: string; displayPath: string }> {
  const subFolder = SUBFOLDER_BY_CATEGORY[category] || 'General';
  const relFolderPath = `${APP_ROOT_FOLDER}/${subFolder}`;

  if (!Capacitor.isNativePlatform()) {
    return {
      directory: Directory.Documents,
      folderPath: relFolderPath,
      displayPath: `Downloads/${relFolderPath}`
    };
  }

  // 1. Try Directory.Documents (Standard internal storage Documents/Gluck_Lernstudio/<SubFolder>)
  try {
    await Filesystem.mkdir({
      path: relFolderPath,
      directory: Directory.Documents,
      recursive: true
    });
    return {
      directory: Directory.Documents,
      folderPath: relFolderPath,
      displayPath: `Documents/${relFolderPath}`
    };
  } catch (err1: any) {
    if (err1?.message?.includes('exists') || err1?.code === 'OS-DIR-EXISTS') {
      return {
        directory: Directory.Documents,
        folderPath: relFolderPath,
        displayPath: `Documents/${relFolderPath}`
      };
    }
  }

  // 2. Try Directory.ExternalStorage
  try {
    await Filesystem.mkdir({
      path: relFolderPath,
      directory: Directory.ExternalStorage,
      recursive: true
    });
    return {
      directory: Directory.ExternalStorage,
      folderPath: relFolderPath,
      displayPath: `InternalStorage/${relFolderPath}`
    };
  } catch (err2: any) {
    if (err2?.message?.includes('exists') || err2?.code === 'OS-DIR-EXISTS') {
      return {
        directory: Directory.ExternalStorage,
        folderPath: relFolderPath,
        displayPath: `InternalStorage/${relFolderPath}`
      };
    }
  }

  // 3. Fallback to Directory.Data
  try {
    await Filesystem.mkdir({
      path: relFolderPath,
      directory: Directory.Data,
      recursive: true
    });
    return {
      directory: Directory.Data,
      folderPath: relFolderPath,
      displayPath: `AppStorage/${relFolderPath}`
    };
  } catch {
    return {
      directory: Directory.Cache,
      folderPath: relFolderPath,
      displayPath: `Cache/${relFolderPath}`
    };
  }
}

// R14-15/44: the localStorage copy can be a quota-truncated subset
// (150 of 350, previews stripped) while IndexedDB holds the full
// registry. Reading only localStorage and saving that back overwrote
// the fuller IndexedDB copy. Mutations now (a) hydrate from IndexedDB
// once, (b) run through a serial queue, and (c) base read-modify-write
// on the full in-memory registry, never the truncated mirror.
let registryLocalCache: DownloadedFileRecord[] | null = null;
let registryFullCache: DownloadedFileRecord[] | null = null;
let registryHydratePromise: Promise<DownloadedFileRecord[]> | null = null;
let registryHydrated = false;
let registryQueue: Promise<unknown> = Promise.resolve();

function enqueueRegistryOp<T>(fn: () => Promise<T>): Promise<T> {
  const run = registryQueue.then(fn, fn);
  registryQueue = run.catch(() => {});
  return run;
}

function readLocalRegistryMirror(): DownloadedFileRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_DOWNLOADED_FILES);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    console.warn('Failed to parse downloaded files registry:', e);
    return [];
  }
}

// R41: P2P/stored registry shapes — padded ids duplicated the
// local file, enum variants fell to defaults, Arabic size/revision
// dropped, epoch/{seconds} createdAt sorted oldest.
const dlTrimId41 = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const dlNum41 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (c) => String(c.charCodeAt(0) - (c.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
const dlStampMs41 = (v: unknown): number => {
  const norm = (n: number): number => !Number.isFinite(n) || n <= 0 ? 0
    : n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  const direct = dlNum41(v);
  if (direct !== null) return norm(direct);
  if (typeof v === 'string' && v.trim()) {
    const t = v.normalize('NFKC').replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
      (c) => String(c.charCodeAt(0) - (c.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660))).trim();
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? norm(ms) : 0;
  }
  if (v && typeof v === 'object') {
    const sec = dlNum41((v as any).seconds) ?? dlNum41((v as any)._seconds);
    if (sec !== null && sec > 0) return norm(sec * 1000);
  }
  return 0;
};
const dlTok41 = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '').trim().toLowerCase()
      .replace(/[\s-]+/g, '_').replace(/^_+|_+$/g, '')
  : '';
const dlCreatedIso41 = (v: unknown): string => {
  const ms = dlStampMs41(v);
  return ms > 0 ? new Date(ms).toISOString() : (typeof v === 'string' ? v : '');
};

function unionRegistryRecords(
  primary: DownloadedFileRecord[],
  secondary: DownloadedFileRecord[]
): DownloadedFileRecord[] {
  const byId = new Map<string, DownloadedFileRecord>();
  for (const r of [...primary, ...secondary]) {
    const id41 = dlTrimId41(r?.id); // R41
    if (r && id41 && !byId.has(id41)) byId.set(id41, { ...r, id: id41 });
  }
  return Array.from(byId.values()).slice(0, MAX_STORED_RECORDS);
}

/** Load the full registry from IndexedDB (once) and return it. */
export function hydrateDownloadedFilesRegistry(): Promise<DownloadedFileRecord[]> {
  // After the first hydration the in-memory full cache is authoritative;
  // returning the first snapshot would resurrect deleted/cleared rows.
  if (registryHydrated && registryFullCache) return Promise.resolve(registryFullCache);
  if (!registryHydratePromise) {
    registryHydratePromise = (async () => {
      let durable: DownloadedFileRecord[] = [];
      try {
        const raw = await storage.getItem(STORAGE_KEY_DOWNLOADED_FILES);
        const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Array.isArray(parsed)) durable = parsed;
      } catch { durable = []; }
      const known = registryFullCache ?? readLocalRegistryMirror();
      registryFullCache = unionRegistryRecords(known, durable);
      registryLocalCache = registryFullCache;
      // Integrator: registryHydrated flips only at the END (below).
      // Setting it here let a concurrent save take the early-return
      // path and finish BEFORE this hydration's migration write +
      // 'hydrated' event — the event clobbered the save's
      // droppedCount, and the migration could write the pre-save
      // union over the just-saved registry.
      // Team 2 (2026-12-21) migration: the registry's localStorage
      // mirror (previews ~90 KB each) is dropped once IndexedDB
      // provably holds the union — verified durable read-back first,
      // remove the mirror only then. If IndexedDB cannot confirm,
      // the mirror stays as the sole readable copy.
      let legacyMirrorPresent = false;
      try { legacyMirrorPresent = localStorage.getItem(STORAGE_KEY_DOWNLOADED_FILES) !== null; } catch { /* blocked store */ }
      if (legacyMirrorPresent) {
        try {
          await storage.setItem(STORAGE_KEY_DOWNLOADED_FILES, registryFullCache);
          if (await storage.verifyDurableReadBackValue(STORAGE_KEY_DOWNLOADED_FILES, registryFullCache)) {
            try { localStorage.removeItem(STORAGE_KEY_DOWNLOADED_FILES); } catch { /* mirror stays; IDB is authoritative */ }
          }
        } catch { /* keep the localStorage mirror; never lose the registry */ }
      }
      registryHydrated = true;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('gluck_downloaded_files_updated', { detail: { hydrated: true, saved: true, droppedCount: 0, quotaDroppedCount: 0 } }));
      }
      return registryFullCache;
    })();
  }
  return registryHydratePromise;
}

/**
 * Synchronous registry view (localStorage mirror / last written form).
 * Authoritative full list: hydrateDownloadedFilesRegistry().
 */
export function getDownloadedFilesRegistry(): DownloadedFileRecord[] {
  void hydrateDownloadedFilesRegistry().catch(() => {});
  if (registryLocalCache) return [...registryLocalCache];
  return readLocalRegistryMirror();
}

/**
 * S10 (sixth pass): the P2P-safe shape of one registry entry — metadata
 * only (name / date / kind / who it is for). The device-local fields are
 * stripped: `nativeUri`, `fullStoragePath` and `storageDirectory` point
 * at this device's disk, `previewDataUrl` is bulk, and `textContent` can
 * hold report text. The peer lists the entry; it cannot open the file.
 */
export function toDownloadedFileSyncMeta(
  record: DownloadedFileRecord
): import('../types').DownloadedFileSyncMeta | null {
  if (!record || !dlTrimId41(record.id)) return null; // R41
  return {
    id: dlTrimId41(record.id),
    title: record.title || record.fileName || '',
    fileName: record.fileName || '',
    category: record.category,
    subFolder: record.subFolder || '',
    actionType: record.actionType,
    format: record.format,
    createdAt: dlCreatedIso41(record.createdAt), // R41
    dateStr: record.dateStr || '',
    studentId: record.studentId,
    studentName: record.studentName,
    groupId: record.groupId,
    groupName: record.groupName,
    fileSizeBytes: dlNum41(record.fileSizeBytes) ?? undefined,
    updatedAt: dlStampMs41(record.createdAt),
    ...(record.originDeviceId ? { originDeviceId: record.originDeviceId } : {}),
    ...(dlNum41(record.originRevision) !== null ? { originRevision: dlNum41(record.originRevision) as number } : {})
  };
}

/**
 * S10 (sixth pass): union merge for the registry metadata received over
 * P2P. A local entry always wins for its own id — it carries the real
 * on-disk URI — so an incoming metadata-only copy never overwrites the
 * local file reference. Entries the peer saved (and this device has never
 * seen) are appended as `remoteOnly` list entries, newest first, capped
 * at 350 like the registry itself.
 */
export function mergeDownloadedFilesMetadata(
  local: DownloadedFileRecord[],
  incoming: Array<import('../types').DownloadedFileSyncMeta>
): DownloadedFileRecord[] {
  const byId = new Map<string, DownloadedFileRecord>();
  for (const r of Array.isArray(local) ? local : []) {
    const id41 = dlTrimId41(r?.id); // R41
    if (r && id41) byId.set(id41, { ...r, id: id41 });
  }
  for (const m of Array.isArray(incoming) ? incoming : []) {
    const mid41 = dlTrimId41(m?.id); // R41
    if (!m || !mid41 || byId.has(mid41)) continue;
    byId.set(mid41, {
      id: mid41,
      title: m.title || m.fileName || '',
      fileName: m.fileName || '',
      // R23 R11: peer-supplied enum junk ('__proto__', 'exe') was cast
      // verbatim into the registry; whitelist against the known sets.
      category: (Object.prototype.hasOwnProperty.call(SUBFOLDER_BY_CATEGORY, dlTok41(m.category)) // R41
        ? dlTok41(m.category) : 'parent_reports') as DownloadedFileCategory,
      subFolder: typeof m.subFolder === 'string' ? m.subFolder : '',
      fullStoragePath: '',
      actionType: (['whatsapp', 'print', 'download_pdf', 'download_image', 'export_data'].includes(dlTok41(m.actionType)) // R41
        ? dlTok41(m.actionType) : 'download_pdf') as DownloadedFileActionType,
      format: (['pdf', 'png', 'jpg', 'txt', 'html', 'ics', 'json', 'csv', 'vcf'].includes(dlTok41(m.format))
        ? dlTok41(m.format) : 'pdf') as DownloadedFileFormat,
      createdAt: dlCreatedIso41(m.createdAt),
      dateStr: m.dateStr || '',
      studentId: m.studentId,
      studentName: m.studentName,
      groupId: m.groupId,
      groupName: m.groupName,
      fileSizeBytes: (dlNum41(m.fileSizeBytes) ?? -1) >= 0 // R41
        ? (dlNum41(m.fileSizeBytes) as number) : undefined,
      remoteOnly: true,
      ...(m.originDeviceId ? { originDeviceId: m.originDeviceId } : {}),
      ...(dlNum41(m.originRevision) !== null ? { originRevision: dlNum41(m.originRevision) as number } : {})
    });
  }
  return Array.from(byId.values())
    .sort((a, b) => dlStampMs41(b.createdAt) - dlStampMs41(a.createdAt)) // R41
    .slice(0, MAX_STORED_RECORDS);
}

export interface SaveRegistryResult {
  /** True when the registry landed in at least one durable store. */
  saved: boolean;
  /** How many oldest entries the 350 cap dropped on this save (0 normally). */
  droppedCount: number;
  /**
   * F8: how many oldest entries the QUOTA fallback dropped on this save
   * (0 normally). Unlike the cap, this is a storage-pressure loss — the
   * caller must surface it to the user, never drop silently.
   */
  quotaDroppedCount: number;
}

/**
 * Saves the updated registry and broadcasts a live event so UI components update immediately.
 * N27 (review 2026-12-07): the registry used to live in raw localStorage
 * only — quota-evictable, unmigrated, and its second quota failure was
 * swallowed silently, so a file could be on disk with no registry entry
 * while the caller reported success. The registry is now written through
 * the storage service (IndexedDB) as well, and the result reports whether
 * the save landed and how many entries the cap dropped. The localStorage
 * write still happens synchronously first: the registry has synchronous
 * readers (UI + tests), so the mirror must update in the same tick.
 *
 * Exported (not just module-private) so the F8 regression test can pin
 * the quota fallback's accounting directly — the public
 * saveToPhoneSubfolderAndRegister path always adds one more record and
 * the storage-service mirror can overwrite the localStorage result.
 */
async function saveRegistryNow(records: DownloadedFileRecord[]): Promise<SaveRegistryResult> {
  const droppedCount = Math.max(0, records.length - MAX_STORED_RECORDS);
  const trimmed = records.slice(0, MAX_STORED_RECORDS);
  if (droppedCount > 0) {
    console.warn(
      `Downloaded files registry capped at ${MAX_STORED_RECORDS} entries — dropped ${droppedCount} oldest entr${droppedCount === 1 ? 'y' : 'ies'} (their files stay on disk, unregistered).`
    );
  }
  // Team 2 (2026-12-21): IndexedDB is the registry's only durable
  // home (the key is localforage-only heavy in storageService, so no
  // localStorage mirror is written). Synchronous readers use the
  // in-memory caches below, updated in the same tick. The old
  // localStorage ladder (strip previews, then keep newest 150 and
  // report quotaDroppedCount) now runs ONLY when IndexedDB itself
  // fails — e.g. no IndexedDB in this runtime — so the registry is
  // never lost, and a full localStorage can no longer truncate it.
  registryFullCache = trimmed;
  registryLocalCache = trimmed;
  let durableSaved = false;
  try {
    // Heavy key: no localStorage mirror is ever written, so setItem
    // resolving means the primary DB holds it (it throws otherwise).
    // (verifyDurableReadBackValue would flush unrelated pending
    // writes and could fail this save for another key's problem.)
    await storage.setItem(STORAGE_KEY_DOWNLOADED_FILES, trimmed);
    durableSaved = true;
  } catch (err) {
    console.error('Failed to persist downloaded files registry to IndexedDB:', err);
  }
  let localSaved = false;
  let quotaDroppedCount = 0;
  if (durableSaved) {
    // Hand the quota back: drop any legacy mirror now that IndexedDB
    // holds the full registry.
    try { localStorage.removeItem(STORAGE_KEY_DOWNLOADED_FILES); } catch { /* mirror stays; IDB authoritative */ }
  } else {
    try {
      const lightweight = trimmed.map(r => ({ ...r, previewDataUrl: undefined }));
      localStorage.setItem(STORAGE_KEY_DOWNLOADED_FILES, JSON.stringify(lightweight));
      localSaved = true;
      registryLocalCache = lightweight;
    } catch {
      try {
        const newestKept = trimmed.slice(0, 150).map(r => ({ ...r, previewDataUrl: undefined }));
        localStorage.setItem(STORAGE_KEY_DOWNLOADED_FILES, JSON.stringify(newestKept));
        localSaved = true;
        registryLocalCache = newestKept;
        quotaDroppedCount = trimmed.length - newestKept.length;
        console.warn(
          `Downloaded files registry still over quota after stripping previews — kept the newest 150 entries, dropped ${quotaDroppedCount} oldest (their files stay on disk, unregistered).`
        );
      } catch {
        // Nowhere durable: in-memory copy serves this session only.
      }
    }
  }
  const saved = localSaved || durableSaved;
  if (!saved) {
    console.error(
      'Downloaded files registry could not be saved anywhere — the file is on disk but has no registry entry (invisible in Downloaded Files).'
    );
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('gluck_downloaded_files_updated', { detail: { saved, droppedCount, quotaDroppedCount } })
    );
  }
  return { saved, droppedCount, quotaDroppedCount };
}

/**
 * Public save = upsert into the full registry (queued + hydrated), so a
 * caller holding the truncated localStorage view can never overwrite
 * the fuller IndexedDB registry with its subset (R14-15). Deletions go
 * through deleteDownloadedFileRecord / clearDownloadedFilesRegistry.
 */
export function saveDownloadedFilesRegistry(
  records: DownloadedFileRecord[]
): Promise<SaveRegistryResult> {
  return enqueueRegistryOp(async () => {
    const full = await hydrateDownloadedFilesRegistry();
    return saveRegistryNow(unionRegistryRecords(records, full));
  });
}

export interface SaveAndRegisterFileInput {
  title: string;
  fileName: string;
  category: DownloadedFileCategory;
  actionType: DownloadedFileActionType;
  format: DownloadedFileFormat;
  /**
   * Either base64 data (or data URL) for binary files, OR utf-8 text content for text/html/json/csv/ics/vcf
   */
  base64OrDataUrl?: string;
  textContent?: string;
  studentId?: string;
  studentName?: string;
  groupId?: string;
  groupName?: string;
  recipientPhone?: string;
  previewDataUrl?: string;
  showNativeToast?: boolean;
}

/**
 * Saves the file into the structured phone internal folder `Documents/Gluck_Lernstudio/<SubFolder>/<fileName>`
 * (when on Capacitor Android/iOS) AND registers it in the central Downloaded Files Registry.
 */
export async function saveToPhoneSubfolderAndRegister(
  input: SaveAndRegisterFileInput
): Promise<DownloadedFileRecord> {
  const now = new Date();
  const isoStr = now.toISOString();
  const localDateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const subFolder = SUBFOLDER_BY_CATEGORY[input.category] || 'General';
  // Review 14 #60: never overwrite an earlier file with the same name in
  // this category folder — uniquify against the registry, then against
  // the disk itself (a file whose registry record was dropped/capped).
  let safeFileName = uniqueStorageFileName(
    sanitizeStorageFileName(input.fileName, input.format),
    getDownloadedFilesRegistry()
      .filter((r) => r.category === input.category)
      .map((r) => r.fileName)
  );

  const folderInfo = await ensureAppSubfolderExists(input.category);
  if (Capacitor.isNativePlatform()) {
    for (let attempt = 0; attempt < 50; attempt++) {
      try {
        await Filesystem.stat({
          path: `${folderInfo.folderPath}/${safeFileName}`,
          directory: folderInfo.directory
        });
      } catch {
        break; // not on disk — name is free
      }
      safeFileName = uniqueStorageFileName(safeFileName, [safeFileName]);
    }
  }
  const relativeFilePath = `${folderInfo.folderPath}/${safeFileName}`;
  let finalDisplayPath = `${folderInfo.displayPath}/${safeFileName}`;
  let savedNativeUri: string | undefined;
  // M17: remember which directory the file actually landed in (the
  // primary write can fall back to Cache below).
  let savedDirectory: Directory | undefined;
  let estimatedBytes = 0;

  if (input.base64OrDataUrl) {
    const cleanB64 = input.base64OrDataUrl.includes(',')
      ? input.base64OrDataUrl.split(',')[1]
      : input.base64OrDataUrl;
    estimatedBytes = Math.round((cleanB64.length * 3) / 4);

    if (Capacitor.isNativePlatform()) {
      try {
        const writeRes = await Filesystem.writeFile({
          path: relativeFilePath,
          data: cleanB64,
          directory: folderInfo.directory,
          recursive: true
        });
        savedNativeUri = writeRes.uri;
        savedDirectory = folderInfo.directory;
      } catch (err) {
        console.warn('Primary subfolder write failed, falling back to Cache subfolder:', err);
        try {
          const cacheRes = await Filesystem.writeFile({
            path: relativeFilePath,
            data: cleanB64,
            directory: Directory.Cache,
            recursive: true
          });
          savedNativeUri = cacheRes.uri;
          savedDirectory = Directory.Cache;
          finalDisplayPath = `Cache/${relativeFilePath}`;
        } catch (cacheErr) {
          console.warn('Cache subfolder write failed:', cacheErr);
        }
      }
    }
  } else if (input.textContent) {
    estimatedBytes = new Blob([input.textContent]).size;

    if (Capacitor.isNativePlatform()) {
      try {
        const writeRes = await Filesystem.writeFile({
          path: relativeFilePath,
          data: input.textContent,
          directory: folderInfo.directory,
          encoding: Encoding.UTF8,
          recursive: true
        });
        savedNativeUri = writeRes.uri;
        savedDirectory = folderInfo.directory;
      } catch (err) {
        try {
          const cacheRes = await Filesystem.writeFile({
            path: relativeFilePath,
            data: input.textContent,
            directory: Directory.Cache,
            encoding: Encoding.UTF8,
            recursive: true
          });
          savedNativeUri = cacheRes.uri;
          savedDirectory = Directory.Cache;
          finalDisplayPath = `Cache/${relativeFilePath}`;
        } catch {}
      }
    }
  }

  // Review 2026-12-16 (#21): on native, content that reached neither
  // the subfolder nor the Cache fallback is NOT saved — never toast
  // «تم الحفظ» and never register a phantom file. Throw so callers
  // show their failure path (report send already warns and continues).
  if (Capacitor.isNativePlatform() && (input.base64OrDataUrl || input.textContent) && !savedNativeUri) {
    throw new Error(`Could not save ${safeFileName} on this device`);
  }

  if (Capacitor.isNativePlatform() && input.showNativeToast) {
    try {
      await Toast.show({
        text: `📁 تم الحفظ في هاتفك: ${finalDisplayPath}`,
        duration: 'short'
      });
    } catch {}
  }

  // Keep previewDataUrl small (< 90KB) so localStorage stays fast
  let safePreview = input.previewDataUrl;
  if (!safePreview && (input.format === 'png' || input.format === 'jpg') && input.base64OrDataUrl) {
    if (input.base64OrDataUrl.length < 120000) {
      safePreview = input.base64OrDataUrl.startsWith('data:')
        ? input.base64OrDataUrl
        : `data:image/${input.format === 'jpg' ? 'jpeg' : 'png'};base64,${input.base64OrDataUrl}`;
    }
  }

  const record: DownloadedFileRecord = {
    id: `file_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    title: input.title,
    fileName: safeFileName,
    category: input.category,
    subFolder,
    fullStoragePath: finalDisplayPath,
    nativeUri: savedNativeUri,
    storageDirectory: savedDirectory,
    actionType: input.actionType,
    format: input.format,
    createdAt: isoStr,
    dateStr: localDateStr,
    studentId: input.studentId,
    studentName: input.studentName,
    groupId: input.groupId,
    groupName: input.groupName,
    recipientPhone: input.recipientPhone,
    textContent: input.textContent ? input.textContent.slice(0, 15000) : undefined,
    previewDataUrl: safePreview,
    fileSizeBytes: estimatedBytes
  };

  const registrySave = await enqueueRegistryOp(async () => {
    const full = await hydrateDownloadedFilesRegistry();
    return saveRegistryNow([record, ...full.filter(r => r.id !== record.id)]);
  });
  // N27: surface the cap / a failed registry save instead of reporting
  // success while the file is unregistered (invisible in Downloaded
  // Files). The file itself is already on disk; the record is still
  // returned so callers that use its nativeUri keep working.
  if (registrySave.droppedCount > 0) {
    try {
      await Toast.show({
        text: `سجل الملفات المُنزَّلة ممتلئ — أُسقطت أقدم الملفات من القائمة (الملفات نفسها ما زالت في هاتفك).`,
        duration: 'long'
      });
    } catch {}
  }
  // F8: a quota-driven eviction is a loss the user must hear about, with
  // the exact count — never a silent trim below the 350 the UI promises.
  if (registrySave.quotaDroppedCount > 0) {
    try {
      await Toast.show({
        text: `مساحة التخزين ممتلئة — أُسقطت ${registrySave.quotaDroppedCount} من أقدم الملفات من قائمة «الملفات المُنزَّلة» (الملفات نفسها ما زالت في هاتفك).`,
        duration: 'long'
      });
    } catch {}
  }
  if (!registrySave.saved) {
    try {
      await Toast.show({
        text: `تعذّر حفظ «${record.title}» في سجل الملفات المُنزَّلة — الملف محفوظ في هاتفك لكنه لن يظهر في القائمة.`,
        duration: 'long'
      });
    } catch {}
  }
  return record;
}

export type NativeShareResult = 'shared' | 'cancelled' | 'failed';

function isNativeShareCancelled(err: unknown): boolean {
  const text = `${(err as any)?.message || ''} ${(err as any)?.code || ''} ${(err as any)?.name || ''}`.toLowerCase();
  return text.includes('cancel') || text.includes('abort') || text.includes('dismiss');
}

/**
 * Single shared native file-share helper — the ONLY place that calls
 * Capacitor Share for a file.
 *
 * Android root cause (see review §6): call sites used to pass the file as
 * `url: <file:// URI>` plus `title`/`text`, so Android/WhatsApp received a
 * text share (the file title) instead of the file attachment. This helper
 * always passes `files: [uri]` and never `url` or `text`.
 *
 * - Returns 'shared' when the share sheet was opened successfully.
 * - Returns 'cancelled' when the user dismissed the sheet — no error shown.
 * - Returns 'failed' on a genuine failure (e.g. FileProvider cannot resolve
 *   the URI): shows a clear error toast and does NOT fall back to a text-only
 *   share. The file is already saved on the device, so callers fall through
 *   to their direct-download fallback and the user can re-share the saved
 *   file from "Downloaded Files".
 */
export async function shareFileNative(
  uri: string | undefined | null,
  fileName: string,
  dialogTitle?: string,
  captionText?: string
): Promise<NativeShareResult> {
  if (!uri) {
    return 'failed';
  }
  try {
    // files+text: Android puts text in EXTRA_TEXT, which WhatsApp
    // uses as the image caption (<=1024 chars). Never url+text
    // (that was the old text-only bug). Callers pass captionText
    // only when it fits the caption limit.
    await Share.share({
      files: [uri],
      ...(captionText ? { text: captionText } : {}),
      ...(dialogTitle ? { dialogTitle } : {})
    });
    return 'shared';
  } catch (err) {
    if (isNativeShareCancelled(err)) {
      return 'cancelled';
    }
    console.warn('Native file share failed:', err);
    try {
      await Toast.show({
        text: `تعذّرت مشاركة الملف «${fileName}» — الملف محفوظ في هاتفك، ويمكنك إعادة مشاركته من «الملفات المُنزَّلة».`,
        duration: 'long'
      });
    } catch {}
    return 'failed';
  }
}

export interface DeleteDownloadedFileResult {
  recordRemoved: boolean;
  /** True when the on-disk file was actually deleted (or no native file existed, e.g. on web). */
  fileRemoved: boolean;
}

/**
 * M17: deletes the on-disk file for a record. The save path falls back
 * Documents → ExternalStorage → Data → Cache, so the recorded directory is
 * tried first, then every other directory the file could have landed in
 * (for records saved before the directory was recorded), then the stored
 * native URI as a last resort. Returns false when no attempt succeeded —
 * the caller must tell the user the file may still be on the device.
 */
export async function deleteRegisteredFileFromDisk(record: DownloadedFileRecord): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  const relPath = `${APP_ROOT_FOLDER}/${record.subFolder}/${record.fileName}`;
  const orderedDirs = [
    record.storageDirectory,
    Directory.Documents,
    Directory.ExternalStorage,
    Directory.Data,
    Directory.Cache
  ].filter((d, i, arr) => d !== undefined && arr.indexOf(d) === i) as Directory[];
  const attempts: Array<{ path: string; directory?: Directory }> = orderedDirs.map((directory) => ({
    path: relPath,
    directory
  }));
  if (record.nativeUri) attempts.push({ path: record.nativeUri });
  for (const attempt of attempts) {
    try {
      await Filesystem.deleteFile(attempt);
      return true;
    } catch {}
  }
  return false;
}

/**
 * Deletes a single file record from the registry AND its on-disk file.
 * The old code only tried Directory.Documents, so whenever the save had
 * fallen back to another directory the registry entry vanished while the
 * file — named with the child's name — stayed in phone storage.
 */
export async function deleteDownloadedFileRecord(id: string): Promise<DeleteDownloadedFileResult> {
  const target = await enqueueRegistryOp(async () => {
    const full = await hydrateDownloadedFilesRegistry();
    const found = full.find(r => r.id === id) || null;
    await saveRegistryNow(full.filter(r => r.id !== id));
    return found;
  });

  if (!target) {
    return { recordRemoved: false, fileRemoved: false };
  }
  // S10: a remote-only entry has no file on this device — removing the
  // registry row is the whole job; never attempt a disk delete for it.
  if (target.remoteOnly) {
    return { recordRemoved: true, fileRemoved: false };
  }
  const fileRemoved = await deleteRegisteredFileFromDisk(target);
  return { recordRemoved: true, fileRemoved };
}

export interface ClearDownloadedFilesResult {
  removedRecords: number;
  filesRemoved: number;
  filesLeftBehind: number;
}

/**
 * Clears all records or records matching a specific category. The registry
 * is cleared immediately (so the UI updates at once); the on-disk files
 * are deleted best-effort in the background and the result reports how
 * many files could not be removed. M17: the old version cleared the
 * registry only and never touched any file.
 */
export function clearDownloadedFilesRegistry(category?: DownloadedFileCategory): Promise<ClearDownloadedFilesResult> {
  const current = getDownloadedFilesRegistry();
  const knownToClear = category ? current.filter(r => r.category === category) : current;
  // Optimistic synchronous clear (callers read the registry right after
  // clearing); the queued step below re-applies the clear to the full
  // hydrated registry so truncated-mirror records are cleared too.
  const optimistic = category ? current.filter(r => r.category !== category) : [];
  registryLocalCache = optimistic;
  registryFullCache = optimistic;
  try { localStorage.removeItem(STORAGE_KEY_DOWNLOADED_FILES); } catch {}
  return (async () => {
    const toClear = await enqueueRegistryOp(async () => {
      const full = await hydrateDownloadedFilesRegistry();
      const clearing = category ? full.filter(r => r.category === category) : full;
      await saveRegistryNow(category ? full.filter(r => r.category !== category) : []);
      return clearing.length > 0 ? clearing : knownToClear;
    });
    let filesRemoved = 0;
    for (const rec of toClear) {
      // S10: remote-only entries have no file on this device — the
      // registry row is all there is; do not count a missing file as
      // "left behind".
      if (rec.remoteOnly) continue;
      // Best-effort: one stubborn file must not block clearing the rest.
      try {
        if (await deleteRegisteredFileFromDisk(rec)) filesRemoved++;
      } catch {}
    }
    return {
      removedRecords: toClear.length,
      filesRemoved,
      filesLeftBehind: toClear.filter(r => !r.remoteOnly).length - filesRemoved
    };
  })();
}

/**
 * Re-shares or re-opens a previously registered file record via WhatsApp or native Share sheet.
 */
export async function reshareRegisteredFileToWhatsApp(record: DownloadedFileRecord): Promise<boolean> {
  if (Capacitor.isNativePlatform() && record.nativeUri) {
    const shareResult = await shareFileNative(record.nativeUri, record.fileName, 'مشاركة الملف عبر واتساب');
    if (shareResult === 'shared') {
      // WhatsApp text is a SEPARATE step, after the file share succeeds —
      // never in the same share call (text turns the share into text-only).
      const textToShare = record.textContent || `📄 ${record.title}\n📁 المسار: ${record.fullStoragePath}`;
      openWhatsAppUrl(buildWhatsAppUrl(record.recipientPhone || '', textToShare));
      return true;
    }
    if (shareResult === 'cancelled') {
      return true;
    }
    // 'failed': the helper already showed a clear error toast. Do NOT fall
    // back to a WhatsApp text share — that is the reported bug (the file
    // title shared as text instead of the file). The file stays saved and
    // can be re-shared from Downloaded Files.
    return false;
  }

  // N27 (review 2026-12-07): when there is no file to share — the native
  // write failed, or on web the record never had a file — a text-only
  // WhatsApp share of the title is the reported bug #1 pattern (the file
  // title shared as text instead of the file). Refuse it, unless the
  // record carries real text content: a report/receipt body IS the
  // shareable content, not just a title.
  if (!record.nativeUri && !record.textContent) {
    console.warn(`Refusing text-only re-share for «${record.title}»: no file exists for this record.`);
    try {
      await Toast.show({
        text: `لا يوجد ملف محفوظ لـ«${record.title}» — لم تتم مشاركة نص بديل.`,
        duration: 'long'
      });
    } catch {}
    return false;
  }

  const textToShare = record.textContent || `📄 ${record.title}\n📁 المسار: ${record.fullStoragePath}`;
  const url = buildWhatsAppUrl(record.recipientPhone || '', textToShare);
  openWhatsAppUrl(url);
  return true;
}

export interface RedownloadRegisteredFileResult {
  /** True when a file (native share, preview, or text fallback) was produced. */
  ok: boolean;
  /**
   * F20: true when no fallback could produce the file — the on-disk file
   * is gone (Cache purge / deleted in a file manager). The caller should
   * offer to remove the stale registry entry.
   */
  stale: boolean;
}

/**
 * Re-downloads a registered file record on Web/Desktop or alerts the phone path on Native.
 */
export async function redownloadRegisteredFile(record: DownloadedFileRecord): Promise<RedownloadRegisteredFileResult> {
  if (Capacitor.isNativePlatform() && record.nativeUri) {
    const shareResult = await shareFileNative(record.nativeUri, record.fileName, 'فتح أو حفظ الملف');
    if (shareResult !== 'failed') {
      return { ok: true, stale: false };
    }
    // 'failed': the helper already showed a clear error toast; fall through
    // to the direct-download fallbacks below.
  }

  if (record.previewDataUrl) {
    const link = document.createElement('a');
    link.href = record.previewDataUrl;
    link.download = record.fileName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (document.body.contains(link)) document.body.removeChild(link);
    }, 1000);
    return { ok: true, stale: false };
  }

  if (record.textContent) {
    const mimeMap: Record<string, string> = {
      html: 'text/html;charset=utf-8',
      json: 'application/json;charset=utf-8',
      csv: 'text/csv;charset=utf-8',
      ics: 'text/calendar;charset=utf-8',
      vcf: 'text/vcard;charset=utf-8',
      txt: 'text/plain;charset=utf-8'
    };
    const blob = new Blob([record.textContent], { type: mimeMap[record.format] || 'text/plain;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = record.fileName;
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (document.body.contains(link)) document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    }, 1500);
    return { ok: true, stale: false };
  }

  // F20 (fourth-pass review 2026-12-07): no fallback can produce the
  // file — the old code returned false silently and the user saw nothing
  // after asking for a file that no longer exists. Toast (mirroring the
  // sibling shareFileNative behaviour) and flag the entry stale so the
  // caller can offer to remove it from the registry.
  try {
    await Toast.show({
      text: `تعذّر العثور على الملف «${record.fileName}» في هاتفك — قد يكون حُذف أو كان محفوظاً في ذاكرة مؤقتة مسحها النظام.`,
      duration: 'long'
    });
  } catch {}
  return { ok: false, stale: true };
}

/**
 * Prints a registered file record if it has textContent or previewDataUrl.
 */
export function reprintRegisteredFile(record: DownloadedFileRecord): boolean {
  if (record.previewDataUrl) {
    const printWin = window.open('', '_blank');
    if (printWin) {
      printWin.document.write(`
        <!DOCTYPE html>
        <html>
          <head><title>${escapeHtml(record.title)}</title></head>
          <body style="margin:0;display:flex;justify-content:center;align-items:center;">
            <img src="${escapeHtml(record.previewDataUrl)}" style="max-width:100%;max-height:100vh;" />
          </body>
        </html>
      `);
      printWin.document.close();
      wirePrintWindow(printWin, { delayMs: 250 });
      return true;
    }
  }

  if (record.textContent) {
    const isHtml = record.format === 'html' || record.textContent.trim().startsWith('<!DOCTYPE') || record.textContent.trim().startsWith('<html');
    const printWin = window.open('', '_blank');
    if (printWin) {
      if (isHtml) {
        printWin.document.write(record.textContent);
      } else {
        printWin.document.write(`
          <!DOCTYPE html>
          <html dir="rtl" lang="ar">
            <head>
              <meta charset="utf-8" />
              <title>${escapeHtml(record.title)}</title>
              <style>
                body { font-family: 'Cairo', 'Segoe UI', Tahoma, sans-serif; direction: rtl; padding: 32px; color: #0f172a; line-height: 1.8; }
                .box { max-width: 680px; margin: 0 auto; border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 28px; background: #fff; }
                h2 { color: #0284c7; border-bottom: 2px solid #0284c7; padding-bottom: 10px; margin-top: 0; }
                pre { white-space: pre-wrap; font-family: inherit; font-size: 14px; }
              </style>
            </head>
            <body>
              <div class="box">
                <h2>${escapeHtml(record.title)}</h2>
                <pre>${escapeHtml(record.textContent)}</pre>
              </div>
            </body>
          </html>
        `);
      }
      printWin.document.close();
      // Saved print HTML no longer carries inline handlers (CSP);
      // wire auto-print + buttons from the opener. Legacy saved
      // documents with inline handlers simply get wired the same way.
      wirePrintWindow(printWin, { delayMs: 350 });
      return true;
    }
  }

  return false;
}
