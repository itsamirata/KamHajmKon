export interface VerifiedEitaaUser {
  id: number;
  firstName: string;
  lastName?: string;
  fullName: string;
  username?: string;
  languageCode?: string;
  allowsWriteToPm?: boolean;
}

export type VerifyInitDataError =
  | 'missing_bot_token'
  | 'missing_init_data'
  | 'init_data_too_large'
  | 'missing_hash'
  | 'invalid_hash_format'
  | 'invalid_auth_date'
  | 'expired_init_data'
  | 'hash_mismatch'
  | 'invalid_user_payload';

export type VerifyInitDataResult =
  | {
      isValid: true;
      user: VerifiedEitaaUser;
      authDate: number;
      queryId?: string;
    }
  | {
      isValid: false;
      error: VerifyInitDataError;
    };

export interface VerifyOptions {
  maxAgeSeconds?: number;
  nowUnixSeconds?: number;
  maxLength?: number;
}

const DEFAULT_MAX_AGE_SECONDS = 86_400; // 24 hours
const DEFAULT_MAX_LENGTH = 8_192;
const FUTURE_CLOCK_SKEW_SECONDS = 60;
const HEX_64_REGEX = /^[a-f0-9]{64}$/i;

const textEncoder = new TextEncoder();

/**
 * Converts a lowercase/uppercase hex string of even length into raw bytes.
 */
export function hexToBytes(hex: string): Uint8Array {
  const normalized = hex.toLowerCase();
  const out = new Uint8Array(normalized.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(normalized.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Converts raw bytes into a lowercase hex string.
 */
export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

/**
 * Constant-time byte array comparison to prevent timing side-channel attacks.
 * Never returns early on byte mismatch.
 */
export function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function computeHmacSha256(
  keyBytes: Uint8Array,
  message: string
): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign(
    'HMAC',
    cryptoKey,
    textEncoder.encode(message)
  );
  return new Uint8Array(signature);
}

/**
 * Validates raw Eitaa Mini App `initData` strictly using the Web Crypto API:
 *   secret_key = HMAC-SHA256(key="WebAppData", message=bot_token)
 *   calculated_hash = HMAC-SHA256(key=secret_key, message=data_check_string)
 * Uses constant-time comparison and checks `auth_date` freshness.
 * Compatible natively with Cloudflare Workers without Node.js compatibility flags.
 */
export async function verifyEitaaInitDataWebCrypto(
  initDataRaw: unknown,
  botToken: string | undefined,
  options: VerifyOptions = {}
): Promise<VerifyInitDataResult> {
  const cleanToken = typeof botToken === 'string' ? botToken.trim() : '';
  if (!cleanToken) {
    return { isValid: false, error: 'missing_bot_token' };
  }

  if (typeof initDataRaw !== 'string' || initDataRaw.trim().length === 0) {
    return { isValid: false, error: 'missing_init_data' };
  }

  const maxLength = options.maxLength ?? DEFAULT_MAX_LENGTH;
  if (initDataRaw.length > maxLength) {
    return { isValid: false, error: 'init_data_too_large' };
  }

  const urlParams = new URLSearchParams(initDataRaw);
  const receivedHash = urlParams.get('hash');
  if (!receivedHash) {
    return { isValid: false, error: 'missing_hash' };
  }

  if (!HEX_64_REGEX.test(receivedHash)) {
    return { isValid: false, error: 'invalid_hash_format' };
  }

  const authDateRaw = urlParams.get('auth_date');
  const authDate =
    authDateRaw !== null && /^\d+$/.test(authDateRaw) ? Number(authDateRaw) : NaN;
  if (!Number.isSafeInteger(authDate) || authDate <= 0) {
    return { isValid: false, error: 'invalid_auth_date' };
  }

  const nowUnix = options.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const maxAge = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (authDate > nowUnix + FUTURE_CLOCK_SKEW_SECONDS || nowUnix - authDate > maxAge) {
    return { isValid: false, error: 'expired_init_data' };
  }

  // Exclude `hash` and sort remaining pairs by key in code-point order
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of urlParams.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join('\n');

  const secretKey = await computeHmacSha256(
    textEncoder.encode('WebAppData'),
    cleanToken
  );
  const calculatedBytes = await computeHmacSha256(secretKey, dataCheckString);
  const receivedBytes = hexToBytes(receivedHash);

  if (!constantTimeEqual(calculatedBytes, receivedBytes)) {
    return { isValid: false, error: 'hash_mismatch' };
  }

  const userJson = urlParams.get('user');
  if (!userJson) {
    return { isValid: false, error: 'invalid_user_payload' };
  }

  let parsedUser: Record<string, unknown>;
  try {
    const candidate: unknown = JSON.parse(userJson);
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      return { isValid: false, error: 'invalid_user_payload' };
    }
    parsedUser = candidate as Record<string, unknown>;
  } catch {
    return { isValid: false, error: 'invalid_user_payload' };
  }

  const userId = parsedUser.id;
  const firstName =
    typeof parsedUser.first_name === 'string' ? parsedUser.first_name.trim() : '';

  if (
    typeof userId !== 'number' ||
    !Number.isSafeInteger(userId) ||
    userId <= 0 ||
    !firstName
  ) {
    return { isValid: false, error: 'invalid_user_payload' };
  }

  const lastName =
    typeof parsedUser.last_name === 'string' && parsedUser.last_name.trim().length > 0
      ? parsedUser.last_name.trim()
      : undefined;
  const username =
    typeof parsedUser.username === 'string' && parsedUser.username.trim().length > 0
      ? parsedUser.username.trim()
      : undefined;
  const languageCode =
    typeof parsedUser.language_code === 'string' &&
    parsedUser.language_code.trim().length > 0
      ? parsedUser.language_code.trim()
      : undefined;
  const allowsWriteToPm =
    typeof parsedUser.allows_write_to_pm === 'boolean'
      ? parsedUser.allows_write_to_pm
      : undefined;
  const queryId = urlParams.get('query_id') ?? undefined;

  return {
    isValid: true,
    user: {
      id: userId,
      firstName,
      lastName,
      fullName: lastName ? `${firstName} ${lastName}` : firstName,
      username,
      languageCode,
      ...(allowsWriteToPm !== undefined ? { allowsWriteToPm } : {}),
    },
    authDate,
    queryId,
  };
}

/**
 * Helper used in tests to sign an `initData` string using Web Crypto HMAC-SHA256.
 */
export async function signEitaaInitDataWebCrypto(
  params: Record<string, string>,
  botToken: string
): Promise<string> {
  const entries = Object.entries(params).filter(([k]) => k !== 'hash');
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = await computeHmacSha256(
    textEncoder.encode('WebAppData'),
    botToken
  );
  const hashBytes = await computeHmacSha256(secretKey, dataCheckString);

  const search = new URLSearchParams(entries);
  search.set('hash', bytesToHex(hashBytes));
  return search.toString();
}
