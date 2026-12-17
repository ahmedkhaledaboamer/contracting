import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  flexRender,
  useTable,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type RowData,
  type RowSelectionState,
  type SortingState
} from '@tanstack/react-table';
import {
  ArrowDownIcon,
  ArrowUpDownIcon,
  ArrowUpIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Columns3Icon,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  PrinterIcon,
  SearchIcon,
  SearchXIcon,
  XIcon
} from 'lucide-react';
import { Button } from './Button';
import { Input, Select } from './Input';
import { Popover, MenuItem, MenuLabel } from './Popover';
import { Skeleton } from './Skeleton';
import { matchesSearch } from '../../lib/search';
import { EmptyState } from './EmptyState';
import { ErrorState } from './ErrorState';
import { cn } from '../../lib/cn';
import { useFormat } from '../../lib/format';
import type { CellData, TableFeatures } from '@tanstack/table-core';
import { features, type ColumnDef } from '../../lib/table';
import { exportCsv, exportXlsx, printTable, type TableExport } from '../../lib/exportTable';
import type { ImportEntity } from '../../features/migration/contracts';
import { TableImportButton } from '../../features/migration/components/TableImportButton';

/* eslint-disable @typescript-eslint/no-unused-vars -- the merged interface must repeat the library's type parameters. */
declare module '@tanstack/table-core' {
  interface ColumnMeta<
    in out TFeatures extends TableFeatures,
    in out TData extends RowData,
    TValue extends CellData = CellData
  > {
    label?: string;
    align?: 'end';
    /** Plain value for export and global search; defaults to the column's accessor value. */
    exportValue?: (row: TData) => string | number;
    /** Leaves the column out of exports (row actions, icons). */
    noExport?: boolean;
    /** Extra text the search box also matches (a client's code behind its name), never shown or exported. */
    searchValue?: (row: TData) => string;
  }
}
/* eslint-enable @typescript-eslint/no-unused-vars */

/** Row and header checkboxes: a padded label so the tap target meets the 24px minimum on touch screens. */
const CHECK_HIT = '-m-2 inline-flex cursor-pointer items-center justify-center p-2';
interface TableFilter {
  columnId: string;
  label: string;
  options: { value: string; label: string }[];
}

interface DataTableProps<T extends RowData> {
  data: T[];
  columns: ColumnDef<T>[];
  getRowId: (row: T) => string;
  isLoading?: boolean;
  isError?: boolean;
  onRetry?: () => void;
  searchPlaceholder?: string;
  filters?: TableFilter[];
  /** Extra bulk actions; selection and "export selected" are always available. */
  bulkActions?: (rows: T[], clear: () => void) => ReactNode;
  onRowClick?: (row: T) => void;
  emptyState?: ReactNode;
  exportName?: string;
  /** Extra buttons beside the export. */
  toolbar?: ReactNode;
  /**
   * The kind (or kinds) of records an old system's file brings into this table: an Import button between Columns and
   * Export, shown to whoever may import it (features/migration/contracts.ts).
   */
  importEntity?: ImportEntity | ImportEntity[];
  /** Title printed on the PDF export. */
  exportTitle?: string;
  /** False when the role has no export permission on this data. */
  canExport?: boolean;
  /** Drops the outer card when the table already sits inside one. */
  flush?: boolean;
  initialSorting?: SortingState;
  initialFilters?: ColumnFiltersState;
  /** Columns hidden at first; people can show them from the Columns menu. */
  initialHidden?: string[];
  pinned?: string[];
  pageSize?: number;
}

