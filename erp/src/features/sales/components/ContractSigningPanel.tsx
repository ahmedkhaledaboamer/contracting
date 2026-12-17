import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BanIcon, CreditCardIcon, MessageSquareQuoteIcon, RocketIcon, SendIcon } from 'lucide-react';
import type { Contract } from '../../../types/records';
import type { Invoice, Payment } from '../../../types/backoffice';
import type { PublicLinkSummary } from '../../../types/portal';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { useEmployeeById } from '../../../hooks/useLookups';
import { Button } from '../../../components/ui/Button';
import { FormDialog } from '../../../components/ui/FormDialog';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { salesRepository } from '../repository';
import { verbalAcceptanceSchema } from '../../portal/schemas';
import { gateReason } from '../gateReason';
import { ProjectGateChecklist } from './ProjectGateChecklist';
import { StartExceptionCard } from './StartExceptionCard';
import { linkReadyText } from '../linkReadyText';
import { useFeature } from '../../../hooks/useLookups';

const awaiting = (c: Contract) => c.status === 'draft' || c.status === 'signaturePending';

/**
 * Everything staff do between an approved quotation and a project: note a verbal yes, send and revoke the
 * customer's links, follow the signing and payment gate, and create the project once the gate is open.
 */
export function ContractSigningPanel({
  contract,
  invoices,
  payments,
  canEdit,
  onShowLink,
  onCreateProject
}: {
  contract: Contract;
  invoices: Invoice[];
  payments: Payment[];
  canEdit: boolean;
  onShowLink: (link: PublicLinkSummary) => void;
  onCreateProject: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const employeeById = useEmployeeById();
  // Without SMS (Settings › Features) the code goes by email, so it is asked for only when ticked.
  const smsOn = useFeature('sms');
  const [requireCode, setRequireCode] = useState(smsOn);
  const [logging, setLogging] = useState(false);
  const send = useCommand(salesRepository.sendContractLink);
  const revoke = useCommand(salesRepository.revokeContractLink);
  const verbal = useCommand(salesRepository.logVerbalAcceptance);
  const noAccess = canEdit ? undefined : t('common.noPermission');
  const blocked = gateReason(contract.gate);
  const actor = (id: string) =>
    id === 'client'
      ? t('contracts.events.client')
      : id.startsWith('system')
        ? t('contracts.events.system')
        : f.l(employeeById(id)?.name);
  const sendLink = (kind: 'sign' | 'pay') =>
    send.mutate(
      { id: contract.id, kind, otp: kind === 'sign' ? requireCode : undefined },
      {
        onSuccess: (link) => {
          toast.success(linkReadyText(t, link));
          onShowLink(link);
        },
        onError: (e) => toast.error(errorText(t, e))
      }
    );

  return (
    <div className="space-y-4 text-[13px]">
      {contract.onHold && (
        <p className="rounded-lg border border-warning/40 bg-warning-soft px-3 py-2">{t('contracts.blocked.onHold')}</p>
      )}
      {awaiting(contract) && !contract.onHold && (
        <section className="space-y-2 rounded-lg border border-line p-3">
          {contract.verbalAcceptance ? (
            <p className="flex items-start gap-2">
              <MessageSquareQuoteIcon className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
              <span>
                {t('contracts.verbal.logged', {
                  name: actor(contract.verbalAcceptance.by),
                  date: f.date(contract.verbalAcceptance.at)
                })}
                {contract.verbalAcceptance.note && (
                  <span className="block text-fg-muted">“{contract.verbalAcceptance.note}”</span>
                )}
                <span className="block text-xs text-fg-subtle">{t('contracts.verbal.notSignature')}</span>
              </span>
            </p>
          ) : (
            <Button
              size="sm"
              icon={<MessageSquareQuoteIcon />}
              disabledReason={noAccess}
              onClick={() => setLogging(true)}
            >
              {t('contracts.verbal.log')}
            </Button>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              size="sm"
              variant="primary"
              icon={<SendIcon />}
              loading={send.isPending}
              disabledReason={noAccess}
              onClick={() => sendLink('sign')}
            >
              {t('links.sendSign')}
            </Button>
            <label className="inline-flex items-center gap-2 text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={requireCode}
                onChange={(e) => setRequireCode(e.target.checked)}
                className="size-4 accent-[var(--color-accent)]"
              />
              {t(smsOn ? 'links.requireCode' : 'links.requireCodeEmail')}
            </label>
          </div>
        </section>
      )}

      {contract.status === 'signed' && !contract.gate?.firstPaymentVerified && (
        <Button
          size="sm"
          icon={<CreditCardIcon />}
          loading={send.isPending}
          disabledReason={noAccess}
          onClick={() => sendLink('pay')}
        >
          {t('links.sendPay')}
        </Button>
      )}

      {(contract.links?.length ?? 0) > 0 && (
        <section>
          <p className="mb-1.5 text-xs font-medium text-fg-subtle">{t('links.history')}</p>
          <ul className="divide-y divide-line rounded-lg border border-line">
            {contract.links?.map((l) => (
              <li key={l.path} className="flex items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <span className="flex items-center gap-2">
                    {t(`links.kind.${l.kind}`)}
                    <StatusBadge status={l.status} />
                  </span>
                  <span className="block truncate text-xs text-fg-subtle">
                    {t(`links.channel.${l.channel}`)} · {l.recipient} · {f.date(l.sentAt)}
                    {l.otpRequired && ` · ${t('links.withCode')}`}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button size="xs" variant="ghost" onClick={() => onShowLink(l)}>
                    {t('links.view')}
                  </Button>
                  {l.status === 'active' && l.kind !== 'handover' && (
                    <Button
                      size="xs"
                      variant="ghost"
                      icon={<BanIcon />}
                      loading={revoke.pendingInputs.some((v) => v.id === contract.id && v.kind === l.kind)}
                      disabledReason={noAccess}
                      onClick={() =>
                        revoke.mutate(
                          { id: contract.id, kind: l.kind as 'sign' | 'pay' },
                          {
                            onSuccess: () => toast.success(t('links.revokedToast')),
                            onError: (e) => toast.error(errorText(t, e))
                          }
                        )
                      }
                    >
                      {t('links.revoke')}
                    </Button>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {contract.status !== 'converted' && (
        <>
          <ProjectGateChecklist contract={contract} invoices={invoices} payments={payments} />
          <StartExceptionCard contract={contract} />
          <Button
            size="sm"
            variant="primary"
            icon={<RocketIcon />}
            disabledReason={noAccess ?? (blocked ? t(blocked) : undefined)}
            onClick={onCreateProject}
          >
            {t('contracts.convert')}
          </Button>
          {blocked && (
            <p className="text-xs text-fg-subtle" aria-live="polite">
              {t(blocked)}
            </p>
          )}
        </>
      )}

      {contract.events.length > 0 && (
        <section>
          <p className="mb-1.5 text-xs font-medium text-fg-subtle">{t('contracts.events.title')}</p>
          <ol className="space-y-1.5 border-s border-line ps-3">
            {[...contract.events].reverse().map((e) => (
              <li key={e.id} className="text-xs">
                <span className="text-fg">{t(`contracts.events.type.${e.type}`)}</span>
                <span className="text-fg-subtle">
                  {' '}
                  · {actor(e.by)} · {f.date(e.at)}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <FormDialog
        open={logging}
        onClose={() => setLogging(false)}
        title={t('contracts.verbal.title')}
        description={t('contracts.verbal.body')}
        submitLabel={t('contracts.verbal.log')}
        schema={verbalAcceptanceSchema}
        busy={verbal.isPending}
        serverError={verbal.error}
        fields={[{ name: 'note', label: t('contracts.verbal.note'), type: 'textarea' }]}
        onSubmit={({ note }) =>
          verbal.mutate(
            { id: contract.id, note },
            {
              onSuccess: () => {
                toast.success(t('contracts.verbal.loggedToast'));
                setLogging(false);
              },
              onError: (e) => toast.error(errorText(t, e))
            }
          )
        }
      />
    </div>
  );
}
