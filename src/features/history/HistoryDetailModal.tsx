import { ArrowLeft, Download, Eye, Trash2, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Badge, Button, Modal, Spinner } from '../../index.ts';
import {
  formatFileSize,
  formatSavingsPercent,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { toPersianDigits } from '../../utils/persian.ts';
import { getCompressionLevelLabel } from '../compressor/smartEngine.ts';
import {
  estimateEntryStoredBytes,
  getHistoryEntryBlobs,
  type CompressionHistoryEntry,
} from './historyDb.ts';

export interface HistoryDetailModalProps {
  entry: CompressionHistoryEntry | null;
  onClose: () => void;
  onDownload: (entry: CompressionHistoryEntry) => void;
  onCompare: (entry: CompressionHistoryEntry) => void;
  onDelete: (id: string) => void;
  onBlobMissing?: (id: string) => void;
}

function formatFullPersianDate(ts: number): string {
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return toPersianDigits(new Date(ts).toLocaleString());
  }
}

export function HistoryDetailModal({
  entry,
  onClose,
  onDownload,
  onCompare,
  onDelete,
  onBlobMissing,
}: HistoryDetailModalProps) {
  const titleId = useId();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [verifiedHasCompressed, setVerifiedHasCompressed] = useState(false);
  const [verifiedHasOriginal, setVerifiedHasOriginal] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let createdUrl: string | null = null;

    if (!entry) {
      setPreviewUrl(null);
      setVerifiedHasCompressed(false);
      setVerifiedHasOriginal(false);
      setLoadingBlob(false);
      return;
    }

    setVerifiedHasCompressed(Boolean(entry.hasCompressedBlob));
    setVerifiedHasOriginal(Boolean(entry.hasOriginalBlob));

    if (!entry.hasCompressedBlob && !entry.hasOriginalBlob) {
      setPreviewUrl(null);
      setLoadingBlob(false);
      return;
    }

    setLoadingBlob(true);
    getHistoryEntryBlobs(entry.id)
      .then(({ compressedBlob, originalBlob }) => {
        if (cancelled) return;
        const hasComp = Boolean(compressedBlob);
        const hasOrig = Boolean(originalBlob);
        setVerifiedHasCompressed(hasComp);
        setVerifiedHasOriginal(hasOrig);

        if (compressedBlob) {
          createdUrl = URL.createObjectURL(compressedBlob);
          setPreviewUrl(createdUrl);
        } else if (entry.hasCompressedBlob && onBlobMissing) {
          onBlobMissing(entry.id);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPreviewUrl(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingBlob(false);
      });

    return () => {
      cancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [entry?.id, entry?.hasCompressedBlob, entry?.hasOriginalBlob, onBlobMissing]);

  const isLarger = Boolean(entry && entry.savedBytes < 0);
  const canDownload = verifiedHasCompressed;
  const canCompare = verifiedHasCompressed && verifiedHasOriginal;
  const storedBytes = entry ? estimateEntryStoredBytes(entry) : 0;
  const imgSrc = previewUrl ?? entry?.thumbnailDataUrl ?? null;

  return (
    <Modal
      open={Boolean(entry)}
      onClose={onClose}
      closeOnEscape
      closeOnBackdropClick
      ariaLabelledBy={titleId}
      size="sm"
    >
      {entry && (
        <div className="relative z-10 flex flex-col max-h-[82dvh]">
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b glass-divider shrink-0">
            <h3
              id={titleId}
              className="text-sm font-extrabold text-theme-primary truncate"
              title={entry.originalName}
            >
              {entry.originalName}
            </h3>
            <Button
              variant="icon"
              size="sm"
              aria-label="بستن جزئیات"
              onClick={onClose}
            >
              <X className="w-4 h-4" />
            </Button>
          </div>

          <div className="p-4 overflow-y-auto space-y-3.5">
            {imgSrc && (
              <div
                onClick={canCompare ? () => onCompare(entry) : undefined}
                className={`relative w-full aspect-[16/10] max-h-[210px] rounded-2xl overflow-hidden compare-checkerboard border glass-divider ${
                  canCompare ? 'cursor-pointer' : ''
                }`}
              >
                <img
                  src={imgSrc}
                  alt={entry.originalName}
                  className="w-full h-full object-contain"
                />
                {loadingBlob && (
                  <span className="absolute top-2 right-2 liquid-modal rounded-full p-1.5">
                    <Spinner size="sm" label="در حال بارگذاری تصویر اصلی" />
                  </span>
                )}
                {canCompare && (
                  <span className="absolute bottom-2 left-2 liquid-modal rounded-full px-2.5 py-1 text-[11px] font-bold text-theme-primary inline-flex items-center gap-1">
                    <Eye className="w-3.5 h-3.5 relative z-10" />
                    <span className="relative z-10">مقایسه قبل و بعد</span>
                  </span>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-sm font-extrabold text-theme-primary tabular-nums">
                <span className="text-theme-muted line-through font-semibold text-xs">
                  {formatFileSize(entry.originalSize)}
                </span>
                <ArrowLeft className="w-3.5 h-3.5 text-theme-muted" />
                <span className="text-theme-accent">
                  {formatFileSize(entry.compressedSize)}
                </span>
              </div>
              <Badge
                variant={
                  entry.keptOriginal ? 'neutral' : isLarger ? 'warning' : 'success'
                }
              >
                {entry.keptOriginal
                  ? 'حفظ نسخه اصلی'
                  : formatSavingsPercent(entry.savedPercent)}
              </Badge>
            </div>

            <div className="glass-subtle rounded-2xl p-3 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-theme-muted">فرمت</span>
                <span className="font-bold text-theme-primary">
                  {mimeToShortLabel(entry.originalMime)} ←{' '}
                  {mimeToShortLabel(entry.outputMime)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-theme-muted">ابعاد</span>
                <span className="font-bold text-theme-primary tabular-nums">
                  {toPersianDigits(entry.originalWidth)}×
                  {toPersianDigits(entry.originalHeight)}
                  {(entry.outputWidth !== entry.originalWidth ||
                    entry.outputHeight !== entry.originalHeight) &&
                    ` ← ${toPersianDigits(entry.outputWidth)}×${toPersianDigits(entry.outputHeight)}`}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-theme-muted">میزان فشرده‌سازی</span>
                <span className="font-bold text-theme-primary tabular-nums">
                  {toPersianDigits(entry.compressionLevel)}٪ (
                  {getCompressionLevelLabel(entry.compressionLevel)})
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-theme-muted">زمان ثبت</span>
                <span className="font-semibold text-theme-secondary tabular-nums">
                  {formatFullPersianDate(entry.createdAt)}
                </span>
              </div>
              {storedBytes > 0 && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-theme-muted">حجم ذخیره‌شده در آرشیو</span>
                  <span className="font-semibold text-theme-secondary tabular-nums">
                    {formatFileSize(storedBytes)}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-theme-muted">وضعیت فایل</span>
                <span
                  className={`font-bold ${
                    canDownload
                      ? 'text-emerald-600 dark:text-emerald-300'
                      : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {canDownload
                    ? canCompare
                      ? 'فایل خروجی و اصلی موجود'
                      : 'فایل خروجی موجود'
                    : 'فقط سابقه متنی'}
                </span>
              </div>
            </div>

            {entry.strategyNote && (
              <p className="text-xs text-theme-secondary leading-6 glass-subtle rounded-xl px-3 py-2">
                {entry.strategyNote}
              </p>
            )}

            {!canDownload && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-5 glass-subtle rounded-xl px-3 py-2">
                فایل خروجی این مورد به‌دلیل پر شدن حافظه یا پاک‌سازی مرورگر در دسترس نیست و فقط
                مشخصات و پیش‌نمایش آن باقی مانده است.
              </p>
            )}
          </div>

          <div className="px-4 py-3 border-t glass-divider shrink-0 space-y-2">
            {(canDownload || canCompare) && (
              <div
                className={`grid gap-2 ${
                  canDownload && canCompare ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                {canDownload && (
                  <Button
                    variant="primary"
                    size="sm"
                    leadingIcon={<Download className="w-4 h-4" />}
                    onClick={() => onDownload(entry)}
                  >
                    دانلود تصویر
                  </Button>
                )}
                {canCompare && (
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<Eye className="w-4 h-4" />}
                    onClick={() => onCompare(entry)}
                  >
                    مقایسه
                  </Button>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="soft-danger"
                size="sm"
                leadingIcon={<Trash2 className="w-4 h-4" />}
                onClick={() => onDelete(entry.id)}
              >
                حذف سابقه
              </Button>
              <Button variant="ghost" size="sm" onClick={onClose}>
                بستن
              </Button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
