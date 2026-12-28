/**
 * متن پیش‌فرض پیام خوش‌آمدگویی.
 * این فایل عمداً از منطق ارسال، زمان‌بندی و احراز هویت جدا است تا بتوانید
 * متن، لحن و قالب پیام را در هر زمان به‌سادگی ویرایش کنید.
 */

export const WELCOME_MESSAGE_TEMPLATE = {
  /** وقتی نام کاربر در دسترس است */
  withName: (safeFirstName: string): string =>
    `سلام ${safeFirstName} عزیز!\nبه «کم‌حجم کن!» خوش آمدید.\nهر زمان نیاز به کاهش حجم تصاویر با حفظ کیفیت داشتید، در خدمت شما هستیم.`,

  /** متن جایگزین در صورت نبودن نام معتبر */
  withoutName: (): string =>
    'سلام!\nبه «کم‌حجم کن!» خوش آمدید.\nهر زمان نیاز به کاهش حجم تصاویر با حفظ کیفیت داشتید، در خدمت شما هستیم.',
};

export function formatWelcomeMessage(safeFirstName: string): string {
  const name = safeFirstName.trim();
  return name.length > 0
    ? WELCOME_MESSAGE_TEMPLATE.withName(name)
    : WELCOME_MESSAGE_TEMPLATE.withoutName();
}
