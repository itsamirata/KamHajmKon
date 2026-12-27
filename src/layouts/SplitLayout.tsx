import type { ReactNode } from 'react';
import { cn } from '../utils/cn.ts';

export interface SplitLayoutProps {
  primary: ReactNode;
  secondary: ReactNode;
  ratio?: '7-5' | '6-6' | '8-4';
  className?: string;
}

const RATIO_CLASSES = {
  '7-5': { primary: 'lg:col-span-7', secondary: 'lg:col-span-5' },
  '6-6': { primary: 'lg:col-span-6', secondary: 'lg:col-span-6' },
  '8-4': { primary: 'lg:col-span-8', secondary: 'lg:col-span-4' },
};

/**
 * Responsive 12-column desktop split workspace
 * (e.g. stage/preview on one side, controls/options panel on the other).
 */
export function SplitLayout({
  primary,
  secondary,
  ratio = '7-5',
  className,
}: SplitLayoutProps) {
  const cols = RATIO_CLASSES[ratio];

  return (
    <div className={cn('grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start', className)}>
      <div className={cols.primary}>{primary}</div>
      <div className={cols.secondary}>{secondary}</div>
    </div>
  );
}
