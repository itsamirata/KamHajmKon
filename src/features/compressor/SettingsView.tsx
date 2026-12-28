import {
  Bell,
  Link2,
  Maximize2,
  RotateCcw,
  Unlink2,
} from 'lucide-react';
import { supportsEitaaWriteAccess, type EitaaAuthState } from '../../eitaa/index.ts';
import {
  Button,
  GlassCard,
  GlassInput,
  PageHeader,
  RangeSlider,
  Section,
  ToggleSwitch,
} from '../../index.ts';
import type { CompressorDefaults } from '../../types/compressor.ts';
import { toEnglishDigits, toPersianDigits } from '../../utils/persian.ts';
import { OutputFormatSelector } from './OutputFormatSelector.tsx';
import { getCompressionLevelLabel } from './smartEngine.ts';

export interface SettingsViewProps {
  defaults: CompressorDefaults;
  onChangeDefaults: (next: CompressorDefaults) => void;
  onRequestReset: () => void;
  eitaaAuth: EitaaAuthState;
  updatingReminders: boolean;
  onToggleReminders: (enabled: boolean) => void;
  requestingWriteAccess: boolean;
  onRequestWriteAccess: () => void;
}

const WIDTH_PRESETS = [1920, 1280, 1080, 720];

export function SettingsView({
  defaults,
  onChangeDefaults,
  onRequestReset,
  eitaaAuth,
  updatingReminders,
  onToggleReminders,
  requestingWriteAccess,
  onRequestWriteAccess,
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
          <OutputFormatSelector
            label="فرمت خروجی پیش‌فرض"
            value={defaults.defaultFormat}
            onChange={(defaultFormat) => update({ defaultFormat })}
          />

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

      {/* Periodic Eitaa Reminders */}
      <Section title="یادآوری‌های دوره‌ای">
        <GlassCard className="space-y-3">
          {eitaaAuth.status === 'verified' && eitaaAuth.messaging?.configured ? (
            <>
              <ToggleSwitch
                label="یادآوری‌های دوره‌ای"
                description="در صورت عدم استفاده، هر ۲ تا ۳ روز یک‌بار و حداکثر سه پیام ارسال می‌شود."
                checked={eitaaAuth.messaging.remindersEnabled}
                disabled={updatingReminders}
                onChange={onToggleReminders}
              />

              {eitaaAuth.messaging.writeAccessStatus !== 'granted' && (
                <div className="border-t glass-divider pt-3 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs text-theme-secondary leading-6">
                    {eitaaAuth.messaging.writeAccessStatus === 'denied' ||
                    eitaaAuth.messaging.writeAccessStatus === 'revoked'
                      ? 'برای دریافت پیام‌ها، مجوز ارسال پیام را دوباره فعال کنید.'
                      : 'برای دریافت پیام‌ها در ایتا، تأیید مجوز ارسال پیام لازم است.'}
                  </span>
                  {supportsEitaaWriteAccess() && (
                    <Button
                      variant="ghost"
                      size="sm"
                      loading={requestingWriteAccess}
                      leadingIcon={<Bell className="w-4 h-4" />}
                      onClick={onRequestWriteAccess}
                    >
                      {eitaaAuth.messaging.writeAccessStatus === 'unknown'
                        ? 'فعال‌سازی پیام‌ها'
                        : 'فعال‌سازی دوباره پیام‌ها'}
                    </Button>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="flex items-start gap-2.5 text-xs text-theme-secondary leading-6">
              <Bell className="w-4 h-4 text-theme-accent shrink-0 mt-0.5" />
              <span>
                {eitaaAuth.status === 'verified'
                  ? 'سرویس ارسال پیام و یادآوری‌ها هنوز روی سرور فعال نشده است.'
                  : 'برای مدیریت یادآوری‌های دوره‌ای در ایتا، برنامک را از داخل ایتا باز کنید.'}
              </span>
            </div>
          )}
        </GlassCard>
      </Section>
    </div>
  );
}
