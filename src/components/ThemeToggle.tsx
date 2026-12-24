import { Moon, Sun } from 'lucide-react';
import type { UnitherTheme } from '../tokens/colors.ts';
import { cn } from '../utils/cn.ts';
import { SegmentedControl } from './SegmentedControl.tsx';

export interface ThemeToggleProps {
  theme: UnitherTheme;
  onToggle: () => void;
  className?: string;
}

/**
 * Compact header sun/moon theme toggle button.
 */
export function ThemeToggle({ theme, onToggle, className }: ThemeToggleProps) {
  const isDark = theme === 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDark ? 'تغییر به تم روشن' : 'تغییر به تم تاریک'}
      className={cn(
        'press-subtle min-w-[40px] min-h-[40px] rounded-full inline-flex items-center justify-center text-theme-secondary hover:text-theme-primary hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer',
        className
      )}
    >
      {isDark ? <Sun className="w-[18px] h-[18px]" /> : <Moon className="w-[18px] h-[18px]" />}
    </button>
  );
}

export interface ThemeSwitcherProps {
  theme: UnitherTheme;
  onChange: (theme: UnitherTheme) => void;
  className?: string;
}

/**
 * Two-option Light/Dark segmented theme control.
 */
export function ThemeSwitcher({ theme, onChange, className }: ThemeSwitcherProps) {
  return (
    <SegmentedControl<UnitherTheme>
      ariaLabel="انتخاب تم ظاهری"
      value={theme}
      onChange={onChange}
      className={className}
      options={[
        { value: 'dark', label: 'تاریک', icon: <Moon className="w-4 h-4" /> },
        { value: 'light', label: 'روشن', icon: <Sun className="w-4 h-4" /> },
      ]}
    />
  );
}
