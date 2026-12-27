import { verifyEitaaInitDataWebCrypto } from './eitaaAuth.ts';

export interface WorkerEnv {
  /** Secret token obtained from @myminiapp_app in Eitaa (configure as encrypted Secret in Cloudflare) */
  EITAA_BOT_TOKEN?: string;
  /** Optional max age for signed initData payload in seconds (defaults to 86400 = 24 hours) */
  EITAA_INIT_DATA_MAX_AGE_SEC?: string;
  /** Comma-separated list of exact allowed browser origins for CORS (e.g. https://username.github.io) */
  ALLOWED_ORIGINS?: string;
}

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

export async function handleWorkerRequest(
  request: Request,
  env: WorkerEnv
): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();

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
      return jsonResponse(
        { ok: false, error: 'method_not_allowed' },
        405,
        { matchedOrigin, extraHeaders: { Allow: 'GET, OPTIONS' } }
      );
    }
    return jsonResponse(
      {
        ok: true,
        eitaaAuthConfigured: Boolean(env.EITAA_BOT_TOKEN?.trim()),
      },
      200,
      { matchedOrigin, noStore: true }
    );
  }

  // POST /api/eitaa/auth
  if (path === '/api/eitaa/auth') {
    if (method !== 'POST') {
      return jsonResponse(
        { ok: false, error: 'method_not_allowed' },
        405,
        {
          matchedOrigin,
          noStore: true,
          extraHeaders: { Allow: 'POST, OPTIONS' },
        }
      );
    }

    const bodyResult = await readBodyWithLimit(request, MAX_REQUEST_BODY_BYTES);
    if (!bodyResult.ok) {
      return jsonResponse(
        {
          ok: false,
          error: 'payload_too_large',
          message: 'حجم درخواست بیش از حد مجاز است.',
        },
        413,
        { matchedOrigin, noStore: true }
      );
    }

    let body: { initData?: unknown } | undefined;
    try {
      const parsed: unknown = bodyResult.text.trim().length > 0
        ? JSON.parse(bodyResult.text)
        : undefined;
      if (parsed !== undefined && (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) {
        return jsonResponse(
          { ok: false, error: 'invalid_json', message: 'درخواست نامعتبر است.' },
          400,
          { matchedOrigin, noStore: true }
        );
      }
      body = parsed as { initData?: unknown } | undefined;
    } catch {
      return jsonResponse(
        { ok: false, error: 'invalid_json', message: 'درخواست نامعتبر است.' },
        400,
        { matchedOrigin, noStore: true }
      );
    }

    const result = await verifyEitaaInitDataWebCrypto(
      body?.initData,
      env.EITAA_BOT_TOKEN,
      { maxAgeSeconds: getMaxAgeSeconds(env.EITAA_INIT_DATA_MAX_AGE_SEC) }
    );

    if (!result.isValid) {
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

    return jsonResponse(
      {
        ok: true,
        user: result.user,
        authDate: result.authDate,
      },
      200,
      { matchedOrigin, noStore: true }
    );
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
};
