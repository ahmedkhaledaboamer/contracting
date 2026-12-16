import {
  BookOpenIcon,
  FileSpreadsheetIcon,
  LandmarkIcon,
  ListTreeIcon,
  NotebookPenIcon,
  PercentIcon,
  BanknoteIcon,
  BoxesIcon,
  CalculatorIcon,
  CalendarCheckIcon,
  CalendarClockIcon,
  CalendarDaysIcon,
  CalendarRangeIcon,
  CameraIcon,
  ArrowLeftRightIcon,
  BadgeCheckIcon,
  ChartColumnIcon,
  PackageSearchIcon,
  ClipboardCheckIcon,
  CoinsIcon,
  ClipboardListIcon,
  ClockIcon,
  FileCheckIcon,
  FileSignatureIcon,
  FileTextIcon,
  FolderKanbanIcon,
  GaugeIcon,
  GlobeIcon,
  HandCoinsIcon,
  HandshakeIcon,
  HistoryIcon,
  IdCardIcon,
  InboxIcon,
  KanbanIcon,
  LayoutDashboardIcon,
  LifeBuoyIcon,
  ListChecksIcon,
  MagnetIcon,
  MapPinIcon,
  MegaphoneIcon,
  MessageSquareWarningIcon,
  PackageCheckIcon,
  PackagePlusIcon,
  PaletteIcon,
  PhoneCallIcon,
  PlaneIcon,
  ReceiptIcon,
  ScaleIcon,
  ScanBarcodeIcon,
  ScrollTextIcon,
  SettingsIcon,
  BotIcon,
  ShieldCheckIcon,
  ShoppingCartIcon,
  SmartphoneIcon,
  TableIcon,
  TargetIcon,
  TriangleAlertIcon,
  TruckIcon,
  UserPlusIcon,
  UserSearchIcon,
  UsersIcon,
  WalletIcon,
  WarehouseIcon,
  WorkflowIcon,
  WrenchIcon,
  Building2Icon,
  PlugIcon,
  NetworkIcon,
  type LucideIcon
} from 'lucide-react';
import type { DeptId, L, RoleId } from '../types/domain';
import { contractingNavGroup } from './contractingNav';
import { siteNavGroup } from './siteNav';
import type { FeatureId } from './features';
import type { FeatureId as SettingsFeatureId } from './settingsDefaults';

export interface NavItem {
  id: string;
  label: L;
  to: string;
  icon: LucideIcon;
  dept: DeptId | null;
  phase: 1 | 2 | 3;
  /** When set, only these roles (plus CEO / GM) see the item, on top of the department check. */
  roles?: RoleId[];
  /** When true, `roles` is the complete list: CEO / GM are not added automatically. */
  exclusive?: boolean;
  /** Hidden (and its route blocked) while this feature flag is off. */
  feature?: FeatureId;
  /** Hidden from the menu and search while Settings › Features has this off (its page says so too). */
  setting?: SettingsFeatureId;
}

export interface NavGroup {
  id: string;
  label: L;
  dept: DeptId | null;
  /** Icon for the collapsed sidebar. Defaults to the department's icon. */
  icon?: LucideIcon;
  items: NavItem[];
}

const PM: RoleId[] = ['projectManager', 'technicalManager'];
const TECH: RoleId[] = ['technicalManager', 'projectManager'];
const PROC: RoleId[] = ['procurementOfficer', 'procurementManager'];
/** Store screens: Procurement, and the Storekeeper who runs receipts, issues and counts. */
const STORE: RoleId[] = [...PROC, 'storekeeper'];
/** Ledger screens: the Accountant (CEO and GM always see items with a role list). */
const BOOKS: RoleId[] = ['accountant'];

