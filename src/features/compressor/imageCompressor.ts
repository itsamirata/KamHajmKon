import type {
  CompressedResult,
  CompressionOptions,
  ImageProfile,
  OutputImageMime,
  SupportedImageMime,
} from '../../types/compressor.ts';
import {
  calculateSavings,
  mimeToExtension,
  mimeToShortLabel,
  sanitizeDownloadName,
} from '../../utils/fileSize.ts';
import {
  buildCompressionPlan,
  classifySampledPixels,
  type EncoderCapabilities,
} from './smartEngine.ts';

export const ACCEPTED_MIMES = new Set<SupportedImageMime>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const OUTPUT_MIMES = new Set<OutputImageMime>([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/avif',
]);

export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB guard per image
export const MAX_CANVAS_SIDE = 8192; // Safe mobile WebView canvas side cap

export function detectImageMime(file: File): SupportedImageMime | null {
  if (ACCEPTED_MIMES.has(file.type as SupportedImageMime)) {
    return file.type as SupportedImageMime;
  }
  const lower = file.name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

export function validateImageFile(file: File): {
  ok: true;
  mime: SupportedImageMime;
} | {
  ok: false;
  error: string;
} {
  const mime = detectImageMime(file);
  if (!mime) {
    return {
      ok: false,
      error: `فرمت فایل «${file.name}» پشتیبانی نمی‌شود. فقط JPEG، PNG و WebP مجاز است.`,
    };
  }
  if (file.size === 0) {
    return {
      ok: false,
      error: `فایل «${file.name}» خالی است.`,
    };
  }
  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      error: `حجم فایل «${file.name}» بیش از ۵۰ مگابایت است.`,
    };
  }
  return { ok: true, mime };
}

export interface TargetDimensions {
  width: number;
  height: number;
}

/**
 * Computes safe output dimensions honoring resize controls, optional smart auto-cap,
 * aspect ratio preservation, upscale prevention, and mobile canvas limits.
 */
export function computeTargetDimensions(
  naturalWidth: number,
  naturalHeight: number,
  options: Pick<
    CompressionOptions,
    'resizeEnabled' | 'width' | 'height' | 'lockAspectRatio' | 'preventUpscale'
  >,
  autoMaxLongSide: number | null = null
): TargetDimensions {
  let targetW = naturalWidth;
  let targetH = naturalHeight;

  if (options.resizeEnabled) {
    const reqW =
      options.width !== null && Number.isFinite(options.width) && options.width > 0
        ? Math.round(options.width)
        : null;
    const reqH =
      options.height !== null && Number.isFinite(options.height) && options.height > 0
        ? Math.round(options.height)
        : null;

    if (reqW !== null && reqH !== null) {
      if (options.lockAspectRatio) {
        const scale = Math.min(reqW / naturalWidth, reqH / naturalHeight);
        targetW = Math.round(naturalWidth * scale);
        targetH = Math.round(naturalHeight * scale);
      } else {
        targetW = reqW;
        targetH = reqH;
      }
    } else if (reqW !== null) {
      targetW = reqW;
      targetH = options.lockAspectRatio
        ? Math.round((reqW / naturalWidth) * naturalHeight)
        : naturalHeight;
    } else if (reqH !== null) {
      targetH = reqH;
      targetW = options.lockAspectRatio
        ? Math.round((reqH / naturalHeight) * naturalWidth)
        : naturalWidth;
    }

    if (options.preventUpscale) {
      if (options.lockAspectRatio) {
        const downScale = Math.min(1, naturalWidth / targetW, naturalHeight / targetH);
        targetW = Math.round(targetW * downScale);
        targetH = Math.round(targetH * downScale);
      } else {
        targetW = Math.min(targetW, naturalWidth);
        targetH = Math.min(targetH, naturalHeight);
      }
    }
  } else if (autoMaxLongSide !== null && autoMaxLongSide > 0) {
    const longSide = Math.max(naturalWidth, naturalHeight);
    if (longSide > autoMaxLongSide) {
      const capScale = autoMaxLongSide / longSide;
      targetW = Math.round(naturalWidth * capScale);
      targetH = Math.round(naturalHeight * capScale);
    }
  }

  // Clamp to safe WebView canvas dimensions
  const maxSide = Math.max(targetW, targetH);
  if (maxSide > MAX_CANVAS_SIDE) {
    const capScale = MAX_CANVAS_SIDE / maxSide;
    targetW = Math.round(targetW * capScale);
    targetH = Math.round(targetH * capScale);
  }

  return {
    width: Math.max(1, targetW),
    height: Math.max(1, targetH),
  };
}

