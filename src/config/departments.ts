import {
  CrownIcon,
  FolderKanbanIcon,
  HandshakeIcon,
  HardHatIcon,
  LandmarkIcon,
  MegaphoneIcon,
  PackageIcon,
  RulerIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon
} from 'lucide-react';
import type { DeptId, L } from '../types/domain';

export interface Department {
  id: DeptId;
  label: L;
  icon: LucideIcon;
  text: string;
  soft: string;
  dot: string;
  hex: string;
  capabilities: L[];
}

export const departments: Department[] = [
  {
    id: 'management',
    label: { en: 'Management', ar: 'الإدارة' },
    icon: CrownIcon,
    text: 'text-accent',
    soft: 'bg-primary-soft',
    dot: 'bg-highlight',
    hex: '#7e22ce',
    capabilities: [
      { en: 'Monthly sales, revenue & expenses', ar: 'المبيعات والإيرادات والمصروفات الشهرية' },
      { en: 'Profit & loss', ar: 'الأرباح والخسائر' },
      { en: 'Sales target vs. actual', ar: 'المستهدف مقابل الفعلي' },
      { en: 'Open & delayed projects', ar: 'المشاريع المفتوحة والمتأخرة' },
      { en: 'Quotation-to-project conversion', ar: 'نسبة تحويل العروض إلى مشاريع' },
      { en: 'Employee & department performance', ar: 'أداء الموظفين والأقسام' }
    ]
  },
  {
    id: 'marketing',
    label: { en: 'Marketing', ar: 'التسويق' },
    icon: MegaphoneIcon,
    text: 'text-pink-600 dark:text-pink-400',
    soft: 'bg-pink-500/10',
    dot: 'bg-pink-500',
    hex: '#ec4899',
    capabilities: [
      { en: 'Digital marketing & campaigns', ar: 'التسويق الرقمي والحملات' },
      { en: 'Social media management', ar: 'إدارة التواصل الاجتماعي' },
      { en: 'Paid advertising', ar: 'الإعلانات الممولة' },
      { en: 'Content creation & graphic design', ar: 'صناعة المحتوى والتصميم' },
      { en: 'Website management & SEO', ar: 'إدارة الموقع وتحسين البحث' },
      { en: 'Lead generation → Sales attribution', ar: 'توليد العملاء وربطهم بالمبيعات' },
      { en: 'Marketing analytics', ar: 'تحليلات التسويق' }
    ]
  },
  {
    id: 'sales',
    label: { en: 'Sales', ar: 'المبيعات' },
    icon: HandshakeIcon,
    text: 'text-blue-600 dark:text-blue-400',
    soft: 'bg-blue-500/10',
    dot: 'bg-blue-500',
    hex: '#3b82f6',
    capabilities: [
      { en: 'Lead management', ar: 'إدارة العملاء المحتملين' },
      { en: 'Customer database', ar: 'قاعدة بيانات العملاء' },
      { en: 'Sales engineers', ar: 'مهندسو المبيعات' },
      { en: 'Contractor & consultant management', ar: 'إدارة المقاولين والاستشاريين' },
      { en: 'Client follow-up', ar: 'متابعة العملاء' },
      { en: 'Quotation tracking', ar: 'تتبع عروض الأسعار' },
      { en: 'Sales pipeline', ar: 'مسار المبيعات' },
      { en: 'Sales targets & reports', ar: 'المستهدفات والتقارير' }
    ]
  },
  {
    id: 'presales',
    label: { en: 'Estimation & Tendering', ar: 'الدراسات والعطاءات' },
    icon: RulerIcon,
    text: 'text-lime-700 dark:text-lime-400',
    soft: 'bg-lime-500/10',
    dot: 'bg-lime-600',
    hex: '#65a30d',
    capabilities: [
      { en: 'Technical site survey', ar: 'المعاينة الفنية للموقع' },
      { en: 'BOQ preparation', ar: 'إعداد جدول الكميات' },
      { en: 'Material selection & specifications', ar: 'اختيار المواد ومواصفاتها' },
      { en: 'Design review & shop drawings', ar: 'مراجعة التصميم والمخططات التنفيذية' },
      { en: 'Technical submittals', ar: 'التقديمات الفنية' },
      { en: 'Cost estimation', ar: 'تقدير التكلفة' },
      { en: 'Tender & quotation preparation', ar: 'إعداد العطاءات وعروض الأسعار' }
    ]
  },
  {
    id: 'technical',
    label: { en: 'Site Execution', ar: 'التنفيذ والمواقع' },
    icon: HardHatIcon,
    text: 'text-amber-600 dark:text-amber-400',
    soft: 'bg-amber-500/10',
    dot: 'bg-amber-500',
    hex: '#f59e0b',
    capabilities: [
      { en: 'Site engineers, supervisors & foremen', ar: 'مهندسو المواقع والمشرفون والملاحظون' },
      { en: 'Execution & MEP teams', ar: 'فرق التنفيذ والأعمال الكهروميكانيكية' },
      { en: 'Progress per trade / floor', ar: 'نسب الإنجاز لكل بند أعمال ودور' },
      { en: 'Testing & commissioning', ar: 'الاختبار والتشغيل' },
      { en: 'Quality control & snag lists', ar: 'مراقبة الجودة وقوائم الملاحظات' },
      { en: 'Technical documentation', ar: 'التوثيق الفني' }
    ]
  },
  {
    id: 'projects',
    label: { en: 'Project Management', ar: 'إدارة المشاريع' },
    icon: FolderKanbanIcon,
    text: 'text-teal-600 dark:text-teal-400',
    soft: 'bg-teal-500/10',
    dot: 'bg-teal-500',
    hex: '#14b8a6',
    capabilities: [
      { en: 'Project registration & planning', ar: 'تسجيل وتخطيط المشاريع' },
      { en: 'Scheduling with milestones', ar: 'الجدولة والمراحل' },
      { en: 'Resource allocation', ar: 'توزيع الموارد' },
      { en: 'Budget vs. actual', ar: 'الميزانية مقابل الفعلي' },
      { en: 'Progress & health monitoring', ar: 'متابعة التقدم والحالة' },
      { en: 'Client & consultant coordination', ar: 'التنسيق مع العميل والاستشاري' },
      { en: 'Final handover & defects liability', ar: 'التسليم النهائي وفترة ضمان العيوب' }
    ]
  },
  {
    id: 'procurement',
    label: { en: 'Procurement & Store', ar: 'المشتريات والمخازن' },
    icon: PackageIcon,
    text: 'text-orange-600 dark:text-orange-400',
    soft: 'bg-orange-500/10',
    dot: 'bg-orange-500',
    hex: '#f97316',
    capabilities: [
      { en: 'Purchase requests linked to projects', ar: 'طلبات شراء مرتبطة بالمشاريع' },
      { en: 'Supplier database & RFQs', ar: 'قاعدة الموردين وطلبات التسعير' },
      { en: 'Supplier comparison', ar: 'مقارنة الموردين' },
      { en: 'Purchase orders & delivery tracking', ar: 'أوامر الشراء وتتبع التوريد' },
      { en: 'Inventory, stock in / out, serials', ar: 'المخزون والحركة والأرقام التسلسلية' },
      { en: 'Allocation, returns & minimum stock alerts', ar: 'التخصيص والمرتجعات وتنبيهات الحد الأدنى' }
    ]
  },
  {
    id: 'finance',
    label: { en: 'Accounts & Finance', ar: 'الحسابات والمالية' },
    icon: LandmarkIcon,
    text: 'text-emerald-600 dark:text-emerald-400',
    soft: 'bg-emerald-500/10',
    dot: 'bg-emerald-500',
    hex: '#10b981',
    capabilities: [
      { en: 'Receivables & payables', ar: 'الذمم المدينة والدائنة' },
      { en: 'Milestone invoicing with VAT & QR e-invoice', ar: 'فواتير المراحل مع الضريبة والفاتورة الإلكترونية' },
      { en: 'Payment tracking & petty cash', ar: 'تتبع المدفوعات والعهد النقدية' },
      { en: 'Payroll', ar: 'الرواتب' },
      { en: 'Project costing & budget control', ar: 'تكاليف المشاريع ومراقبة الميزانية' },
      { en: 'P&L, cash flow & aging reports', ar: 'الأرباح والتدفق النقدي وأعمار الديون' }
    ]
  },
  {
    id: 'hr',
    label: { en: 'HR & Administration', ar: 'الموارد البشرية والإدارة' },
    icon: UsersIcon,
    text: 'text-rose-600 dark:text-rose-400',
    soft: 'bg-rose-500/10',
    dot: 'bg-rose-500',
    hex: '#f43f5e',
    capabilities: [
      { en: 'Employee database & documents', ar: 'قاعدة الموظفين ومستنداتهم' },
      { en: 'Recruitment pipeline', ar: 'مسار التوظيف' },
      { en: 'Attendance & leave management', ar: 'الحضور وإدارة الإجازات' },
      { en: 'Contracts & salary management', ar: 'العقود وإدارة الرواتب' },
      { en: 'Performance evaluation & training', ar: 'تقييم الأداء والتدريب' },
      { en: 'Company assets', ar: 'أصول الشركة' }
    ]
  },
  {
    id: 'maintenance',
    label: { en: 'Customer Service & Maintenance', ar: 'خدمة العملاء والصيانة' },
    icon: WrenchIcon,
    text: 'text-cyan-600 dark:text-cyan-400',
    soft: 'bg-cyan-500/10',
    dot: 'bg-cyan-500',
    hex: '#06b6d4',
    capabilities: [
      { en: 'Complaints & maintenance requests', ar: 'الشكاوى وطلبات الصيانة' },
      { en: 'AMC contracts & renewals', ar: 'عقود الصيانة والتجديد' },
      { en: 'Preventive & corrective maintenance', ar: 'الصيانة الوقائية والعلاجية' },
      { en: 'Service tickets with SLA timers', ar: 'تذاكر الخدمة ومؤقتات الالتزام' },
      { en: 'Maintenance team assignment', ar: 'توزيع فرق الصيانة' },
      { en: 'Response time & CSAT', ar: 'زمن الاستجابة ورضا العملاء' }
    ]
  }
];

export const departmentById = Object.fromEntries(departments.map((d) => [d.id, d])) as Record<DeptId, Department>;
