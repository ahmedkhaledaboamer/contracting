import { useCallback } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { RoleId } from '../../../../types/domain';
import type { Ticket } from '../../../../types/backoffice';
import type { TicketPriority } from '../../../../types/records';
import { usePermission } from '../../../../hooks/usePermission';
import { useFormat } from '../../../../lib/format';
import type { SearchInput } from '../../../../lib/drilldownSearch';
import type { RecordLink } from '../../../../components/ui/RecordDetails';
import { canOpenLink } from '../../../insights/notificationVisibility';

export const open = (t: Ticket) => t.status !== 'resolved' && t.status !== 'closed';

/* Record lookups for `?open=` (by id, or by code from older links). Module-level so the hooks get stable functions. */
export const byId = (r: { id: string }) => r.id;
export const byCode = (r: { code: string }) => [r.code];
export const isNamed = (r: { id: string; code: string }, wanted: string) => r.id === wanted || r.code === wanted;

/** Closes the details opened from an older link param (`ticket=`, `visit=`) and drops both params in one step. */
export function useCloseNamed(param: string, present: boolean, close: () => void) {
  const navigate = useNavigate();
  return useCallback(() => {
    if (!present) return close();
    void navigate({
      to: '.',
      search: (prev: SearchInput) => ({ ...prev, [param]: undefined, open: undefined }),
      replace: true
    });
  }, [navigate, param, present, close]);
}

/** Related-record links the role may open. */
export function useRelatedLinks() {
  const { role } = usePermission();
  return useCallback(
    (links: (RecordLink | false | '' | null | undefined)[]) =>
      links.filter((l): l is RecordLink => Boolean(l) && canOpenLink(role, (l as RecordLink).to)),
    [role]
  );
}
export const priorities: TicketPriority[] = ['low', 'medium', 'high', 'critical'];
/** Only the Maintenance Manager sets priority and assigns technicians. */
export const assignsTickets = (role: RoleId) => role === 'maintenanceManager';
/** Customer Service confirms with the customer before a resolved ticket is closed. */
export const confirmsClosure = (role: RoleId) => role === 'customerServiceAgent' || role === 'maintenanceManager';

/** "45 days left", "Last day" or "Expired 3 days ago". */
export function useRemainingText() {
  const { t } = useTranslation();
  const f = useFormat();
  return (days: number) =>
    days > 0
      ? t('svc.amc.daysLeft', { n: f.number(days) })
      : days === 0
        ? t('svc.amc.lastDay')
        : t('svc.amc.daysOver', { n: f.number(-days) });
}
