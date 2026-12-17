import type { LeaveRequest } from '../../../../types/backoffice';
import { usePermission } from '../../../../hooks/usePermission';
import { mayCall } from '../../../../lib/accessPolicy';
import type { RecordLink } from '../../../../components/ui/RecordDetails';

/** Whether the role may call an HR write (the API answers 403 otherwise, so buttons follow the same rule). */
export function useHrWrite() {
  const { role } = usePermission();
  return (operation: string) => mayCall(role, 'hr', operation, false);
}

export const DAY = 86_400_000;

/* Stable keys for the record that `?open=<id>` names on each page. */
export const byId = (r: { id: string }) => r.id;
export const byCode = (r: { code: string }) => [r.code];
export const byEmployee = (r: { employeeId: string }) => r.employeeId;
export const namedLeave = (r: LeaveRequest, wanted: string) => r.id === wanted || r.code === wanted;
/** The employee's profile, as a related-record link. */
export const employeeLink = (id: string, label: string): RecordLink => ({
  label,
  to: `/hr/employees/${encodeURIComponent(id)}`
});
export const daysTo = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / DAY);
export const expiryState = (iso: string) => (daysTo(iso) < 0 ? 'expired' : daysTo(iso) <= 60 ? 'expiring' : 'valid');
