import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  Download,
  HardDrive,
  History,
  Image as ImageIcon,
  Minimize2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  Badge,
  Button,
  EmptyState,
  GlassCard,
  PageHeader,
  Spinner,
} from '../../index.ts';
import {
  formatFileSize,
  formatSavingsPercent,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { formatPersianTime, toPersianDigits } from '../../utils/persian.ts';
import type {
  CompressionHistoryEntry,
  HistoryScopeStats,
  StorageQuotaInfo,
} from './historyDb.ts';

export interface HistoryViewProps {
  entries: CompressionHistoryEntry[];
  stats: HistoryScopeStats;
  quotaInfo: StorageQuotaInfo;
  loading: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  requestingPersist: boolean;
  storageAvailable: boolean;
  isVerifiedEitaaUser: boolean;
  downloadingId: string | null;
  onSelectEntry: (entry: CompressionHistoryEntry) => void;
  onDownloadEntry: (entry: CompressionHistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onLoadMore: () => void;
  onRequestPersist: () => void;
  onRequestClearAll: () => void;
  onGoCompress: () => void;
}

export function HistoryView({
  entries,
  stats,
  quotaInfo,
  loading,
  loadingMore,
  hasMore,
  requestingPersist,
  storageAvailable,
  isVerifiedEitaaUser,
  downloadingId,
  onSelectEntry,
  onDownloadEntry,
  onDeleteEntry,
  onLoadMore,
  onRequestPersist,
  onRequestClearAll,
  onGoCompress,
}: HistoryViewProps) {
  const canAskPersist =
    storageAvailable &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.storage?.persist) &&
    quotaInfo.persisted === false;

  const usagePercent = quotaInfo.percentUsed ?? 0;
  const barColor =
    usagePercent >= 92
      ? 'bg-rose-500'
      : quotaInfo.nearLimit
      ? 'bg-amber-500'
      : 'bg-[var(--accent-1)]';

  return (
    <div className="max-w-lg mx-auto space-y-3.5 animate-view-enter">
      <PageHeader
        title="تاریخچه"
        subtitle={
          isVerifiedEitaaUser
            ? 'آرشیو تصاویر فشرده‌شده حساب ایتای شما روی این دستگاه.'
            : 'آرشیو تصاویر فشرده‌شده ذخیره‌شده روی این مرورگر.'
        }
        action={
          stats.count > 0 ? (
            <Button
              variant="soft-danger"
              size="sm"
              leadingIcon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={onRequestClearAll}
            >
              پاک کردن همه
            </Button>
          ) : undefined
        }
      />

      {!storageAvailable && (
        <GlassCard
          surface="subtle"
          padding="sm"
          radius="2xl"
          className="text-xs text-amber-600 dark:text-amber-300 leading-6"
        >
          ذخیره‌سازی محلی (IndexedDB) در این مرورگر غیرفعال است؛ بنابراین سوابق و فایل‌ها پس از بستن
          برنامه نگهداری نمی‌شوند.
        </GlassCard>
      )}

      {quotaInfo.nearLimit && (
        <GlassCard
          surface="subtle"
          padding="sm"
          radius="2xl"
          className="flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 text-xs text-amber-800 dark:text-amber-200 leading-6"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
          <span>
            فضای ذخیره‌سازی مرورگر رو به پر شدن است
            {quotaInfo.availableBytes !== null
              ? ` (${formatFileSize(quotaInfo.availableBytes)} باقیمانده)`
              : ''}
            . برای جلوگیری از اختلال در ذخیره فایل‌های جدید، موارد قدیمی غیرضروری را به‌صورت دستی
            حذف کنید.
          </span>
        </GlassCard>
      )}

      {loading ? (
        <GlassCard padding="lg" className="flex flex-col items-center justify-center gap-3 py-10">
          <Spinner size="md" label="در حال بارگذاری تاریخچه" />
          <span className="text-xs text-theme-secondary">در حال خواندن آرشیو...</span>
        </GlassCard>
      ) : entries.length === 0 ? (
        <EmptyState
          icon={<History className="w-8 h-8" />}
          title="هنوز سابقه‌ای ثبت نشده است"
          description="پس از فشرده‌سازی تصاویر، فایل واقعی خروجی و مشخصات آن به‌صورت خودکار برای دانلود مجدد در هفته‌های آینده اینجا ذخیره می‌شوند."
          action={
            <Button
              variant="primary"
              size="sm"
              leadingIcon={<Minimize2 className="w-4 h-4" />}
              onClick={onGoCompress}
            >
              شروع فشرده‌سازی
            </Button>
          }
        />
      ) : (
        <>
          {/* Archive Summary & Real Browser Storage Health */}
          <GlassCard
            surface="accent-stage"
            padding="sm"
            radius="2xl"
            className="space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="text-xs font-semibold text-theme-secondary tabular-nums">
                {toPersianDigits(stats.count)} سابقه
                {stats.downloadableCount > 0 &&
                  ` • ${toPersianDigits(stats.downloadableCount)} قابل دانلود`}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-theme-primary tabular-nums">
                کاهش حجم:{' '}
                <span className="text-theme-accent">
                  {formatFileSize(stats.totalSavedBytes)}
                </span>
              </div>
            </div>

            {storageAvailable && (
              <div className="border-t glass-divider pt-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px] text-theme-secondary tabular-nums flex-wrap">
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <HardDrive className="w-3.5 h-3.5 text-theme-accent shrink-0" />
                    <span>
                      حجم آرشیو: {formatFileSize(stats.storedBytes)}
                    </span>
                  </span>
                  {quotaInfo.supported &&
                    quotaInfo.usageBytes !== null &&
                    quotaInfo.quotaBytes !== null && (
                      <span className="text-theme-muted">
                        مصرف مرورگر: {formatFileSize(quotaInfo.usageBytes)} از{' '}
                        {formatFileSize(quotaInfo.quotaBytes)}
                      </span>
                    )}
                </div>

                {quotaInfo.supported && quotaInfo.percentUsed !== null && (
                  <div className="w-full h-1.5 rounded-full bg-black/10 dark:bg-white/10 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                      style={{ width: `${Math.max(2, usagePercent)}%` }}
                    />
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <span className="text-[10px] text-theme-muted inline-flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-theme-accent shrink-0" />
                    {quotaInfo.persisted === true
                      ? 'حافظه پایدار فعال است (در برابر پاک‌سازی خودکار مرورگر محافظت می‌شود).'
                      : quotaInfo.persisted === false
                      ? 'حافظه موقت مرورگر؛ ممکن است در کمبود فضا پاک شود.'
                      : 'ذخیره محلی در مرورگر (تابع محدودیت فضای دستگاه).'}
                  </span>

                  {canAskPersist && (
                    <button
                      type="button"
                      disabled={requestingPersist}
                      onClick={onRequestPersist}
                      className="text-[10px] font-bold text-theme-accent hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      {requestingPersist ? 'در حال بررسی...' : 'درخواست حافظه پایدار'}
                    </button>
                  )}
                </div>
              </div>
            )}
          </GlassCard>

          <div className="space-y-2.5">
            {entries.map((entry) => {
              const isLarger = entry.savedBytes < 0;
              const canDownload = Boolean(entry.hasCompressedBlob);
              const isDownloading = downloadingId === entry.id;
              return (
                <GlassCard
                  key={entry.id}
                  padding="sm"
                  radius="2xl"
                  interactive
                  className="flex items-center gap-3"
                  onClick={() => onSelectEntry(entry)}
                >
                  {/* Thumbnail preview — completely clear of buttons */}
                  <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden shrink-0 compare-checkerboard border glass-divider flex items-center justify-center">
                    {entry.thumbnailDataUrl ? (
                      <img
                        src={entry.thumbnailDataUrl}
                        alt={entry.originalName}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-theme-muted" />
                    )}
                  </div>

                  {/* Card metadata */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="text-xs sm:text-sm font-bold text-theme-primary truncate"
                        title={entry.originalName}
                      >
                        {entry.originalName}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] text-theme-muted flex-wrap tabular-nums">
                      <span>
                        {mimeToShortLabel(entry.originalMime)} →{' '}
                        {mimeToShortLabel(entry.outputMime)}
                      </span>
                      <span>•</span>
                      <span>{formatFileSize(entry.originalSize)}</span>
                      <ArrowLeft className="w-3 h-3 inline shrink-0" />
                      <span className="font-bold text-theme-primary">
                        {formatFileSize(entry.compressedSize)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap pt-0.5">
                      <Badge
                        variant={
                          entry.keptOriginal
                            ? 'neutral'
                            : isLarger
                            ? 'warning'
                            : 'success'
                        }
                      >
                        {entry.keptOriginal
                          ? 'حفظ نسخه اصلی'
                          : formatSavingsPercent(entry.savedPercent)}
                      </Badge>
                      <span className="text-[10px] text-theme-muted">
                        {formatPersianTime(entry.createdAt)}
                      </span>
                      {!canDownload && (
                        <span className="text-[10px] text-amber-700 dark:text-amber-300">
                          فایل خروجی موجود نیست
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Dedicated end-corner action column (never overlaps preview or text) */}
                  <div className="flex flex-col items-center justify-between gap-1.5 shrink-0 self-stretch">
                    {canDownload ? (
                      <button
                        type="button"
                        disabled={isDownloading}
                        aria-label={`دانلود ${entry.originalName}`}
                        title="دانلود تصویر ذخیره‌شده"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDownloadEntry(entry);
                        }}
                        className="press-subtle w-9 h-9 rounded-xl accent-soft-badge inline-flex items-center justify-center hover:brightness-105 disabled:opacity-60 cursor-pointer"
                      >
                        {isDownloading ? (
                          <Spinner size="sm" label="در حال آماده‌سازی دانلود" />
                        ) : (
                          <Download className="w-4 h-4" />
                        )}
                      </button>
                    ) : (
                      <span className="w-9 h-9" aria-hidden="true" />
                    )}

                    <button
                      type="button"
                      aria-label={`حذف سابقه ${entry.originalName}`}
                      title="حذف سابقه"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteEntry(entry.id);
                      }}
                      className="press-subtle w-8 h-8 rounded-lg inline-flex items-center justify-center text-theme-muted hover:text-rose-500 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </GlassCard>
              );
            })}
          </div>

          {hasMore && (
            <div className="pt-1 flex justify-center">
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                loading={loadingMore}
                leadingIcon={<ChevronDown className="w-4 h-4" />}
                onClick={onLoadMore}
              >
                {loadingMore
                  ? 'در حال بارگذاری...'
                  : `نمایش موارد بیشتر (${toPersianDigits(
                      Math.max(0, stats.count - entries.length)
                    )} مورد دیگر)`}
              </Button>
            </div>
          )}

          <p className="text-[11px] text-theme-muted text-center leading-5 px-2">
            هیچ سابقه‌ای به‌صورت خودکار و بدون اطلاع شما حذف نمی‌شود. سقف واقعی نگهداری تصاویر به
            فضای آزاد دستگاه و مرورگر بستگی دارد.
          </p>
        </>
      )}
    </div>
  );
}
