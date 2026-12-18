import {
  imageDimensionsTooLargeError,
  isImageDimensionWithinDecodeCap,
  probeBlobImageDimensions,
  scaledDimensions,
} from '../utils/fileImportGuards';

export interface StoredPageImageRecord {
  id: string;
  fileName: string;
  mimeType: string;
  base64Data: string;
  width?: number;
  height?: number;
  sizeBytes: number;
  createdAt: number;
  checksum?: string;
}

export interface GrammarPageImageChunk {
  imageId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  width?: number;
  height?: number;
  createdAt: number;
  checksum: string;
  chunkIndex: number;
  totalChunks: number;
  dataChunk: string;
}

export interface PageImagesBundlePayload {
  app: 'GlueckPageImages';
  version: string;
  exportedAt: string;
  images: Array<StoredPageImageRecord & { checksum: string }>;
}

const DB_NAME = 'glueck_lernstudio_page_images_v1';
const STORE_NAME = 'page_images';
const memoryFallbackStore = new Map<string, StoredPageImageRecord>();
export const DEFAULT_PAGE_IMAGE_CHUNK_SIZE = 24576;
/** R14-45: bundle import caps — a crafted/huge bundle must not fill
 * IndexedDB or memory. Page images are compressed (~<1 MB each). */
export const MAX_PAGE_IMAGES_PER_BUNDLE = 200;
export const MAX_PAGE_IMAGE_BASE64_CHARS = 8 * 1024 * 1024;
export const MAX_PAGE_IMAGES_BUNDLE_CHARS = 64 * 1024 * 1024;

/**
 * Review20 pass6 core #3: pre-read file-size gate for bundle import.
 * importPageImagesBundle's char cap only runs AFTER the whole file is
 * read into memory, so both import surfaces must check `file.size`
 * before readAsText — a several-hundred-MB wrong pick otherwise hangs
 * or OOM-kills the WebView instead of refusing instantly. Bundle JSON
 * is base64/ASCII, so bytes ~= chars and the same cap applies.
 */
export function isPageImagesBundleFileSizeValid(fileSize: unknown): boolean {
  return typeof fileSize === 'number' && Number.isFinite(fileSize) && fileSize >= 0 && fileSize <= MAX_PAGE_IMAGES_BUNDLE_CHARS;
}

/**
 * Deterministic 64-bit composite integrity checksum (FNV-1a + DJB2 + length)
 * that works identically across Browser, Capacitor WebView, and Node.js.
 */
export function computePageImageChecksum(rawInput: string): string {
  const input = String(rawInput || '');
  let fnv = 0x811c9dc5;
  let djb = 5381;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    fnv ^= ch;
    fnv = Math.imul(fnv, 16777619);
    djb = ((djb << 5) + djb + ch) | 0;
  }
  const hex1 = (fnv >>> 0).toString(16).padStart(8, '0');
  const hex2 = (djb >>> 0).toString(16).padStart(8, '0');
  return `gpi_${hex1}${hex2}_${input.length}`;
}

export function notifyPageImagesUpdated(imageIds: string[]): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && imageIds.length > 0) {
    try {
      window.dispatchEvent(new CustomEvent('glueck-page-images-synced', { detail: { imageIds } }));
    } catch {
      // Ignore event dispatch failures
    }
  }
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && typeof indexedDB.open === 'function';
}

function openPageImagesDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePageImageRecord(record: StoredPageImageRecord): Promise<void> {
  const enriched: StoredPageImageRecord = {
    ...record,
    checksum: record.checksum || computePageImageChecksum(record.base64Data)
  };
  const db = await openPageImagesDb();
  if (!db) {
    if (hasIndexedDb()) {
      // R14-14: IndexedDB exists but would not open — reporting success
      // here lost the image on restart while the UI said saved.
      throw new Error('Page image storage (IndexedDB) could not be opened; the image was not saved.');
    }
    memoryFallbackStore.set(enriched.id, enriched);
    notifyPageImagesUpdated([enriched.id]);
    return;
  }

  await new Promise<void>((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(enriched);
      tx.oncomplete = () => {
        db.close();
        memoryFallbackStore.set(enriched.id, enriched);
        notifyPageImagesUpdated([enriched.id]);
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error || new Error('Page image could not be saved to IndexedDB.'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error || new Error('Page image save was aborted.'));
      };
    } catch (err) {
      db.close();
      reject(err);
    }
  });
}

