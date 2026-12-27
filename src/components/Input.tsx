import { ChevronDown, Minus, Plus } from 'lucide-react';
import {
  forwardRef,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../utils/cn.ts';
import { toPersianDigits } from '../utils/persian.ts';

export interface GlassInputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: string;
  error?: string;
}

export const GlassInput = forwardRef<HTMLInputElement, GlassInputProps>(
  ({ label, hint, error, id, className, ...props }, ref) => (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-theme-secondary mb-2"
        >
          {label}
        </label>
      )}
      <input
        ref={ref}
        id={id}
        className={cn(
          'glass-input w-full min-h-[48px] rounded-2xl px-4 text-sm font-medium',
          error && 'border-rose-500/60 focus:border-rose-500',
          className
        )}
        {...props}
      />
      {error ? (
        <p className="text-xs text-rose-500 mt-1.5">{error}</p>
      ) : (
        hint && <p className="text-xs text-theme-muted mt-1.5">{hint}</p>
      )}
    </div>
  )
);
GlassInput.displayName = 'GlassInput';

export interface GlassTextareaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  meta?: string;
  hint?: string;
}

export const GlassTextarea = forwardRef<HTMLTextAreaElement, GlassTextareaProps>(
  ({ label, meta, hint, id, className, rows = 4, ...props }, ref) => (
    <div className="w-full">
      {(label || meta) && (
        <div className="flex items-center justify-between mb-2">
          {label ? (
            <label htmlFor={id} className="text-sm font-bold text-theme-primary">
              {label}
            </label>
          ) : (
            <span />
          )}
          {meta && <span className="text-xs text-theme-secondary tabular-nums">{meta}</span>}
        </div>
      )}
      <textarea
        ref={ref}
        id={id}
        rows={rows}
        className={cn(
          'glass-input w-full rounded-2xl p-4 text-sm leading-7 resize-none',
          className
        )}
        {...props}
      />
      {hint && <p className="text-xs text-theme-muted mt-1.5">{hint}</p>}
    </div>
  )
);
GlassTextarea.displayName = 'GlassTextarea';

export interface GlassSelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface GlassSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: GlassSelectOption[];
}

export function GlassSelect({
  label,
  options,
  id,
  className,
  ...props
}: GlassSelectProps) {
  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={id}
          className="block text-xs font-medium text-theme-secondary mb-2"
        >
          {label}
        </label>
      )}
      <div className="relative">
        <select
          id={id}
          className={cn(
            'glass-input w-full min-h-[48px] rounded-2xl pr-4 pl-10 text-sm font-medium appearance-none cursor-pointer',
            className
          )}
          {...props}
        >
          {options.map((option) => (
            <option
              key={option.value}
              value={option.value}
              disabled={option.disabled}
              className="bg-slate-900 text-slate-100"
            >
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="w-4 h-4 text-theme-muted pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2"
        />
      </div>
    </div>
  );
}

export interface GlassNumberStepperProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  persianDigits?: boolean;
  onChange: (value: number) => void;
  className?: string;
}

/**
 * Glass numeric stepper control with Persian/ASCII digit support.
 */
export function GlassNumberStepper({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  persianDigits = true,
  onChange,
  className,
}: GlassNumberStepperProps) {
  const canDecrease = value - step >= min;
  const canIncrease = value + step <= max;

  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <span className="text-sm font-medium text-theme-primary">{label}</span>
      <div className="glass-subtle flex items-center gap-2 rounded-2xl p-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - step))}
          disabled={!canDecrease}
          aria-label={`کاهش ${label}`}
          className="btn-ghost min-h-[42px] min-w-[42px] rounded-xl inline-flex items-center justify-center cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="min-w-[36px] text-center text-lg font-bold text-theme-primary tabular-nums">
          {persianDigits ? toPersianDigits(value) : value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + step))}
          disabled={!canIncrease}
          aria-label={`افزایش ${label}`}
          className="btn-ghost min-h-[42px] min-w-[42px] rounded-xl inline-flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
