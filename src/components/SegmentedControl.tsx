import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

export interface SegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/**
 * Glass-subtle segmented switcher with active island pill indicator.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'md',
  className,
}: SegmentedControlProps<T>) {
  const count = Math.max(1, options.length);
  const gridClass =
    count === 1
      ? 'grid-cols-1'
      : count === 2
      ? 'grid-cols-2'
      : count === 3
      ? 'grid-cols-3'
      : count === 4
      ? 'grid-cols-2 sm:grid-cols-4'
      : 'grid-cols-2 sm:grid-cols-3';

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn('glass-subtle grid gap-1.5 p-1 rounded-2xl', gridClass, className)}
    >
      {options.map((option) => {
        const isActive = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            aria-pressed={isActive}
            className={cn(
              'press-subtle rounded-xl font-semibold inline-flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer whitespace-nowrap',
              size === 'sm'
                ? 'min-h-[38px] sm:min-h-[40px] px-2.5 text-xs sm:text-[13px]'
                : 'min-h-[44px] px-3 text-sm',
              isActive
                ? 'island-tab-active'
                : 'text-theme-secondary hover:text-theme-primary border border-transparent'
            )}
          >
            {option.icon}
            <span>{option.label}</span>
          </button>
        );
      })}
    </div>
  );
}
