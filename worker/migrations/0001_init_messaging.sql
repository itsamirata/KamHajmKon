-- KamHajmKon Eitaa Direct Messaging & Smart Reminder Schema (Cloudflare D1 / SQLite)
-- Apply with:
--   npx wrangler d1 migrations apply kamhajmkon-db --remote
-- (Or --local for local Wrangler testing)

CREATE TABLE IF NOT EXISTS eitaa_users (
  eitaa_user_id TEXT PRIMARY KEY,
  first_name TEXT NOT NULL,
  last_name TEXT,
  username TEXT,
  language_code TEXT,

  -- Shared permission for both welcome message and periodic reminders
  write_access_status TEXT NOT NULL DEFAULT 'unknown'
    CHECK (write_access_status IN ('unknown', 'granted', 'denied', 'revoked')),
  write_access_source TEXT NOT NULL DEFAULT 'unknown',
  write_access_updated_at INTEGER,

  -- User preference for periodic inactivity reminders
  reminders_enabled INTEGER NOT NULL DEFAULT 1
    CHECK (reminders_enabled IN (0, 1)),

  -- One-time welcome message state
  welcome_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (welcome_status IN ('pending', 'sending', 'sent', 'failed')),
  welcome_sent_at INTEGER,
  welcome_attempts INTEGER NOT NULL DEFAULT 0,
  welcome_claim_token TEXT,
  welcome_claim_until INTEGER,
  welcome_last_error TEXT,

  -- Real server-recorded activity tracking
  last_activity_at INTEGER NOT NULL,
  activity_source TEXT NOT NULL DEFAULT 'open',

  -- Inactivity reminder cycle (max 3 reminders per inactivity period, 48-72h apart)
  reminder_count INTEGER NOT NULL DEFAULT 0,
  next_reminder_at INTEGER,
  last_reminder_sent_at INTEGER,
  reminder_claim_token TEXT,
  reminder_claim_until INTEGER,
  reminder_attempts INTEGER NOT NULL DEFAULT 0,
  reminder_last_error TEXT,
  reminder_next_retry_at INTEGER,

  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS messaging_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  eitaa_user_id TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('welcome', 'reminder')),
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'permanent_error')),
  error_code TEXT,
  attempt_number INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (eitaa_user_id) REFERENCES eitaa_users (eitaa_user_id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_eitaa_users_reminder_due
  ON eitaa_users (reminders_enabled, write_access_status, reminder_count, next_reminder_at);

CREATE INDEX IF NOT EXISTS idx_eitaa_users_welcome_pending
  ON eitaa_users (write_access_status, welcome_status);

CREATE INDEX IF NOT EXISTS idx_messaging_events_user_time
  ON messaging_events (eitaa_user_id, created_at);
