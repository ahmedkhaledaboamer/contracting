import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { BanknoteIcon, PlusIcon, PrinterIcon } from 'lucide-react';
import type { PayrollDeduction } from '../../../types/backoffice';
import { Badge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';
import { Card, CardHeader } from '../../../components/ui/Card';
import { EmptyState } from '../../../components/ui/EmptyState';
import { ErrorState } from '../../../components/ui/ErrorState';
import { FormDialog } from '../../../components/ui/FormDialog';
import { PageHeader } from '../../../components/ui/PageHeader';
import { Skeleton } from '../../../components/ui/Skeleton';
import { StatusBadge } from '../../../components/ui/StatusBadge';
import { useCommand } from '../../../lib/api/useCommand';
import { useFormat } from '../../../lib/format';
import { page } from '../../../lib/layout';
import { errorText } from '../../../lib/api/errorText';
import { payslipRows, usePrintPayslip } from '../components/usePrintPayslip';
import { monthOptions, myLoanSchema, scheduleSchema, useMyPay } from '../payUi';
import { hrRepository } from '../repository';

const row = 'flex flex-wrap items-start justify-between gap-3 rounded-xl border border-line p-3 text-[13px]';

/** HR-11: one's own payslips once paid, deductions and loans. Nobody else's pay is ever here. */
export function MyPayPage() {
  const { t } = useTranslation();
  const f = useFormat();
  const print = usePrintPayslip();
  const { data, isLoading, isError, refetch } = useMyPay();
  const answer = useCommand(hrRepository.answerDeduction);
  const request = useCommand(hrRepository.requestLoan);
  const [openSlip, setOpenSlip] = useState<string | null>(null);
  const [disputing, setDisputing] = useState<PayrollDeduction | null>(null);
  const [asking, setAsking] = useState(false);
  const failed = (error: unknown) => toast.error(errorText(t, error));
  const months = monthOptions(undefined, data?.openMonth);

  return (
    <div className={page}>
      <PageHeader title={t('hr.pay.mine')} description={t('hr.pay.mineSub')} />
      {isError ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : isLoading || !data ? (
        <Skeleton className="h-40 rounded-xl" />
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader title={t('hr.pay.payslips')} subtitle={t('hr.pay.payslipsSub')} />
            <div className="space-y-2 px-5 pb-5">
              {data.payslips.length === 0 && (
                <EmptyState icon={BanknoteIcon} title={t('hr.pay.noPayslips')} className="py-6" />
              )}
              {data.payslips.map((s) => (
                <div key={s.runId} className={row}>
                  <div>
                    <p className="font-medium">
                      {s.month}
                      {s.kind !== 'monthly' && ` · ${t(`hr.pay.kind.${s.kind}`)}`}
                      {s.title && ` · ${s.title}`}
                      {s.imported && (
                        <Badge tone="info" className="ms-2">
                          {t('hr.pay.imported')}
                        </Badge>
                      )}
                    </p>
                    {s.imported && <p className="text-xs text-fg-subtle">{t('hr.pay.importedHint')}</p>}
                    <p className="text-xs text-fg-subtle">
                      {t('finance.payroll.net')}: {f.money(s.line.net)}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-expanded={openSlip === s.runId}
                      onClick={() => setOpenSlip(openSlip === s.runId ? null : s.runId)}
                    >
                      {t('hr.pay.details')}
                    </Button>
                    <Button
                      size="xs"
                      icon={<PrinterIcon />}
                      onClick={() =>
                        print(
                          s.imported
                            ? {
                                ...s,
                                paidWith: [
                                  s.method && t(`hr.pay.method.${s.method}`),
                                  s.paidAt && f.date(s.paidAt),
                                  t('hr.pay.importedHint')
                                ]
                                  .filter(Boolean)
                                  .join(' · ')
                              }
                            : s
                        )
                      }
                    >
                      {t('hr.pay.print')}
                    </Button>
                  </div>
                  {openSlip === s.runId && (
                    <dl className="w-full space-y-1 border-t border-line pt-2">
                      {payslipRows(s.line).map((r, i) => (
                        <div key={i} className="flex justify-between gap-3">
                          <dt className="text-fg-muted">
                            {[r.key && t(r.key), r.label && f.l(r.label)].filter(Boolean).join(' – ')}
                          </dt>
                          <dd>{f.money(r.amount)}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </div>
              ))}
            </div>
          </Card>
          <div className="space-y-5">
            <Card>
              <CardHeader title={t('hr.pay.myDeductions')} subtitle={t('hr.pay.myDeductionsSub')} />
              <div className="space-y-2 px-5 pb-5">
                {data.deductions.length === 0 && <p className="text-[13px] text-fg-muted">{t('hr.pay.empty')}</p>}
                {data.deductions.map((d) => (
                  <div key={d.id} className={row}>
                    <div className="min-w-0">
                      <p className="font-medium">
                        {d.reason} · {f.money(d.amount)}
                      </p>
                      <p className="text-xs text-fg-subtle">
                        {t('hr.pay.from')} {d.month} · {t('hr.pay.taken')} {f.money(d.taken ?? 0)}
                      </p>
                      {d.dispute && (
                        <p className="text-xs text-fg-subtle">
                          {t('hr.pay.disputed')}: {d.dispute.reason}
                          {d.dispute.answer && ` · ${d.dispute.answer}`}
                        </p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <StatusBadge status={d.status} />
                      <a
                        href={d.evidence.dataUrl}
                        download={d.evidence.name}
                        className="text-xs font-medium text-accent hover:underline"
                      >
                        {t('hr.pay.evidence')}
                      </a>
                      {d.status === 'approved' && !d.acknowledgedAt && (
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() =>
                            answer.mutate(
                              { id: d.id },
                              { onSuccess: () => toast.success(t('common.updated')), onError: failed }
                            )
                          }
                        >
                          {t('hr.pay.markSeen')}
                        </Button>
                      )}
                      {d.status === 'approved' && !d.dispute && (
                        <Button size="xs" variant="ghost" onClick={() => setDisputing(d)}>
                          {t('hr.pay.dispute')}
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <CardHeader
                title={t('hr.pay.tabs.loans')}
                subtitle={data.loansEnabled ? undefined : t('hr.loan.err.off')}
                action={
                  data.loansEnabled && (
                    <Button size="xs" icon={<PlusIcon />} onClick={() => setAsking(true)}>
                      {t('hr.pay.askLoan')}
                    </Button>
                  )
                }
              />
              <div className="space-y-2 px-5 pb-5">
                {data.loans.map((l) => (
                  <div key={l.id} className={row}>
                    <div>
                      <p className="font-medium">
                        {f.money(l.amount)} · {l.reason}
                      </p>
                      <p className="text-xs text-fg-subtle">
                        {t('hr.pay.monthly')} {f.money(l.monthly)} · {t('hr.pay.balance')} {f.money(l.balance ?? 0)}
                      </p>
                    </div>
                    <StatusBadge status={l.status === 'active' && !l.balance ? 'completed' : l.status} />
                  </div>
                ))}
              </div>
            </Card>
          </div>
        </div>
      )}
      <FormDialog
        key={disputing?.id ?? 'none'}
        open={disputing !== null}
        onClose={() => setDisputing(null)}
        size="sm"
        title={t('hr.pay.dispute')}
        description={t('hr.pay.disputeHint')}
        submitLabel={t('hr.pay.dispute')}
        busy={answer.isPending}
        schema={scheduleSchema.pick({ reason: true })}
        serverError={answer.error}
        fields={[{ name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true }]}
        onSubmit={({ reason }) =>
          disputing &&
          answer.mutate(
            { id: disputing.id, dispute: reason },
            {
              onSuccess: () => {
                toast.success(t('common.updated'));
                setDisputing(null);
              },
              onError: failed
            }
          )
        }
      />
      <FormDialog
        open={asking}
        onClose={() => setAsking(false)}
        title={t('hr.pay.askLoan')}
        submitLabel={t('hr.pay.sendForApproval')}
        busy={request.isPending}
        schema={myLoanSchema}
        serverError={request.error}
        initial={{ month: months[0].value }}
        fields={[
          { name: 'amount', label: t('hr.pay.amount'), type: 'amount', required: true },
          { name: 'monthly', label: t('hr.pay.monthly'), type: 'amount', required: true },
          { name: 'month', label: t('hr.pay.from'), type: 'select', required: true, options: months },
          { name: 'reason', label: t('hr.pay.reason'), type: 'textarea', required: true }
        ]}
        onSubmit={(v) =>
          request.mutate(v, {
            onSuccess: () => {
              toast.success(t('hr.pay.sentForApproval'));
              setAsking(false);
            },
            onError: failed
          })
        }
      />
    </div>
  );
}