export async function getPageImageRecord(id: string): Promise<StoredPageImageRecord | null> {
  if (!id) return null;
  const cached = memoryFallbackStore.get(id);
  if (cached) {
    return cached.checksum ? cached : { ...cached, checksum: computePageImageChecksum(cached.base64Data) };
  }

  const db = await openPageImagesDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => {
        const rawRes = (req.result as StoredPageImageRecord | undefined) || null;
        if (!rawRes) {
          db.close();
          resolve(null);
          return;
        }
        const res: StoredPageImageRecord = rawRes.checksum
          ? rawRes
          : { ...rawRes, checksum: computePageImageChecksum(rawRes.base64Data) };
        memoryFallbackStore.set(id, res);
        db.close();
        resolve(res);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function hasPageImageRecord(id: string): Promise<boolean> {
  if (!id) return false;
  if (memoryFallbackStore.has(id)) return true;
  const rec = await getPageImageRecord(id);
  return Boolean(rec);
}

export async function listStoredPageImageIds(): Promise<string[]> {
  const idSet = new Set<string>(memoryFallbackStore.keys());
  const db = await openPageImagesDb();
  if (!db) return Array.from(idSet);

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAllKeys();
      req.onsuccess = () => {
        const keys = Array.isArray(req.result) ? req.result : [];
        for (const k of keys) {
          if (typeof k === 'string' && k.trim()) idSet.add(k.trim());
        }
        db.close();
        resolve();
      };
      req.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });

  return Array.from(idSet);
}

export async function getAllStoredPageImageRecords(): Promise<StoredPageImageRecord[]> {
  const map = new Map<string, StoredPageImageRecord>(memoryFallbackStore.entries());
  const db = await openPageImagesDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          for (const row of rows) {
            if (row && typeof row === 'object' && row.id) {
              const rec: StoredPageImageRecord = row.checksum
                ? row
                : { ...row, checksum: computePageImageChecksum(row.base64Data) };
              map.set(rec.id, rec);
              memoryFallbackStore.set(rec.id, rec);
            }
          }
          db.close();
          resolve();
        };
        req.onerror = () => {
          db.close();
          resolve();
        };
      } catch {
        db.close();
        resolve();
      }
    });
  }
  return Array.from(map.values()).map((r) =>
    r.checksum ? r : { ...r, checksum: computePageImageChecksum(r.base64Data) }
  );
}

