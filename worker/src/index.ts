import {
  recordUserActivity,
  rowToMessagingState,
  updateRemindersEnabled,
  updateWriteAccessStatus,
  upsertVerifiedUserOnAuth,
} from './db.ts';
import { verifyEitaaInitDataWebCrypto, type VerifyInitDataResult } from './eitaaAuth.ts';
import { processScheduledMessages, trySendWelcomeMessage } from './reminders.ts';
import type {
  ActivitySource,
  ExecutionContext,
  ScheduledController,
  UserMessagingState,
  WorkerEnv,
} from './types.ts';

export type { WorkerEnv } from './types.ts';

const DEFAULT_MAX_AGE_SECONDS = 86_400;
const MAX_REQUEST_BODY_BYTES = 32 * 1024; // 32 KB
const CORS_MAX_AGE_SECONDS = '86400';

/**
 * Parses comma-separated origin list, trimming whitespace and trailing slashes.
 * Wildcards (`*`) are intentionally ignored so CORS stays strictly allowlisted.
 */
export function parseAllowedOrigins(raw: string | undefined): Set<string> {
  const allowed = new Set<string>();
  if (typeof raw !== 'string' || raw.trim().length === 0) return allowed;

  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/\/+$/, '');
    if (!cleaned || cleaned === '*') continue;
    try {
      const parsed = new URL(cleaned);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        allowed.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin entries
    }
  }
  return allowed;
}

export function getMaxAgeSeconds(raw: string | undefined): number {
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_MAX_AGE_SECONDS;
}

function resolveCorsOrigin(
  request: Request,
  allowedOrigins: Set<string>
): { matchedOrigin: string | null; hasOriginHeader: boolean } {
  const originHeader = request.headers.get('Origin');
  if (!originHeader) {
    return { matchedOrigin: null, hasOriginHeader: false };
  }
  const normalized = originHeader.trim().replace(/\/+$/, '');
  return {
    matchedOrigin: allowedOrigins.has(normalized) ? normalized : null,
    hasOriginHeader: true,
  };
}

function applyCorsHeaders(
  headers: Headers,
  matchedOrigin: string | null
): void {
  headers.append('Vary', 'Origin');
  if (matchedOrigin) {
    headers.set('Access-Control-Allow-Origin', matchedOrigin);
    headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    headers.set('Access-Control-Allow-Headers', 'Content-Type');
    headers.set('Access-Control-Max-Age', CORS_MAX_AGE_SECONDS);
  }
}

function jsonResponse(
  body: unknown,
  status: number,
  options: {
    matchedOrigin: string | null;
    noStore?: boolean;
    extraHeaders?: Record<string, string>;
  }
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  if (options.noStore) {
    headers.set('Cache-Control', 'no-store');
  }
  if (options.extraHeaders) {
    for (const [k, v] of Object.entries(options.extraHeaders)) {
      headers.set(k, v);
    }
  }
  applyCorsHeaders(headers, options.matchedOrigin);
  return new Response(JSON.stringify(body), { status, headers });
}

type ReadBodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: 'payload_too_large' };

/**
 * Reads a request body safely while enforcing MAX_REQUEST_BODY_BYTES even when
 * `Content-Length` is missing or spoofed (chunked transfer encoding).
 */
async function readBodyWithLimit(
  request: Request,
  maxBytes: number
): Promise<ReadBodyResult> {
  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null && /^\d+$/.test(contentLengthHeader.trim())) {
    if (Number(contentLengthHeader.trim()) > maxBytes) {
      return { ok: false, reason: 'payload_too_large' };
    }
  }

  if (!request.body) {
    return { ok: true, text: '' };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, reason: 'payload_too_large' };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return { ok: true, text: new TextDecoder('utf-8').decode(merged) };
}

type ParsedJsonResult =
  | { ok: true; body: Record<string, unknown> }
  | { ok: false; response: Response };

async function readAndParsePostJson(
  request: Request,
  matchedOrigin: string | null
): Promise<ParsedJsonResult> {
  const bodyResult = await readBodyWithLimit(request, MAX_REQUEST_BODY_BYTES);
  if (!bodyResult.ok) {
    return {
      ok: false,
      response: jsonResponse(
        {
          ok: false,
          error: 'payload_too_large',
          message: 'حجم درخواست بیش از حد مجاز است.',
        },
        413,
        { matchedOrigin, noStore: true }
      ),
    };
  }

  try {
    const parsed: unknown = bodyResult.text.trim().length > 0
      ? JSON.parse(bodyResult.text)
      : {};
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        response: jsonResponse(
          { ok: false, error: 'invalid_json', message: 'درخواست نامعتبر است.' },
          400,
          { matchedOrigin, noStore: true }
        ),
      };
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: jsonResponse(
        { ok: false, error: 'invalid_json', message: 'درخواست نامعتبر است.' },
        400,
        { matchedOrigin, noStore: true }
      ),
    };
  }
}

