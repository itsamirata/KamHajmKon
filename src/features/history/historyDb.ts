import type { OutputImageMime, SupportedImageMime } from '../../types/compressor.ts';
import { mimeToExtension, sanitizeDownloadName } from '../../utils/fileSize.ts';

export interface CompressionHistoryEntry {
  id: string;
  /** Strictly scopes records to either a verified Eitaa user ID or guest browser mode */
  scopeKey: string;
  createdAt: number;
  originalName: string;
  outputFileName?: string;
  originalMime: SupportedImageMime;
  outputMime: OutputImageMime;
  originalSize: number;
  compressedSize: number;
  savedBytes: number;
  savedPercent: number;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
  compressionLevel: number;
  keptOriginal: boolean;
  strategyNote?: string;
  /** Lightweight data URL preview (<= 160px) so paginated archive lists stay fast */
  thumbnailDataUrl?: string;
  /** True when the actual processed output file is stored in the `blobs` store */
  hasCompressedBlob?: boolean;
  /** True when the original source file is stored in the `blobs` store for comparison */
  hasOriginalBlob?: boolean;
  /** Exact size in bytes of the stored output file */
  compressedBlobSize?: number;
  /** Exact size in bytes of the stored original file */
  originalBlobSize?: number;
  /** Combined size of stored blobs in bytes (original + compressed) */
  storedBytes?: number;
  /** True when full output blob could not be persisted (e.g. quota exceeded) */
  blobsPruned?: boolean;
}

export interface HistorySaveInput {
  entry: CompressionHistoryEntry;
  originalBlob?: Blob;
  compressedBlob?: Blob;
}

export type HistorySaveOutcome = 'full' | 'compressed-only' | 'metadata-only';

export interface HistorySaveResult {
  entry: CompressionHistoryEntry;
  outcome: HistorySaveOutcome;
  quotaInfo?: StorageQuotaInfo;
}

export interface StorageQuotaInfo {
  supported: boolean;
  usageBytes: number | null;
  quotaBytes: number | null;
  availableBytes: number | null;
  percentUsed: number | null;
  persisted: boolean | null;
  nearLimit: boolean;
}

export interface HistoryScopeStats {
  count: number;
  downloadableCount: number;
  totalSavedBytes: number;
  storedBytes: number;
}

export interface HistoryPageCursor {
  createdAt: number;
  id: string;
}

export interface HistoryPageResult {
  entries: CompressionHistoryEntry[];
  nextCursor: HistoryPageCursor | null;
  hasMore: boolean;
}

export interface HistoryEntryBlobs {
  compressedBlob?: Blob;
  originalBlob?: Blob;
}

const DB_NAME = 'kamhajmkon_history_db';
const DB_VERSION = 2;
const ENTRIES_STORE = 'entries';
const BLOBS_STORE = 'blobs';
const SCOPE_CREATED_INDEX = 'scopeKey_createdAt';

export const HISTORY_PAGE_SIZE = 20;
export const NEAR_LIMIT_PERCENT = 80;
export const NEAR_LIMIT_FREE_BYTES = 25 * 1024 * 1024; // 25 MB free warning threshold

/** Pure helper: key format inside the `blobs` object store */
export function makeBlobKey(entryId: string, kind: 'compressed' | 'original'): string {
  return `${entryId}:${kind}`;
}

export function getHistoryScopeKey(verifiedUserId: number | null): string {
  return verifiedUserId && Number.isSafeInteger(verifiedUserId) && verifiedUserId > 0
    ? `eitaa:${verifiedUserId}`
    : 'guest';
}

export function getHistoryEntryDownloadName(entry: CompressionHistoryEntry): string {
  if (entry.outputFileName && entry.outputFileName.trim().length > 0) {
    return entry.outputFileName;
  }
  return sanitizeDownloadName(entry.originalName, mimeToExtension(entry.outputMime));
}

export function estimateEntryStoredBytes(entry: {
  compressedBlobSize?: number;
  originalBlobSize?: number;
  storedBytes?: number;
}): number {
  const splitSum =
    (typeof entry.compressedBlobSize === 'number' ? entry.compressedBlobSize : 0) +
    (typeof entry.originalBlobSize === 'number' ? entry.originalBlobSize : 0);
  if (splitSum > 0) return splitSum;
  return typeof entry.storedBytes === 'number' && entry.storedBytes > 0
    ? entry.storedBytes
    : 0;
}

