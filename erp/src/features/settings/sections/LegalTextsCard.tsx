import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { SaveIcon } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Field, Select, Textarea } from '../../../components/ui/Input';
import { useEmployeeName } from '../../../hooks/useLookups';
import { usePermission } from '../../../hooks/usePermission';
import { mayCall } from '../../../lib/accessPolicy';
import { errorText } from '../../../lib/api/errorText';
import { legalTextKeys } from '../../../lib/api/queryKeys';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import type { L } from '../../../types/domain';
import { insightsRepository } from '../../insights/repository';
import { ReadOnlyNotice } from '../components/ReadOnlyNotice';
import { SettingsCard } from '../components/SettingsCard';
import { LEGAL_TEXT_MAX, legalTextKinds, needsApproval, type LegalTextKind, type LegalTextView } from '../legalTexts';

/**
 * Settings › Document templates: the customer portal's Terms of Use and Privacy Policy and the email signature, each
 * in English and Arabic. Every save is a new version; empty (the default) means the portal shows and asks nothing and
 * emails go without a signature. A change to the Terms or the Privacy Policy waits for the CEO or GM (not its editor:
 * Workspace › Approvals) before the portal shows it.
 */
export function LegalTextsCard() {
  const { t } = useTranslation();
  const { role } = usePermission();
  const reads = mayCall(role, 'insights', 'legalTexts', true);
  const { data } = useQuery({
    queryKey: legalTextKeys.list(),
    queryFn: ({ signal }) => insightsRepository.legalTexts(undefined, signal),
    enabled: reads
  });
  const [kind, setKind] = useState<LegalTextKind>('portalTerms');
  if (!reads) return null;
  const current = data?.find((x) => x.kind === kind);
  return (
    <div className="space-y-4">
      <Field label={t('settings.legal.text')} htmlFor="legal-kind" className="max-w-xs">
        <Select id="legal-kind" value={kind} onChange={(e) => setKind(e.target.value as LegalTextKind)}>
          {legalTextKinds.map((k) => (
            <option key={k} value={k}>
              {t(`settings.legal.kind.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      {current && <LegalEditor key={`${kind}-${current.version}-${current.pending?.id ?? ''}`} current={current} />}
    </div>
  );
}

function LegalEditor({ current }: { current: LegalTextView }) {
  const { t } = useTranslation();
  const f = useFormat();
  const nameOf = useEmployeeName();
  const { role } = usePermission();
  const approval = needsApproval(current.kind);
  const canEdit = mayCall(role, 'insights', 'setLegalText', false);
  const save = useCommand(insightsRepository.setLegalText);
  const [text, setText] = useState<L>(current.text);
  const max = LEGAL_TEXT_MAX[current.kind];
  const submit = () =>
    save.mutate(
      { kind: current.kind, text },
      {
        onSuccess: () => toast.success(t(approval ? 'settings.legal.submitted' : 'settings.legal.published')),
        onError: (e) => toast.error(errorText(t, e))
      }
    );
  return (
    <SettingsCard
      title={t(`settings.legal.kind.${current.kind}`)}
      description={t(`settings.legal.hint.${current.kind}`)}
      actions={
        <>
          <Badge tone="neutral">
            {current.version === 0
              ? t('settings.legal.notSet')
              : t('settings.docTemplates.version', { n: f.number(current.version) })}
          </Badge>
          <Button
            size="sm"
            variant="primary"
            icon={<SaveIcon />}
            loading={save.isPending}
            disabledReason={
              !canEdit ? t('common.noPermission') : current.pending ? t('security.changes.err.pending') : undefined
            }
            onClick={submit}
          >
            {t(approval ? 'settings.legal.submit' : 'settings.legal.publish')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {!canEdit && <ReadOnlyNotice reason={t('settings.readOnly.editors')} />}
        {current.pending ? (
          <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm">
            {t('settings.legal.pendingNote', {
              name: nameOf(current.pending.proposedBy, f.l),
              date: f.date(current.pending.proposedAt)
            })}
          </p>
        ) : (
          approval && <p className="text-xs text-fg-subtle">{t('settings.legal.approvalHint')}</p>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('settings.docTemplates.en')} htmlFor="legal-en">
            <Textarea
              id="legal-en"
              rows={current.kind === 'emailSignature' ? 4 : 12}
              maxLength={max}
              value={text.en}
              onChange={(e) => setText({ ...text, en: e.target.value })}
            />
          </Field>
          <Field label={t('settings.docTemplates.ar')} htmlFor="legal-ar">
            <Textarea
              id="legal-ar"
              dir="rtl"
              rows={current.kind === 'emailSignature' ? 4 : 12}
              maxLength={max}
              value={text.ar}
              onChange={(e) => setText({ ...text, ar: e.target.value })}
            />
          </Field>
        </div>
        {current.publishedAt && (
          <p className="text-xs text-fg-subtle">
            {t('settings.legal.publishedOn', { date: f.date(current.publishedAt) })}
            {current.approvedBy
              ? ` · ${t('settings.legal.approvedBy', { name: nameOf(current.approvedBy, f.l) })}`
              : ''}
          </p>
        )}
      </div>
    </SettingsCard>
  );
}
