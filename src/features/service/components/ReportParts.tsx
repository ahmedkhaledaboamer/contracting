import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CameraIcon, CheckIcon, PlusIcon, PrinterIcon, Trash2Icon, Undo2Icon } from 'lucide-react';
import type { ReportMaterial, ReportReview } from '../../../types/backoffice';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { Input } from '../../../components/ui/Input';
import { NumberInput } from '../../../components/ui/NumberInput';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { useEmployeeById } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { readPhotos } from '../../../utils/readPhotos';
import { companyLogoHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';
import { ticketReasonSchema } from '../schemas';

const tones = { pending: 'warning', approved: 'success', returned: 'danger' } as const;

export function MaterialRows({
  value,
  onChange
}: {
  value: ReportMaterial[];
  onChange: (v: ReportMaterial[]) => void;
}) {
  const { t } = useTranslation();
  const set = (at: number, patch: Partial<ReportMaterial>) =>
    onChange(value.map((m, i) => (i === at ? { ...m, ...patch } : m)));
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-xs text-fg-subtle">{t('svc.report.materials')}</legend>
      {value.map((m, i) => (
        <div key={i} className="flex items-center gap-2">
          <Input
            className="flex-1"
            aria-label={t('svc.report.material')}
            placeholder={t('svc.report.material')}
            value={m.name}
            onChange={(e) => set(i, { name: e.target.value })}
          />
          <NumberInput
            className="w-20"
            decimals={2}
            aria-label={t('svc.report.qty')}
            value={m.qty ? String(m.qty) : ''}
            onChange={(v) => set(i, { qty: Number(v) || 0 })}
          />
          <Button
            size="iconSm"
            variant="ghost"
            aria-label={t('common.remove')}
            onClick={() => onChange(value.filter((_, k) => k !== i))}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <Button size="xs" icon={<PlusIcon />} onClick={() => onChange([...value, { name: '', qty: 1 }])}>
        {t('svc.report.addMaterial')}
      </Button>
      <p className="text-xs text-fg-subtle">{t('svc.report.noStock')}</p>
    </fieldset>
  );
}

export function PhotoPicker({ value, onChange }: { value: string[]; onChange: (add: string[]) => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  return (
    <label className="flex h-11 cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-line hover:bg-surface-2">
      <CameraIcon className="size-4" />
      {t('svc.field.photos', { n: f.number(value.length) })}
      <input
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="sr-only"
        onChange={(e) => void readPhotos(e.target.files).then(onChange)}
      />
    </label>
  );
}

export interface PrintableReport {
  code: string;
  /** Translation key of the document's title. */
  title: string;
  /** Translation key and value of each line. */
  facts: [string, string][];
  materials: ReportMaterial[];
  photos: string[];
  signedBy?: string;
  signature?: string;
}

/** SRV-02: the report on the letterhead, in both languages; the browser saves it as a PDF. */
export function PrintReportButton({ report }: { report: PrintableReport }) {
  const { t, i18n } = useTranslation();
  const f = useFormat();
  const ready = useBothLanguages();
  const company = useCompanyProfile();
  const e = escapeHtml;
  const both = (key: string) => e(`${i18n.getFixedT('en')(key)} · ${i18n.getFixedT('ar')(key)}`);
  const image = (src: string, size: number) =>
    `<img src="${e(src)}" alt="" style="max-height:${size}px;max-width:48%;margin:4px">`;
  const print = () =>
    printHtml(
      report.code,
      f.isRtl,
      `${companyLogoHtml(company)}<p>${sellerHtml(company, { licence: i18n.getFixedT('en')('settings.company.licenceShort') })}</p>
      <h1>${both(report.title)} ${e(report.code)}</h1>
      <table><tbody>${report.facts.map(([k, v]) => `<tr><th style="text-align:start;width:35%">${both(k)}</th><td style="white-space:pre-line">${e(v || '—')}</td></tr>`).join('')}</tbody></table>
      ${report.materials.length ? `<h3>${both('svc.report.materials')}</h3><table><tbody>${report.materials.map((m) => `<tr><td>${e(m.name)}</td><td style="text-align:end">${e(f.number(m.qty))}</td></tr>`).join('')}</tbody></table>` : ''}
      ${report.photos.map((p) => image(p, 220)).join('')}
      <p>${both('svc.report.signedBy')}: ${e(report.signedBy || '—')}</p>${report.signature ? image(report.signature, 90) : ''}`
    );
  return (
    <Button size="sm" icon={<PrinterIcon />} disabled={!ready} onClick={print}>
      {t('svc.report.print')}
    </Button>
  );
}

/** Where the report stands, and the decision for whoever reviews it. */
export function ReportReviewPanel({
  review,
  authorId,
  canReview,
  busy,
  onDecide
}: {
  review?: ReportReview;
  authorId?: string;
  canReview: boolean;
  busy: boolean;
  onDecide: (approve: boolean, reason?: string) => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const { user } = usePermission();
  const employeeById = useEmployeeById();
  const [returning, setReturning] = useState(false);
  if (!review) return null;
  const own = authorId === user.id ? t('svc.report.own') : undefined;
  return (
    <div className="space-y-2">
      <p className="flex flex-wrap items-center gap-2 text-[13px]">
        <Badge tone={tones[review.status]}>{t(`svc.report.status.${review.status}`)}</Badge>
        {review.by && (
          <span className="text-xs text-fg-subtle">
            {f.l(employeeById(review.by)?.name)} · {f.date(review.at ?? '')}
          </span>
        )}
      </p>
      {review.reason && <p className="text-[13px]">{review.reason}</p>}
      {review.status === 'pending' && canReview && (
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="primary"
            icon={<CheckIcon />}
            loading={busy}
            disabledReason={own}
            onClick={() => onDecide(true)}
          >
            {t('svc.report.approve')}
          </Button>
          <Button size="sm" icon={<Undo2Icon />} disabledReason={own} onClick={() => setReturning(true)}>
            {t('svc.report.return')}
          </Button>
        </div>
      )}
      {returning && (
        <FormDialog
          open
          onClose={() => setReturning(false)}
          schema={ticketReasonSchema}
          busy={busy}
          title={t('svc.report.return')}
          submitLabel={t('svc.report.return')}
          fields={[
            { name: 'reason', label: t('svc.report.reasonLabel'), type: 'textarea', required: true, full: true }
          ]}
          onSubmit={(v) => {
            setReturning(false);
            onDecide(false, v.reason);
          }}
        />
      )}
    </div>
  );
}
