import crypto from 'node:crypto';

export interface VerifiedEitaaUser {
  id: number;
  firstName: string;
  lastName?: string;
  fullName: string;
  username?: string;
  languageCode?: string;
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

/**
 * Validates raw Eitaa Mini App `initData` string on the server side using
 * the official HMAC-SHA256 verification specification:
 *   secret_key = HMAC-SHA256(key="WebAppData", message=bot_token)
 *   calculated_hash = HMAC-SHA256(key=secret_key, message=data_check_string)
 * Uses constant-time comparison and checks `auth_date` freshness.
 */
export function verifyEitaaInitData(
  initDataRaw: unknown,
  botToken: string | undefined,
  options: VerifyOptions = {}
): VerifyInitDataResult {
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
  const authDate = authDateRaw !== null && /^\d+$/.test(authDateRaw) ? Number(authDateRaw) : NaN;
  if (!Number.isSafeInteger(authDate) || authDate <= 0) {
    return { isValid: false, error: 'invalid_auth_date' };
  }

  const nowUnix = options.nowUnixSeconds ?? Math.floor(Date.now() / 1000);
  const maxAge = options.maxAgeSeconds ?? DEFAULT_MAX_AGE_SECONDS;
  if (authDate > nowUnix + FUTURE_CLOCK_SKEW_SECONDS || nowUnix - authDate > maxAge) {
    return { isValid: false, error: 'expired_init_data' };
  }

  // Exclude hash and sort remaining pairs alphabetically by key (code-point order)
  const pairs: Array<[string, string]> = [];
  for (const [key, value] of urlParams.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));

  const dataCheckString = pairs.map(([key, value]) => `${key}=${value}`).join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(cleanToken, 'utf8')
    .digest();

  const calculatedHashHex = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString, 'utf8')
    .digest('hex');

  const expectedBuffer = Buffer.from(calculatedHashHex, 'hex');
  const receivedBuffer = Buffer.from(receivedHash.toLowerCase(), 'hex');

  if (
    expectedBuffer.length !== receivedBuffer.length ||
    !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
  ) {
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

  if (typeof userId !== 'number' || !Number.isSafeInteger(userId) || userId <= 0 || !firstName) {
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
    typeof parsedUser.language_code === 'string' && parsedUser.language_code.trim().length > 0
      ? parsedUser.language_code.trim()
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
    },
    authDate,
    queryId,
  };
}

/**
 * Helper used in tests and local simulation scripts to sign an initData string
 * using the exact same Eitaa HMAC-SHA256 algorithm.
 */
export function signEitaaInitDataForTest(
  params: Record<string, string>,
  botToken: string
): string {
  const entries = Object.entries(params).filter(([k]) => k !== 'hash');
  entries.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const dataCheckString = entries.map(([k, v]) => `${k}=${v}`).join('\n');

  const secretKey = crypto
    .createHmac('sha256', 'WebAppData')
    .update(botToken, 'utf8')
    .digest();
  const hash = crypto
    .createHmac('sha256', secretKey)
    .update(dataCheckString, 'utf8')
    .digest('hex');

  const search = new URLSearchParams(entries);
  search.set('hash', hash);
  return search.toString();
}
