import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { PackagePlusIcon, PencilIcon } from 'lucide-react';
import type { SystemId } from '../../../types/domain';
import type { Project } from '../../../types/operations';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { Dialog } from '../../../components/ui/Dialog';
import { FormDialog } from '../../../components/ui/FormDialog';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { currentTime } from '../../../lib/dates';
import { useFormat } from '../../../lib/format';
import { useMaterialRequests } from '../../operations/api';
import { technicalRepository } from '../../technical/repository';
import { materialPlanRows, type MaterialPlanRow } from '../materialPlan';
import { projectsRepository } from '../repository';
import { materialPlanSchema } from '../schemas';
import { teamBlocker } from '../team';
import { checkSrfAnswers } from '../../procurement/srfFormRules';
import { SrfFormFields, type SrfAnswers } from '../../technical/components/SrfFormFields';
import { useRequestForms } from '../../technical/useRequestForms';

const tones = { covered: 'success', late: 'danger', soon: 'warning', planned: 'neutral' } as const;

/** PRJ-04: the material each phase needs, what is still to be requested and the day to order it. */
export function MaterialPlanCard({ p }: { p: Project }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, can } = usePermission();
  const requests = useMaterialRequests();
  const save = useCommand(projectsRepository.setMaterialPlan);
  const request = useCommand(technicalRepository.createMaterialRequest);
  const [editing, setEditing] = useState<MaterialPlanRow | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [answers, setAnswers] = useState<SrfAnswers>({});
  const projectForms = useRequestForms(p.boqItems.map((i) => i.system as SystemId));
  const now = currentTime();
  const rows = materialPlanRows(p, requests.data ?? [], now);
  const groups = p.phases
    .map((phase) => ({ phase, rows: rows.filter((r) => r.phase.id === phase.id) }))
    .filter((g) => g.rows.length > 0);
  if (groups.length === 0) return null;
  const done = p.status === 'completed';
  const canPlan = !done && mayCall(role, 'projects', 'setMaterialPlan', false);
  const teamBlocked = teamBlocker(p);
  const asked = groups.find((g) => g.phase.id === asking);
  // SRF-03: the request answers the forms of the systems it asks for.
  const askedSystems = [
    ...new Set((asked?.rows ?? []).filter((r) => r.remaining > 0).map((r) => r.item.system as SystemId))
  ];
  const forms = projectForms.filter((x) => askedSystems.includes(x.system));
  const formErrors = checkSrfAnswers(forms, askedSystems, answers).errors;
  const failed = (e: unknown) => toast.error(errorText(t, e));

  const send = () => {
    if (!asked) return;
    const tomorrow = new Date(now + 86_400_000).toISOString();
    request.mutate(
      {
        projectId: p.id,
        neededBy: asked.phase.start > tomorrow ? asked.phase.start : tomorrow,
        lines: asked.rows
          .filter((r) => r.remaining > 0)
          .map(({ item, remaining }) => ({
            id: `${item.id}-${now}`,
            system: item.system,
            name: item.name,
            brand: item.brand,
            model: item.model,
            qty: remaining,
            unitCost: item.unitCost
          })),
        priority: asked.rows.some((r) => r.state === 'late') ? 'urgent' : 'normal',
        ...(forms.length ? { forms: answers } : {})
      },
      {
        onSuccess: () => {
          toast.success(t('projects.matPlan.requested'));
          setAsking(null);
          setAnswers({});
        },
        onError: failed
      }
    );
  };

  return (
    <Card>
      <CardHeader title={t('projects.matPlan.title')} subtitle={t('projects.matPlan.hint')} />
      <div className="space-y-5 px-5 pb-5 text-[13px]">
        {groups.map(({ phase, rows: list }) => (
          <section key={phase.id}>
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-medium">
                {f.l(phase.name)}{' '}
                <span className="text-xs font-normal text-fg-subtle">
                  {t('projects.matPlan.neededBy', { date: f.date(phase.start) })}
                </span>
              </h4>
              {can('technical', 'create') && !done && list.some((r) => r.remaining > 0) && (
                <Button
                  size="xs"
                  icon={<PackagePlusIcon />}
                  disabledReason={teamBlocked ? t(teamBlocked) : undefined}
                  onClick={() => setAsking(phase.id)}
                >
                  {t('projects.matPlan.request')}
                </Button>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px]">
                <thead className="text-xs text-fg-subtle">
                  <tr>
                    <th className="py-1.5 text-start font-medium">{t('materials.col.name')}</th>
                    <th className="py-1.5 text-end font-medium">{t('boq.col.qty')}</th>
                    <th className="py-1.5 text-end font-medium">{t('projects.matPlan.requestedQty')}</th>
                    <th className="py-1.5 text-end font-medium">{t('projects.matPlan.remaining')}</th>
                    <th className="px-4 py-1.5 text-start font-medium">{t('projects.matPlan.orderBy')}</th>
                    <th className="py-1.5" aria-label={t('common.edit')} />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.map((r) => (
                    <tr key={r.item.id}>
                      <td className="py-1.5">
                        {f.l(r.item.name)} <span className="font-mono text-xs text-fg-subtle">{r.item.model}</span>
                      </td>
                      <td className="py-1.5 text-end tabular-nums">{f.number(r.item.qty)}</td>
                      <td className="py-1.5 text-end tabular-nums">{f.number(r.requested)}</td>
                      <td className="py-1.5 text-end tabular-nums">{f.number(r.remaining)}</td>
                      <td className="px-4 py-1.5">
                        <span className="flex flex-wrap items-center gap-2">
                          {r.state !== 'covered' && <span className="tabular-nums">{f.date(r.orderBy)}</span>}
                          <Badge tone={tones[r.state]}>{t(`projects.matPlan.state.${r.state}`)}</Badge>
                        </span>
                      </td>
                      <td className="py-1.5 text-end">
                        {canPlan && (
                          <Button
                            size="iconSm"
                            variant="ghost"
                            aria-label={`${t('projects.matPlan.edit')}: ${f.l(r.item.name)}`}
                            onClick={() => setEditing(r)}
                          >
                            <PencilIcon />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
      {editing && (
        <FormDialog
          open
          onClose={() => setEditing(null)}
          schema={materialPlanSchema}
          serverError={save.error}
          busy={save.isPending}
          title={t('projects.matPlan.edit')}
          description={f.l(editing.item.name)}
          submitLabel={t('common.save')}
          initial={{ phaseId: editing.phase.id, leadDays: String(editing.leadDays) }}
          fields={[
            {
              name: 'phaseId',
              label: t('gantt.phase'),
              type: 'select',
              required: true,
              options: p.phases.map((ph) => ({ value: ph.id, label: f.l(ph.name) }))
            },
            { name: 'leadDays', label: t('projects.matPlan.leadDays'), type: 'quantity', required: true }
          ]}
          onSubmit={(v) =>
            save.mutate(
              { id: p.id, items: [{ boqItemId: editing.item.id, ...v }] },
              {
                onSuccess: () => {
                  toast.success(t('common.updated'));
                  setEditing(null);
                },
                onError: failed
              }
            )
          }
        />
      )}
      <Dialog
        open={asked !== undefined}
        onClose={() => setAsking(null)}
        title={t('projects.matPlan.request')}
        description={t('projects.matPlan.requestBody', { phase: asked ? f.l(asked.phase.name) : '' })}
        footer={
          <>
            <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={request.isPending}
              disabled={Object.keys(formErrors).length > 0}
              onClick={send}
            >
              {t('projects.matPlan.request')}
            </Button>
          </>
        }
      >
        <SrfFormFields forms={forms} value={answers} onChange={setAnswers} errors={formErrors} />
      </Dialog>
    </Card>
  );
}
