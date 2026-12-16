import { useTranslation } from 'react-i18next';
import type { Severity } from '../../../types/site';
import { Badge, type Tone } from '../../../components/ui/Badge';

const tones: Record<Severity, Tone> = { low: 'neutral', medium: 'warning', high: 'danger', critical: 'danger' };

/** How serious an HSE incident or an NCR is (`siteOps.severity.*`). */
export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useTranslation();
  return (
    <Badge tone={tones[severity]} dot={severity === 'critical'}>
      {t(`siteOps.severity.${severity}`)}
    </Badge>
  );
}
