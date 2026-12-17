import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Badge } from '../../../components/ui/Badge';
import { useEmployeeName } from '../../../hooks/useLookups';
import { useFormat } from '../../../lib/format';
import { useAppSelector } from '../../../store';
import { delegationKeys, securityRepository } from '../repository';

/**
 * ROL-04: acting for someone, what already waited for them that the delegate may decide now (in the delegated areas,
 * up to the cap, never the delegate's own or the grantor's). Decided on the tabs below; "decided by X on behalf of Y"
 * is recorded. Once the delegation ends the list is empty: the items are the grantor's alone again.
 */
export function DelegatedPendingCard() {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const acting = useAppSelector((s) => s.auth.acting);
  const id = acting?.delegation && acting.as.startsWith('delegation:') ? acting.as.slice('delegation:'.length) : '';
  const pending = useQuery({
    queryKey: [...delegationKeys.all, 'pending', id],
    queryFn: ({ signal }) => securityRepository.delegationPending({ id }, signal),
    enabled: id !== ''
  });
  if (!acting?.delegation || !id) return null;
  const items = pending.data ?? [];

  return (
    <section aria-labelledby="delegated-pending" className="space-y-2 rounded-xl border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="delegated-pending" className="text-sm font-semibold text-fg">
          {t('security.delegation.pendingTitle', { name: nameOf(acting.delegation.grantorId, f.l) })}
        </h2>
        <Badge tone={items.length ? 'warning' : 'neutral'}>{f.number(items.length)}</Badge>
      </div>
      <p className="text-xs text-fg-subtle">
        {t('security.delegation.pendingHint', { name: nameOf(acting.delegation.grantorId, f.l) })}
      </p>
      {pending.isError ? (
        <p role="alert" className="text-xs text-danger">
          {t('security.delegation.pendingError')}
        </p>
      ) : items.length === 0 ? (
        <p className="text-xs text-fg-muted">
          {pending.isLoading ? t('security.delegation.pendingLoading') : t('security.delegation.pendingNone')}
        </p>
      ) : (
        <ul className="divide-y divide-line text-xs">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span className="text-fg">
                <span className="font-medium">{item.code}</span> · {t(`security.delegation.kind.${item.kind}`)}
              </span>
              <span className="text-fg-muted">
                {item.amount !== undefined && <>{f.money(item.amount)} · </>}
                {item.raisedAt ? f.date(item.raisedAt) : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
