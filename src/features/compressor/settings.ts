import type {
  CompressionOptions,
  CompressorDefaults,
  OutputFormatOption,
} from '../../types/compressor.ts';
import { clampCompressionLevel } from './smartEngine.ts';

export const GUEST_SETTINGS_KEY = 'kamhajmkon_prefs_guest_v3';

export function getUserSettingsKey(verifiedUserId: number | null): string {
  return verifiedUserId && Number.isSafeInteger(verifiedUserId) && verifiedUserId > 0
    ? `kamhajmkon_prefs_eitaa_${verifiedUserId}_v3`
    : GUEST_SETTINGS_KEY;
}

export function getUserThemeKey(verifiedUserId: number | null): string {
  return verifiedUserId && Number.isSafeInteger(verifiedUserId) && verifiedUserId > 0
    ? `unither_ui_eitaa_${verifiedUserId}_v1`
    : 'unither_ui_settings_v1';
}

/**
 * Sensible defaults tuned for perceptual quality and practical size reduction:
 * - 'auto' lets the smart engine select AVIF/WebP/JPEG/PNG based on content & transparency
 * - 50% maps to balanced perceptual compression
 * - keepOriginalIfLarger guarantees we never needlessly inflate an already-optimized image
 */
export const DEFAULT_COMPRESSOR_SETTINGS: CompressorDefaults = {
  defaultFormat: 'auto',
  defaultCompressionLevel: 50,
  resizeEnabled: false,
  defaultWidth: null,
  defaultHeight: null,
  lockAspectRatio: true,
  preventUpscale: true,
  keepOriginalIfLarger: true,
  hapticEnabled: true,
};

const VALID_FORMATS = new Set<OutputFormatOption>([
  'auto',
  'original',
  'image/webp',
  'image/avif',
  'image/jpeg',
  'image/png',
]);

function parseOptionalDimension(value: unknown): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (value < 1 || value > 8192) return null;
  return Math.round(value);
}

export function loadCompressorDefaults(
  verifiedUserId: number | null = null
): CompressorDefaults {
  if (typeof window === 'undefined') return DEFAULT_COMPRESSOR_SETTINGS;
  try {
    const key = getUserSettingsKey(verifiedUserId);
    const raw = window.localStorage.getItem(key);
    if (!raw) return DEFAULT_COMPRESSOR_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<CompressorDefaults> | null;
    if (!parsed || typeof parsed !== 'object') return DEFAULT_COMPRESSOR_SETTINGS;

    const defaultFormat =
      typeof parsed.defaultFormat === 'string' &&
      VALID_FORMATS.has(parsed.defaultFormat as OutputFormatOption)
        ? (parsed.defaultFormat as OutputFormatOption)
        : DEFAULT_COMPRESSOR_SETTINGS.defaultFormat;

    const defaultCompressionLevel =
      typeof parsed.defaultCompressionLevel === 'number' &&
      Number.isFinite(parsed.defaultCompressionLevel)
        ? clampCompressionLevel(parsed.defaultCompressionLevel)
        : DEFAULT_COMPRESSOR_SETTINGS.defaultCompressionLevel;

    return {
      defaultFormat,
      defaultCompressionLevel,
      resizeEnabled:
        typeof parsed.resizeEnabled === 'boolean'
          ? parsed.resizeEnabled
          : DEFAULT_COMPRESSOR_SETTINGS.resizeEnabled,
      defaultWidth: parseOptionalDimension(parsed.defaultWidth),
      defaultHeight: parseOptionalDimension(parsed.defaultHeight),
      lockAspectRatio:
        typeof parsed.lockAspectRatio === 'boolean'
          ? parsed.lockAspectRatio
          : DEFAULT_COMPRESSOR_SETTINGS.lockAspectRatio,
      preventUpscale:
        typeof parsed.preventUpscale === 'boolean'
          ? parsed.preventUpscale
          : DEFAULT_COMPRESSOR_SETTINGS.preventUpscale,
      keepOriginalIfLarger:
        typeof parsed.keepOriginalIfLarger === 'boolean'
          ? parsed.keepOriginalIfLarger
          : DEFAULT_COMPRESSOR_SETTINGS.keepOriginalIfLarger,
      hapticEnabled:
        typeof parsed.hapticEnabled === 'boolean'
          ? parsed.hapticEnabled
          : DEFAULT_COMPRESSOR_SETTINGS.hapticEnabled,
    };
  } catch {
    return DEFAULT_COMPRESSOR_SETTINGS;
  }
}

export function saveCompressorDefaults(
  settings: CompressorDefaults,
  verifiedUserId: number | null = null
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      getUserSettingsKey(verifiedUserId),
      JSON.stringify(settings)
    );
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function mergeCompressionOptions(
  basic: { format: OutputFormatOption; compressionLevel: number },
  defaults: CompressorDefaults
): CompressionOptions {
  return {
    format: basic.format,
    compressionLevel: clampCompressionLevel(basic.compressionLevel),
    resizeEnabled: defaults.resizeEnabled,
    width: defaults.defaultWidth,
    height: defaults.defaultHeight,
    lockAspectRatio: defaults.lockAspectRatio,
    preventUpscale: defaults.preventUpscale,
    keepOriginalIfLarger: defaults.keepOriginalIfLarger,
  };
}
