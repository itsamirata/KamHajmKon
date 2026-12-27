/**
 * Unither UI geometry, border-radius, spacing, and safe-area layout tokens.
 */
export const SPACING_TOKENS = {
  containerMaxWidth: '1152px', // max-w-6xl
  bottomNavMaxWidth: '512px', // max-w-lg
  headerIslandHeight: '60px',
  bottomNavHeight: '66px',
  headerTopClearance: '76px',
  bottomNavClearance: '100px',
  touchTargetMin: '40px',
  controlHeight: {
    compact: '38px',
    sm: '42px',
    md: '48px',
    lg: '54px',
  },
  radii: {
    chip: '12px', // rounded-xl / inner palette face
    control: '16px', // rounded-2xl (buttons, inputs, icon badges)
    paletteFrame: '18px', // .palette-glass-card (outer 18px - 6px bevel = 12px inner)
    navTab: '20px', // rounded-[20px]
    panel: '24px', // rounded-3xl
    island: '26px', // .liquid-island / .liquid-modal
    pill: '9999px', // rounded-full
  },
  bevelWidth: '6px',
} as const;
