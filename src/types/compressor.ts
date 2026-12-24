export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
export type OutputImageMime = SupportedImageMime | 'image/avif';
export type OutputFormatOption = 'auto' | 'original' | OutputImageMime;

export type ImageContentKind = 'photo' | 'graphic' | 'mixed';

export interface ImageProfile {
  width: number;
  height: number;
  fileSize: number;
  mime: SupportedImageMime;
  hasAlpha: boolean;
  kind: ImageContentKind;
  bytesPerPixel: number;
}

export interface CompressionOptions {
  /** 'auto' selects the optimal modern format (AVIF/WebP/JPEG/PNG) automatically */
  format: OutputFormatOption;
  /**
   * Compression intensity from 0 to 100:
   * - 0%   : minimal compression (prioritizes preserving original details)
   * - 50%  : balanced compression (default)
   * - 100% : maximum effort to reduce file size
   */
  compressionLevel: number;
  resizeEnabled: boolean;
  /** Target width in pixels (null = auto) */
  width: number | null;
  /** Target height in pixels (null = auto) */
  height: number | null;
  lockAspectRatio: boolean;
  preventUpscale: boolean;
  /** Prevent returning a compressed file that is larger than the original */
  keepOriginalIfLarger: boolean;
}

export interface CompressorDefaults {
  defaultFormat: OutputFormatOption;
  defaultCompressionLevel: number;
  resizeEnabled: boolean;
  defaultWidth: number | null;
  defaultHeight: number | null;
  lockAspectRatio: boolean;
  preventUpscale: boolean;
  keepOriginalIfLarger: boolean;
  hapticEnabled: boolean;
}

export type ImageItemStatus = 'pending' | 'processing' | 'done' | 'error';

export interface CompressedResult {
  blob: Blob;
  url: string;
  size: number;
  width: number;
  height: number;
  mimeType: OutputImageMime;
  fileName: string;
  savedBytes: number;
  savedPercent: number;
  /** True when the original file was kept to avoid increasing file size */
  keptOriginal?: boolean;
  /** Concise Persian explanation of the strategy chosen by the smart engine */
  strategyNote?: string;
}

export interface ImageQueueItem {
  id: string;
  file: File;
  originalName: string;
  originalMime: SupportedImageMime;
  originalSize: number;
  originalUrl: string;
  originalWidth: number;
  originalHeight: number;
  status: ImageItemStatus;
  error?: string;
  result?: CompressedResult;
}