export function computeScopeStorageBytes(
  entries: ReadonlyArray<{
    compressedBlobSize?: number;
    originalBlobSize?: number;
    storedBytes?: number;
  }>
): number {
  return entries.reduce((sum, entry) => sum + estimateEntryStoredBytes(entry), 0);
}

/**
 * Pure helper: evaluates whether browser storage usage is approaching quota limits.
 */
export function evaluateStorageNearLimit(
  usageBytes: number | null,
  quotaBytes: number | null
): { availableBytes: number | null; percentUsed: number | null; nearLimit: boolean } {
  if (
    usageBytes === null ||
    quotaBytes === null ||
    !Number.isFinite(usageBytes) ||
    !Number.isFinite(quotaBytes) ||
    quotaBytes <= 0
  ) {
    return { availableBytes: null, percentUsed: null, nearLimit: false };
  }
  const availableBytes = Math.max(0, quotaBytes - usageBytes);
  const percentUsed = Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10);
  const nearLimit =
    percentUsed >= NEAR_LIMIT_PERCENT || availableBytes < NEAR_LIMIT_FREE_BYTES;
  return { availableBytes, percentUsed, nearLimit };
}

/**
 * Pure helper: sorts and slices a list of entries newest-first using an optional cursor.
 */
export function paginateHistoryList<T extends { id: string; createdAt: number }>(
  entries: ReadonlyArray<T>,
  limit: number,
  cursor?: HistoryPageCursor | null
): { items: T[]; nextCursor: HistoryPageCursor | null; hasMore: boolean } {
  const sorted = [...entries].sort((a, b) =>
    b.createdAt !== a.createdAt ? b.createdAt - a.createdAt : b.id.localeCompare(a.id)
  );
  const startIdx = cursor
    ? sorted.findIndex(
        (e) =>
          e.createdAt < cursor.createdAt ||
          (e.createdAt === cursor.createdAt && e.id.localeCompare(cursor.id) < 0)
      )
    : 0;

  if (startIdx === -1) {
    return { items: [], nextCursor: null, hasMore: false };
  }

  const page = sorted.slice(startIdx, startIdx + limit);
  const hasMore = startIdx + limit < sorted.length;
  const last = page[page.length - 1];
  const nextCursor =
    hasMore && last ? { createdAt: last.createdAt, id: last.id } : null;

  return { items: page, nextCursor, hasMore };
}

export function isQuotaExceededError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(err instanceof Error ? err.message : '')
  );
}

