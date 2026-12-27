import {
  Link2,
  Maximize2,
  RotateCcw,
  Unlink2,
} from 'lucide-react';
import {
  Button,
  GlassCard,
  GlassInput,
  PageHeader,
  RangeSlider,
  Section,
  SegmentedControl,
  ToggleSwitch,
} from '../../index.ts';
import type { CompressorDefaults, OutputFormatOption } from '../../types/compressor.ts';
import { toEnglishDigits, toPersianDigits } from '../../utils/persian.ts';
import { getCompressionLevelLabel } from './smartEngine.ts';

export interface SettingsViewProps {
  defaults: CompressorDefaults;
  onChangeDefaults: (next: CompressorDefaults) => void;
  onRequestReset: () => void;
}

const DEFAULT_FORMAT_OPTIONS: Array<{ value: OutputFormatOption; label: string }> = [
  { value: 'auto', label: 'هوشمند' },
  { value: 'original', label: 'اصلی' },
  { value: 'image/webp', label: 'WebP' },
  { value: 'image/jpeg', label: 'JPEG' },
];

const WIDTH_PRESETS = [1920, 1280, 1080, 720];

export function SettingsView({
  defaults,
  onChangeDefaults,
  onRequestReset,
}: SettingsViewProps) {
  const update = (patch: Partial<CompressorDefaults>) => {
    onChangeDefaults({ ...defaults, ...patch });
  };

  const handleDimensionInput = (field: 'defaultWidth' | 'defaultHeight', raw: string) => {
    const english = toEnglishDigits(raw).replace(/[^\d]/g, '');
    if (!english) {
      update({ [field]: null });
      return;
    }
    const numeric = Math.min(8192, Math.max(1, Number(english)));
    update({ [field]: numeric });
  };

  const tierLabel = getCompressionLevelLabel(defaults.defaultCompressionLevel);

  return (
    <div className="max-w-lg mx-auto space-y-6 animate-view-enter">
      <PageHeader
        title="تنظیمات"
        subtitle="تنظیمات پیشرفته فشرده‌سازی و تغییر اندازه تصاویر."
      />

      {/* Smart Compression Defaults */}
      <Section title="پیش‌فرض‌های فشرده‌سازی">
        <GlassCard className="space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-theme-secondary">فرمت خروجی پیش‌فرض</div>
            <SegmentedControl<OutputFormatOption>
              ariaLabel="فرمت خروجی پیش‌فرض"
              size="sm"
              options={DEFAULT_FORMAT_OPTIONS}
              value={
                defaults.defaultFormat === 'image/png' || defaults.defaultFormat === 'image/avif'
                  ? 'auto'
                  : defaults.defaultFormat
              }
              onChange={(defaultFormat) => update({ defaultFormat })}
            />
            <p className="text-xs text-theme-muted leading-5">
              در حالت «هوشمند»، برنامه با بررسی محتوا و شفافیت تصویر، بهترین فرمت (AVIF، WebP، JPEG یا PNG) را انتخاب می‌کند.
            </p>
          </div>

          <div className="border-t glass-divider pt-4">
            <RangeSlider
              label="میزان فشرده‌سازی پیش‌فرض"
              value={defaults.defaultCompressionLevel}
              min={0}
              max={100}
              step={1}
              badgeText={`${toPersianDigits(defaults.defaultCompressionLevel)}٪ • ${tierLabel}`}
              startLabel="ملایم (۰٪)"
              endLabel="حداکثر (۱۰۰٪)"
              onChange={(defaultCompressionLevel) => update({ defaultCompressionLevel })}
              hint="مقدار ۵۰٪ تعادل مناسبی بین حجم خروجی و حفظ جزئیات ایجاد می‌کند."
            />
          </div>

          <div className="border-t glass-divider pt-2">
            <ToggleSwitch
              label="حفظ فایل اصلی در صورت افزایش حجم"
              description="اگر خروجی جدید کوچک‌تر از فایل اولیه نشود، نسخه اصلی بدون تغییر حفظ می‌شود."
              checked={defaults.keepOriginalIfLarger}
              onChange={(keepOriginalIfLarger) => update({ keepOriginalIfLarger })}
            />
          </div>
        </GlassCard>
      </Section>

      {/* Advanced Resize Options */}
      <Section title="تغییر اندازه و ابعاد">
        <GlassCard className="space-y-4">
          <ToggleSwitch
            label="تغییر اندازه تصاویر"
            description="تنظیم حداکثر عرض یا ارتفاع هنگام فشرده‌سازی."
            checked={defaults.resizeEnabled}
            onChange={(resizeEnabled) => update({ resizeEnabled })}
          />

          {defaults.resizeEnabled && (
            <div className="space-y-4 border-t glass-divider pt-4 animate-fade-in">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-semibold text-theme-muted inline-flex items-center gap-1 ml-1">
                  <Maximize2 className="w-3.5 h-3.5" />
                  عرض سریع:
                </span>
                {WIDTH_PRESETS.map((presetW) => {
                  const active = defaults.defaultWidth === presetW;
                  return (
                    <button
                      key={presetW}
                      type="button"
                      onClick={() => update({ defaultWidth: presetW, defaultHeight: null })}
                      className={
                        active
                          ? 'accent-soft-badge rounded-xl px-2.5 py-1 text-[11px] font-bold cursor-pointer'
                          : 'glass-subtle rounded-xl px-2.5 py-1 text-[11px] font-semibold text-theme-secondary hover:text-theme-primary cursor-pointer'
                      }
                    >
                      {toPersianDigits(presetW)}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => update({ defaultWidth: null, defaultHeight: null })}
                  className={
                    defaults.defaultWidth === null && defaults.defaultHeight === null
                      ? 'accent-soft-badge rounded-xl px-2.5 py-1 text-[11px] font-bold cursor-pointer'
                      : 'glass-subtle rounded-xl px-2.5 py-1 text-[11px] font-semibold text-theme-secondary hover:text-theme-primary cursor-pointer'
                  }
                >
                  اصلی
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <GlassInput
                  id="adv-resize-width"
                  label="حداکثر عرض (پیکسل)"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="خودکار"
                  value={defaults.defaultWidth !== null ? String(defaults.defaultWidth) : ''}
                  onChange={(e) => handleDimensionInput('defaultWidth', e.target.value)}
                />
                <GlassInput
                  id="adv-resize-height"
                  label="حداکثر ارتفاع (پیکسل)"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  placeholder="خودکار"
                  value={defaults.defaultHeight !== null ? String(defaults.defaultHeight) : ''}
                  onChange={(e) => handleDimensionInput('defaultHeight', e.target.value)}
                />
              </div>

              <div className="border-t glass-divider pt-2 divide-y divide-[var(--divider-color)]">
                <ToggleSwitch
                  label="حفظ نسبت تصویر"
                  description="جلوگیری از کشیدگی هنگام تغییر ابعاد."
                  checked={defaults.lockAspectRatio}
                  onChange={(lockAspectRatio) => update({ lockAspectRatio })}
                />
                <ToggleSwitch
                  label="جلوگیری از بزرگ‌نمایی"
                  description="تصاویر کوچک‌تر از ابعاد هدف بزرگ نمی‌شوند."
                  checked={defaults.preventUpscale}
                  onChange={(preventUpscale) => update({ preventUpscale })}
                />
              </div>

              <div className="flex items-center gap-2 text-[11px] text-theme-muted px-1">
                {defaults.lockAspectRatio ? (
                  <Link2 className="w-3.5 h-3.5 text-theme-accent shrink-0" />
                ) : (
                  <Unlink2 className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>
                  {defaults.lockAspectRatio
                    ? 'نسبت عرض به ارتفاع حفظ می‌شود.'
                    : 'تغییر عرض و ارتفاع مستقل از هم انجام می‌شود.'}
                </span>
              </div>
            </div>
          )}

          <div className="border-t glass-divider pt-3">
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<RotateCcw className="w-4 h-4" />}
              onClick={onRequestReset}
            >
              بازنشانی تنظیمات فشرده‌سازی
            </Button>
          </div>
        </GlassCard>
      </Section>
    </div>
  );
}
