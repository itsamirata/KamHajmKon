import { useId, type CSSProperties } from 'react';
import { cn } from '../utils/cn.ts';
import { toPersianDigits } from '../utils/persian.ts';

export interface RangeSliderProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  /** Optional custom formatted readout displayed in the pill badge */
  badgeText?: string;
  /** Optional semantic end labels rendered cleanly below the slider track */
  startLabel?: string;
  endLabel?: string;
  disabled?: boolean;
  hint?: string;
  compact?: boolean;
  onChange: (value: number) => void;
  className?: string;
}

/**
 * Unither UI Liquid Glass range slider with palette-synced fill track,
 * accessible Persian numeric readout, and optional directional labels.
 */
export function RangeSlider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = '',
  badgeText,
  startLabel,
  endLabel,
  disabled = false,
  hint,
  compact = false,
  onChange,
  className,
}: RangeSliderProps) {
  const id = useId();
  const safeRange = Math.max(1, max - min);
  const percent = Math.min(100, Math.max(0, ((value - min) / safeRange) * 100));

  return (
    <div className={cn('w-full', className)}>
      <div className={cn('flex items-center justify-between gap-3', compact ? 'mb-0.5' : 'mb-1.5')}>
        <label htmlFor={id} className="text-xs sm:text-sm font-bold text-theme-primary">
          {label}
        </label>
        <span className="accent-soft-badge rounded-full px-2.5 py-0.5 text-[11px] sm:text-xs font-extrabold tabular-nums">
          {badgeText ?? `${toPersianDigits(value)}${unit}`}
        </span>
      </div>

      <div className={compact ? 'py-0.5' : 'py-1.5'}>
        <input
          id={id}
          type="range"
          dir="ltr"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(Number(e.target.value))}
          style={{ '--range-percent': `${percent}%` } as CSSProperties}
          className="unither-range"
        />
      </div>

      {(startLabel || endLabel) && (
        <div
          dir="ltr"
          className={cn(
            'flex items-center justify-between text-[10.5px] sm:text-[11px] font-medium text-theme-muted',
            compact ? 'mt-0' : 'mt-0.5'
          )}
        >
          <span>{startLabel}</span>
          <span>{endLabel}</span>
        </div>
      )}

      {hint && <p className="text-[11px] text-theme-muted leading-5 mt-1">{hint}</p>}
    </div>
  );
}
