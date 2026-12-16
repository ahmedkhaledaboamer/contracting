import { useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import type { StepStatus } from '../../../types/domain';
import { LinkedChain } from '../../../components/ui/LinkedChain';
import { usePermission } from '../../../hooks/usePermission';
import { canOpenLink } from '../../insights/notificationVisibility';
import { useChainLinks } from '../chainLinks';

export function OperationsChain({ mrId, className }: { mrId: string; className?: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { role } = usePermission();
  const chainLinks = useChainLinks();
  const links = chainLinks(mrId);
  const firstOpen = links.findIndex((l) => !l.code);
  return (
    <LinkedChain
      className={className}
      links={links.map((l, i) => ({
        label: t(`chain.${l.key}`),
        code: l.code,
        dept: l.dept,
        status: (i === firstOpen ? 'active' : l.code ? 'done' : 'pending') as StepStatus,
        onClick: canOpenLink(role, l.to) ? () => navigate({ to: l.to, search: l.search }) : undefined
      }))}
    />
  );
}