let cachedCapabilities: EncoderCapabilities | null = null;

function canvasSupportsMime(mime: OutputImageMime): Promise<boolean> {
  if (typeof document === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 4;
      canvas.height = 4;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(0, 0, 4, 4);
      canvas.toBlob(
        (blob) => {
          canvas.width = 0;
          canvas.height = 0;
          resolve(Boolean(blob && blob.type === mime));
        },
        mime,
        0.7
      );
    } catch {
      resolve(false);
    }
  });
}

/**
 * Accurately probes browser Canvas encoder support for modern WebP and AVIF formats.
 */
export async function detectEncoderCapabilities(): Promise<EncoderCapabilities> {
  if (cachedCapabilities) return cachedCapabilities;
  const [webp, avif] = await Promise.all([
    canvasSupportsMime('image/webp'),
    canvasSupportsMime('image/avif'),
  ]);
  cachedCapabilities = { webp, avif };
  return cachedCapabilities;
}

export function supportsWebpEncoding(): boolean {
  if (cachedCapabilities) return cachedCapabilities.webp;
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 2;
    canvas.height = 2;
    return canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch {
    return false;
  }
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, {
        imageOrientation: 'from-image',
      });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fall back to HTMLImageElement if options unsupported or codec picky
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.decoding = 'async';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('تصویر قابل خواندن یا رمزگشایی نیست.'));
      el.src = objectUrl;
    });
    return {
      source: img,
      width: img.naturalWidth,
      height: img.naturalHeight,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export async function readImageDimensions(file: File): Promise<{
  width: number;
  height: number;
}> {
  const decoded = await decodeImage(file);
  try {
    return { width: decoded.width, height: decoded.height };
  } finally {
    decoded.cleanup();
  }
}

/**
 * Fast content analyzer inspecting transparency and graphic-vs-photo pixel characteristics.
 */
function analyzeDecodedImage(
  decoded: DecodedImage,
  fileSize: number,
  mime: SupportedImageMime
): ImageProfile {
  const sampleMax = 128;
  const scale = Math.min(1, sampleMax / Math.max(decoded.width, decoded.height));
  const sw = Math.max(1, Math.round(decoded.width * scale));
  const sh = Math.max(1, Math.round(decoded.height * scale));
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sw;
  sampleCanvas.height = sh;

  let hasAlpha = false;
  let kind: ImageProfile['kind'] = 'photo';

  try {
    const ctx = sampleCanvas.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.drawImage(decoded.source, 0, 0, sw, sh);
      const imageData = ctx.getImageData(0, 0, sw, sh);
      const classified = classifySampledPixels(imageData.data, sw, sh);
      hasAlpha = mime === 'image/jpeg' ? false : classified.hasAlpha;
      kind = classified.kind;
    }
  } catch {
    hasAlpha = mime === 'image/png';
    kind = mime === 'image/png' ? 'graphic' : 'photo';
  } finally {
    sampleCanvas.width = 0;
    sampleCanvas.height = 0;
  }

  return {
    width: decoded.width,
    height: decoded.height,
    fileSize,
    mime,
    hasAlpha,
    kind,
    bytesPerPixel: fileSize / Math.max(1, decoded.width * decoded.height),
  };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: OutputImageMime,
  quality?: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => resolve(blob),
        mimeType,
        quality
      );
    } catch {
      resolve(null);
    }
  });
}

/**
 * Compresses and optimizes an image client-side using the central smart compression engine.
 * Evaluates content-aware candidates (including AVIF/WebP when supported) and avoids
 * unnecessarily inflating file size.
 */
