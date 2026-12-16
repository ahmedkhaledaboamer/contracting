import type { L, SystemId } from '../types/domain';
import type { InventoryItem, WarehouseId } from '../types/operations';
import { catalog } from './catalog';
import { between } from './seed';
import { daysAgo } from '../lib/dates';

interface Seed {
  system: SystemId;
  name: L;
  brand: string;
  model: string;
  /** AED per stock unit. */
  unitCost: number;
  /** Installed equipment (pumps, AC units, boards, fire panels, water heaters) is tracked by serial number. */
  serialized?: boolean;
  /** The stock unit (Settings › Lists › Units); missing means pieces or packs as named. */
  unit?: string;
}

const s = (
  system: SystemId,
  en: string,
  ar: string,
  brand: string,
  model: string,
  unitCost: number,
  extra: Pick<Seed, 'serialized' | 'unit'> = {}
): Seed => ({ system, name: { en, ar }, brand, model, unitCost, ...extra });

const equipment = { serialized: true };
const box = { unit: 'box' };
const roll = { unit: 'roll' };
const set = { unit: 'set' };
const trip = { unit: 'trip' };

/**
 * Construction materials, consumables and MEP equipment held in the stores, listed in item-code order (SKU-10032
 * onwards). Real manufacturers' product lines; unit cost in AED.
 */