function buildAuthErrorResponse(
  result: Extract<VerifyInitDataResult, { isValid: false }>,
  matchedOrigin: string | null
): Response {
  if (result.error === 'missing_bot_token') {
    return jsonResponse(
      {
        ok: false,
        error: result.error,
        message: 'توکن ربات ایتا روی سرور تنظیم نشده است.',
      },
      503,
      { matchedOrigin, noStore: true }
    );
  }

  const status =
    result.error === 'missing_init_data' || result.error === 'init_data_too_large'
      ? 400
      : 401;

  return jsonResponse(
    {
      ok: false,
      error: result.error,
      message: 'اعتبارسنجی داده‌های ایتا انجام نشد.',
    },
    status,
    { matchedOrigin, noStore: true }
  );
}

function methodNotAllowed(matchedOrigin: string | null, allow: string): Response {
  return jsonResponse(
    { ok: false, error: 'method_not_allowed' },
    405,
    { matchedOrigin, noStore: true, extraHeaders: { Allow: allow } }
  );
}

export interface HandleRequestOptions {
  nowUnix?: number;
  fetchImpl?: typeof fetch;
  randomFn?: () => number;
}

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv,
  options: HandleRequestOptions = {}
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const nowUnix = options.nowUnix ?? Math.floor(Date.now() / 1000);

  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const { matchedOrigin, hasOriginHeader } = resolveCorsOrigin(request, allowedOrigins);

  // Handle CORS preflight strictly for allowlisted origins
  if (method === 'OPTIONS') {
    if (hasOriginHeader && !matchedOrigin) {
      return jsonResponse(
        { ok: false, error: 'origin_not_allowed', message: 'مبدا درخواست مجاز نیست.' },
        403,
        { matchedOrigin: null, noStore: true }
      );
    }

    const headers = new Headers({
      'X-Content-Type-Options': 'nosniff',
    });
    applyCorsHeaders(headers, matchedOrigin);
    return new Response(null, { status: 204, headers });
  }

  // Block cross-origin browser requests from disallowed origins on API endpoints
  if (path.startsWith('/api/') && hasOriginHeader && !matchedOrigin) {
    return jsonResponse(
      { ok: false, error: 'origin_not_allowed', message: 'مبدا درخواست مجاز نیست.' },
      403,
      { matchedOrigin: null, noStore: true }
    );
  }

  // GET /api/health
  if (path === '/api/health') {
    if (method !== 'GET') {
      return methodNotAllowed(matchedOrigin, 'GET, OPTIONS');
    }
    return jsonResponse(
      {
        ok: true,
        eitaaAuthConfigured: Boolean(env.EITAA_BOT_TOKEN?.trim()),
        messagingConfigured: Boolean(env.EITAA_BOT_TOKEN?.trim() && env.DB),
      },
      200,
      { matchedOrigin, noStore: true }
    );
  }

  // POST /api/eitaa/auth
  if (path === '/api/eitaa/auth') {
    if (method !== 'POST') {
      return methodNotAllowed(matchedOrigin, 'POST, OPTIONS');
    }

    const parsedJson = await readAndParsePostJson(request, matchedOrigin);
    if (!parsedJson.ok) return parsedJson.response;

    const result = await verifyEitaaInitDataWebCrypto(
      parsedJson.body.initData,
      env.EITAA_BOT_TOKEN,
      {
        maxAgeSeconds: getMaxAgeSeconds(env.EITAA_INIT_DATA_MAX_AGE_SEC),
        nowUnixSeconds: nowUnix,
      }
    );

    if (!result.isValid) {
      return buildAuthErrorResponse(result, matchedOrigin);
    }

    let messagingState: UserMessagingState = {
      writeAccessStatus: result.user.allowsWriteToPm ? 'granted' : 'unknown',
      remindersEnabled: true,
      welcomeStatus: 'pending',
      configured: false,
    };

    if (env.DB) {
      try {
        const userId = String(result.user.id);
        let row = await upsertVerifiedUserOnAuth(env.DB, {
          userId,
          firstName: result.user.firstName,
          lastName: result.user.lastName,
          username: result.user.username,
          languageCode: result.user.languageCode,
          allowsWriteToPm: result.user.allowsWriteToPm,
          nowUnix,
          randomFn: options.randomFn,
        });

        // If user already granted write access and welcome message was never sent, try once atomically.
        if (row && row.write_access_status === 'granted' && row.welcome_sent_at === null) {
          const welcomeAttempt = await trySendWelcomeMessage(env, userId, {
            nowUnix,
            fetchImpl: options.fetchImpl,
            randomFn: options.randomFn,
          });
          if (welcomeAttempt.attempted) {
            row = await env.DB
              .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
              .bind(userId)
              .first();
          }
        }

        messagingState = rowToMessagingState(row);
      } catch {
        // Keep authentication resilient even if D1 is temporarily unavailable
        messagingState = {
          writeAccessStatus: result.user.allowsWriteToPm ? 'granted' : 'unknown',
          remindersEnabled: true,
          welcomeStatus: 'pending',
          configured: false,
        };
      }
    }

    return jsonResponse(
      {
        ok: true,
        user: result.user,
        authDate: result.authDate,
        messaging: messagingState,
      },
      200,
      { matchedOrigin, noStore: true }
    );
  }

  // POST /api/eitaa/write-access — updates shared permission and triggers one-time welcome if granted
  if (path === '/api/eitaa/write-access') {
    if (method !== 'POST') {
      return methodNotAllowed(matchedOrigin, 'POST, OPTIONS');
    }

    const parsedJson = await readAndParsePostJson(request, matchedOrigin);
    if (!parsedJson.ok) return parsedJson.response;

    if (typeof parsedJson.body.granted !== 'boolean') {
      return jsonResponse(
        { ok: false, error: 'invalid_granted_flag', message: 'وضعیت مجوز پیام نامعتبر است.' },
        400,
        { matchedOrigin, noStore: true }
      );
    }

    const auth = await verifyEitaaInitDataWebCrypto(
      parsedJson.body.initData,
      env.EITAA_BOT_TOKEN,
      {
        maxAgeSeconds: getMaxAgeSeconds(env.EITAA_INIT_DATA_MAX_AGE_SEC),
        nowUnixSeconds: nowUnix,
      }
    );
    if (!auth.isValid) {
      return buildAuthErrorResponse(auth, matchedOrigin);
    }

    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: 'messaging_not_configured', message: 'سرویس پیام‌رسانی هنوز فعال نشده است.' },
        503,
        { matchedOrigin, noStore: true }
      );
    }

    const userId = String(auth.user.id);
    const granted = parsedJson.body.granted;

    try {
      await upsertVerifiedUserOnAuth(env.DB, {
        userId,
        firstName: auth.user.firstName,
        lastName: auth.user.lastName,
        username: auth.user.username,
        languageCode: auth.user.languageCode,
        allowsWriteToPm: auth.user.allowsWriteToPm,
        nowUnix,
        randomFn: options.randomFn,
      });

      let row = await updateWriteAccessStatus(
        env.DB,
        userId,
        granted,
        nowUnix,
        options.randomFn
      );

      let welcomeSentNow = false;
      if (granted && row && row.welcome_sent_at === null) {
        const welcomeRes = await trySendWelcomeMessage(env, userId, {
          nowUnix,
          fetchImpl: options.fetchImpl,
          randomFn: options.randomFn,
        });
        welcomeSentNow = welcomeRes.sent;
        if (welcomeRes.attempted) {
          row = await env.DB
            .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
            .bind(userId)
            .first();
        }
      }

      return jsonResponse(
        {
          ok: true,
          welcomeSentNow,
          messaging: rowToMessagingState(row),
        },
        200,
        { matchedOrigin, noStore: true }
      );
    } catch {
      return jsonResponse(
        { ok: false, error: 'storage_error', message: 'ذخیره وضعیت مجوز انجام نشد.' },
        500,
        { matchedOrigin, noStore: true }
      );
    }
  }

  // POST /api/eitaa/activity — records real user activity & resets inactivity reminder cycle
  if (path === '/api/eitaa/activity') {
    if (method !== 'POST') {
      return methodNotAllowed(matchedOrigin, 'POST, OPTIONS');
    }

    const parsedJson = await readAndParsePostJson(request, matchedOrigin);
    if (!parsedJson.ok) return parsedJson.response;

    const kindRaw = parsedJson.body.kind;
    if (kindRaw !== 'compression' && kindRaw !== 'open') {
      return jsonResponse(
        { ok: false, error: 'invalid_activity_kind', message: 'نوع فعالیت نامعتبر است.' },
        400,
        { matchedOrigin, noStore: true }
      );
    }
    const kind: ActivitySource = kindRaw;

    const auth = await verifyEitaaInitDataWebCrypto(
      parsedJson.body.initData,
      env.EITAA_BOT_TOKEN,
      {
        maxAgeSeconds: getMaxAgeSeconds(env.EITAA_INIT_DATA_MAX_AGE_SEC),
        nowUnixSeconds: nowUnix,
      }
    );
    if (!auth.isValid) {
      return buildAuthErrorResponse(auth, matchedOrigin);
    }

    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: 'messaging_not_configured', message: 'سرویس پیام‌رسانی هنوز فعال نشده است.' },
        503,
        { matchedOrigin, noStore: true }
      );
    }

    const userId = String(auth.user.id);
    try {
      const existing = await env.DB
        .prepare('SELECT eitaa_user_id FROM eitaa_users WHERE eitaa_user_id = ?')
        .bind(userId)
        .first<{ eitaa_user_id: string }>();

      const row = existing
        ? await recordUserActivity(env.DB, userId, kind, nowUnix, options.randomFn)
        : await upsertVerifiedUserOnAuth(env.DB, {
            userId,
            firstName: auth.user.firstName,
            lastName: auth.user.lastName,
            username: auth.user.username,
            languageCode: auth.user.languageCode,
            allowsWriteToPm: auth.user.allowsWriteToPm,
            nowUnix,
            randomFn: options.randomFn,
          });

      return jsonResponse(
        {
          ok: true,
          messaging: rowToMessagingState(row),
        },
        200,
        { matchedOrigin, noStore: true }
      );
    } catch {
      return jsonResponse(
        { ok: false, error: 'storage_error', message: 'ثبت فعالیت انجام نشد.' },
        500,
        { matchedOrigin, noStore: true }
      );
    }
  }

  // POST /api/eitaa/preferences — toggles periodic reminders for the verified user
  if (path === '/api/eitaa/preferences') {
    if (method !== 'POST') {
      return methodNotAllowed(matchedOrigin, 'POST, OPTIONS');
    }

    const parsedJson = await readAndParsePostJson(request, matchedOrigin);
    if (!parsedJson.ok) return parsedJson.response;

    if (typeof parsedJson.body.remindersEnabled !== 'boolean') {
      return jsonResponse(
        { ok: false, error: 'invalid_reminders_flag', message: 'مقدار تنظیم یادآوری نامعتبر است.' },
        400,
        { matchedOrigin, noStore: true }
      );
    }

    const auth = await verifyEitaaInitDataWebCrypto(
      parsedJson.body.initData,
      env.EITAA_BOT_TOKEN,
      {
        maxAgeSeconds: getMaxAgeSeconds(env.EITAA_INIT_DATA_MAX_AGE_SEC),
        nowUnixSeconds: nowUnix,
      }
    );
    if (!auth.isValid) {
      return buildAuthErrorResponse(auth, matchedOrigin);
    }

    if (!env.DB) {
      return jsonResponse(
        { ok: false, error: 'messaging_not_configured', message: 'سرویس پیام‌رسانی هنوز فعال نشده است.' },
        503,
        { matchedOrigin, noStore: true }
      );
    }

    const userId = String(auth.user.id);
    const enabled = parsedJson.body.remindersEnabled;

    try {
      await upsertVerifiedUserOnAuth(env.DB, {
        userId,
        firstName: auth.user.firstName,
        lastName: auth.user.lastName,
        username: auth.user.username,
        languageCode: auth.user.languageCode,
        allowsWriteToPm: auth.user.allowsWriteToPm,
        nowUnix,
        randomFn: options.randomFn,
      });

      const row = await updateRemindersEnabled(
        env.DB,
        userId,
        enabled,
        nowUnix,
        options.randomFn
      );

      return jsonResponse(
        {
          ok: true,
          messaging: rowToMessagingState(row),
        },
        200,
        { matchedOrigin, noStore: true }
      );
    } catch {
      return jsonResponse(
        { ok: false, error: 'storage_error', message: 'ذخیره تنظیمات یادآوری انجام نشد.' },
        500,
        { matchedOrigin, noStore: true }
      );
    }
  }

  return jsonResponse(
    { ok: false, error: 'not_found' },
    404,
    { matchedOrigin, noStore: true }
  );
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleWorkerRequest(request, env);
  },
  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext
  ): Promise<void> {
    ctx.waitUntil(processScheduledMessages(env));
  },
};
