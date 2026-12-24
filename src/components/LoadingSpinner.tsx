import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface SpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  label?: string;
}

const SPINNER_SIZES = {
  sm: 'w-4 h-4 border-2',
  md: 'w-7 h-7 border-[2.5px]',
  lg: 'w-10 h-10 border-[3px]',
};

export function Spinner({ size = 'md', className, label = 'در حال بارگذاری...' }: SpinnerProps) {
  return (
    <span
      role="status"
      aria-label={label}
      className={cn(
        'inline-block rounded-full border-current border-t-transparent animate-spin text-theme-accent shrink-0',
        SPINNER_SIZES[size],
        className
      )}
    />
  );
}

export interface LoadingOverlayProps {
  open: boolean;
  title: string;
  message?: string;
  logo?: ReactNode;
}

/**
 * Centered Liquid Glass full-screen loading modal.
 */
export function LoadingOverlay({
  open,
  title,
  message = 'در حال آماده‌سازی...',
  logo,
}: LoadingOverlayProps) {
  if (!open) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[120] overlay-backdrop flex items-center justify-center p-6 animate-backdrop-in"
    >
      <div className="liquid-modal w-full max-w-xs p-6 flex flex-col items-center text-center gap-3 animate-modal-in">
        {logo && <div className="relative z-10">{logo}</div>}
        <div className="relative z-10 text-base font-extrabold text-theme-primary">{title}</div>
        <div className="relative z-10 flex items-center gap-2 text-xs text-theme-secondary">
          <Spinner size="sm" />
          <span>{message}</span>
        </div>
      </div>
    </div>
  );
}

export interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return <div aria-hidden="true" className={cn('unither-skeleton rounded-xl', className)} />;
}
