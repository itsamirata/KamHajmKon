export const DEFAULT_EITAA_SEND_MESSAGE_URL = 'https://eitaayar.ir/api/app/sendMessage';
const DEFAULT_TIMEOUT_MS = 10_000;
const MAX_FIRST_NAME_LENGTH = 64;

export type SendMessageOutcome =
  | {
      ok: true;
    }
  | {
      ok: false;
      kind: 'permanent_permission' | 'retryable_rate_or_credit' | 'retryable_transient' | 'invalid_request';
      errorCode: string;
    };

/**
 * Removes control characters, trims, clamps length, and strips Eitaa Markdown
 * special syntax characters from user first names before template interpolation.
 */
export function sanitizeRecipientName(rawName: string | undefined | null): string {
  if (typeof rawName !== 'string') return '';
  return rawName
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/[*_`[\]()~<>\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_FIRST_NAME_LENGTH);
}

/**
 * Classifies Eitaa API failures conservatively because official docs do not
 * publish a complete machine-readable error code catalog.
 */
export function classifyEitaaSendError(
  httpStatus: number | null,
  rawDescription: string
): { kind: Exclude<SendMessageOutcome, { ok: true }>['kind']; errorCode: string } {
  const lower = rawDescription.toLowerCase();

  if (
    lower.includes('credit') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many') ||
    lower.includes('اعتبار') ||
    lower.includes('محدودیت') ||
    httpStatus === 429
  ) {
    return { kind: 'retryable_rate_or_credit', errorCode: httpStatus === 429 ? 'http_429' : 'credit_or_rate_limit' };
  }

  if (
    lower.includes('blocked') ||
    lower.includes('forbidden') ||
    lower.includes('chat not found') ||
    lower.includes('write access') ||
    lower.includes('permission') ||
    lower.includes('not allowed') ||
    lower.includes('مسدود') ||
    lower.includes('دسترسی') ||
    httpStatus === 403
  ) {
    return { kind: 'permanent_permission', errorCode: httpStatus === 403 ? 'http_403_permission' : 'permission_denied' };
  }

  if (httpStatus === 400 || httpStatus === 401 || httpStatus === 404) {
    return { kind: 'invalid_request', errorCode: `http_${httpStatus}` };
  }

  if (httpStatus !== null && httpStatus >= 500) {
    return { kind: 'retryable_transient', errorCode: `http_${httpStatus}` };
  }

  return { kind: 'retryable_transient', errorCode: 'send_failed' };
}

function isAllowedEitaaEndpoint(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    return (
      parsed.protocol === 'https:' &&
      parsed.hostname === 'eitaayar.ir' &&
      parsed.pathname === '/api/app/sendMessage'
    );
  } catch {
    return false;
  }
}

export interface SendEitaaMessageParams {
  botToken: string | undefined;
  chatId: string;
  text: string;
  endpointUrl?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Sends a direct message via Eitaa's official app sendMessage API.
 * Never logs or returns the bot token or raw sensitive response bodies.
 */
export async function sendEitaaDirectMessage(
  params: SendEitaaMessageParams
): Promise<SendMessageOutcome> {
  const token = typeof params.botToken === 'string' ? params.botToken.trim() : '';
  if (!token) {
    return { ok: false, kind: 'invalid_request', errorCode: 'missing_bot_token' };
  }

  const chatId = params.chatId.trim();
  if (!/^\d+$/.test(chatId)) {
    return { ok: false, kind: 'invalid_request', errorCode: 'invalid_chat_id' };
  }

  const text = params.text.trim();
  if (!text) {
    return { ok: false, kind: 'invalid_request', errorCode: 'empty_text' };
  }

  const endpoint = params.endpointUrl?.trim() || DEFAULT_EITAA_SEND_MESSAGE_URL;
  if (!isAllowedEitaaEndpoint(endpoint)) {
    return { ok: false, kind: 'invalid_request', errorCode: 'invalid_endpoint' };
  }

  const fetcher = params.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    params.timeoutMs ?? DEFAULT_TIMEOUT_MS
  );

  try {
    const numericChatId = Number(chatId);
    const serializedChatId =
      Number.isSafeInteger(numericChatId) && String(numericChatId) === chatId
        ? numericChatId
        : chatId;

    const response = await fetcher(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        token,
        chat_id: serializedChatId,
        text,
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => null)) as
      | { ok?: unknown; result?: unknown; description?: unknown; message?: unknown; error?: unknown }
      | null;

    if (response.ok && data && data.ok === true) {
      return { ok: true };
    }

    const description =
      (typeof data?.description === 'string' && data.description) ||
      (typeof data?.message === 'string' && data.message) ||
      (typeof data?.error === 'string' && data.error) ||
      '';

    const classified = classifyEitaaSendError(response.status, description);
    return { ok: false, kind: classified.kind, errorCode: classified.errorCode };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return { ok: false, kind: 'retryable_transient', errorCode: 'timeout' };
    }
    return { ok: false, kind: 'retryable_transient', errorCode: 'network_error' };
  } finally {
    clearTimeout(timeoutId);
  }
}
