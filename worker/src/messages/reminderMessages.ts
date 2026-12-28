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
      `سلام ${safeFirstName} عزیز! 👋\n\nامیدواریم حالت خوب باشه.\nهر وقت خواستی حجم تصاویرت رو کاهش بدی، «کم‌حجم کن!» آماده‌ست. 😊`,
    withoutName: () =>
      'سلام! 👋\n\nامیدواریم حالت خوب باشه.\nهر وقت خواستی حجم تصاویرت رو کاهش بدی، «کم‌حجم کن!» آماده‌ست. 😊',
  },
  {
    withName: (safeFirstName) =>
      `سلام ${safeFirstName} عزیز 🌱\n\nیه یادآوری کوچیک از طرف «کم‌حجم کن!»\nبرای کاهش حجم تصاویرت، بدون نیاز به نصب برنامه، می‌تونی دوباره ازش استفاده کنی.`,
    withoutName: () =>
      'سلام 🌱\n\nیه یادآوری کوچیک از طرف «کم‌حجم کن!»\nبرای کاهش حجم تصاویرت، بدون نیاز به نصب برنامه، می‌تونی دوباره ازش استفاده کنی.',
  },
  {
    withName: (safeFirstName) =>
      `سلام ${safeFirstName} عزیز! ✨\n\nاین آخرین یادآوری ما در این دوره‌ست.\nهر زمان به فشرده‌سازی تصویر نیاز داشتی، «کم‌حجم کن!» در دسترسته.\n\nروز خوبی داشته باشی! 💚`,
    withoutName: () =>
      'سلام! ✨\n\nاین آخرین یادآوری ما در این دوره‌ست.\nهر زمان به فشرده‌سازی تصویر نیاز داشتی، «کم‌حجم کن!» در دسترسته.\n\nروز خوبی داشته باشی! 💚',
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
