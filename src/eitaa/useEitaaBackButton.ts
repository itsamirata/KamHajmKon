import { useEffect, useRef } from 'react';
import { getEitaaWebApp } from './sdk.ts';

/**
 * Integrates with the official Eitaa `BackButton` API.
 * - Shows `BackButton` whenever an internal view, dialog, or modal can be navigated back (`canGoBack === true`).
 * - Hides `BackButton` at the root screen so the host client closes the Mini App cleanly.
 * - Keeps handler fresh via ref and unsubscribes properly on unmount.
 */
export function useEitaaBackButton(canGoBack: boolean, onBack: () => void): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const webApp = getEitaaWebApp();
    const backButton = webApp?.BackButton;
    if (!backButton || typeof backButton.onClick !== 'function') return;

    const handleClick = () => {
      onBackRef.current();
    };

    backButton.onClick(handleClick);
    return () => {
      try {
        backButton.offClick(handleClick);
      } catch {
        // Ignore host errors during teardown
      }
    };
  }, []);

  useEffect(() => {
    const webApp = getEitaaWebApp();
    const backButton = webApp?.BackButton;
    if (!backButton) return;

    try {
      if (canGoBack) {
        backButton.show();
      } else {
        backButton.hide();
      }
    } catch {
      // Ignore host errors on unsupported versions
    }
  }, [canGoBack]);

  // Ensure BackButton is hidden if the root app unmounts
  useEffect(() => {
    return () => {
      try {
        getEitaaWebApp()?.BackButton?.hide();
      } catch {
        // Ignore
      }
    };
  }, []);
}
