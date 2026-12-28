import type {
  ActivitySource,
  D1Database,
  UserMessagingState,
  WelcomeStatus,
  WriteAccessStatus,
} from './types.ts';

export const MIN_REMINDER_INTERVAL_SEC = 48 * 3600; // 2 days
export const MAX_REMINDER_INTERVAL_SEC = 72 * 3600; // 3 days
export const MAX_REMINDERS_PER_INACTIVITY_CYCLE = 3;
export const CLAIM_LEASE_SEC = 5 * 60; // 5 minutes
export const MAX_WELCOME_ATTEMPTS = 5;
export const MAX_REMINDER_ATTEMPTS_PER_STEP = 5;
export const DEFAULT_CRON_BATCH_LIMIT = 25;

export interface EitaaUserRow {
  eitaa_user_id: string;
  first_name: string;
  last_name: string | null;
  username: string | null;
  language_code: string | null;
  write_access_status: WriteAccessStatus;
  write_access_source: string;
  write_access_updated_at: number | null;
  reminders_enabled: number;
  welcome_status: WelcomeStatus;
  welcome_sent_at: number | null;
  welcome_attempts: number;
  welcome_claim_token: string | null;
  welcome_claim_until: number | null;
  welcome_last_error: string | null;
  last_activity_at: number;
  activity_source: string;
  reminder_count: number;
  next_reminder_at: number | null;
  last_reminder_sent_at: number | null;
  reminder_claim_token: string | null;
  reminder_claim_until: number | null;
  reminder_attempts: number;
  reminder_last_error: string | null;
  reminder_next_retry_at: number | null;
  created_at: number;
  updated_at: number;
}

/**
 * Computes a variable reminder delay between 48 and 72 hours (inclusive).
 * Uses `randomFn` (in [0, 1)) so unit tests can verify deterministic bounds.
 */
export function computeNextReminderDelaySeconds(
  randomFn: () => number = () => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] / 0x1_0000_0000;
  }
): number {
  const raw = randomFn();
  const clamped = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 0.5;
  return Math.floor(
    MIN_REMINDER_INTERVAL_SEC +
      clamped * (MAX_REMINDER_INTERVAL_SEC - MIN_REMINDER_INTERVAL_SEC)
  );
}

/**
 * Computes exponential backoff (capped at 24h) for retryable delivery errors.
 */
export function computeRetryBackoffSeconds(
  attemptNumber: number,
  kind: 'rate_or_credit' | 'transient'
): number {
  const base = kind === 'rate_or_credit' ? 6 * 3600 : 15 * 60;
  const step = Math.max(0, Math.min(6, attemptNumber - 1));
  return Math.min(24 * 3600, base * Math.pow(2, step));
}

