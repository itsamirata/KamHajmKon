import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Eye,
  Trash2,
} from 'lucide-react';
import { Badge, Button, GlassCard, Spinner } from '../../index.ts';
import type { ImageQueueItem as ImageQueueItemType } from '../../types/compressor.ts';
import { cn } from '../../utils/cn.ts';
import {
  formatFileSize,
  formatSavingsPercent,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { toPersianDigits } from '../../utils/persian.ts';

export interface ImageQueueItemProps {
  item: ImageQueueItemType;
  selected: boolean;
  onSelect: () => void;
  onCompare: () => void;
  onDownload: () => void;
  onRemove: () => void;
}

export function ImageQueueItemCard({
  item,
  selected,
  onSelect,
  onCompare,
  onDownload,
  onRemove,
}: ImageQueueItemProps) {
  const result = item.result;
  const isLarger = Boolean(result && result.savedBytes < 0);

  return (
    <GlassCard
      padding="sm"
      radius="2xl"
      className={cn(
        'transition-all duration-200 cursor-pointer',
        selected && 'unither-item-active'
      )}
      onClick={onSelect}
    >
      <div className="flex items-start gap-3">
        {/* Thumbnail */}
        <div className="relative w-18 h-18 sm:w-20 sm:h-20 rounded-xl overflow-hidden shrink-0 compare-checkerboard border glass-divider">
          <img
            src={result?.url ?? item.originalUrl}
            alt={item.originalName}
            className="w-full h-full object-cover"
            loading="lazy"
          />
          {item.status === 'processing' && (
            <div className="absolute inset-0 overlay-backdrop flex items-center justify-center">
              <Spinner size="sm" label="در حال فشرده‌سازی" />
            </div>
          )}
        </div>

        {/* Metadata */}
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div
                className="text-sm font-bold text-theme-primary truncate"
                title={item.originalName}
              >
                {item.originalName}
              </div>
              <div className="text-[11px] text-theme-muted mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                <span>{mimeToShortLabel(item.originalMime)}</span>
                <span>•</span>
                <span>
                  {toPersianDigits(item.originalWidth)}×{toPersianDigits(item.originalHeight)}
                </span>
                {result &&
                  (result.width !== item.originalWidth ||
                    result.height !== item.originalHeight) && (
                    <>
                      <ArrowLeft className="w-3 h-3 inline text-theme-accent" />
                      <span className="text-theme-accent font-semibold">
                        {toPersianDigits(result.width)}×{toPersianDigits(result.height)}
                      </span>
                    </>
                  )}
              </div>
            </div>

            <Button
              variant="icon"
              size="sm"
              aria-label={`حذف ${item.originalName}`}
              onClick={(e) => {
                e.stopPropagation();
                onRemove();
              }}
              className="text-theme-muted hover:text-rose-500 -mt-1 -ml-1"
            >
              <Trash2 className="w-4 h-4" />
            </Button>
          </div>

          {/* Status & Size Metrics */}
          <div className="mt-2.5 flex items-center justify-between gap-2 flex-wrap">
            {item.status === 'error' ? (
              <Badge variant="danger" icon={<AlertTriangle className="w-3 h-3" />}>
                {item.error ?? 'خطا در پردازش'}
              </Badge>
            ) : item.status === 'processing' || item.status === 'pending' ? (
              <div className="text-xs text-theme-secondary flex items-center gap-2 tabular-nums">
                <span>{formatFileSize(item.originalSize)}</span>
                <span className="text-theme-muted">• در حال فشرده‌سازی...</span>
              </div>
            ) : result ? (
              <div className="flex items-center gap-2 flex-wrap tabular-nums">
                <span className="text-xs text-theme-muted line-through">
                  {formatFileSize(item.originalSize)}
                </span>
                <ArrowLeft className="w-3 h-3 text-theme-muted" />
                <span className="text-xs font-extrabold text-theme-primary">
                  {formatFileSize(result.size)}
                </span>
                <Badge variant={result.keptOriginal ? 'neutral' : isLarger ? 'warning' : 'success'}>
                  {result.keptOriginal ? 'حفظ نسخه اصلی' : formatSavingsPercent(result.savedPercent)}
                </Badge>
              </div>
            ) : null}
          </div>

          {/* Actions */}
          {result && item.status === 'done' && (
            <div className="mt-3 flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                leadingIcon={<Eye className="w-3.5 h-3.5" />}
                onClick={(e) => {
                  e.stopPropagation();
                  onCompare();
                }}
              >
                مقایسه
              </Button>
              <Button
                variant="primary"
                size="sm"
                leadingIcon={<Download className="w-3.5 h-3.5" />}
                onClick={(e) => {
                  e.stopPropagation();
                  onDownload();
                }}
              >
                دانلود
              </Button>
            </div>
          )}
        </div>
      </div>
    </GlassCard>
  );
}
