import { useCallback, useEffect, useState } from 'react';
import { getEitaaWebApp, getRawEitaaInitData } from './sdk.ts';
import type { EitaaMessagingState, VerifiedEitaaUser } from './types.ts';

export type EitaaAuthStatus =
  | 'checking'
  | 'verified'
  | 'guest'
  | 'unconfigured'
  | 'failed';

export interface EitaaAuthState {
  status: EitaaAuthStatus;
  user: VerifiedEitaaUser | null;
  inEitaa: boolean;
  platform: string | null;
  sdkVersion: string | null;
  errorCode: string | null;
  messaging: EitaaMessagingState | null;
  /** Kept strictly in memory for authenticated Worker calls during this session (never persisted to storage). */
  initData: string;
  setMessaging: (next: EitaaMessagingState) => void;
}

interface AuthResponsePayload {
  ok?: boolean;
  user?: VerifiedEitaaUser;
  messaging?: EitaaMessagingState;
  error?: string;
}

/**
 * Performs server-side HMAC-SHA256 validation of Eitaa `initData`.
 * Never trusts or reads `initDataUnsafe` for user identity or display name.
 */
export function useEitaaAuth(): EitaaAuthState {
  const [state, setState] = useState<Omit<EitaaAuthState, 'setMessaging'>>(() => {
    const webApp = getEitaaWebApp();
    const rawInitData = getRawEitaaInitData();
    return {
      status: webApp && rawInitData ? 'checking' : 'guest',
      user: null,
      inEitaa: Boolean(webApp && rawInitData),
      platform: webApp?.platform || null,
      sdkVersion: webApp?.version || null,
      errorCode: null,
      messaging: null,
      initData: rawInitData,
    };
  });

  const setMessaging = useCallback((next: EitaaMessagingState) => {
    setState((prev) => ({ ...prev, messaging: next }));
  }, []);

  useEffect(() => {
    const webApp = getEitaaWebApp();
    const initData = getRawEitaaInitData();

    if (!webApp || !initData) {
      setState({
        status: 'guest',
        user: null,
        inEitaa: Boolean(webApp),
        platform: webApp?.platform || null,
        sdkVersion: webApp?.version || null,
        errorCode: null,
        messaging: null,
        initData: '',
      });
      return;
    }

    const controller = new AbortController();
    let cancelled = false;

    async function verify() {
      try {
        const apiBase =
          typeof import.meta.env?.VITE_API_BASE_URL === 'string'
            ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
            : '';
        const authEndpoint = apiBase ? `${apiBase}/api/eitaa/auth` : '/api/eitaa/auth';

        const response = await fetch(authEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ initData }),
          signal: controller.signal,
        });

        const payload = (await response.json().catch(() => ({}))) as AuthResponsePayload;
        if (cancelled) return;

        if (response.ok && payload.ok && payload.user && typeof payload.user.id === 'number') {
          setState({
            status: 'verified',
            user: payload.user,
            inEitaa: true,
            platform: webApp?.platform || null,
            sdkVersion: webApp?.version || null,
            errorCode: null,
            messaging: payload.messaging ?? null,
            initData,
          });
          return;
        }

        if (response.status === 503 || payload.error === 'missing_bot_token') {
          setState({
            status: 'unconfigured',
            user: null,
            inEitaa: true,
            platform: webApp?.platform || null,
            sdkVersion: webApp?.version || null,
            errorCode: payload.error ?? 'missing_bot_token',
            messaging: null,
            initData,
          });
          return;
        }

        setState({
          status: 'failed',
          user: null,
          inEitaa: true,
          platform: webApp?.platform || null,
          sdkVersion: webApp?.version || null,
          errorCode: payload.error ?? 'verification_failed',
          messaging: null,
          initData,
        });
      } catch (err) {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setState({
          status: 'failed',
          user: null,
          inEitaa: true,
          platform: webApp?.platform || null,
          sdkVersion: webApp?.version || null,
          errorCode: 'network_error',
          messaging: null,
          initData,
        });
      }
    }

    void verify();

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  return { ...state, setMessaging };
}