export const navGroups: NavGroup[] = [
  {
    id: 'workspace',
    label: { en: 'Workspace', ar: 'مساحة العمل' },
    dept: null,
    items: [
      {
        id: 'dashboard',
        label: { en: 'Dashboard', ar: 'لوحة التحكم' },
        to: '/',
        icon: LayoutDashboardIcon,
        dept: null,
        phase: 1
      },
      {
        id: 'my-day',
        label: { en: 'My Day', ar: 'شغلي اليوم' },
        to: '/my-day',
        icon: ListChecksIcon,
        dept: null,
        phase: 1
      },
      {
        // Each person's own pay only.
        id: 'my-pay',
        label: { en: 'My Pay', ar: 'راتبي' },
        to: '/my-pay',
        icon: BanknoteIcon,
        dept: null,
        phase: 3
      },
      {
        // ACC-06: one's own cash advances and expense claims.
        id: 'my-expenses',
        label: { en: 'My Advances & Claims', ar: 'عهدي ومطالباتي' },
        to: '/my-expenses',
        icon: ReceiptIcon,
        dept: null,
        phase: 3
      },
      {
        // One's own attendance corrections and overtime; HR decides everyone's here.
        id: 'my-time',
        label: { en: 'Time & Overtime', ar: 'الدوام والإضافي' },
        to: '/hr/time',
        icon: ClockIcon,
        dept: null,
        phase: 3
      },
      {
        id: 'scan',
        label: { en: 'Scan', ar: 'مسح الكود' },
        to: '/scan',
        icon: ScanBarcodeIcon,
        dept: null,
        phase: 1
      },
      {
        id: 'workflow',
        label: { en: 'Workflow Tracker', ar: 'متتبع سير العمل' },
        to: '/workflow',
        icon: WorkflowIcon,
        dept: null,
        phase: 1,
        // Everyone with a step in the chain (workflow.listCases in accessPolicy.ts).
        roles: [
          'salesManager',
          'salesEngineer',
          'marketingManager',
          'presalesEngineer',
          'technicalManager',
          'technicalEngineer',
          'projectManager',
          'accountant',
          'procurementOfficer',
          'procurementManager',
          'storekeeper',
          'maintenanceManager',
          'maintenanceEngineer',
          'customerServiceAgent'
        ]
      },
      {
        id: 'approvals',
        label: { en: 'Approvals', ar: 'الاعتمادات' },
        to: '/approvals',
        icon: InboxIcon,
        dept: null,
        phase: 1,
        roles: [
          'salesManager',
          'salesEngineer',
          'presalesEngineer',
          'technicalManager',
          'projectManager',
          'procurementOfficer',
          'procurementManager',
          'accountant',
          'hrManager',
          'maintenanceManager',
          'customerServiceAgent'
        ]
      },
      {
        id: 'calendar',
        label: { en: 'Calendar', ar: 'التقويم' },
        to: '/calendar',
        icon: CalendarDaysIcon,
        dept: null,
        phase: 1
      },
      {
        id: 'scheduled-reports',
        label: { en: 'Scheduled Reports', ar: 'التقارير المجدولة' },
        to: '/scheduled-reports',
        icon: CalendarClockIcon,
        dept: null,
        phase: 1,
        // The roles with a report to read (features/insights/reportSchedules.ts).
        roles: [
          'salesManager',
          'presalesEngineer',
          'technicalManager',
          'projectManager',
          'technicalEngineer',
          'procurementOfficer',
          'procurementManager',
          'storekeeper',
          'accountant',
          'hrManager',
          'maintenanceManager',
          'customerServiceAgent',
          'systemAdmin'
        ]
      }
    ]
  },
  {
    id: 'sales',
    label: { en: 'Sales', ar: 'المبيعات' },
    dept: 'sales',
    items: [
      {
        id: 'pipeline',
        label: { en: 'Sales Pipeline', ar: 'مسار المبيعات' },
        to: '/sales/pipeline',
        icon: KanbanIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer', 'presalesEngineer']
      },
      {
        id: 'leads',
        label: { en: 'Leads', ar: 'العملاء المحتملون' },
        to: '/sales/leads',
        icon: UserPlusIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer', 'marketingManager']
      },
      {
        id: 'clients',
        label: { en: 'Clients', ar: 'العملاء' },
        to: '/clients',
        icon: Building2Icon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer', 'presalesEngineer']
      },
      {
        id: 'quotations',
        label: { en: 'Quotations', ar: 'عروض الأسعار' },
        to: '/sales/quotations',
        icon: FileTextIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer', 'presalesEngineer']
      },
      {
        id: 'contracts',
        label: { en: 'Contracts', ar: 'العقود' },
        to: '/sales/contracts',
        icon: FileSignatureIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer']
      },
      {
        id: 'partners',
        label: { en: 'Contractors & Consultants', ar: 'المقاولون والاستشاريون' },
        to: '/sales/partners',
        icon: HandshakeIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer', 'presalesEngineer']
      },
      {
        id: 'follow-ups',
        label: { en: 'Client Follow-up', ar: 'متابعة العملاء' },
        to: '/sales/follow-ups',
        icon: PhoneCallIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer']
      },
      {
        id: 'sales-targets',
        label: { en: 'Sales Targets', ar: 'مستهدفات المبيعات' },
        to: '/sales/targets',
        icon: TargetIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager', 'salesEngineer']
      },
      {
        id: 'sales-engineers',
        label: { en: 'Sales Engineers', ar: 'مهندسو المبيعات' },
        to: '/sales/engineers',
        icon: IdCardIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager']
      },
      {
        id: 'sales-reports',
        label: { en: 'Sales Reports', ar: 'تقارير المبيعات' },
        to: '/sales/reports',
        icon: ChartColumnIcon,
        dept: 'sales',
        phase: 1,
        roles: ['salesManager']
      }
    ]
  },
  {
    id: 'marketing',
    label: { en: 'Marketing', ar: 'التسويق' },
    dept: 'marketing',
    items: [
      {
        id: 'campaigns',
        label: { en: 'Campaigns', ar: 'الحملات' },
        to: '/marketing/campaigns',
        icon: MegaphoneIcon,
        dept: 'marketing',
        phase: 1
      },
      {
        id: 'social-calendar',
        label: { en: 'Content Calendar', ar: 'تقويم المحتوى' },
        to: '/marketing/content',
        icon: CalendarRangeIcon,
        dept: 'marketing',
        phase: 1,
        setting: 'digitalMarketing'
      },
      {
        id: 'lead-generation',
        label: { en: 'Lead Generation', ar: 'توليد العملاء' },
        to: '/marketing/lead-generation',
        icon: MagnetIcon,
        dept: 'marketing',
        phase: 1
      },
      {
        id: 'design-requests',
        label: { en: 'Design Requests', ar: 'طلبات التصميم' },
        to: '/marketing/design-requests',
        icon: PaletteIcon,
        dept: 'marketing',
        phase: 1,
        setting: 'digitalMarketing'
      },
      {
        id: 'website-seo',
        label: { en: 'Website & SEO', ar: 'الموقع وتحسين البحث' },
        to: '/marketing/website-seo',
        icon: GlobeIcon,
        dept: 'marketing',
        phase: 1,
        setting: 'digitalMarketing'
      },
      {
        id: 'marketing-analytics',
        label: { en: 'Marketing Analytics', ar: 'تحليلات التسويق' },
        to: '/marketing/analytics',
        icon: ChartColumnIcon,
        dept: 'marketing',
        phase: 1
      },
      {
        id: 'ads-integrations',
        label: { en: 'Ads Integrations', ar: 'ربط الحسابات الإعلانية' },
        to: '/marketing/integrations',
        icon: PlugIcon,
        dept: 'marketing',
        phase: 1,
        // Marketing Manager and System Admin configure; CEO / GM view (accessPolicy marketing.listAdsIntegrations).
        roles: ['marketingManager', 'systemAdmin', 'ceo', 'gm'],
        exclusive: true
      }
    ]
  },
  {
    id: 'presales',
    label: { en: 'Estimation & Tendering', ar: 'الدراسات والعطاءات' },
    dept: 'presales',
    items: [
      {
        id: 'site-surveys',
        label: { en: 'Site Surveys', ar: 'معاينات المواقع' },
        to: '/presales/surveys',
        icon: MapPinIcon,
        dept: 'presales',
        phase: 1
      },
      {
        id: 'boq',
        label: { en: 'BOQ Builder', ar: 'منشئ جدول الكميات' },
        to: '/presales/boq',
        icon: TableIcon,
        dept: 'presales',
        phase: 1
      },
      {
        id: 'submittals',
        label: { en: 'Submittals & Drawings', ar: 'التقديمات والمخططات' },
        to: '/presales/submittals',
        icon: FileCheckIcon,
        dept: 'presales',
        phase: 1
      },
      {
        id: 'cost-estimation',
        label: { en: 'Cost Estimation', ar: 'تقدير التكلفة' },
        to: '/presales/cost-estimation',
        icon: CalculatorIcon,
        dept: 'presales',
        phase: 1,
        roles: ['salesManager', 'presalesEngineer']
      },
      {
        id: 'materials',
        label: { en: 'Materials & Specs', ar: 'المواد والمواصفات' },
        to: '/presales/materials',
        icon: BoxesIcon,
        dept: 'presales',
        phase: 1
      },
      {
        id: 'presales-reports',
        label: { en: 'Estimation Reports', ar: 'تقارير الدراسات والعطاءات' },
        to: '/presales/reports',
        icon: ChartColumnIcon,
        dept: 'presales',
        phase: 1,
        roles: ['salesManager', 'presalesEngineer']
      }
    ]
  },
  {
    id: 'projects',
    label: { en: 'Projects', ar: 'المشاريع' },
    dept: 'projects',
    items: [
      {
        id: 'projects-dashboard',
        label: { en: 'PM Dashboard', ar: 'لوحة إدارة المشاريع' },
        to: '/projects/dashboard',
        icon: GaugeIcon,
        dept: 'projects',
        phase: 2,
        roles: PM
      },
      {
        id: 'projects',
        label: { en: 'All Projects', ar: 'كل المشاريع' },
        to: '/projects',
        icon: FolderKanbanIcon,
        dept: 'projects',
        phase: 2
      },
      {
        id: 'schedule',
        label: { en: 'Planning & Gantt', ar: 'التخطيط والجدول الزمني' },
        to: '/projects/schedule',
        icon: CalendarClockIcon,
        dept: 'projects',
        phase: 2
      },
      {
        id: 'resources',
        label: { en: 'Resources', ar: 'الموارد' },
        to: '/projects/resources',
        icon: UsersIcon,
        dept: 'projects',
        phase: 2,
        roles: PM
      },
      {
        id: 'budget',
        label: { en: 'Budget', ar: 'الميزانية' },
        to: '/projects/budget',
        icon: WalletIcon,
        dept: 'projects',
        phase: 2,
        roles: PM
      },
      {
        id: 'labour-hours',
        label: { en: 'Labour Hours', ar: 'ساعات العمل' },
        to: '/projects/labour',
        icon: ClockIcon,
        dept: 'projects',
        phase: 2,
        roles: [...PM, 'technicalEngineer', 'accountant']
      },
      {
        id: 'progress',
        label: { en: 'Progress Monitoring', ar: 'متابعة التقدم' },
        to: '/projects/progress',
        icon: ChartColumnIcon,
        dept: 'projects',
        phase: 2
      },
      {
        id: 'coordination',
        label: { en: 'Coordination', ar: 'التنسيق' },
        to: '/projects/coordination',
        icon: PhoneCallIcon,
        dept: 'projects',
        phase: 2,
        roles: PM
      },
      {
        id: 'handover',
        label: { en: 'Final Handover', ar: 'التسليم النهائي' },
        to: '/projects/handover',
        icon: ClipboardCheckIcon,
        dept: 'projects',
        phase: 2,
        roles: PM
      }
    ]
  },
  contractingNavGroup,
  siteNavGroup,
  {
    id: 'technical',
    label: { en: 'Site Execution', ar: 'التنفيذ والمواقع' },
    dept: 'technical',
    items: [
      {
        id: 'technical-dashboard',
        label: { en: 'Site Execution Dashboard', ar: 'لوحة التنفيذ والمواقع' },
        to: '/technical/dashboard',
        icon: GaugeIcon,
        dept: 'technical',
        phase: 2,
        roles: TECH
      },
      {
        id: 'team',
        label: { en: 'Team Structure', ar: 'هيكل الفريق' },
        to: '/technical/team',
        icon: UsersIcon,
        dept: 'technical',
        phase: 2,
        roles: TECH
      },
      {
        id: 'tech-projects',
        label: { en: 'Technical Office Files', ar: 'ملفات المكتب الفني' },
        to: '/technical/sheets',
        icon: ClipboardListIcon,
        dept: 'technical',
        phase: 2,
        roles: TECH
      },
      {
        id: 'task-board',
        label: { en: 'Site Tasks', ar: 'مهام الموقع' },
        to: '/technical/tasks',
        icon: ListChecksIcon,
        dept: 'technical',
        phase: 2
      },
      {
        id: 'site-reports',
        label: { en: 'Site Reports', ar: 'تقارير الموقع' },
        to: '/technical/site-reports',
        icon: CameraIcon,
        dept: 'technical',
        phase: 2
      },
      {
        id: 'testing-qc',
        label: { en: 'Quality Control & Testing', ar: 'ضبط الجودة والاختبارات' },
        to: '/technical/testing',
        icon: ShieldCheckIcon,
        dept: 'technical',
        phase: 2
      },
      {
        id: 'material-requests',
        label: { en: 'Material Requests', ar: 'طلبات المواد' },
        to: '/technical/material-requests',
        icon: PackagePlusIcon,
        dept: 'technical',
        phase: 2,
        // Procurement receives material requests and issues or buys what they need (proposal p.11).
        roles: [...TECH, ...PROC, 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'field',
        label: { en: 'Field App', ar: 'تطبيق الموقع' },
        to: '/technical/field',
        icon: SmartphoneIcon,
        dept: 'technical',
        phase: 2,
        roles: ['technicalManager']
      },
      {
        id: 'technical-reports',
        label: { en: 'Site Execution Reports', ar: 'تقارير التنفيذ والمواقع' },
        to: '/technical/reports',
        icon: ChartColumnIcon,
        dept: 'technical',
        phase: 2,
        roles: [...TECH, 'technicalEngineer']
      }
    ]
  },
  {
    id: 'procurement',
    label: { en: 'Procurement', ar: 'المشتريات' },
    dept: 'procurement',
    items: [
      {
        id: 'procurement-dashboard',
        label: { en: 'Procurement Overview', ar: 'نظرة عامة على المشتريات' },
        to: '/procurement/dashboard',
        icon: GaugeIcon,
        dept: 'procurement',
        phase: 2,
        roles: PROC
      },
      {
        id: 'purchase-requests',
        label: { en: 'Purchase Requests', ar: 'طلبات الشراء' },
        to: '/procurement/requests',
        icon: ShoppingCartIcon,
        dept: 'procurement',
        phase: 2
      },
      {
        id: 'suppliers',
        label: { en: 'Suppliers', ar: 'الموردون' },
        to: '/procurement/suppliers',
        icon: TruckIcon,
        dept: 'procurement',
        phase: 2
      },
      {
        id: 'rfqs',
        label: { en: 'RFQs & Comparison', ar: 'طلبات التسعير والمقارنة' },
        to: '/procurement/rfqs',
        icon: ScaleIcon,
        dept: 'procurement',
        // Supplier prices: the storekeeper receives against the order, never compares offers.
        roles: ['projectManager', 'accountant', 'procurementOfficer', 'procurementManager'],
        phase: 2
      },
      {
        id: 'purchase-orders',
        label: { en: 'Purchase Orders', ar: 'أوامر الشراء' },
        to: '/procurement/orders',
        icon: ScrollTextIcon,
        dept: 'procurement',
        phase: 2
      },
      {
        id: 'deliveries',
        label: { en: 'Delivery Tracking', ar: 'تتبع التوريد' },
        to: '/procurement/deliveries',
        icon: PackageCheckIcon,
        dept: 'procurement',
        phase: 2
      },
      {
        id: 'material-approval',
        label: { en: 'Material Approval', ar: 'اعتماد المواد' },
        to: '/procurement/material-approval',
        icon: BadgeCheckIcon,
        dept: 'procurement',
        phase: 2,
        // The Technical Manager approves delivered material (accessPolicy procurement.decideMaterialApprovals).
        roles: ['procurementOfficer', 'procurementManager', 'technicalManager', 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'material-shortage',
        label: { en: 'Material Shortage', ar: 'نقص المواد' },
        to: '/procurement/shortages',
        icon: PackageSearchIcon,
        dept: 'procurement',
        phase: 2,
        // The Project Manager sees shortages and their impact; stock balances stay with Procurement.
        roles: [...PROC, 'projectManager']
      },
      {
        id: 'supplier-delays',
        label: { en: 'Supplier Delays', ar: 'تأخيرات الموردين' },
        to: '/procurement/supplier-delays',
        icon: TruckIcon,
        dept: 'procurement',
        phase: 2,
        roles: PROC
      }
    ]
  },
  {
    id: 'store',
    label: { en: 'Store', ar: 'المخازن' },
    dept: 'procurement',
    icon: WarehouseIcon,
    items: [
      {
        id: 'inventory',
        label: { en: 'Inventory', ar: 'المخزون' },
        to: '/store/inventory',
        icon: BoxesIcon,
        dept: 'procurement',
        phase: 2,
        roles: STORE
      },
      {
        id: 'stock-in',
        label: { en: 'Stock In', ar: 'استلام مخزني' },
        to: '/store/stock-in',
        icon: PackagePlusIcon,
        dept: 'procurement',
        phase: 2,
        roles: STORE
      },
      {
        id: 'stock-out',
        label: { en: 'Stock Out & Returns', ar: 'الصرف والمرتجعات' },
        to: '/store/stock-out',
        icon: ArrowLeftRightIcon,
        dept: 'procurement',
        phase: 2,
        roles: STORE
      },
      {
        id: 'allocations',
        label: { en: 'Project Allocation', ar: 'التخصيص للمشاريع' },
        to: '/store/allocations',
        icon: WarehouseIcon,
        dept: 'procurement',
        phase: 2,
        roles: STORE
      },
      {
        id: 'stock-alerts',
        label: { en: 'Minimum Stock Alerts', ar: 'تنبيهات الحد الأدنى' },
        to: '/store/alerts',
        icon: TriangleAlertIcon,
        dept: 'procurement',
        phase: 2,
        roles: STORE
      },
      {
        id: 'store-reports',
        label: { en: 'Inventory Reports', ar: 'تقارير المخزون' },
        to: '/store/reports',
        icon: ChartColumnIcon,
        dept: 'procurement',
        phase: 2,
        // Inventory valuation is for Accounts too; engineers never see stock balances.
        roles: STORE
      }
    ]
  },
  {
    id: 'finance',
    label: { en: 'Accounts & Finance', ar: 'الحسابات والمالية' },
    dept: 'finance',
    items: [
      {
        id: 'finance-dashboard',
        label: { en: 'Financial Dashboard', ar: 'لوحة المالية' },
        to: '/finance/dashboard',
        icon: GaugeIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'invoices',
        label: { en: 'Invoices', ar: 'الفواتير' },
        to: '/finance/invoices',
        icon: ReceiptIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'receivables',
        label: { en: 'Accounts Receivable', ar: 'الذمم المدينة' },
        to: '/finance/receivables',
        icon: WalletIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'payables',
        label: { en: 'Accounts Payable', ar: 'الذمم الدائنة' },
        to: '/finance/payables',
        icon: HandCoinsIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'payments',
        label: { en: 'Payment Tracking', ar: 'تتبع المدفوعات' },
        to: '/finance/payments',
        icon: BanknoteIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'petty-cash',
        label: { en: 'Petty Cash', ar: 'العهد النقدية' },
        to: '/finance/petty-cash',
        icon: CoinsIcon,
        dept: 'finance',
        phase: 3
      },
      {
        // ACC-06: cash advances to employees and expense claims.
        id: 'advances',
        label: { en: 'Advances & Claims', ar: 'العهد والمطالبات' },
        to: '/finance/advances',
        icon: WalletIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'payroll',
        label: { en: 'Payroll', ar: 'الرواتب' },
        to: '/finance/payroll',
        icon: CalculatorIcon,
        // HR submits the run, the Accountant reviews and pays it, the GM / CEO approve it. Salary lines stay with HR
        // and the Accountant (accessPolicy finance.payrollLines): management sees totals, not each employee's pay.
        dept: null,
        phase: 3,
        roles: ['accountant', 'hrManager', 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'project-costing',
        label: { en: 'Project Costing', ar: 'تكاليف المشاريع' },
        to: '/finance/costing',
        icon: FolderKanbanIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'budget-control',
        label: { en: 'Budget Control', ar: 'مراقبة الميزانية' },
        to: '/finance/budget',
        icon: TargetIcon,
        dept: 'finance',
        phase: 3
      },
      {
        id: 'financial-reports',
        label: { en: 'Financial Reports', ar: 'التقارير المالية' },
        to: '/finance/reports',
        icon: ChartColumnIcon,
        dept: 'finance',
        phase: 3
      },
      // The books: Accountant, plus CEO and GM to read. Procurement and technical roles never see them.
      {
        id: 'chart-of-accounts',
        label: { en: 'Chart of Accounts', ar: 'دليل الحسابات' },
        to: '/finance/chart-of-accounts',
        icon: ListTreeIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'journal',
        label: { en: 'Journal Entries', ar: 'القيود اليومية' },
        to: '/finance/journal',
        icon: NotebookPenIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'ledger',
        label: { en: 'General Ledger', ar: 'دفتر الأستاذ العام' },
        to: '/finance/ledger',
        icon: BookOpenIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'trial-balance',
        label: { en: 'Trial Balance', ar: 'ميزان المراجعة' },
        to: '/finance/trial-balance',
        icon: ScaleIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'balance-sheet',
        label: { en: 'Financial Statements', ar: 'القوائم المالية' },
        to: '/finance/balance-sheet',
        icon: FileSpreadsheetIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'bank-reconciliation',
        label: { en: 'Bank Reconciliation', ar: 'التسوية البنكية' },
        to: '/finance/bank-reconciliation',
        icon: LandmarkIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'vat',
        label: { en: 'VAT', ar: 'ضريبة القيمة المضافة' },
        to: '/finance/vat',
        icon: PercentIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'corporate-tax',
        label: { en: 'Corporate Tax', ar: 'ضريبة الشركات' },
        to: '/finance/corporate-tax',
        icon: Building2Icon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      },
      {
        id: 'fixed-assets',
        label: { en: 'Fixed Assets & Depreciation', ar: 'الأصول الثابتة والإهلاك' },
        to: '/finance/fixed-assets',
        icon: CalculatorIcon,
        dept: 'finance',
        phase: 3,
        roles: BOOKS
      }
    ]
  },
  {
    id: 'hr',
    label: { en: 'HR & Admin', ar: 'الموارد البشرية' },
    dept: 'hr',
    items: [
      {
        id: 'employees',
        label: { en: 'Employees', ar: 'الموظفون' },
        to: '/hr/employees',
        icon: IdCardIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'recruitment',
        label: { en: 'Recruitment', ar: 'التوظيف' },
        to: '/hr/recruitment',
        icon: UserSearchIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'attendance',
        label: { en: 'Attendance', ar: 'الحضور' },
        to: '/hr/attendance',
        icon: ClockIcon,
        dept: 'hr',
        phase: 3
      },
      { id: 'leave', label: { en: 'Leave', ar: 'الإجازات' }, to: '/hr/leave', icon: PlaneIcon, dept: 'hr', phase: 3 },
      {
        id: 'time-rules',
        label: { en: 'Attendance & Leave Rules', ar: 'قواعد الحضور والإجازات' },
        to: '/hr/time-rules',
        icon: CalendarClockIcon,
        dept: null,
        phase: 3,
        roles: ['hrManager', 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'fleet',
        label: { en: 'Vehicles', ar: 'المركبات' },
        to: '/hr/fleet',
        icon: TruckIcon,
        dept: null,
        phase: 3,
        roles: ['hrManager', 'accountant', 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'hr-contracts',
        label: { en: 'Employee Contracts', ar: 'عقود الموظفين' },
        to: '/hr/contracts',
        icon: FileSignatureIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'salaries',
        label: { en: 'Salary Management', ar: 'إدارة الرواتب' },
        to: '/hr/salaries',
        icon: BanknoteIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'hr-pay',
        label: { en: 'Pay & Deductions', ar: 'الرواتب والخصومات' },
        to: '/hr/pay',
        icon: CoinsIcon,
        // HR prepares, the GM / CEO approve, Accounts pays.
        dept: null,
        phase: 3,
        roles: ['hrManager', 'accountant', 'ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'evaluations',
        label: { en: 'Performance', ar: 'تقييم الأداء' },
        to: '/hr/evaluations',
        icon: TargetIcon,
        dept: 'hr',
        phase: 3,
        feature: 'performanceEvaluation'
      },
      {
        id: 'hr-documents',
        label: { en: 'Employee Documents', ar: 'مستندات الموظفين' },
        to: '/hr/documents',
        icon: FileCheckIcon,
        dept: 'hr',
        phase: 3,
        // Employee documents and payslips are HR only (proposal section 15).
        roles: ['hrManager'],
        exclusive: true
      },
      {
        // ROL-02: departments, sub-departments, job titles and the org chart.
        id: 'organisation',
        label: { en: 'Organisation', ar: 'الهيكل التنظيمي' },
        to: '/hr/organisation',
        icon: NetworkIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'training',
        label: { en: 'Training', ar: 'التدريب' },
        to: '/hr/training',
        icon: ListChecksIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'assets',
        label: { en: 'Company Assets', ar: 'أصول الشركة' },
        to: '/hr/assets',
        icon: BoxesIcon,
        dept: 'hr',
        phase: 3
      },
      {
        id: 'hr-reports',
        label: { en: 'HR Reports', ar: 'تقارير الموارد البشرية' },
        to: '/hr/reports',
        icon: ChartColumnIcon,
        dept: 'hr',
        phase: 3,
        // HR Manager; CEO / GM see leave balances and payroll totals by department (no salaries per person, no documents).
        roles: ['hrManager']
      }
    ]
  },
  {
    id: 'maintenance',
    label: { en: 'Service & Maintenance', ar: 'الخدمة والصيانة' },
    dept: 'maintenance',
    items: [
      {
        id: 'tickets',
        label: { en: 'Service Tickets', ar: 'تذاكر الخدمة' },
        to: '/service/tickets',
        icon: LifeBuoyIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'ai-call-review',
        label: { en: 'AI Call Review', ar: 'مراجعة مكالمات الذكاء الاصطناعي' },
        to: '/service/ai-call-review',
        icon: PhoneCallIcon,
        dept: 'maintenance',
        roles: ['maintenanceManager', 'customerServiceAgent'],
        phase: 3,
        setting: 'aiCallReview'
      },
      {
        id: 'complaints',
        label: { en: 'Customer Complaints', ar: 'شكاوى العملاء' },
        to: '/service/complaints',
        icon: MessageSquareWarningIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'requests',
        label: { en: 'Maintenance Requests', ar: 'طلبات الصيانة' },
        to: '/service/requests',
        icon: WrenchIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'corrective',
        label: { en: 'Corrective Maintenance', ar: 'الصيانة العلاجية' },
        to: '/service/corrective',
        icon: WrenchIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'assignment',
        label: { en: 'Maintenance Team Assignment', ar: 'توزيع فرق الصيانة' },
        to: '/service/assignment',
        icon: UsersIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'service-performance',
        label: { en: 'Response & CSAT', ar: 'الاستجابة ورضا العملاء' },
        to: '/service/performance',
        icon: GaugeIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'service-reports',
        label: { en: 'Service Reports', ar: 'تقارير الخدمة' },
        to: '/service/reports',
        icon: ChartColumnIcon,
        dept: 'maintenance',
        phase: 3,
        roles: ['maintenanceManager', 'customerServiceAgent']
      },
      {
        id: 'amc',
        label: { en: 'AMC Contracts', ar: 'عقود الصيانة' },
        to: '/service/amc',
        icon: ScrollTextIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'preventive',
        label: { en: 'Preventive Visits', ar: 'الزيارات الوقائية' },
        to: '/service/preventive',
        icon: CalendarCheckIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'warranty',
        label: { en: 'Warranty & Defects Lookup', ar: 'الاستعلام عن الضمان والعيوب' },
        to: '/service/warranty',
        icon: ScanBarcodeIcon,
        dept: 'maintenance',
        phase: 3
      },
      {
        id: 'service-field',
        label: { en: 'Field App', ar: 'تطبيق الموقع' },
        to: '/service/field',
        icon: SmartphoneIcon,
        dept: 'maintenance',
        phase: 3,
        // The engineer's own visits. The manager assigns and the agent closes with the client; neither visits sites.
        roles: ['maintenanceEngineer'],
        exclusive: true
      }
    ]
  },
  {
    id: 'insights',
    label: { en: 'Insights & Admin', ar: 'التحليلات والإدارة' },
    dept: 'management',
    icon: ChartColumnIcon,
    items: [
      {
        id: 'kpis',
        label: { en: 'Company Performance', ar: 'أداء الشركة' },
        to: '/insights/company',
        icon: GaugeIcon,
        dept: 'management',
        phase: 3,
        roles: []
      },
      {
        id: 'reports',
        label: { en: 'Report Builder', ar: 'منشئ التقارير' },
        to: '/insights/builder',
        icon: ChartColumnIcon,
        dept: 'management',
        phase: 3,
        roles: []
      },
      {
        id: 'audit-log',
        label: { en: 'Audit Log', ar: 'سجل التدقيق' },
        to: '/insights/audit',
        icon: HistoryIcon,
        dept: 'management',
        phase: 3,
        roles: []
      },
      {
        id: 'ai-assistant',
        label: { en: 'AI Assistant', ar: 'المساعد الذكي' },
        to: '/insights/assistant',
        icon: BotIcon,
        dept: 'management',
        phase: 3,
        roles: ['ceo', 'gm'],
        exclusive: true
      },
      {
        id: 'settings',
        label: { en: 'Settings', ar: 'الإعدادات' },
        to: '/insights/settings',
        icon: SettingsIcon,
        dept: 'management',
        phase: 3,
        roles: ['systemAdmin']
      }
    ]
  }
];

export const navItems: NavItem[] = navGroups.flatMap((g) => g.items);

/** Finds the nav item that owns a pathname (longest-prefix match). */
export function findNavItem(pathname: string): NavItem | undefined {
  if (pathname === '/') return navItems.find((i) => i.id === 'dashboard');
  let best: NavItem | undefined;
  for (const item of navItems) {
    if (item.to === '/') continue;
    if (pathname === item.to || pathname.startsWith(`${item.to}/`)) {
      if (!best || item.to.length > best.to.length) best = item;
    }
  }
  return best;
}

export function findNavGroup(itemId: string): NavGroup | undefined {
  return navGroups.find((g) => g.items.some((i) => i.id === itemId));
}
