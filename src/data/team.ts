import type { L, SystemId } from '../types/domain';
import type { TeamRole } from '../types/operations';
import { employees } from './employees';
import { profiles } from './hr';

/**
 * Sales teams. A Sales Manager owns the sales staff whose HR profile reports to them (`EmployeeProfile.managerId`),
 * so moving someone between teams is one change in HR. The manager is part of their own team.
 */
export function salesTeamOf(managerId: string): string[] {
  const members = profiles
    .filter((p) => p.managerId === managerId && employees.find((e) => e.id === p.employeeId)?.dept === 'sales')
    .map((p) => p.employeeId);
  return [managerId, ...members];
}

/** Marketing staff: the leads they enter stay visible to Marketing after the hand-off to Sales. */
export const isMarketingStaff = (employeeId: string | undefined) =>
  Boolean(employeeId && employees.find((e) => e.id === employeeId)?.dept === 'marketing');

/**
 * Site Execution department structure from the spec: site engineers, supervisors, the execution team (foremen), the
 * MEP team, testing & commissioning, QA/QC and document control.
 */
export const teamByRole: Record<TeamRole, string[]> = {
  technicalManager: ['emp-11'],
  projectEngineer: ['emp-19', 'emp-20', 'emp-21'],
  siteSupervisor: ['emp-17', 'emp-22', 'emp-23'],
  installation: ['emp-24', 'emp-25', 'emp-26', 'emp-27'],
  programming: ['emp-28', 'emp-29'],
  testing: ['emp-30', 'emp-31'],
  qc: ['emp-32'],
  documentation: ['emp-33']
};

export const fieldTeam = [...teamByRole.installation, ...teamByRole.programming, ...teamByRole.testing];

