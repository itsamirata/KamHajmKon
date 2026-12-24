import {
  AlertCircle,
  ShieldCheck,
  Smartphone,
  UserCheck,
  UserRound,
} from 'lucide-react';
import type { EitaaAuthState } from '../../eitaa/index.ts';
import {
  Badge,
  GlassCard,
  PageHeader,
  PalettePicker,
  Section,
  Spinner,
  ThemeSwitcher,
  ToggleSwitch,
  useUnitherTheme,
} from '../../index.ts';
import { toPersianDigits } from '../../utils/persian.ts';

export interface AccountViewProps {
  eitaaAuth: EitaaAuthState;
  hapticEnabled: boolean;
  onChangeHaptic: (enabled: boolean) => void;
}

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? Array.from(trimmed)[0] : 'ک';
}

export function AccountView({
  eitaaAuth,
  hapticEnabled,
  onChangeHaptic,
}: AccountViewProps) {
  const { theme, palette, setTheme, setPalette } = useUnitherTheme();
  const isVerified = eitaaAuth.status === 'verified' && eitaaAuth.user !== null;

  return (
    <div className="max-w-lg mx-auto space-y-6 animate-view-enter">
      <PageHeader
        title="حساب کاربری"
        subtitle="هویت تأییدشده ایتا و ترجیحات شخصی شما."
      />

      {/* Verified Eitaa Identity */}
      <Section title="وضعیت اتصال به ایتا">
        <GlassCard className="space-y-4">
          {eitaaAuth.status === 'checking' && (
            <div className="flex items-center gap-3 text-sm text-theme-secondary py-2">
              <Spinner size="sm" label="در حال بررسی هویت" />
              <span>در حال اعتبارسنجی امن داده‌های ایتا در سرور...</span>
            </div>
          )}

          {isVerified && eitaaAuth.user && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="unither-icon-badge w-13 h-13 rounded-2xl inline-flex items-center justify-center text-white text-xl font-black shrink-0">
                    {getInitial(eitaaAuth.user.firstName)}
                  </div>
                  <div className="min-w-0">
                    <div className="text-base font-black text-theme-primary truncate">
                      {eitaaAuth.user.fullName}
                    </div>
                    <div className="text-xs text-theme-muted mt-0.5 tabular-nums flex items-center gap-1.5 flex-wrap">
                      <span>شناسه: {toPersianDigits(eitaaAuth.user.id)}</span>
                      {eitaaAuth.user.username && (
                        <>
                          <span>•</span>
                          <span dir="ltr">@{eitaaAuth.user.username}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <Badge variant="success" icon={<UserCheck className="w-3.5 h-3.5" />}>
                  تأییدشده
                </Badge>
              </div>

              <div className="border-t glass-divider pt-3 flex items-center justify-between gap-2 text-xs text-theme-muted">
                <span className="inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-theme-accent shrink-0" />
                  احراز هویت سمت سرور انجام شد
                </span>
                {eitaaAuth.platform && (
                  <span className="tabular-nums">پلتفرم: {eitaaAuth.platform}</span>
                )}
              </div>
            </div>
          )}

          {eitaaAuth.status === 'unconfigured' && (
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-theme-primary">
                  احراز هویت سرور پیکربندی نشده است
                </div>
                <p className="text-xs text-theme-secondary leading-6">
                  برنامک داخل ایتا باز شده، اما توکن ربات (<code className="font-mono text-[11px]">EITAA_BOT_TOKEN</code>)
                  روی سرور تنظیم نشده است. به دلایل امنیتی، اطلاعات تأییدنشده نمایش داده نمی‌شود.
                </p>
              </div>
            </div>
          )}

          {eitaaAuth.status === 'failed' && (
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-theme-primary">
                  اعتبارسنجی هویت ناموفق بود
                </div>
                <p className="text-xs text-theme-secondary leading-6">
                  امضای داده‌های ارسالی ایتا در سرور تأیید نشد؛ بنابراین هویت تأییدنشده نمایش داده
                  نمی‌شود و برنامه با تنظیمات محلی مرورگر اجرا می‌گردد.
                </p>
              </div>
            </div>
          )}

          {eitaaAuth.status === 'guest' && (
            <div className="flex items-start gap-3">
              <span className="accent-soft-badge w-11 h-11 rounded-2xl inline-flex items-center justify-center shrink-0">
                <UserRound className="w-5 h-5" />
              </span>
              <div className="space-y-1">
                <div className="text-sm font-bold text-theme-primary">
                  حالت مرورگر (خارج از ایتا)
                </div>
                <p className="text-xs text-theme-secondary leading-6">
                  برای شناسایی خودکار حساب کاربری و ذخیره مستقل تنظیمات به نام خودتان، برنامک را از
                  داخل ایتا باز کنید. نیاز به ثبت‌نام یا ورود دستی نیست.
                </p>
              </div>
            </div>
          )}
        </GlassCard>
      </Section>

      {/* Personal Preferences (scoped per verified Eitaa user ID) */}
      <Section title="ترجیحات شخصی">
        <GlassCard className="space-y-5">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-theme-secondary">تم ظاهری</div>
            <ThemeSwitcher theme={theme} onChange={setTheme} />
          </div>

          <div className="space-y-2.5 border-t glass-divider pt-4">
            <div className="text-xs font-semibold text-theme-secondary">پالت رنگی</div>
            <PalettePicker value={palette} theme={theme} onChange={setPalette} />
          </div>

          <div className="border-t glass-divider pt-3">
            <ToggleSwitch
              label="بازخورد لمسی در ایتا"
              description="لرزش ظریف هنگام انتخاب، فشرده‌سازی و دانلود فایل (در دستگاه‌های پشتیبان)."
              checked={hapticEnabled}
              onChange={onChangeHaptic}
            />
          </div>

          <div className="border-t glass-divider pt-3 flex items-center gap-2 text-xs text-theme-muted leading-6">
            <Smartphone className="w-4 h-4 text-theme-accent shrink-0" />
            <span>
              {isVerified
                ? 'تنظیمات و ترجیحات شما به‌صورت مستقل برای شناسه ایتای شما ذخیره می‌شوند.'
                : 'در حالت مرورگر، تنظیمات روی همین دستگاه ذخیره می‌شوند.'}
            </span>
          </div>
        </GlassCard>
      </Section>

      {/* Privacy reminder */}
      <GlassCard surface="subtle" padding="sm" radius="2xl" className="flex items-center gap-2.5">
        <ShieldCheck className="w-4 h-4 text-theme-accent shrink-0" />
        <p className="text-xs text-theme-secondary leading-6">
          پردازش تصاویر کاملاً در مرورگر شما انجام می‌شود و هیچ فایلی به سرور ارسال نمی‌گردد.
        </p>
      </GlassCard>
    </div>
  );
}
