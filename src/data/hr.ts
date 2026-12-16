import type { DeptId, L } from '../types/domain';
import type {
  AttendanceRecord,
  AttendanceStatus,
  Candidate,
  CandidateStage,
  CompanyAsset,
  EmployeeDocument,
  EmployeeLoan,
  EmployeeProfile,
  Evaluation,
  LeaveRequest,
  LeaveType,
  PayPolicy,
  PayrollDeduction,
  SalaryChange,
  TrainingRecord
} from '../types/backoffice';
import type {
  AttendanceRequest,
  OvertimeEntry,
  TimePolicy,
  VehicleDetails,
  VehicleHandover,
  VehicleViolation
} from '../types/time';
import type { PayrollHistoryEntry } from '../features/hr/payrollHistory';
import { employees } from './employees';
import { between, pickBy } from './seed';
import { nextCode } from './settings';
import { daysAgo, daysFromNow } from '../lib/dates';

const managers: Partial<Record<DeptId, string>> = {
  sales: 'emp-3',
  marketing: 'emp-2',
  presales: 'emp-2',
  technical: 'emp-11',
  projects: 'emp-2',
  procurement: 'emp-2',
  finance: 'emp-2',
  hr: 'emp-2',
  maintenance: 'emp-11',
  management: 'emp-1'
};
const expat: L = { en: 'Egyptian', ar: 'مصري' };
const emirati: L = { en: 'Emirati', ar: 'إماراتي' };

/** Monthly basic salary in AED, by seniority read from the job title. */
function salaryFor(title: string, i: number): number {
  if (/Chief/.test(title)) return 19300;
  if (/General Manager/.test(title)) return 15600;
  if (/Manager/.test(title)) return 7000 + (i % 4) * 400;
  if (/Senior|Engineer/.test(title)) return 3100 + (i % 6) * 200;
  return 1400 + (i % 5) * 100;
}

export const salaryChanges: SalaryChange[] = [];
export const payrollDeductions: PayrollDeduction[] = [];
export const employeeLoans: EmployeeLoan[] = [];

/** The pay rules: neutral until HR confirms them. */
export const hrPolicy: PayPolicy = {
  confirmed: false,
  deductionTypes: [
    { id: 'penalty', name: { en: 'Penalty', ar: 'جزاء' } },
    { id: 'damage', name: { en: 'Damage', ar: 'تلفيات' } },
    { id: 'fine', name: { en: 'Fine', ar: 'مخالفة' } },
    { id: 'other', name: { en: 'Other', ar: 'أخرى' } }
  ],
  deductionCapPercent: 0,
  loansEnabled: false,
  loanMaxMonths: 0,
  eosEnabled: false,
  eosBands: [],
  leaveEncash: false,
  fleetCostBy: 'department'
};

export const profiles: EmployeeProfile[] = employees.map((e, i) => {
  const manager = managers[e.dept];
  const basic = salaryFor(e.title.en, i);
  const fixed = i % 4 === 1;
  return {
    employeeId: e.id,
    managerId: manager === e.id ? (e.id === 'emp-1' ? undefined : 'emp-1') : manager,
    hireDate: daysAgo(between(i * 7, 150, 2600)),
    birthDate: daysAgo(between(i * 11, 9000, 18000)),
    nationality: e.branch === 'abuDhabi' ? emirati : expat,
    nationalId: `${28 + (i % 7)}${String(between(i * 3, 1000000, 9999999))}0${i % 10}`,
    contractType: fixed ? 'fixedTerm' : 'permanent',
    contractEnd: fixed ? daysFromNow(between(i * 5, -4, 240)) : daysFromNow(3650),
    basic,
    allowances: Math.round(basic * 0.18),
    balances: { annual: between(i, 4, 21), sick: between(i * 3, 2, 10), emergency: between(i * 5, 0, 5) },
    // A few staff have no salary account yet; Accounts pays them manually (cash / cheque).
    bankIban:
      i % 11 === 7 ? undefined : `AE07033${String(between(i * 19, 1000000, 9999999))}${String(i).padStart(9, '0')}`
  };
});

export const profileOf = (id: string) => profiles.find((p) => p.employeeId === id);

