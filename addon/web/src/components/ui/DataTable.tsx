import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, ChevronLeft, ChevronRight, Columns3, Search } from "lucide-react";

export type DataTableProps<T> = {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  /** localStorage key for column visibility + widths */
  storageKey?: string;
  globalFilter?: string;
  onGlobalFilterChange?: (v: string) => void;
  searchPlaceholder?: string;
  toolbarLeft?: ReactNode;
  toolbarRight?: ReactNode;
  onRowClick?: (row: T) => void;
  empty?: ReactNode;
  pageSize?: number;
  getRowId?: (row: T) => string;
};

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function DataTable<T>({
  data,
  columns,
  storageKey,
  globalFilter: controlledFilter,
  onGlobalFilterChange,
  searchPlaceholder = "检索…",
  toolbarLeft,
  toolbarRight,
  onRowClick,
  empty,
  pageSize = 20,
  getRowId,
}: DataTableProps<T>) {
  const visKey = storageKey ? `${storageKey}:cols` : "";
  const sizeKey = storageKey ? `${storageKey}:sizes` : "";

  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() =>
    visKey ? loadJson(visKey, {}) : {},
  );
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() =>
    sizeKey ? loadJson(sizeKey, {}) : {},
  );
  const [innerFilter, setInnerFilter] = useState("");
  const globalFilter = controlledFilter ?? innerFilter;
  const setGlobalFilter = onGlobalFilterChange ?? setInnerFilter;

  useEffect(() => {
    if (visKey) localStorage.setItem(visKey, JSON.stringify(columnVisibility));
  }, [visKey, columnVisibility]);
  useEffect(() => {
    if (sizeKey) localStorage.setItem(sizeKey, JSON.stringify(columnSizing));
  }, [sizeKey, columnSizing]);

  const cols = useMemo(() => columns, [columns]);

  const table = useReactTable({
    data,
    columns: cols,
    state: { sorting, columnVisibility, columnSizing, globalFilter },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnSizingChange: setColumnSizing,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    columnResizeMode: "onChange",
    enableColumnResizing: true,
    getRowId: getRowId as ((originalRow: T, index: number) => string) | undefined,
    initialState: { pagination: { pageSize } },
  });

  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const pageIndex = table.getState().pagination.pageIndex;

  return (
    <div className="dt">
      <div className="dt-toolbar">
        <div className="dt-toolbar-left">
          <label className="dt-search">
            <Search size={15} />
            <input
              value={globalFilter ?? ""}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder}
            />
          </label>
          {toolbarLeft}
        </div>
        <div className="dt-toolbar-right">
          {toolbarRight}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="btn ghost">
                <Columns3 size={15} /> 列
                <ChevronDown size={14} />
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content className="rdx-content dt-col-menu" align="end" sideOffset={6}>
                {table
                  .getAllLeafColumns()
                  .filter((c) => c.getCanHide())
                  .map((c) => (
                    <DropdownMenu.CheckboxItem
                      key={c.id}
                      className="rdx-item"
                      checked={c.getIsVisible()}
                      onCheckedChange={(v) => c.toggleVisibility(!!v)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {typeof c.columnDef.header === "string" ? c.columnDef.header : c.id}
                    </DropdownMenu.CheckboxItem>
                  ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      </div>

      <div className="table-card dt-scroll">
        <table className="data-table dt-table" style={{ width: table.getCenterTotalSize() }}>
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((h) => (
                  <th
                    key={h.id}
                    style={{ width: h.getSize(), position: "relative" }}
                    className={h.column.getCanSort() ? "dt-sortable" : undefined}
                    onClick={h.column.getToggleSortingHandler()}
                  >
                    <div className="dt-th-inner">
                      {h.isPlaceholder ? null : flexRender(h.column.columnDef.header, h.getContext())}
                      {{
                        asc: " ↑",
                        desc: " ↓",
                      }[h.column.getIsSorted() as string] ?? null}
                    </div>
                    {h.column.getCanResize() ? (
                      <div
                        className={`dt-resizer${h.column.getIsResizing() ? " active" : ""}`}
                        onMouseDown={h.getResizeHandler()}
                        onTouchStart={h.getResizeHandler()}
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : null}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={Math.max(1, table.getVisibleLeafColumns().length)} className="empty-cell">
                  {empty ?? "暂无数据"}
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className={onRowClick ? "click-row" : undefined}
                  onClick={() => onRowClick?.(row.original)}
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} style={{ width: cell.column.getSize() }}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="dt-pager">
        <span className="muted">
          共 {table.getFilteredRowModel().rows.length} 条 · 第 {pageIndex + 1}/{Math.max(1, pageCount)} 页
        </span>
        <div className="row-gap">
          <select
            className="input dt-page-size"
            value={table.getState().pagination.pageSize}
            onChange={(e) => table.setPageSize(Number(e.target.value))}
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}/页
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn ghost"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft size={16} />
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
