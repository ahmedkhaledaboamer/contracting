import { useTranslation } from 'react-i18next';
import type { IpcView } from '../../../types/contracting';
import { useBothLanguages } from '../../../hooks/useBothLanguages';
import { useClientById, useProjectById } from '../../../hooks/useLookups';
import { escapeHtml, printHtml } from '../../../lib/exportTable';
import { useFormat } from '../../../lib/format';
import { amountInWords } from '../../../utils/amountInWords';
import { companyLogoHtml, sellerHtml, useCompanyProfile } from '../../settings/useCompanyProfile';
import { periodText } from '../api';

/**
 * Prints a payment certificate as it goes to the consultant, in both languages: the BOQ lines valued to date, the
 * summary down to the total with VAT, the total in words and the three signatures (contractor, consultant, client).
 */
export function usePrintCertificate() {
  const { i18n } = useTranslation();
  useBothLanguages();
  const f = useFormat();
  const projectById = useProjectById();
  const clientById = useClientById();
  const profile = useCompanyProfile();
  return (c: IpcView) => {
    const en = i18n.getFixedT('en');
    const ar = i18n.getFixedT('ar');
    const both = (key: string, options?: Record<string, unknown>) => `${en(key, options)} · ${ar(key, options)}`;
    const money = (n: number) => escapeHtml(f.money(n, { decimals: 2 }));
    const qty = (n: number) => escapeHtml(f.number(n, { maximumFractionDigits: 2 }));
    const pct = (n: number) => f.percent(n, 2);
    const project = projectById(c.projectId);
    const client = project ? clientById(project.clientId) : undefined;
    const x = c.figures;

    const head: [string, string][] = [
      [
        'contracting.ipc.project',
        project ? `${project.code} · ${project.title.en} · ${project.title.ar}` : c.projectId
      ],
      [
        'contracting.ipc.print.client',
        client
          ? `${client.name.en} · ${client.name.ar}${client.trn ? ` · ${both('contracting.ipc.print.trn')} ${client.trn}` : ''}`
          : '—'
      ],
      ['contracting.ipc.period', periodText(f, c)],
      ...(project?.value
        ? ([['contracting.ipc.print.contractValue', f.money(project.value)]] as [string, string][])
        : []),
      ...(c.consultantReference
        ? ([['contracting.ipc.consultantReference', c.consultantReference]] as [string, string][])
        : [])
    ];
    const lineHeads = ['item', 'rate', 'approved', 'previous', 'thisQty', 'cumulative', 'toDate', 'thisAmount'];
    const lines = c.lines
      .map((l, i) => {
        const y = x.lines[i];
        return `<tr><td>${escapeHtml(`${l.name.en} · ${l.name.ar}`)}</td><td>${money(l.unitRate)}</td><td>${qty(l.approvedQty)}</td><td>${qty(l.previousQty)}</td><td>${qty(y.thisQty)}</td><td>${qty(l.cumulativeQty)}</td><td>${money(y.cumulativeAmount)}</td><td>${money(y.thisAmount)}</td></tr>`;
      })
      .join('');
    const summary: [string, number][] = [
      [both('contracting.ipc.summary.grossCumulative'), x.grossCumulative],
      [both('contracting.ipc.summary.grossPrevious'), -x.grossPrevious],
      [both('contracting.ipc.summary.grossThis'), x.grossThis],
      [both('contracting.ipc.summary.retention', { p: pct(c.retentionPercent) }), -x.retentionThis],
      [both('contracting.ipc.summary.advance', { p: pct(c.advanceRecoveryPercent) }), -x.advanceThis],
      ...c.deductions.map((d): [string, number] => [
        `${both('contracting.ipc.summary.deductions')}: ${d.label}`,
        -d.amount
      ]),
      [both('contracting.ipc.summary.net'), x.net],
      ...(x.carried ? ([[both('contracting.ipc.summary.carried'), x.carried]] as [string, number][]) : []),
      [both('contracting.ipc.summary.due'), x.due],
      [both('contracting.ipc.summary.vat', { p: pct(c.vatRate) }), x.vat],
      [both('contracting.ipc.summary.total'), x.total]
    ];
    const signatures = ['contractor', 'consultant', 'client'];

    printHtml(
      c.code,
      f.isRtl,
      `${companyLogoHtml(profile)}<h1>${escapeHtml(both('contracting.ipc.print.title'))}</h1>` +
        `<p>${escapeHtml(c.code)} · ${escapeHtml(both('contracting.ipc.numberN', { n: c.number }))}</p>` +
        `<p>${sellerHtml(profile, { licence: both('settings.company.licenceShort') })}</p>` +
        `<table>${head.map(([key, v]) => `<tr><th>${escapeHtml(both(key))}</th><td>${escapeHtml(v)}</td></tr>`).join('')}</table>` +
        `<table><thead><tr>${lineHeads.map((k) => `<th>${escapeHtml(both(`contracting.ipc.lines.${k}`))}</th>`).join('')}</tr></thead><tbody>${lines}</tbody></table>` +
        `<table>${summary.map(([label, v]) => `<tr><th>${escapeHtml(label)}</th><td>${money(v)}</td></tr>`).join('')}</table>` +
        `<p>${escapeHtml(amountInWords(x.total, 'en'))}<br><span dir="rtl">${escapeHtml(amountInWords(x.total, 'ar'))}</span></p>` +
        `<table><tr>${signatures.map((k) => `<th>${escapeHtml(both(`contracting.ipc.print.${k}`))}</th>`).join('')}</tr><tr>${signatures.map(() => '<td style="height:64px"></td>').join('')}</tr></table>`
    );
  };
}