const seeds: Seed[] = [
  s(
    'concrete',
    'Film-faced shuttering plywood 18 mm (pack of 4)',
    'خشب أبلكاش للشدات مغلف بفيلم 18 مم (حزمة 4 ألواح)',
    'Formply',
    'FFP-18 1220×2440',
    305
  ),
  s(
    'waterproofing',
    'Waterproofing joint tape 120 mm (50 m roll)',
    'شريط عزل للفواصل والزوايا 120 مم (لفة 50 م)',
    'Mapei',
    'Mapeband 120',
    510,
    roll
  ),
  s('concrete', 'Concrete curing compound (20 L)', 'مركب معالجة الخرسانة (20 لتر)', 'Fosroc', 'Concure WB', 290),
  s('concrete', 'Superplasticiser admixture (25 kg)', 'ملدن فائق للخرسانة (25 كجم)', 'Sika', 'ViscoCrete SP-25', 535),
  s(
    'concrete',
    'Adjustable steel props 1.8–3.1 m (bundle of 20)',
    'دعامات حديدية قابلة للضبط 1.8–3.1 م (حزمة 20)',
    'Acrow',
    'Prop No. 2',
    2110
  ),
  s(
    'concrete',
    'Rebar couplers T25 (box of 50)',
    'وصلات ميكانيكية لحديد التسليح 25 مم (علبة 50)',
    'Dextra',
    'Bartec T25',
    1590,
    box
  ),
  s('waterproofing', 'Bitumen primer (20 L)', 'برايمر بيتوميني (20 لتر)', 'Index', 'Primer BP-20', 250),
  s(
    'masonry',
    'Block-wall ladder reinforcement 3 m (pack of 50)',
    'تسليح سلمي لجدران البلوك 3 م (حزمة 50)',
    'Bekaert',
    'Murfor RND/Z 150',
    465
  ),
  s(
    'waterproofing',
    'PVC waterstop 230 mm (15 m roll)',
    'حاجز مياه PVC للفواصل 230 مم (لفة 15 م)',
    'Sika',
    'Waterbar V-24',
    620,
    roll
  ),
  s(
    'concrete',
    'Expansion joint filler board 20 mm (pack of 10)',
    'ألواح حشو فواصل التمدد 20 مم (حزمة 10)',
    'Fosroc',
    'Hydrocell XL 20',
    380
  ),
  s(
    'concrete',
    'Welded steel mesh A252 (bundle of 10 sheets)',
    'شبك حديد ملحوم A252 (حزمة 10 ألواح)',
    'BRC',
    'A252 4.8 × 2.4 m',
    1840
  ),
  s(
    'concrete',
    'SRC cement 50 kg (pallet of 60 bags)',
    'إسمنت مقاوم للكبريتات 50 كجم (منصة 60 كيس)',
    'Al Ain Cement',
    'SRC 42.5N',
    1470
  ),
  s(
    'earthworks',
    'Graded road base (20 t load)',
    'طبقة أساس متدرجة (حمولة 20 طن)',
    'Wadi Sands',
    'RB-0/40',
    1440,
    trip
  ),
  s(
    'masonry',
    'Washed plastering sand (20 t load)',
    'رمل مغسول للياسة (حمولة 20 طن)',
    'Wadi Sands',
    'WS-0/5',
    1360,
    trip
  ),
  s('earthworks', 'Diesel dewatering pump 4-inch', 'مضخة نزح مياه ديزل 4 بوصة', 'Honda', 'WT40X', 6810, equipment),
  s(
    'earthworks',
    'Non-woven geotextile 200 g/m² (4 × 100 m roll)',
    'نسيج أرضي غير منسوج 200 جم/م² (لفة 4 × 100 م)',
    'Terram',
    'T1000',
    1390,
    roll
  ),
  s(
    'roads',
    'Thermoplastic road-marking material (40 × 25 kg)',
    'مادة تخطيط طرق حرارية (40 كيس × 25 كجم)',
    'Ennis-Flint',
    'TP-W white',
    5260
  ),
  s(
    'roads',
    'Ductile-iron manhole cover D400, 600 mm',
    'غطاء غرفة تفتيش حديد دكتايل D400 قطر 600 مم',
    'Saint-Gobain PAM',
    'D400-600',
    1820
  ),
  s(
    'roads',
    'Street-light pole 8 m with LED luminaire (set of 4)',
    'عمود إنارة شوارع 8 م مع كشاف LED (طقم 4)',
    'Valmont',
    'SL-8 100 W',
    12200,
    set
  ),
  s(
    'joinery',
    'Weatherproofing silicone sealant (box of 24)',
    'سيليكون عازل للواجهات (علبة 24 عبوة)',
    'Dow',
    'DOWSIL 791',
    600,
    box
  ),
  s(
    'finishes',
    'Gypsum board 12.5 mm (pallet of 60 sheets)',
    'ألواح جبس بورد 12.5 مم (منصة 60 لوح)',
    'Gyproc',
    'Standard 12.5 × 1200 × 2400',
    1470
  ),
  s(
    'electrical',
    '13 A twin switched socket (box of 20)',
    'بريزة مزدوجة 13 أمبير بمفتاح (علبة 20)',
    'MK Electric',
    'Logic Plus K2747',
    540,
    box
  ),
  s(
    'electrical',
    '10 A one-gang switch (box of 30)',
    'مفتاح إنارة فردي 10 أمبير (علبة 30)',
    'MK Electric',
    'Logic Plus K4871',
    450,
    box
  ),
  s(
    'electrical',
    'PVC conduit 25 mm heavy gauge (bundle of 50 × 3 m)',
    'مواسير PVC للتمديدات الكهربائية 25 مم (حزمة 50 × 3 م)',
    'Cosmoplast',
    'HG-25',
    400
  ),
  s(
    'electrical',
    'Galvanised back box 35 mm (box of 25)',
    'علب تأسيس معدنية مجلفنة 35 مم (علبة 25)',
    'MK Electric',
    'BB-35 1G',
    96,
    box
  ),
  s(
    'electrical',
    'Distribution board 18-way TPN',
    'لوحة توزيع 18 خط ثلاثية الأطوار',
    'Hager',
    'Invicta 3 JN18',
    2850,
    equipment
  ),
  s(
    'electrical',
    'Armoured cable 4C × 16 mm² (100 m drum)',
    'كابل مسلح 4 × 16 مم² (بكرة 100 م)',
    'Ducab',
    'CU/XLPE/SWA/PVC 4C16',
    3410
  ),
  s(
    'electrical',
    'LED panel light 600 × 600 mm (box of 8)',
    'كشاف LED مسطح 600 × 600 مم (علبة 8)',
    'Philips',
    'CoreLine RC132V',
    1200,
    box
  ),
  s(
    'electrical',
    'Earthing kit: copper rod, pit and clamps (set of 4)',
    'طقم تأريض: قضيب نحاسي وغرفة تفتيش ومرابط (طقم 4)',
    'Furse',
    'ER-1200 kit',
    2430,
    set
  ),
  s(
    'electrical',
    '32 A AC isolator, weatherproof (box of 6)',
    'مفتاح عزل 32 أمبير للمكيفات مقاوم للماء (علبة 6)',
    'Legrand',
    'Plexo 32 A',
    365,
    box
  ),
  s(
    'electrical',
    'Weatherproof socket IP66 (box of 5)',
    'بريزة مقاومة للماء IP66 (علبة 5)',
    'Legrand',
    'Plexo IP66 13 A',
    265,
    box
  ),
  s('electrical', 'Cable glands 20 mm (bag of 50)', 'جلندات كابلات 20 مم (كيس 50)', 'CMP', 'A2 20S', 110),
  s(
    'electrical',
    'Hot-dip galvanised cable tray 300 mm (bundle of 10 × 3 m)',
    'حامل كابلات مجلفن بالغمس 300 مم (حزمة 10 × 3 م)',
    'Unitrunk',
    'HDG-300',
    2520
  ),
  s(
    'electrical',
    'LED floodlight 100 W IP65 (box of 4)',
    'كشاف LED خارجي 100 وات IP65 (علبة 4)',
    'Philips',
    'BVP150 100 W',
    875,
    box
  ),
  s(
    'fireSafety',
    'Emergency exit sign, maintained LED (box of 6)',
    'لوحات مخرج طوارئ LED (علبة 6)',
    'Ventilux',
    'EX-3H',
    980,
    box
  ),
  s(
    'joinery',
    'Solid-core flush door set 900 × 2100 mm',
    'طقم باب خشب مصمت 900 × 2100 مم',
    'Cedarline',
    'FD-0921-SC',
    3040,
    set
  ),
  s(
    'joinery',
    'Steel main entrance door, insulated',
    'باب مدخل رئيسي حديد معزول',
    'Hörmann',
    'ThermoPro 1000 × 2100',
    4300
  ),
  s(
    'joinery',
    'Stainless-steel lever handle set (box of 10)',
    'أطقم مقابض أبواب ستانلس ستيل (علبة 10)',
    'Hoppe',
    'Amsterdam E1400Z',
    495,
    box
  ),
  s('joinery', 'Mortice sashlock 72 mm (box of 10)', 'كوالين أبواب غاطسة 72 مم (علبة 10)', 'Yale', 'PM-72', 385, box),
  s(
    'joinery',
    'Overhead door closer EN 2–4 (box of 4)',
    'أذرع غلق أبواب علوية EN 2–4 (علبة 4)',
    'Dormakaba',
    'TS 68',
    635,
    box
  ),
  s(
    'joinery',
    'Frameless shower screen 8 mm tempered',
    'فاصل دش زجاج مقسى بدون إطار 8 مم',
    'Saint-Gobain Glass',
    'SG-8T 1200 × 2000',
    1810
  ),
  s(
    'joinery',
    'Stainless-steel butt hinges 102 mm (box of 30)',
    'مفصلات أبواب ستانلس ستيل 102 مم (علبة 30)',
    'Häfele',
    'BB-102 SS',
    395,
    box
  ),
  s(
    'joinery',
    'Soft-close cabinet hinges (box of 20)',
    'مفصلات خزائن بغلق هادئ (علبة 20)',
    'Blum',
    'CLIP top BLUMOTION 71B3550',
    325,
    box
  ),
  s('joinery', 'Wardrobe sliding door gear', 'طقم مجاري أبواب خزائن منزلقة', 'Häfele', 'Slido Classic 40-P', 525, set),
  s(
    'finishes',
    'Ceramic wall tile 300 × 600 mm (pallet of 43.2 m²)',
    'بلاط سيراميك جدران 300 × 600 مم (منصة 43.2 م²)',
    'RAK Ceramics',
    'WT-3060 white gloss',
    1170
  ),
  s(
    'finishes',
    'Tile adhesive C2TE (20 × 25 kg)',
    'لاصق بلاط C2TE (20 كيس × 25 كجم)',
    'Mapei',
    'Keraflex Maxi S1',
    565
  ),
  s('finishes', 'Exterior acrylic paint (18 L)', 'دهان أكريليك خارجي (18 لتر)', 'Jotun', 'Jotashield Extreme', 695),
  s('finishes', 'Epoxy floor coating (30 kg kit)', 'دهان إيبوكسي للأرضيات (طقم 30 كجم)', 'Sika', 'Sikafloor-264', 980),
  s(
    'finishes',
    'Cementitious tile grout (20 × 5 kg)',
    'روبة بلاط إسمنتية (20 × 5 كجم)',
    'Mapei',
    'Ultracolor Plus',
    650
  ),
  s(
    'plumbing',
    'PPR pipe PN20, 25 mm (per metre)',
    'ماسورة PPR ضغط 20 بار قطر 25 مم (بالمتر)',
    'Cosmoplast',
    'PPR-PN20-25',
    6,
    { unit: 'm' }
  ),
  s('plumbing', 'uPVC waste pipe 50 mm (per metre)', 'ماسورة صرف uPVC قطر 50 مم (بالمتر)', 'Cosmoplast', 'uPVC-50', 8, {
    unit: 'm'
  }),
  s(
    'finishes',
    'Suspended ceiling main tee 3.6 m (box of 20)',
    'قواطع رئيسية لأسقف معلقة 3.6 م (علبة 20)',
    'Armstrong',
    'Prelude XL 24',
    585,
    box
  ),
  s(
    'finishes',
    'Mineral-fibre ceiling tile 600 × 600 (box of 16)',
    'بلاطات أسقف ألياف معدنية 600 × 600 (علبة 16)',
    'Armstrong',
    'Dune Supreme',
    385,
    box
  ),
  s('finishes', 'Ready-mixed joint compound (10 × 20 kg)', 'معجون فواصل جاهز (10 × 20 كجم)', 'Gyproc', 'JC-20', 350),
  s(
    'finishes',
    'Marble floor tile 600 × 600 × 20 mm (crate of 20 m²)',
    'رخام أرضيات 600 × 600 × 20 مم (صندوق 20 م²)',
    'Galala',
    'Classic beige',
    3410
  ),
  s(
    'finishes',
    'Laminate flooring 8 mm AC4 (pallet of 80 m²)',
    'أرضيات لامينيت 8 مم AC4 (منصة 80 م²)',
    'Kronotex',
    'Exquisit 8 mm',
    3850
  ),
  s(
    'finishes',
    'Moisture-resistant gypsum board 12.5 mm (pack of 25)',
    'ألواح جبس مقاومة للرطوبة 12.5 مم (حزمة 25)',
    'Gyproc',
    'MR 12.5',
    845
  ),
  s(
    'hvac',
    'Split AC 1.5 TR, inverter',
    'مكيف سبليت 1.5 طن تبريد إنفرتر',
    'Midea',
    'MSAG-18 inverter',
    1960,
    equipment
  ),
  s('hvac', 'Ducted split AC 3 TR', 'مكيف سبليت مخفي (دكت) 3 طن تبريد', 'Daikin', 'FBA100', 5480, equipment),
  s('hvac', 'Split AC 2 TR, inverter', 'مكيف سبليت 2 طن تبريد إنفرتر', 'LG', 'Dual Inverter S4-Q24', 2560, equipment),
  s(
    'hvac',
    'Pre-insulated duct panel 20 mm (pack of 10)',
    'ألواح مجاري هواء معزولة مسبقاً 20 مم (حزمة 10)',
    'P3',
    'ALP 4 × 1.2 m',
    2060
  ),
  s(
    'hvac',
    'Square ceiling diffuser 600 mm (box of 10)',
    'ناشرات هواء سقفية مربعة 600 مم (علبة 10)',
    'Trox',
    'ADLR-Q 600',
    1210,
    box
  ),
  s('hvac', 'Cassette AC 3 TR', 'مكيف كاسيت 3 طن تبريد', 'Carrier', '40KMC 36', 4670, equipment),
  s('hvac', 'Ceiling exhaust fan 150 mm (box of 6)', 'مراوح شفط سقفية 150 مم (علبة 6)', 'KDK', 'CF-150', 875, box),
  s(
    'hvac',
    'Refrigerant R410A (11.3 kg cylinder)',
    'غاز تبريد R410A (أسطوانة 11.3 كجم)',
    'Chemours',
    'Freon 410A',
    605
  ),
  s(
    'hvac',
    'Insulated copper pair coil 1/4" + 5/8" (30 m)',
    'لفة مواسير نحاس معزولة 1/4 + 5/8 بوصة (30 م)',
    'Mueller',
    'Line set 1/4-5/8',
    1740,
    roll
  ),
  s(
    'hvac',
    'Fan coil unit 2 TR, ceiling concealed',
    'وحدة ملف ومروحة 2 طن تبريد مخفية بالسقف',
    'Carrier',
    '42N 24',
    3850,
    equipment
  ),
  s(
    'hvac',
    'Inline fresh-air fan 315 mm, EC',
    'مروحة هواء نقي خطية 315 مم EC',
    'Systemair',
    'K 315 EC',
    2850,
    equipment
  ),
  s(
    'hvac',
    'Insulated flexible duct 200 mm (box of 10 × 7.6 m)',
    'مجاري هواء مرنة معزولة 200 مم (علبة 10 × 7.6 م)',
    'Atco',
    'Insulated flex 200',
    1590,
    box
  ),
  s('plumbing', 'Concealed shower mixer set', 'طقم خلاط دش مخفي', 'Hansgrohe', 'ShowerSelect S', 1940, set),
  s('plumbing', 'Polyethylene water tank 2,500 L', 'خزان مياه بولي إيثيلين 2500 لتر', 'Polycon', 'PE-2500', 2370),
  s(
    'masonry',
    'Solid concrete block 200 mm (per 500)',
    'بلوك إسمنتي مصمت 200 مم (لكل 500 بلوكة)',
    'Dunestone',
    'SCB-200',
    1560
  ),
  s(
    'masonry',
    'Insulated thermal block 200 mm (per 1,000)',
    'بلوك حراري معزول 200 مم (لكل 1000 بلوكة)',
    'Dunestone',
    'TB-200 EPS',
    4590
  ),
  s(
    'masonry',
    'AAC block 600 × 200 × 200 (pallet of 720)',
    'بلوك خرسانة خلوية AAC قياس 600 × 200 × 200 (720 بلوكة)',
    'Hebel',
    'AAC 600×200×200',
    6520
  ),
  s(
    'masonry',
    'Hollow concrete block 100 mm (per 1,000)',
    'بلوك إسمنتي مفرغ 100 مم (لكل 1000 بلوكة)',
    'Dunestone',
    'HCB-100',
    2190
  ),
  s(
    'masonry',
    'Block-laying mortar, dry mix (20 × 40 kg)',
    'مونة بناء جاهزة جافة (20 كيس × 40 كجم)',
    'Weber',
    'weber.mix BM',
    585
  ),
  s(
    'masonry',
    'Precast concrete lintel 1.5 m (pack of 10)',
    'أعتاب خرسانية مسبقة الصب 1.5 م (حزمة 10)',
    'Dunestone',
    'LN-150',
    950
  ),
  s(
    'masonry',
    'Stainless-steel wall ties (box of 250)',
    'روابط جدران ستانلس ستيل (علبة 250)',
    'Ancon',
    'Staifix HRT4',
    475,
    box
  ),
  s(
    'waterproofing',
    'PU joint sealant 600 ml (box of 20)',
    'مانع تسرب بولي يوريثان للفواصل 600 مل (علبة 20)',
    'Sika',
    'Sikaflex-11 FC',
    645,
    box
  ),
  s(
    'masonry',
    'White cement 40 kg (30 bags)',
    'إسمنت أبيض 40 كجم (30 كيس)',
    'RAK White Cement',
    'White CEM I 52.5',
    1050
  ),
  s(
    'waterproofing',
    'Damp-proof course 300 mm × 20 m (pack of 20)',
    'عازل رطوبة للمداميك 300 مم × 20 م (20 لفة)',
    'Visqueen',
    'Zedex DPC 300',
    680
  ),
  s(
    'masonry',
    'Diamond cutting blade for blocks 350 mm',
    'قرص قطع ألماس للبلوك 350 مم',
    'Bosch',
    'Standard for Concrete 350',
    230
  ),
  s(
    'plumbing',
    'Booster pump set, twin 0.75 kW',
    'طقم مضخات رفع ضغط مزدوج 0.75 ك.وات',
    'Pedrollo',
    'Twin PKm 60',
    3040,
    { ...equipment, ...set }
  ),
  s('plumbing', 'Close-coupled WC with seat', 'مرحاض أرضي بخزان ملتصق مع المقعدة', 'RAK Ceramics', 'Resort CC', 725),
  s('plumbing', 'Transfer pump 1.5 HP', 'مضخة نقل مياه 1.5 حصان', 'Grundfos', 'CM5-6', 1740, equipment),
  s('plumbing', 'Grease trap, polyethylene, 2 l/s', 'مصيدة دهون بولي إيثيلين 2 لتر/ث', 'ACO', 'Lipumax-P 2', 2300),
  s(
    'plumbing',
    'Acrylic bathtub 1700 × 750 mm',
    'بانيو أكريليك 1700 × 750 مم',
    'Ideal Standard',
    'Connect Air 170',
    2040
  ),
  s(
    'plumbing',
    'PPR elbow 90°, 25 mm (bag of 50)',
    'كوع PPR 90 درجة قطر 25 مم (كيس 50)',
    'Cosmoplast',
    'PPR-E90-25',
    140
  ),
  s('plumbing', 'PPR tee 25 mm (bag of 50)', 'تيه PPR قطر 25 مم (كيس 50)', 'Cosmoplast', 'PPR-T-25', 170),
  s(
    'plumbing',
    'Angle valve 1/2" chrome (box of 20)',
    'محبس زاوية 1/2 بوصة كروم (علبة 20)',
    'Pegler',
    'ANG-15 chrome',
    200,
    box
  ),
  s(
    'plumbing',
    'PVC floor drain 100 mm (box of 10)',
    'صفاية أرضية PVC قطر 100 مم (علبة 10)',
    'Cosmoplast',
    'FD-100',
    120,
    box
  ),
  s(
    'fireSafety',
    'Fire hose reel 30 m with cabinet',
    'بكرة خرطوم حريق 30 م مع الكابينة',
    'Angus Fire',
    'HR-30 cabinet',
    1390
  ),
  s(
    'fireSafety',
    'CO₂ fire extinguisher 5 kg (pack of 4)',
    'طفايات حريق ثاني أكسيد الكربون 5 كجم (4 قطع)',
    'Kidde',
    'CO2-5',
    1180
  ),
  s(
    'fireSafety',
    'Conventional fire alarm panel, 4 zones',
    'لوحة إنذار حريق تقليدية 4 مناطق',
    'C-TEC',
    'CFP704-4',
    1660,
    equipment
  ),
  s(
    'fireSafety',
    'Sprinkler heads, pendent 68 °C (box of 100)',
    'رشاشات إطفاء حريق متدلية 68 درجة (علبة 100)',
    'Viking',
    'VK102',
    1990,
    box
  ),
  s('fireSafety', 'Manual call point (box of 5)', 'نقاط إنذار حريق يدوية (علبة 5)', 'Apollo', 'MCP-5', 460, box),
  s(
    'fireSafety',
    'Fire alarm sounder-beacon (box of 4)',
    'أجراس إنذار حريق مع وميض (علبة 4)',
    'Klaxon',
    'Nexus 105',
    400,
    box
  ),
  s(
    'fireSafety',
    'Heat detector 58 °C with base (box of 4)',
    'كواشف حرارة 58 درجة مع القاعدة (علبة 4)',
    'Apollo',
    'Series 65 A1R',
    365,
    box
  ),
  s('external', 'Irrigation timer, 12 stations', 'مؤقت ري 12 محطة', 'Hunter', 'Pro-C 12', 830),
  s('external', 'Pop-up spray heads (box of 25)', 'رشاشات ري منبثقة (علبة 25)', 'Rain Bird', '1804', 550, box),
  s(
    'external',
    'Drip irrigation line 16 mm (400 m roll)',
    'خط ري بالتنقيط 16 مم (لفة 400 م)',
    'Netafim',
    'Techline CV 16',
    1010,
    roll
  ),
  s('external', 'Agricultural sweet soil (5 m³ load)', 'تربة زراعية حلوة (حمولة 5 م³)', 'Palmgrove', 'SM-5', 510, trip),
  s(
    'external',
    'LED bollard light 1 m (box of 6)',
    'أعمدة إنارة حدائق LED بارتفاع 1 م (علبة 6)',
    'Thorn',
    'BL-1000',
    2560,
    box
  ),
  s(
    'external',
    'Welded mesh fence panel 2.0 × 2.5 m (pack of 10)',
    'ألواح سياج شبك ملحوم 2.0 × 2.5 م (حزمة 10)',
    'Betafence',
    'Nylofor 3D',
    3850
  ),
  s(
    'external',
    'Ornamental shrubs, 3 gallon (tray of 50)',
    'شجيرات زينة 3 جالون (صينية 50)',
    'Palmgrove',
    'SH-3G',
    3040
  ),
  s(
    'external',
    'Shade sail HDPE 6 × 6 m with fittings',
    'مظلة شراعية HDPE مقاس 6 × 6 م مع الملحقات',
    'Monotec',
    'Monotec 370',
    2890,
    set
  ),
  s('roads', 'Traffic signs 900 mm (set of 6)', 'لوحات مرورية 900 مم (طقم 6)', '3M', 'Diamond Grade DG3', 2780, set),
  s(
    'roads',
    'Bitumen prime coat MC-70 (5 × 200 L)',
    'طبقة رش أولية بيتومينية MC-70 (5 براميل × 200 لتر)',
    'Shell',
    'MC-70',
    3590
  )
];

