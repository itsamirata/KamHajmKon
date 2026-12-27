import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export type GlassSurfaceVariant =
  | 'panel'
  | 'subtle'
  | 'accent-stage'
  | 'accent-tile'
  | 'island'
  | 'modal'
  | 'tinted-0'
  | 'tinted-1'
  | 'tinted-2'
  | 'tinted-3';

export interface GlassCardProps extends HTMLAttributes<HTMLDivElement> {
  surface?: GlassSurfaceVariant;
  interactive?: boolean;
  padding?: 'none' | 'sm' | 'md' | 'lg';
  radius?: 'xl' | '2xl' | '3xl';
  animated?: boolean;
  children: ReactNode;
}

const SURFACE_CLASSES: Record<GlassSurfaceVariant, string> = {
  panel: 'glass-panel',
  subtle: 'glass-subtle',
  'accent-stage': 'accent-stage',
  'accent-tile': 'accent-soft-tile',
  island: 'liquid-island',
  modal: 'liquid-modal',
  'tinted-0': 'border tinted-card-0',
  'tinted-1': 'border tinted-card-1',
  'tinted-2': 'border tinted-card-2',
  'tinted-3': 'border tinted-card-3',
};

const PADDING_CLASSES: Record<NonNullable<GlassCardProps['padding']>, string> = {
  none: '',
  sm: 'p-3.5',
  md: 'p-5',
  lg: 'p-6 sm:p-8',
};

const RADIUS_CLASSES: Record<NonNullable<GlassCardProps['radius']>, string> = {
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  '3xl': 'rounded-3xl',
};

/**
 * Core Liquid Glass container supporting all Unither surface levels.
 */
export function GlassCard({
  surface = 'panel',
  interactive = false,
  padding = 'md',
  radius = '3xl',
  animated = false,
  className,
  children,
  ...props
}: GlassCardProps) {
  const usesOwnRadius = surface === 'island' || surface === 'modal';

  return (
    <div
      className={cn(
        SURFACE_CLASSES[surface],
        interactive && 'glass-panel-interactive cursor-pointer hover:-translate-y-0.5',
        !usesOwnRadius && RADIUS_CLASSES[radius],
        PADDING_CLASSES[padding],
        animated && 'animate-card-enter',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
