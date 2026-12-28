export type EitaaColorScheme = 'light' | 'dark';

export interface EitaaThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
}

export interface EitaaBackButton {
  isVisible: boolean;
  show: () => void;
  hide: () => void;
  onClick: (callback: () => void) => void;
  offClick: (callback: () => void) => void;
}

export interface EitaaHapticFeedback {
  impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
  selectionChanged?: () => void;
}

export interface EitaaDownloadFileParams {
  url: string;
  file_name?: string;
}

export interface EitaaWebApp {
  initData: string;
  /** Unverified client-side data — NEVER trust for identity, auth, or security decisions. */
  initDataUnsafe: Record<string, unknown>;
  version: string;
  platform: string;
  colorScheme: EitaaColorScheme;
  themeParams: EitaaThemeParams;
  isExpanded: boolean;
  isActive?: boolean;
  viewportHeight?: number;
  headerColor?: string;
  backgroundColor?: string;
  isVerticalSwipesEnabled?: boolean;
  BackButton: EitaaBackButton;
  HapticFeedback?: EitaaHapticFeedback;
  ready: () => void;
  expand: () => void;
  close: () => void;
  enableVerticalSwipes?: () => void;
  disableVerticalSwipes?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent: (eventType: string, eventHandler: (...args: unknown[]) => void) => void;
  offEvent: (eventType: string, eventHandler: (...args: unknown[]) => void) => void;
  isVersionAtLeast?: (version: string) => boolean;
  openLink?: (url: string, options?: { try_instant_view?: boolean }) => void;
  openEitaaLink?: (url: string) => void;
  downloadFile?: (params: EitaaDownloadFileParams, callback?: (accepted: boolean) => void) => void;
  requestWriteAccess?: (callback?: (granted: boolean) => void) => void;
}

declare global {
  interface Window {
    Eitaa?: {
      WebApp?: EitaaWebApp;
    };
  }
}

export type EitaaWriteAccessStatus = 'unknown' | 'granted' | 'denied' | 'revoked';
export type EitaaWelcomeStatus = 'pending' | 'sending' | 'sent' | 'failed';

export interface EitaaMessagingState {
  writeAccessStatus: EitaaWriteAccessStatus;
  remindersEnabled: boolean;
  welcomeStatus: EitaaWelcomeStatus;
  configured: boolean;
}

export interface VerifiedEitaaUser {
  id: number;
  firstName: string;
  lastName?: string;
  fullName: string;
  username?: string;
  languageCode?: string;
  allowsWriteToPm?: boolean;
}
