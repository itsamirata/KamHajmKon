import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_PALETTE_ID,
  DEFAULT_THEME,
  getPalette,
  resolvePaletteId,
  type UnitherPaletteDefinition,
  type UnitherPaletteId,
  type UnitherTheme,
} from '../tokens/colors.ts';
import {
  applyUnitherTheme,
  DEFAULT_STORAGE_KEY,
  loadStoredThemeState,
  saveStoredThemeState,
} from './applyTheme.ts';

export interface UnitherContextValue {
  theme: UnitherTheme;
  palette: UnitherPaletteId;
  paletteMeta: UnitherPaletteDefinition;
  isDark: boolean;
  setTheme: (theme: UnitherTheme) => void;
  toggleTheme: () => void;
  setPalette: (palette: UnitherPaletteId) => void;
}

const UnitherContext = createContext<UnitherContextValue | null>(null);

export interface UnitherProviderProps {
  children: ReactNode;
  defaultTheme?: UnitherTheme;
  defaultPalette?: UnitherPaletteId;
  /** Set to false to disable localStorage persistence */
  persist?: boolean;
  storageKey?: string;
}

/**
 * Provides theme (dark/light) and palette (6 curated palettes) state globally
 * and synchronizes `html.dark`, `data-palette`, and `meta[name="theme-color"]`.
 */
export function UnitherProvider({
  children,
  defaultTheme = DEFAULT_THEME,
  defaultPalette = DEFAULT_PALETTE_ID,
  persist = true,
  storageKey = DEFAULT_STORAGE_KEY,
}: UnitherProviderProps) {
  const [state, setState] = useState(() =>
    persist
      ? loadStoredThemeState(storageKey, defaultTheme, defaultPalette)
      : { theme: defaultTheme, palette: resolvePaletteId(defaultPalette) }
  );

  useEffect(() => {
    applyUnitherTheme(state.theme, state.palette);
    if (persist) {
      saveStoredThemeState(state, storageKey);
    }
  }, [state, persist, storageKey]);

  const setTheme = useCallback((theme: UnitherTheme) => {
    setState((prev) => (prev.theme === theme ? prev : { ...prev, theme }));
  }, []);

  const toggleTheme = useCallback(() => {
    setState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  }, []);

  const setPalette = useCallback((palette: UnitherPaletteId) => {
    const safe = resolvePaletteId(palette);
    setState((prev) => (prev.palette === safe ? prev : { ...prev, palette: safe }));
  }, []);

  const value = useMemo<UnitherContextValue>(
    () => ({
      theme: state.theme,
      palette: state.palette,
      paletteMeta: getPalette(state.palette),
      isDark: state.theme === 'dark',
      setTheme,
      toggleTheme,
      setPalette,
    }),
    [state.theme, state.palette, setTheme, toggleTheme, setPalette]
  );

  return <UnitherContext.Provider value={value}>{children}</UnitherContext.Provider>;
}

export function useUnitherTheme(): UnitherContextValue {
  const ctx = useContext(UnitherContext);
  if (!ctx) {
    throw new Error('useUnitherTheme must be used inside a <UnitherProvider>.');
  }
  return ctx;
}
