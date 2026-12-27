import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface SectionProps {
  title?: string;
  action?: ReactNode;
  ariaLabel?: string;
  className?: string;
  children: ReactNode;
}

/**
 * Section wrapper with optional title and trailing action.
 */
export function Section({ title, action, ariaLabel, className, children }: SectionProps) {
  return (
    <section aria-label={ariaLabel ?? title} className={className}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-3">
          {title ? (
            <h2 className="text-sm font-bold text-theme-secondary">{title}</h2>
          ) : (
            <span />
          )}
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}
