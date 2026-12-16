import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SaveIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Field } from '../../../components/ui/Input';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { defaultLeadScoring, type LeadScoringSettings } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { insightsRepository } from '../../insights/repository';
import { leadScoringError } from '../../settings/opsRules';

const weightKeys = Object.keys(defaultLeadScoring.weights) as (keyof LeadScoringSettings['weights'])[];
const limitKeys = ['hot', 'warm', 'highValue', 'responseHours'] as const;

/** MKT-01: the points each fact about a lead is worth, and from how many points it is hot or warm. */
export function LeadScoringForm({ canEdit, onSaved }: { canEdit: boolean; onSaved?: () => void }) {
  const saved = useSettings().leadScoring ?? defaultLeadScoring;
  return <ScoringFields key={JSON.stringify(saved)} saved={saved} canEdit={canEdit} onSaved={onSaved} />;
}

function ScoringFields({
  saved,
  canEdit,
  onSaved
}: {
  saved: LeadScoringSettings;
  canEdit: boolean;
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(insightsRepository.setLeadScoring);
  const [draft, setDraft] = useState(saved);
  const total = weightKeys.reduce((sum, k) => sum + draft.weights[k], 0);
  const error = leadScoringError(draft);
  const changed = JSON.stringify(draft) !== JSON.stringify(saved);

  return (
    <div className="space-y-4">
      <p className="text-xs text-fg-subtle">{t('settings.leads.description')}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {weightKeys.map((k) => (
          <Field key={k} label={t(`settings.leads.weight.${k}`)} htmlFor={`lead-w-${k}`}>
            <QuantityInput
              id={`lead-w-${k}`}
              min={0}
              max={100}
              disabled={!canEdit}
              value={String(draft.weights[k])}
              onChange={(v) => setDraft((d) => ({ ...d, weights: { ...d.weights, [k]: Number(v) || 0 } }))}
            />
          </Field>
        ))}
        <p className={`self-end pb-2 text-xs ${total === 100 ? 'text-fg-subtle' : 'text-danger'}`}>
          {t('settings.leads.total', { n: f.number(total) })}
        </p>
      </div>
      <div className="grid gap-3 border-t border-line pt-4 sm:grid-cols-2">
        {limitKeys.map((k) => (
          <Field key={k} label={t(`settings.leads.limit.${k}`)} htmlFor={`lead-${k}`}>
            <QuantityInput
              id={`lead-${k}`}
              min={1}
              max={k === 'highValue' ? 100_000_000 : k === 'responseHours' ? 720 : 100}
              disabled={!canEdit}
              value={String(draft[k])}
              onChange={(v) => setDraft((d) => ({ ...d, [k]: Number(v) || 0 }))}
            />
          </Field>
        ))}
      </div>
      {error && changed && (
        <p role="alert" className="text-xs text-danger">
          {t(error)}
        </p>
      )}
      {canEdit && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
            onClick={() =>
              save.mutate(draft, {
                onSuccess: () => {
                  toast.success(t('settings.leads.saved'));
                  onSaved?.();
                },
                onError: (e) => toast.error(errorText(t, e))
              })
            }
          >
            {t('common.save')}
          </Button>
        </div>
      )}
    </div>
  );
}