/** Last 30 calendar days, skipping the Friday/Saturday weekend. */
export const attendance: AttendanceRecord[] = [];
for (let d = 0; d < 30; d++) {
  const date = new Date(daysAgo(d));
  if (date.getDay() === 5 || date.getDay() === 6) continue;
  employees.forEach((e, i) => {
    const roll = between(i * 31 + d * 17, 0, 99);
    const status: AttendanceStatus = roll < 4 ? 'absent' : roll < 8 ? 'leave' : roll < 20 ? 'late' : 'present';
    attendance.push({
      id: `at-${d}-${i}`,
      employeeId: e.id,
      date: date.toISOString(),
      status,
      // Dubai clocks in on the biometric devices; the Abu Dhabi branch sends an Excel sheet (proposal: Biometric / Excel).
      source: e.branch === 'abuDhabi' ? 'excel' : 'biometric',
      checkIn:
        status === 'present'
          ? `08:${String(between(i + d, 40, 59))}`
          : status === 'late'
            ? `09:${String(between(i + d, 16, 55))}`
            : undefined,
      checkOut:
        status === 'present' || status === 'late'
          ? `17:${String(between(i * 2 + d, 10, 40)).padStart(2, '0')}`
          : undefined
    });
  });
}

const leaveTypes: LeaveType[] = ['annual', 'sick', 'emergency'];

export const leaveRequests: LeaveRequest[] = Array.from({ length: 18 }, (_, i) => {
  const days = between(i * 3, 1, 7);
  const start = between(i * 5, -30, 30);
  const from = start < 0 ? daysAgo(-start) : daysFromNow(start);
  const status: LeaveRequest['status'] = i % 3 === 0 ? 'pending' : i % 7 === 2 ? 'rejected' : 'approved';
  return {
    id: `lv-${i + 1}`,
    code: nextCode('leave'),
    employeeId: employees[(i * 5 + 3) % employees.length].id,
    type: leaveTypes[i % 3],
    from,
    to: new Date(new Date(from).getTime() + (days - 1) * 86_400_000).toISOString(),
    days,
    status,
    // Department Manager first, then HR; a decided request has finished the chain.
    approvalStage: status !== 'pending' ? 'complete' : i % 2 === 0 ? 'departmentManager' : 'hr'
  };
});

// The proposal's example: LR-008 is EMP-014's two-day annual leave, approved.
{
  const lr = leaveRequests[7];
  const from = daysFromNow(9);
  Object.assign(lr, {
    employeeId: 'emp-25',
    type: 'annual',
    from,
    to: new Date(new Date(from).getTime() + 86_400_000).toISOString(),
    days: 2,
    status: 'approved',
    approvalStage: 'complete'
  });
}

const positions: L[] = [
  { en: 'Quantity Surveyor', ar: 'مهندس كميات' },
  { en: 'Planning Engineer', ar: 'مهندس تخطيط' },
  { en: 'HSE Officer', ar: 'مسؤول الصحة والسلامة والبيئة' },
  { en: 'Site Engineer – Civil', ar: 'مهندس موقع – مدني' },
  { en: 'Land Surveyor', ar: 'مسّاح أراضي' }
];

const names: L[] = [
  { en: 'Amira Soliman', ar: 'أميرة سليمان' },
  { en: 'Bassem Rizk', ar: 'باسم رزق' },
  { en: 'Dalia Fouad', ar: 'داليا فؤاد' },
  { en: 'Eslam Ghoneim', ar: 'إسلام غنيم' },
  { en: 'Farah Nasser', ar: 'فرح ناصر' },
  { en: 'Gamal Zidan', ar: 'جمال زيدان' },
  { en: 'Hagar Emad', ar: 'هاجر عماد' },
  { en: 'Ihab Maher', ar: 'إيهاب ماهر' },
  { en: 'Jana Wagdy', ar: 'جنى وجدي' },
  { en: 'Khaled Sabry', ar: 'خالد صبري' },
  { en: 'Lamia Saeed', ar: 'لمياء سعيد' },
  { en: 'Mazen Atef', ar: 'مازن عاطف' }
];

const stages: CandidateStage[] = [
  'applied',
  'applied',
  'screening',
  'screening',
  'interview',
  'interview',
  'offer',
  'hired',
  'rejected',
  'applied',
  'interview',
  'offer'
];

export const candidates: Candidate[] = names.map((name, i) => ({
  id: `cd-${i + 1}`,
  name,
  position: positions[i % positions.length],
  source: pickBy(['LinkedIn', 'Wuzzuf', 'Referral', 'Bayt'], i * 3),
  rating: between(i * 7, 25, 50) / 10,
  stage: stages[i],
  appliedAt: daysAgo(between(i * 5, 2, 40))
}));

