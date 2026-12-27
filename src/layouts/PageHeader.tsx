import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  className?: string;
}

/**
 * Standard view heading with optional subtitle and trailing action slot.
 */
export function PageHeader({ title, subtitle, action, className }: PageHeaderProps) {
  return (
    <div className={cn('flex items-center justify-between gap-3', className)}>
      <div className="min-w-0">
        <h1 className="text-xl sm:text-2xl font-black text-theme-primary">{title}</h1>
        {subtitle && (
          <p className="text-xs text-theme-secondary mt-1 tabular-nums leading-5">{subtitle}</p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
