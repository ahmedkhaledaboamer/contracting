import { useEffect, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { SystemId } from '../../../types/domain';
import { useAppDispatch, useAppSelector } from '../../../store';
import { closeDialog } from '../../../store/uiSlice';
import { cities } from '../../../config/cities';

import { systems } from '../../../config/systems';
import { useFormat } from '../../../lib/format';
import { usePermission } from '../../../hooks/usePermission';
import { Dialog } from '../../../components/ui/Dialog';
import { ConfirmDialog } from '../../../components/ui/ConfirmDialog';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { cn } from '../../../lib/cn';
import { useCreateLead, type NewLeadInput } from '../api';
import { AmountInput } from '../../../components/ui/AmountInput';
import { PercentInput } from '../../../components/ui/NumberInput';
import { useCampaignList, useSalesEngineerList, useSettings } from '../../../hooks/useLookups';
import type { z } from 'zod';
import { errorText } from '../../../lib/validation';
import { leadSchema, type LeadValues } from '../schemas';
import { projectTypeIds, systemsByProjectType } from '../../../config/projectTypes';
import { isApiError } from '../../../lib/api';
import { errorText as apiErrorText } from '../../../lib/api/errorText';
import { useNavigate } from '@tanstack/react-router';

const shape: Record<FieldName, z.ZodType> = leadSchema.shape;

/** Project and client type start empty: the person entering the lead must choose them. */
type LeadForm = Omit<
  NewLeadInput,
  'projectType' | 'clientType' | 'nextFollowUp' | 'source' | 'referredBy' | 'referralPercent' | 'utm'
> & {
  heardFrom: string;
  referredBy: string;
  referralPercent: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
  projectType: NewLeadInput['projectType'] | '';
  clientType: 'individual' | 'company' | '';
  nextFollowUp: string;
};

type FieldName = keyof LeadValues;

function validator(name: FieldName) {
  return ({ value }: { value: unknown }) => {
    const res = shape[name].safeParse(value);
    return res.success ? undefined : res.error.issues[0]?.message;
  };
}

export function NewLeadDialog() {
  const campaigns = useCampaignList();
  const salesEngineers = useSalesEngineerList();
  const { t } = useTranslation();
  const f = useFormat();
  const allowMixed = useSettings().appSettings.allowMixedProjects;
  const dispatch = useAppDispatch();
  const open = useAppSelector((s) => s.ui.dialog === 'newLead');
  const leadCampaignId = useAppSelector((s) => s.ui.leadCampaignId);
  const { user, ownDataOnly, role } = usePermission();
  // Only the Sales Manager (and CEO / GM) picks the engineer; a Sales Engineer's own lead is theirs.
  const canAssignOwner = role === 'salesManager' || role === 'ceo' || role === 'gm';
  const navigate = useNavigate();
  const createLead = useCreateLead();
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [duplicateId, setDuplicateId] = useState('');

  const defaults: LeadForm = {
    name: '',
    contact: '',
    jobTitle: '',
    address: '',
    notes: '',
    phone: '',
    email: '',
    cityId: '',
    campaignId: '',
    systems: [],
    value: 0,
    // A Sales Engineer's lead is theirs; the Sales Manager starts with no engineer chosen (not themselves).
    ownerId: role === 'salesEngineer' ? user.id : '',
    projectType: '',
    clientType: '',
    nextFollowUp: '',
    heardFrom: '',
    referredBy: '',
    referralPercent: '',
    utmSource: '',
    utmMedium: '',
    utmCampaign: '',
    linkClientId: '',
    overrideDuplicateReason: ''
  };

  const form = useForm({
    defaultValues: defaults,
    onSubmit: async ({ value }) => {
      const {
        projectType,
        clientType,
        heardFrom,
        referredBy,
        referralPercent,
        utmSource,
        utmMedium,
        utmCampaign,
        ...rest
      } = value;
      const utm = Object.fromEntries(
        Object.entries({ source: utmSource, medium: utmMedium, campaign: utmCampaign }).filter(([, v]) => v.trim())
      );
      // Both are required by the field validators; never fall back to a default type.
      if (!projectType || !clientType) return;
      try {
        const deal = await createLead.mutateAsync({
          ...rest,
          ...(heardFrom.trim() ? { source: heardFrom.trim() } : {}),
          ...(referredBy.trim() ? { referredBy: referredBy.trim() } : {}),
          ...(referredBy.trim() && referralPercent ? { referralPercent: Number(referralPercent) } : {}),
          ...(Object.keys(utm).length ? { utm } : {}),
          projectType,
          clientType,
          nextFollowUp: new Date(value.nextFollowUp).toISOString()
        });
        toast.success(t('lead.created', { code: deal.code }), {
          description: t(deal.ownerId ? 'lead.createdBody' : 'lead.createdUnassigned')
        });
        form.reset();
        dispatch(closeDialog());
      } catch (error) {
        const message = isApiError(error) ? error.message : error instanceof Error ? error.message : '';
        if (message.startsWith('lead.duplicate:')) setDuplicateId(message.split(':')[1] ?? '');
        else toast.error(apiErrorText(t, error));
      }
    }
  });

  useEffect(() => {
    if (open && leadCampaignId) form.setFieldValue('campaignId', leadCampaignId);
  }, [open, leadCampaignId, form]);

  // The fields follow the client type: a company has a contact person, job title, address and a required email.
  const clientType = useStore(form.store, (state) => state.values.clientType);
  const isCompany = clientType === 'company';
  const companyText = ({ value }: { value: string | undefined }) =>
    form.getFieldValue('clientType') === 'company' && (value ?? '').trim().length < 2 ? 'validation.min2' : undefined;
  const emailRule = ({ value }: { value: string }) => {
    if (form.getFieldValue('clientType') === 'company' && !value.trim()) return 'validation.required';
    const res = shape.email.safeParse(value);
    return res.success ? undefined : res.error.issues[0]?.message;
  };

  const requestClose = () => {
    if (form.state.isDirty) setConfirmDiscard(true);
    else dispatch(closeDialog());
  };

  const err = (meta: { isTouched: boolean; errors: unknown[] }) => {
    const e = meta.errors[0];
    return meta.isTouched && typeof e === 'string' ? errorText(t, e) : undefined;
  };

  return (
    <>
      <Dialog
        open={open}
        onClose={requestClose}
        size="lg"
        title={t('lead.title')}
        description={t('lead.subtitle')}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={requestClose}>
              {t('common.cancel')}
            </Button>
            <form.Subscribe selector={(s) => [s.isSubmitting] as const}>
              {([isSubmitting]) => (
                <Button variant="primary" size="sm" loading={isSubmitting} onClick={() => void form.handleSubmit()}>
                  {t('lead.submit')}
                </Button>
              )}
            </form.Subscribe>
          </>
        }
      >
        {duplicateId && (
          <div className="mb-4 rounded-lg border border-warning/40 bg-warning-soft p-3 text-sm">
            <p>{t('lead.duplicateWarning')}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="xs"
                onClick={() => {
                  form.setFieldValue('linkClientId', duplicateId);
                  setDuplicateId('');
                  void form.handleSubmit();
                }}
              >
                {t('lead.linkExisting')}
              </Button>
              <Button
                size="xs"
                variant="ghost"
                onClick={() => {
                  dispatch(closeDialog());
                  void navigate({ to: '/clients/$clientId', params: { clientId: duplicateId } });
                }}
              >
                {t('lead.openExisting')}
              </Button>
            </div>
            {role === 'salesManager' && (
              <form.Field name="overrideDuplicateReason">
                {(field) => (
                  <Field label={t('lead.overrideReason')} htmlFor="lead-override">
                    <Input
                      id="lead-override"
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
            )}
          </div>
        )}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            void form.handleSubmit();
          }}
          className="grid gap-4 sm:grid-cols-2"
        >
          <form.Field name="clientType" validators={{ onChange: validator('clientType') }}>
            {(field) => (
              <Field
                label={t('lead.clientType')}
                htmlFor="lead-client-type"
                required
                error={err(field.state.meta)}
                hint={t('lead.clientTypeHint')}
                className="sm:col-span-2"
              >
                <Select
                  id="lead-client-type"
                  value={field.state.value}
                  onBlur={field.handleBlur}
                  onChange={(e) => field.handleChange(e.target.value as LeadForm['clientType'])}
                  invalid={Boolean(err(field.state.meta))}
                >
                  <option value="">{t('common.choose')}</option>
                  <option value="individual">{t('lead.clientTypes.individual')}</option>
                  <option value="company">{t('lead.clientTypes.company')}</option>
                </Select>
              </Field>
            )}
          </form.Field>
          {!clientType && <p className="text-xs text-fg-subtle sm:col-span-2">{t('lead.chooseTypeFirst')}</p>}
          {clientType && (
            <>
              <form.Field name="name" validators={{ onChange: validator('name') }}>
                {(field) => (
                  <Field
                    label={t(isCompany ? 'lead.companyName' : 'lead.fullName')}
                    htmlFor="lead-name"
                    required
                    error={err(field.state.meta)}
                  >
                    <Input
                      id="lead-name"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                      placeholder={t(isCompany ? 'lead.companyNamePh' : 'lead.fullNamePh')}
                    />
                  </Field>
                )}
              </form.Field>
              {isCompany && (
                <form.Field name="contact" validators={{ onChange: companyText, onChangeListenTo: ['clientType'] }}>
                  {(field) => (
                    <Field
                      label={t('lead.contactPerson')}
                      htmlFor="lead-contact"
                      required
                      error={err(field.state.meta)}
                    >
                      <Input
                        id="lead-contact"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        invalid={Boolean(err(field.state.meta))}
                      />
                    </Field>
                  )}
                </form.Field>
              )}
              <form.Field name="phone" validators={{ onChange: validator('phone') }}>
                {(field) => (
                  <Field
                    label={t(isCompany ? 'lead.contactMobile' : 'lead.mobile')}
                    htmlFor="lead-phone"
                    required
                    error={err(field.state.meta)}
                  >
                    <Input
                      id="lead-phone"
                      dir="ltr"
                      inputMode="tel"
                      placeholder="+971 50 000 0000"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="email" validators={{ onChange: emailRule, onChangeListenTo: ['clientType'] }}>
                {(field) => (
                  <Field
                    label={t(isCompany ? 'lead.email' : 'lead.emailOptional')}
                    htmlFor="lead-email"
                    required={isCompany}
                    error={err(field.state.meta)}
                  >
                    <Input
                      id="lead-email"
                      dir="ltr"
                      type="email"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                    />
                  </Field>
                )}
              </form.Field>
              {isCompany && (
                <form.Field name="jobTitle" validators={{ onChange: companyText, onChangeListenTo: ['clientType'] }}>
                  {(field) => (
                    <Field label={t('lead.jobTitle')} htmlFor="lead-job-title" required error={err(field.state.meta)}>
                      <Input
                        id="lead-job-title"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        invalid={Boolean(err(field.state.meta))}
                      />
                    </Field>
                  )}
                </form.Field>
              )}
              <form.Field name="cityId" validators={{ onChange: validator('cityId') }}>
                {(field) => (
                  <Field label={t('lead.city')} htmlFor="lead-city" required error={err(field.state.meta)}>
                    <Select
                      id="lead-city"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                    >
                      <option value="">{t('common.choose')}</option>
                      {cities.map((c) => (
                        <option key={c.id} value={c.id}>
                          {f.l(c.name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </form.Field>
              <form.Field name="projectType" validators={{ onChange: validator('projectType') }}>
                {(field) => (
                  <Field
                    label={t('lead.projectType')}
                    htmlFor="lead-project-type"
                    required
                    error={err(field.state.meta)}
                  >
                    <Select
                      id="lead-project-type"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => {
                        field.handleChange(e.target.value as LeadForm['projectType']);
                        form.setFieldValue('systems', []);
                      }}
                      invalid={Boolean(err(field.state.meta))}
                    >
                      <option value="">{t('common.choose')}</option>
                      {projectTypeIds.map((id) => (
                        <option key={id} value={id}>
                          {t(`lead.projectTypes.${id}`)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </form.Field>
              <form.Field name="campaignId" validators={{ onChange: validator('campaignId') }}>
                {(field) => (
                  <Field
                    label={t('lead.source')}
                    htmlFor="lead-source"
                    required
                    error={err(field.state.meta)}
                    hint={t('lead.sourceHint')}
                  >
                    <Select
                      id="lead-source"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                    >
                      <option value="">{t('common.choose')}</option>
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id}>
                          {f.l(c.name)}
                        </option>
                      ))}
                    </Select>
                  </Field>
                )}
              </form.Field>
              <form.Field name="nextFollowUp" validators={{ onChange: validator('nextFollowUp') }}>
                {(field) => (
                  <Field label={t('lead.nextFollowUp')} htmlFor="lead-follow-up" required error={err(field.state.meta)}>
                    <Input
                      id="lead-follow-up"
                      type="date"
                      value={field.state.value}
                      onBlur={field.handleBlur}
                      onChange={(e) => field.handleChange(e.target.value)}
                      invalid={Boolean(err(field.state.meta))}
                    />
                  </Field>
                )}
              </form.Field>
              <form.Field name="systems" validators={{ onChange: validator('systems') }}>
                {(field) => (
                  <Field label={t('lead.systems')} required error={err(field.state.meta)} className="sm:col-span-2">
                    <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('lead.systems')}>
                      {systems
                        .filter(
                          (s) =>
                            allowMixed ||
                            !form.state.values.projectType ||
                            systemsByProjectType[form.state.values.projectType].includes(s.id)
                        )
                        .map((s) => {
                          const selected = field.state.value.includes(s.id);
                          const Icon = s.icon;
                          return (
                            <button
                              key={s.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => {
                                field.handleChange(
                                  selected
                                    ? field.state.value.filter((v) => v !== s.id)
                                    : [...field.state.value, s.id as SystemId]
                                );
                                field.handleBlur();
                              }}
                              className={cn(
                                'inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors',
                                selected
                                  ? 'border-accent/40 bg-primary-soft text-accent'
                                  : 'border-line bg-surface text-fg-muted hover:bg-surface-2'
                              )}
                            >
                              <Icon className="size-3.5" />
                              {f.l(s.label)}
                            </button>
                          );
                        })}
                    </div>
                  </Field>
                )}
              </form.Field>
              <form.Field name="value" validators={{ onChange: validator('value') }}>
                {(field) => (
                  <Field label={t('lead.value')} htmlFor="lead-value" required error={err(field.state.meta)}>
                    <AmountInput
                      id="lead-value"
                      className="tabular-nums"
                      value={field.state.value ? String(field.state.value) : ''}
                      onBlur={field.handleBlur}
                      onChange={(v) => field.handleChange(Number(v) || 0)}
                      invalid={Boolean(err(field.state.meta))}
                    />
                  </Field>
                )}
              </form.Field>
              {canAssignOwner || ownDataOnly ? (
                <form.Field name="ownerId" validators={{ onChange: validator('ownerId') }}>
                  {(field) => (
                    <Field label={t('lead.salesEngineer')} htmlFor="lead-owner" error={err(field.state.meta)}>
                      <Select
                        id="lead-owner"
                        disabled={ownDataOnly}
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        invalid={Boolean(err(field.state.meta))}
                      >
                        <option value="">{t('lead.assignLater')}</option>
                        {salesEngineers.map((e) => (
                          <option key={e.id} value={e.id}>
                            {f.l(e.name)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  )}
                </form.Field>
              ) : (
                // Marketing (and other non-sales staff) enter the lead; the Sales Manager assigns it (proposal p.8).
                <p className="rounded-lg border border-line bg-surface-2/60 px-3 py-2 text-xs text-fg-muted sm:col-span-2">
                  {t('lead.assignedBySalesManager')}
                </p>
              )}
              {isCompany && (
                <form.Field name="address" validators={{ onChange: companyText, onChangeListenTo: ['clientType'] }}>
                  {(field) => (
                    <Field
                      label={t('lead.companyAddress')}
                      htmlFor="lead-address"
                      required
                      error={err(field.state.meta)}
                      className="sm:col-span-2"
                    >
                      <Input
                        id="lead-address"
                        value={field.state.value}
                        onBlur={field.handleBlur}
                        onChange={(e) => field.handleChange(e.target.value)}
                        invalid={Boolean(err(field.state.meta))}
                      />
                    </Field>
                  )}
                </form.Field>
              )}
              <details className="rounded-lg border border-line p-3 sm:col-span-2">
                <summary className="cursor-pointer text-[13px] font-medium">{t('lead.more.title')}</summary>
                <div className="mt-3 grid gap-4 sm:grid-cols-2">
                  {(
                    ['heardFrom', 'referredBy', 'referralPercent', 'utmSource', 'utmMedium', 'utmCampaign'] as const
                  ).map((name) => (
                    <form.Field key={name} name={name}>
                      {(field) => (
                        <Field label={t(`lead.more.${name}`)} htmlFor={`lead-${name}`}>
                          {name === 'referralPercent' ? (
                            <PercentInput id={`lead-${name}`} value={field.state.value} onChange={field.handleChange} />
                          ) : (
                            <Input
                              id={`lead-${name}`}
                              value={field.state.value}
                              onChange={(e) => field.handleChange(e.target.value)}
                            />
                          )}
                        </Field>
                      )}
                    </form.Field>
                  ))}
                </div>
              </details>
              <form.Field name="notes">
                {(field) => (
                  <Field label={t('lead.notes')} htmlFor="lead-notes" className="sm:col-span-2">
                    <Textarea
                      id="lead-notes"
                      rows={3}
                      value={field.state.value}
                      onChange={(e) => field.handleChange(e.target.value)}
                    />
                  </Field>
                )}
              </form.Field>
            </>
          )}
          <button type="submit" className="hidden" aria-hidden tabIndex={-1} />
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        onConfirm={() => {
          form.reset();
          dispatch(closeDialog());
        }}
        title={t('common.discardTitle')}
        description={t('common.discardBody')}
        confirmLabel={t('common.discard')}
      />
    </>
  );
}
