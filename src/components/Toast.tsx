import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { cn } from '../utils/cn.ts';

export type ToastVariant = 'info' | 'success' | 'warning' | 'error';

export interface ToastItem {
  id: string;
  message: string;
  variant?: ToastVariant;
  /** Marks toast for graceful exit animation before removal */
  exiting?: boolean;
}

export interface ToastProps {
  /** Legacy single-message API (kept backwards compatible) */
  message?: string | null;
  /** Optional variant for legacy single-message API */
  variant?: ToastVariant;
  /** Multi-toast queue rendered as a clean vertical stack inside the viewport */
  items?: ToastItem[];
  /** Optional dismiss callback when a user taps the close button */
  onDismiss?: (id: string) => void;
  /** Render inline for static showcase previews */
  inline?: boolean;
  className?: string;
}

const VARIANT_STYLES: Record<
  ToastVariant,
  {
    ring: string;
    iconWrap: string;
    Icon: typeof Info;
  }
> = {
  info: {
    ring: 'border-[var(--accent-soft-border)]',
    iconWrap: 'bg-[var(--accent-soft-bg)] text-theme-accent',
    Icon: Info,
  },
  success: {
    ring: 'border-emerald-500/35 dark:border-emerald-400/35',
    iconWrap: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    Icon: CheckCircle2,
  },
  warning: {
    ring: 'border-amber-500/40 dark:border-amber-400/35',
    iconWrap: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
    Icon: AlertTriangle,
  },
  error: {
    ring: 'border-rose-500/40 dark:border-rose-400/35',
    iconWrap: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
    Icon: AlertCircle,
  },
};

function ToastPill({
  item,
  onDismiss,
  inline,
  className,
}: {
  item: ToastItem;
  onDismiss?: (id: string) => void;
  inline?: boolean;
  className?: string;
}) {
  const variant = item.variant ?? 'info';
  const { ring, iconWrap, Icon } = VARIANT_STYLES[variant];
  const isAlert = variant === 'error' || variant === 'warning';

  return (
    <div
      role={isAlert ? 'alert' : 'status'}
      aria-live={isAlert ? 'assertive' : 'polite'}
      className={cn(
        'liquid-modal pointer-events-auto relative flex items-center gap-2.5 rounded-2xl px-3.5 py-2.5 border shadow-[0_14px_34px_-12px_rgba(15,23,42,0.28)] dark:shadow-[0_16px_38px_-10px_rgba(0,0,0,0.62)]',
        inline ? 'inline-flex max-w-full' : 'w-full max-w-sm',
        ring,
        !inline && (item.exiting ? 'animate-toast-out' : 'animate-toast-in'),
        className
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 w-6 h-6 rounded-full inline-flex items-center justify-center shrink-0',
          iconWrap
        )}
      >
        <Icon className="w-3.5 h-3.5" />
      </span>

      <span className="relative z-10 flex-1 min-w-0 text-xs font-bold text-theme-primary leading-5 break-words">
        {item.message}
      </span>

      {onDismiss && (
        <button
          type="button"
          onClick={() => onDismiss(item.id)}
          aria-label="بستن پیام"
          className="relative z-10 -ml-1 w-6 h-6 rounded-full inline-flex items-center justify-center text-theme-muted hover:text-theme-primary hover:bg-black/5 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Viewport-fixed Liquid Glass toast notification stack rendered via Portal
 * so it stays visible above Header/content/modals regardless of scroll position.
 */
export function Toast({
  message = null,
  variant = 'info',
  items,
  onDismiss,
  inline = false,
  className,
}: ToastProps) {
  const queue: ToastItem[] =
    items && items.length > 0
      ? items
      : message
      ? [{ id: message, message, variant }]
      : [];

  if (queue.length === 0) return null;

  if (inline) {
    return (
      <ToastPill
        item={queue[0]}
        onDismiss={onDismiss}
        inline
        className={className}
      />
    );
  }

  const stack = (
    <div
      className={cn(
        'fixed inset-x-0 toast-top-offset z-[200] px-3 sm:px-6 pointer-events-none flex flex-col items-center gap-2',
        className
      )}
    >
      {queue.map((item) => (
        <ToastPill key={item.id} item={item} onDismiss={onDismiss} />
      ))}
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(stack, document.body);
  }
  return stack;
}
