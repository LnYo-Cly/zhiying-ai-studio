"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle, Plus, Wallet } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import {
  grantCredits,
  listOrders,
  listUsers,
  type OrderRow,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string; orders: OrderRow[] }
  | { status: "ok"; orders: OrderRow[] };

// 订单状态 -> Badge 变体；未命中按 outline 兜底
const STATUS: Record<string, "secondary" | "destructive" | "outline"> = {
  paid: "secondary",
  completed: "secondary",
  failed: "destructive",
  cancelled: "outline",
  pending: "outline",
  created: "outline",
};

const ORDER_TABS = [
  { value: "all", label: "全部" },
  { value: "paid", label: "已支付" },
  { value: "pending", label: "待支付" },
  { value: "failed", label: "失败" },
] as const;

const PAID = new Set(["paid", "completed"]);
const PENDING = new Set(["pending", "created", "unpaid"]);
const FAILED = new Set(["failed", "cancelled", "closed"]);

const ORDER_COLUMNS: ColumnDef<OrderRow>[] = [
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

export default function AdminRechargePage() {
  const [ordersState, setOrdersState] = useState<ListState>({ status: "loading" });
  const [statusTab, setStatusTab] = useState<(typeof ORDER_TABS)[number]["value"]>("all");
  const [showDialog, setShowDialog] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserSummaryRow | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("admin_recharge");
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionOk, setActionOk] = useState("");

  const loadOrders = useCallback((): Promise<void> => {
    // Keep the last good table while refreshing; skeleton only on first load.
    setOrdersState((prev) => (prev.status === "ok" ? prev : { status: "loading" }));
    return listOrders(1, 50)
      .then((orders) => setOrdersState({ status: "ok", orders }))
      .catch((err: unknown) =>
        // ponytail: keep last good snapshot on transient failure instead of nulling
        setOrdersState((prev) => ({
          status: "error",
          message: err instanceof Error ? err.message : "加载订单列表失败。",
          orders: prev.status === "ok" ? prev.orders : [],
        })),
      );
  }, []);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  function openGrantDialog() {
    setActionError("");
    setActionOk("");
    setShowDialog(true);
  }

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    const credits = Number(amount);
    if (!selectedUser || !Number.isFinite(credits) || credits === 0) {
      setActionError("请选择用户并填写非零积分。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    setActionOk("");
    try {
      await grantCredits(selectedUser.id, {
        amount: credits,
        note: note.trim() || "admin_recharge",
      });
      setSelectedUser(null);
      setAmount("");
      await loadOrders(); // refresh first, then close + notify
      setShowDialog(false);
      setActionOk("充值成功");
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "充值失败，请重试。");
    } finally {
      setSubmitting(false);
    }
  }

  const allOrders = ordersState.status === "loading" ? [] : ordersState.orders;
  const filteredOrders = useMemo(() => {
    if (statusTab === "all") return allOrders;
    if (statusTab === "paid") return allOrders.filter((row) => PAID.has(row.status));
    if (statusTab === "pending") return allOrders.filter((row) => PENDING.has(row.status));
    if (statusTab === "failed") return allOrders.filter((row) => FAILED.has(row.status));
    return allOrders;
  }, [allOrders, statusTab]);

  return (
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
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="size-4" />
              补充值
            </DialogTitle>
            <DialogDescription>直接写入积分账本（admin_grant）</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGrant} className="space-y-3">
            <Field label="用户">
              <UserPicker selected={selectedUser} onSelect={setSelectedUser} />
            </Field>
            <Field label="积分（可负）">
              <Input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </Field>
            <Field label="备注">
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            {actionError ? (
              <div className="flex items-start gap-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => setShowDialog(false)}
              >
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? <LoaderCircle className="animate-spin" /> : <Wallet />}
                确认
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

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
