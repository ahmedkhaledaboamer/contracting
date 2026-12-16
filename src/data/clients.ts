import type { Client, ClientStatus, ClientType, Contact, L, SystemId } from '../types/domain';
import { cityById } from '../config/cities';
import { campaigns } from './campaigns';
import { between, rand } from './seed';
import { nextCode } from './settings';
import { daysAgo } from '../lib/dates';

type Seed = [string, string, ClientType, string, ClientStatus, string];

/* name (en, ar), type, city, status, owning sales engineer */
const seeds: Seed[] = [
  ['Golden Sands Developments', 'الرمال الذهبية للتطوير العقاري', 'developer', 'dubai', 'vip', 'emp-7'],
  ['Downtown Grand Hotel', 'فندق داون تاون جراند', 'hotel', 'dubai', 'vip', 'emp-4'],
  ['Dr. Ahmed Zaki Villa', 'فيلا د. أحمد زكي', 'individual', 'dubai', 'active', 'emp-4'],
  ['Al Maryah Towers', 'أبراج المارية', 'company', 'abuDhabi', 'vip', 'emp-6'],
  ['Creekside Vista Developments', 'كريك سايد فيستا للتطوير العقاري', 'developer', 'dubai', 'vip', 'emp-4'],
  ['Mrs. Laila Fahmy Residence', 'مسكن السيدة ليلى فهمي', 'individual', 'rasAlKhaimah', 'active', 'emp-4'],
  ['Creek Pearl Hotel', 'فندق لؤلؤة الخور', 'hotel', 'dubai', 'active', 'emp-5'],
  ['Arjan Heights Development', 'أرجان هايتس للتطوير', 'developer', 'dubai', 'active', 'emp-7'],
  ['Al Majaz Waterfront Hotel', 'فندق واجهة المجاز', 'hotel', 'sharjah', 'active', 'emp-4'],
  ['Eng. Sherif Hamdy Villa', 'فيلا م. شريف حمدي', 'individual', 'sharjah', 'prospect', 'emp-5'],
  ['Wellspring Medical Centre', 'مركز الينبوع الطبي', 'company', 'abuDhabi', 'active', 'emp-6'],
  ['Ajman Waterfront Developments', 'واجهة عجمان المائية للتطوير', 'developer', 'ajman', 'active', 'emp-5'],
  ['Crescent Trading Group Offices', 'مكاتب مجموعة الهلال التجارية', 'company', 'dubai', 'active', 'emp-8'],
  ['Sheikh Faisal Al-Dosari Palace', 'قصر الشيخ فيصل الدوسري', 'individual', 'alAin', 'vip', 'emp-6'],
  ['Fujairah Beach Resort', 'منتجع شاطئ الفجيرة', 'hotel', 'fujairah', 'active', 'emp-4'],
  ['Skyline Facilities Management LLC', 'سكاي لاين لإدارة المرافق ذ.م.م', 'company', 'dubai', 'active', 'emp-4'],
  ['Oasis Park Developments', 'واحة بارك للتطوير العقاري', 'developer', 'dubai', 'prospect', 'emp-4'],
  ['Dr. Mona El-Sharkawy Clinic', 'عيادة د. منى الشرقاوي', 'company', 'sharjah', 'active', 'emp-4'],
  ['Al Ain Hills Villas', 'فلل تلال العين', 'developer', 'alAin', 'prospect', 'emp-6'],
  ['Coral Bay Resort', 'منتجع خليج المرجان', 'hotel', 'rasAlKhaimah', 'active', 'emp-7'],
  ['Mr. Hesham Wahba Penthouse', 'بنتهاوس أ. هشام وهبة', 'individual', 'dubai', 'active', 'emp-4'],
  ['Emirates Science University', 'جامعة الإمارات للعلوم', 'company', 'sharjah', 'active', 'emp-7'],
  ['Al Ain Oasis Hotel', 'فندق واحة العين', 'hotel', 'alAin', 'active', 'emp-6'],
  ['Sharjah Lagoon Developments', 'لاجون الشارقة للتطوير العقاري', 'developer', 'sharjah', 'active', 'emp-7'],
  ['Umm Al Quwain Business Park', 'مجمع أم القيوين للأعمال', 'company', 'ummAlQuwain', 'prospect', 'emp-8'],
  ['Eng. Nadia Rizk Villa', 'فيلا م. نادية رزق', 'individual', 'dubai', 'active', 'emp-5'],
  ['Hills View Villas Development', 'هيلز فيو لتطوير الفلل', 'developer', 'dubai', 'active', 'emp-5'],
  ['Emirates Gulf Bank Branches', 'فروع بنك الخليج الإماراتي', 'company', 'dubai', 'vip', 'emp-4'],
  ['Mr. Saleh Al-Ghamdi Villa', 'فيلا أ. صالح الغامدي', 'individual', 'abuDhabi', 'active', 'emp-6'],
  ['Ajman Beach Resort', 'منتجع شاطئ عجمان', 'hotel', 'ajman', 'inactive', 'emp-7'],
  ['South Gardens Development', 'ساوث جاردنز للتطوير العقاري', 'developer', 'dubai', 'active', 'emp-5'],
  ['Abu Dhabi Medical Tower', 'برج أبوظبي الطبي', 'company', 'abuDhabi', 'active', 'emp-6'],
  ['Mrs. Rana Abdelaziz Villa', 'فيلا السيدة رنا عبدالعزيز', 'individual', 'ajman', 'prospect', 'emp-5'],
  ['Creek Plaza Hotel', 'فندق كريك بلازا', 'hotel', 'dubai', 'vip', 'emp-4'],
  ['Abu Dhabi Corniche Residences', 'مساكن كورنيش أبوظبي', 'developer', 'abuDhabi', 'active', 'emp-5'],
  ['Al Qasimia Industries HQ', 'المقر الرئيسي للقاسمية للصناعات', 'company', 'sharjah', 'active', 'emp-7'],
  ['Dr. Tamer Lotfy Villa', 'فيلا د. تامر لطفي', 'individual', 'fujairah', 'active', 'emp-5'],
  ['Al Reem Front Offices', 'مكاتب واجهة الريم', 'company', 'abuDhabi', 'active', 'emp-6'],
  ['Mina Bay Resort', 'منتجع خليج الميناء', 'hotel', 'rasAlKhaimah', 'active', 'emp-5'],
  ['Mr. Adel Barakat Duplex', 'دوبلكس أ. عادل بركات', 'individual', 'ummAlQuwain', 'inactive', 'emp-5']
];

