import type { L, SystemId } from '../types/domain';
import type { Supplier, Warehouse } from '../types/operations';
import { nextCode } from './settings';

const terms: L[] = [
  { en: '30 days net', ar: '30 يوماً صافي' },
  { en: '50% advance, 50% on delivery', ar: '50% مقدم و50% عند التسليم' },
  { en: '60 days net', ar: '60 يوماً صافي' },
  { en: 'Cash on delivery', ar: 'الدفع عند التسليم' },
  { en: '100% advance', ar: '100% مقدم' }
];

type Seed = [string, string, SystemId[], number, number, number, Supplier['country'], string, string, string];

/**
 * Building-material suppliers and plant-hire companies, each with the trades it supplies (its categories). Fictional
 * companies; a supplier's own brand (Dunestone blocks, Sandcrest ready-mix…) is the one on the catalog items it makes.
 * The ids follow the order: sup-17 and sup-18 are the plant-hire companies the Site module rents equipment from.
 */
const seeds: Seed[] = [
  [
    'Cedarline Timber & Formwork Trading LLC',
    'سيدارلاين لتجارة الأخشاب والشدات ذ.م.م',
    ['concrete', 'joinery'],
    4.6,
    7,
    0,
    'AE',
    'Amr Selim',
    'عمرو سليم',
    'cedarline-timber'
  ],
  [
    'Ironvale Steel & Cable Trading LLC',
    'آيرونفيل لتجارة الحديد والكابلات ذ.م.م',
    ['concrete', 'electrical'],
    4.3,
    12,
    1,
    'AE',
    'Faris Hamdan',
    'فارس حمدان',
    'ironvale-steel'
  ],
  [
    'Sandcrest Ready Mix LLC',
    'ساندكرست للخرسانة الجاهزة ذ.م.م',
    ['concrete'],
    4.7,
    18,
    2,
    'AE',
    'Lina Haddad',
    'لينا حداد',
    'sandcrest-readymix'
  ],
  [
    'Polarline Air Conditioning Trading',
    'بولارلاين لتجارة أجهزة التكييف',
    ['hvac'],
    4.8,
    21,
    2,
    'AE',
    'Omar Sabry',
    'عمر صبري',
    'polarline-ac'
  ],
  [
    'Coolbreeze HVAC Supplies',
    'كول بريز لتوريد معدات التكييف',
    ['hvac'],
    4.1,
    10,
    1,
    'AE',
    'Rami Khoury',
    'رامي خوري',
    'coolbreeze-hvac'
  ],
  [
    'Airflow Duct & Ventilation LLC',
    'إيرفلو لمجاري الهواء والتهوية ذ.م.م',
    ['hvac'],
    4.4,
    16,
    0,
    'AE',
    'Sultan Al-Ghamdi',
    'سلطان الغامدي',
    'airflow-ducts'
  ],
  [
    'Chromacoat Paints Trading',
    'كروماكوت لتجارة الدهانات',
    ['finishes', 'waterproofing'],
    4.5,
    9,
    0,
    'AE',
    'Mona Adel',
    'منى عادل',
    'chromacoat'
  ],
  [
    'Ceilex Ceilings & Ductwork Supplies',
    'سيليكس لتوريد الأسقف المعلقة ومجاري الهواء',
    ['finishes', 'hvac'],
    4.2,
    14,
    1,
    'AE',
    'Majed Al-Shammari',
    'ماجد الشمري',
    'ceilex'
  ],
  [
    'Tessera Tiles & Sanitaryware LLC',
    'تيسيرا للبلاط والأدوات الصحية ذ.م.م',
    ['finishes', 'plumbing'],
    4.3,
    8,
    3,
    'AE',
    'Yasmin Kamal',
    'ياسمين كمال',
    'tessera-tiles'
  ],
  [
    'Dunestone Block Factory LLC',
    'مصنع ديونستون للبلوك ذ.م.م',
    ['masonry', 'external', 'roads'],
    4.7,
    20,
    4,
    'AE',
    'Tarek Nassar',
    'طارق نصار',
    'dunestone-blocks'
  ],
  [
    'Isarwerk Baustoffe GmbH',
    'إيزارفيرك لمواد البناء (ألمانيا)',
    ['masonry', 'plumbing', 'fireSafety', 'waterproofing'],
    4.6,
    25,
    1,
    'DE',
    'Klaus Weber',
    'كلاوس فيبر',
    'isarwerk'
  ],
  [
    'Pipeworks MEP Supplies LLC',
    'بايبووركس لتوريد مواد الأعمال الكهروميكانيكية ذ.م.م',
    ['plumbing'],
    4.8,
    30,
    4,
    'AE',
    'Nadia Farah',
    'نادية فرح',
    'pipeworks-mep'
  ],
  [
    'Voltara Electrical Wholesale LLC',
    'فولتارا لتجارة المواد الكهربائية بالجملة ذ.م.م',
    ['electrical'],
    4.5,
    15,
    0,
    'AE',
    'Bader Al-Mutairi',
    'بدر المطيري',
    'voltara'
  ],
  [
    'Amperline Cables & Switchgear',
    'أمبيرلاين للكابلات ولوحات التوزيع',
    ['electrical'],
    3.9,
    6,
    3,
    'AE',
    'Hany Lotfy',
    'هاني لطفي',
    'amperline'
  ],
  [
    'Fensterwerk Aluminium Systeme GmbH',
    'فنسترفيرك لأنظمة الألمنيوم (ألمانيا)',
    ['joinery'],
    4.4,
    22,
    2,
    'DE',
    'Sara Galal',
    'سارة جلال',
    'fensterwerk'
  ],
  [
    'Palmgrove Landscaping Supplies',
    'بالم جروف لمستلزمات تنسيق الحدائق',
    ['external', 'earthworks'],
    4.2,
    13,
    1,
    'AE',
    'Wael Ashraf',
    'وائل أشرف',
    'palmgrove'
  ],
  // Plant and equipment hire: the Site module's rented cranes, compressors, generators and scaffolding come from these two.
  [
    'Hoistline Crane & Plant Hire LLC',
    'هويست لاين لتأجير الرافعات والمعدات ذ.م.م',
    ['earthworks', 'concrete'],
    4.4,
    2,
    0,
    'AE',
    'Hassan Al-Mansoori',
    'حسن المنصوري',
    'hoistline-plant-hire'
  ],
  [
    'Dunetrack Equipment Rental LLC',
    'ديون تراك لتأجير المعدات ذ.م.م',
    ['earthworks', 'roads'],
    4.1,
    1,
    0,
    'AE',
    'Ravi Menon',
    'رافي مينون',
    'dunetrack-rental'
  ],
  [
    'Foshan Lianyu Building Materials Co.',
    'فوشان ليانيو لمواد البناء (الصين)',
    ['finishes', 'concrete', 'joinery'],
    3.6,
    35,
    4,
    'CN',
    'Li Wei',
    'لي وي',
    'foshan-lianyu'
  ],
  [
    'Flamestop Fire & Safety Equipment LLC',
    'فليمستوب لمعدات الحريق والسلامة ذ.م.م',
    ['fireSafety', 'electrical'],
    4.5,
    28,
    2,
    'AE',
    'Sami Al-Zahrani',
    'سامي الزهراني',
    'flamestop'
  ]
];

