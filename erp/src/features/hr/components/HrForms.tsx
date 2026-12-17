import { payMethods } from '../../../types/backoffice';
import { useTranslation } from 'react-i18next';
import { useListOptions } from '../../../hooks/useFixedLists';
import { toast } from 'sonner';
import type { BranchId, Employee } from '../../../types/domain';
import type {
  Candidate,
  DocumentKind,
  EmployeeDocument,
  EmployeeProfile,
  LeaveRequest,
  PayrollRun,
  SalesTargetTerm,
  TrainingRecord,
  Weekday
} from '../../../types/backoffice';
import type { PayrollLine } from '../../../utils/finance';
import { branches } from '../../../config/cities';
import { departmentById } from '../../../config/departments';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { currentTime } from '../../../lib/dates';
import { useEmployeeById, useEmployeeList, useFeature, useProfileOf } from '../../../hooks/useLookups';
import { useLeave } from '../../backoffice/api';
import { leaveConflicts } from '../timeRules';
import { documentNeedsExpiry } from '../complianceEngine';
import { DEFAULT_ANNUAL_LEAVE_DAYS, DEFAULT_NOTICE_DAYS, TARGET_PERIODS, WEEKDAYS } from '../contractTerms';
import { hrRepository } from '../repository';
import { departmentOptions, jobTitleOptions, useOrg } from '../orgHooks';
import {
  candidateEditSchema,
  DOC_ACCEPT,
  DOCUMENT_KINDS,
  documentSchema,
  employeeEditSchema,
  leaveDecisionSchema,
  payrollAdjustmentSchema,
  trainingEditSchema,
  trainingSchema
} from '../schemas';

const today = () => new Date(currentTime()).toISOString().slice(0, 10);
const day = (iso?: string) => (iso ? iso.slice(0, 10) : '');

