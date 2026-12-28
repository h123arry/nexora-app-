export type NotificationTimeSection = 'today' | 'yesterday' | 'this_week' | 'earlier' | 'older';

/** Parse Firestore Timestamp, Date, ISO string, or epoch input without throwing. */
export function parseNotificationDate(value: unknown): Date | null {
  try {
    let date: Date;
    if (value instanceof Date) date = new Date(value.getTime());
    else if (value && typeof value === 'object' && 'toDate' in value
      && typeof (value as { toDate?: unknown }).toDate === 'function') {
      date = (value as { toDate: () => Date }).toDate();
    } else if (typeof value === 'string' || typeof value === 'number') {
      date = new Date(value);
    } else {
      return null;
    }
    return Number.isFinite(date.getTime()) ? date : null;
  } catch {
    return null;
  }
}

/** Categorize a notification by its actual timestamp using the user's local calendar. */
export function getNotificationTimeSection(timestamp: unknown, now: Date = new Date()): NotificationTimeSection {
  const date = parseNotificationDate(timestamp);
  if (!date || !Number.isFinite(now.getTime())) return 'older';

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const notificationDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const daysAgo = Math.floor((today - notificationDay) / 86_400_000);

  if (daysAgo <= 0) return 'today';
  if (daysAgo === 1) return 'yesterday';
  if (daysAgo < 7) return 'this_week';
  if (daysAgo < 30) return 'earlier';
  return 'older';
}
