import { useTranslation } from 'react-i18next';
import type { Tone } from '../../../components/ui/Badge';
import { StatusBadge } from '../../../components/ui/StatusBadge';

/** The colour of each Site Operations status; the names are the module's own (`siteOps.status.*`). */
const tones: Record<string, Tone> = {
  available: 'success',
  onSite: 'primary',
  maintenance: 'warning',
  offHired: 'neutral',
  retired: 'neutral',
  draft: 'neutral',
  submitted: 'info',
  approved: 'success',
  returned: 'warning',
  open: 'warning',
  investigating: 'info',
  closed: 'neutral',
  requested: 'info',
  rejected: 'danger',
  expired: 'warning',
  active: 'success',
  pending: 'info',
  approvedWithComments: 'success',
  cancelled: 'neutral',
  actionProposed: 'info',
  overdue: 'danger'
};

export function SiteStatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  return <StatusBadge status={status} tone={tones[status]} label={t(`siteOps.status.${status}`)} />;
}
