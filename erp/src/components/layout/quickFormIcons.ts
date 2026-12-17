import {
  BanknoteIcon,
  BookOpenIcon,
  ClipboardListIcon,
  ClockIcon,
  CoinsIcon,
  FileTextIcon,
  LifeBuoyIcon,
  ListChecksIcon,
  MapPinIcon,
  MegaphoneIcon,
  PackagePlusIcon,
  PhoneCallIcon,
  PlaneIcon,
  ReceiptIcon,
  ShoppingCartIcon,
  TableIcon,
  UserPlusIcon,
  type LucideIcon
} from 'lucide-react';
import type { QuickFormId } from '../../config/quickCreate';

/** Menu icon of each quick form; the command palette shows the same ones. */
export const quickFormIcons: Record<QuickFormId, LucideIcon> = {
  lead: UserPlusIcon,
  followUp: PhoneCallIcon,
  campaign: MegaphoneIcon,
  survey: MapPinIcon,
  boq: TableIcon,
  quotation: FileTextIcon,
  task: ListChecksIcon,
  materialRequest: PackagePlusIcon,
  labour: ClockIcon,
  purchaseRequest: ShoppingCartIcon,
  ticket: LifeBuoyIcon,
  invoice: ReceiptIcon,
  payment: BanknoteIcon,
  pettyCash: CoinsIcon,
  journal: BookOpenIcon,
  leave: PlaneIcon,
  employee: ClipboardListIcon
};
