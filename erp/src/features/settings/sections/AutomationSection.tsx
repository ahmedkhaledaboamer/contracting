import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { RotateCcwIcon, SaveIcon } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { QuantityInput } from '../../../components/ui/NumberInput';
import { defaultAutomation, type AutomationSettings } from '../../../config/settingsDefaults';
import { useSettings } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { ProjectTemplatesForm } from '../../projects/components/ProjectTemplatesForm';
import { LeadScoringForm } from '../../sales/components/LeadScoringForm';
import { insightsRepository } from '../../insights/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { automationError, automationLimits } from '../opsRules';

type NumberKey = Exclude<
  keyof AutomationSettings,
  'minStockDraftRequest' | 'documentExpiryDays' | 'contractExpiryDays'
>;
type StagesKey = 'documentExpiryDays' | 'contractExpiryDays';

/** The form keeps text while typing; numbers are read on save. */
interface Draft {
  numbers: Record<NumberKey, string>;
  stages: Record<StagesKey, string[]>;
  minStockDraftRequest: boolean;
}

const numberKeys: NumberKey[] = [
  'followUpEscalationDays',
  'taskEscalationDays',
  'approvalEscalationHours',
  'ticketEscalationHours',
  'creditNoteGmAbove',
  'installmentReminderDaysBefore',
  'installmentRepeatEveryDays',
  'paymentLinkDays',
  'signingLinkDays',
  'directPurchaseLimit',
  'boqWastePercent',
  'billTolerancePercent',
  'scoreWeightPrice',
  'scoreWeightLead',
  'scoreWeightRating',
  'scoreWeightWarranty',
  'autoApproveValue',
  'autoApproveDiscount',
  'autoApproveMargin',
  'catalogDefaultMargin'
];
const moneyKeys: (keyof AutomationSettings)[] = ['directPurchaseLimit', 'autoApproveValue'];
const percentKeys: (keyof AutomationSettings)[] = [
  'boqWastePercent',
  'billTolerancePercent',
  'scoreWeightPrice',
  'scoreWeightLead',
  'scoreWeightRating',
  'scoreWeightWarranty',
  'autoApproveDiscount',
  'autoApproveMargin',
  'catalogDefaultMargin'
];
/** ROL-05: counted in working hours (Settings › Service). */
const hourKeys: (keyof AutomationSettings)[] = ['approvalEscalationHours', 'ticketEscalationHours'];
const stageKeys: StagesKey[] = ['documentExpiryDays', 'contractExpiryDays'];

const toDraft = (s: AutomationSettings): Draft => ({
  numbers: Object.fromEntries(numberKeys.map((k) => [k, String(s[k])])) as Record<NumberKey, string>,
  stages: {
    documentExpiryDays: s.documentExpiryDays.map(String),
    contractExpiryDays: s.contractExpiryDays.map(String)
  },
  minStockDraftRequest: s.minStockDraftRequest
});

/** Only what changed, so a save never overwrites a value someone else set meanwhile. */
function changes(draft: Draft, saved: AutomationSettings): Partial<AutomationSettings> {
  const out: Partial<AutomationSettings> = {};
  numberKeys.forEach((k) => {
    const v = Number(draft.numbers[k]);
    if (draft.numbers[k] === '' || v !== saved[k]) out[k] = draft.numbers[k] === '' ? Number.NaN : v;
  });
  stageKeys.forEach((k) => {
    const v = draft.stages[k].map((x) => (x === '' ? Number.NaN : Number(x)));
    if (v.some((x, i) => x !== saved[k][i])) out[k] = v;
  });
  if (draft.minStockDraftRequest !== saved.minStockDraftRequest) out.minStockDraftRequest = draft.minStockDraftRequest;
  return out;
}

/** Settings › Automation: the timings the scheduled checks, quotations and customer links use. */
export default function AutomationSection() {
  const { automation } = useSettings();
  return <AutomationForm key={JSON.stringify(automation)} saved={automation} />;
}