/** How the store holds each catalog material: its stock unit, and whether it is installed equipment. */
const catalogStock: Record<string, Pick<Seed, 'serialized' | 'unit'>> = {
  'p-5': { unit: 'm3' },
  'p-6': { unit: 'm3' },
  'p-7': trip,
  'p-9': trip,
  'p-10': equipment,
  'p-11': roll,
  'p-12': roll,
  'p-20': equipment,
  'p-21': equipment,
  'p-22': { unit: 'ton' },
  'p-23': set,
  'p-24': equipment,
  'p-29': roll
};

/**
 * A working stock for a contractor of this size: a few dozen of each item at most, mostly in Dubai (inventory
 * value in the low millions of AED). Low items sit under their 4–10 unit minimum.
 */
function stockFor(i: number, low: boolean): Record<WarehouseId, number> {
  return low
    ? { 'wh-dubai': between(i, 1, 2), 'wh-abudhabi': 0, 'wh-sharjah': between(i * 3, 0, 1) }
    : {
        'wh-dubai': between(i * 3, 10, 30),
        'wh-abudhabi': between(i * 5, 2, 10),
        'wh-sharjah': between(i * 7, 0, 6)
      };
}

const serialsFor = (sku: string, n: number) =>
  Array.from({ length: Math.min(n, 8) }, (_, k) => `${sku.replace('SKU-', 'SN')}${String(1000 + k * 37)}`);