export const suppliers: Supplier[] = seeds.map(
  ([en, ar, categories, rating, leadDays, term, country, cEn, cAr, slug], i) => ({
    id: `sup-${i + 1}`,
    code: nextCode('supplier'),
    name: { en, ar },
    categories,
    rating,
    leadDays,
    paymentTerms: terms[term],
    warrantyMonths: [12, 24, 36][i % 3],
    contact: { en: cEn, ar: cAr },
    phone: `${country === 'AE' ? '+971 4' : country === 'CN' ? '+86 755' : '+49 30'} ${200 + i * 7} ${1100 + i * 13}`,
    email: `sales@${slug}.example.com`,
    country,
    // Demo: the German suppliers invoice in euros, the Chinese one in US dollars.
    currency: country === 'DE' ? 'EUR' : country === 'CN' ? 'USD' : 'AED',
    status: slug === 'foshan-lianyu' ? 'inactive' : 'active'
  })
);

export const supplierById = Object.fromEntries(suppliers.map((s) => [s.id, s])) as Record<string, Supplier>;

export const warehouses: Warehouse[] = [
  {
    id: 'wh-dubai',
    name: { en: 'Dubai – Jebel Ali', ar: 'دبي – جبل علي' },
    manager: 'emp-14',
    cities: ['dubai'],
    isDefault: true
  },
  {
    id: 'wh-abudhabi',
    name: { en: 'Abu Dhabi – Mussafah', ar: 'أبوظبي – المصفح' },
    manager: 'emp-14',
    cities: ['abuDhabi', 'alAin']
  },
  {
    id: 'wh-sharjah',
    name: { en: 'Sharjah – Industrial Area', ar: 'الشارقة – المنطقة الصناعية' },
    manager: 'emp-14',
    cities: ['sharjah', 'ajman', 'ummAlQuwain', 'rasAlKhaimah', 'fujairah']
  }
];
