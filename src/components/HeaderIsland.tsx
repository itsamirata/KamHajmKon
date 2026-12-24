import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface HeaderIslandProps {
  /** Primary brand title or current page title */
  title: string;
  /** Optional brand mark displayed when not showing a back button */
  logo?: ReactNode;
  /** Optional click handler for brand area */
  onBrandClick?: () => void;
  /** When provided, displays the RTL back arrow button instead of the logo */
  onBack?: () => void;
  backLabel?: string;
  /** Optional status chip rendered beside the title (e.g. OfflineBadge) */
  status?: ReactNode;
  /** Contextual actions rendered on the opposite end (e.g. ThemeToggle, action button) */
  actions?: ReactNode;
  maxWidthClass?: string;
  className?: string;
}

/**
 * Fixed top floating Liquid Glass header island.
 */
export function HeaderIsland({
  title,
  logo,
  onBrandClick,
  onBack,
  backLabel = 'بازگشت',
  status,
  actions,
  maxWidthClass = 'max-w-6xl',
  className,
}: HeaderIslandProps) {
  return (
    <div className="fixed inset-x-0 top-0 z-40 safe-top-offset px-3 sm:px-6 pointer-events-none">
      <div className={cn(maxWidthClass, 'mx-auto flex items-center gap-2 pointer-events-none')}>
        <header
          className={cn(
            'liquid-island pointer-events-auto flex-1 h-[60px] px-3.5 sm:px-5 flex items-center justify-between gap-3',
            className
          )}
        >
          <div className="relative z-10 flex items-center gap-2.5 min-w-0">
            {onBack ? (
              <>
                <button
                  type="button"
                  onClick={onBack}
                  aria-label={backLabel}
                  className="press-subtle min-w-[40px] min-h-[40px] -mr-1 rounded-full inline-flex items-center justify-center text-theme-primary hover:bg-black/5 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                >
                  <ArrowRight className="w-5 h-5" />
                </button>
                <span className="text-base sm:text-lg font-extrabold text-theme-primary truncate">
                  {title}
                </span>
              </>
            ) : onBrandClick ? (
              <button
                type="button"
                onClick={onBrandClick}
                className="press-subtle flex items-center gap-2.5 whitespace-nowrap shrink-0 rounded-full pr-0.5 pl-2 py-1 cursor-pointer"
              >
                {logo}
                <span className="text-lg font-black tracking-tight text-theme-primary">
                  {title}
                </span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0 pr-0.5 pl-2 py-1">
                {logo}
                <span className="text-lg font-black tracking-tight text-theme-primary">
                  {title}
                </span>
              </div>
            )}
            {status}
          </div>

          {actions && (
            <div className="relative z-10 flex items-center gap-1.5 shrink-0">{actions}</div>
          )}
        </header>
      </div>
    </div>
  );
}
