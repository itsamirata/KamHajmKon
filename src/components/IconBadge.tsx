import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export type IconBadgeVariant = 0 | 1 | 2 | 3;
export type IconBadgeSize = 'sm' | 'md' | 'lg';

export interface IconBadgeProps extends HTMLAttributes<HTMLDivElement> {
  variant?: IconBadgeVariant;
  size?: IconBadgeSize;
  children: ReactNode;
}

const SIZE_CLASSES: Record<IconBadgeSize, string> = {
  sm: 'w-11 h-11 rounded-2xl',
  md: 'w-12 h-12 sm:w-13 sm:h-13 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl',
};

/**
 * Gradient rounded icon container supporting four palette-synced variants.
 */
export function IconBadge({
  variant = 0,
  size = 'md',
  className,
  children,
  ...props
}: IconBadgeProps) {
  return (
    <div
      data-variant={variant}
      className={cn(
        'unither-icon-badge inline-flex items-center justify-center text-white shrink-0',
        SIZE_CLASSES[size],
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
