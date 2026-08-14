"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  LoaderCircle,
  RotateCw,
  Search,
  Users,
  Wallet,
} from "lucide-react";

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

import { DataTable, type Column } from "../_components/data-table";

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

// ponytail: status is a free-form server string; map known shapes to monochrome badge variants.
function statusVariant(status: string): "secondary" | "outline" | "destructive" {
  const s = status.toLowerCase();
  if (/(fail|error|banned|suspend|locked)/.test(s)) return "destructive";
  if (/(active|enabled|ok|paid|on|正常|启用)/.test(s)) return "secondary";
  return "outline";
}

export default function AdminUsersPage() {
  const [listQuery, setListQuery] = useState("");
  // ponytail: keep last good snapshot on transient failure; users stays non-null across re-queries.
  const [users, setUsers] = useState<UserSummaryRow[] | null>(null);
  const [searching, setSearching] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [activeQuery, setActiveQuery] = useState("");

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
        setActiveQuery(q.trim());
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

  function handleListSearch(e: FormEvent) {
    e.preventDefault();
    loadList(listQuery);
  }

  function clearFilter() {
    setListQuery("");
    loadList("");
  }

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

  // ponytail: DataTable owns chrome/skeleton/empty/pager; columns preserve the prior cell content.
  const columns: Column<UserSummaryRow>[] = [
    { key: "email", header: "邮箱", render: (u) => <span className="text-foreground">{u.email}</span> },
    {
      key: "id",
      header: "用户 ID",
      render: (u) => <span className="font-mono text-[10px] text-muted-foreground">{u.id}</span>,
    },
    {
      key: "role",
      header: "角色",
      render: (u) => <Badge variant={ROLE_VARIANT[u.role] ?? "outline"}>{u.role}</Badge>,
    },
    {
      key: "status",
      header: "状态",
      render: (u) => <Badge variant={statusVariant(u.status)}>{u.status}</Badge>,
    },
    {
      key: "createdAt",
      header: "注册时间",
      render: (u) => (
        <span className="text-muted-foreground">{u.createdAt ? u.createdAt.slice(0, 10) : "—"}</span>
      ),
    },
    {
      key: "actions",
      header: "操作",
      align: "right",
      render: (u) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setSelectedUser(u);
            loadUser(u.id);
          }}
        >
          管理
        </Button>
      ),
    },
  ];

  return (
    <div className="p-6">
      <p className="mt-1 text-xs text-muted-foreground">
        浏览/搜索用户，充值积分、分配订阅套餐。
      </p>

      {/* List + search */}
      <form
        onSubmit={handleListSearch}
        className="mt-5 flex items-center gap-2 rounded-lg border border-input bg-card px-2.5 py-1.5 focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
      >
        <Search className="size-4 shrink-0 text-muted-foreground" />
        <Input
          value={listQuery}
          onChange={(e) => setListQuery(e.target.value)}
          placeholder="按邮箱或用户 ID 搜索…"
          className="h-7 border-transparent bg-transparent px-1 text-xs shadow-none focus-visible:border-transparent focus-visible:ring-0"
        />
        <Button type="submit" size="sm" disabled={searching}>
          {searching ? <LoaderCircle className="animate-spin" /> : null}
          搜索
        </Button>
      </form>

      {users != null && listError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{listError}</span>
          <Button variant="outline" size="xs" onClick={() => loadList(activeQuery)}>
            <RotateCw className="size-3" />
            重试
          </Button>
        </div>
      ) : null}

      <div className="mt-4">
        <DataTable
          columns={columns}
          rows={users ?? []}
          rowKey={(u) => u.id}
          loading={firstLoad}
          empty={
            <div className="flex flex-col items-center gap-3 text-center">
              <Users className="size-6 text-muted-foreground" />
              {activeQuery ? (
                <>
                  <p className="text-xs text-muted-foreground">无匹配结果</p>
                  <Button variant="outline" size="sm" onClick={clearFilter}>
                    清除筛选
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground">暂无用户。</p>
              )}
            </div>
          }
          error={users == null && listError ? { message: listError } : null}
          onRetry={() => loadList(activeQuery)}
          pageSize={20}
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
                    {selectedUser.role}
                  </Badge>
                  <Badge variant={statusVariant(selectedUser.status)}>{selectedUser.status}</Badge>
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
                      {loadState.data.plan || "—"}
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
            <div className="flex flex-wrap items-end gap-3">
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