const kpiNames: L[] = [
  { en: 'Quality of work', ar: 'جودة العمل' },
  { en: 'Meeting deadlines', ar: 'الالتزام بالمواعيد' },
  { en: 'Teamwork', ar: 'العمل الجماعي' },
  { en: 'Customer focus', ar: 'التركيز على العميل' }
];

export const evaluations: Evaluation[] = employees.map((e, i) => {
  const kpis = kpiNames.map((name, k) => ({ name, score: between(i * 7 + k * 3, 60, 98) }));
  return {
    id: `ev-${i + 1}`,
    employeeId: e.id,
    cycle: '2026 H1',
    kpis,
    rating: Math.round(kpis.reduce((s, k) => s + k.score, 0) / kpis.length) / 20,
    status: i % 6 === 2 ? 'pending' : 'completed'
  };
});

export const employeeDocuments: EmployeeDocument[] = employees.flatMap((e, i): EmployeeDocument[] => {
  // Expatriate staff hold a UAE residence visa; Emirati staff do not need one.
  const expatriate = e.branch !== 'abuDhabi';
  const list: EmployeeDocument[] = [
    {
      id: `dc-${i}-1`,
      employeeId: e.id,
      kind: 'nationalId',
      number: `ID-${between(i * 9, 100000, 999999)}`,
      expiry: daysFromNow(between(i * 3, -5, 1400))
    },
    {
      id: `dc-${i}-2`,
      employeeId: e.id,
      kind: 'passport',
      number: `A${between(i * 13, 1000000, 9999999)}`,
      expiry: daysFromNow(between(i * 5, 25, 2400))
    }
  ];

  // EMP-014's visa is the proposal's example below (15 Feb 2027), so no second one is generated for him.
  if (expatriate && e.id !== 'emp-25')
    list.push({
      id: `dc-${i}-3`,
      employeeId: e.id,
      kind: 'residency',
      number: `RV-${between(i * 17, 100000, 999999)}`,
      expiry: daysFromNow(between(i * 7, 10, 730))
    });
  return list;
});

employeeDocuments.push(
  { id: 'dc-alert-30', employeeId: 'emp-4', kind: 'nationalId', number: 'ID-ALERT-30', expiry: daysFromNow(30) },
  { id: 'dc-alert-15', employeeId: 'emp-6', kind: 'residency', number: 'VISA-ALERT-15', expiry: daysFromNow(15) },
  { id: 'dc-alert-7', employeeId: 'emp-10', kind: 'contract', number: 'CONTRACT-ALERT-7', expiry: daysFromNow(7) },
  // Labour card inside the 7-day window and a passport already expired: HR is alerted until they are renewed.
  { id: 'dc-alert-labour', employeeId: 'emp-12', kind: 'labourCard', number: 'LC-ALERT-5', expiry: daysFromNow(5) },
  { id: 'dc-alert-expired', employeeId: 'emp-14', kind: 'passport', number: 'P-EXPIRED-2', expiry: daysAgo(2) },
  // The proposal's example: a visa expiring on 15 Feb 2027 alerts HR from 16 Jan (30 days), 31 Jan (15) and 8 Feb (7).
  {
    id: 'dc-visa-2027-02-15',
    employeeId: 'emp-25',
    kind: 'residency',
    number: 'VISA-201-2027',
    expiry: '2027-02-15T00:00:00.000Z'
  }
);

const courses: [L, string][] = [
  [{ en: 'NEBOSH International General Certificate', ar: 'شهادة نيبوش الدولية العامة في السلامة' }, 'NEBOSH'],
  [{ en: 'IOSH Managing Safely', ar: 'دورة الإدارة الآمنة IOSH' }, 'IOSH'],
  [{ en: 'Scaffolding Inspection', ar: 'فحص السقالات' }, 'CISRS'],
  [{ en: 'Working at Height Safety', ar: 'السلامة في العمل على ارتفاع' }, 'OSHA'],
  [{ en: 'Confined Space Entry and First Aid', ar: 'الدخول للأماكن المغلقة والإسعافات الأولية' }, 'OSHA']
];

