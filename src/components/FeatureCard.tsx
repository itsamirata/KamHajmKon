import { Heart } from 'lucide-react';
import type { CSSProperties, ReactNode } from 'react';
import { cn } from '../utils/cn.ts';
import { IconBadge, type IconBadgeVariant } from './IconBadge.tsx';

export interface FeatureCardProps {
  title: string;
  description: string;
  icon: ReactNode;
  iconVariant?: IconBadgeVariant;
  compact?: boolean;
  favorite?: boolean;
  showFavorite?: boolean;
  onToggleFavorite?: () => void;
  onClick?: () => void;
  animationDelay?: string;
  badge?: ReactNode;
  className?: string;
}

/**
 * Generic app/module launcher card with icon badge and optional favorite toggle.
 * Suitable for dashboards, tool hubs, utilities, or module selectors in any Unither app.
 */
export function FeatureCard({
  title,
  description,
  icon,
  iconVariant = 0,
  compact = false,
  favorite = false,
  showFavorite = false,
  onToggleFavorite,
  onClick,
  animationDelay,
  badge,
  className,
}: FeatureCardProps) {
  const style: CSSProperties | undefined = animationDelay ? { animationDelay } : undefined;

  return (
    <div
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onClick={onClick}
      onKeyDown={
        onClick
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onClick();
              }
            }
          : undefined
      }
      style={style}
      className={cn(
        'glass-panel glass-panel-interactive animate-card-enter group relative rounded-3xl text-right cursor-pointer hover:-translate-y-0.5',
        compact ? 'p-4' : 'p-4 sm:p-5',
        className
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <IconBadge variant={iconVariant} size={compact ? 'sm' : 'md'}>
          {icon}
        </IconBadge>
        {showFavorite && onToggleFavorite ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavorite();
            }}
            aria-label={favorite ? `حذف ${title} از علاقه‌مندی‌ها` : `افزودن ${title} به علاقه‌مندی‌ها`}
            className={cn(
              'press-subtle min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center',
              favorite
                ? 'fav-btn-active'
                : 'text-theme-secondary hover:text-theme-primary hover:bg-black/5 dark:hover:bg-white/10'
            )}
          >
            <Heart
              className={cn(
                'w-4 h-4 transition-transform duration-150',
                favorite && 'fill-current scale-105'
              )}
            />
          </button>
        ) : (
          badge
        )}
      </div>

      <div className={compact ? 'mt-3.5' : 'mt-4'}>
        <h3
          className={cn(
            'font-bold text-theme-primary leading-snug',
            compact ? 'text-sm sm:text-base' : 'text-base sm:text-lg'
          )}
        >
          {title}
        </h3>
        <p className="text-xs text-theme-secondary mt-1 leading-relaxed line-clamp-2">
          {description}
        </p>
      </div>
    </div>
  );
}