const fromCatalog = catalog.map(
  (p): Omit<InventoryItem, 'sku' | 'id' | 'stock' | 'serials' | 'minStock' | 'lastMovement'> => ({
    system: p.system,
    name: p.name,
    brand: p.brand,
    model: p.model,
    unitCost: p.unitCost,
    serialized: Boolean(catalogStock[p.id]?.serialized),
    ...(catalogStock[p.id]?.unit ? { unit: catalogStock[p.id].unit } : {})
  })
);
const fromSeeds = seeds.map(({ serialized, unit, ...seed }) => ({
  ...seed,
  serialized: Boolean(serialized),
  ...(unit ? { unit } : {})
}));

export const inventory: InventoryItem[] = [...fromCatalog, ...fromSeeds].map((p, i) => {
  const sku = `SKU-${String(10001 + i)}`;
  const low = i % 11 === 4;
  const stock = stockFor(i + 1, low);
  const total = stock['wh-dubai'] + stock['wh-abudhabi'] + stock['wh-sharjah'];
  return {
    ...p,
    id: `it-${i + 1}`,
    sku,
    minStock: between(i * 7 + 3, 4, 10),
    stock,
    serials: p.serialized ? serialsFor(sku, total) : [],
    lastMovement: daysAgo(between(i * 13, 1, 200))
  };
});

// PRE-03: each demo catalog material is linked to the store item made from it and shares its code (the backend's
// migration links existing records by model the same way: features/items/itemCodes.ts backfillLinks).
catalog.forEach((p, i) => {
  p.itemId = inventory[i].id;
  p.sku = inventory[i].sku;
});
