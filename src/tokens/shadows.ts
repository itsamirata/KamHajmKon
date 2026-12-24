/**
 * Unither UI glassmorphism blur levels and shadow tokens.
 */
export const GLASS_EFFECT_TOKENS = {
  backdropBlur: {
    panel: 'blur(20px) saturate(145%)',
    island: 'blur(26px) saturate(175%)',
    modal: 'blur(28px) saturate(165%)',
    paletteCard: 'blur(14px) saturate(155%)',
    backdrop: 'blur(12px) saturate(125%)',
  },
  cssVars: {
    panelShadow: '--panel-shadow',
    panelHighlight: '--panel-highlight',
    islandShadow: '--island-shadow',
    islandSpecular: '--island-specular',
    modalShadow: '--modal-shadow',
    modalSpecular: '--modal-specular',
    primaryButtonShadow: '--btn-primary-shadow',
    confirmButtonShadow: '--btn-confirm-shadow',
    accentGlow: '--accent-soft-glow',
  },
} as const;
