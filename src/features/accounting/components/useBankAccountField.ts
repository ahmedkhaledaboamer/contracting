import { useTranslation } from 'react-i18next';
import { useFormat } from '../../../lib/format';
import { useBankAccounts } from '../api';

/**
 * ACC-04: the "which bank account" question on a form. It is asked only when the company has more than one in use;
 * otherwise the main account takes the money.
 */
export function useBankAccountField() {
  const { t } = useTranslation();
  const f = useFormat();
  const { data } = useBankAccounts();
  const open = (data ?? []).filter((a) => a.active);
  const nameOf = (id?: string) => {
    const account = (data ?? []).find((a) => (id ? a.id === id : a.main));
    return account ? [f.l(account.name), account.bankName].filter(Boolean).join(' · ') : '';
  };
  const several = open.length > 1;
  return {
    several,
    all: data ?? [],
    nameOf,
    mainId: open.find((a) => a.main)?.id ?? '',
    fields: several
      ? [
          {
            name: 'bankAccountId',
            label: t('acct.bankAcc.account'),
            type: 'select' as const,
            options: open.map((a) => ({ value: a.id, label: nameOf(a.id) }))
          }
        ]
      : []
  };
}
