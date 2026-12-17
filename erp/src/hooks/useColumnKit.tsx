import { useMemo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { RowData } from '@tanstack/react-table';
import type { ColumnDef } from '../lib/table';
import type { SystemId } from '../types/domain';

import { systemById } from '../config/systems';
import { useFormat } from '../lib/format';
import { Avatar } from '../components/ui/Avatar';
import { ProgressBar } from '../components/ui/ProgressBar';
import { StatusBadge } from '../components/ui/StatusBadge';
import { useClientById, useEmployeeById } from './useLookups';
import { clientSearchText } from '../lib/search';

/** Column factories so every Phase 1 table sorts, filters, searches and exports the same way. */
export function useColumnKit<T extends RowData>() {
  const employeeById = useEmployeeById();
  const clientById = useClientById();
  const { t } = useTranslation();
  const f = useFormat();

  return useMemo(() => {
    const code = (header: string, get: (r: T) => string, id = 'code'): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header },
      cell: ({ getValue }) => <span className="font-mono text-xs text-fg-muted">{getValue<string>()}</span>
    });
    /** `search`: extra text the search box also matches, e.g. the phone behind a contact's name. */
    const text = (
      id: string,
      header: string,
      get: (r: T) => string,
      strong = false,
      search?: (r: T) => string
    ): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header, searchValue: search },
      cell: ({ getValue }) => (
        <span className={strong ? 'font-medium text-fg' : 'text-fg-muted'}>{getValue<string>()}</span>
      )
    });
    /** A phone number: always left to right, so "+971 52 …" keeps its order in Arabic. */
    const phone = (id: string, header: string, get: (r: T) => string): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header },
      cell: ({ getValue }) => (
        <span dir="ltr" className="whitespace-nowrap tabular-nums text-fg-muted">
          {getValue<string>()}
        </span>
      )
    });
    /** A filterable value shown as a label: the filter matches \`get\`, search and export use the label. */
    const label = (id: string, header: string, get: (r: T) => string, display: (r: T) => string): ColumnDef<T> => ({
      id,
      accessorFn: get,
      filterFn: 'equalsString',
      header,
      meta: { label: header, exportValue: display },
      cell: ({ row }) => <span className="text-fg-muted">{display(row.original)}</span>
    });
    const status = (id: string, header: string, get: (r: T) => string): ColumnDef<T> => ({
      id,
      accessorFn: get,
      filterFn: 'equalsString',
      header,
      meta: { label: header, exportValue: (r) => t(`status.${get(r)}`) },
      cell: ({ row }) => <StatusBadge status={get(row.original)} />
    });
    const employee = (id: string, header: string, get: (r: T) => string): ColumnDef<T> => ({
      id,
      accessorFn: get,
      filterFn: 'equalsString',
      sortFn: (a, b) =>
        f.l(employeeById(get(a.original))?.name).localeCompare(f.l(employeeById(get(b.original))?.name)),
      header,
      meta: { label: header, exportValue: (r) => f.l(employeeById(get(r))?.name) },
      cell: ({ row }) => {
        const id = get(row.original);
        const e = employeeById(id);
        // A record raised by the system (e.g. a minimum-stock request) or not yet assigned has no person.
        if (!e)
          return (
            <span className="text-fg-subtle">
              {id.startsWith('system:') ? t('common.system') : id ? id : t('common.unassigned')}
            </span>
          );
        return (
          <span className="flex items-center gap-2">
            <Avatar name={f.l(e?.name)} seed={e?.id} size="xs" />
            <span className="text-fg-muted">{f.l(e?.name)}</span>
          </span>
        );
      }
    });
    const client = (header: string, get: (r: T) => string): ColumnDef<T> => ({
      id: 'client',
      accessorFn: (r) => f.l(clientById(get(r))?.name),
      header,
      // Search by the client's code (CUS-001) and its contacts' phone numbers as well as by name.
      meta: { label: header, searchValue: (r) => clientSearchText(clientById(get(r))) },
      cell: ({ getValue }) => <span className="font-medium text-fg">{getValue<string>()}</span>
    });
    /** The client's primary contact phone, next to the client column (search also matches every contact's phone). */
    const clientPhone = (get: (r: T) => string): ColumnDef<T> =>
      phone('clientPhone', t('common.phone'), (r) => clientById(get(r))?.contacts[0]?.phone ?? '');
    const money = (id: string, header: string, get: (r: T) => number): ColumnDef<T> => ({
      id,
      accessorFn: (r) => get(r),
      header,
      meta: { label: header, align: 'end', exportValue: (r) => Math.round(get(r)) },
      cell: ({ getValue }) => <span className="font-medium">{f.money(getValue<number>(), { compact: true })}</span>
    });
    const number = (id: string, header: string, get: (r: T) => number): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header, align: 'end' },
      cell: ({ getValue }) => <span className="text-fg-muted">{f.number(getValue<number>())}</span>
    });
    const percent = (id: string, header: string, get: (r: T) => number): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header, align: 'end', exportValue: (r) => Math.round(get(r) * 10) / 10 },
      cell: ({ getValue }) => <span className="text-fg-muted">{f.percent(getValue<number>(), 1)}</span>
    });
    const progress = (id: string, header: string, get: (r: T) => number): ColumnDef<T> => ({
      id,
      accessorFn: get,
      header,
      meta: { label: header, exportValue: (r) => Math.round(get(r)) },
      cell: ({ getValue }) => {
        const v = getValue<number>();
        return (
          <div className="flex min-w-[130px] items-center gap-2">
            <ProgressBar value={v} label={header} />
            <span className="w-9 text-end text-xs tabular-nums text-fg-subtle">{f.percent(v)}</span>
          </div>
        );
      }
    });
    const date = (id: string, header: string, get: (r: T) => string | undefined): ColumnDef<T> => ({
      id,
      accessorFn: (r) => {
        const v = get(r);
        return v ? new Date(v).getTime() : 0;
      },
      header,
      meta: { label: header, exportValue: (r) => get(r)?.slice(0, 10) ?? '' },
      cell: ({ row }) => {
        const v = get(row.original);
        return <span className="text-fg-muted">{v ? f.date(v) : '—'}</span>;
      }
    });
    const systems = (header: string, get: (r: T) => SystemId[]): ColumnDef<T> => ({
      id: 'systems',
      enableSorting: false,
      accessorFn: (r) =>
        get(r)
          .map((s) => f.l(systemById[s].label))
          .join(', '),
      header,
      meta: { label: header },
      cell: ({ row }) => (
        <div className="flex gap-1">
          {get(row.original)
            .slice(0, 4)
            .map((s) => {
              const def = systemById[s];
              const Icon = def.icon;
              return (
                <span
                  key={s}
                  title={f.l(def.label)}
                  className="flex size-5 items-center justify-center rounded"
                  style={{ backgroundColor: `${def.color}1f`, color: def.color }}
                >
                  <Icon className="size-3" />
                </span>
              );
            })}
        </div>
      )
    });
    const actions = (render: (r: T) => ReactNode): ColumnDef<T> => ({
      id: 'actions',
      enableSorting: false,
      enableHiding: false,
      header: '',
      meta: { noExport: true, align: 'end' },
      cell: ({ row }) => (
        <div
          role="presentation"
          className="flex items-center justify-end gap-1.5"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          {render(row.original)}
        </div>
      )
    });
    return {
      code,
      text,
      phone,
      clientPhone,
      label,
      status,
      employee,
      client,
      money,
      number,
      percent,
      progress,
      date,
      systems,
      actions
    };
  }, [t, f, employeeById, clientById]);
}
