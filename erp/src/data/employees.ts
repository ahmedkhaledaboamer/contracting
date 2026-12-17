import type { Employee } from '../types/domain';
import { nextCode } from './settings';

const staff: Omit<Employee, 'code'>[] = [
  {
    id: 'emp-1',
    name: { en: 'Karim El-Sayed', ar: 'كريم السيد' },
    title: { en: 'Chief Executive Officer', ar: 'الرئيس التنفيذي' },
    dept: 'management',
    email: 'karim@apexaora.ae',
    phone: '+971 55 214 5501',
    branch: 'dubai'
  },
  {
    id: 'emp-2',
    name: { en: 'Hala Mansour', ar: 'هالة منصور' },
    title: { en: 'General Manager', ar: 'المدير العام' },
    dept: 'management',
    email: 'hala@apexaora.ae',
    phone: '+971 56 214 5502',
    branch: 'dubai'
  },
  {
    id: 'emp-3',
    name: { en: 'Tarek Fawzy', ar: 'طارق فوزي' },
    title: { en: 'Sales Manager', ar: 'مدير المبيعات' },
    dept: 'sales',
    email: 'tarek@apexaora.ae',
    phone: '+971 58 330 1203',
    branch: 'dubai',
    monthlyTarget: 111_000,
    achieved: 127_000
  },
  {
    id: 'emp-4',
    name: { en: 'Youssef Adel', ar: 'يوسف عادل' },
    title: { en: 'Senior Sales Engineer', ar: 'مهندس مبيعات أول' },
    dept: 'sales',
    email: 'youssef@apexaora.ae',
    phone: '+971 50 448 9012',
    branch: 'dubai',
    monthlyTarget: 222_000,
    achieved: 253_000
  },
  {
    id: 'emp-5',
    name: { en: 'Mariam Khaled', ar: 'مريم خالد' },
    title: { en: 'Sales Engineer', ar: 'مهندسة مبيعات' },
    dept: 'sales',
    email: 'mariam@apexaora.ae',
    phone: '+971 54 771 2290',
    branch: 'dubai',
    monthlyTarget: 207_000,
    achieved: 186_000
  },
  {
    id: 'emp-6',
    name: { en: 'Abdullah Al-Qahtani', ar: 'عبدالله القحطاني' },
    title: { en: 'Sales Engineer – Abu Dhabi', ar: 'مهندس مبيعات – أبوظبي' },
    dept: 'sales',
    email: 'abdullah@apexaora.ae',
    phone: '+971 54 410 7788',
    branch: 'abuDhabi',
    monthlyTarget: 259_000,
    achieved: 293_000
  },
  {
    id: 'emp-7',
    name: { en: 'Nour Hassan', ar: 'نور حسن' },
    title: { en: 'Sales Engineer', ar: 'مهندسة مبيعات' },
    dept: 'sales',
    email: 'nour@apexaora.ae',
    phone: '+971 50 553 1180',
    branch: 'dubai',
    monthlyTarget: 163_000,
    achieved: 121_000
  },
  {
    id: 'emp-8',
    name: { en: 'Faisal Al-Harbi', ar: 'فيصل الحربي' },
    title: { en: 'Sales Engineer', ar: 'مهندس مبيعات' },
    dept: 'sales',
    email: 'faisal@apexaora.ae',
    phone: '+971 50 228 4410',
    branch: 'dubai',
    monthlyTarget: 237_000,
    achieved: 213_000
  },
  {
    id: 'emp-9',
    name: { en: 'Salma Ragab', ar: 'سلمى رجب' },
    title: { en: 'Marketing Manager', ar: 'مديرة التسويق' },
    dept: 'marketing',
    email: 'salma@apexaora.ae',
    phone: '+971 58 902 3341',
    branch: 'dubai'
  },
  {
    id: 'emp-10',
    name: { en: 'Omar Nabil', ar: 'عمر نبيل' },
    title: { en: 'Estimation Engineer', ar: 'مهندس الدراسات والتسعير' },
    dept: 'presales',
    email: 'omar@apexaora.ae',
    phone: '+971 54 204 6650',
    branch: 'dubai'
  },
  {
    id: 'emp-11',
    name: { en: 'Ahmed Shawky', ar: 'أحمد شوقي' },
    title: { en: 'Technical Manager', ar: 'المدير الفني' },
    dept: 'technical',
    email: 'ahmed.s@apexaora.ae',
    phone: '+971 55 880 4471',
    branch: 'dubai'
  },
  {
    id: 'emp-12',
    name: { en: 'Mostafa Ibrahim', ar: 'مصطفى إبراهيم' },
    title: { en: 'Project Manager', ar: 'مدير المشاريع' },
    dept: 'projects',
    email: 'mostafa@apexaora.ae',
    phone: '+971 58 317 2209',
    branch: 'dubai'
  },
  {
    id: 'emp-13',
    name: { en: 'Rania Samir', ar: 'رانيا سمير' },
    title: { en: 'Senior Accountant', ar: 'محاسبة أولى' },
    dept: 'finance',
    email: 'rania@apexaora.ae',
    phone: '+971 56 662 9034',
    branch: 'dubai'
  },
  {
    id: 'emp-14',
    name: { en: 'Khaled Al-Otaibi', ar: 'خالد العتيبي' },
    title: { en: 'Procurement Officer', ar: 'مسؤول المشتريات' },
    dept: 'procurement',
    email: 'khaled@apexaora.ae',
    phone: '+971 50 902 1174',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-15',
    name: { en: 'Dina Farouk', ar: 'دينا فاروق' },
    title: { en: 'HR Manager', ar: 'مديرة الموارد البشرية' },
    dept: 'hr',
    email: 'dina@apexaora.ae',
    phone: '+971 52 774 5523',
    branch: 'dubai'
  },
  {
    id: 'emp-16',
    name: { en: 'Mahmoud Saad', ar: 'محمود سعد' },
    title: { en: 'MEP Maintenance Engineer', ar: 'مهندس صيانة كهروميكانيكية' },
    dept: 'maintenance',
    email: 'mahmoud@apexaora.ae',
    phone: '+971 52 448 3307',
    branch: 'dubai'
  },
  {
    id: 'emp-17',
    name: { en: 'Hassan Gamal', ar: 'حسن جمال' },
    title: { en: 'Site Supervisor – Civil', ar: 'مشرف موقع – أعمال مدنية' },
    dept: 'technical',
    email: 'hassan@apexaora.ae',
    phone: '+971 54 229 8812',
    branch: 'dubai'
  },
  {
    id: 'emp-18',
    name: { en: 'Reem Al-Shehri', ar: 'ريم الشهري' },
    title: { en: 'Senior Quantity Surveyor – Abu Dhabi', ar: 'مهندسة كميات أولى – أبوظبي' },
    dept: 'presales',
    email: 'reem@apexaora.ae',
    phone: '+971 54 337 6620',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-19',
    name: { en: 'Ibrahim Zaki', ar: 'إبراهيم زكي' },
    title: { en: 'Site Engineer – Civil', ar: 'مهندس موقع – مدني' },
    dept: 'technical',
    email: 'ibrahim@apexaora.ae',
    phone: '+971 54 550 1200',
    branch: 'dubai'
  },
  {
    id: 'emp-20',
    name: { en: 'Nada Sherif', ar: 'ندى شريف' },
    title: { en: 'Site Engineer – MEP', ar: 'مهندسة موقع – كهروميكانيك' },
    dept: 'technical',
    email: 'nada@apexaora.ae',
    phone: '+971 55 551 1231',
    branch: 'dubai'
  },
  {
    id: 'emp-21',
    name: { en: 'Turki Al-Anazi', ar: 'تركي العنزي' },
    title: { en: 'Site Engineer – Abu Dhabi', ar: 'مهندس موقع – أبوظبي' },
    dept: 'technical',
    email: 'turki@apexaora.ae',
    phone: '+971 56 552 1262',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-22',
    name: { en: 'Ali Mostafa', ar: 'علي مصطفى' },
    title: { en: 'Site Supervisor – MEP', ar: 'مشرف موقع – أعمال كهروميكانيكية' },
    dept: 'technical',
    email: 'ali@apexaora.ae',
    phone: '+971 58 553 1293',
    branch: 'dubai'
  },
  {
    id: 'emp-23',
    name: { en: 'Saad Al-Dossary', ar: 'سعد الدوسري' },
    title: { en: 'Site Supervisor – Abu Dhabi', ar: 'مشرف موقع – أبوظبي' },
    dept: 'technical',
    email: 'saad@apexaora.ae',
    phone: '+971 50 554 1324',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-24',
    name: { en: 'Mina Nabil', ar: 'مينا نبيل' },
    title: { en: 'Foreman – Civil Works', ar: 'ملاحظ أعمال مدنية' },
    dept: 'technical',
    email: 'mina@apexaora.ae',
    phone: '+971 52 555 1355',
    branch: 'dubai'
  },
  {
    id: 'emp-25',
    name: { en: 'Karim Hosny', ar: 'كريم حسني' },
    title: { en: 'Foreman – MEP', ar: 'ملاحظ أعمال كهروميكانيكية' },
    dept: 'technical',
    email: 'karimh@apexaora.ae',
    phone: '+971 54 556 1386',
    branch: 'dubai'
  },
  {
    id: 'emp-26',
    name: { en: 'Walid Fathy', ar: 'وليد فتحي' },
    title: { en: 'Foreman – Blockwork & Plaster', ar: 'ملاحظ مباني ولياسة' },
    dept: 'technical',
    email: 'walid@apexaora.ae',
    phone: '+971 55 557 1417',
    branch: 'dubai'
  },
  {
    id: 'emp-27',
    name: { en: 'Sayed Ragab', ar: 'سيد رجب' },
    title: { en: 'Foreman – Finishes', ar: 'ملاحظ تشطيبات' },
    dept: 'technical',
    email: 'sayed@apexaora.ae',
    phone: '+971 56 558 1448',
    branch: 'dubai'
  },
  {
    id: 'emp-28',
    name: { en: 'Hossam Tawfik', ar: 'حسام توفيق' },
    title: { en: 'MEP Engineer', ar: 'مهندس أعمال كهروميكانيكية' },
    dept: 'technical',
    email: 'hossam@apexaora.ae',
    phone: '+971 58 559 1479',
    branch: 'dubai'
  },
  {
    id: 'emp-29',
    name: { en: 'Layla Mahmoud', ar: 'ليلى محمود' },
    title: { en: 'Electrical Engineer', ar: 'مهندسة كهرباء' },
    dept: 'technical',
    email: 'layla@apexaora.ae',
    phone: '+971 50 510 1510',
    branch: 'dubai'
  },
  {
    id: 'emp-30',
    name: { en: 'Adham Salah', ar: 'أدهم صلاح' },
    title: { en: 'Testing & Commissioning Engineer', ar: 'مهندس اختبار وتشغيل' },
    dept: 'technical',
    email: 'adham@apexaora.ae',
    phone: '+971 52 511 1541',
    branch: 'dubai'
  },
  {
    id: 'emp-31',
    name: { en: 'Rana Yehia', ar: 'رنا يحيى' },
    title: { en: 'Testing & Commissioning Engineer', ar: 'مهندسة اختبار وتشغيل' },
    dept: 'technical',
    email: 'rana@apexaora.ae',
    phone: '+971 54 512 1572',
    branch: 'dubai'
  },
  {
    id: 'emp-32',
    name: { en: 'Tamer Lotfy', ar: 'تامر لطفي' },
    title: { en: 'QA/QC Engineer', ar: 'مهندس ضبط وتأكيد الجودة' },
    dept: 'technical',
    email: 'tamer@apexaora.ae',
    phone: '+971 55 513 1603',
    branch: 'dubai'
  },
  {
    id: 'emp-33',
    name: { en: 'Heba Anwar', ar: 'هبة أنور' },
    title: { en: 'Document Controller', ar: 'مراقبة الوثائق الفنية' },
    dept: 'technical',
    email: 'heba@apexaora.ae',
    phone: '+971 56 514 1634',
    branch: 'dubai'
  },
  {
    id: 'emp-34',
    name: { en: 'Eman Salah', ar: 'إيمان صلاح' },
    title: { en: 'Accountant', ar: 'محاسبة' },
    dept: 'finance',
    email: 'eman@apexaora.ae',
    phone: '+971 50 660 1300',
    branch: 'dubai'
  },
  {
    id: 'emp-35',
    name: { en: 'Fahad Al-Rashid', ar: 'فهد الراشد' },
    title: { en: 'Accountant – Abu Dhabi', ar: 'محاسب – أبوظبي' },
    dept: 'finance',
    email: 'fahad@apexaora.ae',
    phone: '+971 58 661 1329',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-36',
    name: { en: 'Maha Fekry', ar: 'مها فكري' },
    title: { en: 'HR Specialist', ar: 'أخصائية موارد بشرية' },
    dept: 'hr',
    email: 'maha@apexaora.ae',
    phone: '+971 56 662 1358',
    branch: 'dubai'
  },
  {
    id: 'emp-37',
    name: { en: 'Ramy Sobhy', ar: 'رامي صبحي' },
    title: { en: 'Payroll Officer', ar: 'مسؤول رواتب' },
    dept: 'hr',
    email: 'ramy@apexaora.ae',
    phone: '+971 55 663 1387',
    branch: 'dubai'
  },
  {
    id: 'emp-38',
    name: { en: 'Sherif Atta', ar: 'شريف عطا' },
    title: { en: 'Maintenance Engineer', ar: 'مهندس صيانة' },
    dept: 'maintenance',
    email: 'sherif@apexaora.ae',
    phone: '+971 54 664 1416',
    branch: 'dubai'
  },
  {
    id: 'emp-39',
    name: { en: 'Naif Al-Subaie', ar: 'نايف السبيعي' },
    title: { en: 'Maintenance Engineer – Abu Dhabi', ar: 'مهندس صيانة – أبوظبي' },
    dept: 'maintenance',
    email: 'naif@apexaora.ae',
    phone: '+971 52 665 1445',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-40',
    name: { en: 'Ayman Rashed', ar: 'أيمن راشد' },
    title: { en: 'Maintenance Technician – Civil', ar: 'فني صيانة – أعمال مدنية' },
    dept: 'maintenance',
    email: 'ayman@apexaora.ae',
    phone: '+971 50 666 1474',
    branch: 'dubai'
  },
  {
    id: 'emp-41',
    name: { en: 'Omar Al-Marri', ar: 'عمر المري' },
    title: { en: 'Maintenance Technician – Plumbing & AC', ar: 'فني صيانة – سباكة وتكييف' },
    dept: 'maintenance',
    email: 'omarm@apexaora.ae',
    phone: '+971 58 667 1503',
    branch: 'dubai'
  },
  {
    id: 'emp-42',
    name: { en: 'Nermin Wahid', ar: 'نرمين وحيد' },
    title: { en: 'Graphic Designer', ar: 'مصممة جرافيك' },
    dept: 'marketing',
    email: 'nermin@apexaora.ae',
    phone: '+971 56 668 1532',
    branch: 'dubai'
  },
  {
    id: 'emp-43',
    name: { en: 'Hazem Nour', ar: 'حازم نور' },
    title: { en: 'Storekeeper', ar: 'أمين مخزن' },
    dept: 'procurement',
    email: 'hazem@apexaora.ae',
    phone: '+971 55 669 1561',
    branch: 'dubai'
  },
  {
    id: 'emp-44',
    name: { en: 'Sultan Al-Otaibi', ar: 'سلطان العتيبي' },
    title: { en: 'Storekeeper – Abu Dhabi', ar: 'أمين مخزن – أبوظبي' },
    dept: 'procurement',
    email: 'sultan@apexaora.ae',
    phone: '+971 54 610 1590',
    branch: 'abuDhabi'
  },
  {
    id: 'emp-45',
    name: { en: 'Mona Adel', ar: 'منى عادل' },
    title: { en: 'System Administrator', ar: 'مسؤولة النظام' },
    dept: 'management',
    email: 'mona.admin@apexaora.ae',
    phone: '+971 55 700 0045',
    branch: 'dubai'
  },
  {
    id: 'emp-46',
    name: { en: 'Sherif Kamal', ar: 'شريف كمال' },
    title: { en: 'Procurement Manager', ar: 'مدير المشتريات' },
    dept: 'procurement',
    email: 'sherif.kamal@apexaora.ae',
    phone: '+971 56 700 0046',
    branch: 'dubai'
  },
  {
    id: 'emp-47',
    name: { en: 'Amr Hegazy', ar: 'عمرو حجازي' },
    title: { en: 'Maintenance Manager', ar: 'مدير الصيانة' },
    dept: 'maintenance',
    email: 'amr@apexaora.ae',
    phone: '+971 58 700 0047',
    branch: 'dubai'
  },
  {
    id: 'emp-48',
    name: { en: 'Noura Saeed', ar: 'نورة سعيد' },
    title: { en: 'Customer Service Agent', ar: 'موظفة خدمة العملاء' },
    dept: 'maintenance',
    email: 'noura@apexaora.ae',
    phone: '+971 50 700 0048',
    branch: 'dubai'
  }
];

