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
 * TanStack-Table-backed admin data table.
 * Built-in: global search (client), column visibility, header sorting, page-size selector,
 * pagination, loading skeleton, empty, error+retry. Optional: manual(server) pagination,
 * expandable rows, and a leading toolbar slot (tabs/server-search).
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
  // server/manual pagination
  manual,
  page,
  pageCount,
  total,
  onPageChange,
  // expanding
  getRowId,
  renderExpanded,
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
  page?: number; // 1-based, controlled (manual mode)
  pageCount?: number;
  total?: number; // total rows (manual mode, for "共 N 条")
  onPageChange?: (page: number, pageSize: number) => void; // 1-based page
  getRowId?: (row: TData) => string;
  renderExpanded?: (row: TData) => ReactNode;
}) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const [globalFilter, setGlobalFilter] = useState("");
  const [expanded, setExpanded] = useState<ExpandedState>({});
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

  if (error) {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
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
      <div className="flex flex-wrap items-center gap-2 pb-3">
        {toolbarLeft}
        {showSearch ? (
          <div className="flex h-8 min-w-[180px] flex-1 items-center gap-2 rounded-lg border border-input bg-card px-2.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50">
            <Search className="size-4 shrink-0 text-muted-foreground" />
            <Input
              value={globalFilter}
              onChange={(e) => setGlobalFilter(e.target.value)}
              placeholder={searchPlaceholder ?? "搜索…"}
              className="h-7 border-0 bg-transparent px-0 text-xs shadow-none focus-visible:border-transparent focus-visible:ring-0"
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
      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-card text-muted-foreground">
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      className="px-3 py-2 font-bold"
                      aria-sort={sorted === "asc" ? "ascending" : sorted === "desc" ? "descending" : header.column.getCanSort() ? "none" : undefined}
                    >
                      {header.isPlaceholder ? null : header.column.getCanSort() ? (
                        <button
                          type="button"
                          className="flex w-full items-center gap-1 text-left"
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
          <tbody className="divide-y divide-border text-foreground">
            {loading && table.getRowModel().rows.length === 0 ? (
              Array.from({ length: 6 }).map((_, r) => (
                <tr key={r}>
                  {Array.from({ length: colCount }).map((__, c) => (
                    <td key={c} className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-full" />
                    </td>
                  ))}
                </tr>
              ))
            ) : table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="px-3 py-12 text-center text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => <RowView key={row.id} row={row} expandable={expandable} renderExpanded={renderExpanded} />)
            )}
          </tbody>
        </table>
      </div>

      {/* footer: total + page-size selector + pager */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 text-xs text-muted-foreground">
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
                  className={cn(pg.pageSize === s && "font-bold")}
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
            <ChevronLeft className="size-4" />
            上一页
          </Button>
          <Button variant="outline" size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}>
            下一页
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function RowView<TData>({
  row,
  expandable,
  renderExpanded,
}: {
  row: Row<TData>;
  expandable: boolean;
  renderExpanded?: (row: TData) => ReactNode;
}) {
  const open = expandable && row.getIsExpanded();
  return (
    <>
      <tr
        className={cn("bg-background hover:bg-muted", expandable && "cursor-pointer")}
        onClick={expandable ? () => row.toggleExpanded() : undefined}
        {...(expandable ? { tabIndex: 0, role: "button", "aria-expanded": open, onKeyDown: (event: KeyboardEvent<HTMLTableRowElement>) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); row.toggleExpanded(); } } } : {})}
      >
        {row.getVisibleCells().map((cell) => (
          <td key={cell.id} className="px-3 py-2.5">
            {flexRender(cell.column.columnDef.cell, cell.getContext())}
          </td>
        ))}
      </tr>
      {open && renderExpanded ? (
        <tr>
          <td colSpan={row.getVisibleCells().length} className="bg-background px-3 py-3">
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
