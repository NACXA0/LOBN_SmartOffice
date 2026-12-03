import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnSizingState,
  type RowSelectionState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronsLeft,
  ChevronsRight,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Inbox,
  MoreHorizontal,
  RefreshCw,
  Rows3,
  Search,
  X,
} from "lucide-react";
import { Segmented } from "@/components/ui/Toolbar";

export type ColAlign = "left" | "right" | "center";

export type FilterChip = {
  id: string;
  label: string;
  onClear: () => void;
};

export type DataTableProps<T> = {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  storageKey?: string;
  globalFilter?: string;
  onGlobalFilterChange?: (v: string) => void;
  searchPlaceholder?: string;
  toolbarLeft?: ReactNode;
  toolbarRight?: ReactNode;
  onRowClick?: (row: T) => void;
  /** 首次空库引导（无搜索/筛选时） */
  empty?: ReactNode;
  /** 有筛选条件但结果为空 */
  emptyFiltered?: ReactNode;
  pageSize?: number;
  getRowId?: (row: T) => string;
  loading?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  /** 行内高频操作（始终可见） */
  rowActions?: (row: T) => ReactNode;
  /** 行内低频操作 →「更多」 */
  rowMoreActions?: (row: T) => { label: string; onClick: () => void; danger?: boolean }[];
  /** 已生效筛选摘要，可逐项清除 */
  filterChips?: FilterChip[];
  onClearAllFilters?: () => void;
  /** 多选 + 批量条（仅选中时出现） */
  enableSelection?: boolean;
  batchActions?: (selected: T[], clear: () => void) => ReactNode;
  /** 是否存在外部筛选（分段/状态等），用于区分空态 */
  hasExternalFilter?: boolean;
};

declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData, TValue> {
    align?: ColAlign;
    pin?: "left" | "right";
    /** secondary 默认隐藏，可在列菜单打开 */
    tier?: "core" | "aux" | "secondary";
  }
}