/** Employee codes run in hiring order (emp-24 is EMP-024), with one swap for the proposal's HR example below. */
export const employees: Employee[] = staff.map((e) => ({ ...e, code: nextCode('employee') }));

// The proposal's HR example is EMP-014 in Site Execution: Karim Hosny, the MEP foreman on the case study villa job
// PRJ-2026-001, carries that number, and the Procurement Officer takes his.
{
  const tech = employees.find((e) => e.id === 'emp-25');
  const proc = employees.find((e) => e.id === 'emp-14');
  if (tech && proc) [tech.code, proc.code] = [proc.code, tech.code];
}

export const employeeById = Object.fromEntries(employees.map((e) => [e.id, e])) as Record<string, Employee>;

export const salesEngineers = employees.filter((e) => e.dept === 'sales');

/**
 * ROL-02: identities from outside the company that sign in (the demo external auditor, permissions.ts). Not staff:
 * never on the staff list, in payroll or in the org chart (backend: contract/employees.json `external`).
 */
export const externalPeople: Employee[] = [
  {
    id: 'ext-1',
    code: 'EXT-001',
    name: { en: 'Sam Auditor', ar: 'سام المدقق' },
    title: { en: 'External Auditor', ar: 'مدقق خارجي' },
    dept: 'finance',
    email: 'auditor@example.com',
    phone: '+971 50 700 0901',
    branch: 'dubai'
  }
];