export const trainingRecords: TrainingRecord[] = employees.slice(0, 30).map((e, i) => {
  const [course, provider] = courses[i % courses.length];
  const planned = i % 5 === 3;
  return {
    id: `tr-${i + 1}`,
    employeeId: e.id,
    course,
    provider,
    date: planned ? daysFromNow(between(i, 5, 60)) : daysAgo(between(i * 3, 10, 300)),
    hours: between(i, 8, 40),
    status: planned ? 'planned' : 'completed'
  };
});

// Site plant and tools are issued to a foreman or engineer and come back to the store (`returnDue`).
const assetSeeds: [CompanyAsset['kind'], string][] = [
  ['laptop', 'Dell Latitude 5540'],
  ['laptop', 'Lenovo ThinkPad T14'],
  ['phone', 'Samsung Galaxy A55'],
  ['vehicle', 'Toyota Hilux 2023 Pickup'],
  ['vehicle', 'Hyundai H1 Crew Van'],
  ['tool', 'Diesel Concrete Mixer 1-Bag'],
  ['tool', 'Bosch GBH 2-26 Rotary Hammer'],
  ['tool', 'Wacker Neuson VP1550 Plate Compactor']
];

export const companyAssets: CompanyAsset[] = Array.from({ length: 28 }, (_, i) => {
  const [kind, name] = assetSeeds[i % assetSeeds.length];
  const free = i % 7 === 6;
  return {
    id: `as-${i + 1}`,
    code: nextCode('asset'),
    kind,
    name,
    serial: `${kind.slice(0, 2).toUpperCase()}${between(i * 11, 10000, 99999)}`,
    employeeId: free ? undefined : employees[(i * 3 + 2) % employees.length].id,
    assignedAt: free ? undefined : daysAgo(between(i * 7, 20, 500)),
    returnDue: free || kind !== 'tool' ? undefined : daysFromNow(between(i, -6, 40)),
    status: free ? 'available' : 'assigned'
  };
});

/** The attendance, leave and overtime rules: what the system already did, until HR confirms them. None of it is law. */
export const timePolicy: TimePolicy = {
  confirmed: false,
  rules: [{ from: '2000-01', dayDivisor: 30, lateFraction: 0.25 }],
  shifts: [],
  leaveTypes: [
    {
      id: 'annual',
      name: { en: 'Annual', ar: 'سنوية' },
      days: 21,
      payPercent: 100,
      accrual: 'none',
      carryOver: null,
      active: true
    },
    {
      id: 'sick',
      name: { en: 'Sick', ar: 'مرضية' },
      days: 10,
      payPercent: 100,
      accrual: 'none',
      carryOver: null,
      active: true
    },
    {
      id: 'emergency',
      name: { en: 'Emergency', ar: 'طارئة' },
      days: 5,
      payPercent: 100,
      accrual: 'none',
      carryOver: null,
      active: true
    },
    {
      id: 'unpaid',
      name: { en: 'Unpaid', ar: 'بدون راتب' },
      days: null,
      payPercent: 0,
      accrual: 'none',
      carryOver: null,
      active: true
    }
  ],
  overtime: { hoursPerDay: 8, rates: { day: 0, night: 0, rest: 0, holiday: 0 } }
};

export const attendanceRequests: AttendanceRequest[] = [];
export const overtimeEntries: OvertimeEntry[] = [];
export const vehicleViolations: VehicleViolation[] = [];
export const vehicleDetails: Record<string, VehicleDetails> = {};
export const vehicleHandovers: VehicleHandover[] = [];
companyAssets
  .filter((a) => a.kind === 'vehicle')
  .forEach((a, i) => {
    vehicleDetails[a.id] = {
      plate: `D ${between(i * 13, 10000, 99999)}`,
      licenceExpiry: daysFromNow(between(i * 17, 5, 300)).slice(0, 10),
      insuranceExpiry: daysFromNow(between(i * 19, 10, 300)).slice(0, 10),
      mileage: between(i * 7, 12000, 90000)
    };
    if (a.employeeId)
      vehicleHandovers.push({
        id: `vho-${i + 1}`,
        assetId: a.id,
        employeeId: a.employeeId,
        outAt: a.assignedAt ?? daysAgo(30),
        outKm: vehicleDetails[a.id].mileage,
        outCondition: 'Good'
      });
  });

/** Payslips of the months the old system paid, imported by HR (features/hr/payrollHistory): read-only history. */
export const payrollHistory: PayrollHistoryEntry[] = [];