export async function compressImageFile(
  file: File,
  originalMime: SupportedImageMime,
  options: CompressionOptions
): Promise<CompressedResult> {
  const [decoded, capabilities] = await Promise.all([
    decodeImage(file),
    detectEncoderCapabilities(),
  ]);

  const canvas = document.createElement('canvas');

  try {
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('موتور پردازش تصویر (Canvas) در دسترس نیست.');
    }

    const profile = analyzeDecodedImage(decoded, file.size, originalMime);
    const plan = buildCompressionPlan(profile, options, capabilities);

    let best: {
      blob: Blob;
      mimeType: OutputImageMime;
      width: number;
      height: number;
      reason: string;
    } | null = null;

    let lastRenderedSize: { width: number; height: number } | null = null;
    let lastHadWhiteBg = false;

    for (const candidate of plan.candidates) {
      const { width, height } = computeTargetDimensions(
        decoded.width,
        decoded.height,
        options,
        candidate.autoMaxLongSide
      );
      const needsWhiteBg = candidate.mimeType === 'image/jpeg';

      // Reuse already drawn canvas pixels when dimensions & background match
      if (
        !lastRenderedSize ||
        lastRenderedSize.width !== width ||
        lastRenderedSize.height !== height ||
        lastHadWhiteBg !== needsWhiteBg
      ) {
        canvas.width = width;
        canvas.height = height;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.clearRect(0, 0, width, height);
        if (needsWhiteBg) {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(decoded.source, 0, 0, width, height);
        lastRenderedSize = { width, height };
        lastHadWhiteBg = needsWhiteBg;
      }

      const blob = await canvasToBlob(canvas, candidate.mimeType, candidate.quality);
      if (!blob) continue;

      const actualMime: OutputImageMime = OUTPUT_MIMES.has(blob.type as OutputImageMime)
        ? (blob.type as OutputImageMime)
        : candidate.mimeType;

      // Ignore silent PNG fallbacks when a lossy modern codec was requested
      if (
        candidate.mimeType !== 'image/png' &&
        actualMime === 'image/png' &&
        options.format === 'auto'
      ) {
        continue;
      }

      if (!best || blob.size < best.blob.size) {
        best = {
          blob,
          mimeType: actualMime,
          width,
          height,
          reason: candidate.reason,
        };
      }
    }

    if (!best) {
      throw new Error('خروجی تصویر توسط مرورگر ساخته نشد.');
    }

    const resizedByUser =
      options.resizeEnabled &&
      (best.width !== decoded.width || best.height !== decoded.height);

    // Protect users from inflated output sizes unless they explicitly forced a format or resize
    const shouldKeepOriginal =
      options.keepOriginalIfLarger &&
      best.blob.size >= file.size &&
      !resizedByUser &&
      (options.format === 'auto' || options.format === 'original' || best.mimeType === originalMime);

    if (shouldKeepOriginal) {
      const ext = mimeToExtension(originalMime);
      const fileName = sanitizeDownloadName(file.name, ext);
      return {
        blob: file,
        url: URL.createObjectURL(file),
        size: file.size,
        width: decoded.width,
        height: decoded.height,
        mimeType: originalMime,
        fileName,
        savedBytes: 0,
        savedPercent: 0,
        keptOriginal: true,
        strategyNote:
          'فایل اصلی از قبل بهینه است؛ برای جلوگیری از افزایش حجم، نسخه اصلی حفظ شد.',
      };
    }

    const { savedBytes, savedPercent } = calculateSavings(file.size, best.blob.size);
    const ext = mimeToExtension(best.mimeType);
    const fileName = sanitizeDownloadName(file.name, ext);
    const didConvertFormat = best.mimeType !== originalMime;

    let note = best.reason;
    if (options.format === 'auto' && didConvertFormat && best.width === decoded.width) {
      note = `تبدیل هوشمند به ${mimeToShortLabel(best.mimeType)} (${plan.tierLabel})`;
    } else if (options.format === 'auto' && best.width < decoded.width) {
      note = `بهینه‌سازی با ${mimeToShortLabel(best.mimeType)} و تنظیم ابعاد برای کاهش بیشتر حجم`;
    }

    return {
      blob: best.blob,
      url: URL.createObjectURL(best.blob),
      size: best.blob.size,
      width: best.width,
      height: best.height,
      mimeType: best.mimeType,
      fileName,
      savedBytes,
      savedPercent,
      keptOriginal: false,
      strategyNote: note,
    };
  } finally {
    decoded.cleanup();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.rel = 'noopener';
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
