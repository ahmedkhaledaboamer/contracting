import type { AppNotification, NotificationType } from '../../types/domain';

/* Per-user notification preferences: which kinds show in the app, which are also emailed or pushed, the digest. */

export const notificationTypes: NotificationType[] = ['approval', 'overdue', 'stock', 'payment', 'lead', 'sla'];
/** Approvals wait on the user, so they always show in the app. */
export const MANDATORY_NOTIFICATIONS: NotificationType[] = ['approval'];

export interface NotificationPrefs {
  /** Kinds shown in the app; the others are muted. Always includes the mandatory kinds. */
  inApp: NotificationType[];
  /** Kinds also sent by email (the backend sends them; the mock only stores the choice). */
  email: NotificationType[];
  /** INT-01: kinds also pushed to the browsers the user turned push on in (approvals even in the quiet hours). */
  push: NotificationType[];
  /** Emails are kept and sent as one: every morning, once a week on `digestDay`, or not kept (`off`). */
  digest: DigestMode;
  /** The weekly digest's day, 1 (Monday) to 7 (Sunday), company time. */
  digestDay: number;
  /** Hours (0 to 23) in which no email is sent; `from` later than `to` runs over midnight. */
  quiet: { from: number; to: number } | null;
}

export type DigestMode = 'off' | 'daily' | 'weekly';
export const digestModes: DigestMode[] = ['off', 'daily', 'weekly'];

const DEFAULT: NotificationPrefs = {
  inApp: notificationTypes,
  email: ['approval', 'sla'],
  push: ['approval', 'overdue', 'sla'],
  digest: 'off',
  digestDay: 1,
  quiet: null
};
const byUser = new Map<string, NotificationPrefs>();

export const notificationPrefsOf = (userId: string): NotificationPrefs => byUser.get(userId) ?? DEFAULT;

const isHour = (h: unknown) => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;

const known = (list: unknown): NotificationType[] => {
  if (!Array.isArray(list) || list.some((t) => !notificationTypes.includes(t as NotificationType)))
    throw new Error('notifications.prefs.blocked.type');
  return notificationTypes.filter((t) => list.includes(t));
};

/**
 * Saves the caller's own preferences. A mandatory kind cannot be muted. `push` left out keeps the kinds pushed;
 * `digest` as `true` / `false` (the older form) is daily / off.
 */
export function setNotificationPrefs(
  userId: string,
  input: Omit<NotificationPrefs, 'push' | 'digest' | 'digestDay'> & {
    push?: NotificationType[];
    digest?: DigestMode | boolean;
    digestDay?: number;
  }
): NotificationPrefs {
  const inApp = known(input.inApp);
  if (MANDATORY_NOTIFICATIONS.some((t) => !inApp.includes(t))) throw new Error('notifications.prefs.blocked.mandatory');
  const { quiet } = input;
  if (quiet && (!isHour(quiet.from) || !isHour(quiet.to) || quiet.from === quiet.to))
    throw new Error('notifications.prefs.blocked.quiet');
  const digest =
    input.digest === true ? 'daily' : input.digest === false || input.digest === undefined ? 'off' : input.digest;
  const day = input.digestDay ?? 1;
  if (!digestModes.includes(digest) || (digest === 'weekly' && (!Number.isInteger(day) || day < 1 || day > 7)))
    throw new Error('notifications.prefs.blocked.digest');
  const prefs: NotificationPrefs = {
    inApp,
    email: known(input.email),
    push: input.push === undefined ? notificationPrefsOf(userId).push : known(input.push),
    digest,
    digestDay: digest === 'weekly' ? day : 1,
    quiet: quiet ?? null
  };
  byUser.set(userId, prefs);
  return prefs;
}

const readBy = new Map<string, Set<string>>();

/** Marks notifications as read for one person only: a department's notification stays unread for the others. */
export function markNotificationsRead(userId: string, ids: string[]) {
  const read = readBy.get(userId) ?? new Set<string>();
  ids.forEach((id) => read.add(id));
  readBy.set(userId, read);
}

/** The list as this person has read it. */
export const withReadState = (userId: string, list: AppNotification[]): AppNotification[] =>
  list.map((n) => (readBy.get(userId)?.has(n.id) ? { ...n, read: true } : n));

/** Drops the kinds the user muted from their notification list. A scheduled report was asked for: it always shows. */
export const applyNotificationPrefs = (userId: string, list: AppNotification[]) => {
  const { inApp } = notificationPrefsOf(userId);
  return list.filter((n) => n.type === 'report' || inApp.includes(n.type));
};

/**
 * INT-01: the person's emails held for the digest go out now (the hour is checked by the caller): daily ones every
 * day, weekly ones only on their weekday — `isoWeekday` of the company's today, 1 (Monday) to 7 (Sunday).
 */
export const digestDue = (prefs: Pick<NotificationPrefs, 'digest' | 'digestDay'>, isoWeekday: number) =>
  prefs.digest === 'daily' || (prefs.digest === 'weekly' && prefs.digestDay === isoWeekday);