function AutomationForm({ saved }: { saved: AutomationSettings }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setAutomation', false);
  const save = useCommand(insightsRepository.setAutomation);
  const [draft, setDraft] = useState<Draft>(() => toDraft(saved));
  const patch = changes(draft, saved);
  const changed = Object.keys(patch).length > 0;
  const error = automationError(patch);

  const days = (n: number) => t('common.daysValue', { n: f.number(n) });
  const hint = (key: keyof AutomationSettings) => {
    const value = defaultAutomation[key];
    const shown = Array.isArray(value)
      ? value.map((n) => f.number(n)).join(' / ')
      : typeof value === 'number'
        ? moneyKeys.includes(key)
          ? f.money(value)
          : percentKeys.includes(key)
            ? f.percent(value)
            : hourKeys.includes(key)
              ? t('settings.automation.workingHoursValue', { n: f.number(value) })
              : days(value)
        : '';
    return t('settings.automation.recommended', { value: shown });
  };

  const numberRow = (key: NumberKey, extra?: ReactNode) => {
    const [min, max] = automationLimits[key];
    const id = `automation-${key}`;
    return (
      <Row
        key={key}
        id={id}
        label={t(`settings.automation.field.${key}.label`)}
        description={t(`settings.automation.field.${key}.description`)}
        hint={hint(key)}
      >
        <div className="flex items-center gap-2">
          <QuantityInput
            id={id}
            min={min}
            max={max}
            disabled={!canEdit}
            value={draft.numbers[key]}
            onChange={(value) => setDraft((d) => ({ ...d, numbers: { ...d.numbers, [key]: value } }))}
            className="h-8 w-28"
          />
          <span className="text-xs text-fg-subtle">
            {moneyKeys.includes(key)
              ? 'AED'
              : percentKeys.includes(key)
                ? '%'
                : hourKeys.includes(key)
                  ? t('settings.automation.workingHours')
                  : t('settings.automation.days')}
          </span>
          {extra}
        </div>
      </Row>
    );
  };

  const stagesRow = (key: StagesKey) => (
    <Row
      key={key}
      id={`automation-${key}-0`}
      label={t(`settings.automation.field.${key}.label`)}
      description={t(`settings.automation.field.${key}.description`)}
      hint={hint(key)}
    >
      <div className="flex flex-wrap items-center gap-2">
        {draft.stages[key].map((value, i) => (
          <QuantityInput
            key={i}
            id={`automation-${key}-${i}`}
            aria-label={t('settings.automation.stage', { n: i + 1 })}
            min={automationLimits[key][0]}
            max={automationLimits[key][1]}
            disabled={!canEdit}
            value={value}
            onChange={(next) =>
              setDraft((d) => ({
                ...d,
                stages: { ...d.stages, [key]: d.stages[key].map((x, k) => (k === i ? next : x)) }
              }))
            }
            className="h-8 w-16"
          />
        ))}
        <span className="text-xs text-fg-subtle">{t('settings.automation.daysBeforePlusExpiry')}</span>
      </div>
    </Row>
  );

  const submit = () =>
    save.mutate(patch, {
      onSuccess: () => toast.success(t('settings.automation.saved')),
      onError: (e) => toast.error(errorText(t, e))
    });

  return (
    <div className="space-y-6">
      <SettingsCard
        title={t('settings.section.automation.title')}
        description={t('settings.automation.description')}
        actions={
          canEdit && (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcwIcon />}
                onClick={() => setDraft(toDraft(defaultAutomation))}
              >
                {t('settings.automation.useRecommended')}
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<SaveIcon />}
                loading={save.isPending}
                disabledReason={error ? t(error) : changed ? undefined : t('settings.noChanges')}
                onClick={submit}
              >
                {t('common.save')}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-2">
          {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
          {error && changed && (
            <p role="alert" className="text-xs text-danger">
              {t(error)}
            </p>
          )}
          <p className="text-xs text-fg-subtle">{t('settings.automation.immediate')}</p>
        </div>
      </SettingsCard>

      <Group title={t('settings.automation.group.sales')}>
        {numberRow('followUpEscalationDays')}
        {numberRow('approvalEscalationHours')}
        {numberRow('ticketEscalationHours')}
        <p className="text-xs text-fg-subtle">{t('settings.automation.noColdStatus')}</p>
        {numberRow('autoApproveValue')}
        {numberRow('autoApproveDiscount')}
        {numberRow('autoApproveMargin')}
        {numberRow('creditNoteGmAbove')}
        {numberRow('catalogDefaultMargin')}
      </Group>
      <SettingsCard title={t('settings.leads.title')}>
        <LeadScoringForm canEdit={mayCall(role, 'insights', 'setLeadScoring', false)} />
      </SettingsCard>
      <SettingsCard title={t('settings.phases.title')}>
        <ProjectTemplatesForm canEdit={mayCall(role, 'insights', 'setProjectTemplates', false)} />
      </SettingsCard>
      <Group title={t('settings.automation.group.projects')}>{numberRow('taskEscalationDays')}</Group>
      <Group title={t('settings.automation.group.collections')}>
        {numberRow('installmentReminderDaysBefore')}
        {numberRow('installmentRepeatEveryDays')}
      </Group>
      <Group title={t('settings.automation.group.expiry')}>{stageKeys.map(stagesRow)}</Group>
      <Group title={t('settings.automation.group.stock')}>
        {numberRow('directPurchaseLimit')}
        {numberRow('boqWastePercent')}
        {numberRow('billTolerancePercent')}
        {numberRow('scoreWeightPrice')}
        {numberRow('scoreWeightLead')}
        {numberRow('scoreWeightRating')}
        {numberRow('scoreWeightWarranty')}
        <Row
          id="automation-minStock"
          label={t('settings.automation.field.minStockDraftRequest.label')}
          description={t('settings.automation.field.minStockDraftRequest.description')}
          hint={t('settings.automation.recommended', { value: t('settings.on') })}
        >
          <label className="flex items-center gap-2 text-sm">
            <input
              id="automation-minStock"
              type="checkbox"
              className="size-4"
              disabled={!canEdit}
              checked={draft.minStockDraftRequest}
              onChange={(e) => setDraft((d) => ({ ...d, minStockDraftRequest: e.target.checked }))}
            />
            {draft.minStockDraftRequest ? t('settings.on') : t('settings.off')}
          </label>
        </Row>
      </Group>
      <Group title={t('settings.automation.group.links')}>
        {numberRow('paymentLinkDays')}
        {numberRow('signingLinkDays')}
      </Group>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <SettingsCard title={title}>
      <div className="divide-y divide-line [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">{children}</div>
    </SettingsCard>
  );
}

function Row({
  id,
  label,
  description,
  hint,
  children
}: {
  id: string;
  label: string;
  description: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="min-w-0">
        <label htmlFor={id} className="block text-sm font-medium text-fg">
          {label}
        </label>
        <p className="text-xs text-fg-muted">{description}</p>
        <p className="text-xs text-fg-subtle">{hint}</p>
      </div>
      {children}
    </div>
  );
}