export function isIndexedDbAvailable(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

export async function getStorageQuotaInfo(): Promise<StorageQuotaInfo> {
  if (typeof navigator === 'undefined' || !navigator.storage) {
    return {
      supported: false,
      usageBytes: null,
      quotaBytes: null,
      availableBytes: null,
      percentUsed: null,
      persisted: null,
      nearLimit: false,
    };
  }

  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;

  try {
    if (typeof navigator.storage.estimate === 'function') {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usageBytes = est.usage;
      if (typeof est.quota === 'number') quotaBytes = est.quota;
    }
  } catch {
    // Ignore estimate failure on restricted WebViews
  }

  try {
    if (typeof navigator.storage.persisted === 'function') {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Ignore persisted() check failure
  }

  const { availableBytes, percentUsed, nearLimit } = evaluateStorageNearLimit(
    usageBytes,
    quotaBytes
  );

  return {
    supported: usageBytes !== null && quotaBytes !== null,
    usageBytes,
    quotaBytes,
    availableBytes,
    percentUsed,
    persisted,
    nearLimit,
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.persist !== 'function'
  ) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

interface LegacyV1Entry extends CompressionHistoryEntry {
  originalBlob?: Blob;
  compressedBlob?: Blob;
}

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const tx = request.transaction;

      let entriesStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(ENTRIES_STORE)) {
        entriesStore = db.createObjectStore(ENTRIES_STORE, { keyPath: 'id' });
        entriesStore.createIndex('scopeKey', 'scopeKey', { unique: false });
        entriesStore.createIndex('createdAt', 'createdAt', { unique: false });
      } else if (tx) {
        entriesStore = tx.objectStore(ENTRIES_STORE);
      } else {
        return;
      }

      if (!entriesStore.indexNames.contains(SCOPE_CREATED_INDEX)) {
        entriesStore.createIndex(SCOPE_CREATED_INDEX, ['scopeKey', 'createdAt'], {
          unique: false,
        });
      }

      let blobsStore: IDBObjectStore;
      if (!db.objectStoreNames.contains(BLOBS_STORE)) {
        blobsStore = db.createObjectStore(BLOBS_STORE);
      } else if (tx) {
        blobsStore = tx.objectStore(BLOBS_STORE);
      } else {
        return;
      }

      // Non-destructive v1 -> v2 migration: move embedded blobs out of `entries` into `blobs`
      if (event.oldVersion > 0 && event.oldVersion < 2) {
        const cursorReq = entriesStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (!cursor) return;
          const legacy = cursor.value as LegacyV1Entry;
          const hasComp = Boolean(legacy.compressedBlob);
          const hasOrig = Boolean(legacy.originalBlob);
          if (hasComp && legacy.compressedBlob) {
            blobsStore.put(legacy.compressedBlob, makeBlobKey(legacy.id, 'compressed'));
          }
          if (hasOrig && legacy.originalBlob) {
            blobsStore.put(legacy.originalBlob, makeBlobKey(legacy.id, 'original'));
          }
          const compSize = legacy.compressedBlob?.size ?? legacy.compressedBlobSize ?? 0;
          const origSize = legacy.originalBlob?.size ?? legacy.originalBlobSize ?? 0;
          const cleaned: CompressionHistoryEntry = {
            ...legacy,
            hasCompressedBlob: hasComp || Boolean(legacy.hasCompressedBlob),
            hasOriginalBlob: hasOrig || Boolean(legacy.hasOriginalBlob),
            compressedBlobSize: compSize > 0 ? compSize : undefined,
            originalBlobSize: origSize > 0 ? origSize : undefined,
            storedBytes: compSize + origSize || legacy.storedBytes || 0,
          };
          delete (cleaned as LegacyV1Entry).compressedBlob;
          delete (cleaned as LegacyV1Entry).originalBlob;
          cursor.update(cleaned);
          cursor.continue();
        };
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

/**
 * Generates a compact thumbnail data URL (<= 160px) from a processed image blob
 * so paginated archive lists stay fast without re-decoding full images on every render.
 */
export async function createHistoryThumbnail(blob: Blob): Promise<string | undefined> {
  if (typeof document === 'undefined') return undefined;
  const maxDim = 160;
  let objectUrl: string | null = null;
  let bitmap: ImageBitmap | null = null;
  const canvas = document.createElement('canvas');

  try {
    let source: CanvasImageSource;
    let width: number;
    let height: number;

    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(blob);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
    } else {
      objectUrl = URL.createObjectURL(blob);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Thumbnail load failed'));
        el.src = objectUrl!;
      });
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    }

    const scale = Math.min(1, maxDim / Math.max(1, width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));
    canvas.width = tw;
    canvas.height = th;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    ctx.drawImage(source, 0, 0, tw, th);

    const webp = canvas.toDataURL('image/webp', 0.65);
    if (webp.startsWith('data:image/webp') && webp.length < 40_000) {
      return webp;
    }
    const jpeg = canvas.toDataURL('image/jpeg', 0.65);
    return jpeg.length < 40_000 ? jpeg : undefined;
  } catch {
    return undefined;
  } finally {
    bitmap?.close();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Computes fast archive summary statistics using a metadata-only cursor (no blobs loaded).
 */
export async function getHistoryScopeStats(scopeKey: string): Promise<HistoryScopeStats> {
  if (!isIndexedDbAvailable()) {
    return { count: 0, downloadableCount: 0, totalSavedBytes: 0, storedBytes: 0 };
  }
  const db = await openHistoryDb();
  try {
    return await new Promise<HistoryScopeStats>((resolve, reject) => {
      const tx = db.transaction(ENTRIES_STORE, 'readonly');
      const index = tx.objectStore(ENTRIES_STORE).index('scopeKey');
      const req = index.openCursor(IDBKeyRange.only(scopeKey));

      let count = 0;
      let downloadableCount = 0;
      let totalSavedBytes = 0;
      let storedBytes = 0;

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({ count, downloadableCount, totalSavedBytes, storedBytes });
          return;
        }
        const entry = cursor.value as CompressionHistoryEntry;
        count += 1;
        if (entry.hasCompressedBlob) downloadableCount += 1;
        if (entry.savedBytes > 0) totalSavedBytes += entry.savedBytes;
        storedBytes += estimateEntryStoredBytes(entry);
        cursor.continue();
      };
      req.onerror = () => reject(req.error ?? new Error('Stats read failed'));
    });
  } finally {
    db.close();
  }
}

/**
 * Loads one page of metadata entries newest-first using the compound `[scopeKey, createdAt]` index.
 * Blobs remain on disk until explicitly requested for download/detail/compare.
 */
