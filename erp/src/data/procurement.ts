import type {
  Allocation,
  CostPosting,
  GoodsReceipt,
  MaterialKit,
  SrfForm,
  MaterialRequest,
  PurchaseOrder,
  PurchaseRequest,
  ReservationMove,
  Rfq,
  StockMovement,
  StockReservation,
  StockSerial,
  StockLot,
  StockAdjustment,
  StockCount,
  StockReturn,
  StockTransfer,
  SupplierReturn
} from '../types/operations';

/** Live procurement and store records; filled by the operations engine. */
export const materialRequests: MaterialRequest[] = [];
export const purchaseRequests: PurchaseRequest[] = [];
export const rfqs: Rfq[] = [];
export const purchaseOrders: PurchaseOrder[] = [];
export const goodsReceipts: GoodsReceipt[] = [];
export const allocations: Allocation[] = [];
export const stockMovements: StockMovement[] = [];
/** Returns from projects waiting for (or decided by) the Procurement Manager. */
export const stockReturns: StockReturn[] = [];
/** Stock counts waiting for (or decided by) the Procurement Manager. */
export const stockAdjustments: StockAdjustment[] = [];
/** Goods sent back to suppliers, waiting for (or decided by) the Procurement Manager. */
export const supplierReturns: SupplierReturn[] = [];
/** Phase 3 Accounts reads this ledger feed. */
export const costPostings: CostPosting[] = [];
/** Stock set aside for projects. */
export const stockReservations: StockReservation[] = [];
/** STR-03: transfers between warehouses, in transit until received. */
export const stockTransfers: StockTransfer[] = [];
/** STR-03: full, cycle and blind counts. */
export const stockCounts: StockCount[] = [];
/** Reserved stock asked to go to another project. */
export const reservationMoves: ReservationMove[] = [];
/** Material kits for requests (SRF-03). */
export const materialKits: MaterialKit[] = [];

const yesNo = (key: string, en: string, ar: string, showIf?: { field: string; equals: string }) => ({
  key,
  label: { en, ar },
  type: 'yesNo' as const,
  required: false,
  ...(showIf ? { showIf } : {})
});
const num = (key: string, en: string, ar: string) => ({
  key,
  label: { en, ar },
  type: 'number' as const,
  required: false
});

/** SRF-03: each trade's request form. Starter forms, every field optional until the company sets its own. */
export const srfForms: SrfForm[] = [
  {
    system: 'concrete',
    version: 1,
    fields: [
      num('pourVolume', 'Pour volume (m³)', 'كمية الصبة (م³)'),
      {
        key: 'placement',
        label: { en: 'Placement', ar: 'طريقة الصب' },
        type: 'select',
        required: false,
        options: [
          { value: 'pump', label: { en: 'Concrete pump', ar: 'مضخة خرسانة' } },
          { value: 'skip', label: { en: 'Crane and skip', ar: 'رافعة وقادوس' } }
        ]
      },
      yesNo('pumpBooked', 'Pump booked with the plant', 'تم حجز المضخة مع المصنع', {
        field: 'placement',
        equals: 'pump'
      }),
      {
        key: 'pourLocation',
        label: { en: 'Pour location', ar: 'موقع الصبة' },
        type: 'text',
        required: false
      },
      { key: 'sitePhoto', label: { en: 'Site photo', ar: 'صورة الموقع' }, type: 'photo', required: false }
    ]
  },
  {
    system: 'joinery',
    version: 1,
    fields: [
      num('openings', 'Number of openings', 'عدد الفتحات'),
      {
        key: 'frame',
        label: { en: 'Frame', ar: 'الإطار' },
        type: 'select',
        required: false,
        options: [
          { value: 'aluminium', label: { en: 'Aluminium', ar: 'ألمنيوم' } },
          { value: 'timber', label: { en: 'Timber', ar: 'خشب' } }
        ]
      }
    ]
  },
  {
    system: 'hvac',
    version: 1,
    fields: [
      num('indoorUnits', 'Indoor units', 'الوحدات الداخلية'),
      yesNo('ceilingVoid', 'Ceiling void ready', 'الفراغ أعلى السقف جاهز')
    ]
  },
  {
    system: 'plumbing',
    version: 1,
    fields: [
      num('fixtures', 'Fixture points', 'نقاط الأدوات الصحية'),
      yesNo('pressureTested', 'Pipes pressure-tested', 'تم اختبار ضغط المواسير')
    ]
  },
  { system: 'external', version: 1, fields: [num('area', 'Area (m²)', 'المساحة (م²)')] }
];
/** Serial numbers of tracked units. */
export const stockSerials: StockSerial[] = [];
/** STR-04: the balance of each lot of a lot-tracked item, per warehouse. */
export const stockLots: StockLot[] = [];
