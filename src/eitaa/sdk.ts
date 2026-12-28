import type { EitaaDownloadFileParams, EitaaWebApp } from './types.ts';

/**
 * Safely returns the Eitaa WebApp SDK object if loaded inside the Eitaa host environment.
 * Returns null gracefully in regular browsers.
 */
export function getEitaaWebApp(): EitaaWebApp | null {
  if (typeof window === 'undefined') return null;
  const webApp = window.Eitaa?.WebApp;
  return webApp && typeof webApp.ready === 'function' ? webApp : null;
}

/**
 * Signals to the Eitaa host client that the Mini App UI is ready and expands viewport height.
 */
export function initEitaaMiniApp(): EitaaWebApp | null {
  const webApp = getEitaaWebApp();
  if (!webApp) return null;

  try {
    webApp.ready();
  } catch {
    // Ignore host errors when running outside a full Mini App container
  }

  try {
    if (!webApp.isExpanded && typeof webApp.expand === 'function') {
      webApp.expand();
    }
  } catch {
    // Ignore unsupported expand calls
  }

  return webApp;
}

/**
 * Synchronizes host chrome header & background colors with the active Unither UI palette.
 */
export function syncEitaaChromeColors(hexColor: string): void {
  const webApp = getEitaaWebApp();
  if (!webApp) return;

  try {
    webApp.setHeaderColor?.(hexColor);
  } catch {
    // Unsupported SDK version
  }
  try {
    webApp.setBackgroundColor?.(hexColor);
  } catch {
    // Unsupported SDK version
  }
}

/**
 * Temporarily disables vertical swipe-to-close while dragging interactive sliders (e.g. before/after compare).
 */
export function setEitaaVerticalSwipes(enabled: boolean): void {
  const webApp = getEitaaWebApp();
  if (!webApp) return;
  try {
    if (enabled) {
      webApp.enableVerticalSwipes?.();
    } else {
      webApp.disableVerticalSwipes?.();
    }
  } catch {
    // Unsupported SDK version
  }
}

/**
 * Triggers subtle native haptic feedback when supported by the Eitaa client.
 */
export function triggerEitaaHaptic(
  kind: 'light' | 'medium' | 'selection' | 'success' | 'warning' | 'error'
): void {
  const haptic = getEitaaWebApp()?.HapticFeedback;
  if (!haptic) return;
  try {
    if (kind === 'selection') {
      haptic.selectionChanged?.();
    } else if (kind === 'light' || kind === 'medium') {
      haptic.impactOccurred?.(kind);
    } else {
      haptic.notificationOccurred?.(kind);
    }
  } catch {
    // Ignore unsupported haptic calls
  }
}

/**
 * Attempts to use Eitaa's native `downloadFile` API ONLY for valid HTTPS URLs.
 * Per official Eitaa docs, `downloadFile` requires an HTTPS URL and does not accept `blob:` URLs.
 */
export function tryEitaaNativeDownload(params: EitaaDownloadFileParams): boolean {
  const webApp = getEitaaWebApp();
  if (!webApp || typeof webApp.downloadFile !== 'function') return false;
  if (!/^https:\/\//i.test(params.url)) return false;

  try {
    webApp.downloadFile(params);
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns raw signed `initData` string for server-side verification.
 * Intentionally does NOT expose or read `initDataUnsafe`.
 */
export function getRawEitaaInitData(): string {
  const webApp = getEitaaWebApp();
  if (!webApp || typeof webApp.initData !== 'string') return '';
  return webApp.initData.trim();
}

/**
 * Checks whether the current Eitaa client container exposes `requestWriteAccess`.
 */
export function supportsEitaaWriteAccess(): boolean {
  const webApp = getEitaaWebApp();
  return Boolean(webApp && typeof webApp.requestWriteAccess === 'function');
}

/**
 * Requests permission from the user to send direct messages from this Mini App.
 * Returns `true`/`false` when the host reports a decision, or `null` if unsupported.
 */
export function requestEitaaWriteAccess(): Promise<boolean | null> {
  const webApp = getEitaaWebApp();
  if (!webApp || typeof webApp.requestWriteAccess !== 'function') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: boolean | null) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };

    try {
      webApp.requestWriteAccess?.((granted) => {
        finish(Boolean(granted));
      });
    } catch {
      finish(null);
    }
  });
}