export async function listHistoryEntriesPage(
  scopeKey: string,
  options?: { limit?: number; cursor?: HistoryPageCursor | null }
): Promise<HistoryPageResult> {
  const limit = Math.max(1, options?.limit ?? HISTORY_PAGE_SIZE);
  const startCursor = options?.cursor ?? null;

  if (!isIndexedDbAvailable()) {
    return { entries: [], nextCursor: null, hasMore: false };
  }

  const db = await openHistoryDb();
  try {
    return await new Promise<HistoryPageResult>((resolve, reject) => {
      const tx = db.transaction(ENTRIES_STORE, 'readonly');
      const index = tx.objectStore(ENTRIES_STORE).index(SCOPE_CREATED_INDEX);
      const upperTime = startCursor ? startCursor.createdAt : Number.MAX_SAFE_INTEGER;
      const range = IDBKeyRange.bound([scopeKey, 0], [scopeKey, upperTime]);
      const req = index.openCursor(range, 'prev');

      const entries: CompressionHistoryEntry[] = [];
      let skippingCursor = Boolean(startCursor);
      let hasMore = false;

      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve({
            entries,
            nextCursor: null,
            hasMore: false,
          });
          return;
        }

        const value = cursor.value as CompressionHistoryEntry;

        if (skippingCursor && startCursor) {
          if (value.createdAt === startCursor.createdAt) {
            if (value.id === startCursor.id) {
              skippingCursor = false;
            }
            cursor.continue();
            return;
          }
          skippingCursor = false;
        }

        if (entries.length < limit) {
          entries.push(value);
          cursor.continue();
        } else {
          hasMore = true;
          const last = entries[entries.length - 1];
          resolve({
            entries,
            nextCursor: last ? { createdAt: last.createdAt, id: last.id } : null,
            hasMore,
          });
        }
      };

      req.onerror = () => reject(req.error ?? new Error('Page read failed'));
    });
  } finally {
    db.close();
  }
}

/**
 * Loads the actual binary blobs for a single history entry on demand.
 */
export async function getHistoryEntryBlobs(
  entryId: string
): Promise<HistoryEntryBlobs> {
  if (!isIndexedDbAvailable()) return {};
  const db = await openHistoryDb();
  try {
    return await new Promise<HistoryEntryBlobs>((resolve, reject) => {
      const tx = db.transaction(BLOBS_STORE, 'readonly');
      const store = tx.objectStore(BLOBS_STORE);
      const compReq = store.get(makeBlobKey(entryId, 'compressed'));
      const origReq = store.get(makeBlobKey(entryId, 'original'));

      let compressedBlob: Blob | undefined;
      let originalBlob: Blob | undefined;

      compReq.onsuccess = () => {
        if (compReq.result instanceof Blob) compressedBlob = compReq.result;
      };
      origReq.onsuccess = () => {
        if (origReq.result instanceof Blob) originalBlob = origReq.result;
      };

      tx.oncomplete = () => resolve({ compressedBlob, originalBlob });
      tx.onerror = () => reject(tx.error ?? new Error('Blob read failed'));
    });
  } finally {
    db.close();
  }
}

/**
 * Marks an entry as missing its compressed blob if a browser evicted it externally.
 */
export async function markHistoryBlobMissing(entryId: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openHistoryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ENTRIES_STORE, 'readwrite');
      const store = tx.objectStore(ENTRIES_STORE);
      const req = store.get(entryId);
      req.onsuccess = () => {
        const current = req.result as CompressionHistoryEntry | undefined;
        if (!current) return;
        store.put({
          ...current,
          hasCompressedBlob: false,
          hasOriginalBlob: false,
          compressedBlobSize: 0,
          originalBlobSize: 0,
          storedBytes: 0,
          blobsPruned: true,
        });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Update failed'));
    });
  } finally {
    db.close();
  }
}

async function writeEntryAttempt(
  db: IDBDatabase,
  metadata: CompressionHistoryEntry,
  compressedBlob?: Blob,
  originalBlob?: Blob
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction([ENTRIES_STORE, BLOBS_STORE], 'readwrite');
    const entriesStore = tx.objectStore(ENTRIES_STORE);
    const blobsStore = tx.objectStore(BLOBS_STORE);

    if (compressedBlob) {
      blobsStore.put(compressedBlob, makeBlobKey(metadata.id, 'compressed'));
    }
    if (originalBlob) {
      blobsStore.put(originalBlob, makeBlobKey(metadata.id, 'original'));
    }
    entriesStore.put(metadata);

    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Save failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Save aborted'));
  });
}

