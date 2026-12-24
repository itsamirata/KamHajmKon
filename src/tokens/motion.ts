/**
 * Unither UI motion timing and easing tokens.
 */
export const MOTION_TOKENS = {
  easing: {
    outExpo: 'cubic-bezier(0.16, 1, 0.3, 1)',
    soft: 'cubic-bezier(0.22, 1, 0.36, 1)',
  },
  duration: {
    fastMs: 140,
    normalMs: 220,
    smoothMs: 280,
    modalExitMs: 150,
    toastVisibleMs: 2100,
    confettiMs: 1200,
  },
  cssVars: {
    easeOutExpo: '--ease-out-expo',
    easeSoft: '--ease-soft',
    durFast: '--dur-fast',
    durNormal: '--dur-normal',
    durSmooth: '--dur-smooth',
  },
} as const;
