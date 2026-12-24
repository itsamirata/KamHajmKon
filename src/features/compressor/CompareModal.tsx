import {
  ArrowLeftRight,
  Columns2,
  Download,
  MoveHorizontal,
  X,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { setEitaaVerticalSwipes } from '../../eitaa/index.ts';
import {
  Badge,
  Button,
  Modal,
  SegmentedControl,
} from '../../index.ts';
import type { ImageQueueItem } from '../../types/compressor.ts';
import {
  formatFileSize,
  formatSavingsPercent,
  mimeToShortLabel,
} from '../../utils/fileSize.ts';
import { toPersianDigits } from '../../utils/persian.ts';

export interface CompareModalProps {
  item: ImageQueueItem | null;
  onClose: () => void;
  onDownload: (item: ImageQueueItem) => void;
}

type CompareMode = 'slider' | 'side-by-side';

export function CompareModal({ item, onClose, onDownload }: CompareModalProps) {
  const titleId = useId();
  const [mode, setMode] = useState<CompareMode>('slider');
  const [splitPercent, setSplitPercent] = useState(50);
  const draggingRef = useRef(false);
  const stageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSplitPercent(50);
    setMode('slider');
    return () => {
      if (draggingRef.current) {
        draggingRef.current = false;
        setEitaaVerticalSwipes(true);
      }
    };
  }, [item?.id]);

  const updateFromClientX = useCallback((clientX: number) => {
    const el = stageRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPercent(Math.min(100, Math.max(0, pct)));
  }, []);

  const handlePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setEitaaVerticalSwipes(false);
    updateFromClientX(e.clientX);
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    updateFromClientX(e.clientX);
  };

  const endDrag = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setEitaaVerticalSwipes(true);
  };

  const result = item?.result;
  const isLarger = Boolean(result && result.savedBytes < 0);

  return (
    <Modal
      open={Boolean(item && result)}
      onClose={onClose}
      closeOnEscape
      closeOnBackdropClick
      ariaLabelledBy={titleId}
      size="lg"
    >
      {item && result && (
        <div className="relative z-10 flex flex-col max-h-[82dvh]">
          {/* Header */}
          <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b glass-divider shrink-0">
            <div className="min-w-0">
              <h3
                id={titleId}
                className="text-sm sm:text-base font-extrabold text-theme-primary truncate"
              >
                {item.originalName}
              </h3>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <Badge variant={isLarger ? 'warning' : 'success'}>
                  {formatSavingsPercent(result.savedPercent)}
                </Badge>
                <span className="text-[11px] text-theme-muted tabular-nums">
                  {formatFileSize(item.originalSize)} ← {formatFileSize(result.size)}
                </span>
              </div>
            </div>

            <Button
              variant="icon"
              size="sm"
              aria-label="بستن مقایسه"
              onClick={onClose}
            >
              <X className="w-5 h-5" />
            </Button>
          </div>

          {/* Body */}
          <div className="p-4 sm:p-5 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <SegmentedControl<CompareMode>
                ariaLabel="حالت مقایسه"
                size="sm"
                value={mode}
                onChange={setMode}
                className="w-full sm:w-auto sm:min-w-[240px]"
                options={[
                  {
                    value: 'slider',
                    label: 'کشویی',
                    icon: <ArrowLeftRight className="w-3.5 h-3.5" />,
                  },
                  {
                    value: 'side-by-side',
                    label: 'کنار هم',
                    icon: <Columns2 className="w-3.5 h-3.5" />,
                  },
                ]}
              />

              <div className="text-[11px] text-theme-muted tabular-nums">
                {mimeToShortLabel(item.originalMime)} → {mimeToShortLabel(result.mimeType)} •{' '}
                {toPersianDigits(result.width)}×{toPersianDigits(result.height)}
              </div>
            </div>

            {mode === 'slider' ? (
              <div
                ref={stageRef}
                dir="ltr"
                role="slider"
                tabIndex={0}
                aria-label="اسلایدر مقایسه تصویر اصلی و کم‌حجم‌شده"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(splitPercent)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(0, p - 4));
                  if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(100, p + 4));
                }}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                className="relative w-full aspect-[4/3] max-h-[48dvh] rounded-2xl overflow-hidden compare-checkerboard border glass-divider select-none touch-none cursor-ew-resize"
              >
                {/* Compressed image (full background / right side) */}
                <img
                  src={result.url}
                  alt="تصویر کم‌حجم‌شده"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />

                {/* Original image (clipped left side) */}
                <img
                  src={item.originalUrl}
                  alt="تصویر اصلی"
                  draggable={false}
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                />

                {/* Corner labels */}
                <span className="absolute top-3 left-3 liquid-modal rounded-full px-2.5 py-1 text-[11px] font-bold text-theme-primary pointer-events-none">
                  اصلی • {formatFileSize(item.originalSize)}
                </span>
                <span className="absolute top-3 right-3 accent-soft-badge rounded-full px-2.5 py-1 text-[11px] font-bold pointer-events-none">
                  کم‌حجم • {formatFileSize(result.size)}
                </span>

                {/* Vertical divider & handle */}
                <div
                  style={{ left: `${splitPercent}%` }}
                  className="absolute inset-y-0 -translate-x-1/2 flex items-center justify-center pointer-events-none"
                >
                  <div className="w-[2px] h-full bg-white shadow-[0_0_8px_rgba(0,0,0,0.5)]" />
                  <div className="absolute w-10 h-10 rounded-full liquid-modal flex items-center justify-center text-theme-primary shadow-lg">
                    <MoveHorizontal className="w-4 h-4 relative z-10" />
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-theme-primary">اصلی</span>
                    <span className="text-theme-muted tabular-nums">
                      {formatFileSize(item.originalSize)} •{' '}
                      {toPersianDigits(item.originalWidth)}×{toPersianDigits(item.originalHeight)}
                    </span>
                  </div>
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden compare-checkerboard border glass-divider">
                    <img
                      src={item.originalUrl}
                      alt="تصویر اصلی"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-theme-accent">کم‌حجم‌شده</span>
                    <span className="text-theme-muted tabular-nums">
                      {formatFileSize(result.size)} •{' '}
                      {toPersianDigits(result.width)}×{toPersianDigits(result.height)}
                    </span>
                  </div>
                  <div className="aspect-[4/3] rounded-2xl overflow-hidden compare-checkerboard border glass-divider">
                    <img
                      src={result.url}
                      alt="تصویر کم‌حجم‌شده"
                      className="w-full h-full object-contain"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Metrics summary */}
            <div className="grid grid-cols-3 gap-2.5">
              <div className="glass-subtle rounded-2xl p-3 text-center">
                <div className="text-[11px] text-theme-muted">حجم اولیه</div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-1 tabular-nums">
                  {formatFileSize(item.originalSize)}
                </div>
              </div>
              <div className="glass-subtle rounded-2xl p-3 text-center">
                <div className="text-[11px] text-theme-muted">حجم نهایی</div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-accent mt-1 tabular-nums">
                  {formatFileSize(result.size)}
                </div>
              </div>
              <div className="glass-subtle rounded-2xl p-3 text-center">
                <div className="text-[11px] text-theme-muted">
                  {isLarger ? 'افزایش حجم' : 'صرفه‌جویی'}
                </div>
                <div className="text-xs sm:text-sm font-extrabold text-theme-primary mt-1 tabular-nums">
                  {formatFileSize(Math.abs(result.savedBytes))}
                </div>
              </div>
            </div>

            {result.keptOriginal ? (
              <div className="rounded-2xl p-3 glass-subtle text-xs text-theme-secondary leading-6">
                {result.strategyNote ??
                  'فایل اصلی از قبل بهینه است؛ برای جلوگیری از افزایش حجم، نسخه اصلی حفظ شد.'}
              </div>
            ) : isLarger ? (
              <div className="rounded-2xl p-3 bg-amber-500/12 border border-amber-500/25 text-xs text-amber-700 dark:text-amber-200 leading-6">
                خروجی جدید از فایل اصلی بزرگ‌تر شده است. پیشنهاد می‌شود «میزان فشرده‌سازی» را بیشتر
                کنید یا فرمت خروجی را روی <strong>هوشمند</strong> بگذارید.
              </div>
            ) : result.strategyNote ? (
              <div className="rounded-2xl p-3 glass-subtle text-xs text-theme-muted leading-6">
                {result.strategyNote}
              </div>
            ) : null}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3.5 border-t glass-divider shrink-0">
            <Button variant="ghost" onClick={onClose}>
              بستن
            </Button>
            <Button
              variant="primary"
              leadingIcon={<Download className="w-4 h-4" />}
              onClick={() => onDownload(item)}
            >
              دانلود تصویر
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
}
