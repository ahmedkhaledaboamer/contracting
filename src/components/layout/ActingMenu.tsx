import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BriefcaseIcon, ShieldAlertIcon, UserCheckIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../store';
import { actingChanged, type ActingAs } from '../../store/authSlice';
import { breakGlassKeys, delegationKeys, securityRepository } from '../../features/security/repository';
import { useEmployeeById } from '../../hooks/useLookups';
import { useFormat } from '../../lib/format';
import { getRole } from '../../lib/permissions';
import { queryClient } from '../../lib/queryClient';
import { router } from '../../lib/router';
import { MenuItem, MenuLabel, MenuSeparator } from '../ui/Popover';

/** ROL-01, ROL-04: which of the person's roles, or of the delegations given to them, they work as. */
export function ActingMenu({ onDone }: { onDone: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const employeeById = useEmployeeById();
  const { user, mainRole, roles, acting } = useAppSelector((s) => s.auth);
  const list = useQuery({
    queryKey: delegationKeys.all,
    queryFn: ({ signal }) => securityRepository.listDelegations(undefined, signal)
  });
  // Break-glass: the roles lent to the System Administrator for a few hours.
  const grants = useQuery({
    queryKey: breakGlassKeys.all,
    queryFn: ({ signal }) => securityRepository.listBreakGlass(undefined, signal),
    enabled: mainRole === 'systemAdmin'
  });
  const grant = (grants.data ?? []).find((g) => g.active && g.requesterId === user?.id);
  const lent = grant?.roles ?? [];
  const now = new Date().toISOString();
  const given = (list.data ?? []).filter(
    (d) => d.delegateId === user?.id && d.status === 'approved' && d.startsAt <= now && d.endsAt > now
  );
  if (roles.length < 2 && given.length === 0 && lent.length === 0 && !acting) return null;

  const workAs = (next: ActingAs | null) => {
    onDone();
    if ((next?.as ?? null) === (acting?.as ?? null)) return;
    // What the last role loaded is dropped before the next one's pages open.
    void queryClient
      .cancelQueries()
      .then(() => router.navigate({ to: next?.delegation ? '/approvals' : '/' }))
      .then(() => {
        dispatch(actingChanged(next));
        void queryClient.resetQueries();
        toast.success(
          next?.delegation
            ? t('user.onBehalfOf', { name: f.l(employeeById(next.delegation.grantorId)?.name) })
            : next?.breakGlass
              ? t('security.breakGlass.workingAs', { role: f.l(getRole(next.role).label) })
              : t('user.workingAs', { role: f.l(getRole(next?.role ?? mainRole).label) })
        );
      });
  };

  return (
    <>
      <MenuLabel>{t('user.workAs')}</MenuLabel>
      {roles.map((id) => {
        const as = id === mainRole ? null : `role:${id}`;
        return (
          <MenuItem
            key={id}
            icon={<BriefcaseIcon />}
            active={(acting?.as ?? null) === as}
            hint={id === mainRole ? t('user.mainRole') : undefined}
            onClick={() => workAs(as ? { as, role: id } : null)}
          >
            {f.l(getRole(id).label)}
          </MenuItem>
        );
      })}
      {given.map((d) => {
        const as = `delegation:${d.id}`;
        return (
          <MenuItem
            key={d.id}
            icon={<UserCheckIcon />}
            active={acting?.as === as}
            hint={f.date(d.endsAt)}
            onClick={() =>
              workAs({ as, role: d.role, delegation: { grantorId: d.grantorId, areas: d.areas, endsAt: d.endsAt } })
            }
          >
            {t('user.onBehalfOf', { name: f.l(employeeById(d.grantorId)?.name) })}
          </MenuItem>
        );
      })}
      {grant &&
        lent.map((id) => {
          const as = `breakGlass:${id}`;
          return (
            <MenuItem
              key={as}
              icon={<ShieldAlertIcon />}
              active={acting?.as === as}
              hint={f.time(grant.endsAt ?? now)}
              onClick={() => workAs({ as, role: id, breakGlass: { id: grant.id, endsAt: grant.endsAt ?? now } })}
            >
              {t('security.breakGlass.workAs', { role: f.l(getRole(id).label) })}
            </MenuItem>
          );
        })}
      <MenuSeparator />
    </>
  );
}