/** The inspections and tests each trade must pass before handover (mandatory items of its testing checklist). */
export const testingTemplates: Record<SystemId, L[]> = {
  earthworks: [
    { en: 'Formation level checked against the drawings', ar: 'التحقق من منسوب التأسيس طبقاً للمخططات' },
    { en: 'Field density test of 95% or more on every layer', ar: 'اختبار الكثافة الحقلية 95% أو أكثر لكل طبقة' },
    { en: 'Anti-termite treatment certificate received', ar: 'استلام شهادة المعالجة ضد النمل الأبيض' }
  ],
  concrete: [
    { en: 'Rebar inspected and approved before the pour', ar: 'فحص واعتماد حديد التسليح قبل الصب' },
    { en: 'Slump checked on every truck', ar: 'اختبار الهبوط لكل شاحنة' },
    { en: '7- and 28-day cube results pass', ar: 'نجاح نتائج المكعبات بعد 7 و28 يوماً' },
    { en: 'Cover and levels within tolerance', ar: 'الغطاء الخرساني والمناسيب ضمن السماحية' }
  ],
  masonry: [
    { en: 'Walls plumb, level and in line', ar: 'الجدران رأسية ومستوية ومستقيمة' },
    { en: 'Lintels and wall ties fixed', ar: 'تركيب الأعتاب وروابط الجدران' },
    { en: 'Mortar joints filled and cured', ar: 'ملء العراميس ومعالجتها' }
  ],
  waterproofing: [
    { en: 'Membrane laps and upturns inspected', ar: 'فحص تراكبات وقلبات العزل' },
    { en: '48-hour flood test passed', ar: 'نجاح اختبار الغمر لمدة 48 ساعة' },
    { en: 'Protection screed laid', ar: 'صب طبقة الحماية' }
  ],
  finishes: [
    { en: 'Plaster flat within 3 mm over 2 m', ar: 'استواء اللياسة في حدود 3 مم لكل 2 م' },
    { en: 'Tiles level, joints even and grouted', ar: 'البلاط مستوٍ والعراميس منتظمة ومملوءة' },
    { en: 'Paint finish even, no patches', ar: 'الدهان متجانس بدون بقع' }
  ],
  joinery: [
    { en: 'Doors and windows open and lock smoothly', ar: 'الأبواب والنوافذ تفتح وتغلق بسلاسة' },
    { en: 'Water test on windows passed', ar: 'نجاح اختبار تسرب المياه للنوافذ' },
    { en: 'Ironmongery complete and adjusted', ar: 'اكتمال الإكسسوارات وضبطها' }
  ],
  electrical: [
    { en: 'Insulation resistance test passed', ar: 'نجاح اختبار مقاومة العزل' },
    { en: 'Earth loop and RCD trip times within limits', ar: 'مقاومة حلقة الأرضي وزمن فصل قاطع التسرب ضمن الحدود' },
    { en: 'Every circuit labelled at the board', ar: 'ترقيم كل الدوائر في لوحة التوزيع' },
    { en: 'Utility authority inspection passed', ar: 'اجتياز فحص هيئة الكهرباء والمياه' }
  ],
  plumbing: [
    {
      en: 'Water supply pressure-tested at 1.5× working pressure',
      ar: 'اختبار ضغط شبكة المياه عند 1.5 ضعف ضغط التشغيل'
    },
    { en: 'Drainage air and water tests passed', ar: 'نجاح اختبارات الهواء والمياه لشبكة الصرف' },
    { en: 'Pumps and water heaters run and checked', ar: 'تشغيل وفحص المضخات وسخانات المياه' }
  ],
  hvac: [
    { en: 'Ductwork leak test passed', ar: 'نجاح اختبار تسرب مجاري الهواء' },
    { en: 'Refrigerant pipes pressure- and vacuum-tested', ar: 'اختبار الضغط والتفريغ لمواسير غاز التبريد' },
    { en: 'Air flow balanced at every diffuser', ar: 'موازنة تدفق الهواء عند كل ناشر' },
    { en: 'Design room temperatures reached', ar: 'الوصول لدرجات حرارة الغرف التصميمية' }
  ],
  fireSafety: [
    { en: 'Every detector and call point tested', ar: 'اختبار كل الكواشف ونقاط الإنذار' },
    { en: 'Sprinkler pipework hydro-tested', ar: 'اختبار الضغط الهيدروليكي لشبكة الرشاشات' },
    { en: 'Fire doors close and latch by themselves', ar: 'أبواب الحريق تغلق وتقفل ذاتياً' },
    { en: 'Civil Defence inspection passed', ar: 'اجتياز فحص الدفاع المدني' }
  ],
  external: [
    { en: 'Paving levels and falls checked', ar: 'فحص مناسيب وميول البلاط' },
    { en: 'Irrigation runs on every zone', ar: 'الري يعمل في كل المناطق' },
    { en: 'Planting and soil as per the landscape drawings', ar: 'الزراعة والتربة طبقاً لمخططات تنسيق الموقع' }
  ],
  roads: [
    { en: 'Sub-base compaction tests passed', ar: 'نجاح اختبارات دمك طبقة ما تحت الأساس' },
    { en: 'Asphalt cores meet thickness and density', ar: 'عينات الأسفلت مطابقة للسماكة والكثافة' },
    { en: 'Road markings and signs as per the drawings', ar: 'التخطيط واللوحات المرورية طبقاً للمخططات' }
  ]
};

export const qcTemplate: L[] = [
  { en: 'Works match the approved shop drawings', ar: 'الأعمال مطابقة للمخططات التنفيذية المعتمدة' },
  { en: 'Materials match the approved submittals', ar: 'المواد مطابقة للاعتمادات المعتمدة' },
  { en: 'Line, level and finish within tolerance', ar: 'الاستقامة والمناسيب والتشطيب ضمن السماحية' },
  { en: 'Site left clean and safe', ar: 'ترك الموقع نظيفاً وآمناً' }
];

/**
 * Maintenance staff who visit sites. The Maintenance Manager assigns the work and the Customer Service Agent opens
 * and closes tickets with the client (proposal p.16), so neither is sent on visits.
 */
const desk = new Set(['emp-47', 'emp-48']);
export const maintenanceTeam = employees.filter((e) => e.dept === 'maintenance' && !desk.has(e.id));

/** The trades each maintenance engineer or technician is qualified on (the MEP engineers cover the equipment). */
const tradesOf: Record<string, SystemId[]> = {
  'emp-16': ['electrical', 'hvac', 'plumbing'],
  'emp-38': ['hvac', 'fireSafety', 'electrical'],
  'emp-39': ['plumbing', 'waterproofing', 'electrical'],
  'emp-40': ['masonry', 'finishes', 'joinery', 'waterproofing'],
  'emp-41': ['plumbing', 'hvac']
};

/** What each maintenance engineer is qualified on. */
export const skills: Record<string, SystemId[]> = Object.fromEntries(
  maintenanceTeam.map((e): [string, SystemId[]] => [e.id, tradesOf[e.id] ?? ['finishes', 'plumbing', 'electrical']])
);