export async function deletePageImageRecord(id: string): Promise<void> {
  if (!id) return;
  memoryFallbackStore.delete(id);
  const db = await openPageImagesDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadPageImagesByIds(ids: string[]): Promise<StoredPageImageRecord[]> {
  const results: StoredPageImageRecord[] = [];
  for (const id of ids) {
    const rec = await getPageImageRecord(id);
    if (rec) results.push(rec);
  }
  return results;
}

/**
 * Splits a compressed StoredPageImageRecord into bounded chunks safe for Relay / WebRTC P2P transport.
 */
export function splitPageImageIntoChunks(
  record: StoredPageImageRecord,
  chunkSizeChars = DEFAULT_PAGE_IMAGE_CHUNK_SIZE
): GrammarPageImageChunk[] {
  const safeSize = Math.max(1024, Math.floor(chunkSizeChars || DEFAULT_PAGE_IMAGE_CHUNK_SIZE));
  const payload = String(record.base64Data || '');
  const checksum = record.checksum || computePageImageChecksum(payload);
  const totalChunks = Math.max(1, Math.ceil(payload.length / safeSize));

  const chunks: GrammarPageImageChunk[] = [];
  for (let i = 0; i < totalChunks; i++) {
    chunks.push({
      imageId: record.id,
      fileName: record.fileName,
      mimeType: record.mimeType || 'image/jpeg',
      sizeBytes: record.sizeBytes,
      ...(typeof record.width === 'number' ? { width: record.width } : {}),
      ...(typeof record.height === 'number' ? { height: record.height } : {}),
      createdAt: record.createdAt || Date.now(),
      checksum,
      chunkIndex: i,
      totalChunks,
      dataChunk: payload.slice(i * safeSize, (i + 1) * safeSize)
    });
  }
  return chunks;
}

/**
 * Stateful reassembler supporting out-of-order chunk arrival, missing-chunk resume tracking,
 * and strict checksum verification before persistence.
 */
export class PageImageChunkAssembler {
  public readonly imageId: string;
  private fileName: string;
  private mimeType: string;
  private sizeBytes: number;
  private width?: number;
  private height?: number;
  private createdAt: number;
  private checksum: string;
  private totalChunks: number;
  private chunks: Map<number, string> = new Map();
  /** R16-11: running payload size — the per-chunk cap alone let a
   * peer stream up to 4096 x 1 MB into memory/IndexedDB. */
  private accumulatedChars = 0;

  constructor(meta: {
    imageId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    width?: number;
    height?: number;
    createdAt?: number;
    checksum: string;
    totalChunks: number;
  }) {
    this.imageId = meta.imageId;
    this.fileName = meta.fileName;
    this.mimeType = meta.mimeType || 'image/jpeg';
    this.sizeBytes = meta.sizeBytes;
    this.width = meta.width;
    this.height = meta.height;
    this.createdAt = meta.createdAt || Date.now();
    this.checksum = meta.checksum;
    // R14-45: refuse absurd chunk counts up front (memory DoS via P2P meta).
    this.totalChunks = Math.max(1, Math.min(Math.floor(meta.totalChunks) || 1, 4096));
  }

  public addChunk(chunk: GrammarPageImageChunk): { accepted: boolean; reason?: string } {
    if (!chunk || chunk.imageId !== this.imageId) {
      return { accepted: false, reason: 'IMAGE_ID_MISMATCH' };
    }
    if (chunk.totalChunks !== this.totalChunks) {
      return { accepted: false, reason: 'TOTAL_CHUNKS_MISMATCH' };
    }
    if (chunk.checksum && this.checksum && chunk.checksum !== this.checksum) {
      return { accepted: false, reason: 'METADATA_CHECKSUM_MISMATCH' };
    }
    if (!Number.isInteger(chunk.chunkIndex) || chunk.chunkIndex < 0 || chunk.chunkIndex >= this.totalChunks) {
      return { accepted: false, reason: 'CHUNK_INDEX_OUT_OF_RANGE' };
    }
    if (typeof chunk.dataChunk === 'string' && chunk.dataChunk.length > 1024 * 1024) {
      return { accepted: false, reason: 'CHUNK_TOO_LARGE' };
    }
    // R16-11: total payload cap, same bound as bundle import. A
    // replacement chunk only counts its delta over the old copy.
    const incoming = String(chunk.dataChunk ?? '');
    const replacedChars = this.chunks.get(chunk.chunkIndex)?.length || 0;
    if (this.accumulatedChars - replacedChars + incoming.length > MAX_PAGE_IMAGE_BASE64_CHARS) {
      return { accepted: false, reason: 'IMAGE_TOO_LARGE' };
    }
    this.accumulatedChars = this.accumulatedChars - replacedChars + incoming.length;
    this.chunks.set(chunk.chunkIndex, incoming);
    return { accepted: true };
  }

  public getMissingChunkIndices(): number[] {
    const missing: number[] = [];
    for (let i = 0; i < this.totalChunks; i++) {
      if (!this.chunks.has(i)) missing.push(i);
    }
    return missing;
  }

  public isComplete(): boolean {
    return this.chunks.size === this.totalChunks && this.getMissingChunkIndices().length === 0;
  }

  public finalizeRecord():
    | { ok: true; record: StoredPageImageRecord }
    | { ok: false; error: 'INCOMPLETE_CHUNKS' | 'CHECKSUM_MISMATCH' | 'IMAGE_TOO_LARGE' } {
    // R16-11: declared size alone over the cap never persists, even
    // if the streamed payload somehow stayed under it.
    if (this.accumulatedChars > MAX_PAGE_IMAGE_BASE64_CHARS
      || (typeof this.sizeBytes === 'number' && this.sizeBytes > (MAX_PAGE_IMAGE_BASE64_CHARS * 3) / 4)) {
      return { ok: false, error: 'IMAGE_TOO_LARGE' };
    }
    if (!this.isComplete()) {
      return { ok: false, error: 'INCOMPLETE_CHUNKS' };
    }
    const orderedParts: string[] = [];
    for (let i = 0; i < this.totalChunks; i++) {
      orderedParts.push(this.chunks.get(i) || '');
    }
    const fullBase64 = orderedParts.join('');
    const computedChecksum = computePageImageChecksum(fullBase64);
    if (this.checksum && computedChecksum !== this.checksum) {
      return { ok: false, error: 'CHECKSUM_MISMATCH' };
    }
    return {
      ok: true,
      record: {
        id: this.imageId,
        fileName: this.fileName,
        mimeType: this.mimeType,
        base64Data: fullBase64,
        ...(typeof this.width === 'number' ? { width: this.width } : {}),
        ...(typeof this.height === 'number' ? { height: this.height } : {}),
        sizeBytes: this.sizeBytes || Math.round((fullBase64.length * 3) / 4),
        createdAt: this.createdAt,
        checksum: computedChecksum
      }
    };
  }
}

export type PageImagesBundleExportErrorCode =
  | 'too_many_images'
  | 'bundle_too_large'
  | 'image_too_large';

/**
 * Review20 pass5 core #2: export must never silently produce a bundle
 * its own import refuses. Import hard-refuses >200 images or >64M
 * chars (all-or-nothing) and skips any single image over 8M base64
 * chars, so export gates on exactly those caps and throws this coded
 * error — the export surfaces localize it (ar/en/de) instead of
 * writing an unrestorable file.
 */
export class PageImagesBundleExportError extends Error {
  code: PageImagesBundleExportErrorCode;
  imageCount: number;
  bundleChars?: number;
  constructor(code: PageImagesBundleExportErrorCode, imageCount: number, bundleChars?: number) {
    super(
      code === 'too_many_images'
        ? `Page images bundle has too many images to export (${imageCount}, max ${MAX_PAGE_IMAGES_PER_BUNDLE} per file).`
        : code === 'image_too_large'
          ? 'A page image is too large to export in a restorable bundle.'
          : 'Page images bundle is too large to export in one restorable file.'
    );
    this.name = 'PageImagesBundleExportError';
    this.code = code;
    this.imageCount = imageCount;
    this.bundleChars = bundleChars;
  }
}

/**
 * Compact serialization — the ONLY form export surfaces may write.
 * Pretty-printing inflates the file past the import char cap even when
 * the compact form fits, recreating the unrestorable-export bug.
 */
export function serializePageImagesBundle(bundle: PageImagesBundlePayload): string {
  return JSON.stringify(bundle);
}

/**
 * Throws PageImagesBundleExportError when the bundle would be refused
 * (or partly skipped) by importPageImagesBundle. Count/per-image caps
 * are checked before serializing so a huge library is refused without
 * building a >64M string first.
 */
export function assertPageImagesBundleExportable(bundle: PageImagesBundlePayload): void {
  const images = Array.isArray(bundle?.images) ? bundle.images : [];
  if (images.length > MAX_PAGE_IMAGES_PER_BUNDLE) {
    throw new PageImagesBundleExportError('too_many_images', images.length);
  }
  for (const img of images) {
    const raw = typeof img?.base64Data === 'string' ? img.base64Data : '';
    const cleanLength = raw.includes(',') ? raw.length - raw.indexOf(',') - 1 : raw.length;
    if (!raw || cleanLength > MAX_PAGE_IMAGE_BASE64_CHARS) {
      throw new PageImagesBundleExportError('image_too_large', images.length);
    }
  }
  const chars = serializePageImagesBundle(bundle).length;
  if (chars > MAX_PAGE_IMAGES_BUNDLE_CHARS) {
    throw new PageImagesBundleExportError('bundle_too_large', images.length, chars);
  }
}

/**
 * Exports local compressed textbook page images into a portable `.glueck-pages.json` bundle.
 * Refuses (PageImagesBundleExportError) when the result would exceed
 * the import caps — see assertPageImagesBundleExportable.
 */
export async function exportPageImagesBundle(imageIds?: string[]): Promise<PageImagesBundlePayload> {
  const sourceRecords =
    Array.isArray(imageIds) && imageIds.length > 0
      ? await loadPageImagesByIds(imageIds)
      : await getAllStoredPageImageRecords();

  const bundle: PageImagesBundlePayload = {
    app: 'GlueckPageImages',
    version: '1.0.0',
    exportedAt: new Date().toISOString(),
    images: sourceRecords.map((rec) => ({
      ...rec,
      checksum: rec.checksum || computePageImageChecksum(rec.base64Data)
    }))
  };
  assertPageImagesBundleExportable(bundle);
  return bundle;
}

/**
 * Imports a `.glueck-pages.json` bundle into local device storage, validating integrity checksums
 * and skipping images already stored on this device.
 */
export async function importPageImagesBundle(
  rawBundle: string | unknown
): Promise<{ importedCount: number; skippedDuplicates: number; invalidCount: number; importedIds: string[] }> {
  if (typeof rawBundle === 'string' && rawBundle.length > MAX_PAGE_IMAGES_BUNDLE_CHARS) {
    throw new Error('Page images bundle is too large to import.');
  }
  let parsed: any = rawBundle;
  if (typeof rawBundle === 'string') {
    parsed = JSON.parse(rawBundle);
  }
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.images)) {
    throw new Error('Invalid Glück page images bundle format.');
  }
  if (parsed.images.length > MAX_PAGE_IMAGES_PER_BUNDLE) {
    throw new Error(`Page images bundle has too many images (max ${MAX_PAGE_IMAGES_PER_BUNDLE}).`);
  }

  let importedCount = 0;
  let skippedDuplicates = 0;
  let invalidCount = 0;
  const importedIds: string[] = [];

  for (const item of parsed.images) {
    if (!item || typeof item !== 'object' || !item.id || typeof item.base64Data !== 'string' || !item.base64Data) {
      invalidCount++;
      continue;
    }
    const id = String(item.id).trim();
    if (!id) {
      invalidCount++;
      continue;
    }

    const cleanBase64 = item.base64Data.includes(',') ? item.base64Data.split(',')[1] : item.base64Data;
    if (!cleanBase64 || cleanBase64.length > MAX_PAGE_IMAGE_BASE64_CHARS) {
      invalidCount++;
      continue;
    }
    const computedChecksum = computePageImageChecksum(cleanBase64);
    if (item.checksum && String(item.checksum).trim() !== computedChecksum) {
      invalidCount++;
      continue;
    }

    if (await hasPageImageRecord(id)) {
      skippedDuplicates++;
      continue;
    }

    try {
      await savePageImageRecord({
      id,
      fileName: String(item.fileName || `${id}.jpg`).trim(),
      mimeType: String(item.mimeType || 'image/jpeg').trim(),
      base64Data: cleanBase64,
      ...(typeof item.width === 'number' ? { width: item.width } : {}),
      ...(typeof item.height === 'number' ? { height: item.height } : {}),
      sizeBytes: Number(item.sizeBytes) || Math.round((cleanBase64.length * 3) / 4),
      createdAt: Number(item.createdAt) || Date.now(),
      checksum: computedChecksum
      });
    } catch {
      invalidCount++; // R14-14: a failed save is not an import
      continue;
    }
    importedIds.push(id);
    importedCount++;
  }

  if (importedIds.length > 0) {
    notifyPageImagesUpdated(importedIds);
  }

  return { importedCount, skippedDuplicates, invalidCount, importedIds };
}

