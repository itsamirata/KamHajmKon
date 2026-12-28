import {
  claimReminderMessage,
  claimWelcomeMessage,
  DEFAULT_CRON_BATCH_LIMIT,
  finalizeReminderFailed,
  finalizeReminderSent,
  finalizeWelcomeFailed,
  finalizeWelcomeSent,
  listDueReminderUserIds,
  listPendingWelcomeUserIds,
} from './db.ts';
import {
  sanitizeRecipientName,
  sendEitaaDirectMessage,
} from './eitaaMessaging.ts';
import {
  formatReminderMessage,
  formatWelcomeMessage,
} from './messages/index.ts';
import type { WorkerEnv } from './types.ts';

export interface MessagingRuntimeOptions {
  nowUnix?: number;
  fetchImpl?: typeof fetch;
  randomFn?: () => number;
  batchLimit?: number;
}

export interface WelcomeAttemptResult {
  attempted: boolean;
  sent: boolean;
  errorCode?: string;
}

/**
 * Attempts to claim and deliver the one-time welcome message for a user.
 * Safe to invoke concurrently; D1 atomic claim guarantees at-most-once delivery.
 */
export async function trySendWelcomeMessage(
  env: WorkerEnv,
  userId: string,
  options: MessagingRuntimeOptions = {}
): Promise<WelcomeAttemptResult> {
  if (!env.DB || !env.EITAA_BOT_TOKEN?.trim()) {
    return { attempted: false, sent: false };
  }

  const nowUnix = options.nowUnix ?? Math.floor(Date.now() / 1000);
  const claimed = await claimWelcomeMessage(env.DB, userId, nowUnix);
  if (!claimed) {
    return { attempted: false, sent: false };
  }

  const safeName = sanitizeRecipientName(claimed.user.first_name);
  const text = formatWelcomeMessage(safeName);

  const outcome = await sendEitaaDirectMessage({
    botToken: env.EITAA_BOT_TOKEN,
    chatId: claimed.user.eitaa_user_id,
    text,
    endpointUrl: env.EITAA_SEND_MESSAGE_URL,
    fetchImpl: options.fetchImpl,
  });

  if (outcome.ok) {
    await finalizeWelcomeSent(
      env.DB,
      claimed.user.eitaa_user_id,
      claimed.claimToken,
      claimed.user.welcome_attempts,
      nowUnix
    );
    return { attempted: true, sent: true };
  }

  await finalizeWelcomeFailed(
    env.DB,
    claimed.user.eitaa_user_id,
    claimed.claimToken,
    claimed.user.welcome_attempts,
    outcome.errorCode,
    outcome.kind === 'permanent_permission',
    nowUnix
  );
  return { attempted: true, sent: false, errorCode: outcome.errorCode };
}

export interface CronRunSummary {
  skipped: boolean;
  welcomeSent: number;
  welcomeFailed: number;
  remindersSent: number;
  remindersFailed: number;
}

/**
 * Runs periodic delivery for:
 * 1) Any pending/retryable one-time welcome messages for users with write access.
 * 2) Due inactivity reminders (48-72h apart, max 3 per inactivity period).
 */
export async function processScheduledMessages(
  env: WorkerEnv,
  options: MessagingRuntimeOptions = {}
): Promise<CronRunSummary> {
  if (!env.DB || !env.EITAA_BOT_TOKEN?.trim()) {
    return {
      skipped: true,
      welcomeSent: 0,
      welcomeFailed: 0,
      remindersSent: 0,
      remindersFailed: 0,
    };
  }

  const nowUnix = options.nowUnix ?? Math.floor(Date.now() / 1000);
  const limit = options.batchLimit ?? DEFAULT_CRON_BATCH_LIMIT;

  let welcomeSent = 0;
  let welcomeFailed = 0;
  let remindersSent = 0;
  let remindersFailed = 0;

  // 1) Retry any pending one-time welcome messages
  const pendingWelcomeIds = await listPendingWelcomeUserIds(env.DB, nowUnix, limit);
  for (const userId of pendingWelcomeIds) {
    const res = await trySendWelcomeMessage(env, userId, {
      nowUnix,
      fetchImpl: options.fetchImpl,
      randomFn: options.randomFn,
    });
    if (res.attempted) {
      if (res.sent) welcomeSent += 1;
      else welcomeFailed += 1;
    }
  }

  // 2) Send due inactivity reminders (max 3 per inactivity period, 48-72h apart)
  const dueReminderIds = await listDueReminderUserIds(env.DB, nowUnix, limit);
  for (const userId of dueReminderIds) {
    const claimed = await claimReminderMessage(env.DB, userId, nowUnix);
    if (!claimed) continue;

    const reminderNumber = claimed.user.reminder_count + 1;
    const safeName = sanitizeRecipientName(claimed.user.first_name);
    const text = formatReminderMessage(reminderNumber, safeName);

    const outcome = await sendEitaaDirectMessage({
      botToken: env.EITAA_BOT_TOKEN,
      chatId: claimed.user.eitaa_user_id,
      text,
      endpointUrl: env.EITAA_SEND_MESSAGE_URL,
      fetchImpl: options.fetchImpl,
    });

    if (outcome.ok) {
      await finalizeReminderSent(
        env.DB,
        claimed.user,
        claimed.claimToken,
        nowUnix,
        options.randomFn
      );
      remindersSent += 1;
    } else {
      await finalizeReminderFailed(
        env.DB,
        claimed.user,
        claimed.claimToken,
        outcome.errorCode,
        outcome.kind,
        nowUnix
      );
      remindersFailed += 1;
    }
  }

  return {
    skipped: false,
    welcomeSent,
    welcomeFailed,
    remindersSent,
    remindersFailed,
  };
}
