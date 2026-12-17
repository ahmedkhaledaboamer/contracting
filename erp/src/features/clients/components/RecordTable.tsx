import { useMemo, type ReactNode } from 'react';
import type { ColumnDef } from '../../../lib/table';
import type { LucideIcon } from 'lucide-react';
import { DataTable } from '../../../components/ui/DataTable';
import { EmptyState } from '../../../components/ui/EmptyState';
import type { RowData } from '@tanstack/react-table';

interface RecordColumn<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Plain value used for sorting, search and export. Columns without one are display-only. */
  value?: (row: T) => string | number;
  align?: 'end';
}

interface RecordTableProps<T> {
  rows: T[];
  columns: RecordColumn<T>[];
  rowKey: (row: T) => string;
  exportName: string;
  empty: {
    icon: LucideIcon;
    title: string;
    description?: string;
  };
  /** Opens the record behind the row (its details or its page). */
  onRowClick?: (row: T) => void;
}

/** Related-records table inside the Client 360° tabs, on the shared TanStack DataTable. */
export function RecordTable<T extends RowData>({
  rows,
  columns,
  rowKey,
  exportName,
  empty,
  onRowClick
}: RecordTableProps<T>) {
  const defs = useMemo<ColumnDef<T>[]>(
    () =>
      columns.map((c) => ({
        id: c.id,
        accessorFn: c.value ?? (() => ''),
        header: c.header,
        enableSorting: Boolean(c.value),
        enableHiding: Boolean(c.header),
        meta: { label: c.header, align: c.align, noExport: !c.value },
        // Display-only cells hold buttons and links: their clicks must not also open the row.
        cell: ({ row }) =>
          c.value ? (
            c.cell(row.original)
          ) : (
            <span role="presentation" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
              {c.cell(row.original)}
            </span>
          )
      })),
    [columns]
  );

  return (
    <DataTable<T>
      flush
      data={rows}
      columns={defs}
      getRowId={rowKey}
      onRowClick={onRowClick}
      exportName={exportName}
      emptyState={<EmptyState icon={empty.icon} title={empty.title} description={empty.description} />}
    />
  );
}