/**
 * Persists a history entry WITHOUT silently deleting older records or imposing arbitrary small caps.
 * Storage priority when quota is tight:
 *   1) Full archive (compressed output + original source)
 *   2) Compressed output only (preserves full re-download!)
 *   3) Metadata + thumbnail fallback (notifies caller explicitly)
 */
export async function saveHistoryEntry(
  input: HistorySaveInput
): Promise<HistorySaveResult> {
  const { entry, originalBlob, compressedBlob } = input;
  const quotaBefore = await getStorageQuotaInfo();

  if (!isIndexedDbAvailable()) {
    const metaOnly: CompressionHistoryEntry = {
      ...entry,
      hasCompressedBlob: false,
      hasOriginalBlob: false,
      compressedBlobSize: 0,
      originalBlobSize: 0,
      storedBytes: 0,
      blobsPruned: true,
    };
    return { entry: metaOnly, outcome: 'metadata-only', quotaInfo: quotaBefore };
  }

  const db = await openHistoryDb();
  try {
    // 1. Attempt saving BOTH compressed output and original blob (never re-compressed!)
    if (compressedBlob && originalBlob) {
      const fullMeta: CompressionHistoryEntry = {
        ...entry,
        hasCompressedBlob: true,
        hasOriginalBlob: true,
        compressedBlobSize: compressedBlob.size,
        originalBlobSize: originalBlob.size,
        storedBytes: compressedBlob.size + originalBlob.size,
        blobsPruned: false,
      };
      try {
        await writeEntryAttempt(db, fullMeta, compressedBlob, originalBlob);
        return {
          entry: fullMeta,
          outcome: 'full',
          quotaInfo: await getStorageQuotaInfo(),
        };
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          // Fall through to try compressed-only before failing
        }
      }
    }

    // 2. Priority fallback: keep the REAL compressed output blob so download always works
    if (compressedBlob) {
      const compOnlyMeta: CompressionHistoryEntry = {
        ...entry,
        hasCompressedBlob: true,
        hasOriginalBlob: false,
        compressedBlobSize: compressedBlob.size,
        originalBlobSize: 0,
        storedBytes: compressedBlob.size,
        blobsPruned: false,
      };
      try {
        await writeEntryAttempt(db, compOnlyMeta, compressedBlob, undefined);
        return {
          entry: compOnlyMeta,
          outcome: 'compressed-only',
          quotaInfo: await getStorageQuotaInfo(),
        };
      } catch {
        // Quota exhausted even for compressed output — fall through to metadata-only
      }
    }

    // 3. Final fallback: metadata + thumbnail only (caller explicitly warns user)
    const metaOnly: CompressionHistoryEntry = {
      ...entry,
      hasCompressedBlob: false,
      hasOriginalBlob: false,
      compressedBlobSize: 0,
      originalBlobSize: 0,
      storedBytes: 0,
      blobsPruned: true,
    };
    await writeEntryAttempt(db, metaOnly);
    return {
      entry: metaOnly,
      outcome: 'metadata-only',
      quotaInfo: await getStorageQuotaInfo(),
    };
  } finally {
    db.close();
  }
}

export async function deleteHistoryEntry(id: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openHistoryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([ENTRIES_STORE, BLOBS_STORE], 'readwrite');
      tx.objectStore(ENTRIES_STORE).delete(id);
      const blobsStore = tx.objectStore(BLOBS_STORE);
      blobsStore.delete(makeBlobKey(id, 'compressed'));
      blobsStore.delete(makeBlobKey(id, 'original'));
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Delete failed'));
    });
  } finally {
    db.close();
  }
}

export async function clearHistoryForScope(scopeKey: string): Promise<void> {
  if (!isIndexedDbAvailable()) return;
  const db = await openHistoryDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([ENTRIES_STORE, BLOBS_STORE], 'readwrite');
      const entriesStore = tx.objectStore(ENTRIES_STORE);
      const blobsStore = tx.objectStore(BLOBS_STORE);
      const index = entriesStore.index('scopeKey');
      const req = index.getAllKeys(IDBKeyRange.only(scopeKey));

      req.onsuccess = () => {
        for (const key of req.result) {
          const id = String(key);
          entriesStore.delete(key);
          blobsStore.delete(makeBlobKey(id, 'compressed'));
          blobsStore.delete(makeBlobKey(id, 'original'));
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Clear failed'));
    });
  } finally {
    db.close();
  }
}
