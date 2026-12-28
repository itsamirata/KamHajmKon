/**
 * Minimal ambient Cloudflare Workers & D1 type definitions so
 * `npm run typecheck:worker` passes cleanly without extra npm dependencies.
 */

export interface D1Meta {
  changes?: number;
  last_row_id?: number;
  duration?: number;
}

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: D1Meta;
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(column?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
}

export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
  exec(query: string): Promise<{ count: number; duration: number }>;
}

export interface ScheduledController {
  scheduledTime: number;
  cron: string;
  noRetry(): void;
}

export interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface WorkerEnv {
  /** Secret token obtained from @myminiapp_app in Eitaa (configure as encrypted Secret in Cloudflare) */
  EITAA_BOT_TOKEN?: string;
  /** Optional max age for signed initData payload in seconds (defaults to 86400 = 24 hours) */
  EITAA_INIT_DATA_MAX_AGE_SEC?: string;
  /** Comma-separated list of exact allowed browser origins for CORS (e.g. https://username.github.io) */
  ALLOWED_ORIGINS?: string;
  /** Optional Cloudflare D1 database binding for welcome & reminder messaging */
  DB?: D1Database;
  /** Optional override for Eitaa sendMessage API base URL (defaults to https://eitaayar.ir/api/app/sendMessage) */
  EITAA_SEND_MESSAGE_URL?: string;
}

export type WriteAccessStatus = 'unknown' | 'granted' | 'denied' | 'revoked';
export type WelcomeStatus = 'pending' | 'sending' | 'sent' | 'failed';
export type ActivitySource = 'open' | 'compression';

export interface UserMessagingState {
  writeAccessStatus: WriteAccessStatus;
  remindersEnabled: boolean;
  welcomeStatus: WelcomeStatus;
  configured: boolean;
}
