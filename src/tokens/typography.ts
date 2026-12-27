/**
 * Unither UI typography tokens.
 * Uses Vazirmatn with Persian stylistic set (ss01) and tabular numerals (tnum).
 */
export const TYPOGRAPHY_TOKENS = {
  fontFamily: '"Vazirmatn", system-ui, -apple-system, "Segoe UI", Tahoma, sans-serif',
  fontFeatures: '"ss01", "tnum"',
  weights: {
    regular: 400,
    medium: 500,
    semibold: 600,
    bold: 700,
    extrabold: 800,
    black: 900,
  },
  scale: {
    micro: { size: '11px', lineHeight: 1.2, className: 'text-[11px] font-bold leading-none' },
    caption: { size: '12px', lineHeight: 1.5, className: 'text-xs font-medium' },
    body: { size: '14px', lineHeight: 1.75, className: 'text-sm leading-7' },
    cardTitle: { size: '16px', lineHeight: 1.35, className: 'text-base sm:text-lg font-bold leading-snug' },
    modalTitle: { size: '16px', lineHeight: 1.35, className: 'text-base font-extrabold' },
    pageTitle: { size: '24px', lineHeight: 1.25, className: 'text-xl sm:text-2xl font-black' },
    headline: { size: '30px', lineHeight: 1.25, className: 'text-2xl sm:text-3xl font-black leading-snug' },
    display: { size: '64px', lineHeight: 1.1, className: 'text-6xl sm:text-7xl font-black tabular-nums tracking-tight' },
  },
} as const;
