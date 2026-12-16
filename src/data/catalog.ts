import type { CatalogPriceChange, CatalogProduct } from '../types/domain';

/**
 * Material & equipment catalog — unit costs in AED. A new BOQ takes the first two items of each trade (in this order),
 * so each trade lists its main bulk item first.
 */
export const catalog: CatalogProduct[] = [
  {
    id: 'p-1',
    system: 'masonry',
    name: { en: 'Hollow concrete block 200 mm (per 1,000)', ar: 'بلوك إسمنتي مفرغ 200 مم (لكل 1000 بلوكة)' },
    brand: 'Dunestone',
    model: 'HCB-200',
    unitCost: 2850,
    spec: '400 × 200 × 200 mm hollow load-bearing concrete block, min. 7 N/mm² (BS EN 771-3), from a Dubai Municipality approved plant; 12.5 blocks per m² of wall, pallets of 100.'
  },
  {
    id: 'p-2',
    system: 'masonry',
    name: { en: 'OPC cement 50 kg (pallet of 60 bags)', ar: 'إسمنت بورتلاندي عادي 50 كجم (منصة 60 كيس)' },
    brand: 'Al Ain Cement',
    model: 'CEM I 42.5N',
    unitCost: 1050,
    spec: 'Ordinary Portland cement CEM I 42.5N to BS EN 197-1 in 50 kg bags, 60 bags per shrink-wrapped pallet; for blockwork mortar, plaster and site-mixed concrete. Store off the ground, use within 3 months.'
  },
  {
    id: 'p-3',
    system: 'masonry',
    name: { en: 'Hollow concrete block 150 mm (per 1,000)', ar: 'بلوك إسمنتي مفرغ 150 مم (لكل 1000 بلوكة)' },
    brand: 'Dunestone',
    model: 'HCB-150',
    unitCost: 2060,
    spec: '400 × 200 × 150 mm hollow concrete block, min. 7 N/mm², for internal partitions; 12.5 blocks per m² of wall, pallets of 120.'
  },
  {
    id: 'p-4',
    system: 'earthworks',
    name: { en: 'Anti-termite soil treatment (5 L)', ar: 'مبيد معالجة التربة ضد النمل الأبيض (5 لتر)' },
    brand: 'FMC',
    model: 'Biflex TC',
    unitCost: 695,
    spec: 'Bifenthrin 2.5% EC termiticide for pre-construction treatment of the soil under foundations and the ground slab, applied by a licensed pest-control operator; 5 L treats about 400 m², with a 10-year treatment certificate.'
  },
  {
    id: 'p-5',
    system: 'concrete',
    name: { en: 'Ready-mix concrete C40/20 SRC (per m³)', ar: 'خرسانة جاهزة C40/20 بإسمنت مقاوم للكبريتات (لكل م³)' },
    brand: 'Sandcrest',
    model: 'C40/20-SRC',
    unitCost: 360,
    spec: 'Grade C40 (40 N/mm² cube) with 20 mm gabbro aggregate and sulphate-resisting cement, max. w/c 0.40, slump 100 ± 25 mm; for foundations and substructure in contact with soil. 10 m³ transit mixers, cubes tested at 7 and 28 days.'
  },
  {
    id: 'p-6',
    system: 'concrete',
    name: { en: 'Ready-mix concrete C30/20 (per m³)', ar: 'خرسانة جاهزة C30/20 (لكل م³)' },
    brand: 'Sandcrest',
    model: 'C30/20-OPC',
    unitCost: 320,
    spec: 'Grade C30 with 20 mm aggregate, OPC with 25% GGBS, slump 125 ± 25 mm; for columns, beams and slabs of the superstructure. Pumped or skip-placed, one set of cubes per 50 m³ pour.'
  },
  {
    id: 'p-7',
    system: 'earthworks',
    name: { en: 'Imported sweet sand (20 m³ load)', ar: 'رمل حلو مستورد (حمولة 20 م³)' },
    brand: 'Wadi Sands',
    model: 'SS-20',
    unitCost: 1590,
    spec: 'Washed sweet sand for backfilling around foundations and under slabs, compacted in 200 mm layers to 95% of maximum dry density; tipper load of 20 m³ delivered to site.'
  },
  {
    id: 'p-8',
    system: 'concrete',
    name: { en: 'Black annealed binding wire 1.6 mm (5 × 25 kg)', ar: 'سلك رباط أسود مطاوع 1.6 مم (5 × 25 كجم)' },
    brand: 'Tata Wiron',
    model: 'BA-16 SWG',
    unitCost: 565,
    spec: '16 SWG (1.6 mm) black annealed mild-steel wire for tying reinforcement; 25 kg coils, 5 coils per bundle.'
  },
  {
    id: 'p-9',
    system: 'roads',
    name: { en: 'Asphalt wearing course 50 mm (25 t load)', ar: 'طبقة أسفلت سطحية 50 مم (حمولة 25 طن)' },
    brand: 'Gulfway',
    model: 'WC 0/14 60-70',
    unitCost: 7110,
    spec: 'Hot-mix asphalt wearing course, 0/14 mm gabbro aggregate with 60/70 penetration bitumen, laid at about 150 °C and rolled to 98% Marshall density; 25 t covers about 210 m² at 50 mm.'
  },
  {
    id: 'p-10',
    system: 'electrical',
    name: {
      en: 'Distribution board 12-way SPN with RCCB and MCBs',
      ar: 'لوحة توزيع 12 خط أحادية الطور مع قاطع تسرب وقواطع'
    },
    brand: 'Schneider Electric',
    model: 'Easy9 12-way SPN',
    unitCost: 920,
    spec: '12-way single-phase flush board, 100 A main switch, 63 A 30 mA RCCB and 12 MCBs (6–32 A, 6 kA), IP40; DEWA approved, supplied with circuit chart and labels.'
  },
  {
    id: 'p-11',
    system: 'electrical',
    name: {
      en: 'Cu/PVC single-core cable 6 mm² (100 m coil)',
      ar: 'كابل نحاس معزول PVC أحادي القلب 6 مم² (لفة 100 م)'
    },
    brand: 'Ducab',
    model: '6 mm² 450/750 V',
    unitCost: 505,
    spec: '450/750 V copper conductor, PVC-insulated single-core cable to BS EN 50525, for final circuits in conduit (AC units, water heaters, kitchen points); 100 m coil.'
  },
  {
    id: 'p-12',
    system: 'waterproofing',
    name: { en: 'SBS bitumen membrane 4 mm (10 m² roll)', ar: 'لفائف عزل بيتومينية SBS سماكة 4 مم (لفة 10 م²)' },
    brand: 'Index',
    model: 'SBS-P4 polyester',
    unitCost: 175,
    spec: 'Torch-applied SBS-modified bitumen membrane, 4 mm, polyester reinforced, 1 × 10 m roll; on primed foundations and roof slabs with 100 mm laps, flood-tested for 48 hours before the protection screed.'
  },
  {
    id: 'p-13',
    system: 'roads',
    name: {
      en: 'Precast concrete kerb 500 × 300 × 150 (per 100)',
      ar: 'بردورة خرسانية مسبقة الصب 500×300×150 (لكل 100 قطعة)'
    },
    brand: 'Gulfway',
    model: 'KB-HB2',
    unitCost: 3560,
    spec: 'Half-battered precast concrete kerb to BS EN 1340, 40 N/mm², laid on a C20 concrete bed and haunch; 100 kerbs edge 50 m of road.'
  },
  {
    id: 'p-14',
    system: 'joinery',
    name: {
      en: 'Aluminium sliding door, thermal break, DGU 2.4 × 2.4 m',
      ar: 'باب ألمنيوم منزلق بقطاع عازل حرارياً وزجاج مزدوج 2.4 × 2.4 م'
    },
    brand: 'Gulf Extrusions',
    model: 'TB-SL 2424',
    unitCost: 3110,
    spec: 'Two-panel lift-and-slide door on thermally broken profiles, powder-coated RAL 7016, 6 + 12 + 6 mm low-E double glazing, stainless rollers and multi-point lock; meets the Dubai Green Building Regulations.'
  },
  {
    id: 'p-15',
    system: 'joinery',
    name: { en: 'Aluminium casement window, DGU 1.2 × 1.5 m', ar: 'نافذة ألمنيوم مفصلية بزجاج مزدوج 1.2 × 1.5 م' },
    brand: 'Gulf Extrusions',
    model: 'CW-1215',
    unitCost: 1380,
    spec: 'Side-hung casement window, powder-coated aluminium, 6 + 12 + 6 mm low-E DGU, EPDM gaskets, friction stays and child restrictor; supplied with sub-frame and perimeter silicone.'
  },
  {
    id: 'p-16',
    system: 'waterproofing',
    name: { en: 'PU liquid waterproofing membrane (20 kg pail)', ar: 'عازل مائي سائل بولي يوريثان (جردل 20 كجم)' },
    brand: 'Fosroc',
    model: 'PU-LM 20',
    unitCost: 585,
    spec: 'Single-component, UV-resistant polyurethane membrane for roofs and wet areas, applied in two coats to 1.5 mm dry film; about 10 m² per pail, with reinforcing mesh at upturns.'
  },
  {
    id: 'p-17',
    system: 'finishes',
    name: { en: 'Gypsum plaster (pallet of 40 × 30 kg)', ar: 'جبس لياسة (منصة 40 كيس × 30 كجم)' },
    brand: 'Knauf',
    model: 'MP 75',
    unitCost: 1020,
    spec: 'Machine-applied gypsum plaster for internal walls and ceilings, 10–15 mm in one coat; about 10 kg per m² at 10 mm; 40 bags of 30 kg per pallet.'
  },
  {
    id: 'p-18',
    system: 'finishes',
    name: { en: 'Interior emulsion paint (18 L)', ar: 'دهان داخلي مستحلب (18 لتر)' },
    brand: 'Jotun',
    model: 'Fenomastic Pure Colours',
    unitCost: 535,
    spec: 'Washable acrylic emulsion, matt, low VOC; one primer and two finish coats on gypsum plaster, about 10 m² per litre per coat.'
  },
  {
    id: 'p-19',
    system: 'finishes',
    name: {
      en: 'Porcelain floor tile 600 × 600 mm (pallet of 28.8 m²)',
      ar: 'بلاط بورسلان للأرضيات 600 × 600 مم (منصة 28.8 م²)'
    },
    brand: 'RAK Ceramics',
    model: 'GP-6060 matt',
    unitCost: 1440,
    spec: 'Glazed porcelain, 9 mm, matt, R10 slip rating, rectified edges; laid on C2TE adhesive with 2 mm joints; 1.44 m² per box, 20 boxes per pallet.'
  },
  {
    id: 'p-20',
    system: 'hvac',
    name: { en: 'Inline duct fan 250 mm', ar: 'مروحة مجاري هواء خطية 250 مم' },
    brand: 'Soler & Palau',
    model: 'TD-1000/250',
    unitCost: 830,
    spec: 'Mixed-flow inline fan, 1,000 m³/h, 230 V, two speeds, for toilet and kitchen extract; hung on anti-vibration mounts with a backdraft shutter.'
  },
  {
    id: 'p-21',
    system: 'hvac',
    name: { en: 'Ducted split AC 4 TR, inverter', ar: 'مكيف سبليت مخفي (دكت) 4 طن تبريد إنفرتر' },
    brand: 'Gree',
    model: 'GU140 ducted 4 TR',
    unitCost: 7110,
    spec: '48,000 BTU/h ducted indoor unit with outdoor condenser, R410A, inverter compressor rated for 52 °C ambient, ESMA 3-star; with wired remote and condensate pump.'
  },
  {
    id: 'p-22',
    system: 'concrete',
    name: { en: 'Steel reinforcement bar B500B, T10–T32 (per tonne)', ar: 'حديد تسليح B500B مقاسات 10–32 مم (لكل طن)' },
    brand: 'Emirates Steel',
    model: 'B500B',
    unitCost: 3040,
    spec: 'High-yield deformed bar to BS 4449 grade B500B, 12 m lengths, mill test certificate with every delivery; cut and bent on site to the approved bar bending schedule.'
  },
  {
    id: 'p-23',
    system: 'plumbing',
    name: { en: 'Bathroom sanitaryware set (WC, basin, mixers)', ar: 'طقم أدوات صحية للحمام (مرحاض ومغسلة وخلاطات)' },
    brand: 'Ideal Standard',
    model: 'BS-55 bathroom set',
    unitCost: 3850,
    spec: 'Wall-hung WC with concealed cistern, 55 cm basin with pedestal, basin and shower mixers, shower set and accessories; WRAS-approved fittings, installed after the pressure test.'
  },
  {
    id: 'p-24',
    system: 'plumbing',
    name: { en: 'Electric water heater 80 L', ar: 'سخان مياه كهربائي 80 لتر' },
    brand: 'Ariston',
    model: 'Pro1 Eco 80 V',
    unitCost: 725,
    spec: 'Vertical wall-hung storage water heater, 80 L, 1.8 kW, enamelled tank with magnesium anode, 8 bar safety valve; 5-year tank warranty.'
  },
  {
    id: 'p-25',
    system: 'plumbing',
    name: {
      en: 'uPVC drainage pipe 110 mm × 6 m (bundle of 20)',
      ar: 'مواسير صرف uPVC قطر 110 مم × 6 م (حزمة 20 ماسورة)'
    },
    brand: 'Cosmoplast',
    model: 'SW-110',
    unitCost: 1160,
    spec: 'Solvent-welded uPVC soil and waste pipe to BS EN 1329, 110 mm, 6 m lengths; for stacks and underground drainage on granular bedding, air- and water-tested before cover.'
  },
  {
    id: 'p-26',
    system: 'fireSafety',
    name: { en: 'Fire-rated door set FD60 with ironmongery', ar: 'طقم باب مقاوم للحريق 60 دقيقة مع الإكسسوارات' },
    brand: 'Cedarline',
    model: 'FD60-0921',
    unitCost: 1670,
    spec: '60-minute fire-rated timber door set, 900 × 2100 mm, with frame, intumescent seals, overhead closer, lever handle and signage; tested and listed with Dubai Civil Defence.'
  },
  {
    id: 'p-27',
    system: 'fireSafety',
    name: { en: 'Addressable smoke detector with sounder base', ar: 'كاشف دخان معنون مع قاعدة صافرة' },
    brand: 'Apollo',
    model: 'Soteria SA5100',
    unitCost: 645,
    spec: 'Addressable optical smoke detector on a loop-powered sounder-beacon base, EN 54-7 / EN 54-3, Civil Defence approved; one per room and corridor zone.'
  },
  {
    id: 'p-28',
    system: 'waterproofing',
    name: { en: 'Cementitious waterproofing (25 kg kit)', ar: 'عازل مائي إسمنتي (طقم 25 كجم)' },
    brand: 'Fosroc',
    model: 'Brushbond RFX',
    unitCost: 290,
    spec: 'Two-component polymer-modified cementitious coating for wet areas, water tanks and basements, brushed on in two coats to 2 mm; about 8 m² per kit.'
  },
  {
    id: 'p-29',
    system: 'external',
    name: { en: 'Artificial grass 35 mm (50 m² roll)', ar: 'عشب صناعي 35 مم (لفة 50 م²)' },
    brand: 'TigerTurf',
    model: 'AG-35',
    unitCost: 2300,
    spec: 'UV-stabilised polyethylene yarn, 35 mm pile, 4 × 12.5 m roll; laid on a compacted sub-base with jointing tape and silica-sand infill.'
  },
  {
    id: 'p-30',
    system: 'external',
    name: { en: 'Date palm (Khalas), 2–3 m clear trunk', ar: 'نخلة خلاص بطول جذع 2–3 م' },
    brand: 'Palmgrove',
    model: 'DP-KH-3',
    unitCost: 1360,
    spec: 'Mature Khalas date palm, 2–3 m clear trunk, root-balled; planted in a 1.5 × 1.5 m pit with sweet soil and a drip bubbler; 6-month replacement guarantee.'
  },
  {
    id: 'p-31',
    system: 'external',
    name: { en: 'Interlock paving 80 mm (per 100 m²)', ar: 'بلاط إنترلوك 80 مم (لكل 100 م²)' },
    brand: 'Dunestone',
    model: 'IL-80 grey',
    unitCost: 5330,
    spec: 'Rectangular concrete paving blocks, 200 × 100 × 80 mm, 50 N/mm², grey; laid on 50 mm bedding sand over a compacted sub-base, vibrated and joint-filled; for driveways and parking.'
  }
];

export const productById = Object.fromEntries(catalog.map((p) => [p.id, p])) as Record<string, CatalogProduct>;

/** PRE-02: every price change of a catalog item, newest first (features/presales/catalogPricing.ts). */
export const catalogPriceHistory: CatalogPriceChange[] = [];
