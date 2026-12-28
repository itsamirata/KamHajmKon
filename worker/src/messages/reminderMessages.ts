/**
 * متن‌های پیش‌فرض پیام‌های یادآوری دوره‌ای.
 * هر کاربر در هر دوره عدم فعالیت حداکثر ۳ یادآوری دریافت می‌کند.
 * این فایل عمداً مستقل از منطق ارسال، زمان‌بندی و احراز هویت نگه داشته شده است.
 */

export interface ReminderTemplate {
  withName: (safeFirstName: string) => string;
  withoutName: () => string;
}

export const REMINDER_MESSAGE_TEMPLATES: readonly ReminderTemplate[] = [
  {
    withName: (safeFirstName) =>
      `سلام ${safeFirstName} عزیز!\nاگر تصویر تازه‌ای برای کاهش حجم دارید، «کم‌حجم کن!» آماده است.`,
    withoutName: () =>
      'سلام!\nاگر تصویر تازه‌ای برای کاهش حجم دارید، «کم‌حجم کن!» آماده است.',
  },
  {
    withName: (safeFirstName) =>
      `سلام ${safeFirstName} عزیز،\nیادآوری کوتاه از «کم‌حجم کن!» برای فشرده‌سازی سریع و امن تصاویر شما در مرورگر.`,
    withoutName: () =>
      'سلام،\nیادآوری کوتاه از «کم‌حجم کن!» برای فشرده‌سازی سریع و امن تصاویر شما در مرورگر.',
  },
  {
    withName: (safeFirstName) =>
      `سلام ${safeFirstName} عزیز!\nاین آخرین یادآوری این دوره است. هر وقت خواستید دوباره تصاویرتان را کم‌حجم کنید، کنار شما هستیم.`,
    withoutName: () =>
      'سلام!\nاین آخرین یادآوری این دوره است. هر وقت خواستید دوباره تصاویرتان را کم‌حجم کنید، کنار شما هستیم.',
  },
];

/**
 * انتخاب متن مناسب بر اساس شماره یادآوری (۱، ۲ یا ۳).
 */
export function formatReminderMessage(
  reminderNumber: number,
  safeFirstName: string
): string {
  const index = Math.min(
    REMINDER_MESSAGE_TEMPLATES.length - 1,
    Math.max(0, Math.floor(reminderNumber) - 1)
  );
  const template = REMINDER_MESSAGE_TEMPLATES[index];
  const name = safeFirstName.trim();
  return name.length > 0 ? template.withName(name) : template.withoutName();
}
