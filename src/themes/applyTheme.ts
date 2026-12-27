import {
  DEFAULT_PALETTE_ID,
  DEFAULT_THEME,
  getPaletteCanvasHex,
  resolvePaletteId,
  type UnitherPaletteId,
  type UnitherTheme,
} from '../tokens/colors.ts';

export interface UnitherThemeState {
  theme: UnitherTheme;
  palette: UnitherPaletteId;
}

export const DEFAULT_STORAGE_KEY = 'unither_ui_settings_v1';

export function applyUnitherTheme(
  theme: UnitherTheme,
  palette: UnitherPaletteId
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const safePalette = resolvePaletteId(palette);

  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  root.setAttribute('data-palette', safePalette);

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', getPaletteCanvasHex(theme, safePalette));
  }
}

export function loadStoredThemeState(
  storageKey = DEFAULT_STORAGE_KEY,
  fallbackTheme: UnitherTheme = DEFAULT_THEME,
  fallbackPalette: UnitherPaletteId = DEFAULT_PALETTE_ID
): UnitherThemeState {
  if (typeof window === 'undefined') {
    return { theme: fallbackTheme, palette: fallbackPalette };
  }
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return { theme: fallbackTheme, palette: fallbackPalette };
    const parsed = JSON.parse(raw) as Partial<UnitherThemeState> | null;
    const theme: UnitherTheme =
      parsed?.theme === 'light' || parsed?.theme === 'dark' ? parsed.theme : fallbackTheme;
    const palette = resolvePaletteId(parsed?.palette ?? fallbackPalette);
    return { theme, palette };
  } catch {
    return { theme: fallbackTheme, palette: fallbackPalette };
  }
}

export function saveStoredThemeState(
  state: UnitherThemeState,
  storageKey = DEFAULT_STORAGE_KEY
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(state));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}
