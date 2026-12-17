import type { BoqItem, Client, L, ProjectType, SystemId } from '../types/domain';
import type { ProjectDocumentType } from '../config/projectDocuments';
import type {
  CheckItem,
  Checklist,
  CoordinationLog,
  Project,
  ProjectDocument,
  ProjectIssue,
  ProjectStatus,
  SiteReport,
  SiteVisit,
  Snag,
  TaskStatus,
  TechTask
} from '../types/operations';
import { contracts, projectHandoffs } from './chain';
import { projectTypeFromSystems } from '../config/projectTypes';
import { defaultPaymentSchedule, type ProjectTemplate } from '../config/settingsDefaults';
import { catalog } from './catalog';
import { clients, clientById } from './clients';
import { workflowCases } from './workflows';
import { branchForCity } from '../config/cities';
import { between, pickBy } from './seed';
import { nextCode } from './settings';
import { fieldTeam, qcTemplate, teamByRole, testingTemplates } from './team';
import { addDays, addMonths, format } from 'date-fns';
import { daysAgo, daysFromNow } from '../lib/dates';
import { buildAreas, buildBudget, buildMilestones, buildPhases, statusForCaseIndex } from '../utils/projects';

export const projects: Project[] = [];
export const techTasks: TechTask[] = [];
export const siteReports: SiteReport[] = [];
export const checklists: Checklist[] = [];
export const snags: Snag[] = [];
export const siteVisits: SiteVisit[] = [];

const progressByStatus: Record<ProjectStatus, [number, number]> = {
  planning: [0, 6],
  execution: [22, 72],
  testing: [80, 91],
  handover: [95, 98],
  completed: [100, 100],
  onHold: [18, 40]
};

interface Spec {
  code: string;
  title: L;
  client: Client;
  ownerId: string;
  status: ProjectStatus;
  seed: number;
  caseId?: string;
  handoffId?: string;
  leadCode?: string;
  surveyCode: string;
  boqCode: string;
  quotationCode: string;
  contractCode: string;
  value: number;
  systems: SystemId[];
  projectType?: ProjectType;
  boqItems: BoqItem[];
  consultantId: string;
  contractorId: string;
}

const issueTitles: [L, 'issue' | 'risk'][] = [
  [
    { en: 'Client changed the kitchen layout after first fix', ar: 'العميل غيّر تصميم المطبخ بعد أعمال التأسيس' },
    'issue'
  ],
  [
    { en: 'Cube results below strength on one pour', ar: 'نتائج المكعبات أقل من المقاومة المطلوبة في إحدى الصبات' },
    'issue'
  ],
  [{ en: 'Long lead time on imported aluminium profiles', ar: 'مدة توريد طويلة لقطاعات الألمنيوم المستوردة' }, 'risk'],
  [
    {
      en: 'Midday work ban in summer may slow external works',
      ar: 'حظر العمل وقت الظهيرة صيفاً قد يبطئ الأعمال الخارجية'
    },
    'risk'
  ]
];

const logSubjects: L[] = [
  { en: 'Weekly progress meeting', ar: 'اجتماع المتابعة الأسبوعي' },
  { en: 'Shop drawing comments', ar: 'ملاحظات المخططات التنفيذية' },
  { en: 'Site access for MEP first fix', ar: 'إتاحة الموقع لأعمال التأسيس الكهروميكانيكية' },
  { en: 'Material submittal approval', ar: 'اعتماد عينات المواد' }
];

const outcomes: L[] = [
  { en: 'Agreed, action on our site team', ar: 'تم الاتفاق والتنفيذ على فريق الموقع' },
  { en: 'Awaiting written approval', ar: 'بانتظار الموافقة الكتابية' },
  { en: 'Closed', ar: 'مغلق' }
];

