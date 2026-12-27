import type { ReactNode } from 'react';
import { BottomNavIsland, type NavItem } from '../components/BottomNavIsland.tsx';
import { HeaderIsland } from '../components/HeaderIsland.tsx';
import { Toast, type ToastItem } from '../components/Toast.tsx';
import { cn } from '../utils/cn.ts';

export interface AppShellProps<T extends string = string> {
  /** Brand title or active sub-page title displayed in the top floating HeaderIsland */
  title: string;
  /** Optional brand mark displayed when not in a back-navigated view */
  logo?: ReactNode;
  onBrandClick?: () => void;
  /** When set, switches header to back-button mode */
  onBack?: () => void;
  backLabel?: string;
  /** Optional status chip next to title (e.g. OfflineBadge) */
  headerStatus?: ReactNode;
  /** Contextual header actions (e.g. ThemeToggle, install button, favorite button) */
  headerActions?: ReactNode;
  /** Optional bottom floating Liquid Glass navigation tabs */
  navItems?: Array<NavItem<T>>;
  activeNavId?: T | null;
  onSelectNav?: (id: T) => void;
  navAriaLabel?: string;
  /** Optional single toast notification message rendered cleanly below HeaderIsland */
  toast?: string | null;
  /** Optional multi-toast notification queue rendered fixed in viewport */
  toastItems?: ToastItem[];
  onDismissToast?: (id: string) => void;
  /** Optional overlays (ConfettiBurst, ResultDialog, LoadingOverlay) */
  overlays?: ReactNode;
  /** Max container width class (defaults to max-w-6xl) */
  maxWidthClass?: string;
  mainClassName?: string;
  children: ReactNode;
}

/**
 * Reusable Unither application shell providing the shared Liquid Glass frame:
 * - Fixed radial-mesh Liquid Glass canvas (`.unither-bg`)
 * - Fixed top floating `HeaderIsland`
 * - Safe-area-cleared main workspace
 * - Optional fixed bottom floating `BottomNavIsland`
 * - Viewport-fixed `Toast` notification stack below the header island
 */
export function AppShell<T extends string = string>({
  title,
  logo,
  onBrandClick,
  onBack,
  backLabel,
  headerStatus,
  headerActions,
  navItems,
  activeNavId = null,
  onSelectNav,
  navAriaLabel,
  toast = null,
  toastItems,
  onDismissToast,
  overlays,
  maxWidthClass = 'max-w-6xl',
  mainClassName,
  children,
}: AppShellProps<T>) {
  const hasBottomNav = Boolean(navItems && navItems.length > 0 && onSelectNav);

  return (
    <div className="unither-bg app-viewport-min-h flex flex-col text-theme-primary">
      {overlays}

      <HeaderIsland
        title={title}
        logo={logo}
        onBrandClick={onBrandClick}
        onBack={onBack}
        backLabel={backLabel}
        status={headerStatus}
        actions={headerActions}
        maxWidthClass={maxWidthClass}
      />

      <main
        className={cn(
          'flex-1 w-full mx-auto px-4 sm:px-6 main-top-clearance',
          hasBottomNav ? 'main-bottom-clearance' : 'pb-10',
          maxWidthClass,
          mainClassName
        )}
      >
        {children}
      </main>

      {hasBottomNav && navItems && onSelectNav && (
        <BottomNavIsland
          items={navItems}
          activeId={activeNavId}
          onSelect={onSelectNav}
          ariaLabel={navAriaLabel}
        />
      )}

      <Toast message={toast} items={toastItems} onDismiss={onDismissToast} />
    </div>
  );
}
