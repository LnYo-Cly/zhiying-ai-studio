"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { AlertCircle, CreditCard, LoaderCircle, Plus, Wallet } from "lucide-react";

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
import { Skeleton } from "@/components/ui/skeleton";

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string; orders: OrderRow[] }
  | { status: "ok"; orders: OrderRow[] };

const TABLE_HEAD = ["订单 ID", "用户", "金额", "积分", "套餐", "状态", "创建时间"] as const;

export default function AdminRechargePage() {
  const [ordersState, setOrdersState] = useState<ListState>({ status: "loading" });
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

  return (
    <div className="p-6">
      <div className="mb-6 flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">充值/订单</h1>
          <p className="mt-1 text-xs text-muted-foreground">查看支付订单，或给用户补充积分。</p>
        </div>
        <Button onClick={openGrantDialog}>
          <Plus />
          补充值
        </Button>
      </div>

      {actionOk ? <p className="mb-4 text-xs text-muted-foreground">{actionOk}</p> : null}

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

      {ordersState.status === "loading" ? (
        <OrdersSkeleton />
      ) : ordersState.status === "error" ? (
        <>
          <div className="mb-4 flex items-start justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs text-destructive">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{ordersState.message}</span>
            </div>
            <Button variant="outline" size="sm" onClick={() => loadOrders()}>
              重试
            </Button>
          </div>
          {ordersState.orders.length > 0 ? <OrdersTable orders={ordersState.orders} /> : null}
        </>
      ) : ordersState.orders.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card py-12 text-center">
          <CreditCard className="size-6 text-muted-foreground" />
          <p className="text-xs text-muted-foreground">暂无订单。</p>
          <Button variant="outline" size="sm" onClick={() => loadOrders()}>
            刷新
          </Button>
        </div>
      ) : (
        <OrdersTable orders={ordersState.orders} />
      )}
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
  const ref = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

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
    <div ref={ref} className="relative">
      <Input
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        placeholder="输入邮箱或昵称搜索"
      />
      {showPanel ? (
        <div className="absolute z-50 mt-1 max-h-72 w-full overflow-auto rounded-md border border-border bg-popover shadow-lg">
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
                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-muted"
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
        </div>
      ) : null}
    </div>
  );
}

function OrdersTable({ orders }: { orders: OrderRow[] }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border bg-card text-muted-foreground">
          <tr>
            {TABLE_HEAD.map((h) => (
              <th key={h} className="px-4 py-3 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border text-foreground">
          {orders.map((o) => (
            <tr key={o.id} className="hover:bg-muted">
              <td className="px-4 py-3 font-mono text-[10px] text-muted-foreground">{o.id}</td>
              <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{o.userId}</td>
              <td className="px-4 py-3">¥{(o.amountCents / 100).toFixed(2)}</td>
              <td className="px-4 py-3 font-mono">{o.credits}</td>
              <td className="px-4 py-3 text-muted-foreground">{o.planId || "—"}</td>
              <td className="px-4 py-3">
                <Badge
                  variant={
                    o.status === "paid"
                      ? "secondary"
                      : o.status === "failed"
                        ? "destructive"
                        : "outline"
                  }
                >
                  {o.status}
                </Badge>
              </td>
              <td className="px-4 py-3 text-muted-foreground">
                {o.createdAt ? new Date(o.createdAt).toLocaleString("zh-CN") : "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrdersSkeleton() {
  return (
    <div className="overflow-x-auto rounded-lg border border-border">
      <table className="w-full text-left text-xs">
        <thead className="border-b border-border bg-card text-muted-foreground">
          <tr>
            {TABLE_HEAD.map((h) => (
              <th key={h} className="px-4 py-3 font-bold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {Array.from({ length: 6 }).map((_, i) => (
            <tr key={i}>
              <td className="px-4 py-3"><Skeleton className="h-3 w-24" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-20" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-12" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-10" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-16" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-12" /></td>
              <td className="px-4 py-3"><Skeleton className="h-3 w-28" /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