/** Site tasks of each trade. */
const taskTitles: Record<SystemId, L[]> = {
  earthworks: [
    { en: 'Excavate to formation level', ar: 'الحفر حتى منسوب التأسيس' },
    { en: 'Backfill and compact in layers', ar: 'الردم والدمك على طبقات' }
  ],
  concrete: [
    { en: 'Fix rebar and formwork', ar: 'تركيب حديد التسليح والشدات' },
    { en: 'Pour and cure the slab', ar: 'صب السقف ومعالجته' }
  ],
  masonry: [
    { en: 'Build blockwork on the level', ar: 'بناء جدران البلوك بالدور' },
    { en: 'Fix lintels and wall ties', ar: 'تركيب الأعتاب وروابط الجدران' }
  ],
  waterproofing: [
    { en: 'Apply the roof waterproofing', ar: 'تنفيذ العزل المائي للسطح' },
    { en: 'Flood-test the wet areas', ar: 'اختبار الغمر للمناطق الرطبة' }
  ],
  finishes: [
    { en: 'Plaster walls on the level', ar: 'لياسة الجدران بالدور' },
    { en: 'Lay floor tiles', ar: 'تركيب بلاط الأرضيات' }
  ],
  joinery: [
    { en: 'Install aluminium windows', ar: 'تركيب نوافذ الألمنيوم' },
    { en: 'Hang doors and fix ironmongery', ar: 'تركيب الأبواب والإكسسوارات' }
  ],
  electrical: [
    { en: 'First fix conduits and boxes', ar: 'تأسيس المواسير والعلب الكهربائية' },
    { en: 'Wire and test distribution boards', ar: 'توصيل واختبار لوحات التوزيع' }
  ],
  plumbing: [
    { en: 'Lay water supply and drainage pipes', ar: 'تمديد مواسير التغذية والصرف' },
    { en: 'Pressure-test the water supply', ar: 'اختبار ضغط شبكة المياه' }
  ],
  hvac: [
    { en: 'Install ductwork and diffusers', ar: 'تركيب مجاري الهواء والناشرات' },
    { en: 'Set and start up the AC units', ar: 'تركيب وتشغيل وحدات التكييف' }
  ],
  fireSafety: [
    { en: 'Install sprinkler pipework', ar: 'تمديد مواسير الرشاشات' },
    { en: 'Fix detectors and call points', ar: 'تركيب الكواشف ونقاط الإنذار' }
  ],
  external: [
    { en: 'Lay interlock paving', ar: 'تركيب بلاط الإنترلوك' },
    { en: 'Install irrigation and planting', ar: 'تركيب الري والزراعة' }
  ],
  roads: [
    { en: 'Lay sub-base and base course', ar: 'فرش طبقتي ما تحت الأساس والأساس' },
    { en: 'Lay the asphalt wearing course', ar: 'فرش طبقة الأسفلت السطحية' }
  ]
};

const summaries: L[] = [
  {
    en: 'Blockwork on the level 80% done; lintels fixed over the openings.',
    ar: 'اكتمل 80% من البلوك بالدور وتم تركيب الأعتاب فوق الفتحات.'
  },
  {
    en: 'Slab rebar inspected by the consultant; the pour is booked for tomorrow.',
    ar: 'فحص الاستشاري حديد السقف وتم حجز الصبة غداً.'
  },
  {
    en: 'MEP first fix in progress. Materials received on site and checked.',
    ar: 'أعمال التأسيس الكهروميكانيكية جارية، وتم استلام المواد بالموقع وفحصها.'
  }
];

const snagTitles: [L, L][] = [
  [
    { en: 'Door closer needs adjusting', ar: 'ذراع غلق الباب يحتاج ضبط' },
    { en: 'Main entrance', ar: 'المدخل الرئيسي' }
  ],
  [
    { en: 'Hairline crack in the plaster above the window', ar: 'شرخ شعري في اللياسة أعلى النافذة' },
    { en: 'Master bedroom', ar: 'غرفة النوم الرئيسية' }
  ],
  [
    { en: 'Socket faceplate scratched', ar: 'غطاء البريزة مخدوش' },
    { en: 'Reception', ar: 'الاستقبال' }
  ]
];

const docs: [string, ProjectDocumentType, string][] = [
  ['Baseline_Programme.pdf', 'other', 'Baseline programme'],
  ['As_Built_Drawings.dwg', 'drawing', 'As-built drawings'],
  ['Signed_Contract.pdf', 'contract', 'Signed contract']
];

/** Defects liability period agreed at handover: mostly 12 months, some contracts 24. */
const handoverWarrantyMonths = (n: number) => (n % 4 === 1 ? 24 : 12);

/**
 * Signed handover date. Some completed projects are timed so their warranty has 28, 13 or 6 days left, ends today
 * or ended 3 days ago, so every warranty reminder shows in the demo; the others were handed over 20–300 days ago.
 */
