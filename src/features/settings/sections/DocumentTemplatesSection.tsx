import { useMemo, useState, type ChangeEvent } from 'react';
import qrcode from 'qrcode-generator';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { ImageUpIcon, SendIcon, Trash2Icon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Input, Select, Textarea } from '../../../components/ui/Input';
import { Skeleton } from '../../../components/ui/Skeleton';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { cn } from '../../../lib/cn';
import { documentAssetKeys, documentTemplateKeys, materialKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { L } from '../../../types/domain';
import { insightsRepository } from '../../insights/repository';
import { presalesRepository } from '../../presales/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { readUpload } from '../../../utils/readUpload';
import {
  documentAssetSlots,
  documentKinds,
  MAX_DOCUMENT_IMAGE_BYTES,
  previewDocument,
  type DocumentAssets,
  type DocumentAssetSlot,
  type DocumentKind,
  type DocumentTemplateView,
  type TemplateContent
} from '../documentTemplates';
import { useCompanyProfile } from '../useCompanyProfile';
import { LegalTextsCard } from './LegalTextsCard';

/**
 * INT-03, Settings › Document templates: per official PDF (quotation, tax invoice, proforma, contract) the header and
 * footer lines, the terms block and the optional parts, with a preview from sample data. A change waits for the CEO
 * or GM and becomes the next version; a document already issued keeps the version it was issued with. The company
 * stamp and authorised signature are uploaded here; each template shows them or not (a tax invoice, its QR code too).
 */
export default function DocumentTemplatesSection() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const reads = mayCall(role, 'insights', 'documentTemplates', true);
  const query = useQuery({
    queryKey: documentTemplateKeys.list(),
    queryFn: ({ signal }) => insightsRepository.documentTemplates(undefined, signal),
    enabled: reads
  });
  const assets = useQuery({
    queryKey: documentAssetKeys.list(),
    queryFn: ({ signal }) => insightsRepository.documentAssets(undefined, signal),
    enabled: mayCall(role, 'insights', 'documentAssets', true)
  }).data;
  const [kind, setKind] = useState<DocumentKind>('quotation');
  if (!reads) return <ReadOnlyNotice reason={t('common.noPermission')} />;
  if (query.isLoading) return <Skeleton className="h-96 w-full rounded-2xl" />;
  const template = (query.data ?? []).find((x) => x.kind === kind);
  return (
    <div className="space-y-6">
      <ImagesCard assets={assets} />
      <Field label={t('settings.docTemplates.document')} htmlFor="doc-kind" className="max-w-xs">
        <Select id="doc-kind" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
          {documentKinds.map((k) => (
            <option key={k} value={k}>
              {t(`settings.docTemplates.kind.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      {template && (
        <Editor key={`${kind}-${template.version}-${template.pending?.id ?? ''}`} template={template} assets={assets} />
      )}
      <LegalTextsCard />
    </div>
  );
}

/** INT-03: the stamp and signature on file; a template version takes them when it is sent for approval. */
function ImagesCard({ assets }: { assets?: DocumentAssets }) {
  const { t } = useTranslation();
  const { role } = usePermission();
  const canEdit = mayCall(role, 'insights', 'setDocumentAsset', false);
  const save = useCommand(insightsRepository.setDocumentAsset);
  const [error, setError] = useState<Partial<Record<DocumentAssetSlot, string>>>({});
  const pick = async (slot: DocumentAssetSlot, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setError((x) => ({ ...x, [slot]: 'settings.docTemplates.err.imageType' }));
      return;
    }
    if (file.size > MAX_DOCUMENT_IMAGE_BYTES) {
      setError((x) => ({ ...x, [slot]: 'settings.docTemplates.err.imageSize' }));
      return;
    }
    setError((x) => ({ ...x, [slot]: undefined }));
    send(slot, await readUpload(file));
  };
  const send = (slot: DocumentAssetSlot, file: Awaited<ReturnType<typeof readUpload>> | null) =>
    save.mutate(
      { slot, file },
      {
        onSuccess: () => toast.success(t(file ? 'settings.docTemplates.uploaded' : 'settings.docTemplates.removed')),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <SettingsCard title={t('settings.docTemplates.images')} description={t('settings.docTemplates.imagesDescription')}>
      <div className="grid gap-4 sm:grid-cols-2">
        {documentAssetSlots.map((slot) => {
          const name = t(`settings.docTemplates.slot.${slot}`);
          const asset = assets?.[slot];
          return (
            <Field key={slot} label={name} error={error[slot] ? t(error[slot]) : undefined}>
              <div className="flex items-center gap-3">
                <span className="flex h-16 w-28 items-center justify-center overflow-hidden rounded-lg border border-line bg-white">
                  {asset ? (
                    <img src={asset.url} alt={name} className="max-h-14 max-w-24 object-contain" />
                  ) : (
                    <ImageUpIcon className="size-5 text-fg-subtle" aria-label={t('settings.docTemplates.none')} />
                  )}
                </span>
                <label
                  className={cn(
                    'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-surface px-3 text-[13px] text-fg shadow-card hover:bg-surface-2',
                    (!canEdit || save.isPending) && 'pointer-events-none opacity-60'
                  )}
                >
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    className="sr-only"
                    disabled={!canEdit || save.isPending}
                    aria-label={t('settings.docTemplates.upload', { name })}
                    onChange={(e) => void pick(slot, e)}
                  />
                  {t('settings.docTemplates.upload', { name })}
                </label>
                {asset && canEdit && (
                  <Button
                    size="iconSm"
                    variant="ghost"
                    aria-label={t('settings.docTemplates.remove', { name })}
                    onClick={() => send(slot, null)}
                  >
                    <Trash2Icon />
                  </Button>
                )}
              </div>
            </Field>
          );
        })}
      </div>
    </SettingsCard>
  );
}

/** A QR code image of a text. */
function QrImage({ text, alt }: { text: string; alt: string }) {
  const src = useMemo(() => {
    const q = qrcode(0, 'M');
    q.addData(text, 'Byte');
    q.make();
    return q.createDataURL(2, 1);
  }, [text]);
  return <img src={src} alt={alt} title={text} className="size-20" />;
}

function TextPair({
  id,
  label,
  value,
  onChange,
  long
}: {
  id: string;
  label: string;
  value: L;
  onChange: (v: L) => void;
  long?: boolean;
}) {
  const { t } = useTranslation();
  const Control = long ? Textarea : Input;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={`${label} · ${t('settings.docTemplates.en')}`} htmlFor={`${id}-en`}>
        <Control id={`${id}-en`} value={value.en} onChange={(e) => onChange({ ...value, en: e.target.value })} />
      </Field>
      <Field label={`${label} · ${t('settings.docTemplates.ar')}`} htmlFor={`${id}-ar`}>
        <Control
          id={`${id}-ar`}
          dir="rtl"
          value={value.ar}
          onChange={(e) => onChange({ ...value, ar: e.target.value })}
        />
      </Field>
    </div>
  );
}

function Editor({ template, assets }: { template: DocumentTemplateView; assets?: DocumentAssets }) {
  const { t } = useTranslation();
  const f = useFormat();
  const { role } = usePermission();
  const canPropose = mayCall(role, 'insights', 'proposeDocumentTemplate', false);
  const propose = useCommand(insightsRepository.proposeDocumentTemplate);
  const company = useCompanyProfile();
  const [draft, setDraft] = useState<TemplateContent>({
    header: template.header,
    footer: template.footer,
    terms: template.terms,
    show: template.show
  });
  // Sample lines from the catalogue (the built-in sample when the role does not read it).
  const sample = useQuery({
    queryKey: materialKeys.list(),
    queryFn: ({ signal }) => presalesRepository.listMaterials(undefined, signal),
    enabled: mayCall(role, 'presales', 'listMaterials', true)
  }).data;
  // The draft shows the images on file now: those a version sent now would keep.
  const preview = previewDocument(
    template.kind,
    { ...draft, stamp: assets?.stamp?.url ?? null, signature: assets?.signature?.url ?? null },
    company,
    (sample ?? []).slice(0, 3)
  );
  const pending = template.pending;
  const submit = () =>
    propose.mutate(
      { kind: template.kind, ...draft },
      { onSuccess: () => toast.success(t('security.changes.sent')), onError: (e) => toast.error(errorText(t, e)) }
    );

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <SettingsCard
        title={t(`settings.docTemplates.kind.${template.kind}`)}
        description={t('settings.docTemplates.hint')}
        actions={
          <>
            <Badge tone="neutral">
              {template.version === 0
                ? t('settings.docTemplates.builtIn')
                : t('settings.docTemplates.version', { n: f.number(template.version) })}
            </Badge>
            <Button
              size="sm"
              variant="primary"
              icon={<SendIcon />}
              loading={propose.isPending}
              disabledReason={
                !canPropose ? t('common.noPermission') : pending ? t('security.changes.err.pending') : undefined
              }
              onClick={submit}
            >
              {t('settings.docTemplates.propose')}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {pending && (
            <p role="status" className="rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[13px]">
              {t('settings.docTemplates.pending', { date: f.date(pending.proposedAt) })}
            </p>
          )}
          {!canPropose && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
          <TextPair
            id="doc-header"
            label={t('settings.docTemplates.header')}
            value={draft.header}
            onChange={(header) => setDraft({ ...draft, header })}
          />
          <TextPair
            id="doc-footer"
            label={t('settings.docTemplates.footer')}
            value={draft.footer}
            onChange={(footer) => setDraft({ ...draft, footer })}
          />
          <TextPair
            id="doc-terms"
            long
            label={t('settings.docTemplates.terms')}
            value={draft.terms}
            onChange={(terms) => setDraft({ ...draft, terms })}
          />
          {template.optional.length > 0 && (
            <fieldset className="space-y-2">
              <legend className="mb-1 text-[13px] font-medium">{t('settings.docTemplates.parts')}</legend>
              {template.optional.map((part) => (
                <label key={part} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    className="size-3.5 accent-[var(--color-accent)]"
                    checked={draft.show[part] ?? true}
                    onChange={(e) => setDraft({ ...draft, show: { ...draft.show, [part]: e.target.checked } })}
                  />
                  {t(`settings.docTemplates.part.${part}`)}
                </label>
              ))}
            </fieldset>
          )}
          <p className="text-xs text-fg-subtle">{t('settings.docTemplates.imagesHint')}</p>
          <p className="text-xs text-fg-subtle">{t('settings.docTemplates.legal')}</p>
          {template.history.length > 0 && (
            <ul className="divide-y divide-line rounded-lg border border-line text-xs">
              {template.history.map((h) => (
                <li key={h.version} className="flex justify-between gap-3 px-3 py-1.5">
                  <span>{t('settings.docTemplates.version', { n: f.number(h.version) })}</span>
                  <span className="text-fg-subtle">{f.date(h.approvedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </SettingsCard>

      <SettingsCard title={t('settings.docTemplates.preview')} description={t('settings.docTemplates.previewHint')}>
        <article
          aria-label={t('settings.docTemplates.preview')}
          className="relative space-y-3 overflow-hidden rounded-lg border border-line bg-white p-5 text-[11px] text-black"
        >
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center text-5xl font-bold text-black/5 select-none">
            {t('settings.docTemplates.previewMark')}
          </span>
          <Pair value={company.legalName} bold />
          <Pair value={company.address} />
          {(preview.header.en || preview.header.ar) && <Pair value={preview.header} italic />}
          <hr className="border-black/20" />
          <Pair value={preview.title} bold />
          {preview.facts.map((x) => (
            <Pair key={x.label.en} value={{ en: `${x.label.en}: ${x.value}`, ar: `${x.label.ar}: ${x.value}` }} />
          ))}
          <table className="w-full border-collapse">
            <thead>
              <tr className="bg-black/5">
                {preview.columns.map((c) => (
                  <th
                    key={c.en}
                    style={{ width: `${c.width}%` }}
                    className={`border border-black/20 px-1 py-0.5 ${c.number ? 'text-end' : 'text-start'}`}
                  >
                    {c.en}
                    <br />
                    {c.ar}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {preview.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((v, k) => (
                    <td
                      key={k}
                      className={`border border-black/20 px-1 py-0.5 ${preview.columns[k]?.number ? 'text-end' : ''}`}
                    >
                      {typeof v === 'string' ? v : `${v.en} · ${v.ar}`}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <table className="ms-auto w-2/3 border-collapse">
            <tbody>
              {preview.totals.map((x, i) => (
                <tr key={x.label.en} className={i === preview.totals.length - 1 ? 'font-bold' : ''}>
                  <td className="border border-black/20 px-1 py-0.5 text-end">
                    {x.label.en} · {x.label.ar}
                  </td>
                  <td className="border border-black/20 px-1 py-0.5 text-end">{x.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {preview.notes.map((n, i) => (
            <Pair key={i} value={n} />
          ))}
          {(preview.qr || preview.stamp || preview.signature) && (
            <div className="flex items-end justify-between gap-4 pt-2">
              {preview.qr ? <QrImage text={preview.qr} alt={t('settings.docTemplates.qrAlt')} /> : <span />}
              <div className="flex items-end gap-6">
                {preview.stamp && (
                  <figure className="text-center">
                    <img
                      src={preview.stamp}
                      alt={t('settings.docTemplates.stampCaption')}
                      className="h-16 object-contain"
                    />
                    <figcaption className="text-[9px]">{t('settings.docTemplates.stampCaption')}</figcaption>
                  </figure>
                )}
                {preview.signature && (
                  <figure className="text-center">
                    <img
                      src={preview.signature}
                      alt={t('settings.docTemplates.signatureCaption')}
                      className="h-12 object-contain"
                    />
                    <figcaption className="text-[9px]">{t('settings.docTemplates.signatureCaption')}</figcaption>
                  </figure>
                )}
              </div>
            </div>
          )}
          {(preview.footer.en || preview.footer.ar) && (
            <div className="border-t border-black/20 pt-2">
              <Pair value={preview.footer} />
            </div>
          )}
        </article>
      </SettingsCard>
    </div>
  );
}

function Pair({ value, bold, italic }: { value: L; bold?: boolean; italic?: boolean }) {
  const cls = `${bold ? 'font-bold' : ''} ${italic ? 'italic' : ''} whitespace-pre-line`;
  return (
    <div className="grid grid-cols-2 gap-4">
      <p className={cls} dir="ltr">
        {value.en}
      </p>
      <p className={`${cls} text-end`} dir="rtl">
        {value.ar}
      </p>
    </div>
  );
}
