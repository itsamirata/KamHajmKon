/**
 * Class names corresponding to Unither UI's compositor-only CSS animations.
 */
export const ANIMATION_CLASSES = {
  viewEnter: 'animate-view-enter',
  cardEnter: 'animate-card-enter',
  resultPop: 'animate-result-pop',
  slideUp: 'animate-slide-up',
  toastIn: 'animate-toast-in',
  backdropIn: 'animate-backdrop-in',
  backdropOut: 'animate-backdrop-out',
  modalIn: 'animate-modal-in',
  modalOut: 'animate-modal-out',
  checkPop: 'animate-check-pop',
  skeleton: 'unither-skeleton',
} as const;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function staggerDelay(index: number, stepMs = 28, maxMs = 220): string {
  return `${Math.min(Math.max(0, index) * stepMs, maxMs)}ms`;
}
