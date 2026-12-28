/**
 * متن پیش‌فرض پیام خوش‌آمدگویی.
 * این فایل عمداً از منطق ارسال، زمان‌بندی و احراز هویت جدا نگه داشته شده
 * تا متن و لحن پیام در هر زمان به‌سادگی قابل ویرایش باشد.
 */

export const WELCOME_MESSAGE_TEMPLATE = {
  /** وقتی نام کاربر در دسترس است */
  withName: (safeFirstName: string): string =>
    `سلام ${safeFirstName} عزیز! 👋😊\nبه «کم‌حجم کن!» خوش اومدی.\nاینجا می‌تونی تصویر‌هات رو به‌سادگی کم‌حجم کنی و برای اشتراک‌گذاری یا نگهداری آماده‌شون کنی.\nامیدواریم تجربه خوبی داشته باشی! 💚`,

  /** متن جایگزین در صورت نبودن نام معتبر */
  withoutName: (): string =>
    'سلام! 👋😊\nبه «کم‌حجم کن!» خوش اومدی.\nاینجا می‌تونی تصویر‌هات رو به‌سادگی کم‌حجم کنی و برای اشتراک‌گذاری یا نگهداری آماده‌شون کنی.\nامیدواریم تجربه خوبی داشته باشی! 💚',
};

export function formatWelcomeMessage(safeFirstName: string): string {
  const name = safeFirstName.trim();
  return name.length > 0
    ? WELCOME_MESSAGE_TEMPLATE.withName(name)
    : WELCOME_MESSAGE_TEMPLATE.withoutName();
}