function handoverDate(n: number) {
  const left = [28, 13, 6, 0, -3][n % 8];
  if (left === undefined) return daysAgo(between(n * 13, 20, 300));
  const start = addMonths(addDays(new Date(), left + 1), -handoverWarrantyMonths(n));
  return `${format(start, 'yyyy-MM-dd')}T06:00:00.000Z`;
}

/** The phases of each kind of job; a project registered in the app takes the company's template from Settings. */
const phaseTemplates: Record<ProjectType, ProjectTemplate> = {
  construction: {
    id: 'construction',
    name: { en: 'Building construction', ar: 'إنشاء المباني' },
    phases: [
      {
        name: { en: 'Mobilisation', ar: 'التجهيز والتعبئة' },
        share: 4,
        after: [],
        milestone: { en: 'Site mobilised', ar: 'تجهيز الموقع' }
      },
      {
        name: { en: 'Excavation & foundations', ar: 'الحفر والأساسات' },
        share: 10,
        after: [0],
        milestone: { en: 'Foundations cast', ar: 'صب الأساسات' }
      },
      { name: { en: 'Substructure', ar: 'الهيكل السفلي (الرقاب والميد)' }, share: 8, after: [1] },
      {
        name: { en: 'Superstructure', ar: 'الهيكل العلوي' },
        share: 20,
        after: [2],
        milestone: { en: 'Roof slab cast', ar: 'صب سقف الدور الأخير' }
      },
      { name: { en: 'Blockwork', ar: 'أعمال البلوك' }, share: 10, after: [3] },
      { name: { en: 'MEP first fix', ar: 'التأسيس الكهروميكانيكي' }, share: 10, after: [4], materials: true },
      {
        name: { en: 'Plaster & finishes', ar: 'اللياسة والتشطيبات' },
        share: 14,
        after: [5],
        milestone: { en: 'Finishes completed', ar: 'اكتمال التشطيبات' }
      },
      { name: { en: 'MEP second fix', ar: 'التشطيب الكهروميكانيكي' }, share: 8, after: [6] },
      { name: { en: 'External works', ar: 'الأعمال الخارجية' }, share: 6, after: [6] },
      {
        name: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' },
        share: 6,
        after: [7, 8],
        milestone: { en: 'Authority inspections passed', ar: 'اجتياز فحوصات الجهات المختصة' }
      },
      {
        name: { en: 'Handover', ar: 'التسليم' },
        share: 4,
        after: [9],
        milestone: { en: 'Client sign-off', ar: 'توقيع العميل' }
      }
    ]
  },
  fitout: {
    id: 'fitout',
    name: { en: 'Fit-out & renovation', ar: 'التشطيبات والترميم' },
    phases: [
      {
        name: { en: 'Mobilisation & permits', ar: 'التجهيز واستخراج التصاريح' },
        share: 6,
        after: [],
        milestone: { en: 'Fit-out permit issued', ar: 'صدور تصريح أعمال التشطيب' }
      },
      { name: { en: 'Strip-out & demolition', ar: 'الإزالة والهدم' }, share: 8, after: [0] },
      { name: { en: 'Partitions & blockwork', ar: 'القواطع وأعمال البلوك' }, share: 12, after: [1] },
      { name: { en: 'MEP first fix', ar: 'التأسيس الكهروميكانيكي' }, share: 16, after: [2], materials: true },
      {
        name: { en: 'Ceilings, plaster & finishes', ar: 'الأسقف واللياسة والتشطيبات' },
        share: 22,
        after: [3],
        milestone: { en: 'Finishes completed', ar: 'اكتمال التشطيبات' }
      },
      { name: { en: 'MEP second fix', ar: 'التشطيب الكهروميكانيكي' }, share: 12, after: [4] },
      { name: { en: 'Joinery & fixtures', ar: 'النجارة والتجهيزات' }, share: 10, after: [4] },
      { name: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' }, share: 8, after: [5, 6] },
      {
        name: { en: 'Handover', ar: 'التسليم' },
        share: 6,
        after: [7],
        milestone: { en: 'Client sign-off', ar: 'توقيع العميل' }
      }
    ]
  },
  infrastructure: {
    id: 'infrastructure',
    name: { en: 'Infrastructure & site works', ar: 'البنية التحتية وأعمال الموقع' },
    phases: [
      {
        name: { en: 'Mobilisation & setting-out', ar: 'التجهيز والتوقيع المساحي' },
        share: 6,
        after: [],
        milestone: { en: 'NOCs obtained', ar: 'الحصول على شهادات عدم الممانعة' }
      },
      { name: { en: 'Excavation & earthworks', ar: 'الحفر وأعمال التربة' }, share: 18, after: [0] },
      { name: { en: 'Utilities & ducts', ar: 'المرافق والدكتات' }, share: 18, after: [1], materials: true },
      { name: { en: 'Sub-base & base course', ar: 'طبقتا ما تحت الأساس والأساس' }, share: 14, after: [2] },
      { name: { en: 'Kerbs & interlock', ar: 'البردورات والإنترلوك' }, share: 12, after: [3] },
      {
        name: { en: 'Asphalt & road marking', ar: 'الأسفلت والتخطيط' },
        share: 14,
        after: [4],
        milestone: { en: 'Asphalt laid', ar: 'فرش طبقة الأسفلت' }
      },
      { name: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' }, share: 10, after: [5] },
      {
        name: { en: 'Handover to the authority', ar: 'التسليم للجهة المختصة' },
        share: 8,
        after: [6],
        milestone: { en: 'Authority handover', ar: 'التسليم للجهة المختصة' }
      }
    ]
  }
};

/** Where progress is measured on each kind of job: floors and blocks of a building, sections of a road. */
const areaLabels: Record<ProjectType, { floors: L[]; zones: L[] }> = {
  construction: {
    floors: [
      { en: 'Ground floor', ar: 'الدور الأرضي' },
      { en: 'First floor', ar: 'الدور الأول' },
      { en: 'Roof', ar: 'السطح' }
    ],
    zones: [
      { en: 'Main building', ar: 'المبنى الرئيسي' },
      { en: 'Service block', ar: 'ملحق الخدمات' },
      { en: 'External areas', ar: 'المناطق الخارجية' }
    ]
  },
  fitout: {
    floors: [
      { en: 'Ground floor', ar: 'الدور الأرضي' },
      { en: 'First floor', ar: 'الدور الأول' },
      { en: 'Second floor', ar: 'الدور الثاني' }
    ],
    zones: [
      { en: 'Main areas', ar: 'المساحات الرئيسية' },
      { en: 'Wet areas', ar: 'المناطق الرطبة' },
      { en: 'Circulation', ar: 'الممرات والسلالم' }
    ]
  },
  infrastructure: {
    floors: [
      { en: 'Section 1', ar: 'القطاع 1' },
      { en: 'Section 2', ar: 'القطاع 2' },
      { en: 'Section 3', ar: 'القطاع 3' }
    ],
    zones: [
      { en: 'Main road', ar: 'الطريق الرئيسي' },
      { en: 'Service road', ar: 'طريق الخدمة' },
      { en: 'Parking & utilities', ar: 'المواقف والمرافق' }
    ]
  }
};

/** The progress areas of a seeded job, labelled for its kind (same ids and figures as `buildAreas`). */
function areasFor(id: string, systems: SystemId[], progress: number, type: ProjectType) {
  const { floors, zones } = areaLabels[type];
  return buildAreas(id, systems, progress).map((area) => {
    const [, si, fi] = /-a(\d+)-(\d+)$/.exec(area.id)?.map(Number) ?? [];
    if (si === undefined || fi === undefined) return area;
    return { ...area, floor: floors[fi % floors.length], zone: zones[(si + fi) % zones.length] };
  });
}

export function buildProject(s: Spec): Project {
  const n = s.seed;
  const [lo, hi] = progressByStatus[s.status];
  const progress = between(n * 7 + 3, lo, hi);
  const length = between(n * 11, 90, 210);
  const behind = (s.status === 'execution' || s.status === 'testing') && n % 3 === 1 ? length * 0.32 : 0;
  const elapsed =
    s.status === 'completed'
      ? length + 30 + between(n * 5, 0, 110)
      : s.status === 'planning'
        ? between(n, 0, 6)
        : Math.round((length * progress) / 100 + between(n * 3, -8, 16) + behind);
  const startDate = daysAgo(elapsed);
  const endDate = daysFromNow(length - elapsed);
  const id = `prj-${n}`;
  const type = s.projectType ?? projectTypeFromSystems(s.systems);
  const template = phaseTemplates[type];
  const phases = buildPhases(id, startDate, endDate, progress, template);
  const areas = areasFor(id, s.systems, progress, type);
  const abuDhabi = branchForCity(s.client.cityId) === 'abuDhabi';
  const materialCost = s.boqItems.reduce((v, i) => v + i.qty * i.unitCost, 0);
  const paid = s.status === 'completed' ? 1 : s.status === 'planning' ? 0.3 : progress > 70 ? 0.7 : 0.3;
  const started = s.status !== 'planning';
  const pick = (list: string[], k: number) => list[(n + k) % list.length];
  return {
    id,
    code: s.code,
    title: s.title,
    clientId: s.client.id,
    ownerId: s.ownerId,
    pmId: 'emp-12',
    engineerId: abuDhabi ? 'emp-21' : pick(['emp-19', 'emp-20'], 0),
    supervisorId: abuDhabi ? 'emp-23' : pick(['emp-17', 'emp-22'], 0),
    technicianIds: [pick(fieldTeam, 0), pick(fieldTeam, 3), pick(fieldTeam, 5)],
    consultantId: s.consultantId,
    contractorId: s.contractorId,
    caseId: s.caseId,
    handoffId: s.handoffId,
    leadCode: s.leadCode,
    surveyCode: s.surveyCode,
    boqCode: s.boqCode,
    quotationCode: s.quotationCode,
    contractCode: s.contractCode,
    currency: s.client.currency,
    value: s.value,
    systems: s.systems,
    projectType: s.projectType,
    boqItems: s.boqItems,
    paymentTerms: defaultPaymentSchedule,
    status: s.status,
    health: 'onTrack',
    startDate,
    endDate,
    phases,
    milestones: buildMilestones(id, phases, template),
    areas,
    progressSubmissions: areas.map((area, k) => ({
      id: `${id}-progress-${k}`,
      projectId: id,
      areaId: area.id,
      reportedPercent: area.percent,
      reportedBy: 'emp-12',
      reportedAt: startDate,
      status: 'approved' as const,
      reviewedBy: 'emp-12',
      reviewedAt: startDate
    })),
    variations: [],
    budget: buildBudget(materialCost, s.value, progress / 100),
    received: Math.round(s.value * paid),
    logs: started
      ? [0, 1, 2].map((k): CoordinationLog => ({
          id: `${id}-log${k}`,
          kind: k === 1 ? 'consultant' : 'client',
          subject: pickBy(logSubjects, n + k),
          contact: s.client.contacts[0].name,
          by: 'emp-12',
          date: daysAgo(between(n + k * 5, 1, 30)),
          outcome: pickBy(outcomes, n * 2 + k)
        }))
      : [],
    issues:
      started && s.status !== 'completed'
        ? issueTitles.slice(0, 1 + (n % 3)).map(([title, kind], k): ProjectIssue => ({
            id: `${id}-is${k}`,
            code: nextCode(kind === 'issue' ? 'projectIssue' : 'risk'),
            kind,
            title,
            severity: (['medium', 'high', 'low', 'critical'] as const)[(n + k) % 4],
            status: (['open', 'inProgress', 'resolved'] as const)[(n + k) % 3],
            ownerId: 'emp-12',
            date: daysAgo(between(n * 3 + k, 1, 40))
          }))
        : [],
    events: [
      {
        id: `${id}-e1`,
        actorId: 'emp-12',
        action: { en: 'registered the project', ar: 'سجّل المشروع' },
        target: s.code,
        time: startDate,
        dept: 'projects'
      },
      {
        id: `${id}-e0`,
        actorId: s.ownerId,
        action: { en: 'handed over quotation', ar: 'سلّم عرض السعر' },
        target: s.quotationCode,
        time: daysAgo(elapsed + 2),
        dept: 'sales'
      }
    ],

    documents: docs.map(([name, type, title], k): ProjectDocument => {
      const date = daysAgo(between(n + k, 1, 60));
      return { id: `${id}-d${k}`, name, type, title, version: 1, by: 'emp-33', date, documentDate: date };
    }),
    handover:
      s.status === 'completed'
        ? {
            certificateCode: nextCode('handover'),
            warrantyStart: handoverDate(n),
            warrantyMonths: handoverWarrantyMonths(n),
            signedBy: s.client.contacts[0].name.en,
            signedAt: handoverDate(n)
          }
        : undefined
  };
}

/* Registered hand-offs; the newest one stays unregistered to show the registration flow. */
projectHandoffs.slice(0, -1).forEach((h, i) => {
  const contract = contracts.find((c) => c.code === h.contractCode);
  const wf = workflowCases.find((c) => c.dealId === contract?.dealId);
  const idx = wf ? wf.steps.findIndex((s) => s.status === 'active' || s.status === 'blocked') : -1;
  const status = wf
    ? statusForCaseIndex(idx === -1 ? 14 : idx)
    : (['execution', 'testing', 'execution', 'handover', 'onHold'] as ProjectStatus[])[i % 5];
  projects.push(
    buildProject({
      code: h.code,
      title: h.title,
      client: clientById[h.clientId],
      ownerId: h.ownerId,
      status,
      seed: i + 1,
      caseId: wf?.id,
      handoffId: h.id,
      leadCode: h.leadCode,
      surveyCode: h.surveyCode,
      boqCode: h.boqCode,
      quotationCode: h.quotationCode,
      contractCode: h.contractCode,
      value: h.value,
      systems: h.systems,
      projectType: h.projectType,
      boqItems: h.boqItems,
      consultantId: h.consultantId,
      contractorId: h.contractorId
    })
  );
  /* A contract is signed shortly before its project starts. */
  if (contract) contract.signedAt = projects[projects.length - 1].startDate;
});

/* Earlier contracts already running when the system went live. */
/* The job each trade mix stands for (by the rotation below), and where it is: a district of the client's city. */
const legacyTitles: L[] = [
  { en: 'Warehouse & Office Block', ar: 'مستودع ومبنى مكاتب' },
  { en: 'Office Fit-out', ar: 'تجهيز وتشطيب مكاتب' },
  { en: 'School Renovation', ar: 'تجديد مدرسة' },
  { en: 'Villa Extension & Landscaping', ar: 'توسعة فيلا وتنسيق حدائق' },
  { en: 'G+1 Villa Construction', ar: 'إنشاء فيلا أرضي وأول' },
  { en: 'MEP Upgrade – Residential Building', ar: 'تحديث الأعمال الكهروميكانيكية – مبنى سكني' },
  { en: 'Clubhouse Upgrade & External Works', ar: 'تطوير النادي والأعمال الخارجية' },
  { en: 'Showroom Construction', ar: 'إنشاء صالة عرض' },
  { en: 'Compound Boundary Wall & External Works', ar: 'سور وأعمال خارجية لمجمع سكني' }
];
const districts: Record<string, L[]> = {
  dubai: [
    { en: 'Al Barsha South', ar: 'البرشاء جنوب' },
    { en: 'Business Bay', ar: 'الخليج التجاري' },
    { en: 'Al Quoz', ar: 'القوز' },
    { en: 'Jumeirah Village Circle', ar: 'قرية جميرا الدائرية' }
  ],
  abuDhabi: [
    { en: 'Khalifa City', ar: 'مدينة خليفة' },
    { en: 'Al Reem Island', ar: 'جزيرة الريم' },
    { en: 'Mussafah', ar: 'المصفح' }
  ],
  sharjah: [
    { en: 'Al Nahda', ar: 'النهضة' },
    { en: 'Muwaileh', ar: 'مويلح' },
    { en: 'Al Khan', ar: 'الخان' }
  ],
  ajman: [
    { en: 'Al Jurf', ar: 'الجرف' },
    { en: 'Al Rawda', ar: 'الروضة' }
  ],
  rasAlKhaimah: [
    { en: 'Al Hamra', ar: 'الحمراء' },
    { en: 'Al Dhait', ar: 'الظيت' }
  ],
  fujairah: [{ en: 'Sakamkam', ar: 'سكمكم' }],
  alAin: [
    { en: 'Al Jimi', ar: 'الجيمي' },
    { en: 'Zakher', ar: 'زاخر' }
  ],
  ummAlQuwain: [{ en: 'Al Salamah', ar: 'السلمة' }]
};
const legacyTitle = (i: number, cityId: string): L => {
  const base = legacyTitles[i % legacyTitles.length];
  const place = pickBy(districts[cityId] ?? districts.dubai, i);
  return { en: `${base.en} – ${place.en}`, ar: `${base.ar} – ${place.ar}` };
};

const legacyStatus: ProjectStatus[] = [
  'execution',
  'execution',
  'testing',
  'completed',
  'execution',
  'handover',
  'planning',
  'completed',
  'onHold',
  'execution',
  'testing',
  'completed',
  'execution',
  ...Array.from({ length: 13 }, (): ProjectStatus => 'completed')
];
const allSystems: SystemId[] = [
  'concrete',
  'electrical',
  'hvac',
  'finishes',
  'masonry',
  'plumbing',
  'joinery',
  'fireSafety',
  'external'
];

legacyStatus.forEach((status, i) => {
  const pool = clients.filter((c) => c.status === 'active' || c.status === 'vip');
  const client = pool[(i * 2) % pool.length];
  const seed = 100 + i;
  const systems = [allSystems[i % 9], allSystems[(i + 2) % 9], allSystems[(i + 5) % 9]];
  const boqItems: BoqItem[] = systems.flatMap((system, si) =>
    catalog
      .filter((p) => p.system === system)
      .slice(0, 2)
      .map((p, k) => ({
        id: `lg-${i}-${si}-${k}`,
        system,
        name: p.name,
        brand: p.brand,
        model: p.model,
        qty: between(seed + si + k, 6, 40),
        unitCost: p.unitCost,
        margin: 28
      }))
  );
  const cost = boqItems.reduce((v, x) => v + x.qty * x.unitCost, 0);
  projects.push(
    buildProject({
      // Contracts signed in 2025, before the system went live.
      code: nextCode('project', { year: 2025 }),
      title: legacyTitle(i, client.cityId),
      client,
      ownerId: client.ownerId,
      status,
      seed,
      surveyCode: nextCode('survey'),
      boqCode: nextCode('boq'),
      quotationCode: nextCode('quotation'),
      contractCode: nextCode('contract'),
      value: Math.round(cost * 1.65),
      systems,
      projectType: projectTypeFromSystems(systems),
      boqItems,
      consultantId: `pt-${7 + (i % 6)}`,
      contractorId: `pt-${1 + (i % 6)}`
    })
  );
});

/** Gives a seeded test item its result history: passed, failed and still failing, or failed then retested. */
function seedTestResult(item: CheckItem, by: string, ago: number, story?: 'failing' | 'retested'): CheckItem {
  if (story === 'failing') return { ...item, state: 'fail', history: [{ state: 'fail', at: daysAgo(ago + 2), by }] };
  if (story === 'retested' && item.state === 'pass')
    return {
      ...item,
      history: [
        { state: 'fail', at: daysAgo(ago + 4), by },
        { state: 'pass', at: daysAgo(ago + 1), by }
      ]
    };
  return item.state === 'pass' ? { ...item, history: [{ state: 'pass', at: daysAgo(ago), by }] } : item;
}

/* Field records for live jobs. */
const inField = (p: Project) => p.status === 'execution' || p.status === 'testing' || p.status === 'handover';
let taskNo = 0;
projects.filter(inField).forEach((p, pi) => {
  p.systems.slice(0, 3).forEach((system, si) => {
    for (let k = 0; k < 2; k++) {
      taskNo += 1;
      const status: TaskStatus = (['todo', 'inProgress', 'review', 'done'] as const)[(pi + si + k) % 4];
      techTasks.push({
        id: `tk-${taskNo}`,
        code: nextCode('task'),
        title: pickBy(taskTitles[system], pi * 3 + si + k),
        projectId: p.id,
        system,
        assigneeId: p.technicianIds[(si + k) % p.technicianIds.length],
        priority: (['low', 'medium', 'high', 'critical'] as const)[(pi + k) % 4],
        status,
        due:
          status === 'done'
            ? daysAgo(between(taskNo, 1, 9))
            : taskNo % 5 === 0
              ? daysAgo(between(taskNo, 1, 4))
              : taskNo % 3 === 0
                ? daysFromNow(0)
                : daysFromNow(between(taskNo, 1, 12))
      });
      // Planned: five days ending on the due date. Actual dates follow the status; done tasks finish ±1 day.
      const task = techTasks[techTasks.length - 1];
      const shift = (iso: string, days: number) => new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
      task.plannedFinish = task.due;
      task.plannedStart = shift(task.due, -5);
      if (status !== 'todo') task.actualStart = shift(task.plannedStart, taskNo % 3);
      if (status === 'done') task.actualFinish = shift(task.due, (taskNo % 3) - 1);
    }
  });
  for (let k = 0; k < 3; k++) {
    siteReports.push({
      id: `sr-${pi}-${k}`,
      code: nextCode('siteReport'),
      projectId: p.id,
      authorId: p.supervisorId,
      date: daysAgo(k * 2 + (pi % 3)),
      summary: pickBy(summaries, pi + k),
      crew: between(pi + k, 3, 9),
      hours: between(pi * 2 + k, 6, 10),
      photos: []
    });
  }
  const done = p.status === 'execution' ? 0.25 : p.status === 'testing' ? 0.7 : 1;
  p.systems.forEach((system, si) => {
    const items = testingTemplates[system];
    checklists.push({
      id: `tc-${pi}-${si}`,
      code: nextCode('testChecklist'),
      kind: 'testing',
      projectId: p.id,
      system,
      title: { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' },
      inspectorId: teamByRole.testing[(pi + si) % 2],
      date: daysAgo(si + 1),
      reviewStatus: done === 1 ? 'approved' : 'pending',
      reviewedBy: done === 1 ? 'emp-11' : undefined,
      reviewedAt: done === 1 ? daysAgo(si) : undefined,
      items: items.map((label, k) =>
        seedTestResult(
          { id: `tc-${pi}-${si}-${k}`, label, state: k / items.length < done ? 'pass' : 'pending', mandatory: true },
          teamByRole.testing[(pi + si) % 2],
          si + 1,
          // On alternate trades of unfinished jobs the next test due failed; on every third the first was retested.
          done < 1 && (pi + si) % 2 === 0 && k === Math.ceil(items.length * done)
            ? 'failing'
            : k === 0 && (pi + si) % 3 === 0
              ? 'retested'
              : undefined
        )
      )
    });
  });
  checklists.push({
    id: `qc-${pi}`,
    code: nextCode('qcChecklist'),
    kind: 'qc',
    projectId: p.id,
    system: p.systems[0],
    title: { en: 'Workmanship quality inspection', ar: 'فحص جودة التنفيذ' },
    inspectorId: teamByRole.qc[0],
    date: daysAgo(pi % 6),
    reviewStatus: 'pending',
    items: qcTemplate.map((label, k) => ({
      id: `qc-${pi}-${k}`,
      label,
      state: (pi + k) % 7 === 0 ? 'fail' : k < 3 ? 'pass' : 'pending',
      mandatory: false
    }))
  });
  if (p.status !== 'execution') {
    snagTitles.forEach(([title, location], k) =>
      snags.push({
        id: `sn-${pi}-${k}`,
        code: nextCode('snag'),
        projectId: p.id,
        title,
        location,
        severity: (['medium', 'low', 'high'] as const)[k],
        status: (['open', 'inProgress', 'resolved'] as const)[(pi + k) % 3],
        assigneeId: p.technicianIds[k % p.technicianIds.length],
        date: daysAgo(k + 1)
      })
    );
  }
});

/* Site progress for live jobs: approved executed quantities and a report waiting for the PM. */
projects
  .filter((p) => p.status === 'execution' || p.status === 'testing')
  .forEach((p, pi) => {
    const area = p.areas[pi % Math.max(p.areas.length, 1)];
    const item = p.boqItems.find((b) => b.system === area?.system) ?? p.boqItems[0];
    if (area && item) {
      const approvedQty = Math.min(item.qty, Math.max(1, Math.floor((item.qty * area.percent) / 100)));
      const moreQty = Math.min(item.qty - approvedQty, Math.max(1, Math.round(item.qty * 0.1)));
      p.progressSubmissions.push({
        id: `${p.id}-progress-qty`,
        projectId: p.id,
        areaId: area.id,
        boqItemId: item.id,
        executedQty: approvedQty,
        reportedPercent: area.percent,
        reportedBy: p.engineerId,
        reportedAt: p.startDate,
        status: 'approved',
        reviewedBy: p.pmId,
        reviewedAt: p.startDate
      });
      p.progressSubmissions.unshift({
        id: `${p.id}-progress-pending`,
        projectId: p.id,
        areaId: area.id,
        boqItemId: moreQty > 0 ? item.id : undefined,
        executedQty: moreQty > 0 ? moreQty : undefined,
        reportedPercent: Math.min(100, area.percent + 10),
        reportedBy: p.engineerId,
        reportedAt: daysAgo(1),
        status: 'pending'
      });
    }
  });
