import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Centered glass panel empty state placeholder.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: EmptyStateProps) {
  return (
    <div
      className={cn(
        'max-w-md mx-auto glass-panel rounded-3xl p-8 text-center animate-view-enter',
        className
      )}
    >
      <div className="accent-soft-badge w-16 h-16 rounded-2xl inline-flex items-center justify-center mb-4">
        {icon}
      </div>
      <h2 className="text-lg font-bold text-theme-primary">{title}</h2>
      <p className="text-sm text-theme-secondary leading-7 mt-2">{description}</p>
      {action && <div className="mt-6 flex justify-center">{action}</div>}
    </div>
  );
}
