import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ShieldAlertIcon } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '../../../store';
import { actingChanged } from '../../../store/authSlice';
import { useFormat } from '../../../lib/format';
import { getRole } from '../../../lib/permissions';
import { breakGlassKeys, securityRepository } from '../repository';

/**
 * Break-glass access: while the System Administrator holds a grant, every page says so — what was lent, until when
 * and why — and that everything done is recorded. Working in a lent role stops when the grant ends or is revoked.
 */
export function BreakGlassBanner() {
  const { t } = useTranslation();
  const f = useFormat();
  const dispatch = useAppDispatch();
  const { user, mainRole, acting } = useAppSelector((s) => s.auth);
  const list = useQuery({
    queryKey: breakGlassKeys.all,
    queryFn: ({ signal }) => securityRepository.listBreakGlass(undefined, signal),
    enabled: mainRole === 'systemAdmin',
    refetchInterval: 60_000
  });
  const grant = (list.data ?? []).find((g) => g.active && g.requesterId === user?.id);
  const ended = Boolean(acting?.breakGlass) && list.isSuccess && (!grant || grant.id !== acting?.breakGlass?.id);
  useEffect(() => {
    if (ended) dispatch(actingChanged(null));
  }, [ended, dispatch]);
  if (!grant || !grant.endsAt) return null;
  const lent = [...grant.roles.map((r) => f.l(getRole(r).label)), ...grant.operations].join(', ');
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 border-b border-danger/30 bg-danger-soft px-4 py-2 text-sm text-danger"
    >
      <ShieldAlertIcon className="size-4 shrink-0" aria-hidden />
      <span className="font-semibold">{t('security.breakGlass.bannerTitle')}</span>
      <span>
        {t('security.breakGlass.bannerBody', {
          what: lent,
          until: `${f.date(grant.endsAt)} ${f.time(grant.endsAt)}`,
          reason: grant.reason
        })}
      </span>
    </div>
  );
}
