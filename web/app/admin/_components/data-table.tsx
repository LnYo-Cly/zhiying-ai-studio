"use client";

import { useState, type KeyboardEvent, type ReactNode } from "react";
import {
  type ColumnDef,
  type ExpandedState,
  type Row,
  type SortingState,
  type VisibilityState,
  flexRender,
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

/**
 * TanStack-Table-backed admin data table (Linear-density).
 * Built-in: global search (client), column visibility, header sorting, page-size selector,
 * pagination, loading skeleton, empty, error+retry. Optional: manual(server) pagination,
 * expandable rows, a leading toolbar slot (tabs/server-search) and row keyboard nav
 * (j/k move, x mark, Enter activates -> onRowActivate or expand).
 */
export function DataTable<TData>({
  columns,
  data,
  searchPlaceholder,
  showSearch = true,
  loading,
  emptyMessage = "暂无数据。",
  pageSize = 10,
  toolbar,
  toolbarLeft,
  error,
  onRetry,
  manual,
  page,
  pageCount,
  total,
  onPageChange,
  getRowId,
  renderExpanded,
  onRowActivate,
}: {
  columns: ColumnDef<TData>[];
  data: TData[];
  searchPlaceholder?: string;
  showSearch?: boolean;
  loading?: boolean;
  emptyMessage?: ReactNode;
  pageSize?: number;
  toolbar?: ReactNode;
  toolbarLeft?: ReactNode;
  error?: { message: string } | null;
  onRetry?: () => void;
  manual?: boolean;
  page?: number;
  pageCount?: number;
  total?: number;
  onPageChange?: (page: number, pageSize: number) => void;
  getRowId?: (row: TData) => string;
  renderExpanded?: (row: TData) => ReactNode;
  onRowActivate?: (row: TData) => void;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [globalFilter, setGlobalFilter] = useState("");
  const [expanded, setExpanded] = useState<ExpandedState>({});
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set());
  const expandable = !!renderExpanded;

  const controlledPagination = manual
    ? { pageIndex: Math.max(0, (page ?? 1) - 1), pageSize }
    : undefined;

  const table = useReactTable({
    data,
    columns,
    initialState: manual ? undefined : { pagination: { pageSize } },
    state: {
      sorting,
      columnVisibility,
      globalFilter,
      expanded,
      ...(controlledPagination ? { pagination: controlledPagination } : {}),
    },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setColumnVisibility,
    onGlobalFilterChange: setGlobalFilter,
    onExpandedChange: setExpanded,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    ...(manual
      ? {
          manualPagination: true,
          pageCount: pageCount ?? -1,
          onPaginationChange: (updater) => {
            const next =
              typeof updater === "function"
                ? updater(table?.getState?.().pagination ?? { pageIndex: 0, pageSize })
                : updater;
            onPageChange?.(next.pageIndex + 1, next.pageSize);
          },
        }
      : { getPaginationRowModel: getPaginationRowModel() }),
    ...(expandable
      ? { getExpandedRowModel: getExpandedRowModel(), getRowId }
      : {}),
  });

  const filteredCount = manual ? (total ?? data.length) : table.getFilteredRowModel().rows.length;
  const colCount = columns.length;

  function toggleMarked(id: string) {
    setMarked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // Row-scoped keys (list focus domain only): j/k move focus, x marks, Enter activates.
  function onBodyKeyDown(event: KeyboardEvent<HTMLTableSectionElement>) {
    const key = event.key;
    if (key !== "j" && key !== "k" && key !== "x" && key !== "Enter") return;
    const target = event.target as HTMLElement;
    const tr = target.closest<HTMLTableRowElement>("tr[data-admin-row]");
    if (!tr) return;
    const rows = Array.from(
      tr.parentElement?.querySelectorAll<HTMLTableRowElement>("tr[data-admin-row]") ?? [],
    );
    const index = rows.indexOf(tr);
    if (index < 0) return;
    if (key === "j" || key === "k") {
      event.preventDefault();
      rows[index + (key === "j" ? 1 : -1)]?.focus();
      return;
    }
    if (target !== tr) return;
    const row = table.getRowModel().rows[index];
    if (!row) return;
    event.preventDefault();
    if (key === "x") {
      toggleMarked(row.id);
      return;
    }
    if (expandable) row.toggleExpanded();
    else onRowActivate?.(row.original);
  }

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
        <span className="flex-1">{error.message}</span>
        {onRetry ? (
          <Button variant="outline" size="xs" onClick={onRetry}>
            重试
          </Button>
        ) : null}
      </div>
    );
  }

  const pg = table.getState().pagination;

  return (
    <div>
      {/* toolbar: leading (tabs/server-search) + global search + extra + column visibility */}
      <div className="flex flex-wrap items-center gap-2 pb-2">
        {toolbarLeft}
        {showSearch ? (
          <div className="flex h-8 min-w-[180px] flex-1 items-center gap-2 rounded-md border border-border/60 bg-background px-2.5 transition-colors focus-within:border-ring focus-within:ring-1 focus-within:ring-ring">
            <Search className="size-3.5 shrink-0 text-muted-foreground" />
            <Input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder ?? "搜索…"}
              className="h-7 border-0 bg-transparent px-0 text-[13px] shadow-none focus-visible:border-transparent focus-visible:ring-0 dark:bg-transparent"
            />
          </div>
        ) : null}
        {toolbar}
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            列
            <ChevronDown className="size-3.5" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>显示列</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {table
                .getAllLeafColumns()
                .filter((c) => c.getCanHide())
                .map((col) => (
                  <DropdownMenuCheckboxItem
                    key={col.id}
                    checked={col.getIsVisible()}
                    onCheckedChange={(v) => col.toggleVisibility(!!v)}
                  >
                    {typeof col.columnDef.header === "string" ? col.columnDef.header : col.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* table */}
      <div className="overflow-x-auto rounded-md border border-border/60">
        <table className="w-full text-left text-[13px]">
          <thead className="border-b border-border/60 bg-muted/40 text-xs font-medium text-muted-foreground">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      className="h-8 px-3 font-medium"
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : header.column.getCanSort() ? "none" : undefined}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="flex w-full items-center gap-1 rounded-sm text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <SortMark dir={header.column.getIsSorted()} />
                        </button>
                      ) : (
                        <div className="flex items-center gap-1">
                          {flexRender(header.column.columnDef.header, header.getContext())}
                        </div>
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border/50 text-foreground" onKeyDown={onBodyKeyDown}>
            {loading && table.getRowModel().rows.length === 0 ? (
              Array.from({ length: 6 }).map((_, r) => (
                <tr key={r}>
                  {Array.from({ length: colCount }).map((__, c) => (
                    <td key={c} className="h-9 px-3 py-2">
                      <Skeleton className="h-3.5 w-full" />
                    </td>
                  ))}
                </tr>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-3 py-10 text-center text-xs text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <RowView
                  key={row.id}
                  row={row}
                  expandable={expandable}
                  marked={marked.has(row.id)}
                  activatable={expandable || !!onRowActivate}
                  renderExpanded={renderExpanded}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* footer: total + page-size selector + pager */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span>共 {filteredCount} 条</span>
          <DropdownMenu>
            <DropdownMenuTrigger render={<Button variant="outline" size="xs" />}>
              每页 {pg.pageSize}
              <ChevronDown className="size-3" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start">
              {[10, 20, 50].map((s) => (
                <DropdownMenuItem
                  key={s}
                  className={cn(pg.pageSize === s && "font-medium text-foreground")}
                  onClick={() => table.setPageSize(s)}
                >
                  每页 {s}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="flex items-center gap-2">
          <span>
            第 {pg.pageIndex + 1} / {table.getPageCount() || 1} 页
          </span>
          <Button variant="outline" size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}>
            <ChevronLeft className="size-3.5" />
            上一页
          </Button>
          <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            下一页
            <ChevronRight className="size-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function RowView<TData>({
  row,
  expandable,
  marked,
  activatable,
  renderExpanded,
}: {
  row: Row<TData>;
  expandable: boolean;
  marked: boolean;
  activatable: boolean;
  renderExpanded?: (row: TData) => ReactNode;
}) {
  const open = expandable && row.getIsExpanded();
  return (
    <>
      <tr
        data-admin-row=""
        tabIndex={row.index === 0 ? 0 : -1}
        className={cn(
          "group/row h-9 bg-background transition-colors hover:bg-muted/30 focus:bg-muted/50 focus:outline-none",
          expandable && "cursor-pointer",
          marked && "bg-accent/50 hover:bg-accent/50",
        )}
        onClick={expandable ? () => row.toggleExpanded() : undefined}
        {...(expandable ? { role: "button", "aria-expanded": open } : activatable ? { role: "button" } : {})}
      >
        {row.getVisibleCells().map((cell) => (
          <td key={cell.id} className="px-3 py-2">
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </td>
        ))}
      </tr>
      {open && renderExpanded ? (
        <tr>
          <td colSpan={row.getVisibleCells().length} className="bg-muted/20 px-3 py-3">
            {renderExpanded(row.original)}
          </td>
        </tr>
      ) : null}
    </>
  );
}

function SortMark({ dir }: { dir: false | "asc" | "desc" }) {
  if (dir === "asc") return <span className="text-foreground">↑</span>;
  if (dir === "desc") return <span className="text-foreground">↓</span>;
  return <span className="opacity-30">↕</span>;
}
