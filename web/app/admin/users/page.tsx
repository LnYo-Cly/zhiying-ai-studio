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
import { Skeleton } from "@/components/ui/skeleton";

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

const LIST_HEADS = ["邮箱", "用户 ID", "角色", "状态", "注册时间", "操作"];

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

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">
        用户管理
      </h1>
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
        {firstLoad ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {LIST_HEADS.map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-bold ${i === LIST_HEADS.length - 1 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: 5 }).map((_, r) => (
                  <tr key={r}>
                    {LIST_HEADS.map((h, c) => (
                      <td key={h} className="px-3 py-2.5">
                        <Skeleton className={c === LIST_HEADS.length - 1 ? "ml-auto h-3.5 w-12" : "h-3.5 w-full"} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : users == null && listError ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-10 text-center">
            <AlertCircle className="size-5 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">{listError}</p>
            <Button variant="outline" size="sm" onClick={() => loadList(activeQuery)}>
              <RotateCw className="size-3.5" />
              重试
            </Button>
          </div>
        ) : users != null && users.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-lg border border-border bg-card px-3.5 py-12 text-center">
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
        ) : users != null ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {LIST_HEADS.map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-bold ${i === LIST_HEADS.length - 1 ? "text-right" : ""}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {users.map((u) => {
                  const active = loadState.status === "ok" && loadState.data.userId === u.id;
                  return (
                    <tr key={u.id} className={`hover:bg-muted ${active ? "ring-1 ring-inset ring-border" : ""}`}>
                      <td className="px-3 py-2.5 text-foreground">{u.email}</td>
                      <td className="px-3 py-2.5 font-mono text-[10px] text-muted-foreground">{u.id}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant={ROLE_VARIANT[u.role] ?? "outline"}>{u.role}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant={statusVariant(u.status)}>{u.status}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground">
                        {u.createdAt ? u.createdAt.slice(0, 10) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <Button variant="ghost" size="sm" onClick={() => loadUser(u.id)}>
                          管理
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>

      {actionSuccess ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-border bg-card px-3.5 py-3 text-xs text-foreground">
          <Wallet className="mt-0.5 size-4 shrink-0" />
          {actionSuccess}
        </div>
      ) : null}

      {loadState.status === "error" ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span className="flex-1">{loadState.message}</span>
          <Button variant="outline" size="xs" onClick={() => loadUser(lastUserId)} disabled={!lastUserId}>
            <RotateCw className="size-3" />
            重试
          </Button>
        </div>
      ) : null}

      {loadState.status === "ok" ? (
        <div className="mt-5">
          <div className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-md bg-background text-foreground">
                <Users className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-black text-foreground">
                  {loadState.data.userId}
                </div>
                <div className="mt-0.5 flex items-center gap-3 text-[11px] text-muted-foreground">
                  <span>
                    积分余额：<b className="text-foreground">{loadState.data.balance}</b>
                  </span>
                  <span>
                    当前套餐：<b className="text-foreground">{loadState.data.plan || "—"}</b>
                  </span>
                </div>
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setActionError("");
                    setGrantOpen(true);
                  }}
                >
                  充值积分
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setActionError("");
                    setAssignOpen(true);
                  }}
                >
                  分配套餐
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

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
