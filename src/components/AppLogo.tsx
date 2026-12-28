import { cn } from '../utils/cn.ts';

export interface AppLogoProps {
  src?: string;
  alt?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppLogoProps['size']>, string> = {
  sm: 'w-8 h-8 rounded-xl',
  md: 'w-12 h-12 rounded-2xl',
  lg: 'w-16 h-16 rounded-2xl',
};

/**
 * Brand mark image with rounded squircle geometry.
 */
export function AppLogo({
  src = './assets/unither-mark.png',
  alt = '',
  size = 'sm',
  className,
}: AppLogoProps) {
  return (
    <img
      src={src}
      alt={alt}
      aria-hidden={alt === '' ? true : undefined}
      className={cn(SIZE_CLASSES[size], 'shrink-0 shadow-sm object-contain', className)}
    />
  );
}
