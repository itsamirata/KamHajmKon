import {
  ArrowLeft,
  Download,
  History,
  Minimize2,
  Plus,
  Settings,
  SlidersHorizontal,
  UserRound,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  initEitaaMiniApp,
  reportEitaaUserActivity,
  reportEitaaWriteAccess,
  requestEitaaWriteAccess,
  supportsEitaaWriteAccess,
  syncEitaaChromeColors,
  triggerEitaaHaptic,
  updateEitaaReminderPreference,
  useEitaaAuth,
  useEitaaBackButton,
} from '../../eitaa/index.ts';
import {
  AppLogo,
  AppShell,
  Button,
  ConfirmDialog,
  GlassCard,
  RangeSlider,
  ThemeToggle,
  getPaletteCanvasHex,
  loadStoredThemeState,
  saveStoredThemeState,
  useUnitherTheme,
  type ToastItem,
  type ToastVariant,
} from '../../index.ts';
import type {
  CompressorDefaults,
  ImageQueueItem,
  OutputFormatOption,
} from '../../types/compressor.ts';
import {
  calculateSavings,
  formatFileSize,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { toPersianDigits } from '../../utils/persian.ts';
import { createZipBlob } from '../../utils/zip.ts';
import { AccountView } from '../account/AccountView.tsx';
import { HistoryDetailModal } from '../history/HistoryDetailModal.tsx';
import {
  clearHistoryForScope,
  createHistoryThumbnail,
  deleteHistoryEntry,
  estimateEntryStoredBytes,
  getHistoryEntryBlobs,
  getHistoryEntryDownloadName,
  getHistoryScopeKey,
  getHistoryScopeStats,
  getStorageQuotaInfo,
  HISTORY_PAGE_SIZE,
  isIndexedDbAvailable,
  listHistoryEntriesPage,
  markHistoryBlobMissing,
  requestPersistentStorage,
  saveHistoryEntry,
  type CompressionHistoryEntry,
  type HistoryPageCursor,
  type HistoryScopeStats,
  type StorageQuotaInfo,
} from '../history/historyDb.ts';
import { HistoryView } from '../history/HistoryView.tsx';
import { CompareModal } from './CompareModal.tsx';
import { DropZone } from './DropZone.tsx';
import {
  compressImageFile,
  readImageDimensions,
  triggerBlobDownload,
  validateImageFile,
} from './imageCompressor.ts';
import { DownloadView } from './DownloadView.tsx';
import { OutputFormatSelector } from './OutputFormatSelector.tsx';
import {
  DEFAULT_COMPRESSOR_SETTINGS,
  getUserThemeKey,
  loadCompressorDefaults,
  mergeCompressionOptions,
  saveCompressorDefaults,
} from './settings.ts';
import { SettingsView } from './SettingsView.tsx';
import { getCompressionLevelLabel } from './smartEngine.ts';

type AppTab = 'compress' | 'history' | 'settings' | 'account';

const MAX_VISIBLE_TOASTS = 3;
const TOAST_EXIT_MS = 210;

let nextItemSeq = 1;
function makeId(prefix = 'img'): string {
  return `${prefix}-${Date.now()}-${nextItemSeq++}`;
}

function revokeItemUrls(item: ImageQueueItem): void {
  URL.revokeObjectURL(item.originalUrl);
  if (item.result?.url) {
    URL.revokeObjectURL(item.result.url);
  }
}

export function CompressorApp() {
  const { theme, palette, setTheme, setPalette, toggleTheme } = useUnitherTheme();
  const eitaaAuth = useEitaaAuth();

  const verifiedUserId =
    eitaaAuth.status === 'verified' && eitaaAuth.user ? eitaaAuth.user.id : null;
  const historyScopeKey = useMemo(
    () => getHistoryScopeKey(verifiedUserId),
    [verifiedUserId]
  );

  const initialDefaults = useMemo(() => loadCompressorDefaults(null), []);
  const [activeTab, setActiveTab] = useState<AppTab>('compress');
  const [showResultPage, setShowResultPage] = useState(false);
  const [defaults, setDefaults] = useState<CompressorDefaults>(initialDefaults);

  const [format, setFormat] = useState<OutputFormatOption>(initialDefaults.defaultFormat);
  const [compressionLevel, setCompressionLevel] = useState<number>(
    initialDefaults.defaultCompressionLevel
  );

  const [items, setItems] = useState<ImageQueueItem[]>([]);
  const [compareItemId, setCompareItemId] = useState<string | null>(null);
  const [historyCompareItem, setHistoryCompareItem] = useState<ImageQueueItem | null>(
    null
  );
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [confirmClearHistoryOpen, setConfirmClearHistoryOpen] = useState(false);
  const [formatModalOpen, setFormatModalOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isZipping, setIsZipping] = useState(false);

  // Viewport-fixed multi-toast queue
  const [toastItems, setToastItems] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Map<string, number>>(new Map());
  const toastExitTimersRef = useRef<Map<string, number>>(new Map());

  // History archive state (paginated metadata + lazy blobs from IndexedDB v2)
  const [historyEntries, setHistoryEntries] = useState<CompressionHistoryEntry[]>([]);
  const [historyStats, setHistoryStats] = useState<HistoryScopeStats>({
    count: 0,
    downloadableCount: 0,
    totalSavedBytes: 0,
    storedBytes: 0,
  });
  const [historyCursor, setHistoryCursor] = useState<HistoryPageCursor | null>(null);
  const [historyHasMore, setHistoryHasMore] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyLoadingMore, setHistoryLoadingMore] = useState(false);
  const [historyDownloadingId, setHistoryDownloadingId] = useState<string | null>(null);
  const [requestingPersist, setRequestingPersist] = useState(false);
  const [quotaInfo, setQuotaInfo] = useState<StorageQuotaInfo>({
    supported: false,
    usageBytes: null,
    quotaBytes: null,
    availableBytes: null,
    percentUsed: null,
    persisted: null,
    nearLimit: false,
  });
  const [selectedHistoryEntry, setSelectedHistoryEntry] =
    useState<CompressionHistoryEntry | null>(null);
  const storageAvailable = useMemo(() => isIndexedDbAvailable(), []);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const itemsRef = useRef<ImageQueueItem[]>(items);
  itemsRef.current = items;
  const historyCompareRef = useRef<ImageQueueItem | null>(historyCompareItem);
  historyCompareRef.current = historyCompareItem;
  const runTokenRef = useRef(0);
  const loadedUserIdRef = useRef<number | null>(null);
  const writePromptAttemptedRef = useRef<number | null>(null);
  const [updatingReminders, setUpdatingReminders] = useState(false);
  const [requestingWriteAccess, setRequestingWriteAccess] = useState(false);

  const haptic = useCallback(
    (kind: 'light' | 'medium' | 'selection' | 'success' | 'warning' | 'error') => {
      if (defaults.hapticEnabled) {
        triggerEitaaHaptic(kind);
      }
    },
    [defaults.hapticEnabled]
  );

  const removeToastImmediately = useCallback((id: string) => {
    const dismissTimer = toastTimersRef.current.get(id);
    if (dismissTimer) {
      window.clearTimeout(dismissTimer);
      toastTimersRef.current.delete(id);
    }
    const exitTimer = toastExitTimersRef.current.get(id);
    if (exitTimer) {
      window.clearTimeout(exitTimer);
      toastExitTimersRef.current.delete(id);
    }
    setToastItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      const dismissTimer = toastTimersRef.current.get(id);
      if (dismissTimer) {
        window.clearTimeout(dismissTimer);
        toastTimersRef.current.delete(id);
      }
      if (toastExitTimersRef.current.has(id)) return;

      setToastItems((prev) =>
        prev.map((item) => (item.id === id ? { ...item, exiting: true } : item))
      );

      const exitTimer = window.setTimeout(() => {
        removeToastImmediately(id);
      }, TOAST_EXIT_MS);
      toastExitTimersRef.current.set(id, exitTimer);
    },
    [removeToastImmediately]
  );

  const showToast = useCallback(
    (message: string, variant: ToastVariant = 'info') => {
      const id = makeId('toast');
      const durationMs =
        variant === 'error' || variant === 'warning' ? 3600 : 2600;

      setToastItems((prev) => {
        const next = [{ id, message, variant, exiting: false }, ...prev];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(MAX_VISIBLE_TOASTS);
          for (const item of evicted) {
            const t1 = toastTimersRef.current.get(item.id);
            if (t1) window.clearTimeout(t1);
            toastTimersRef.current.delete(item.id);
            const t2 = toastExitTimersRef.current.get(item.id);
            if (t2) window.clearTimeout(t2);
            toastExitTimersRef.current.delete(item.id);
          }
          return next.slice(0, MAX_VISIBLE_TOASTS);
        }
        return next;
      });

      const timer = window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
      toastTimersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  const closeHistoryCompare = useCallback(() => {
    const current = historyCompareRef.current;
    if (current) {
      revokeItemUrls(current);
      historyCompareRef.current = null;
    }
    setHistoryCompareItem(null);
  }, []);

  useEffect(() => {
    initEitaaMiniApp();
  }, []);

  // Load independent user preferences once server-side Eitaa verification succeeds
  useEffect(() => {
    if (verifiedUserId === null || loadedUserIdRef.current === verifiedUserId) return;
    loadedUserIdRef.current = verifiedUserId;

    const userPrefs = loadCompressorDefaults(verifiedUserId);
    setDefaults(userPrefs);
    if (itemsRef.current.length === 0) {
      setFormat(userPrefs.defaultFormat);
      setCompressionLevel(userPrefs.defaultCompressionLevel);
    }

    const userThemeKey = getUserThemeKey(verifiedUserId);
    const storedUserTheme = loadStoredThemeState(userThemeKey, theme, palette);
    if (storedUserTheme.theme !== theme) setTheme(storedUserTheme.theme);
    if (storedUserTheme.palette !== palette) setPalette(storedUserTheme.palette);
  }, [verifiedUserId, theme, palette, setTheme, setPalette]);

  const handleRequestWriteAccess = useCallback(
    async (silentAuto = false) => {
      if (eitaaAuth.status !== 'verified' || !eitaaAuth.initData) return;
      if (!supportsEitaaWriteAccess()) {
        if (!silentAuto) {
          showToast('نسخه فعلی ایتا از درخواست مجوز ارسال پیام پشتیبانی نمی‌کند.', 'warning');
        }
        return;
      }

      if (!silentAuto) setRequestingWriteAccess(true);
      try {
        const decision = await requestEitaaWriteAccess();
        if (decision === null) {
          if (!silentAuto) {
            showToast('دریافت مجوز ارسال پیام در این محیط انجام نشد.', 'warning');
          }
          return;
        }

        const res = await reportEitaaWriteAccess(eitaaAuth.initData, decision);
        if (res.ok && res.messaging) {
          eitaaAuth.setMessaging(res.messaging);
        }

        if (!silentAuto) {
          if (decision && res.ok) {
            haptic('success');
            showToast('مجوز ارسال پیام خوش‌آمدگویی و یادآوری فعال شد.', 'success');
          } else if (!decision) {
            haptic('selection');
            showToast('ارسال پیام‌های مستقیم غیرفعال ماند.', 'info');
          } else {
            haptic('error');
            showToast('ثبت وضعیت مجوز پیام انجام نشد.', 'error');
          }
        }
      } finally {
        if (!silentAuto) setRequestingWriteAccess(false);
      }
    },
    [eitaaAuth, haptic, showToast]
  );

  const handleToggleReminders = useCallback(
    async (enabled: boolean) => {
      if (eitaaAuth.status !== 'verified' || !eitaaAuth.initData) return;
      if (!eitaaAuth.messaging?.configured) {
        showToast('سرویس پیام‌رسانی هنوز روی سرور فعال نشده است.', 'warning');
        return;
      }

      setUpdatingReminders(true);
      try {
        const res = await updateEitaaReminderPreference(eitaaAuth.initData, enabled);
        if (res.ok && res.messaging) {
          eitaaAuth.setMessaging(res.messaging);
          haptic('selection');
          showToast(
            enabled ? 'یادآوری‌های دوره‌ای فعال شد.' : 'یادآوری‌های دوره‌ای غیرفعال شد.',
            'success'
          );

          if (
            enabled &&
            res.messaging.writeAccessStatus !== 'granted' &&
            supportsEitaaWriteAccess()
          ) {
            await handleRequestWriteAccess(false);
          }
        } else {
          haptic('error');
          showToast('ذخیره تنظیم یادآوری انجام نشد. لطفاً دوباره امتحان کنید.', 'error');
        }
      } finally {
        setUpdatingReminders(false);
      }
    },
    [eitaaAuth, haptic, showToast, handleRequestWriteAccess]
  );

  // Prompt once per session on first verified visit when write access is still unknown
  useEffect(() => {
    if (
      verifiedUserId === null ||
      !eitaaAuth.initData ||
      !eitaaAuth.messaging?.configured ||
      eitaaAuth.messaging.writeAccessStatus !== 'unknown' ||
      !supportsEitaaWriteAccess()
    ) {
      return;
    }
    if (writePromptAttemptedRef.current === verifiedUserId) return;

    const sessionKey = `kamhajmkon_write_prompt_${verifiedUserId}`;
    try {
      if (window.sessionStorage.getItem(sessionKey) === '1') return;
      window.sessionStorage.setItem(sessionKey, '1');
    } catch {
      // Proceed guarded by ref if sessionStorage is unavailable
    }

    writePromptAttemptedRef.current = verifiedUserId;
    void handleRequestWriteAccess(true);
  }, [
    verifiedUserId,
    eitaaAuth.initData,
    eitaaAuth.messaging?.configured,
    eitaaAuth.messaging?.writeAccessStatus,
    handleRequestWriteAccess,
  ]);

  // Load first page of archive metadata, summary stats, and real storage quota
  useEffect(() => {
    let cancelled = false;
    if (!storageAvailable) return;

    setHistoryLoading(true);
    Promise.all([
      listHistoryEntriesPage(historyScopeKey, { limit: HISTORY_PAGE_SIZE }),
      getHistoryScopeStats(historyScopeKey),
      getStorageQuotaInfo(),
    ])
      .then(([page, stats, quota]) => {
        if (cancelled) return;
        setHistoryEntries(page.entries);
        setHistoryCursor(page.nextCursor);
        setHistoryHasMore(page.hasMore);
        setHistoryStats(stats);
        setQuotaInfo(quota);
      })
      .catch(() => {
        if (cancelled) return;
        setHistoryEntries([]);
        setHistoryCursor(null);
        setHistoryHasMore(false);
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [historyScopeKey, storageAvailable]);

  // Persist theme & palette independently per verified Eitaa user ID and sync host chrome
  useEffect(() => {
    syncEitaaChromeColors(getPaletteCanvasHex(theme, palette));
    if (verifiedUserId !== null) {
      saveStoredThemeState({ theme, palette }, getUserThemeKey(verifiedUserId));
    }
  }, [theme, palette, verifiedUserId]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    const exitTimers = toastExitTimersRef.current;
    return () => {
      for (const id of timers.values()) window.clearTimeout(id);
      timers.clear();
      for (const id of exitTimers.values()) window.clearTimeout(id);
      exitTimers.clear();
      for (const item of itemsRef.current) {
        revokeItemUrls(item);
      }
      if (historyCompareRef.current) {
        revokeItemUrls(historyCompareRef.current);
      }
    };
  }, []);

  const handleChangeDefaults = useCallback(
    (next: CompressorDefaults) => {
      setDefaults(next);
      saveCompressorDefaults(next, verifiedUserId);
      if (itemsRef.current.length === 0) {
        setFormat(next.defaultFormat);
        setCompressionLevel(next.defaultCompressionLevel);
      }
    },
    [verifiedUserId]
  );

  const handleSelectTab = useCallback((tab: AppTab) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const completedItems = useMemo(
    () => items.filter((it) => it.status === 'done' && it.result),
    [items]
  );

  const isDownloadPage =
    activeTab === 'compress' && showResultPage && completedItems.length > 0;

  // Eitaa BackButton stack:
  // ConfirmDialogs -> FormatPickerModal -> CompareModal -> HistoryDetailModal -> DownloadView -> Sub-tabs -> Root (hidden)
  const canGoBack =
    confirmClearOpen ||
    confirmResetOpen ||
    confirmClearHistoryOpen ||
    formatModalOpen ||
    compareItemId !== null ||
    historyCompareItem !== null ||
    selectedHistoryEntry !== null ||
    isDownloadPage ||
    activeTab !== 'compress';

  const handleBack = useCallback(() => {
    if (confirmClearOpen) {
      setConfirmClearOpen(false);
      return;
    }
    if (confirmResetOpen) {
      setConfirmResetOpen(false);
      return;
    }
    if (confirmClearHistoryOpen) {
      setConfirmClearHistoryOpen(false);
      return;
    }
    if (formatModalOpen) {
      setFormatModalOpen(false);
      return;
    }
    if (historyCompareItem !== null) {
      closeHistoryCompare();
      return;
    }
    if (compareItemId !== null) {
      setCompareItemId(null);
      return;
    }
    if (selectedHistoryEntry !== null) {
      setSelectedHistoryEntry(null);
      return;
    }
    if (isDownloadPage) {
      setShowResultPage(false);
      window.scrollTo({ top: 0, behavior: 'auto' });
      return;
    }
    if (activeTab !== 'compress') {
      handleSelectTab('compress');
    }
  }, [
    confirmClearOpen,
    confirmResetOpen,
    confirmClearHistoryOpen,
    formatModalOpen,
    historyCompareItem,
    closeHistoryCompare,
    compareItemId,
    selectedHistoryEntry,
    isDownloadPage,
    activeTab,
    handleSelectTab,
  ]);

  useEitaaBackButton(canGoBack, handleBack);

  const handleFilesSelected = useCallback(
    async (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList);
      if (incoming.length === 0) return;

      const accepted: ImageQueueItem[] = [];
      let rejectedMessage: string | null = null;

      for (const file of incoming) {
        const validation = validateImageFile(file);
        if (!validation.ok) {
          rejectedMessage = validation.error;
          continue;
        }

        try {
          const dims = await readImageDimensions(file);
          accepted.push({
            id: makeId('img'),
            file,
            originalName: file.name || 'image',
            originalMime: validation.mime,
            originalSize: file.size,
            originalUrl: URL.createObjectURL(file),
            originalWidth: dims.width,
            originalHeight: dims.height,
            status: 'pending',
          });
        } catch {
          rejectedMessage = `فایل «${file.name}» آسیب‌دیده است یا قابل خواندن نیست.`;
        }
      }

      if (rejectedMessage) {
        haptic('error');
        showToast(rejectedMessage, 'error');
      }
      if (accepted.length === 0) return;

      haptic('selection');
      setItems((prev) => [...prev, ...accepted]);
      setActiveTab('compress');
    },
    [haptic, showToast]
  );

  const handleCompress = useCallback(async () => {
    const currentItems = itemsRef.current;
    if (currentItems.length === 0) return;

    const options = mergeCompressionOptions({ format, compressionLevel }, defaults);
    const token = ++runTokenRef.current;
    setIsProcessing(true);

    setItems((prev) =>
      prev.map((it) => ({ ...it, status: 'processing', error: undefined }))
    );

    let successCount = 0;
    let failedCount = 0;
    let firstErrorMessage: string | null = null;
    let anyMetadataOnly = false;
    let anyCompressedOnly = false;
    let latestQuota: StorageQuotaInfo | undefined;
    const savedHistoryEntries: CompressionHistoryEntry[] = [];

    for (const target of currentItems) {
      if (runTokenRef.current !== token) return;
      const stillExists = itemsRef.current.some((it) => it.id === target.id);
      if (!stillExists) continue;

      try {
        const result = await compressImageFile(
          target.file,
          target.originalMime,
          options
        );

        if (runTokenRef.current !== token) {
          URL.revokeObjectURL(result.url);
          return;
        }

        successCount += 1;
        setItems((prev) => {
          if (!prev.some((it) => it.id === target.id)) {
            URL.revokeObjectURL(result.url);
            return prev;
          }
          return prev.map((it) => {
            if (it.id !== target.id) return it;
            if (it.result?.url) URL.revokeObjectURL(it.result.url);
            return { ...it, status: 'done', result, error: undefined };
          });
        });

        // Persist real output file (+ original when quota allows) in IndexedDB v2
        const thumbnailDataUrl = await createHistoryThumbnail(result.blob);
        const rawEntry: CompressionHistoryEntry = {
          id: makeId('hist'),
          scopeKey: historyScopeKey,
          createdAt: Date.now(),
          originalName: target.originalName,
          outputFileName: result.fileName,
          originalMime: target.originalMime,
          outputMime: result.mimeType,
          originalSize: target.originalSize,
          compressedSize: result.size,
          savedBytes: result.savedBytes,
          savedPercent: result.savedPercent,
          originalWidth: target.originalWidth,
          originalHeight: target.originalHeight,
          outputWidth: result.width,
          outputHeight: result.height,
          compressionLevel: options.compressionLevel,
          keptOriginal: Boolean(result.keptOriginal),
          strategyNote: result.strategyNote,
          thumbnailDataUrl,
        };

        try {
          const saveRes = await saveHistoryEntry({
            entry: rawEntry,
            originalBlob: target.file,
            compressedBlob: result.blob,
          });
          if (saveRes.outcome === 'metadata-only') anyMetadataOnly = true;
          if (saveRes.outcome === 'compressed-only') anyCompressedOnly = true;
          if (saveRes.quotaInfo) latestQuota = saveRes.quotaInfo;
          savedHistoryEntries.push(saveRes.entry);
        } catch {
          anyMetadataOnly = true;
          savedHistoryEntries.push({
            ...rawEntry,
            hasCompressedBlob: false,
            hasOriginalBlob: false,
            compressedBlobSize: 0,
            originalBlobSize: 0,
            storedBytes: 0,
            blobsPruned: true,
          });
        }
      } catch (err) {
        failedCount += 1;
        const message =
          err instanceof Error && err.message ? err.message : 'خطا در فشرده‌سازی تصویر';
        if (!firstErrorMessage) firstErrorMessage = message;
        if (runTokenRef.current === token) {
          setItems((prev) =>
            prev.map((it) =>
              it.id === target.id ? { ...it, status: 'error', error: message } : it
            )
          );
        }
      }
    }

    if (runTokenRef.current === token) {
      if (savedHistoryEntries.length > 0) {
        const newestFirst = [...savedHistoryEntries].reverse();
        setHistoryEntries((prev) => [...newestFirst, ...prev]);
        setHistoryStats((prev) => ({
          count: prev.count + savedHistoryEntries.length,
          downloadableCount:
            prev.downloadableCount +
            savedHistoryEntries.filter((e) => e.hasCompressedBlob).length,
          totalSavedBytes:
            prev.totalSavedBytes +
            savedHistoryEntries.reduce(
              (sum, e) => sum + (e.savedBytes > 0 ? e.savedBytes : 0),
              0
            ),
          storedBytes:
            prev.storedBytes +
            savedHistoryEntries.reduce((sum, e) => sum + estimateEntryStoredBytes(e), 0),
        }));
      }
      if (latestQuota) setQuotaInfo(latestQuota);
      setIsProcessing(false);

      if (successCount > 0) {
        if (
          eitaaAuth.status === 'verified' &&
          eitaaAuth.initData &&
          eitaaAuth.messaging?.configured
        ) {
          void reportEitaaUserActivity(eitaaAuth.initData, 'compression').then((res) => {
            if (res.ok && res.messaging) {
              eitaaAuth.setMessaging(res.messaging);
            }
          });
        }
        setShowResultPage(true);
        window.scrollTo({ top: 0, behavior: 'auto' });
        haptic(
          failedCount > 0 || anyMetadataOnly || latestQuota?.nearLimit
            ? 'warning'
            : 'success'
        );
        if (anyMetadataOnly) {
          showToast(
            'فشرده‌سازی انجام شد، اما به‌دلیل پر بودن حافظه مرورگر، فایل خروجی برخی موارد در تاریخچه ذخیره نشد.',
            'warning'
          );
        } else if (anyCompressedOnly) {
          showToast(
            'فشرده‌سازی انجام شد. به‌دلیل محدودیت حافظه، فقط فایل خروجی (بدون فایل اصلی) ذخیره شد.',
            'warning'
          );
        } else if (failedCount > 0) {
          showToast(
            `${toPersianDigits(successCount)} تصویر فشرده شد و در آرشیو ثبت گردید (${toPersianDigits(failedCount)} خطا).`,
            'warning'
          );
        } else {
          showToast(
            successCount === 1
              ? 'فشرده‌سازی انجام شد و فایل آن در تاریخچه ذخیره گردید.'
              : `${toPersianDigits(successCount)} تصویر فشرده شد و در تاریخچه ذخیره گردید.`,
            'success'
          );
        }

        if (latestQuota?.nearLimit) {
          showToast(
            'فضای ذخیره‌سازی مرورگر رو به پر شدن است. بهتر است موارد قدیمی غیرضروری را حذف کنید.',
            'warning'
          );
        }
      } else {
        haptic('error');
        showToast(
          firstErrorMessage ?? 'فشرده‌سازی انجام نشد. لطفاً تصویر دیگری امتحان کنید.',
          'error'
        );
      }
    }
  }, [format, compressionLevel, defaults, historyScopeKey, haptic, showToast, eitaaAuth]);

  const handleRemoveItem = useCallback(
    (id: string) => {
      haptic('light');
      setItems((prev) => {
        const target = prev.find((it) => it.id === id);
        if (target) revokeItemUrls(target);
        const next = prev.filter((it) => it.id !== id);
        if (!next.some((it) => it.status === 'done' && it.result)) {
          setShowResultPage(false);
        }
        return next;
      });
      setCompareItemId((curr) => (curr === id ? null : curr));
    },
    [haptic]
  );

  const handleClearAll = useCallback(() => {
    runTokenRef.current += 1;
    for (const item of itemsRef.current) {
      revokeItemUrls(item);
    }
    setItems([]);
    setShowResultPage(false);
    setCompareItemId(null);
    setConfirmClearOpen(false);
    setIsProcessing(false);
    haptic('light');
  }, [haptic]);

  const handleBlobMissing = useCallback(
    (id: string) => {
      setHistoryEntries((prev) =>
        prev.map((e) =>
          e.id === id
            ? {
                ...e,
                hasCompressedBlob: false,
                hasOriginalBlob: false,
                compressedBlobSize: 0,
                originalBlobSize: 0,
                storedBytes: 0,
                blobsPruned: true,
              }
            : e
        )
      );
      setSelectedHistoryEntry((curr) =>
        curr?.id === id
          ? {
              ...curr,
              hasCompressedBlob: false,
              hasOriginalBlob: false,
              compressedBlobSize: 0,
              originalBlobSize: 0,
              storedBytes: 0,
              blobsPruned: true,
            }
          : curr
      );
      void markHistoryBlobMissing(id)
        .then(() => getHistoryScopeStats(historyScopeKey))
        .then(setHistoryStats)
        .catch(() => {});
    },
    [historyScopeKey]
  );

  const handleLoadMoreHistory = useCallback(async () => {
    if (!historyHasMore || historyLoadingMore || !historyCursor) return;
    setHistoryLoadingMore(true);
    try {
      const page = await listHistoryEntriesPage(historyScopeKey, {
        limit: HISTORY_PAGE_SIZE,
        cursor: historyCursor,
      });
      setHistoryEntries((prev) => {
        const seen = new Set(prev.map((e) => e.id));
        const fresh = page.entries.filter((e) => !seen.has(e.id));
        return [...prev, ...fresh];
      });
      setHistoryCursor(page.nextCursor);
      setHistoryHasMore(page.hasMore);
    } catch {
      showToast('خطا در بارگذاری موارد بیشتر تاریخچه.', 'error');
    } finally {
      setHistoryLoadingMore(false);
    }
  }, [historyHasMore, historyLoadingMore, historyCursor, historyScopeKey, showToast]);

  const handleRequestPersistStorage = useCallback(async () => {
    setRequestingPersist(true);
    try {
      const granted = await requestPersistentStorage();
      const refreshed = await getStorageQuotaInfo();
      setQuotaInfo({ ...refreshed, persisted: granted || refreshed.persisted });
      if (granted) {
        haptic('success');
        showToast('مجوز حافظه پایدار فعال شد.', 'success');
      } else {
        showToast(
          'مرورگر در حال حاضر مجوز حافظه پایدار را اعطا نکرد؛ ذخیره‌سازی به‌شکل عادی ادامه می‌یابد.',
          'info'
        );
      }
    } finally {
      setRequestingPersist(false);
    }
  }, [haptic, showToast]);

  const handleDownloadHistoryEntry = useCallback(
    async (entry: CompressionHistoryEntry) => {
      if (!entry.hasCompressedBlob) {
        showToast('فایل خروجی این مورد در حافظه دستگاه موجود نیست.', 'warning');
        return;
      }

      setHistoryDownloadingId(entry.id);
      try {
        const { compressedBlob } = await getHistoryEntryBlobs(entry.id);
        if (!compressedBlob) {
          handleBlobMissing(entry.id);
          haptic('warning');
          showToast(
            'فایل ذخیره‌شده توسط مرورگر پاک شده یا قابل بازیابی نیست.',
            'warning'
          );
          return;
        }
        const fileName = getHistoryEntryDownloadName(entry);
        triggerBlobDownload(compressedBlob, fileName);
        haptic('success');
        showToast(`فایل ${fileName} دانلود شد.`, 'success');
      } catch {
        haptic('error');
        showToast('خطا در خواندن فایل ذخیره‌شده از حافظه.', 'error');
      } finally {
        setHistoryDownloadingId((curr) => (curr === entry.id ? null : curr));
      }
    },
    [haptic, showToast, handleBlobMissing]
  );

  const handleCompareHistoryEntry = useCallback(
    async (entry: CompressionHistoryEntry) => {
      try {
        const { originalBlob, compressedBlob } = await getHistoryEntryBlobs(entry.id);
        if (!originalBlob || !compressedBlob) {
          if (!compressedBlob && entry.hasCompressedBlob) {
            handleBlobMissing(entry.id);
          }
          showToast('نسخه اصلی و کم‌حجم‌شده برای مقایسه در حافظه نیست.', 'warning');
          return;
        }

        if (historyCompareRef.current) {
          revokeItemUrls(historyCompareRef.current);
        }

        const originalUrl = URL.createObjectURL(originalBlob);
        const compressedUrl = URL.createObjectURL(compressedBlob);
        const fileName = getHistoryEntryDownloadName(entry);

        const originalFile =
          originalBlob instanceof File
            ? originalBlob
            : new File([originalBlob], entry.originalName, {
                type: entry.originalMime,
              });

        const tempItem: ImageQueueItem = {
          id: `history-compare-${entry.id}`,
          file: originalFile,
          originalName: entry.originalName,
          originalMime: entry.originalMime,
          originalSize: entry.originalSize,
          originalUrl,
          originalWidth: entry.originalWidth,
          originalHeight: entry.originalHeight,
          status: 'done',
          result: {
            blob: compressedBlob,
            url: compressedUrl,
            fileName,
            mimeType: entry.outputMime,
            size: entry.compressedSize,
            width: entry.outputWidth,
            height: entry.outputHeight,
            savedBytes: entry.savedBytes,
            savedPercent: entry.savedPercent,
            keptOriginal: entry.keptOriginal,
            strategyNote: entry.strategyNote,
          },
        };

        historyCompareRef.current = tempItem;
        setHistoryCompareItem(tempItem);
      } catch {
        showToast('خطا در بارگذاری تصاویر برای مقایسه.', 'error');
      }
    },
    [showToast, handleBlobMissing]
  );

  const handleDeleteHistoryEntry = useCallback(
    (id: string) => {
      haptic('light');
      const target = historyEntries.find((e) => e.id === id);
      setHistoryEntries((prev) => prev.filter((e) => e.id !== id));
      if (target) {
        setHistoryStats((prev) => ({
          count: Math.max(0, prev.count - 1),
          downloadableCount: Math.max(
            0,
            prev.downloadableCount - (target.hasCompressedBlob ? 1 : 0)
          ),
          totalSavedBytes: Math.max(
            0,
            prev.totalSavedBytes - (target.savedBytes > 0 ? target.savedBytes : 0)
          ),
          storedBytes: Math.max(0, prev.storedBytes - estimateEntryStoredBytes(target)),
        }));
      }
      setSelectedHistoryEntry((curr) => (curr?.id === id ? null : curr));
      if (historyCompareRef.current?.id === `history-compare-${id}`) {
        closeHistoryCompare();
      }
      void deleteHistoryEntry(id)
        .then(() => Promise.all([getHistoryScopeStats(historyScopeKey), getStorageQuotaInfo()]))
        .then(([stats, quota]) => {
          setHistoryStats(stats);
          setQuotaInfo(quota);
        })
        .catch(() => {
          // Ignore storage refresh errors
        });
      showToast('سابقه حذف شد.', 'info');
    },
    [historyEntries, historyScopeKey, haptic, showToast, closeHistoryCompare]
  );

  const handleClearHistory = useCallback(() => {
    haptic('light');
    setHistoryEntries([]);
    setHistoryCursor(null);
    setHistoryHasMore(false);
    setHistoryStats({
      count: 0,
      downloadableCount: 0,
      totalSavedBytes: 0,
      storedBytes: 0,
    });
    setSelectedHistoryEntry(null);
    closeHistoryCompare();
    setConfirmClearHistoryOpen(false);
    void clearHistoryForScope(historyScopeKey)
      .then(() => getStorageQuotaInfo())
      .then(setQuotaInfo)
      .catch(() => {
        // Ignore storage error
      });
    showToast('تاریخچه پاک شد.', 'info');
  }, [historyScopeKey, haptic, showToast, closeHistoryCompare]);

  const handleResetDefaults = useCallback(() => {
    const resetValues: CompressorDefaults = {
      ...DEFAULT_COMPRESSOR_SETTINGS,
      hapticEnabled: defaults.hapticEnabled,
    };
    setDefaults(resetValues);
    saveCompressorDefaults(resetValues, verifiedUserId);
    setFormat(resetValues.defaultFormat);
    setCompressionLevel(resetValues.defaultCompressionLevel);
    setConfirmResetOpen(false);
    haptic('selection');
    showToast('تنظیمات فشرده‌سازی بازنشانی شد.', 'success');
  }, [defaults.hapticEnabled, verifiedUserId, haptic, showToast]);

  const handleDownloadItem = useCallback(
    (item: ImageQueueItem) => {
      if (!item.result) return;
      triggerBlobDownload(item.result.blob, item.result.fileName);
      haptic('success');
      showToast(`فایل ${item.result.fileName} دانلود شد.`, 'success');
    },
    [haptic, showToast]
  );


  const totals = useMemo(() => {
    const originalTotal = completedItems.reduce((sum, it) => sum + it.originalSize, 0);
    const compressedTotal = completedItems.reduce(
      (sum, it) => sum + (it.result?.size ?? 0),
      0
    );
    const { savedBytes, savedPercent } = calculateSavings(originalTotal, compressedTotal);
    return { originalTotal, compressedTotal, savedBytes, savedPercent };
  }, [completedItems]);

  const totalOriginalSelected = useMemo(
    () => items.reduce((sum, it) => sum + it.originalSize, 0),
    [items]
  );

  const handleDownloadAll = useCallback(async () => {
    if (completedItems.length === 0) return;
    if (completedItems.length === 1) {
      handleDownloadItem(completedItems[0]);
      return;
    }

    setIsZipping(true);
    try {
      const zipBlob = await createZipBlob(
        completedItems.map((it) => ({
          name: it.result!.fileName,
          blob: it.result!.blob,
        }))
      );
      triggerBlobDownload(zipBlob, 'kamhajmkon-images.zip');
      haptic('success');
      showToast(
        `${toPersianDigits(completedItems.length)} تصویر در فایل ZIP دانلود شد.`,
        'success'
      );
    } catch {
      haptic('error');
      showToast('خطا در ساخت فایل ZIP.', 'error');
    } finally {
      setIsZipping(false);
    }
  }, [completedItems, handleDownloadItem, haptic, showToast]);

  const activeCompareItem = useMemo(() => {
    if (historyCompareItem) return historyCompareItem;
    return items.find((it) => it.id === compareItemId) ?? null;
  }, [historyCompareItem, items, compareItemId]);

  const handleCloseCompare = useCallback(() => {
    if (historyCompareRef.current) {
      closeHistoryCompare();
    } else {
      setCompareItemId(null);
    }
  }, [closeHistoryCompare]);

  const levelLabel = getCompressionLevelLabel(compressionLevel);

  const handleBackFromDownload = useCallback(() => {
    setShowResultPage(false);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  return (
    <AppShell<AppTab>
      title={isDownloadPage ? 'دریافت تصویر' : 'کم‌حجم کن!'}
      logo={isDownloadPage ? undefined : <AppLogo size="sm" />}
      onBrandClick={isDownloadPage ? undefined : () => handleSelectTab('compress')}
      onBack={isDownloadPage ? handleBackFromDownload : undefined}
      backLabel="بازگشت به آپلود"
      headerActions={<ThemeToggle theme={theme} onToggle={toggleTheme} />}
      navAriaLabel="ناوبری اصلی کم‌حجم کن!"
      activeNavId={activeTab}
      onSelectNav={handleSelectTab}
      navItems={[
        { id: 'compress', label: 'فشرده‌سازی', icon: <Minimize2 /> },
        { id: 'history', label: 'تاریخچه', icon: <History /> },
        { id: 'settings', label: 'تنظیمات', icon: <Settings /> },
        { id: 'account', label: 'حساب کاربری', icon: <UserRound /> },
      ]}
      toastItems={toastItems}
      onDismissToast={dismissToast}
      maxWidthClass="max-w-3xl"
      overlays={
        <>
          <CompareModal
            item={activeCompareItem}
            onClose={handleCloseCompare}
            onDownload={handleDownloadItem}
          />
          <HistoryDetailModal
            entry={selectedHistoryEntry}
            onClose={() => setSelectedHistoryEntry(null)}
            onDownload={(entry) => void handleDownloadHistoryEntry(entry)}
            onCompare={(entry) => void handleCompareHistoryEntry(entry)}
            onDelete={handleDeleteHistoryEntry}
            onBlobMissing={handleBlobMissing}
          />
          <ConfirmDialog
            open={confirmClearOpen}
            title="حذف تصاویر"
            description="آیا از حذف تصاویر فعلی و شروع دوباره مطمئن هستید؟"
            confirmLabel="حذف"
            cancelLabel="انصراف"
            destructive
            onConfirm={handleClearAll}
            onCancel={() => setConfirmClearOpen(false)}
          />
          <ConfirmDialog
            open={confirmResetOpen}
            title="بازنشانی تنظیمات"
            description="تنظیمات فشرده‌سازی و تغییر اندازه به حالت پیش‌فرض برمی‌گردند."
            confirmLabel="بازنشانی"
            cancelLabel="انصراف"
            onConfirm={handleResetDefaults}
            onCancel={() => setConfirmResetOpen(false)}
          />
          <ConfirmDialog
            open={confirmClearHistoryOpen}
            title="پاک کردن تاریخچه"
            description="همه سوابق و فایل‌های ذخیره‌شده این حساب روی دستگاه حذف می‌شوند."
            confirmLabel="پاک کردن"
            cancelLabel="انصراف"
            destructive
            onConfirm={handleClearHistory}
            onCancel={() => setConfirmClearHistoryOpen(false)}
          />
        </>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,.jpg,.jpeg,.png,.webp,.avif"
        multiple
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {activeTab === 'account' ? (
        <AccountView
          eitaaAuth={eitaaAuth}
          hapticEnabled={defaults.hapticEnabled}
          onChangeHaptic={(hapticEnabled) =>
            handleChangeDefaults({ ...defaults, hapticEnabled })
          }
          requestingWriteAccess={requestingWriteAccess}
          onRequestWriteAccess={() => void handleRequestWriteAccess(false)}
        />
      ) : activeTab === 'history' ? (
        <HistoryView
          entries={historyEntries}
          stats={historyStats}
          quotaInfo={quotaInfo}
          loading={historyLoading}
          loadingMore={historyLoadingMore}
          hasMore={historyHasMore}
          requestingPersist={requestingPersist}
          storageAvailable={storageAvailable}
          isVerifiedEitaaUser={verifiedUserId !== null}
          downloadingId={historyDownloadingId}
          onSelectEntry={setSelectedHistoryEntry}
          onDownloadEntry={(entry) => void handleDownloadHistoryEntry(entry)}
          onDeleteEntry={handleDeleteHistoryEntry}
          onLoadMore={() => void handleLoadMoreHistory()}
          onRequestPersist={() => void handleRequestPersistStorage()}
          onRequestClearAll={() => setConfirmClearHistoryOpen(true)}
          onGoCompress={() => handleSelectTab('compress')}
        />
      ) : activeTab === 'settings' ? (
        <SettingsView
          defaults={defaults}
          onChangeDefaults={handleChangeDefaults}
          onRequestReset={() => setConfirmResetOpen(true)}
          eitaaAuth={eitaaAuth}
          updatingReminders={updatingReminders}
          onToggleReminders={(enabled) => void handleToggleReminders(enabled)}
          requestingWriteAccess={requestingWriteAccess}
          onRequestWriteAccess={() => void handleRequestWriteAccess(false)}
        />
      ) : items.length === 0 ? (
        <DropZone
          onFilesSelected={(files) => void handleFilesSelected(files)}
          verifiedFirstName={
            eitaaAuth.status === 'verified' ? eitaaAuth.user?.firstName : undefined
          }
        />
      ) : isDownloadPage ? (
        <DownloadView
          items={items}
          completedItems={completedItems}
          totals={totals}
          isZipping={isZipping}
          onDownloadItem={handleDownloadItem}
          onDownloadAll={() => void handleDownloadAll()}
          onCompare={(itemId) => setCompareItemId(itemId)}
          onRemoveItem={handleRemoveItem}
          onBackToUpload={handleBackFromDownload}
          onNewUpload={handleClearAll}
          onOpenHistory={() => handleSelectTab('history')}
        />
      ) : (
        /* Upload & compression settings view — navigates to standalone DownloadView on completion */
        <div className="max-w-lg mx-auto space-y-2 animate-view-enter pb-1">
          <GlassCard padding="sm" radius="3xl" className="p-3.5 sm:p-4.5 space-y-2.5 sm:space-y-3">
            {items.length === 1 ? (
              <div className="flex items-center gap-2.5 sm:gap-3">
                <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 compare-checkerboard border glass-divider">
                  <img
                    src={items[0].result?.url ?? items[0].originalUrl}
                    alt={items[0].originalName}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div
                    className="text-xs sm:text-sm font-extrabold text-theme-primary truncate"
                    title={items[0].originalName}
                  >
                    {items[0].originalName}
                  </div>
                  <div className="flex items-center gap-x-2.5 gap-y-0.5 flex-wrap mt-0.5">
                    <span className="text-[11px] text-theme-muted tabular-nums">
                      {formatFileSize(items[0].originalSize)} •{' '}
                      {mimeToShortLabel(items[0].originalMime)} •{' '}
                      {toPersianDigits(items[0].originalWidth)}×
                      {toPersianDigits(items[0].originalHeight)}
                    </span>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-[11px] font-bold text-theme-accent hover:underline cursor-pointer"
                    >
                      افزودن تصویر
                    </button>
                  </div>
                </div>
                <Button
                  variant="icon"
                  size="sm"
                  aria-label="حذف تصویر"
                  onClick={() => handleRemoveItem(items[0].id)}
                  className="text-theme-muted hover:text-rose-500 self-center"
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] sm:text-xs font-bold text-theme-primary tabular-nums">
                    {toPersianDigits(items.length)} تصویر •{' '}
                    {formatFileSize(totalOriginalSelected)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(true)}
                    className="text-[11px] font-semibold text-theme-muted hover:text-rose-500 cursor-pointer"
                  >
                    پاک کردن
                  </button>
                </div>

                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {items.map((item) => (
                    <div
                      key={item.id}
                      className="relative w-12 h-12 rounded-xl overflow-hidden shrink-0 compare-checkerboard border glass-divider"
                    >
                      <img
                        src={item.result?.url ?? item.originalUrl}
                        alt={item.originalName}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`حذف ${item.originalName}`}
                        onClick={() => handleRemoveItem(item.id)}
                        className="absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-slate-950/70 text-white inline-flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    aria-label="افزودن تصویر"
                    onClick={() => fileInputRef.current?.click()}
                    className="w-12 h-12 rounded-xl shrink-0 glass-subtle border-dashed flex items-center justify-center text-theme-secondary hover:text-theme-primary cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}

            {/* Essential Smart Controls */}
            <div className="border-t glass-divider pt-2.5 space-y-2.5">
              <OutputFormatSelector
                compact
                value={format}
                onChange={setFormat}
                hasPotentialAlphaImages={items.some((it) => it.originalMime !== 'image/jpeg')}
                modalOpen={formatModalOpen}
                onModalOpenChange={setFormatModalOpen}
              />

              <RangeSlider
                compact
                label="میزان فشرده‌سازی"
                value={compressionLevel}
                min={0}
                max={100}
                step={1}
                badgeText={`${toPersianDigits(compressionLevel)}٪ • ${levelLabel}`}
                startLabel="ملایم (۰٪)"
                endLabel="حداکثر (۱۰۰٪)"
                onChange={setCompressionLevel}
              />
            </div>

            {defaults.resizeEnabled &&
              (defaults.defaultWidth !== null || defaults.defaultHeight !== null) && (
                <div className="flex items-center justify-between gap-2 text-[11px] text-theme-secondary glass-subtle rounded-xl px-2.5 py-1">
                  <span>تغییر اندازه فعال</span>
                  <span className="font-bold text-theme-accent tabular-nums">
                    {defaults.defaultWidth ? toPersianDigits(defaults.defaultWidth) : 'خودکار'}
                    {' × '}
                    {defaults.defaultHeight ? toPersianDigits(defaults.defaultHeight) : 'خودکار'}
                  </span>
                </div>
              )}

            <Button
              variant="primary"
              size="md"
              fullWidth
              loading={isProcessing}
              leadingIcon={<Minimize2 className="w-4 h-4" />}
              onClick={() => void handleCompress()}
            >
              {isProcessing
                ? 'در حال فشرده‌سازی...'
                : items.length > 1
                ? `فشرده‌سازی ${toPersianDigits(items.length)} تصویر`
                : 'فشرده‌سازی تصویر'}
            </Button>

            {completedItems.length > 0 && !isProcessing && (
              <button
                type="button"
                onClick={() => {
                  setShowResultPage(true);
                  window.scrollTo({ top: 0, behavior: 'auto' });
                }}
                className="w-full glass-subtle rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-bold text-theme-accent hover:brightness-105 transition-all cursor-pointer"
              >
                <span className="inline-flex items-center gap-1.5">
                  <Download className="w-3.5 h-3.5 shrink-0" />
                  <span>مشاهده صفحه دانلود و دریافت تصویر</span>
                </span>
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              </button>
            )}
          </GlassCard>

          <button
            type="button"
            onClick={() => handleSelectTab('settings')}
            className="w-full glass-subtle rounded-2xl px-3 py-2 flex items-center justify-center gap-1.5 text-[11px] sm:text-xs text-theme-secondary hover:text-theme-primary transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-theme-accent shrink-0" />
            <span>
              به تنظیمات بیشتری نیاز داری؟ گزینه‌های پیشرفته رو از تب{' '}
              <span className="font-bold text-theme-accent">تنظیمات</span> تغییر بده.
            </span>
          </button>
        </div>
      )}
    </AppShell>
  );
}
