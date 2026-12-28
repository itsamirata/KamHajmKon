import {
  Archive,
  ArrowRight,
  CheckCircle2,
  Download,
  Eye,
  History,
  ImagePlus,
} from 'lucide-react';
import { Badge, Button, GlassCard } from '../../index.ts';
import type { ImageQueueItem } from '../../types/compressor.ts';
import {
  formatFileSize,
  formatSavingsPercent,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { toPersianDigits } from '../../utils/persian.ts';
import { ImageQueueItemCard } from './ImageQueueItem.tsx';

export interface DownloadViewProps {
  items: ImageQueueItem[];
  completedItems: ImageQueueItem[];
  totals: {
    originalTotal: number;
    compressedTotal: number;
    savedBytes: number;
    savedPercent: number;
  };
  isZipping: boolean;
  onDownloadItem: (item: ImageQueueItem) => void;
  onDownloadAll: () => void;
  onCompare: (itemId: string) => void;
  onRemoveItem: (itemId: string) => void;
  onBackToUpload: () => void;
  onNewUpload: () => void;
  onOpenHistory: () => void;
}

export function DownloadView({
  items,
  completedItems,
  totals,
  isZipping,
  onDownloadItem,
  onDownloadAll,
  onCompare,
  onRemoveItem,
  onBackToUpload,
  onNewUpload,
  onOpenHistory,
}: DownloadViewProps) {
  const singleResultItem = completedItems.length === 1 ? completedItems[0] : null;
  const singleResult = singleResultItem?.result ?? null;
  const isLarger = totals.savedBytes < 0;
  const isUnchanged = totals.savedBytes === 0;

  const badgeVariant =
    singleResult?.keptOriginal || isUnchanged
      ? 'neutral'
      : isLarger
      ? 'warning'
      : 'success';

  const badgeLabel = singleResult?.keptOriginal
    ? 'حفظ نسخه اصلی'
    : formatSavingsPercent(totals.savedPercent);

  return (
    <div className="max-w-lg mx-auto space-y-2.5 animate-view-enter pb-1">
      {/* Compact navigation row */}
      <div className="flex items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          leadingIcon={<ArrowRight className="w-4 h-4" />}
          onClick={onBackToUpload}
        >
          بازگشت به آپلود
        </Button>

        <Button
          variant="ghost"
          size="sm"
          leadingIcon={<ImagePlus className="w-4 h-4" />}
          onClick={onNewUpload}
        >
          تصویر جدید
        </Button>
      </div>

      {singleResultItem && singleResult ? (
        <GlassCard padding="sm" radius="3xl" className="p-3 sm:p-4 space-y-2.5">
          {/* Status header */}
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-emerald-600 dark:text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>آماده دریافت</span>
              </div>
              <h2
                className="text-xs sm:text-sm font-black text-theme-primary truncate"
                title={singleResultItem.originalName}
              >
                {singleResultItem.originalName}
              </h2>
            </div>

            <Badge variant={badgeVariant} className="shrink-0">
              {badgeLabel}
            </Badge>
          </div>

          {/* Responsive preview stage — keeps Download button visible above bottom nav */}
          <button
            type="button"
            onClick={() => onCompare(singleResultItem.id)}
            aria-label="مشاهده مقایسه قبل و بعد"
            className="group relative w-full h-[clamp(112px,24dvh,230px)] rounded-2xl overflow-hidden compare-checkerboard border glass-divider block cursor-pointer"
          >
            <img
              src={singleResult.url}
              alt={singleResultItem.originalName}
              className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.01]"
            />
            <span className="absolute bottom-2 left-2 liquid-modal rounded-full px-2.5 py-0.5 text-[11px] font-bold text-theme-primary tabular-nums pointer-events-none">
              {mimeToShortLabel(singleResult.mimeType)} •{' '}
              {toPersianDigits(singleResult.width)}×{toPersianDigits(singleResult.height)}
            </span>
          </button>

          {/* Compact metrics summary */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
            <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
              <div className="text-[11px] text-theme-muted leading-tight">حجم اولیه</div>
              <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-0.5 tabular-nums leading-tight">
                {formatFileSize(singleResultItem.originalSize)}
              </div>
            </div>
            <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
              <div className="text-[11px] text-theme-muted leading-tight">حجم نهایی</div>
              <div className="text-xs sm:text-sm font-extrabold text-theme-accent mt-0.5 tabular-nums leading-tight">
                {formatFileSize(singleResult.size)}
              </div>
            </div>
            <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
              <div className="text-[11px] text-theme-muted leading-tight">
                {isLarger ? 'افزایش حجم' : 'صرفه‌جویی'}
              </div>
              <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-0.5 tabular-nums leading-tight">
                {formatFileSize(Math.abs(singleResult.savedBytes))}
              </div>
            </div>
          </div>

          {/* Primary action prioritized above secondary notes */}
          <div className="space-y-2">
            <Button
              variant="confirm"
              size="md"
              fullWidth
              leadingIcon={<Download className="w-4 h-4" />}
              onClick={() => onDownloadItem(singleResultItem)}
            >
              دانلود تصویر
            </Button>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                leadingIcon={<Eye className="w-3.5 h-3.5" />}
                onClick={() => onCompare(singleResultItem.id)}
              >
                مقایسه
              </Button>
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                leadingIcon={<History className="w-3.5 h-3.5" />}
                onClick={onOpenHistory}
              >
                تاریخچه
              </Button>
            </div>
          </div>

          {/* Secondary details below main actions */}
          <div className="space-y-1 pt-0.5">
            {singleResult.strategyNote && (
              <p className="text-[11px] text-theme-secondary leading-5 text-center px-1">
                {singleResult.strategyNote}
              </p>
            )}
            <p className="text-[11px] text-theme-muted text-center">
              این فایل در تاریخچه مرورگر شما نیز ذخیره شده است.
            </p>
          </div>
        </GlassCard>
      ) : (
        <>
          <GlassCard
            surface="accent-stage"
            padding="sm"
            radius="3xl"
            className="p-3 sm:p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-sm font-black text-theme-primary">
                <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                <span>
                  {toPersianDigits(completedItems.length)} تصویر آماده دریافت است
                </span>
              </div>
              <Badge variant={badgeVariant}>{badgeLabel}</Badge>
            </div>

            <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
              <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
                <div className="text-[11px] text-theme-muted leading-tight">حجم اولیه</div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-0.5 tabular-nums leading-tight">
                  {formatFileSize(totals.originalTotal)}
                </div>
              </div>
              <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
                <div className="text-[11px] text-theme-muted leading-tight">حجم نهایی</div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-accent mt-0.5 tabular-nums leading-tight">
                  {formatFileSize(totals.compressedTotal)}
                </div>
              </div>
              <div className="glass-subtle rounded-xl px-2 py-1.5 text-center">
                <div className="text-[11px] text-theme-muted leading-tight">
                  {isLarger ? 'افزایش حجم' : 'صرفه‌جویی'}
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-0.5 tabular-nums leading-tight">
                  {formatFileSize(Math.abs(totals.savedBytes))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <Button
                variant="confirm"
                size="md"
                fullWidth
                loading={isZipping}
                leadingIcon={<Archive className="w-4 h-4" />}
                onClick={onDownloadAll}
              >
                دانلود همه تصاویر (ZIP)
              </Button>
              <Button
                variant="ghost"
                size="sm"
                fullWidth
                leadingIcon={<History className="w-3.5 h-3.5" />}
                onClick={onOpenHistory}
              >
                مشاهده در تاریخچه
              </Button>
            </div>
          </GlassCard>

          <div className="space-y-2">
            {items.map((item) => (
              <ImageQueueItemCard
                key={item.id}
                item={item}
                selected={false}
                onSelect={() => {
                  if (item.result) onCompare(item.id);
                }}
                onCompare={() => onCompare(item.id)}
                onDownload={() => onDownloadItem(item)}
                onRemove={() => onRemoveItem(item.id)}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
