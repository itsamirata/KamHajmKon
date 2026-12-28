import type { EitaaMessagingState } from './types.ts';

function resolveApiEndpoint(path: string): string {
  const apiBase =
    typeof import.meta.env?.VITE_API_BASE_URL === 'string'
      ? import.meta.env.VITE_API_BASE_URL.trim().replace(/\/+$/, '')
      : '';
  return apiBase ? `${apiBase}${path}` : path;
}

export interface MessagingApiResult {
  ok: boolean;
  messaging?: EitaaMessagingState;
  welcomeSentNow?: boolean;
  error?: string;
  status: number;
}

async function postMessagingJson(
  path: string,
  payload: Record<string, unknown>,
  signal?: AbortSignal
): Promise<MessagingApiResult> {
  try {
    const response = await fetch(resolveApiEndpoint(path), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      messaging?: EitaaMessagingState;
      welcomeSentNow?: boolean;
      error?: string;
    };
    return {
      ok: Boolean(response.ok && data.ok),
      messaging: data.messaging,
      welcomeSentNow: Boolean(data.welcomeSentNow),
      error: data.error,
      status: response.status,
    };
  } catch {
    return { ok: false, error: 'network_error', status: 0 };
  }
}

export function reportEitaaWriteAccess(
  initData: string,
  granted: boolean
): Promise<MessagingApiResult> {
  return postMessagingJson('/api/eitaa/write-access', { initData, granted });
}

export function reportEitaaUserActivity(
  initData: string,
  kind: 'compression' | 'open' = 'compression'
): Promise<MessagingApiResult> {
  return postMessagingJson('/api/eitaa/activity', { initData, kind });
}

export function updateEitaaReminderPreference(
  initData: string,
  remindersEnabled: boolean
): Promise<MessagingApiResult> {
  return postMessagingJson('/api/eitaa/preferences', {
    initData,
    remindersEnabled,
  });
}
