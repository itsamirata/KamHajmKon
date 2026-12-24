import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export type BadgeVariant = 'accent' | 'neutral' | 'warning' | 'success' | 'danger';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  pill?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  accent: 'accent-soft-badge',
  neutral: 'glass-subtle text-theme-secondary',
  warning: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30',
  success: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30',
  danger: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/30',
};

/**
 * Compact status and label badge component.
 */
export function Badge({
  variant = 'accent',
  pill = true,
  icon,
  className,
  children,
  ...props
}: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap shrink-0',
        pill ? 'rounded-full' : 'rounded-xl',
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      {icon}
      <span>{children}</span>
    </span>
  );
}
