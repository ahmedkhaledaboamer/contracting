import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useEmployeeName } from '../../hooks/useLookups';
import { usePermission } from '../../hooks/usePermission';
import { mayCall } from '../../lib/accessPolicy';
import type { LimitKind } from '../../lib/accessRules';
import { useFormat } from '../../lib/format';
import { roles } from '../../lib/permissions';
import type { ChainStep, RecordChain } from './approvalPolicy';
import { chainKeys, securityRepository } from './repository';

/** Who a step names: its roles and people, joined by "and" (all of them) or "or" (any one). */
export function useStepText() {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  return (step: Pick<ChainStep, 'roles' | 'users' | 'mode'>) => {
    const names = [
      ...step.roles.map((r) => {
        const role = roles.find((x) => x.id === r);
        return role ? f.l(role.label) : r;
      }),
      ...step.users.map((u) => nameOf(u, f.l) || u)
    ];
    return names.join(` ${t(step.mode === 'all' ? 'settings.policy.and' : 'settings.policy.or')} `);
  };
}

/**
 * The chains of the records an inbox lists, by id. `refresh` is the list's last update, so a decision taken on it
 * reloads the chains.
 */
export function useRecordChains(kind: LimitKind, ids: string[], refresh = 0): Record<string, RecordChain> {
  const { role } = usePermission();
  const enabled = ids.length > 0 && mayCall(role, 'security', 'approvalChains', true);
  const joined = [...ids].sort().join(',');
  const { data } = useQuery({
    queryKey: [...chainKeys.all, kind, joined, refresh],
    queryFn: ({ signal }) => securityRepository.approvalChains({ kind, ids: joined }, signal),
    enabled
  });
  return Object.fromEntries((data ?? []).map((c) => [c.id, c]));
}

/** A decision answered 202: the step was recorded and the chain waits for the next one. */
export const heldSteps = (result: unknown): number =>
  ((result as { held?: unknown[] } | null | undefined)?.held ?? []).length;

/** Whether a record's chain has anything to show in its history: a decision taken, or a chain decided before. */
export const hasChainHistory = (chain?: RecordChain): boolean =>
  Boolean(chain && (chain.history.length > 0 || chain.steps.some((s) => s.approvals.length > 0)));