export function generateClaimToken(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

export function rowToMessagingState(row: EitaaUserRow | null): UserMessagingState {
  if (!row) {
    return {
      writeAccessStatus: 'unknown',
      remindersEnabled: true,
      welcomeStatus: 'pending',
      configured: true,
    };
  }
  return {
    writeAccessStatus: row.write_access_status,
    remindersEnabled: row.reminders_enabled === 1,
    welcomeStatus: row.welcome_status,
    configured: true,
  };
}

export interface UpsertVerifiedUserInput {
  userId: string;
  firstName: string;
  lastName?: string;
  username?: string;
  languageCode?: string;
  allowsWriteToPm?: boolean;
  nowUnix: number;
  randomFn?: () => number;
}

/**
 * Upserts a verified Eitaa user on authenticated open, records real activity,
 * resets the inactivity reminder cycle, and updates write access ONLY when
 * `initData` explicitly reports `allows_write_to_pm === true` (or initializes it).
 */
export async function upsertVerifiedUserOnAuth(
  db: D1Database,
  input: UpsertVerifiedUserInput
): Promise<EitaaUserRow | null> {
  const initialWriteAccess: WriteAccessStatus =
    input.allowsWriteToPm === true ? 'granted' : 'unknown';
  const initialWriteSource =
    input.allowsWriteToPm === true ? 'init_data' : 'unknown';
  const nextReminderAt =
    input.nowUnix + computeNextReminderDelaySeconds(input.randomFn);

  const existing = await db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
    .bind(input.userId)
    .first<EitaaUserRow>();

  if (!existing) {
    await db
      .prepare(
        `INSERT INTO eitaa_users (
          eitaa_user_id, first_name, last_name, username, language_code,
          write_access_status, write_access_source, write_access_updated_at,
          reminders_enabled, welcome_status, welcome_sent_at, welcome_attempts,
          last_activity_at, activity_source,
          reminder_count, next_reminder_at,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', NULL, 0, ?, 'open', 0, ?, ?, ?)
        ON CONFLICT(eitaa_user_id) DO NOTHING`
      )
      .bind(
        input.userId,
        input.firstName,
        input.lastName ?? null,
        input.username ?? null,
        input.languageCode ?? null,
        initialWriteAccess,
        initialWriteSource,
        input.allowsWriteToPm === true ? input.nowUnix : null,
        input.nowUnix,
        nextReminderAt,
        input.nowUnix,
        input.nowUnix
      )
      .run();
  } else {
    // Only upgrade write access to 'granted' when initData explicitly confirms it.
    // Never downgrade a previously granted sdk_callback status just because a stale
    // initData payload still contains allows_write_to_pm: false.
    const shouldPromoteWriteAccess =
      input.allowsWriteToPm === true && existing.write_access_status !== 'granted';

    await db
      .prepare(
        `UPDATE eitaa_users
         SET first_name = ?,
             last_name = ?,
             username = ?,
             language_code = ?,
             write_access_status = CASE WHEN ? = 1 THEN 'granted' ELSE write_access_status END,
             write_access_source = CASE WHEN ? = 1 THEN 'init_data' ELSE write_access_source END,
             write_access_updated_at = CASE WHEN ? = 1 THEN ? ELSE write_access_updated_at END,
             last_activity_at = ?,
             activity_source = 'open',
             reminder_count = 0,
             reminder_attempts = 0,
             reminder_last_error = NULL,
             reminder_next_retry_at = NULL,
             reminder_claim_token = NULL,
             reminder_claim_until = NULL,
             next_reminder_at = CASE WHEN reminders_enabled = 1 THEN ? ELSE NULL END,
             updated_at = ?
         WHERE eitaa_user_id = ?`
      )
      .bind(
        input.firstName,
        input.lastName ?? null,
        input.username ?? null,
        input.languageCode ?? null,
        shouldPromoteWriteAccess ? 1 : 0,
        shouldPromoteWriteAccess ? 1 : 0,
        shouldPromoteWriteAccess ? 1 : 0,
        input.nowUnix,
        input.nowUnix,
        nextReminderAt,
        input.nowUnix,
        input.userId
      )
      .run();
  }

  return db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
    .bind(input.userId)
    .first<EitaaUserRow>();
}

/**
 * Records shared write-access permission returned by Eitaa's `requestWriteAccess`.
 */
export async function updateWriteAccessStatus(
  db: D1Database,
  userId: string,
  granted: boolean,
  nowUnix: number,
  randomFn?: () => number
): Promise<EitaaUserRow | null> {
  const nextStatus: WriteAccessStatus = granted ? 'granted' : 'denied';
  const nextReminderAt = granted
    ? nowUnix + computeNextReminderDelaySeconds(randomFn)
    : null;

  await db
    .prepare(
      `UPDATE eitaa_users
       SET write_access_status = ?,
           write_access_source = 'sdk_callback',
           write_access_updated_at = ?,
           next_reminder_at = CASE
             WHEN ? = 'granted' AND reminders_enabled = 1 AND next_reminder_at IS NULL THEN ?
             WHEN ? = 'granted' THEN next_reminder_at
             ELSE NULL
           END,
           reminder_claim_token = CASE WHEN ? != 'granted' THEN NULL ELSE reminder_claim_token END,
           reminder_claim_until = CASE WHEN ? != 'granted' THEN NULL ELSE reminder_claim_until END,
           updated_at = ?
       WHERE eitaa_user_id = ?`
    )
    .bind(
      nextStatus,
      nowUnix,
      nextStatus,
      nextReminderAt,
      nextStatus,
      nextStatus,
      nextStatus,
      nowUnix,
      userId
    )
    .run();

  return db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
    .bind(userId)
    .first<EitaaUserRow>();
}

/**
 * Records real server-verified user activity and resets the inactivity reminder cycle.
 */
export async function recordUserActivity(
  db: D1Database,
  userId: string,
  source: ActivitySource,
  nowUnix: number,
  randomFn?: () => number
): Promise<EitaaUserRow | null> {
  const nextReminderAt = nowUnix + computeNextReminderDelaySeconds(randomFn);

  await db
    .prepare(
      `UPDATE eitaa_users
       SET last_activity_at = ?,
           activity_source = ?,
           reminder_count = 0,
           reminder_attempts = 0,
           reminder_last_error = NULL,
           reminder_next_retry_at = NULL,
           reminder_claim_token = NULL,
           reminder_claim_until = NULL,
           next_reminder_at = CASE WHEN reminders_enabled = 1 THEN ? ELSE NULL END,
           updated_at = ?
       WHERE eitaa_user_id = ?`
    )
    .bind(nowUnix, source, nextReminderAt, nowUnix, userId)
    .run();

  return db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
    .bind(userId)
    .first<EitaaUserRow>();
}

/**
 * Updates user's preference for periodic inactivity reminders.
 */
export async function updateRemindersEnabled(
  db: D1Database,
  userId: string,
  enabled: boolean,
  nowUnix: number,
  randomFn?: () => number
): Promise<EitaaUserRow | null> {
  const nextReminderAt = enabled
    ? nowUnix + computeNextReminderDelaySeconds(randomFn)
    : null;

  await db
    .prepare(
      `UPDATE eitaa_users
       SET reminders_enabled = ?,
           reminder_count = CASE WHEN ? = 1 THEN 0 ELSE reminder_count END,
           reminder_attempts = 0,
           reminder_last_error = NULL,
           reminder_next_retry_at = NULL,
           reminder_claim_token = NULL,
           reminder_claim_until = NULL,
           next_reminder_at = CASE
             WHEN ? = 1 THEN ?
             ELSE NULL
           END,
           updated_at = ?
       WHERE eitaa_user_id = ?`
    )
    .bind(
      enabled ? 1 : 0,
      enabled ? 1 : 0,
      enabled ? 1 : 0,
      nextReminderAt,
      nowUnix,
      userId
    )
    .run();

  return db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ?')
    .bind(userId)
    .first<EitaaUserRow>();
}

export interface ClaimedWelcomeRow {
  user: EitaaUserRow;
  claimToken: string;
}

/**
 * Atomically claims the one-time welcome message for a user.
 * Guarantees two concurrent requests can never send duplicate welcome messages.
 */
export async function claimWelcomeMessage(
  db: D1Database,
  userId: string,
  nowUnix: number
): Promise<ClaimedWelcomeRow | null> {
  const claimToken = generateClaimToken();
  const claimUntil = nowUnix + CLAIM_LEASE_SEC;

  const updateRes = await db
    .prepare(
      `UPDATE eitaa_users
       SET welcome_status = 'sending',
           welcome_claim_token = ?,
           welcome_claim_until = ?,
           welcome_attempts = welcome_attempts + 1,
           updated_at = ?
       WHERE eitaa_user_id = ?
         AND write_access_status = 'granted'
         AND welcome_sent_at IS NULL
         AND welcome_attempts < ?
         AND (
           welcome_status IN ('pending', 'failed')
           OR (welcome_status = 'sending' AND (welcome_claim_until IS NULL OR welcome_claim_until < ?))
         )`
    )
    .bind(claimToken, claimUntil, nowUnix, userId, MAX_WELCOME_ATTEMPTS, nowUnix)
    .run();

  if (!updateRes.meta?.changes || updateRes.meta.changes < 1) {
    return null;
  }

  const user = await db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ? AND welcome_claim_token = ?')
    .bind(userId, claimToken)
    .first<EitaaUserRow>();

  return user ? { user, claimToken } : null;
}

export async function recordMessagingEvent(
  db: D1Database,
  params: {
    userId: string;
    eventType: 'welcome' | 'reminder';
    idempotencyKey: string;
    status: 'sent' | 'failed' | 'permanent_error';
    errorCode?: string | null;
    attemptNumber: number;
    nowUnix: number;
  }
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO messaging_events (
        eitaa_user_id, event_type, idempotency_key, status, error_code, attempt_number, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(idempotency_key) DO UPDATE SET
        status = excluded.status,
        error_code = excluded.error_code,
        attempt_number = excluded.attempt_number,
        created_at = excluded.created_at`
    )
    .bind(
      params.userId,
      params.eventType,
      params.idempotencyKey,
      params.status,
      params.errorCode ?? null,
      params.attemptNumber,
      params.nowUnix
    )
    .run();
}

export async function finalizeWelcomeSent(
  db: D1Database,
  userId: string,
  claimToken: string,
  attemptNumber: number,
  nowUnix: number
): Promise<void> {
  await db
    .prepare(
      `UPDATE eitaa_users
       SET welcome_status = 'sent',
           welcome_sent_at = ?,
           welcome_claim_token = NULL,
           welcome_claim_until = NULL,
           welcome_last_error = NULL,
           updated_at = ?
       WHERE eitaa_user_id = ? AND welcome_claim_token = ?`
    )
    .bind(nowUnix, nowUnix, userId, claimToken)
    .run();

  await recordMessagingEvent(db, {
    userId,
    eventType: 'welcome',
    idempotencyKey: `welcome:${userId}`,
    status: 'sent',
    attemptNumber,
    nowUnix,
  });
}

export async function finalizeWelcomeFailed(
  db: D1Database,
  userId: string,
  claimToken: string,
  attemptNumber: number,
  errorCode: string,
  revokeWriteAccess: boolean,
  nowUnix: number
): Promise<void> {
  await db
    .prepare(
      `UPDATE eitaa_users
       SET welcome_status = 'failed',
           welcome_claim_token = NULL,
           welcome_claim_until = NULL,
           welcome_last_error = ?,
           write_access_status = CASE WHEN ? = 1 THEN 'revoked' ELSE write_access_status END,
           write_access_updated_at = CASE WHEN ? = 1 THEN ? ELSE write_access_updated_at END,
           next_reminder_at = CASE WHEN ? = 1 THEN NULL ELSE next_reminder_at END,
           updated_at = ?
       WHERE eitaa_user_id = ? AND welcome_claim_token = ?`
    )
    .bind(
      errorCode,
      revokeWriteAccess ? 1 : 0,
      revokeWriteAccess ? 1 : 0,
      nowUnix,
      revokeWriteAccess ? 1 : 0,
      nowUnix,
      userId,
      claimToken
    )
    .run();

  await recordMessagingEvent(db, {
    userId,
    eventType: 'welcome',
    idempotencyKey: `welcome:${userId}:attempt:${attemptNumber}`,
    status: revokeWriteAccess ? 'permanent_error' : 'failed',
    errorCode,
    attemptNumber,
    nowUnix,
  });
}

export async function listDueReminderUserIds(
  db: D1Database,
  nowUnix: number,
  limit: number = DEFAULT_CRON_BATCH_LIMIT
): Promise<string[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
  const minInactiveBefore = nowUnix - MIN_REMINDER_INTERVAL_SEC;

  const res = await db
    .prepare(
      `SELECT eitaa_user_id
       FROM eitaa_users
       WHERE reminders_enabled = 1
         AND write_access_status = 'granted'
         AND reminder_count < ?
         AND next_reminder_at IS NOT NULL
         AND next_reminder_at <= ?
         AND last_activity_at <= ?
         AND (reminder_next_retry_at IS NULL OR reminder_next_retry_at <= ?)
         AND (reminder_claim_until IS NULL OR reminder_claim_until < ?)
         AND reminder_attempts < ?
       ORDER BY next_reminder_at ASC
       LIMIT ?`
    )
    .bind(
      MAX_REMINDERS_PER_INACTIVITY_CYCLE,
      nowUnix,
      minInactiveBefore,
      nowUnix,
      nowUnix,
      MAX_REMINDER_ATTEMPTS_PER_STEP,
      safeLimit
    )
    .all<{ eitaa_user_id: string }>();

  return (res.results ?? []).map((row) => row.eitaa_user_id);
}

export async function listPendingWelcomeUserIds(
  db: D1Database,
  nowUnix: number,
  limit: number = DEFAULT_CRON_BATCH_LIMIT
): Promise<string[]> {
  const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));

  const res = await db
    .prepare(
      `SELECT eitaa_user_id
       FROM eitaa_users
       WHERE write_access_status = 'granted'
         AND welcome_sent_at IS NULL
         AND welcome_attempts < ?
         AND (
           welcome_status IN ('pending', 'failed')
           OR (welcome_status = 'sending' AND (welcome_claim_until IS NULL OR welcome_claim_until < ?))
         )
       ORDER BY created_at ASC
       LIMIT ?`
    )
    .bind(MAX_WELCOME_ATTEMPTS, nowUnix, safeLimit)
    .all<{ eitaa_user_id: string }>();

  return (res.results ?? []).map((row) => row.eitaa_user_id);
}

export async function claimReminderMessage(
  db: D1Database,
  userId: string,
  nowUnix: number
): Promise<ClaimedWelcomeRow | null> {
  const claimToken = generateClaimToken();
  const claimUntil = nowUnix + CLAIM_LEASE_SEC;
  const minInactiveBefore = nowUnix - MIN_REMINDER_INTERVAL_SEC;

  const updateRes = await db
    .prepare(
      `UPDATE eitaa_users
       SET reminder_claim_token = ?,
           reminder_claim_until = ?,
           reminder_attempts = reminder_attempts + 1,
           updated_at = ?
       WHERE eitaa_user_id = ?
         AND reminders_enabled = 1
         AND write_access_status = 'granted'
         AND reminder_count < ?
         AND next_reminder_at IS NOT NULL
         AND next_reminder_at <= ?
         AND last_activity_at <= ?
         AND (reminder_next_retry_at IS NULL OR reminder_next_retry_at <= ?)
         AND (reminder_claim_until IS NULL OR reminder_claim_until < ?)
         AND reminder_attempts < ?`
    )
    .bind(
      claimToken,
      claimUntil,
      nowUnix,
      userId,
      MAX_REMINDERS_PER_INACTIVITY_CYCLE,
      nowUnix,
      minInactiveBefore,
      nowUnix,
      nowUnix,
      MAX_REMINDER_ATTEMPTS_PER_STEP
    )
    .run();

  if (!updateRes.meta?.changes || updateRes.meta.changes < 1) {
    return null;
  }

  const user = await db
    .prepare('SELECT * FROM eitaa_users WHERE eitaa_user_id = ? AND reminder_claim_token = ?')
    .bind(userId, claimToken)
    .first<EitaaUserRow>();

  return user ? { user, claimToken } : null;
}

export async function finalizeReminderSent(
  db: D1Database,
  user: EitaaUserRow,
  claimToken: string,
  nowUnix: number,
  randomFn?: () => number
): Promise<void> {
  const newCount = user.reminder_count + 1;
  const nextReminderAt =
    newCount >= MAX_REMINDERS_PER_INACTIVITY_CYCLE
      ? null
      : nowUnix + computeNextReminderDelaySeconds(randomFn);

  await db
    .prepare(
      `UPDATE eitaa_users
       SET reminder_count = ?,
           last_reminder_sent_at = ?,
           next_reminder_at = ?,
           reminder_attempts = 0,
           reminder_last_error = NULL,
           reminder_next_retry_at = NULL,
           reminder_claim_token = NULL,
           reminder_claim_until = NULL,
           updated_at = ?
       WHERE eitaa_user_id = ? AND reminder_claim_token = ?`
    )
    .bind(newCount, nowUnix, nextReminderAt, nowUnix, user.eitaa_user_id, claimToken)
    .run();

  await recordMessagingEvent(db, {
    userId: user.eitaa_user_id,
    eventType: 'reminder',
    idempotencyKey: `reminder:${user.eitaa_user_id}:${user.last_activity_at}:${newCount}`,
    status: 'sent',
    attemptNumber: user.reminder_attempts,
    nowUnix,
  });
}

export async function finalizeReminderFailed(
  db: D1Database,
  user: EitaaUserRow,
  claimToken: string,
  errorCode: string,
  failureKind: 'permanent_permission' | 'retryable_rate_or_credit' | 'retryable_transient' | 'invalid_request',
  nowUnix: number
): Promise<void> {
  const revoke = failureKind === 'permanent_permission';
  const nextRetryAt = revoke
    ? null
    : nowUnix +
      computeRetryBackoffSeconds(
        user.reminder_attempts,
        failureKind === 'retryable_rate_or_credit' ? 'rate_or_credit' : 'transient'
      );

  await db
    .prepare(
      `UPDATE eitaa_users
       SET reminder_last_error = ?,
           reminder_next_retry_at = ?,
           reminder_claim_token = NULL,
           reminder_claim_until = NULL,
           write_access_status = CASE WHEN ? = 1 THEN 'revoked' ELSE write_access_status END,
           write_access_updated_at = CASE WHEN ? = 1 THEN ? ELSE write_access_updated_at END,
           next_reminder_at = CASE WHEN ? = 1 THEN NULL ELSE next_reminder_at END,
           updated_at = ?
       WHERE eitaa_user_id = ? AND reminder_claim_token = ?`
    )
    .bind(
      errorCode,
      nextRetryAt,
      revoke ? 1 : 0,
      revoke ? 1 : 0,
      nowUnix,
      revoke ? 1 : 0,
      nowUnix,
      user.eitaa_user_id,
      claimToken
    )
    .run();

  await recordMessagingEvent(db, {
    userId: user.eitaa_user_id,
    eventType: 'reminder',
    idempotencyKey: `reminder:${user.eitaa_user_id}:${user.last_activity_at}:${user.reminder_count + 1}:attempt:${user.reminder_attempts}`,
    status: revoke ? 'permanent_error' : 'failed',
    errorCode,
    attemptNumber: user.reminder_attempts,
    nowUnix,
  });
}
