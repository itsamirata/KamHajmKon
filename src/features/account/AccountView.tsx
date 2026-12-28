import {
  AlertCircle,
  Bell,
  ShieldCheck,
  Smartphone,
  UserCheck,
  UserRound,
} from 'lucide-react';
import { supportsEitaaWriteAccess, type EitaaAuthState } from '../../eitaa/index.ts';
import {
  Badge,
  Button,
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
  requestingWriteAccess: boolean;
  onRequestWriteAccess: () => void;
}

function getInitial(name: string): string {
  const trimmed = name.trim();
  return trimmed.length > 0 ? Array.from(trimmed)[0] : 'ک';
}

export function AccountView({
  eitaaAuth,
  hapticEnabled,
  onChangeHaptic,
  requestingWriteAccess,
  onRequestWriteAccess,
}: AccountViewProps) {
  const { theme, palette, setTheme, setPalette } = useUnitherTheme();
  const isVerified = eitaaAuth.status === 'verified' && eitaaAuth.user !== null;

  return (
    <div className="max-w-lg mx-auto space-y-6 animate-view-enter">
      <PageHeader
        title="حساب کاربری"
        subtitle="اطلاعات حساب ایتا و ترجیحات شخصی شما."
      />

      {/* Eitaa Account */}
      <Section title="حساب ایتای شما">
        <GlassCard className="space-y-4">
          {eitaaAuth.status === 'checking' && (
            <div className="flex items-center gap-3 text-sm text-theme-secondary py-2">
              <Spinner size="sm" label="در حال بررسی حساب" />
              <span>در حال بررسی اتصال حساب ایتای شما...</span>
            </div>
          )}

          {isVerified && eitaaAuth.user && (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="unither-icon-badge w-12 h-12 sm:w-13 sm:h-13 rounded-2xl inline-flex items-center justify-center text-white text-xl font-black shrink-0">
                    {getInitial(eitaaAuth.user.firstName)}
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-base font-black text-theme-primary truncate">
                      {eitaaAuth.user.fullName}
                    </div>
                    {eitaaAuth.user.username && (
                      <div className="text-xs text-theme-secondary truncate" dir="ltr">
                        @{eitaaAuth.user.username}
                      </div>
                    )}
                  </div>
                </div>
                <Badge
                  variant="success"
                  icon={<UserCheck className="w-3.5 h-3.5" />}
                  className="shrink-0"
                >
                  متصل
                </Badge>
              </div>

              <div className="border-t glass-divider pt-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-300">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  حساب شما با موفقیت متصل شده است
                </span>
                <span className="text-[11px] text-theme-muted tabular-nums">
                  شناسه حساب: {toPersianDigits(eitaaAuth.user.id)}
                </span>
              </div>

              {eitaaAuth.messaging?.configured && (
                <div className="border-t glass-divider pt-3 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2 text-xs text-theme-secondary">
                    <Bell className="w-4 h-4 text-theme-accent shrink-0" />
                    <span>
                      {eitaaAuth.messaging.writeAccessStatus === 'granted'
                        ? 'مجوز ارسال پیام خوش‌آمدگویی و یادآوری فعال است.'
                        : eitaaAuth.messaging.writeAccessStatus === 'denied' ||
                          eitaaAuth.messaging.writeAccessStatus === 'revoked'
                        ? 'مجوز ارسال پیام غیرفعال است.'
                        : 'مجوز ارسال پیام هنوز تأیید نشده است.'}
                    </span>
                  </div>
                  {eitaaAuth.messaging.writeAccessStatus !== 'granted' &&
                    supportsEitaaWriteAccess() && (
                      <Button
                        variant="ghost"
                        size="sm"
                        loading={requestingWriteAccess}
                        onClick={onRequestWriteAccess}
                      >
                        {eitaaAuth.messaging.writeAccessStatus === 'unknown'
                          ? 'فعال‌سازی پیام‌ها'
                          : 'فعال‌سازی دوباره'}
                      </Button>
                    )}
                </div>
              )}
            </div>
          )}

          {eitaaAuth.status === 'unconfigured' && (
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-theme-primary">
                  اتصال حساب فعلاً در دسترس نیست
                </div>
                <p className="text-xs text-theme-secondary leading-6">
                  در حال حاضر اطلاعات حساب ایتا دریافت نمی‌شود و برنامه با تنظیمات همین دستگاه ادامه
                  می‌یابد.
                </p>
              </div>
            </div>
          )}

          {eitaaAuth.status === 'failed' && (
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-rose-500 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-sm font-bold text-theme-primary">
                  امکان تأیید حساب ایتا فراهم نشد
                </div>
                <p className="text-xs text-theme-secondary leading-6">
                  لطفاً برنامک را یک‌بار ببندید و دوباره از داخل ایتا باز کنید. تا آن زمان برنامه با
                  تنظیمات همین دستگاه کار می‌کند.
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
