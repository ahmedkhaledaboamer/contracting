import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import type { PreventiveVisit, ReportMaterial } from '../../../types/backoffice';
import { Button } from '../../../components/ui/Button';
import { Dialog } from '../../../components/ui/Dialog';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { SignaturePad } from '../../../components/ui/SignaturePad';
import { useClientById, useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { serviceRepository } from '../repository';
import { MaterialRows, PhotoPicker, PrintReportButton, ReportReviewPanel } from './ReportParts';

/** SRV-02: ends a preventive visit with its report: work, materials, times, photos and the customer's signature. */
export function VisitReportDialog({ visit, onClose }: { visit: PreventiveVisit; onClose: () => void }) {
  const { t } = useTranslation();
  const save = useCommand(serviceRepository.completeVisit);
  const old = visit.report;
  const [form, setForm] = useState({
    workDone: old?.workDone ?? '',
    findings: old?.findings ?? '',
    outcome: old?.outcome ?? ('resolved' as 'resolved' | 'unresolved'),
    arrivedAt: old?.arrivedAt ?? '10:00',
    leftAt: old?.leftAt ?? '11:00',
    signedBy: old?.signedBy ?? ''
  });
  const [materials, setMaterials] = useState<ReportMaterial[]>(old?.materials ?? []);
  const [photos, setPhotos] = useState<string[]>([]);
  const [signature, setSignature] = useState('');
  const set = (patch: Partial<typeof form>) => setForm((s) => ({ ...s, ...patch }));
  const missing = !form.workDone.trim()
    ? t('svc.rules.workDoneRequired')
    : form.outcome === 'unresolved' && !form.findings.trim()
      ? t('svc.rules.findingsRequired')
      : !(form.leftAt > form.arrivedAt)
        ? t('svc.rules.visitTimes')
        : !form.signedBy.trim() || !signature
          ? t('svc.rules.signatureRequired')
          : undefined;
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('svc.report.visitTitle', { code: visit.code })}
      description={old?.review.reason}
      footer={
        <Button
          size="sm"
          variant="primary"
          loading={save.isPending}
          disabledReason={missing}
          onClick={() =>
            save.mutate(
              {
                id: visit.id,
                ...form,
                materials: materials.filter((m) => m.name.trim() && m.qty > 0),
                photos,
                signature
              },
              {
                onSuccess: () => {
                  toast.success(t('svc.visit.completed', { code: visit.code }));
                  onClose();
                },
                onError: (e) => toast.error(errorText(t, e))
              }
            )
          }
        >
          {t('svc.visit.complete')}
        </Button>
      }
    >
      <div className="grid gap-4 text-[13px] sm:grid-cols-2">
        <Field label={t('svc.report.arrived')} htmlFor="vr-in" required>
          <Input id="vr-in" type="time" value={form.arrivedAt} onChange={(e) => set({ arrivedAt: e.target.value })} />
        </Field>
        <Field label={t('svc.report.left')} htmlFor="vr-out" required>
          <Input id="vr-out" type="time" value={form.leftAt} onChange={(e) => set({ leftAt: e.target.value })} />
        </Field>
        <Field label={t('svc.notes.workDone')} htmlFor="vr-work" required className="sm:col-span-2">
          <Textarea id="vr-work" rows={3} value={form.workDone} onChange={(e) => set({ workDone: e.target.value })} />
        </Field>
        <Field label={t('svc.report.outcome')} htmlFor="vr-outcome" className="sm:col-span-2">
          <Select
            id="vr-outcome"
            value={form.outcome}
            onChange={(e) => set({ outcome: e.target.value as 'resolved' | 'unresolved' })}
          >
            <option value="resolved">{t('svc.report.outcomes.resolved')}</option>
            <option value="unresolved">{t('svc.report.outcomes.unresolved')}</option>
          </Select>
        </Field>
        <Field label={t('svc.notes.findings')} htmlFor="vr-find" className="sm:col-span-2">
          <Textarea id="vr-find" rows={2} value={form.findings} onChange={(e) => set({ findings: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <MaterialRows value={materials} onChange={setMaterials} />
        </div>
        <div className="sm:col-span-2">
          <PhotoPicker value={photos} onChange={(list) => setPhotos((s) => [...s, ...list])} />
        </div>
        <Field label={t('svc.report.signedBy')} htmlFor="vr-signer" required className="sm:col-span-2">
          <Input id="vr-signer" value={form.signedBy} onChange={(e) => set({ signedBy: e.target.value })} />
        </Field>
        <div className="sm:col-span-2">
          <p className="mb-1 text-xs text-fg-subtle">{t('svc.field.signature')}</p>
          <SignaturePad label={t('svc.field.signature')} onChange={(data) => setSignature(data ?? '')} />
        </div>
      </div>
    </Dialog>
  );
}

/** A visit's report with its review, and where the visit was moved from. */
export function VisitReportView({ visit, onResend }: { visit: PreventiveVisit; onResend: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role, can } = usePermission();
  const employeeById = useEmployeeById();
  const client = useClientById()(visit.clientId);
  const review = useCommand(serviceRepository.reviewVisitReport);
  const r = visit.report;
  const person = (id?: string) => f.l(employeeById(id ?? '')?.name);
  return (
    <div className="space-y-4 text-[13px]">
      {(visit.moves ?? []).length > 0 && (
        <section>
          <h3 className="mb-1 text-xs font-medium text-fg-subtle">{t('svc.schedule.moves')}</h3>
          <ul className="space-y-1">
            {visit.moves?.map((m) => (
              <li key={m.at}>
                {f.date(m.from)} {f.isRtl ? '←' : '→'} {f.date(m.to)} · {m.reason}{' '}
                <span className="text-xs text-fg-subtle">{person(m.by)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {r && (
        <section className="space-y-3">
          <h3 className="text-xs font-medium text-fg-subtle">{t('svc.report.title')}</h3>
          <p className="whitespace-pre-line">{r.workDone}</p>
          {r.outcome === 'unresolved' && (
            <p className="font-medium text-danger">{t('svc.report.outcomes.unresolved')}</p>
          )}
          {r.findings && <p className="whitespace-pre-line text-fg-muted">{r.findings}</p>}
          <p className="text-fg-muted">
            <bdi>
              {r.arrivedAt} – {r.leftAt}
            </bdi>{' '}
            · {person(visit.doneBy)}
          </p>
          {r.materials.length > 0 && (
            <p>
              {t('svc.report.materials')}: {r.materials.map((m) => `${m.name} × ${f.number(m.qty)}`).join(' · ')}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            {r.photos.map((src, i) => (
              <img key={i} src={src} alt="" className="size-24 rounded-md object-cover" />
            ))}
          </div>
          <div>
            <img
              src={r.signature}
              alt={t('svc.field.signature')}
              className="h-16 rounded border border-line bg-white"
            />
            <p className="text-xs text-fg-subtle">{r.signedBy}</p>
          </div>
          <ReportReviewPanel
            review={r.review}
            authorId={visit.doneBy}
            canReview={mayCall(role, 'service', 'reviewVisitReport', false)}
            busy={review.isPending}
            onDecide={(approve, reason) =>
              review.mutate(
                { id: visit.id, approve, reason },
                {
                  onSuccess: () => toast.success(t('common.updated')),
                  onError: (e) => toast.error(errorText(t, e))
                }
              )
            }
          />
          <div className="flex gap-2">
            {r.review.status === 'returned' && can('maintenance', 'edit') && (
              <Button size="sm" variant="primary" onClick={onResend}>
                {t('svc.report.resend')}
              </Button>
            )}
            <PrintReportButton
              report={{
                code: visit.code,
                title: 'svc.report.title',
                facts: [
                  ['svc.col.client', client ? `${client.name.en} · ${client.name.ar}` : ''],
                  ['svc.visit.date', f.date(visit.date)],
                  ['svc.col.tech', person(visit.doneBy)],
                  ['svc.report.arrived', r.arrivedAt],
                  ['svc.report.left', r.leftAt],
                  ['svc.notes.workDone', r.workDone],
                  ['svc.notes.findings', r.findings ?? '']
                ],
                materials: r.materials,
                photos: r.photos,
                signedBy: r.signedBy,
                signature: r.signature
              }}
            />
          </div>
        </section>
      )}
    </div>
  );
}
