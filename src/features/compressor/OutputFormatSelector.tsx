import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { OutputFormatOption, OutputImageMime } from '../../types/compressor.ts';
import { cn } from '../../utils/cn.ts';
import { mimeToShortLabel } from '../../utils/fileSize.ts';
import { FormatPickerModal } from './FormatPickerModal.tsx';

export interface OutputFormatSelectorProps {
  value: OutputFormatOption;
  onChange: (next: OutputFormatOption) => void;
  label?: string;
  /** Compact mode keeps helper text inline to preserve above-the-fold CTA space */
  compact?: boolean;
  /** Whether current selected images include non-JPEG files that may contain transparency */
  hasPotentialAlphaImages?: boolean;
  /** Optional external control when parent coordinates BackButton stack */
  modalOpen?: boolean;
  onModalOpenChange?: (open: boolean) => void;
}

function getFormatHint(value: OutputFormatOption): string {
  if (value === 'auto') {
    return 'انتخاب هوشمند JPEG یا PNG بر اساس نوع و شفافیت تصویر.';
  }
  if (value === 'original') {
    return 'فرمت اصلی تصویر حفظ شود و خروجی با همان فرمت تولید شود.';
  }
  return `خروجی در فرمت انتخابی ${mimeToShortLabel(value)} تولید می‌شود.`;
}

function getCompactFormatHint(value: OutputFormatOption): string {
  if (value === 'auto') return 'هوشمند: JPEG یا PNG';
  if (value === 'original') return 'حفظ فرمت ورودی';
  return `خروجی: ${mimeToShortLabel(value)}`;
}

export function OutputFormatSelector({
  value,
  onChange,
  label = 'فرمت خروجی',
  compact = false,
  hasPotentialAlphaImages = false,
  modalOpen,
  onModalOpenChange,
}: OutputFormatSelectorProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = modalOpen ?? internalOpen;
  const setOpen = (next: boolean) => {
    if (onModalOpenChange) {
      onModalOpenChange(next);
    } else {
      setInternalOpen(next);
    }
  };

  const isExplicitFormat = value !== 'auto' && value !== 'original';
  const explicitMime: OutputImageMime | null = isExplicitFormat ? value : null;

  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-semibold text-theme-secondary">{label}</span>
        {compact && (
          <span className="text-[11px] text-theme-muted">
            {getCompactFormatHint(value)}
          </span>
        )}
      </div>

      {/* 3-slot Unither segmented control — fits comfortably on 1 row on mobile & desktop */}
      <div
        role="group"
        aria-label={label}
        className="glass-subtle grid grid-cols-3 gap-1 p-1 rounded-2xl"
      >
        <button
          type="button"
          aria-pressed={value === 'auto'}
          onClick={() => onChange('auto')}
          className={cn(
            'press-subtle min-h-[38px] sm:min-h-[40px] rounded-xl px-1.5 sm:px-2.5 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center transition-all duration-200 cursor-pointer whitespace-nowrap',
            value === 'auto'
              ? 'island-tab-active'
              : 'text-theme-secondary hover:text-theme-primary border border-transparent'
          )}
        >
          هوشمند
        </button>

        <button
          type="button"
          aria-pressed={value === 'original'}
          onClick={() => onChange('original')}
          className={cn(
            'press-subtle min-h-[38px] sm:min-h-[40px] rounded-xl px-1.5 sm:px-2.5 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center transition-all duration-200 cursor-pointer whitespace-nowrap',
            value === 'original'
              ? 'island-tab-active'
              : 'text-theme-secondary hover:text-theme-primary border border-transparent'
          )}
        >
          فرمت اصلی
        </button>

        <button
          type="button"
          aria-pressed={isExplicitFormat}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={cn(
            'press-subtle min-h-[38px] sm:min-h-[40px] rounded-xl px-1.5 sm:px-2.5 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1 transition-all duration-200 cursor-pointer whitespace-nowrap',
            isExplicitFormat
              ? 'island-tab-active'
              : 'text-theme-secondary hover:text-theme-primary border border-transparent'
          )}
        >
          <span>
            {isExplicitFormat ? (
              mimeToShortLabel(value)
            ) : (
              <>
                <span className="hidden sm:inline">فرمت‌های بیشتر</span>
                <span className="sm:hidden">بیشتر</span>
              </>
            )}
          </span>
          <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
        </button>
      </div>

      {!compact && (
        <p className="text-xs text-theme-muted leading-5 pt-0.5">
          {getFormatHint(value)}
        </p>
      )}

      <FormatPickerModal
        open={isOpen}
        selectedFormat={explicitMime}
        hasPotentialAlphaImages={hasPotentialAlphaImages}
        onClose={() => setOpen(false)}
        onConfirm={(chosen) => {
          onChange(chosen);
          setOpen(false);
        }}
      />
    </div>
  );
}