/** HR edits an employee's personal and job data (salary stays on Salary Management). */
export function EmployeeEditDialog({
  employee,
  profile,
  onClose
}: {
  employee: Employee | null;
  profile: EmployeeProfile | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const branchesOn = useFeature('multiBranch');
  const staff = useEmployeeList();
  const save = useCommand(hrRepository.updateEmployee, undefined, { editing: employee?.id });
  const { deptList, titleList } = useOrg();
  const unit = employee ? (employee.unit ?? employee.dept) : undefined;
  // S-6: the salary account goes through its own call (recent sign-in; a change waits for Accounts).
  const saveAccount = useCommand(hrRepository.setSalaryAccount, undefined, { editing: employee?.id });
  return (
    <FormDialog
      key={employee?.id ?? 'employee-none'}
      open={employee !== null}
      onClose={onClose}
      size="lg"
      title={t('hr.edit.title')}
      description={employee ? f.l(employee.name) : undefined}
      submitLabel={t('common.save')}
      busy={save.isPending || saveAccount.isPending}
      schema={employeeEditSchema}
      serverError={save.error ?? saveAccount.error}
      initial={
        employee && profile
          ? {
              name: employee.name.en,
              title: employee.title.en,
              titleCode: employee.titleCode ?? '',
              dept: unit ?? employee.dept,
              branch: employee.branch,
              email: employee.email,
              phone: employee.phone,
              managerId: profile.managerId ?? '',
              nationality: profile.nationality.en === '—' ? '' : profile.nationality.en,
              nationalId: profile.nationalId === '—' ? '' : profile.nationalId,
              birthDate: day(profile.birthDate),
              hireDate: day(profile.hireDate),
              contractType: profile.contractType,
              contractEnd: profile.contractType === 'fixedTerm' ? day(profile.contractEnd) : '',
              bankIban: profile.bankIban ?? '',
              probationMonths: profile.probationMonths?.toString() ?? '',
              noticeDays: String(profile.noticeDays ?? DEFAULT_NOTICE_DAYS),
              mohreTransactionNo: profile.mohreTransactionNo ?? '',
              annualLeaveDays: profile.annualLeaveDays?.toString() ?? '',
              weeklyRestDays: profile.weeklyRestDays ?? [],
              nonCompeteMonths: profile.nonCompeteMonths?.toString() ?? '',
              salesTargetAmount: profile.salesTarget?.amount.toString() ?? '',
              salesTargetPeriod: profile.salesTarget?.period ?? 'monthly'
            }
          : undefined
      }
      fields={[
        { name: 'name', label: t('hr.col.employee'), required: true },
        // ROL-02: a department (or sub-department) and a job title from HR › Organisation.
        {
          name: 'dept',
          label: t('hr.col.dept'),
          type: 'select',
          required: true,
          options: departmentOptions(deptList, f.l, unit)
        },
        {
          name: 'titleCode',
          label: t('hr.org.jobTitle'),
          type: 'select',
          hint: t('hr.org.jobTitleHint'),
          options: [
            { value: '', label: t('hr.org.typedTitle') },
            ...jobTitleOptions(titleList, deptList, f.l, unit, employee?.titleCode)
          ]
        },
        { name: 'title', label: t('hr.col.title'), showWhen: (v) => !v.titleCode },
        {
          name: 'branch',
          label: t('targets.col.branch'),
          type: 'select',
          required: true,
          options: branches.map((b) => ({ value: b.id, label: f.l(b.name) })),
          // GEN-02: only while Settings › Features has several branches on; otherwise the branch stays as it is.
          showWhen: () => branchesOn
        },
        { name: 'email', label: t('lead.email'), required: true },
        { name: 'phone', label: t('partners.col.phone'), required: true },
        {
          name: 'managerId',
          label: t('hr.hire.manager'),
          type: 'select',
          full: true,
          hint: t('hr.hire.managerHint'),
          options: [
            { value: '', label: t('hr.edit.noManager') },
            ...staff
              .filter((e) => e.id !== employee?.id)
              .map((e) => ({ value: e.id, label: `${f.l(e.name)} · ${f.l(departmentById[e.dept].label)}` }))
          ]
        },
        { name: 'nationality', label: t('hr.f.nationality'), required: true },
        { name: 'nationalId', label: t('hr.f.nationalId'), required: true },
        { name: 'birthDate', label: t('hr.f.birth'), type: 'date', required: true },
        { name: 'hireDate', label: t('hr.col.hired'), type: 'date', required: true },
        {
          name: 'contractType',
          label: t('hr.f.contract'),
          type: 'select',
          required: true,
          options: (['permanent', 'fixedTerm'] as const).map((v) => ({ value: v, label: t(`hr.contract.${v}`) }))
        },
        { name: 'contractEnd', label: t('hr.f.contractEnd'), type: 'date', hint: t('hr.edit.contractEndHint') },
        { name: 'bankIban', label: t('hr.edit.iban'), full: true, hint: t('hr.edit.ibanHint') },
        // Contract terms of the MOHRE contract / offer letter.
        {
          name: 'probationMonths',
          label: t('hr.terms.probation'),
          type: 'quantity',
          hint: t('hr.terms.probationHint')
        },
        { name: 'noticeDays', label: t('hr.terms.notice'), type: 'quantity' },
        { name: 'mohreTransactionNo', label: t('hr.terms.mohre'), placeholder: 'ST223102870AE' },
        {
          name: 'annualLeaveDays',
          label: t('hr.terms.annualLeave'),
          type: 'quantity',
          placeholder: String(DEFAULT_ANNUAL_LEAVE_DAYS),
          hint: t('hr.terms.annualLeaveHint')
        },
        {
          name: 'weeklyRestDays',
          label: t('hr.terms.weeklyRest'),
          type: 'multiselect',
          full: true,
          options: WEEKDAYS.map((d) => ({ value: d, label: t(`hr.terms.day.${d}`) }))
        },
        { name: 'nonCompeteMonths', label: t('hr.terms.nonCompete'), type: 'quantity' },
        {
          name: 'salesTargetAmount',
          label: t('hr.terms.salesTarget'),
          type: 'amount',
          hint: t('hr.terms.salesTargetHint')
        },
        {
          name: 'salesTargetPeriod',
          label: t('hr.terms.targetPeriod'),
          type: 'select',
          options: TARGET_PERIODS.map((x) => ({ value: x, label: t(`hr.terms.period.${x}`) }))
        }
      ]}
      onSubmit={({
        bankIban,
        probationMonths,
        noticeDays,
        mohreTransactionNo,
        annualLeaveDays,
        weeklyRestDays,
        nonCompeteMonths,
        salesTargetAmount,
        salesTargetPeriod,
        ...v
      }) => {
        const whole = (x: string) => (x ? Number(x) : null);
        if (!employee) return;
        const iban = bankIban.replace(/\s/g, '').toUpperCase() || undefined;
        const ibanChanged = iban !== (profile?.bankIban || undefined);
        save.mutate(
          {
            id: employee.id,
            ...v,
            title: v.titleCode ? undefined : v.title,
            titleCode: v.titleCode || undefined,
            dept: v.dept,
            branch: v.branch as BranchId,
            managerId: v.managerId || undefined,
            contractEnd: v.contractType === 'fixedTerm' ? v.contractEnd : undefined,
            probationMonths: whole(probationMonths),
            noticeDays: whole(noticeDays),
            mohreTransactionNo: mohreTransactionNo.toUpperCase() || null,
            annualLeaveDays: whole(annualLeaveDays),
            weeklyRestDays: weeklyRestDays as Weekday[],
            nonCompeteMonths: whole(nonCompeteMonths),
            salesTarget: salesTargetAmount
              ? { amount: Number(salesTargetAmount), period: salesTargetPeriod as SalesTargetTerm['period'] }
              : null
          },
          {
            onSuccess: () => {
              toast.success(t('hr.edit.saved'));
              if (!ibanChanged) return onClose();
              saveAccount.mutate(
                { id: employee.id, bankIban: iban },
                {
                  onSuccess: (result) => {
                    if ('kind' in result) toast.info(t('security.changes.sent'));
                    onClose();
                  },
                  onError: (error) => toast.error(errorText(t, error))
                }
              );
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        );
      }}
    />
  );
}

/**
 * HR adds an employee document (`document` null with `open`) or renews one: new number, expiry and scan.
 * Documents are HR only.
 */
export function DocumentDialog({
  open,
  document,
  employeeId,
  onClose
}: {
  open: boolean;
  document: EmployeeDocument | null;
  /** Fixes the employee (from the profile page). */
  employeeId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const staff = useEmployeeList();
  const save = useCommand(hrRepository.saveDocument);
  const renewing = document !== null;
  const docKindOptions = useListOptions('employeeDocTypes', document?.kind);
  const fixed = document?.employeeId ?? employeeId;
  return (
    <FormDialog
      key={open ? (document?.id ?? 'new') : 'closed'}
      open={open}
      onClose={onClose}
      title={renewing ? t('hr.docs.renewTitle', { kind: t(`hr.doc.${document.kind}`) }) : t('hr.docs.addTitle')}
      description={t('hr.docs.hint')}
      submitLabel={renewing ? t('hr.docs.renew') : t('common.add')}
      busy={save.isPending}
      schema={documentSchema(!renewing)}
      serverError={save.error}
      initial={{
        employeeId: fixed ?? '',
        kind: document?.kind ?? 'residency',
        number: document?.number ?? '',
        expiry: ''
      }}
      fields={[
        {
          name: 'employeeId',
          label: t('hr.col.employee'),
          type: 'select',
          required: true,
          full: true,
          options: staff.filter((e) => !fixed || e.id === fixed).map((e) => ({ value: e.id, label: f.l(e.name) }))
        },
        {
          name: 'kind',
          label: t('hr.doc.kind'),
          type: 'select',
          required: true,
          // Names, order and on/off from Settings › Fixed lists; the kinds themselves are fixed by HR compliance.
          options: docKindOptions.filter(
            (o) => (DOCUMENT_KINDS as readonly string[]).includes(o.value) && (!renewing || o.value === document.kind)
          )
        },
        { name: 'number', label: t('hr.doc.number'), required: true },
        // An offer letter does not expire: its expiry is optional (the two never show together).
        {
          name: 'expiry',
          label: t('hr.doc.expiry'),
          type: 'date',
          required: true,
          full: true,
          showWhen: (v) => documentNeedsExpiry(v.kind as DocumentKind)
        },
        {
          name: 'expiry',
          label: t('hr.doc.expiry'),
          type: 'date',
          full: true,
          hint: t('hr.docs.expiryOptional'),
          showWhen: (v) => !documentNeedsExpiry(v.kind as DocumentKind)
        },
        {
          name: 'file',
          label: t('hr.docs.file'),
          type: 'file',
          accept: DOC_ACCEPT,
          required: !renewing,
          full: true,
          hint: renewing ? t('hr.docs.fileHintRenew') : t('hr.docs.fileHint')
        }
      ]}
      onSubmit={(v) =>
        save.mutate(
          {
            id: document?.id,
            employeeId: v.employeeId,
            kind: v.kind,
            number: v.number,
            expiry: v.expiry,
            file: v.file
          },
          {
            onSuccess: () => {
              toast.success(renewing ? t('hr.docs.renewed') : t('hr.docs.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** HR records a training course for an employee: planned, or already completed. */
export function TrainingDialog({
  open,
  employeeId,
  onClose
}: {
  open: boolean;
  employeeId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const staff = useEmployeeList();
  const add = useCommand(hrRepository.addTraining);
  return (
    <FormDialog
      key={open ? 'open' : 'closed'}
      open={open}
      onClose={onClose}
      title={t('hr.trn.add')}
      submitLabel={t('common.add')}
      busy={add.isPending}
      schema={trainingSchema}
      serverError={add.error}
      initial={{ employeeId: employeeId ?? '', date: today(), status: 'planned', hours: '8' }}
      fields={[
        {
          name: 'employeeId',
          label: t('hr.col.employee'),
          type: 'select',
          required: true,
          full: true,
          options: staff
            .filter((e) => !employeeId || e.id === employeeId)
            .map((e) => ({ value: e.id, label: f.l(e.name) }))
        },
        { name: 'course', label: t('hr.tr.course'), required: true, full: true },
        { name: 'provider', label: t('hr.tr.provider'), required: true },
        { name: 'date', label: t('hr.tr.date'), type: 'date', required: true },
        { name: 'hours', label: t('hr.tr.hours'), type: 'quantity', required: true },
        {
          name: 'status',
          label: t('finance.inv.status'),
          type: 'select',
          required: true,
          options: (['planned', 'completed'] as const).map((v) => ({ value: v, label: t(`status.${v}`) }))
        }
      ]}
      onSubmit={(v) =>
        add.mutate(
          {
            employeeId: v.employeeId,
            course: { en: v.course, ar: v.course },
            provider: v.provider,
            date: new Date(v.date).toISOString(),
            hours: v.hours,
            status: v.status
          },
          {
            onSuccess: () => {
              toast.success(t('hr.trn.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** HR corrects a planned course: employee, course, provider, date and hours. */
export function TrainingEditDialog({ training, onClose }: { training: TrainingRecord | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const staff = useEmployeeList();
  const update = useCommand(hrRepository.updateTraining);
  return (
    <FormDialog
      key={training?.id ?? 'training-none'}
      open={training !== null}
      onClose={onClose}
      title={t('hr.trn.editTitle')}
      submitLabel={t('common.save')}
      busy={update.isPending}
      schema={trainingEditSchema}
      serverError={update.error}
      initial={
        training
          ? {
              employeeId: training.employeeId,
              course: f.l(training.course),
              provider: training.provider,
              date: day(training.date),
              hours: String(training.hours)
            }
          : undefined
      }
      fields={[
        {
          name: 'employeeId',
          label: t('hr.col.employee'),
          type: 'select',
          required: true,
          full: true,
          options: staff.map((e) => ({ value: e.id, label: f.l(e.name) }))
        },
        { name: 'course', label: t('hr.tr.course'), required: true, full: true },
        { name: 'provider', label: t('hr.tr.provider'), required: true },
        { name: 'date', label: t('hr.tr.date'), type: 'date', required: true },
        { name: 'hours', label: t('hr.tr.hours'), type: 'quantity', required: true }
      ]}
      onSubmit={(v) =>
        training &&
        update.mutate(
          { id: training.id, ...v },
          {
            onSuccess: () => {
              toast.success(t('hr.trn.updated'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** HR edits a candidate: details, contact, rating and interview notes. */
export function CandidateEditDialog({ candidate, onClose }: { candidate: Candidate | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const save = useCommand(hrRepository.updateCandidate);
  return (
    <FormDialog
      key={candidate?.id ?? 'candidate-none'}
      open={candidate !== null}
      onClose={onClose}
      title={t('hr.cand.title')}
      description={candidate ? f.l(candidate.name) : undefined}
      submitLabel={t('common.save')}
      busy={save.isPending}
      schema={candidateEditSchema}
      serverError={save.error}
      initial={
        candidate
          ? {
              name: f.l(candidate.name),
              position: f.l(candidate.position),
              source: candidate.source,
              email: candidate.email ?? '',
              phone: candidate.phone ?? '',
              rating: String(candidate.rating),
              notes: candidate.notes ?? ''
            }
          : undefined
      }
      fields={[
        { name: 'name', label: t('hr.rec.name'), required: true, full: true },
        { name: 'position', label: t('hr.col.title'), required: true },
        { name: 'source', label: t('hr.rec.source'), required: true },
        { name: 'email', label: t('lead.email') },
        { name: 'phone', label: t('partners.col.phone') },
        { name: 'rating', label: t('hr.cand.rating'), type: 'quantity', required: true },
        { name: 'notes', label: t('hr.cand.notes'), type: 'textarea', full: true }
      ]}
      onSubmit={(v) =>
        candidate &&
        save.mutate(
          {
            id: candidate.id,
            // Keep the other language when the text did not change.
            name: v.name === f.l(candidate.name) ? candidate.name : { en: v.name, ar: v.name },
            position: v.position === f.l(candidate.position) ? candidate.position : { en: v.position, ar: v.position },
            source: v.source,
            email: v.email || undefined,
            phone: v.phone || undefined,
            rating: v.rating,
            notes: v.notes || undefined
          },
          {
            onSuccess: () => {
              toast.success(t('hr.cand.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** Approve (optional comment) or reject (reason required) one leave request step. */
export function LeaveDecisionDialog({
  decision,
  onClose
}: {
  decision: { request: LeaveRequest; approve: boolean } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const f = useFormat();
  const decide = useCommand(hrRepository.decideLeave);
  const profileOf = useProfileOf();
  const employeeById = useEmployeeById();
  const { data: leave } = useLeave();
  const away = decision
    ? leaveConflicts(decision.request, leave ?? [], (id) => profileOf(id)?.managerId).map((r) =>
        f.l(employeeById(r.employeeId)?.name)
      )
    : [];
  const approve = decision?.approve ?? true;
  return (
    <FormDialog
      key={decision ? `${decision.request.id}-${String(approve)}` : 'none'}
      open={decision !== null}
      onClose={onClose}
      title={
        decision ? t(approve ? 'hr.leave.approveTitle' : 'hr.leave.rejectTitle', { code: decision.request.code }) : ''
      }
      description={
        (approve ? t('hr.leave.approveHint') : t('hr.leave.rejectHint')) +
        (approve && away.length ? ` ${t('hrTime.teamAway', { names: away.join(', ') })}` : '')
      }
      submitLabel={approve ? t('approvals.approve') : t('approvals.reject')}
      submitTone={approve ? 'primary' : 'danger'}
      busy={decide.isPending}
      schema={leaveDecisionSchema(approve)}
      serverError={decide.error}
      fields={[{ name: 'note', label: t('hr.leave.note'), type: 'textarea', required: !approve, full: true }]}
      onSubmit={({ note }) =>
        decision &&
        decide.mutate(
          { ids: [decision.request.id], approve, note: note || undefined },
          {
            onSuccess: () => {
              toast.success(approve ? t('hr.leave.approvedToast') : t('hr.leave.rejectedToast'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** HR adjusts one employee's pay on a draft payroll run: extra allowances, overtime, deductions and why. */
export function PayrollAdjustmentDialog({
  run,
  line,
  employeeName,
  onClose
}: {
  run: PayrollRun | undefined;
  line: PayrollLine | null;
  employeeName: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const adjust = useCommand(hrRepository.adjustPayroll);
  const current = run?.adjustments?.find((a) => a.employeeId === line?.employeeId);
  return (
    <FormDialog
      key={line ? `${run?.id}-${line.employeeId}` : 'none'}
      open={line !== null && run !== undefined}
      onClose={onClose}
      title={t('hr.adj.title', { name: employeeName })}
      description={t('hr.adj.hint', { month: run?.month ?? '' })}
      submitLabel={t('common.save')}
      busy={adjust.isPending}
      schema={payrollAdjustmentSchema}
      serverError={adjust.error}
      initial={{
        allowances: String(current?.allowances ?? 0),
        overtime: String(current?.overtime ?? 0),
        deductions: String(current?.deductions ?? 0),
        note: current?.note ?? '',
        payBy: current?.split?.main ?? ''
      }}
      fields={[
        { name: 'allowances', label: t('hr.adj.allowances'), type: 'amount', required: true },
        { name: 'overtime', label: t('hr.adj.overtime'), type: 'amount', required: true },
        { name: 'deductions', label: t('hr.adj.deductions'), type: 'amount', required: true },
        {
          name: 'payBy',
          label: t('hr.pay.payBy'),
          type: 'select',
          hint: t('hr.pay.payByHint'),
          options: payMethods.map((m) => ({ value: m, label: t(`hr.pay.method.${m}`) }))
        },
        { name: 'note', label: t('hr.adj.note'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={({ payBy, ...v }) =>
        run &&
        line &&
        adjust.mutate(
          { id: run.id, employeeId: line.employeeId, ...v, split: payBy ? { main: payBy, parts: [] } : undefined },
          {
            onSuccess: () => {
              toast.success(t('hr.adj.saved'));
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}
