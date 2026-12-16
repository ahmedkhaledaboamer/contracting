import { useTranslation } from 'react-i18next';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import type { L } from '../../../types/domain';
import type { PayrollBatch, PayrollRun } from '../../../types/backoffice';
import type { PayrollLine } from '../../../utils/finance';
import { companyLogoHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';
import { useEmployeeById } from '../../../hooks/useLookups';

/** What a pay line is made of, for a payslip: earnings, then what was taken. */
export function payslipRows(line: PayrollLine): { key?: string; label?: L; amount: number }[] {
  const earnings = line.earnings ?? [];
  const items = line.items ?? [];
  const refunds = items.filter((i) => i.kind === 'refund');
  const taken = items.filter((i) => i.kind !== 'refund');
  const sum = (rows: { amount: number }[]) => rows.reduce((s, r) => s + r.amount, 0);
  const rows = [
    { key: 'finance.payroll.basic', amount: line.basic },
    ...earnings,
    { key: 'finance.payroll.allowances', amount: line.allowances - sum(earnings) - sum(refunds) },
    { key: 'finance.payroll.overtime', amount: line.overtime },
    ...refunds.map((r) => ({ key: 'hr.pay.refund', label: r.label, amount: r.amount })),
    ...(line.items
      ? taken.map((i) => ({ label: i.label, amount: -i.amount }))
      : [{ key: 'finance.payroll.deductions', amount: -line.deductions }])
  ];
  return rows.filter((r) => Math.abs(r.amount) >= 0.005);
}

/** HR-11: one payslip, in both languages, to print or save as PDF. */
export function usePrintPayslip() {
  const { i18n } = useTranslation();
  useBothLanguages();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const profile = useCompanyProfile();
  return (slip: Pick<PayrollRun, 'month' | 'kind' | 'title'> & { line: PayrollLine; paidWith?: string }) => {
    const both = (key: string) => `${i18n.getFixedT('en')(key)} · ${i18n.getFixedT('ar')(key)}`;
    const labelOf = (r: { key?: string; label?: L }) =>
      [r.key && both(r.key), r.label && (r.label.en === r.label.ar ? r.label.en : `${r.label.en} · ${r.label.ar}`)]
        .filter(Boolean)
        .join(' – ');
    const row = (label: string, value: string) => `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`;
    const name = employeeById(slip.line.employeeId);
    const rows = payslipRows(slip.line).map((r) => row(labelOf(r), f.money(r.amount)));
    const what = slip.kind && slip.kind !== 'monthly' ? both(`hr.pay.kind.${slip.kind}`) : '';
    printHtml(
      `${i18n.getFixedT('en')('hr.payslip.title')} ${slip.month}`,
      f.isRtl,
      `${companyLogoHtml(profile)}<h1>${escapeHtml(both('hr.payslip.title'))}</h1><p>${escapeHtml([slip.month, what, slip.title].filter(Boolean).join(' · '))}</p><p>${sellerHtml(profile, { licence: both('settings.company.licenceShort') })}</p><p><strong>${escapeHtml(name ? `${name.code} · ${name.name.en} · ${name.name.ar}` : slip.line.employeeId)}</strong></p>${slip.paidWith ? `<p>${escapeHtml(slip.paidWith)}</p>` : ''}<table>${rows.join('')}${row(both('finance.payroll.net'), f.money(slip.line.net))}</table>`
    );
  };
}

/** HR-13: the sheet each person paid in cash signs, or the voucher of a cheque. */
export function usePrintPaySheet() {
  const { i18n } = useTranslation();
  useBothLanguages();
  const f = useFormat();
  const employeeById = useEmployeeById();
  const profile = useCompanyProfile();
  return (run: PayrollRun, p: PayrollBatch) => {
    const both = (key: string) => `${i18n.getFixedT('en')(key)} · ${i18n.getFixedT('ar')(key)}`;
    const body = (p.lines ?? [])
      .map((l) => {
        const e = employeeById(l.employeeId);
        return `<tr><td>${escapeHtml(e?.code ?? l.employeeId)}</td><td>${escapeHtml(e ? `${e.name.en} · ${e.name.ar}` : '')}</td><td>${escapeHtml(f.money(l.amount))}</td><td style="min-width:180px;height:44px"></td></tr>`;
      })
      .join('');
    printHtml(
      `${p.reference} ${run.month}`,
      f.isRtl,
      `${companyLogoHtml(profile)}<h1>${escapeHtml(both(p.method === 'cheque' ? 'hr.pay.chequeVoucher' : 'hr.pay.cashSheet'))}</h1><p>${escapeHtml([run.month, p.reference, f.date(p.date)].join(' · '))}</p><table><tr>${['hr.col.code', 'hr.col.employee', 'hr.pay.amount', 'hr.pay.signature'].map((k) => `<th>${escapeHtml(both(k))}</th>`).join('')}</tr>${body}<tr><th colspan="2">${escapeHtml(both('common.total'))}</th><th>${escapeHtml(f.money(p.total))}</th><th></th></tr></table>`
    );
  };
}
