import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  acquisitionSources,
  assignableCategories,
  fixedAssetCategories,
  type FixedAssetRow
} from '../../../types/fixedAssets';
import { useFormat } from '../../../lib/format';
import { useCommand } from '../../../lib/api/useCommand';
import { errorText } from '../../../lib/api/errorText';
import { currentTime } from '../../../lib/dates';
import { FormDialog } from '../../../components/ui/FormDialog';
import { useEmployeeList } from '../../../hooks/useLookups';
import { useSuppliers } from '../../operations/api';
import { useBills } from '../../backoffice/api';
import { accountingRepository } from '../repository';
import { disposeAssetSchema, newFixedAssetSchema, pettyTopUpSchema } from '../schemas';
import { useAed } from './booksFormat';
import { useBankAccountField } from './useBankAccountField';

const todayIso = () => new Date(currentTime()).toISOString().slice(0, 10);

/**
 * Registers a fixed asset the company bought. The Accountant chooses how it was paid: from the bank or cash (posted at
 * once), on credit (a supplier bill is raised), or an existing supplier bill entered by Accounts (reclassified).
 */
export function NewFixedAssetDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFormat();
  const aed = useAed();
  const suppliers = useSuppliers();
  const employees = useEmployeeList();
  const bills = useBills();
  const create = useCommand(accountingRepository.registerFixedAsset);
  const linkable = (bills.data ?? []).filter((b) => !b.poId && !b.voided && !b.fixedAssetId && b.amount > 0);
  const supplierName = (id: string) => f.l((suppliers.data ?? []).find((s) => s.id === id)?.name);

  return (
    <FormDialog
      schema={newFixedAssetSchema}
      serverError={create.error}
      open={open}
      onClose={onClose}
      size="lg"
      title={t('finForms.asset.new')}
      description={t('finForms.asset.hint')}
      submitLabel={t('finForms.asset.submit')}
      busy={create.isPending}
      initial={{
        purchaseDate: todayIso(),
        startDate: `${todayIso().slice(0, 7)}-01`,
        source: 'bank',
        vat: 'standard',
        residualValue: '0',
        usefulLifeMonths: '36',
        assignable: 'no',
        billId: '',
        supplierId: '',
        custodianId: ''
      }}
      fields={[
        { name: 'name', label: t('finForms.asset.name'), required: true },
        {
          name: 'category',
          label: t('finForms.asset.category'),
          type: 'select',
          required: true,
          options: fixedAssetCategories.map((c) => ({ value: c, label: t(`finForms.asset.categories.${c}`) }))
        },
        { name: 'serial', label: t('finForms.asset.serial'), required: true },
        { name: 'purchaseDate', label: t('finForms.asset.purchaseDate'), type: 'date', required: true },
        {
          name: 'source',
          label: t('finForms.asset.source'),
          type: 'select',
          required: true,
          hint: t('finForms.asset.sourceHint'),
          options: acquisitionSources.map((s) => ({ value: s, label: t(`finForms.asset.sources.${s}`) }))
        },
        {
          name: 'billId',
          label: t('finForms.asset.bill'),
          type: 'select',
          hint: t('finForms.asset.billHint'),
          options: [
            { value: '', label: t('finForms.asset.noBill') },
            ...linkable.map((b) => ({
              value: b.id,
              label: `${b.code} · ${b.poCode} · ${supplierName(b.supplierId)} · ${aed(b.amount)}`
            }))
          ]
        },
        { name: 'cost', label: t('finForms.asset.cost'), type: 'amount', hint: t('finForms.asset.costHint') },
        {
          name: 'vat',
          label: t('finForms.asset.vat'),
          type: 'select',
          required: true,
          options: (['standard', 'none'] as const).map((v) => ({ value: v, label: t(`finForms.vat.${v}`) }))
        },
        {
          name: 'supplierId',
          label: t('finForms.asset.supplier'),
          type: 'select',
          hint: t('finForms.asset.supplierHint'),
          options: [
            { value: '', label: t('finForms.asset.noSupplier') },
            ...(suppliers.data ?? [])
              .filter((s) => s.status === 'active')
              .map((s) => ({ value: s.id, label: `${s.code} · ${f.l(s.name)}` }))
          ]
        },
        { name: 'reference', label: t('finForms.asset.reference'), hint: t('finForms.asset.referenceHint') },
        { name: 'usefulLifeMonths', label: t('fixedAssets.col.life'), type: 'quantity', required: true },
        { name: 'residualValue', label: t('fixedAssets.col.residual'), type: 'amount', required: true },
        { name: 'startDate', label: t('fixedAssets.col.start'), type: 'date', required: true },
        { name: 'location', label: t('finForms.asset.location') },
        {
          name: 'assignable',
          label: t('finForms.asset.assignable'),
          type: 'select',
          required: true,
          hint: t('finForms.asset.assignableHint', {
            kinds: assignableCategories.map((c) => t(`finForms.asset.categories.${c}`)).join(f.isRtl ? '، ' : ', ')
          }),
          options: (['no', 'yes'] as const).map((v) => ({
            value: v,
            label: t(`finForms.asset.assignableOptions.${v}`)
          }))
        },
        {
          name: 'custodianId',
          label: t('finForms.asset.custodian'),
          type: 'select',
          options: [
            { value: '', label: t('finForms.asset.noCustodian') },
            ...employees.map((e) => ({ value: e.id, label: f.l(e.name) }))
          ]
        }
      ]}
      onSubmit={(v) =>
        create.mutate(v, {
          onSuccess: (asset) => {
            const a = asset.acquisition;
            toast.success(
              a?.entryCode
                ? t('finForms.asset.createdPosted', { code: asset.code, entry: a.entryCode })
                : t('finForms.asset.createdBill', { code: asset.code, bill: a?.billCode ?? '' })
            );
            onClose();
          },
          onError: (error) => toast.error(errorText(t, error))
        })
      }
    />
  );
}

