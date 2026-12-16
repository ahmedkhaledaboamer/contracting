import { useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, FolderKanbanIcon } from 'lucide-react';

import { systemById } from '../../../config/systems';

import { daysFromNow } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { HandoverBanner } from '../../../components/ui/HandoverBanner';
import { Field, Input, Select } from '../../../components/ui/Input';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { cn } from '../../../lib/cn';
import { useUnregistered } from '../../operations/api';
import { useOnChange } from '../../../hooks/useOnChange';
import { useCommand } from '../../../lib/api/useCommand';
import { projectsRepository } from '../../../features/projects/repository';
import {
  useClientById,
  useEmployeeById,
  useEmployeeList,
  usePartnerList,
  useSettings
} from '../../../hooks/useLookups';
import { errorText } from '../../../lib/api/errorText';
import { defaultProjectTemplates } from '../../../config/settingsDefaults';
import { TeamPicker } from '../components/TeamAssignment';
import { teamReady } from '../team';
import { useTeamAvailability } from '../useTeamAvailability';

const today = () => new Date().toISOString().slice(0, 10);

export function ProjectRegisterPage() {
  const employeeById = useEmployeeById();
  const partners = usePartnerList();
  const clientById = useClientById();
  const employees = useEmployeeList();
  const { t } = useTranslation();
  const f = useFormat();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { handoff?: string };
  const { data, isLoading, isError, refetch } = useUnregistered();
  const register = useCommand(projectsRepository.register);
  const [step, setStep] = useState(0);
  const [handoffId, setHandoffId] = useState(search.handoff ?? '');
  const [form, setForm] = useState({
    title: '',
    pmId: 'emp-12',
    engineerId: '',
    supervisorId: '',
    technicians: [] as string[],
    consultantId: '',
    contractorId: '',
    start: today(),
    end: daysFromNow(120).slice(0, 10),
    teamNote: '',
    templateId: ''
  });
  const templates = useSettings().projectTemplates ?? defaultProjectTemplates;
  const template = templates.find((x) => x.id === form.templateId) ?? templates[0];
  const set = (patch: Partial<typeof form>) => setForm((s) => ({ ...s, ...patch }));

  const team = { engineerId: form.engineerId, supervisorId: form.supervisorId, technicianIds: form.technicians };
  // Leave and load for the planned dates (calendar days); the schedule step comes later, so the default range is used first.
  const availability = useTeamAvailability(form.start, form.end > form.start ? form.end : form.start);
  const handoffs = useMemo(() => data ?? [], [data]);
  const h = handoffs.find((x) => x.id === handoffId) ?? (handoffs.length === 1 ? handoffs[0] : undefined);

  useOnChange(h?.id, () => {
    if (h) set({ title: f.l(h.title), consultantId: h.consultantId, contractorId: h.contractorId });
  });

  const steps = [
    t('projects.wizard.source'),
    t('projects.wizard.team'),
    t('projects.wizard.schedule'),
    t('projects.wizard.review')
  ];
  const name = (id: string) => (id ? f.l(employeeById(id)?.name) : '—');
  const partner = (id: string) => {
    const p = partners.find((x) => x.id === id);
    return p ? f.l(p.name) : '—';
  };
  const valid = [
    Boolean(h && form.title.trim()),
    teamReady(team, availability.data ?? [], form.teamNote),
    form.end > form.start,
    teamReady(team, availability.data ?? [], form.teamNote)
  ];
  const page = 'mx-auto max-w-[900px] space-y-5 p-4 sm:p-6 lg:p-8';

  if (isError)
    return (
      <div className={page}>
        <Card>
          <ErrorState onRetry={() => void refetch()} />
        </Card>
      </div>
    );
  if (isLoading)
    return (
      <div className={page}>
        <Skeleton className="h-96 rounded-xl" />
      </div>
    );
  if (handoffs.length === 0) {
    return (
      <div className={page}>
        <PageHeader title={t('projects.register')} description={t('projects.wizard.subtitle')} />
        <Card>
          <EmptyState
            icon={FolderKanbanIcon}
            title={t('projects.wizard.noneTitle')}
            description={t('projects.wizard.noneBody')}
            action={
              <Button size="sm" onClick={() => navigate({ to: '/projects' })}>
                {t('projects.title')}
              </Button>
            }
          />
        </Card>
      </div>
    );
  }

  const submit = () => {
    if (!h) return;
    register.mutate(
      {
        handoffId: h.id,
        title: { en: form.title, ar: form.title },
        pmId: form.pmId,
        engineerId: form.engineerId,
        supervisorId: form.supervisorId,
        technicianIds: form.technicians,
        consultantId: form.consultantId,
        contractorId: form.contractorId,
        startDate: new Date(form.start).toISOString(),
        endDate: new Date(form.end).toISOString(),
        teamNote: form.teamNote.trim() || undefined,
        templateId: template?.id
      },
      {
        onSuccess: (p) => {
          toast.success(t('projects.wizard.done', { code: p.code }));
          void navigate({ to: '/projects/$projectId', params: { projectId: p.id } });
        },
        onError: (error) => toast.error(errorText(t, error))
      }
    );
  };

  return (
    <div className={page}>
      <PageHeader title={t('projects.register')} description={t('projects.wizard.subtitle')} />
      {h && (
        <HandoverBanner
          fromDept="sales"
          fromStep={t('projects.fromQuotation', { code: h.quotationCode })}
          code={h.code}
          by={name(h.ownerId)}
          date={h.createdAt}
        />
      )}
      <ol className="flex flex-wrap items-center gap-2">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-2 text-[13px]">
            <span
              className={cn(
                'flex size-6 items-center justify-center rounded-full text-[11px] font-semibold tabular-nums',
                i < step
                  ? 'bg-success text-white dark:text-zinc-950'
                  : i === step
                    ? 'bg-primary text-primary-fg'
                    : 'bg-surface-2 text-fg-subtle'
              )}
            >
              {i < step ? <CheckIcon className="size-3.5" /> : f.number(i + 1)}
            </span>
            <span className={i === step ? 'font-medium' : 'text-fg-subtle'}>{s}</span>
            {i < steps.length - 1 && <span className="h-px w-6 bg-line" aria-hidden />}
          </li>
        ))}
      </ol>

      <Card className="p-5">
        {step === 0 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('projects.wizard.handoff')} htmlFor="reg-handoff" required className="sm:col-span-2">
              <Select id="reg-handoff" value={h?.id ?? ''} onChange={(e) => setHandoffId(e.target.value)}>
                <option value="">{t('common.choose')}</option>
                {handoffs.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.code} · {f.l(clientById(x.clientId)?.name)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('projects.col.title')} htmlFor="reg-title" required className="sm:col-span-2">
              <Input id="reg-title" value={form.title} onChange={(e) => set({ title: e.target.value })} />
            </Field>
            {h && (
              <dl className="grid gap-3 rounded-lg bg-surface-2/50 p-3 text-[13px] sm:col-span-2 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-fg-subtle">{t('projects.col.client')}</dt>
                  <dd className="font-medium">{f.l(clientById(h.clientId)?.name)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-fg-subtle">{t('projects.col.value')}</dt>
                  <dd className="font-medium tabular-nums">{f.money(h.value)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-fg-subtle">{t('projects.salesEngineer')}</dt>
                  <dd className="font-medium">{name(h.ownerId)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-fg-subtle">{t('projects.boqItems')}</dt>
                  <dd className="font-medium">
                    {t('projects.lines', { n: f.number(h.boqItems.length) })} ·{' '}
                    <span className="font-mono text-xs">{h.boqCode}</span>
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-fg-subtle">{t('leads.col.systems')}</dt>
                  <dd className="mt-1 flex flex-wrap gap-1">
                    {h.systems.map((s) => (
                      <Badge key={s}>{f.l(systemById[s].label)}</Badge>
                    ))}
                  </dd>
                </div>
              </dl>
            )}
            <Field label={t('projects.consultant')} htmlFor="reg-consultant">
              <Select
                id="reg-consultant"
                value={form.consultantId}
                onChange={(e) => set({ consultantId: e.target.value })}
              >
                {partners
                  .filter((p) => p.type === 'consultant')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {f.l(p.name)}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field label={t('projects.contractor')} htmlFor="reg-contractor">
              <Select
                id="reg-contractor"
                value={form.contractorId}
                onChange={(e) => set({ contractorId: e.target.value })}
              >
                {partners
                  .filter((p) => p.type === 'contractor')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {f.l(p.name)}
                    </option>
                  ))}
              </Select>
            </Field>
          </div>
        )}
        {step === 1 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('projects.col.pm')} htmlFor="reg-pm" required>
              <Select id="reg-pm" value={form.pmId} onChange={(e) => set({ pmId: e.target.value })}>
                {employees
                  .filter((e) => e.dept === 'projects')
                  .map((e) => (
                    <option key={e.id} value={e.id}>
                      {f.l(e.name)}
                    </option>
                  ))}
              </Select>
            </Field>
            <div className="sm:col-span-2">
              <TeamPicker
                idPrefix="reg"
                value={team}
                onChange={(v) =>
                  set({ engineerId: v.engineerId, supervisorId: v.supervisorId, technicians: v.technicianIds })
                }
                availability={availability.data ?? []}
                note={form.teamNote}
                onNoteChange={(teamNote) => set({ teamNote })}
              />
            </div>
            <p className="text-xs text-fg-subtle sm:col-span-2">{t('projects.team.pendingHint')}</p>
          </div>
        )}
        {step === 2 && (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('projects.start')} htmlFor="reg-start" required>
              <Input id="reg-start" type="date" value={form.start} onChange={(e) => set({ start: e.target.value })} />
            </Field>
            <Field
              label={t('projects.col.end')}
              htmlFor="reg-end"
              required
              error={form.end > form.start ? undefined : t('projects.wizard.dateError')}
            >
              <Input id="reg-end" type="date" value={form.end} onChange={(e) => set({ end: e.target.value })} />
            </Field>
            <Field label={t('projects.wizard.template')} htmlFor="reg-template" required className="sm:col-span-2">
              <Select
                id="reg-template"
                value={template?.id ?? ''}
                onChange={(e) => set({ templateId: e.target.value })}
              >
                {templates.map((x) => (
                  <option key={x.id} value={x.id}>
                    {f.l(x.name)}
                  </option>
                ))}
              </Select>
            </Field>
            {template && (
              <p className="text-[13px] sm:col-span-2">
                {template.phases.map((ph) => `${f.l(ph.name)} ${f.percent(ph.share)}`).join(' · ')}
              </p>
            )}
            <p className="text-xs text-fg-subtle sm:col-span-2">{t('projects.wizard.phasesHint')}</p>
          </div>
        )}
        {step === 3 && h && (
          <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
            {[
              [t('projects.col.title'), form.title],
              [t('projects.col.client'), f.l(clientById(h.clientId)?.name)],
              [t('projects.col.pm'), name(form.pmId)],
              [t('projects.engineer'), name(form.engineerId)],
              [t('projects.supervisor'), name(form.supervisorId)],
              [t('projects.technicians'), form.technicians.map(name).join(f.isRtl ? '، ' : ', ')],
              [t('projects.team.title'), t('projects.team.pendingTitle')],
              ...(form.teamNote.trim() ? [[t('projects.team.note'), form.teamNote.trim()]] : []),
              [t('projects.consultant'), partner(form.consultantId)],
              [t('projects.contractor'), partner(form.contractorId)],
              [t('projects.start'), f.date(form.start)],
              [t('projects.col.end'), f.date(form.end)],
              [t('projects.wizard.template'), f.l(template?.name)]
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-fg-subtle">{label}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <div className="flex justify-between">
        <Button
          size="sm"
          variant="ghost"
          icon={<ArrowLeftIcon className="rtl:rotate-180" />}
          disabled={step === 0}
          onClick={() => setStep((s) => s - 1)}
        >
          {t('projects.wizard.back')}
        </Button>
        {step < 3 ? (
          <Button
            size="sm"
            variant="primary"
            icon={<ArrowRightIcon className="rtl:rotate-180" />}
            disabled={!valid[step]}
            onClick={() => setStep((s) => s + 1)}
          >
            {t('projects.wizard.next')}
          </Button>
        ) : (
          <Button size="sm" variant="primary" icon={<CheckIcon />} loading={register.isPending} onClick={submit}>
            {t('projects.register')}
          </Button>
        )}
      </div>
    </div>
  );
}