/**
 * Compresses an uploaded textbook/page File in-browser to a crisp JPEG/PNG base64 payload
 * suitable for server-side Gemini extraction without bloating memory or Firestore.
 */
export async function compressPageImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.84
): Promise<{
  base64Data: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
}> {
  // Review20 pass8 core #5: bound DECODED dimensions from the
  // header before reading/decoding the whole file — a small
  // panorama/crafted PNG full-decoded to hundreds of MB in the
  // Image below. Over-cap throws a coded error; the caller refuses
  // honestly instead of falling back to storing the raw file.
  const probedDims = await probeBlobImageDimensions(file);
  if (probedDims && !isImageDimensionWithinDecodeCap(probedDims)) {
    throw imageDimensionsTooLargeError(probedDims);
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    const base64Data = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
    return {
      base64Data,
      mimeType: file.type || 'image/jpeg',
      width: 0,
      height: 0,
      sizeBytes: file.size
    };
  }

  // Pass8 #5: decode RESIZED via createImageBitmap when the header
  // dimensions exceed the target edge, so no full-resolution bitmap
  // is materialized; the Image path below is the fallback (still
  // under the dimension cap above).
  if (
    probedDims &&
    Math.max(probedDims.width, probedDims.height) > maxDimension &&
    typeof createImageBitmap === 'function'
  ) {
    try {
      const target = scaledDimensions(probedDims.width, probedDims.height, maxDimension);
      const bitmap = await createImageBitmap(file, {
        resizeWidth: target.width,
        resizeHeight: target.height,
        resizeQuality: 'high',
      });
      try {
        const canvas = document.createElement('canvas');
        canvas.width = bitmap.width;
        canvas.height = bitmap.height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          const targetMime = file.type === 'image/png' && file.size < 900_000 ? 'image/png' : 'image/jpeg';
          const outDataUrl = canvas.toDataURL(targetMime, quality);
          const base64Data = outDataUrl.includes(',') ? outDataUrl.split(',')[1] : outDataUrl;
          return {
            base64Data,
            mimeType: targetMime,
            width: canvas.width,
            height: canvas.height,
            sizeBytes: Math.round((base64Data.length * 3) / 4)
          };
        }
      } finally {
        bitmap.close?.();
      }
    } catch {
      // Fall through to the Image decode below.
    }
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDimension || height > maxDimension) {
        const scale = Math.min(maxDimension / width, maxDimension / height);
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const base64Data = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
        resolve({
          base64Data,
          mimeType: file.type || 'image/jpeg',
          width: img.width,
          height: img.height,
          sizeBytes: file.size
        });
        return;
      }

      ctx.drawImage(img, 0, 0, width, height);
      const targetMime = file.type === 'image/png' && file.size < 900_000 ? 'image/png' : 'image/jpeg';
      const outDataUrl = canvas.toDataURL(targetMime, quality);
      const base64Data = outDataUrl.includes(',') ? outDataUrl.split(',')[1] : outDataUrl;
      const sizeBytes = Math.round((base64Data.length * 3) / 4);

      resolve({
        base64Data,
        mimeType: targetMime,
        width,
        height,
        sizeBytes
      });
    };
    img.onerror = () => {
      const base64Data = rawDataUrl.includes(',') ? rawDataUrl.split(',')[1] : rawDataUrl;
      resolve({
        base64Data,
        mimeType: file.type || 'image/jpeg',
        width: 0,
        height: 0,
        sizeBytes: file.size
      });
    };
    img.src = rawDataUrl;
  });
}
