import type { CSSProperties } from 'react';
import {
  UNITHER_PALETTES,
  type UnitherPaletteId,
  type UnitherTheme,
} from '../tokens/colors.ts';
import { cn } from '../utils/cn.ts';

export interface PalettePickerProps {
  value: UnitherPaletteId;
  theme: UnitherTheme;
  onChange: (palette: UnitherPaletteId) => void;
  className?: string;
}

/**
 * 6px beveled Liquid Glass palette selector cards with ambient sheen.
 */
export function PalettePicker({
  value,
  theme,
  onChange,
  className,
}: PalettePickerProps) {
  const isDark = theme === 'dark';

  return (
    <div className={cn('grid grid-cols-2 sm:grid-cols-3 gap-2.5', className)}>
      {UNITHER_PALETTES.map((palette) => {
        const isActive = palette.id === value;
        const modeMeta = isDark ? palette.dark : palette.light;
        const [c1, c2] = modeMeta.swatches;

        const cardVars = {
          '--pg-rim-a': isActive ? `${c1}${isDark ? 'd9' : 'cf'}` : `${c1}${isDark ? '5e' : '54'}`,
          '--pg-rim-b': isActive ? `${c2}${isDark ? 'c4' : 'bc'}` : `${c2}${isDark ? '44' : '3d'}`,
          '--pg-glow': isActive ? `${c1}${isDark ? '78' : '66'}` : `${c1}${isDark ? '40' : '36'}`,
          '--pg-face-tint': `${c1}${isDark ? '24' : '18'}`,
        } as CSSProperties;

        return (
          <button
            key={palette.id}
            type="button"
            onClick={() => onChange(palette.id)}
            aria-pressed={isActive}
            aria-label={`انتخاب رنگ‌بندی ${palette.name}`}
            data-active={isActive ? 'true' : 'false'}
            style={cardVars}
            className="palette-glass-card w-full"
          >
            <span
              className={cn(
                'palette-glass-face text-xs',
                isActive ? 'font-extrabold text-theme-primary' : 'font-semibold text-theme-secondary'
              )}
            >
              <span className="truncate">{palette.name}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
