import { toPersianDigits } from './persian.ts';

/**
 * Formats byte count accurately using binary units (1024) in concise Persian labels.
 */
export function formatFileSize(bytes: number, persianDigits = true): string {
  if (!Number.isFinite(bytes) || bytes < 0) return persianDigits ? '۰ بایت' : '0 B';
  if (bytes < 1024) {
    const val = Math.round(bytes);
    return persianDigits ? `${toPersianDigits(val)} بایت` : `${val} B`;
  }
  if (bytes < 1024 * 1024) {
    const kb = bytes / 1024;
    const formatted = kb >= 100 ? kb.toFixed(0) : kb.toFixed(1).replace(/\.0$/, '');
    return persianDigits ? `${toPersianDigits(formatted)} کیلوبایت` : `${formatted} KB`;
  }
  const mb = bytes / (1024 * 1024);
  const formatted = mb >= 100 ? mb.toFixed(0) : mb.toFixed(2).replace(/\.?0+$/, '');
  return persianDigits ? `${toPersianDigits(formatted)} مگابایت` : `${formatted} MB`;
}

/**
 * Calculates saved bytes and compression percentage.
 * Positive percent means size decreased; negative means file grew larger.
 */
export function calculateSavings(originalSize: number, compressedSize: number): {
  savedBytes: number;
  savedPercent: number;
} {
  if (!Number.isFinite(originalSize) || originalSize <= 0 || !Number.isFinite(compressedSize)) {
    return { savedBytes: 0, savedPercent: 0 };
  }
  const savedBytes = originalSize - compressedSize;
  const rawPercent = (savedBytes / originalSize) * 100;
  const savedPercent = Math.round(rawPercent * 10) / 10;
  return { savedBytes, savedPercent };
}

/**
 * Formats signed compression percent cleanly for Persian UI badges.
 */
export function formatSavingsPercent(savedPercent: number): string {
  const abs = Math.abs(savedPercent);
  const text = abs >= 10 || Number.isInteger(abs) ? abs.toFixed(0) : abs.toFixed(1);
  if (savedPercent > 0) return `${toPersianDigits(text)}٪ کاهش`;
  if (savedPercent < 0) return `${toPersianDigits(text)}٪ افزایش`;
  return 'بدون تغییر';
}

/**
 * Strips path separators and unsafe characters from output download filenames.
 */
export function sanitizeDownloadName(rawName: string, extension: string): string {
  const safeExt = extension.replace(/[^a-z0-9]/gi, '').toLowerCase() || 'jpg';
  const baseWithoutDir = rawName.split(/[\\/]/).pop() ?? 'image';
  const baseWithoutExt = baseWithoutDir.replace(/\.[^.]+$/, '');
  const cleaned = baseWithoutExt
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .trim()
    .slice(0, 80);
  const finalBase = cleaned.length > 0 ? cleaned : 'image';
  return `${finalBase}-compressed.${safeExt}`;
}

export function mimeToExtension(mime: string): string {
  switch (mime) {
    case 'image/avif':
      return 'avif';
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
    default:
      return 'jpg';
  }
}

export function mimeToShortLabel(mime: string): string {
  switch (mime) {
    case 'image/avif':
      return 'AVIF';
    case 'image/webp':
      return 'WebP';
    case 'image/png':
      return 'PNG';
    case 'image/jpeg':
      return 'JPEG';
    default:
      return 'تصویر';
  }
}
