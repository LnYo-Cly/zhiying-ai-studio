"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  LoaderCircle,
  RotateCw,
  Wallet,
} from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import { DataTable } from "../_components/data-table";

import {
  assignSubscription,
  getUserCredits,
  grantCredits,
  listPlans,
  listUsers,
  type UserCreditsResponse,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: UserCreditsResponse };

const ROLE_VARIANT: Record<string, "secondary" | "outline"> = {
  admin: "secondary",
  staff: "outline",
  user: "outline",
};

const ROLE_LABEL: Record<string, string> = {
  admin: "管理员",
  staff: "员工",
  user: "用户",
};

const STATUS_LABEL: Record<string, string> = {
  active: "正常",
  pending_email: "待验证邮箱",
  disabled: "已停用",
  banned: "已封禁",
  locked: "已锁定",
};

function roleLabel(role: string) {
  return ROLE_LABEL[role] ?? role;
}

function statusLabel(status: string) {
  return STATUS_LABEL[status] ?? STATUS_LABEL[status.toLowerCase()] ?? status;
}

function planLabel(plan: string | null | undefined, plans: PlanRow[]) {
  if (!plan) return "—";
  const hit = plans.find((p) => p.id === plan);
  if (hit?.name) return hit.name;
  if (plan === "free") return "免费版";
  return plan;
}

// ponytail: status is a free-form server string; map known shapes to monochrome badge variants.
function statusVariant(status: string): "secondary" | "outline" | "destructive" {
  const s = status.toLowerCase();
  if (/(fail|error|banned|suspend|locked|disabled)/.test(s)) return "destructive";
  if (/(active|enabled|ok|paid|on|正常|启用)/.test(s)) return "secondary";
  return "outline";
}