function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function IconTip({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tooltip" side="bottom" sideOffset={6}>
          {label}
          <Tooltip.Arrow style={{ fill: "#0a0e13" }} />
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

const PAGE_SIZES = [10, 20, 50, 100] as const;

function alignClass(align?: ColAlign) {
  if (align === "right") return "dt-align-right";
  if (align === "center") return "dt-align-center";
  return "dt-align-left";
}

export function DataTable<T>({
  data,
  columns,
  storageKey,
  globalFilter: controlledFilter,
  onGlobalFilterChange,
  searchPlaceholder = "搜索",
  toolbarLeft,
  toolbarRight,
  onRowClick,
  empty,
  emptyFiltered,
  pageSize = 20,
  getRowId,
  loading,
  onRefresh,
  refreshing,
  rowActions,
  rowMoreActions,
  filterChips,
  onClearAllFilters,
  enableSelection,
  batchActions,
  hasExternalFilter,
}: DataTableProps<T>) {
  const visKey = storageKey ? `${storageKey}:cols` : "";
  const sizeKey = storageKey ? `${storageKey}:sizes` : "";
  const densKey = storageKey ? `${storageKey}:density` : "";
  const sortKey = storageKey ? `${storageKey}:sort` : "";
  const pageKey = storageKey ? `${storageKey}:pageSize` : "";

  const secondaryDefaults = useMemo(() => {
    const v: VisibilityState = {};
    for (const c of columns) {
      const id = (c.id || ("accessorKey" in c ? String(c.accessorKey) : "")) as string;
      if (!id) continue;
      if (c.meta?.tier === "secondary") v[id] = false;
    }
    return v;
  }, [columns]);

  const [sorting, setSorting] = useState<SortingState>(() =>
    sortKey ? loadJson(sortKey, []) : [],
  );
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() =>
    visKey ? { ...secondaryDefaults, ...loadJson(visKey, {}) } : secondaryDefaults,
  );
  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() =>
    sizeKey ? loadJson(sizeKey, {}) : {},
  );
  const [density, setDensity] = useState<"comfortable" | "compact">(() =>
    densKey ? loadJson(densKey, "comfortable") : "comfortable",
  );
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [innerFilter, setInnerFilter] = useState("");
  const globalFilter = controlledFilter ?? innerFilter;
  const setGlobalFilter = onGlobalFilterChange ?? setInnerFilter;
  const [initPageSize] = useState(() =>
    pageKey ? Number(loadJson(pageKey, pageSize)) || pageSize : pageSize,
  );

  useEffect(() => {
    if (visKey) localStorage.setItem(visKey, JSON.stringify(columnVisibility));
  }, [visKey, columnVisibility]);
  useEffect(() => {
    if (sizeKey) localStorage.setItem(sizeKey, JSON.stringify(columnSizing));
  }, [sizeKey, columnSizing]);
  useEffect(() => {
    if (densKey) localStorage.setItem(densKey, JSON.stringify(density));
  }, [densKey, density]);
  useEffect(() => {
    if (sortKey) localStorage.setItem(sortKey, JSON.stringify(sorting));
  }, [sortKey, sorting]);

  const cols = useMemo(() => {
    const out: ColumnDef<T, unknown>[] = [];
    if (enableSelection) {
      out.push({
        id: "__select",
        header: ({ table: t }) => (
          <input
            type="checkbox"
            className="dt-check"
            checked={t.getIsAllPageRowsSelected()}
            ref={(el) => {
              if (el) el.indeterminate = t.getIsSomePageRowsSelected() && !t.getIsAllPageRowsSelected();
            }}
            onChange={t.getToggleAllPageRowsSelectedHandler()}
            aria-label="全选本页"
            onClick={(e) => e.stopPropagation()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            className="dt-check"
            checked={row.getIsSelected()}
            disabled={!row.getCanSelect()}
            onChange={row.getToggleSelectedHandler()}
            aria-label="选择行"
            onClick={(e) => e.stopPropagation()}
          />
        ),
        size: 44,
        minSize: 44,
        maxSize: 48,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        meta: { align: "center", pin: "left", tier: "core" },
      });
    }
    out.push(...columns);
    if (rowActions || rowMoreActions) {
      out.push({
        id: "__actions",
        header: "",
        size: 120,
        minSize: 88,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        meta: { align: "right", pin: "right", tier: "core" },
        cell: ({ row }) => {
          const more = rowMoreActions?.(row.original) || [];
          return (
            <div className="dt-row-actions" onClick={(e) => e.stopPropagation()}>
              {rowActions?.(row.original)}
              {more.length > 0 ? (
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button type="button" className="btn icon ghost" aria-label="更多" title="更多">
                      <MoreHorizontal size={15} />
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Portal>
                    <DropdownMenu.Content className="rdx-content" align="end" sideOffset={6}>
                      {more.map((a) => (
                        <DropdownMenu.Item
                          key={a.label}
                          className={`rdx-item${a.danger ? " danger" : ""}`}
                          onSelect={() => a.onClick()}
                        >
                          {a.label}
                        </DropdownMenu.Item>
                      ))}
                    </DropdownMenu.Content>
                  </DropdownMenu.Portal>
                </DropdownMenu.Root>
              ) : null}
            </div>
          );
        },
      });
    }
    return out;
  }, [columns, enableSelection, rowActions, rowMoreActions]);

  const table = useReactTable({
    data,
    columns: cols,
    state: { sorting, columnVisibility, columnSizing, globalFilter, rowSelection },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onColumnSizingChange: setColumnSizing,
    onGlobalFilterChange: setGlobalFilter,
    onRowSelectionChange: setRowSelection,
    enableRowSelection: !!enableSelection,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    columnResizeMode: "onChange",
    enableColumnResizing: true,
    defaultColumn: { minSize: 64, size: 140, maxSize: 640 },
    getRowId: getRowId as ((originalRow: T, index: number) => string) | undefined,
    initialState: { pagination: { pageSize: initPageSize } },
  });

  useEffect(() => {
    if (pageKey) localStorage.setItem(pageKey, JSON.stringify(table.getState().pagination.pageSize));
  }, [pageKey, table.getState().pagination.pageSize]);

  const rows = table.getRowModel().rows;
  const pageCount = table.getPageCount();
  const pageIndex = table.getState().pagination.pageIndex;
  const total = table.getFilteredRowModel().rows.length;
  const hasSearch = Boolean((globalFilter || "").trim());
  const chips = filterChips?.filter(Boolean) || [];
  const filteredEmpty = hasSearch || hasExternalFilter || chips.length > 0;
  const sizeSum = Math.max(1, table.getCenterTotalSize());
  const leafCols = table.getVisibleLeafColumns();
  const leafCount = leafCols.length;

  const selectedRows = table.getSelectedRowModel().rows.map((r) => r.original);
  const clearSelection = () => setRowSelection({});

  // sticky 左偏移：select + 左侧 pin 列累计
  const leftPins = leafCols.filter((c) => c.columnDef.meta?.pin === "left" || c.id === "__select");
  const leftOffset = (colId: string) => {
    let acc = 0;
    for (const c of leftPins) {
      if (c.id === colId) return acc;
      acc += c.getSize();
    }
    return 0;
  };

  return (
    <Tooltip.Provider delayDuration={280}>
      <div className={`dt dt-${density}`}>
        <div className="dt-toolbar">
          <div className="dt-toolbar-left">
            <label className="dt-search">
              <Search size={15} aria-hidden />
              <input
                value={globalFilter ?? ""}
                onChange={(e) => setGlobalFilter(e.target.value)}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
              />
              {hasSearch ? (
                <button
                  type="button"
                  className="dt-search-clear"
                  aria-label="清除"
                  onClick={() => setGlobalFilter("")}
                >
                  <X size={14} />
                </button>
              ) : null}
            </label>
            {toolbarLeft}
          </div>
          <div className="dt-toolbar-right">
            {toolbarRight}
            {onRefresh ? (
              <IconTip label="刷新">
                <button
                  type="button"
                  className="btn icon ghost"
                  aria-label="刷新"
                  disabled={refreshing}
                  onClick={onRefresh}
                >
                  <RefreshCw size={16} className={refreshing ? "spin" : undefined} />
                </button>
              </IconTip>
            ) : null}
            <IconTip label={density === "compact" ? "舒适行高" : "紧凑行高"}>
              <button
                type="button"
                className="btn icon ghost"
                aria-label="行高"
                onClick={() => setDensity((d) => (d === "compact" ? "comfortable" : "compact"))}
              >
                <Rows3 size={16} />
              </button>
            </IconTip>
            <DropdownMenu.Root>
              <IconTip label="列显示">
                <DropdownMenu.Trigger asChild>
                  <button type="button" className="btn icon ghost" aria-label="列显示">
                    <Columns3 size={16} />
                  </button>
                </DropdownMenu.Trigger>
              </IconTip>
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

        {(chips.length > 0 || hasSearch) && (
          <div className="dt-filter-bar">
            {hasSearch ? (
              <button type="button" className="dt-filter-chip" onClick={() => setGlobalFilter("")}>
                搜索「{globalFilter}」 <X size={12} />
              </button>
            ) : null}
            {chips.map((c) => (
              <button key={c.id} type="button" className="dt-filter-chip" onClick={c.onClear}>
                {c.label} <X size={12} />
              </button>
            ))}
            {onClearAllFilters || hasSearch ? (
              <button
                type="button"
                className="btn ghost dt-filter-clear"
                onClick={() => {
                  setGlobalFilter("");
                  onClearAllFilters?.();
                }}
              >
                清空
              </button>
            ) : null}
          </div>
        )}

        {enableSelection && selectedRows.length > 0 ? (
          <div className="dt-batch" role="region" aria-label="批量操作">
            <span className="dt-batch-count">已选 {selectedRows.length}</span>
            <div className="dt-batch-actions">
              {batchActions?.(selectedRows, clearSelection)}
              <button type="button" className="btn ghost" onClick={clearSelection}>
                取消选择
              </button>
            </div>
          </div>
        ) : null}

        <div className="table-card dt-scroll">
          <table className="data-table dt-table dt-table-fill">
            <colgroup>
              {leafCols.map((col) => {
                const pinned = col.columnDef.meta?.pin || col.id === "__select";
                // 固定列用像素宽，保证横向滚动时粘滞对齐；其余列按权重铺满
                if (pinned) {
                  return (
                    <col key={col.id} style={{ width: col.getSize(), minWidth: col.getSize() }} />
                  );
                }
                const flexSum = leafCols
                  .filter((c) => !(c.columnDef.meta?.pin || c.id === "__select"))
                  .reduce((s, c) => s + c.getSize(), 0) || sizeSum;
                return (
                  <col
                    key={col.id}
                    style={{ width: `${(col.getSize() / flexSum) * 100}%` }}
                  />
                );
              })}
            </colgroup>
            <thead>
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((h, hi) => {
                    const sorted = h.column.getIsSorted();
                    const canSort = h.column.getCanSort();
                    const canResize = h.column.getCanResize();
                    const last = hi === leafCount - 1;
                    const pin = h.column.columnDef.meta?.pin || (h.column.id === "__select" ? "left" : undefined);
                    const align = h.column.columnDef.meta?.align;
                    const style: CSSProperties = {};
                    if (pin === "left") {
                      style.left = leftOffset(h.column.id);
                      style.position = "sticky";
                      style.zIndex = 3;
                    }
                    if (pin === "right") {
                      style.right = 0;
                      style.position = "sticky";
                      style.zIndex = 3;
                    }
                    return (
                      <th
                        key={h.id}
                        style={style}
                        className={[
                          canSort ? "dt-sortable" : "",
                          canResize ? "dt-th-resizeable" : "",
                          pin === "left" ? "dt-pin-left" : "",
                          pin === "right" ? "dt-pin-right" : "",
                          alignClass(align),
                        ]
                          .filter(Boolean)
                          .join(" ")}
                        aria-sort={
                          sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : "none"
                        }
                      >
                        <button
                          type="button"
                          className="dt-th-btn"
                          disabled={!canSort}
                          onClick={h.column.getToggleSortingHandler()}
                        >
                          <span className="dt-th-label">
                            {h.isPlaceholder
                              ? null
                              : flexRender(h.column.columnDef.header, h.getContext())}
                          </span>
                          {canSort ? (
                            <span className="dt-sort-ico" aria-hidden>
                              {sorted === "asc" ? (
                                <ArrowUp size={13} />
                              ) : sorted === "desc" ? (
                                <ArrowDown size={13} />
                              ) : (
                                <ArrowUpDown size={13} />
                              )}
                            </span>
                          ) : null}
                        </button>
                        {canResize && !last ? (
                          <div
                            role="separator"
                            aria-orientation="vertical"
                            aria-label="拖拽调整列宽"
                            title="拖拽调整列宽"
                            className={`dt-resizer${h.column.getIsResizing() ? " active" : ""}`}
                            onMouseDown={h.getResizeHandler()}
                            onTouchStart={h.getResizeHandler()}
                            onDoubleClick={() => h.column.resetSize()}
                            onClick={(e) => e.stopPropagation()}
                          />
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody>
              {loading && rows.length === 0 ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={`sk-${i}`} className="dt-skeleton-row">
                    {leafCols.map((c) => (
                      <td key={c.id}>
                        <div className="dt-skeleton" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={Math.max(1, leafCount)} className="empty-cell">
                    <div className="dt-empty">
                      <Inbox size={28} strokeWidth={1.5} />
                      <span>
                        {filteredEmpty
                          ? emptyFiltered ?? "无匹配结果"
                          : empty ?? "暂无数据"}
                      </span>
                      {filteredEmpty && (onClearAllFilters || hasSearch) ? (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => {
                            setGlobalFilter("");
                            onClearAllFilters?.();
                          }}
                        >
                          清空筛选
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr
                    key={row.id}
                    className={[
                      onRowClick ? "click-row" : "",
                      row.getIsSelected() ? "dt-row-selected" : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    onClick={() => onRowClick?.(row.original)}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const pin =
                        cell.column.columnDef.meta?.pin ||
                        (cell.column.id === "__select" ? "left" : undefined);
                      const align = cell.column.columnDef.meta?.align;
                      const style: CSSProperties = {};
                      if (pin === "left") {
                        style.left = leftOffset(cell.column.id);
                        style.position = "sticky";
                        style.zIndex = 1;
                      }
                      if (pin === "right") {
                        style.right = 0;
                        style.position = "sticky";
                        style.zIndex = 1;
                      }
                      return (
                        <td
                          key={cell.id}
                          style={style}
                          className={[
                            pin === "left" ? "dt-pin-left" : "",
                            pin === "right" ? "dt-pin-right" : "",
                            alignClass(align),
                          ]
                            .filter(Boolean)
                            .join(" ")}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="dt-pager">
          <span className="muted dt-pager-meta">{total} 条</span>
          <div className="row-gap dt-pager-controls">
            <Segmented
              value={String(table.getState().pagination.pageSize)}
              onChange={(v) => table.setPageSize(Number(v))}
              options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            />
            <span className="muted mono">
              {pageIndex + 1}/{Math.max(1, pageCount)}
            </span>
            <IconTip label="首页">
              <button
                type="button"
                className="btn icon ghost"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.setPageIndex(0)}
                aria-label="首页"
              >
                <ChevronsLeft size={16} />
              </button>
            </IconTip>
            <IconTip label="上一页">
              <button
                type="button"
                className="btn icon ghost"
                disabled={!table.getCanPreviousPage()}
                onClick={() => table.previousPage()}
                aria-label="上一页"
              >
                <ChevronLeft size={16} />
              </button>
            </IconTip>
            <IconTip label="下一页">
              <button
                type="button"
                className="btn icon ghost"
                disabled={!table.getCanNextPage()}
                onClick={() => table.nextPage()}
                aria-label="下一页"
              >
                <ChevronRight size={16} />
              </button>
            </IconTip>
            <IconTip label="末页">
              <button
                type="button"
                className="btn icon ghost"
                disabled={!table.getCanNextPage()}
                onClick={() => table.setPageIndex(Math.max(0, pageCount - 1))}
                aria-label="末页"
              >
                <ChevronsRight size={16} />
              </button>
            </IconTip>
          </div>
        </div>
      </div>
    </Tooltip.Provider>
  );
}