/** Sale or write-off of an asset: takes cost and accumulated depreciation off the books; posts the gain or loss. */
export function DisposeAssetDialog({ asset, onClose }: { asset: FixedAssetRow | null; onClose: () => void }) {
  const { t } = useTranslation();
  const aed = useAed();
  const dispose = useCommand(accountingRepository.disposeFixedAsset);
  return (
    <FormDialog
      key={asset?.assetId ?? 'none'}
      schema={disposeAssetSchema}
      serverError={dispose.error}
      open={asset !== null}
      onClose={onClose}
      title={t('finForms.dispose.title', { code: asset?.code ?? '' })}
      description={t('finForms.dispose.hint', {
        name: asset?.name ?? '',
        cost: aed(asset?.cost ?? 0),
        accumulated: aed(asset?.accumulated ?? 0),
        value: aed(asset?.bookValue ?? 0)
      })}
      submitLabel={t('finForms.dispose.submit')}
      submitTone="danger"
      busy={dispose.isPending}
      initial={{ date: todayIso(), proceeds: '0', vat: 'standard', method: 'bank' }}
      fields={[
        { name: 'date', label: t('finForms.dispose.date'), type: 'date', required: true },
        {
          name: 'proceeds',
          label: t('finForms.dispose.proceeds'),
          type: 'amount',
          required: true,
          hint: t('finForms.dispose.proceedsHint')
        },
        {
          name: 'vat',
          label: t('finForms.asset.vat'),
          type: 'select',
          required: true,
          options: (['standard', 'none'] as const).map((v) => ({ value: v, label: t(`finForms.vat.${v}Out`) }))
        },
        {
          name: 'method',
          label: t('finForms.dispose.method'),
          type: 'select',
          required: true,
          options: (['bank', 'cash'] as const).map((v) => ({ value: v, label: t(`finForms.dispose.methods.${v}`) }))
        },
        { name: 'reason', label: t('finForms.dispose.reason'), type: 'textarea', required: true, full: true }
      ]}
      onSubmit={(v) =>
        asset &&
        dispose.mutate(
          { assetId: asset.assetId, ...v },
          {
            onSuccess: (a) => {
              const g = a.disposal?.gainLoss ?? 0;
              toast.success(
                t('finForms.dispose.done', {
                  code: a.code,
                  entry: a.disposal?.entryCode ?? '',
                  result: t(g >= 0 ? 'finForms.dispose.gain' : 'finForms.dispose.loss', { amount: aed(Math.abs(g)) })
                })
              );
              onClose();
            },
            onError: (error) => toast.error(errorText(t, error))
          }
        )
      }
    />
  );
}

/** Refills the petty cash fund from the bank or cash on hand (Dr petty cash / Cr bank). */
export function PettyTopUpDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const aed = useAed();
  const topUp = useCommand(accountingRepository.topUpPettyCash);
  const bank = useBankAccountField();
  return (
    <FormDialog
      schema={pettyTopUpSchema}
      serverError={topUp.error}
      open={open}
      onClose={onClose}
      title={t('finForms.petty.title')}
      description={t('finForms.petty.hint')}
      submitLabel={t('finForms.petty.submit')}
      busy={topUp.isPending}
      initial={{ date: todayIso(), from: 'bank', bankAccountId: bank.mainId }}
      fields={[
        { name: 'amount', label: t('finForms.petty.amount'), type: 'amount', required: true },
        { name: 'date', label: t('finForms.petty.date'), type: 'date', required: true },
        {
          name: 'from',
          label: t('finForms.petty.from'),
          type: 'select',
          required: true,
          options: (['bank', 'cashOnHand'] as const).map((v) => ({
            value: v,
            label: t(`finForms.petty.fromOptions.${v}`)
          }))
        },
        ...bank.fields.map((fd) => ({ ...fd, showWhen: (v: Record<string, unknown>) => v.from === 'bank' })),
        { name: 'reference', label: t('finForms.petty.reference') }
      ]}
      onSubmit={(v) =>
        topUp.mutate(v, {
          onSuccess: (r) => {
            toast.success(t('finForms.petty.done', { amount: aed(r.amount), entry: r.entryCode }));
            onClose();
          },
          onError: (error) => toast.error(errorText(t, error))
        })
      }
    />
  );
}