const contactNames: L[] = [
  { en: 'Ahmed Fathy', ar: 'أحمد فتحي' },
  { en: 'Mona Adel', ar: 'منى عادل' },
  { en: 'Sami Al-Zahrani', ar: 'سامي الزهراني' },
  { en: 'Hany Lotfy', ar: 'هاني لطفي' },
  { en: 'Yasmin Kamal', ar: 'ياسمين كمال' },
  { en: 'Majed Al-Shammari', ar: 'ماجد الشمري' },
  { en: 'Amr Selim', ar: 'عمرو سليم' },
  { en: 'Noha Ezzat', ar: 'نهى عزت' },
  { en: 'Bader Al-Mutairi', ar: 'بدر المطيري' },
  { en: 'Sara Galal', ar: 'سارة جلال' },
  { en: 'Wael Ashraf', ar: 'وائل أشرف' }
];

const contactRoles: L[] = [
  { en: 'Owner', ar: 'المالك' },
  { en: 'Project Director', ar: 'مدير المشروع' },
  { en: 'Procurement Manager', ar: 'مدير المشتريات' },
  { en: 'Facility Manager', ar: 'مدير المنشأة' },
  { en: 'Consultant Engineer', ar: 'المهندس الاستشاري' },
  { en: 'Development Manager', ar: 'مدير التطوير' }
];

/** Lifetime value range per client type, in AED millions. */
const scale: Record<ClientType, [number, number]> = {
  individual: [0.045, 0.26],
  company: [0.15, 1.04],
  developer: [0.67, 3.56],
  hotel: [0.3, 2.07]
};
/** The trades a client has bought or asked about are picked from this rotation; hotels always need fire safety. */
const allSystems: SystemId[] = [
  'masonry',
  'concrete',
  'electrical',
  'joinery',
  'finishes',
  'hvac',
  'plumbing',
  'fireSafety',
  'external'
];

function slug(s: string): string {
  return s
    .toLowerCase()
    .replace(/^(dr|eng|mr|mrs)\.\s*/, '')
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 14);
}

export const clients: Client[] = seeds.map(([en, ar, type, cityId, status, ownerId], i) => {
  const country = cityById[cityId].country;
  const [min, max] = scale[type];
  const ltv = (min + rand(i * 7 + 1) * (max - min)) * 1e6;
  const lifetimeValue = status === 'prospect' ? 0 : Math.round(ltv / 1000) * 1000;
  const outstanding = Math.round((lifetimeValue * (0.04 + rand(i * 3 + 2) * 0.22)) / 1000) * 1000;
  const start = Math.floor(rand(i * 11) * allSystems.length);
  const count = 2 + Math.floor(rand(i * 5 + 3) * 3);
  const systemSet = new Set<SystemId>(type === 'hotel' ? ['fireSafety'] : []);
  for (let k = 0; k < count; k++) systemSet.add(allSystems[(start + k * 2) % allSystems.length]);
  const domain = type === 'individual' ? 'gmail.com' : `${slug(en)}.ae`;
  const contacts: Contact[] = [0, 1].map((k) => {
    const n = contactNames[(i * 2 + k) % contactNames.length];
    return {
      name: n,
      role: type === 'individual' && k === 0 ? contactRoles[0] : contactRoles[(i + k * 3) % contactRoles.length],
      phone: `+971 5${[0, 2, 4, 5, 6, 8][(i + k) % 6]} ${between(i * 13 + k, 100, 999)} ${between(i * 17 + k, 1000, 9999)}`,
      email: `${n.en.split(' ')[0].toLowerCase()}@${domain}`
    };
  });
  return {
    id: `cl-${i + 1}`,
    code: nextCode('customer'),
    name: { en, ar },
    type,
    status,
    cityId,
    country,
    currency: 'AED',
    ownerId,
    contacts,
    systems: Array.from(systemSet),
    lifetimeValue,
    outstanding: status === 'prospect' ? 0 : outstanding,
    since: daysAgo(between(i * 19, 60, 1400)),
    lastActivity: daysAgo(between(i * 23, 0, 40)),
    campaignId: campaigns[i % campaigns.length].id,
    vat: 5
  };
});

export const clientById = Object.fromEntries(clients.map((c) => [c.id, c])) as Record<string, Client>;
