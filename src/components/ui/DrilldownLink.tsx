import { ExternalLinkIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buildDrilldownHref, type DrilldownFilter } from './drilldown';

export function DrilldownLink({
  route,
  filters,
  label
}: {
  route: string;
  filters?: Record<string, DrilldownFilter>;
  label?: string;
}) {
  const { t } = useTranslation();
  return (
    <a
      href={buildDrilldownHref(route, filters)}
      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
    >
      {label ?? t('common.viewDetails')}
      <ExternalLinkIcon className="size-3" />
    </a>
  );
}
