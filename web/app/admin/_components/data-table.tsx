"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export type Column<T> = {
  key: string;
  header: string;
  align?: "left" | "right";
  render: (row: T, index: number) => ReactNode;
};

/** Server-side pagination (caller owns page state + total). */
export type ServerPagination = {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
};

/**
 * Shared admin table. Encapsulates the surface (bordered token chrome, header, skeleton rows,
 * empty, error+retry) and BOTH pagination modes so CRUD pages stop re-implementing table markup.
 *
 * - `pagination` (server): caller passes page/total/onPageChange.
 * - `pageSize` (client, no `pagination`): this component pages the already-fetched `rows` itself.
 */
export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading,
  skeletonRows = 6,
  empty,
  error,
  onRetry,
  pagination,
  pageSize,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T, index: number) => string;
  loading?: boolean;
  skeletonRows?: number;
  empty?: ReactNode;
  error?: { message: string } | null;
  onRetry?: () => void;
  pagination?: ServerPagination;
  pageSize?: number;
}) {
  const clientPaged = !!pageSize && !pagination;
  const [clientPage, setClientPage] = useState(1);

  // reset to page 1 when the row set changes identity (e.g. new fetch / filter)
  useEffect(() => {
    setClientPage(1);
  }, [rows]);

  const total = pagination ? pagination.total : rows.length;
  const size = pagination ? pagination.pageSize : pageSize ?? rows.length;
  const page = pagination ? pagination.page : clientPage;
  const onPageChange = pagination ? pagination.onPageChange : setClientPage;

  const view = clientPaged
    ? rows.slice((clientPage - 1) * (pageSize as number), clientPage * (pageSize as number))
    : rows;
  const totalPages = Math.max(1, Math.ceil(total / size));
  const showPager = total > size;

  return (
    <div>
      {error ? (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <span className="flex-1">{error.message}</span>
          {onRetry ? (
            <Button variant="outline" size="xs" onClick={onRetry}>
              重试
            </Button>
          ) : null}
        </div>
      ) : loading ? (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-card text-muted-foreground">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={cn("px-3 py-2 font-bold", c.align === "right" && "text-right")}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {Array.from({ length: skeletonRows }).map((_, r) => (
                <tr key={r}>
                  {columns.map((c) => (
                    <td key={c.key} className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-full" />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : view.length === 0 ? (
        <div className="rounded-lg border border-border bg-card py-12 text-center text-xs text-muted-foreground">
          {empty ?? "暂无数据。"}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-card text-muted-foreground">
              <tr>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    className={cn("px-3 py-2 font-bold", c.align === "right" && "text-right")}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-foreground">
              {view.map((row, i) => (
                <tr key={rowKey(row, i)} className="bg-background hover:bg-muted">
                  {columns.map((c) => (
                    <td
                      key={c.key}
                      className={cn("px-3 py-2.5", c.align === "right" && "text-right")}
                    >
                      {c.render(row, i)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showPager ? (
        <div className="mt-4 flex items-center justify-between text-xs text-muted-foreground">
          <div>
            共 {total} 条 · 第 {page} / {totalPages} 页
          </div>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onPageChange(page - 1)}
            >
              <ChevronLeft className="size-4" />
              上一页
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => onPageChange(page + 1)}
            >
              下一页
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
