export type SupportedImageMime =
  | 'image/jpeg'
  | 'image/png'
  | 'image/webp'
  | 'image/avif';

export type OutputImageMime = SupportedImageMime;
export type OutputFormatOption = 'auto' | 'original' | OutputImageMime;

export type ImageContentKind = 'photo' | 'graphic' | 'mixed';

export interface ImageProfile {
  width: number;
  height: number;
  fileSize: number;
  mime: SupportedImageMime;
  hasAlpha: boolean;
  /** True when alpha presence/absence was reliably verified */
  alphaCertain: boolean;
  /** Fraction of sampled/checked pixels with alpha < 252 */
  alphaPixelRatio?: number;
  kind: ImageContentKind;
  /** Heuristic confidence in [0, 1] for content classification */
  classificationConfidence?: number;
  bytesPerPixel: number;
}

export interface QualityMetrics {
  /** Structural similarity index in [0, 1], or null if unavailable */
  ssim: number | null;
  /** Peak signal-to-noise ratio in dB (100 when identical), or null if unavailable */
  psnr: number | null;
  /** Whether metrics were measured from pixel buffers, estimated conservatively, or lossless */
  method: 'measured' | 'estimated' | 'lossless';
}

export interface CompressionOptions {
  /** 'auto' selects JPEG or PNG based on content, alpha, quality, and compatibility */
  format: OutputFormatOption;
  /**
   * Compression intensity from 0 to 100:
   * - 0%   : highest priority for preserving visual quality
   * - 50%  : balanced quality and file size (default)
   * - 100% : strongest acceptable reduction honoring quality floors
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
  /** True when the original file was kept to preserve quality or avoid increasing size */
  keptOriginal?: boolean;
  /** Concise Persian explanation of the strategy chosen by the engine */
  strategyNote?: string;
  /** Lightweight structural quality assessment of the chosen output */
  qualityMetrics?: QualityMetrics;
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
