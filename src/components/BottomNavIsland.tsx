import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface NavItem<T extends string = string> {
  id: T;
  label: string;
  icon: ReactNode;
  activeIcon?: ReactNode;
}

export interface BottomNavIslandProps<T extends string = string> {
  items: Array<NavItem<T>>;
  activeId: T | null;
  onSelect: (id: T) => void;
  ariaLabel?: string;
  /** Set to false to render inline inside showcase/preview containers instead of fixed */
  fixed?: boolean;
  className?: string;
}

/**
 * Floating Liquid Glass bottom tab navigation island.
 */
export function BottomNavIsland<T extends string = string>({
  items,
  activeId,
  onSelect,
  ariaLabel = 'ناوبری تب‌ها',
  fixed = true,
  className,
}: BottomNavIslandProps<T>) {
  const nav = (
    <nav
      aria-label={ariaLabel}
      className={cn(
        'liquid-island pointer-events-auto w-full max-w-lg h-[62px] p-1 sm:p-1.5 grid items-center gap-1',
        className
      )}
      style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((item) => {
        const isActive = activeId === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelect(item.id)}
            aria-current={isActive ? 'page' : undefined}
            className={cn(
              'relative z-10 h-full rounded-[19px] px-0.5 flex flex-col items-center justify-center gap-1 transition-all duration-200 cursor-pointer',
              isActive
                ? 'island-tab-active'
                : 'text-theme-secondary hover:text-theme-primary hover:bg-black/[0.04] dark:hover:bg-white/[0.06] border border-transparent'
            )}
          >
            <span
              className={cn(
                'inline-flex items-center justify-center transition-transform duration-200 [&_svg]:w-[18px] [&_svg]:h-[18px]',
                isActive && 'scale-105'
              )}
            >
              {isActive && item.activeIcon ? item.activeIcon : item.icon}
            </span>
            <span className="text-[10px] sm:text-[11px] font-bold leading-none whitespace-nowrap">
              {item.label}
            </span>
          </button>
        );
      })}
    </nav>
  );

  if (!fixed) return nav;

  return (
    <div className="fixed inset-x-0 safe-bottom-offset z-40 px-3 sm:px-6 pointer-events-none flex justify-center">
      {nav}
    </div>
  );
}