export default function AdminUsersPage() {
  // ponytail: keep last good snapshot on transient failure; users stays non-null across re-queries.
  const [users, setUsers] = useState<UserSummaryRow[] | null>(null);
  const [searching, setSearching] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [loadState, setLoadState] = useState<LoadState>({ status: "idle" });
  const [lastUserId, setLastUserId] = useState("");
  const [selectedUser, setSelectedUser] = useState<UserSummaryRow | null>(null);
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);

  const [grantAmount, setGrantAmount] = useState("");
  const [grantNote, setGrantNote] = useState("");
  const [granting, setGranting] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [assigning, setAssigning] = useState(false);

  // ponytail: two independent action forms; each opens in its own dialog rather than rendering inline.
  const [grantOpen, setGrantOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);

  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const loadList = useCallback((q: string) => {
    setSearching(true);
    setListError(null);
    listUsers(q)
      .then((rows) => {
        setUsers(rows);
      })
      .catch((err: unknown) => {
        setListError(err instanceof Error ? err.message : "加载用户列表失败。");
      })
      .finally(() => setSearching(false));
  }, []);

  useEffect(() => {
    loadList("");
  }, [loadList]);

  useEffect(() => {
    listPlans()
      .then(setPlans)
      .catch(() => undefined)
      .finally(() => setPlansLoading(false));
  }, []);

  const loadUser = useCallback(async (userId: string) => {
    if (!userId.trim()) return;
    setLastUserId(userId.trim());
    setLoadState({ status: "loading" });
    setActionError("");
    setActionSuccess("");
    setGrantOpen(false);
    setAssignOpen(false);
    try {
      const data = await getUserCredits(userId.trim());
      setLoadState({ status: "ok", data });
      setSelectedPlanId("");
    } catch (err: unknown) {
      setLoadState({
        status: "error",
        message: err instanceof Error ? err.message : "查询用户失败。",
      });
    }
  }, []);

  async function handleGrant(e: FormEvent) {
    e.preventDefault();
    if (loadState.status !== "ok") return;
    const amount = Number(grantAmount);
    if (!Number.isFinite(amount) || amount === 0) {
      setActionError("请输入有效的充值数额（正数或负数）。");
      return;
    }
    setGranting(true);
    setActionError("");
    setActionSuccess("");
    try {
      const data = await grantCredits(loadState.data.userId, {
        amount,
        note: grantNote.trim() || undefined,
      });
      setLoadState({ status: "ok", data });
      setGrantAmount("");
      setGrantNote("");
      setGrantOpen(false);
      setActionSuccess(`已充值 ${amount > 0 ? "+" : ""}${amount} 积分。`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "充值失败，请重试。");
    } finally {
      setGranting(false);
    }
  }

  async function handleAssign(e: FormEvent) {
    e.preventDefault();
    if (loadState.status !== "ok" || !selectedPlanId) return;
    setAssigning(true);
    setActionError("");
    setActionSuccess("");
    try {
      const data = await assignSubscription(loadState.data.userId, {
        planId: selectedPlanId,
      });
      setLoadState({ status: "ok", data });
      setActionSuccess(`已分配套餐「${selectedPlanId}」。`);
      setSelectedPlanId("");
      setAssignOpen(false);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "分配套餐失败，请重试。");
    } finally {
      setAssigning(false);
    }
  }

  const firstLoad = users == null && searching;

  // ponytail: DataTable owns search/skeleton/empty/pager; accessorKey powers the built-in global filter.
  const columns: ColumnDef<UserSummaryRow>[] = [
    {
      accessorKey: "email",
      header: "邮箱",
      cell: ({ row }) => <span className="text-foreground">{row.original.email}</span>,
    },
    {
      accessorKey: "id",
      header: "用户 ID",
      cell: ({ row }) => (
        <span className="font-mono text-[10px] text-muted-foreground">{row.original.id}</span>
      ),
    },
    {
      accessorKey: "role",
      header: "角色",
      cell: ({ row }) => <Badge variant={ROLE_VARIANT[row.original.role] ?? "outline"}>{roleLabel(row.original.role)}</Badge>,
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => <Badge variant={statusVariant(row.original.status)}>{statusLabel(row.original.status)}</Badge>,
    },
    {
      accessorKey: "createdAt",
      header: "注册时间",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.createdAt ? row.original.createdAt.slice(0, 10) : "—"}
        </span>
      ),
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedUser(row.original);
              loadUser(row.original.id);
            }}
          >
            管理
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-6">
      <p className="mt-1 text-xs text-muted-foreground">
        浏览/搜索用户，充值积分、分配订阅套餐。
      </p>

      {/* transient error banner: last good snapshot stays visible in the table below */}
      {users != null && listError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{listError}</span>
          <Button variant="outline" size="xs" onClick={() => loadList("")}>
            <RotateCw className="size-3" />
            重试
          </Button>
        </div>
      ) : null}

      <div className="mt-4">
        <DataTable
          columns={columns}
          data={users ?? []}
          searchPlaceholder="按邮箱或用户 ID 搜索…"
          loading={firstLoad}
          emptyMessage="暂无用户。"
          pageSize={20}
          error={users == null && listError ? { message: listError } : null}
          onRetry={() => loadList("")}
        />
      </div>

      {actionSuccess ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-card px-3.5 py-3 text-xs text-foreground">
          <Wallet className="mt-0.5 size-4 shrink-0" />
          {actionSuccess}
        </div>
      ) : null}

      <Sheet
        open={loadState.status !== "idle"}
        onOpenChange={(open) => {
          if (!open && !granting && !assigning) {
            setLoadState({ status: "idle" });
            setSelectedUser(null);
            setActionError("");
          }
        }}
      >
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="truncate">{selectedUser?.email ?? "用户"}</SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span>{selectedUser?.id ?? ""}</span>
              {selectedUser ? (
                <>
                  <Badge variant={ROLE_VARIANT[selectedUser.role] ?? "outline"}>
                    {roleLabel(selectedUser.role)}
                  </Badge>
                  <Badge variant={statusVariant(selectedUser.status)}>{statusLabel(selectedUser.status)}</Badge>
                </>
              ) : null}
            </SheetDescription>
          </SheetHeader>

          <div className="space-y-4 overflow-auto px-4 pb-6">
            {loadState.status === "loading" ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin" /> 加载中…
              </div>
            ) : loadState.status === "error" ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span className="flex-1">{loadState.message}</span>
                <Button
                  variant="outline"
                  size="xs"
                  onClick={() => loadUser(lastUserId)}
                  disabled={!lastUserId}
                >
                  重试
                </Button>
              </div>
            ) : loadState.status === "ok" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-[11px] text-muted-foreground">积分余额</div>
                    <div className="mt-1 text-lg font-black text-foreground">
                      {loadState.data.balance}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-[11px] text-muted-foreground">当前套餐</div>
                    <div className="mt-1 text-lg font-black text-foreground">
                      {planLabel(loadState.data.plan, plans)}
                    </div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    className="flex-1"
                    variant="outline"
                    onClick={() => {
                      setActionError("");
                      setGrantOpen(true);
                    }}
                  >
                    充值积分
                  </Button>
                  <Button
                    className="flex-1"
                    variant="outline"
                    onClick={() => {
                      setActionError("");
                      setAssignOpen(true);
                    }}
                  >
                    分配套餐
                  </Button>
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      {/* 充值积分 */}
      <Dialog
        open={grantOpen}
        onOpenChange={(open) => {
          if (granting) return; // block close while submitting
          setGrantOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>充值积分</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleGrant} className="space-y-3">
            <p className="text-[11px] text-muted-foreground">正数增加、负数扣减。</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">数额</span>
                <Input
                  type="number"
                  value={grantAmount}
                  onChange={(e) => setGrantAmount(e.target.value)}
                  placeholder="例如 100"
                  className="h-[34px] w-32"
                />
              </label>
              <label className="block min-w-[160px] flex-1">
                <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">备注（可选）</span>
                <Input
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  placeholder="充值原因"
                  className="h-[34px]"
                />
              </label>
            </div>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => setGrantOpen(false)} disabled={granting}>
                取消
              </Button>
              <Button type="submit" disabled={granting}>
                {granting ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 分配套餐 */}
      <Dialog
        open={assignOpen}
        onOpenChange={(open) => {
          if (assigning) return; // block close while submitting
          setAssignOpen(open);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>分配套餐</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleAssign} className="space-y-3">
            <p className="text-[11px] text-muted-foreground">选择一个套餐并分配给此用户。</p>
            <label className="block">
              <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">套餐</span>
              <select
                value={selectedPlanId}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="h-[34px] w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                disabled={plansLoading}
              >
                <option value="">{plansLoading ? "加载中…" : "请选择套餐"}</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}（{p.id}）{p.enabled ? "" : " · 已停用"}
                  </option>
                ))}
              </select>
            </label>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => setAssignOpen(false)} disabled={assigning}>
                取消
              </Button>
              <Button type="submit" disabled={assigning || !selectedPlanId}>
                {assigning ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
