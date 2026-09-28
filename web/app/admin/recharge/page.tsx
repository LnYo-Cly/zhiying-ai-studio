"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download, LoaderCircle, Plus } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  closeOrder,
  exportOrdersCsv,
  listOrders,
  refundOrder,
  type OrderFilters,
  type OrderRow,
} from "@/lib/zhiying/admin/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
<<<<<<< HEAD
import { Popover, PopoverContent } from "@/components/ui/popover";
=======
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
>>>>>>> origin/master
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/components/ui/toast";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { DataTable } from "../_components/data-table";
<<<<<<< HEAD
import { AdminPageHeader } from "../_components/page-header";
=======
import { GrantCreditDialog } from "../_components/grant-credit-dialog";
>>>>>>> origin/master

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string; orders: OrderRow[]; total: number }
  | { status: "ok"; orders: OrderRow[]; total: number };

// 订单状态 -> Badge 变体；未命中按 outline 兜底
const STATUS: Record<string, "secondary" | "destructive" | "outline"> = {
  paid: "secondary",
  refunded: "destructive",
  failed: "destructive",
  closed: "outline",
  pending: "outline",
};

const ORDER_TABS = [
  { value: "all", label: "全部" },
  { value: "paid", label: "已支付" },
  { value: "pending", label: "待支付" },
  { value: "failed", label: "失败" },
  { value: "closed", label: "已关单" },
  { value: "refunded", label: "已退款" },
] as const;

const GATEWAY_OPTIONS = [{ value: "epay", label: "易支付" }] as const;

<<<<<<< HEAD
const ORDER_COLUMNS: ColumnDef<OrderRow>[] = [
  {
    accessorKey: "id",
    header: "订单 ID",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.id}</span>
    ),
  },
  {
    accessorKey: "userId",
    header: "用户",
    cell: ({ row }) => (
      <span className="font-mono text-xs text-muted-foreground">{row.original.userId}</span>
    ),
  },
  {
    accessorKey: "amountCents",
    header: "金额",
    cell: ({ row }) => `¥${(row.original.amountCents / 100).toFixed(2)}`,
  },
  {
    accessorKey: "credits",
    header: "积分",
    cell: ({ row }) => <span className="font-mono">{row.original.credits}</span>,
  },
  {
    accessorKey: "planId",
    header: "套餐",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.original.planId || "—"}</span>
    ),
  },
  {
    accessorKey: "status",
    header: "状态",
    cell: ({ row }) => (
      <Badge variant={STATUS[row.original.status] ?? "outline"}>{row.original.status}</Badge>
    ),
  },
  {
    accessorKey: "createdAt",
    header: "创建时间",
    cell: ({ row }) => (
      <span className="text-muted-foreground">
        {row.original.createdAt ? new Date(row.original.createdAt).toLocaleString("zh-CN") : "—"}
      </span>
    ),
  },
];
=======
const STATUS_LABEL: Record<string, string> = {
  paid: "已支付",
  pending: "待支付",
  failed: "失败",
  closed: "已关单",
  refunded: "已退款",
};

function orderColumns(onAction: (order: OrderRow, action: "close" | "refund") => void): ColumnDef<OrderRow>[] {
  return [
    {
      accessorKey: "id",
      header: "订单 ID",
      cell: ({ row }) => (
        <span className="font-mono text-[11px] text-muted-foreground">{row.original.id}</span>
      ),
    },
    {
      accessorKey: "userId",
      header: "用户",
      cell: ({ row }) => (
        <span className="font-mono text-xs text-muted-foreground">{row.original.userId}</span>
      ),
    },
    {
      accessorKey: "amountCents",
      header: "金额",
      cell: ({ row }) => `¥${(row.original.amountCents / 100).toFixed(2)}`,
    },
    {
      accessorKey: "credits",
      header: "积分",
      cell: ({ row }) => <span className="font-mono">{row.original.credits}</span>,
    },
    {
      accessorKey: "planId",
      header: "套餐",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.planId || "—"}</span>
      ),
    },
    {
      accessorKey: "gateway",
      header: "渠道",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.gateway}</span>
      ),
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={STATUS[row.original.status] ?? "outline"}>
          {STATUS_LABEL[row.original.status] ?? row.original.status}
        </Badge>
      ),
    },
    {
      accessorKey: "createdAt",
      header: "创建时间",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.createdAt ? new Date(row.original.createdAt).toLocaleString("zh-CN") : "—"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "操作",
      cell: ({ row }) => {
        const o = row.original;
        if (o.status === "pending") {
          return (
            <Button variant="ghost" size="sm" onClick={() => onAction(o, "close")}>
              关单
            </Button>
          );
        }
        if (o.status === "paid") {
          return (
            <Button variant="ghost" size="sm" onClick={() => onAction(o, "refund")}>
              标记退款
            </Button>
          );
        }
        return null;
      },
    },
  ];
}
>>>>>>> origin/master

