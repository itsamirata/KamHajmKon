import { AlertTriangle, Check, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { Button, Modal, Spinner } from '../../index.ts';
import type { OutputImageMime } from '../../types/compressor.ts';
import { cn } from '../../utils/cn.ts';
import {
  detectEncoderCapabilities,
  getSupportedExplicitFormats,
  type ExplicitFormatDescriptor,
} from './imageCompressor.ts';

export interface FormatPickerModalProps {
  open: boolean;
  /** Currently confirmed explicit format (or null if user is on auto/original) */
  selectedFormat: OutputImageMime | null;
  /** Whether current selected queue includes PNG/WebP/AVIF images that may have transparency */
  hasPotentialAlphaImages?: boolean;
  onConfirm: (format: OutputImageMime) => void;
  onClose: () => void;
}

/**
 * Unither Liquid Glass modal listing only output formats genuinely verified
 * to produce valid encoded files in the current browser/WebView.
 */
export function FormatPickerModal({
  open,
  selectedFormat,
  hasPotentialAlphaImages = false,
  onConfirm,
  onClose,
}: FormatPickerModalProps) {
  const titleId = useId();
  const [loading, setLoading] = useState(false);
  const [formats, setFormats] = useState<ExplicitFormatDescriptor[]>([]);
  const [draft, setDraft] = useState<OutputImageMime | null>(selectedFormat);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    setLoading(true);
    void detectEncoderCapabilities()
      .then((capabilities) => {
        if (cancelled) return;
        const supported = getSupportedExplicitFormats(capabilities);
        setFormats(supported);
        const stillValid =
          selectedFormat !== null && supported.some((f) => f.mime === selectedFormat);
        setDraft(stillValid ? selectedFormat : supported[0]?.mime ?? null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, selectedFormat]);

  const draftDescriptor = formats.find((f) => f.mime === draft) ?? null;
  const showJpegAlphaWarning =
    hasPotentialAlphaImages && draftDescriptor?.mime === 'image/jpeg';

  return (
    <Modal
      open={open}
      onClose={onClose}
      closeOnEscape
      closeOnBackdropClick
      ariaLabelledBy={titleId}
      size="sm"
    >
      <div className="relative z-10 flex flex-col max-h-[82dvh]">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b glass-divider shrink-0">
          <div className="min-w-0">
            <h3
              id={titleId}
              className="text-sm sm:text-base font-extrabold text-theme-primary"
            >
              انتخاب فرمت خروجی
            </h3>
            <p className="text-[11px] text-theme-muted mt-0.5">
              فقط فرمت‌های قابل تولید در مرورگر شما نمایش داده می‌شوند.
            </p>
          </div>
          <Button
            variant="icon"
            size="sm"
            aria-label="بستن"
            onClick={onClose}
          >
            <X className="w-4.5 h-4.5" />
          </Button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 overflow-y-auto space-y-2.5">
          {loading ? (
            <div className="flex flex-col items-center justify-center gap-2.5 py-8">
              <Spinner size="sm" label="در حال بررسی فرمت‌های پشتیبان" />
              <span className="text-xs text-theme-secondary">
                در حال بررسی پشتیبانی واقعی مرورگر...
              </span>
            </div>
          ) : formats.length === 0 ? (
            <div className="glass-subtle rounded-2xl p-4 text-center space-y-1.5">
              <p className="text-sm font-bold text-theme-primary">
                فرمت اضافه‌ای در دسترس نیست
              </p>
              <p className="text-xs text-theme-secondary leading-5">
                موتور تبدیل مرورگر فعلی خروجی معتبری برای فرمت‌های اضافی ارائه نمی‌کند. از حالت
                «هوشمند» یا «فرمت اصلی» استفاده کنید.
              </p>
            </div>
          ) : (
            <div className="space-y-2" role="radiogroup" aria-label="فرمت‌های خروجی قابل پشتیبانی">
              {formats.map((item) => {
                const isSelected = draft === item.mime;
                return (
                  <button
                    key={item.mime}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setDraft(item.mime)}
                    className={cn(
                      'press-subtle w-full rounded-2xl px-3.5 py-3 text-right transition-all cursor-pointer border',
                      isSelected
                        ? 'unither-item-active scale-100'
                        : 'glass-subtle hover:border-[var(--panel-border-hover)]'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-sm font-black text-theme-primary leading-snug">
                          {item.label}
                        </div>
                        <p className="text-[11px] sm:text-xs text-theme-secondary leading-5">
                          {item.description}
                        </p>
                      </div>

                      <span
                        aria-hidden="true"
                        className={cn(
                          'w-5 h-5 rounded-full shrink-0 mt-0.5 inline-flex items-center justify-center border transition-colors',
                          isSelected
                            ? 'bg-[var(--accent-1)] border-[var(--accent-1)] text-white'
                            : 'border-[var(--divider-color)] bg-transparent'
                        )}
                      >
                        {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {showJpegAlphaWarning && (
            <div className="rounded-2xl p-3 bg-amber-500/12 border border-amber-500/30 flex items-start gap-2 text-[11px] sm:text-xs text-amber-800 dark:text-amber-200 leading-5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
              <span>
                فرمت JPEG از شفافیت پشتیبانی نمی‌کند. در صورت وجود شفافیت در تصویر، تبدیل برای
                جلوگیری از حذف ناخواسته آن متوقف خواهد شد.
              </span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 sm:px-5 py-3 border-t glass-divider shrink-0">
          <Button variant="ghost" size="sm" onClick={onClose}>
            انصراف
          </Button>
          <Button
            variant="primary"
            size="sm"
            disabled={loading || draft === null}
            onClick={() => {
              if (draft !== null) onConfirm(draft);
            }}
          >
            تأیید
          </Button>
        </div>
      </div>
    </Modal>
  );
}
