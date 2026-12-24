import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export type ButtonVariant =
  | 'primary'
  | 'ghost'
  | 'confirm'
  | 'soft-danger'
  | 'solid-danger'
  | 'icon';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  pill?: boolean;
  leadingIcon?: ReactNode;
  trailingIcon?: ReactNode;
  loading?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'btn-primary font-bold',
  ghost: 'btn-ghost font-semibold',
  confirm: 'btn-confirm font-extrabold',
  'soft-danger': 'btn-soft-danger font-bold',
  'solid-danger': 'btn-solid-danger font-semibold',
  icon: 'press-subtle text-theme-secondary hover:text-theme-primary hover:bg-black/5 dark:hover:bg-white/10',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[40px] px-3.5 text-xs',
  md: 'min-h-[48px] px-5 text-sm',
  lg: 'min-h-[54px] px-6 text-base',
};

const ICON_SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-w-[36px] min-h-[36px]',
  md: 'min-w-[40px] min-h-[40px]',
  lg: 'min-w-[48px] min-h-[48px]',
};

/**
 * Standardized Unither UI button supporting primary, ghost, confirm,
 * soft-danger, solid-danger, and circular icon button styles.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  pill = false,
  leadingIcon,
  trailingIcon,
  loading = false,
  disabled,
  className,
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  const isIcon = variant === 'icon';

  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed',
        VARIANT_CLASSES[variant],
        isIcon ? ICON_SIZE_CLASSES[size] : SIZE_CLASSES[size],
        isIcon || pill ? 'rounded-full' : size === 'sm' ? 'rounded-xl' : 'rounded-2xl',
        fullWidth && !isIcon && 'w-full',
        className
      )}
      {...props}
    >
      {loading ? (
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0"
        />
      ) : (
        leadingIcon
      )}
      {children}
      {!loading && trailingIcon}
    </button>
  );
}
