import type { AppNotification, DeptId, NotificationType, RoleId } from '../../types/domain';
import { findNavItem, navItems } from '../../config/navigation';
import { can, canSeeNav, getRole } from '../../lib/permissions';

/*
 * Who sees a notification, and where clicking it goes. A notification is shown only when it is addressed to the
 * person (or, without a person, to a department they work in) and its page is one their role may open — a
 * notification nobody can act on is never shown.
 */

/** The path part of an in-app link, without its query string or hash. */
const pathOf = (link: string) => link.split(/[?#]/)[0] || '/';

/** Whether the role may open an in-app link: the same check the route guard makes. */
export function canOpenLink(role: RoleId, link: string): boolean {
  const item = findNavItem(pathOf(link));
  return !item || canSeeNav(role, item);
}

/**
 * Works in the department: may edit or approve its records. Roles that only read it, or only raise requests into it
 * (a Project Manager creating technical tasks, Marketing adding leads), follow it but are not notified for it.
 */
export function worksIn(role: RoleId, dept: DeptId): boolean {
  if (getRole(role).access === 'all') return true;
  return can(role, dept, 'edit') || can(role, dept, 'approve');
}

/** For an older notification without a link: the department's main page the role can open, else Approvals. */
export function fallbackLink(role: RoleId, dept: DeptId): string {
  const main = navItems.find((item) => item.dept === dept && item.to !== '/' && canSeeNav(role, item));
  return main?.to ?? '/approvals';
}

/** The page a notification opens for this role. */
export const notificationLink = (n: Pick<AppNotification, 'link' | 'dept'>, role: RoleId): string =>
  n.link ?? fallbackLink(role, n.dept);

/**
 * Whether the person sees the notification: addressed to them (the CEO sees every alert), or to a department they
 * work in, and its page is one their role may open.
 */
export function isNotificationVisible(
  n: Pick<AppNotification, 'link' | 'dept' | 'recipientId'>,
  role: RoleId,
  userId: string
): boolean {
  const addressed = n.recipientId ? n.recipientId === userId || role === 'ceo' : worksIn(role, n.dept);
  return addressed && canOpenLink(role, notificationLink(n, role));
}

export const visibleNotifications = <T extends Pick<AppNotification, 'link' | 'dept' | 'recipientId'>>(
  list: T[],
  role: RoleId,
  userId: string
): T[] => list.filter((n) => isNotificationVisible(n, role, userId));

const TYPE_RANK: Record<NotificationType, number> = {
  approval: 0,
  sla: 1,
  overdue: 2,
  stock: 3,
  payment: 4,
  lead: 5,
  report: 6
};
const DAY_MS = 86_400_000;

/**
 * The order the notification centre lists them in: unread first, then what needs a decision or is late (approvals,
 * SLA, overdue, stock) before information (payments, leads), newest first within each.
 */
export function prioritizeNotifications<T extends Pick<AppNotification, 'type' | 'read' | 'time'>>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      Number(a.read) - Number(b.read) ||
      TYPE_RANK[a.type] - TYPE_RANK[b.type] ||
      (a.time < b.time ? 1 : a.time > b.time ? -1 : 0)
  );
}

/** Whole days an unread notification has waited; 0 once read (aging is shown from 3 days). */
export const waitingDays = (n: Pick<AppNotification, 'read' | 'time'>, nowMs: number): number =>
  n.read ? 0 : Math.max(0, Math.floor((nowMs - new Date(n.time).getTime()) / DAY_MS));