export function DataTable<T extends RowData>({
  data,
  columns,
  getRowId,
  isLoading,
  isError,
  onRetry,
  searchPlaceholder,
  filters = [],
  bulkActions,
  onRowClick,
  emptyState,
  toolbar,
  importEntity,
  exportName = 'export',
  exportTitle,
  canExport = true,
  flush,
  initialSorting = [],
  initialFilters = [],
  initialHidden = [],
  pinned = [],
  pageSize = 10
}: DataTableProps<T>) {
  const { t } = useTranslation();
  const f = useFormat();
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [globalFilter, setGlobalFilter] = useState('');
  const [columnFilters, setColumnFilters] = useState<ColumnFiltersState>(initialFilters);
  const [columnVisibility, setColumnVisibility] = useState<ColumnVisibilityState>(() =>
    Object.fromEntries(initialHidden.map((id) => [id, false]))
  );
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});

  const selectColumn = useMemo<ColumnDef<T>>(
    () => ({
      id: 'select',
      size: 44,
      enableSorting: false,
      enableHiding: false,
      header: ({ table }) => (
        <label className={CHECK_HIT}>
          <input
            type="checkbox"
            aria-label={t('table.selectAll')}
            className="size-4 accent-[var(--color-accent)] sm:size-3.5"
            checked={table.getIsAllPageRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected();
            }}
            onChange={table.getToggleAllPageRowsSelectedHandler()}
          />
        </label>
      ),

      cell: ({ row }) => (
        // The label widens the tap area without making the box bigger; the row click ignores labels.
        <label className={CHECK_HIT}>
          <input
            type="checkbox"
            aria-label={t('table.selectRow')}
            onKeyDown={(e) => e.stopPropagation()}
            className="size-4 accent-[var(--color-accent)] sm:size-3.5"
            checked={row.getIsSelected()}
            onClick={(e) => e.stopPropagation()}
            onChange={row.getToggleSelectedHandler()}
          />
        </label>
      )
    }),
    [t]
  );

  const allColumns = useMemo(() => [selectColumn, ...columns], [selectColumn, columns]);
  const pinnedKey = pinned.join();
  const columnPinning = useMemo(
    () => ({ start: ['select', ...pinnedKey.split(',').filter(Boolean)], end: [] }),
    [pinnedKey]
  );

  const table = useTable({
    features,
    data,
    columns: allColumns,
    getRowId,
    state: {
      sorting,
      globalFilter,
      columnFilters,
      columnVisibility,
      rowSelection,
      columnPinning
    },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    globalFilterFn: (row, _columnId, value: string) => {
      return row.getAllCells().some((cell) => {
        const meta = cell.column.columnDef.meta;
        if (cell.column.id === 'select' || meta?.noExport) return false;
        const text = meta?.exportValue ? meta.exportValue(row.original) : cell.getValue();
        const extra = meta?.searchValue ? meta.searchValue(row.original) : '';
        // Each value on its own, so a phone's digits never run into the next value's.
        return matchesSearch(String(text ?? ''), value) || (extra !== '' && matchesSearch(extra, value));
      });
    },
    getColumnCanGlobalFilter: () => true,
    initialState: { pagination: { pageIndex: 0, pageSize } }
  });

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const filteredCount = table.getFilteredRowModel().rows.length;
  const { pageIndex, pageSize: size } = table.state.pagination;
  const hasFilters = globalFilter !== '' || columnFilters.length > 0;

  const buildExport = (): TableExport => {
    const cols = table.getVisibleLeafColumns().filter((c) => c.id !== 'select' && !c.columnDef.meta?.noExport);
    const rows = selectedRows.length ? table.getSelectedRowModel().rows : table.getFilteredRowModel().rows;
    return {
      name: exportName,
      title: exportTitle ?? exportName,
      rtl: f.isRtl,
      headers: cols.map((c) => c.columnDef.meta?.label ?? c.id),
      rows: rows.map((r) =>
        cols.map(
          (c) =>
            (c.columnDef.meta?.exportValue
              ? c.columnDef.meta.exportValue(r.original)
              : r.getValue<string | number>(c.id)) ?? ''
        )
      )
    };
  };

  const exportMenu = (label: string, size: 'sm' | 'xs') => (
    <Popover
      className="w-52"
      trigger={({ toggle, open }) => (
        <Button
          size={size}
          variant="secondary"
          icon={<DownloadIcon />}
          onClick={toggle}
          aria-expanded={open}
          disabledReason={canExport ? undefined : t('common.noPermission')}
        >
          <span className={size === 'sm' ? 'hidden sm:inline' : undefined}>{label}</span>
        </Button>
      )}
    >
      {(close) => (
        <>
          <MenuItem
            icon={<FileTextIcon />}
            onClick={() => {
              exportCsv(buildExport());
              close();
            }}
          >
            CSV
          </MenuItem>
          <MenuItem
            icon={<FileSpreadsheetIcon />}
            onClick={() => {
              exportXlsx(buildExport());
              close();
            }}
          >
            Excel
          </MenuItem>
          <MenuItem
            icon={<PrinterIcon />}
            onClick={() => {
              printTable(buildExport());
              close();
            }}
          >
            PDF
          </MenuItem>
        </>
      )}
    </Popover>
  );

  return (
    <div className={cn('overflow-hidden', !flush && 'rounded-xl border border-line bg-surface shadow-card')}>
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
        <div className="w-full sm:w-72">
          <Input
            icon={<SearchIcon />}
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder={searchPlaceholder ?? t('common.search')}
            aria-label={searchPlaceholder ?? t('common.search')}
            className="h-8"
          />
        </div>
        {filters.map((flt) => {
          const value = (columnFilters.find((c) => c.id === flt.columnId)?.value as string | undefined) ?? '';
          return (
            <Select
              key={flt.columnId}
              aria-label={flt.label}
              value={value}
              className="h-8 min-w-0 text-[13px]"
              wrapperClassName="min-w-[8rem] flex-1 sm:flex-none"
              onChange={(e) => table.getColumn(flt.columnId)?.setFilterValue(e.target.value || undefined)}
            >
              <option value="">{flt.label}</option>
              {flt.options.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          );
        })}
        {hasFilters && (
          <Button
            variant="ghost"
            size="sm"
            icon={<XIcon />}
            onClick={() => {
              setGlobalFilter('');
              setColumnFilters([]);
            }}
          >
            {t('table.clearFilters')}
          </Button>
        )}
        <div className="ms-auto flex items-center gap-2">
          <Popover
            className="w-56"
            trigger={({ toggle, open }) => (
              <Button size="sm" variant="secondary" icon={<Columns3Icon />} onClick={toggle} aria-expanded={open}>
                <span className="hidden sm:inline">{t('table.columns')}</span>
              </Button>
            )}
          >
            {() => (
              <>
                <MenuLabel>{t('table.toggleColumns')}</MenuLabel>
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.getCanHide())
                  .map((c) => (
                    <label
                      key={c.id}
                      className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] hover:bg-surface-2"
                    >
                      <input
                        type="checkbox"
                        className="size-3.5 accent-[var(--color-accent)]"
                        checked={c.getIsVisible()}
                        onChange={c.getToggleVisibilityHandler()}
                      />
                      {c.columnDef.meta?.label ?? c.id}
                    </label>
                  ))}
              </>
            )}
          </Popover>
          {importEntity && <TableImportButton entities={[importEntity].flat()} />}
          {toolbar}
          {exportMenu(t('common.export'), 'sm')}
        </div>
      </div>

      {/* Bulk actions bar */}
      {selectedRows.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-line bg-primary-soft px-3 py-2">
          <span className="text-[13px] font-medium text-accent">
            {t('table.selected', { count: selectedRows.length })}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions?.(selectedRows, () => setRowSelection({}))}
            {exportMenu(t('table.exportSelected'), 'xs')}
          </div>
          <Button variant="ghost" size="xs" className="ms-auto" onClick={() => setRowSelection({})}>
            {t('table.clearSelection')}
          </Button>
        </div>
      )}

      {isError ? (
        <ErrorState onRetry={onRetry} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-separate border-spacing-0 text-[13px]">
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => {
                    const col = header.column;
                    const isPinned = col.getIsPinned() === 'start';
                    const sorted = col.getIsSorted();
                    return (
                      <th
                        key={header.id}
                        scope="col"
                        style={{
                          width: col.id === 'select' ? 44 : undefined,
                          insetInlineStart: isPinned ? col.getStart('start') : undefined
                        }}
                        className={cn(
                          'h-9 whitespace-nowrap border-b border-line bg-surface-2/60 px-3 text-start text-xs font-medium text-fg-subtle',
                          isPinned && 'sticky z-10 bg-surface-2',
                          col.columnDef.meta?.align === 'end' && 'text-end'
                        )}
                      >
                        {header.isPlaceholder ? null : col.getCanSort() ? (
                          <button
                            type="button"
                            onClick={col.getToggleSortingHandler()}
                            className={cn(
                              'inline-flex items-center gap-1 hover:text-fg',
                              col.columnDef.meta?.align === 'end' && 'flex-row-reverse'
                            )}
                          >
                            {flexRender(col.columnDef.header, header.getContext())}
                            {sorted === 'asc' ? (
                              <ArrowUpIcon className="size-3" />
                            ) : sorted === 'desc' ? (
                              <ArrowDownIcon className="size-3" />
                            ) : (
                              <ArrowUpDownIcon className="size-3 opacity-40" />
                            )}
                          </button>
                        ) : (
                          flexRender(col.columnDef.header, header.getContext())
                        )}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {isLoading
                ? Array.from({ length: 8 }).map((_, i) => (
                    <tr key={i}>
                      {table.getVisibleLeafColumns().map((c) => (
                        <td key={c.id} className="h-12 border-b border-line px-3">
                          <Skeleton className={cn('h-3.5', c.id === 'select' ? 'w-3.5' : 'w-3/4')} />
                        </td>
                      ))}
                    </tr>
                  ))
                : table.getRowModel().rows.map((row) => (
                    <tr
                      key={row.id}
                      onClick={
                        onRowClick
                          ? (e) => {
                              // Buttons, links and inputs inside a cell keep their own action.
                              const hit = (e.target as HTMLElement).closest(
                                'button, a, input, select, textarea, label, [role="menuitem"], [data-no-row-click]'
                              );
                              if (hit && e.currentTarget.contains(hit)) return;
                              onRowClick(row.original);
                            }
                          : undefined
                      }
                      onKeyDown={
                        onRowClick
                          ? (e) => {
                              if (e.key === 'Enter' && e.target === e.currentTarget) onRowClick(row.original);
                            }
                          : undefined
                      }
                      tabIndex={onRowClick ? 0 : undefined}
                      className={cn(
                        'group transition-colors',
                        onRowClick && 'cursor-pointer',
                        row.getIsSelected() ? 'bg-primary-soft/60' : 'hover:bg-surface-2/60'
                      )}
                    >
                      {row.getVisibleCells().map((cell) => {
                        const isPinned = cell.column.getIsPinned() === 'start';
                        return (
                          <td
                            key={cell.id}
                            style={{ insetInlineStart: isPinned ? cell.column.getStart('start') : undefined }}
                            className={cn(
                              'h-12 whitespace-nowrap border-b border-line px-3 text-fg',
                              isPinned && 'sticky z-[5] bg-surface group-hover:bg-surface-2',
                              cell.column.columnDef.meta?.align === 'end' && 'text-end tabular-nums'
                            )}
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
            </tbody>
          </table>
          {!isLoading &&
            filteredCount === 0 &&
            (emptyState && !hasFilters ? (
              emptyState
            ) : (
              <EmptyState
                icon={SearchXIcon}
                title={t('table.noResults')}
                description={t('table.noResultsBody')}
                action={
                  <Button
                    size="sm"
                    onClick={() => {
                      setGlobalFilter('');
                      setColumnFilters([]);
                    }}
                  >
                    {t('table.clearFilters')}
                  </Button>
                }
              />
            ))}
        </div>
      )}

      {/* Pagination */}
      {!isError && filteredCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 text-xs text-fg-subtle">
          <span className="tabular-nums">
            {t('table.showing', {
              from: f.number(pageIndex * size + 1),
              to: f.number(Math.min((pageIndex + 1) * size, filteredCount)),
              total: f.number(filteredCount)
            })}
          </span>
          <div className="flex items-center gap-2">
            <Select
              aria-label={t('table.rowsPerPage')}
              value={size}
              onChange={(e) => table.setPageSize(Number(e.target.value))}
              className="h-7 text-xs"
            >
              {[10, 20, 50].map((n) => (
                <option key={n} value={n}>
                  {t('table.perPage', { count: n })}
                </option>
              ))}
            </Select>
            <Button
              size="iconSm"
              variant="secondary"
              aria-label={t('table.previous')}
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <ChevronLeftIcon className="rtl:rotate-180" />
            </Button>
            <span className="tabular-nums">
              {f.number(pageIndex + 1)} / {f.number(table.getPageCount())}
            </span>
            <Button
              size="iconSm"
              variant="secondary"
              aria-label={t('table.next')}
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              <ChevronRightIcon className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