export default function AdminRechargePage() {
  const [ordersState, setOrdersState] = useState<ListState>({ status: "loading" });
  const [statusTab, setStatusTab] = useState<(typeof ORDER_TABS)[number]["value"]>("all");
  const [gateway, setGateway] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [showGrant, setShowGrant] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ order: OrderRow; action: "close" | "refund" } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const filters = useCallback((): OrderFilters => ({
    status: statusTab === "all" ? undefined : statusTab,
    gateway: gateway || undefined,
    from: fromDate || undefined,
    to: toDate || undefined,
  }), [statusTab, gateway, fromDate, toDate]);

  const loadOrders = useCallback((): Promise<void> => {
    // Keep the last good table while refreshing; skeleton only on first load.
    setOrdersState((prev) => (prev.status === "ok" ? prev : { status: "loading" }));
    return listOrders({ ...filters(), page: 1, size: 100 })
      .then((page) => setOrdersState({ status: "ok", orders: page.items, total: page.total }))
      .catch((err: unknown) =>
        // ponytail: keep last good snapshot on transient failure instead of nulling
        setOrdersState((prev) => ({
          status: "error",
          message: err instanceof Error ? err.message : "加载订单列表失败。",
          orders: prev.status === "ok" ? prev.orders : [],
          total: prev.status === "ok" ? prev.total : 0,
        })),
      );
  }, [filters]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleExport() {
    setExporting(true);
    try {
      const { blob, total, limit, truncated } = await exportOrdersCsv(filters());
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `payment-orders-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      if (truncated) {
        toast.add({
          title: `导出已截断：共 ${total} 笔，仅导出前 ${limit} 笔`,
          description: "请缩小渠道/状态/日期筛选范围后重试。",
          type: "warning",
        });
      } else {
        toast.add({ title: `已导出 ${total} 笔订单`, type: "success" });
      }
    } catch (err: unknown) {
      toast.add({
        title: err instanceof Error ? err.message : "导出失败，请重试。",
        type: "error",
      });
    } finally {
      setExporting(false);
    }
  }

  async function handleAction() {
    if (!pendingAction) return;
    const { order, action } = pendingAction;
    setActionBusy(true);
    try {
      if (action === "close") await closeOrder(order.id);
      else await refundOrder(order.id);
      setPendingAction(null);
      toast.add({ title: action === "close" ? "订单已关单" : "订单已标记退款", type: "success" });
      await loadOrders();
    } catch (err: unknown) {
      toast.add({
        title: err instanceof Error ? err.message : "操作失败，请重试。",
        type: "error",
      });
    } finally {
      setActionBusy(false);
    }
  }

  const columns = useMemo(() => orderColumns((order, action) => setPendingAction({ order, action })), []);
  const rows = ordersState.status === "loading" ? [] : ordersState.orders;
  const total = ordersState.status === "loading" ? 0 : ordersState.total;

  return (
<<<<<<< HEAD
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="充值/订单" description="查看支付订单，或给用户补充积分。">
        <Button size="sm" onClick={openGrantDialog}>
          <Plus className="size-3.5" />
          补充值
        </Button>
      </AdminPageHeader>

      {actionOk ? <p className="mt-3 text-xs text-muted-foreground">{actionOk}</p> : null}

      <Dialog
        open={showDialog}
        onOpenChange={(open) => {
          if (submitting) return; // block close while submitting
          setShowDialog(open);
=======
    <div className="p-6">
      <p className="mb-4 text-xs text-muted-foreground">
        支付订单对账：渠道/状态/日期筛选，CSV 导出（上限 5000 行），待支付单可关单、已支付单可标记退款。
      </p>

      <GrantCreditDialog
        open={showGrant}
        onOpenChange={setShowGrant}
        onGranted={() => {
          toast.add({ title: "充值成功", type: "success" });
>>>>>>> origin/master
        }}
      />

<<<<<<< HEAD
      <div className="mt-3">
        <DataTable
          columns={ORDER_COLUMNS}
          data={filteredOrders}
          searchPlaceholder="搜索订单 ID / 用户…"
          loading={ordersState.status === "loading"}
          emptyMessage="暂无订单。"
          toolbarLeft={
            <Tabs value={statusTab} onValueChange={(value) => setStatusTab(value as typeof statusTab)}>
              <TabsList>
                {ORDER_TABS.map((tab) => (
                  <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                    {tab.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          }
          error={ordersState.status === "error" ? { message: ordersState.message } : null}
          onRetry={() => loadOrders()}
          pageSize={20}
        />
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-bold text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function userStatusVariant(status: string): "secondary" | "outline" {
  // ponytail: brand is monochrome — active/enabled reads as "on", everything else muted
  return status === "active" || status === "enabled" || status === "ok"
    ? "secondary"
    : "outline";
}

/** Email/displayName search -> pick a user row. Shows the selected user (not raw usr_ id). */
function UserPicker({
  selected,
  onSelect,
}: {
  selected: UserSummaryRow | null;
  onSelect: (u: UserSummaryRow | null) => void;
}) {
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<UserSummaryRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebounced(query), 250);
    return () => clearTimeout(t);
  }, [query]);

  useEffect(() => {
    const q = debounced.trim();
    if (!q) {
      setResults([]);
      setError("");
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError("");
    listUsers(q)
      .then((rows) => {
        if (!cancelled) setResults(rows.slice(0, 8));
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "搜索失败");
        setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-input bg-background px-3 py-1.5">
        <div className="min-w-0">
          <div className="truncate text-xs text-foreground">{selected.email}</div>
          <div className="truncate text-[11px] text-muted-foreground">
            {selected.displayName || "—"} · {selected.role}
          </div>
        </div>
        <button
          type="button"
          onClick={() => onSelect(null)}
          className="shrink-0 text-xs text-muted-foreground hover:text-foreground"
        >
          重选
        </button>
      </div>
    );
  }

  const showPanel = open && debounced.trim().length > 0;

  return (
    <div ref={anchorRef}>
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="输入邮箱或昵称搜索"
      />
      <Popover open={showPanel} onOpenChange={setOpen}>
        <PopoverContent
          anchor={anchorRef}
          align="start"
          className="max-h-72 w-(--anchor-width) gap-0 overflow-auto p-1"
        >
          {loading ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">搜索中…</div>
          ) : error ? (
            <div className="px-3 py-2 text-xs text-destructive">{error}</div>
          ) : results.length === 0 ? (
            <div className="px-3 py-2 text-xs text-muted-foreground">无匹配用户</div>
          ) : (
            results.map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() => {
                  onSelect(u);
                  setOpen(false);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between gap-2 rounded-sm px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs text-foreground">{u.email}</div>
                  <div className="truncate text-[11px] text-muted-foreground">
                    {u.displayName || "—"} · {u.role}
                  </div>
                </div>
                <Badge variant={userStatusVariant(u.status)}>{u.status}</Badge>
              </button>
            ))
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}
=======
      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(v) => {
          if (!v) setPendingAction(null);
        }}
        title={pendingAction?.action === "close" ? "确认关单？" : "确认标记退款？"}
        description={
          pendingAction?.action === "close"
            ? `订单 ${pendingAction.order.id} 将置为已关单，后续支付回调不再入账。`
            : `订单 ${pendingAction?.order.id ?? ""} 将置为已退款；渠道资金退回与积分扣回需另行人工处理。`
        }
        confirmText={pendingAction?.action === "close" ? "关单" : "标记退款"}
        destructive={pendingAction?.action === "refund"}
        loading={actionBusy}
        onConfirm={handleAction}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Tabs value={statusTab} onValueChange={(v) => setStatusTab(v as typeof statusTab)}>
          <TabsList className="h-8">
            {ORDER_TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value} className="text-xs">
                {tab.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>

        <Select value={gateway} onValueChange={(v) => setGateway(v ?? "")}>
          <SelectTrigger className="h-8 w-28 text-xs">
            <SelectValue placeholder="全部渠道" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">全部渠道</SelectItem>
            {GATEWAY_OPTIONS.map((g) => (
              <SelectItem key={g.value} value={g.value}>{g.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="h-8 w-36 text-xs"
          aria-label="开始日期"
        />
        <span className="text-xs text-muted-foreground">至</span>
        <Input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="h-8 w-36 text-xs"
          aria-label="结束日期"
        />
      </div>

      <DataTable
        columns={columns}
        data={rows}
        searchPlaceholder="搜索订单 ID / 用户…"
        loading={ordersState.status === "loading"}
        emptyMessage="暂无订单。"
        toolbarLeft={
          <span className="text-xs text-muted-foreground">共 {total} 笔</span>
        }
        toolbar={
          <div className="flex items-center gap-2">
            <Button variant="outline" onClick={handleExport} disabled={exporting}>
              {exporting ? <LoaderCircle className="animate-spin" /> : <Download />}
              导出 CSV
            </Button>
            <Button onClick={() => setShowGrant(true)}>
              <Plus />
              补充值
            </Button>
          </div>
        }
        error={ordersState.status === "error" ? { message: ordersState.message } : null}
        onRetry={() => loadOrders()}
        pageSize={20}
      />
    </div>
  );
}
>>>>>>> origin/master
