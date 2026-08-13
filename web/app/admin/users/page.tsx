"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  LoaderCircle,
  Search,
  Users,
  Wallet,
} from "lucide-react";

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

type ListState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; users: UserSummaryRow[] };

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: UserCreditsResponse };

const ROLE_BADGE: Record<string, string> = {
  admin: "border-[#1f4a2f] bg-[#15291c] text-[#7ed99a]",
  staff: "border-[#3a3a2a] bg-[#2a2a1c] text-[#d9c97a]",
  user: "border-[#4a4a4a] bg-[#2a2a2a] text-[#858a93]",
};

export default function AdminUsersPage() {
  const [listQuery, setListQuery] = useState("");
  const [listState, setListState] = useState<ListState>({ status: "loading" });

  const [loadState, setLoadState] = useState<LoadState>({ status: "idle" });
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [plansLoading, setPlansLoading] = useState(true);

  const [grantAmount, setGrantAmount] = useState("");
  const [grantNote, setGrantNote] = useState("");
  const [granting, setGranting] = useState(false);

  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [assigning, setAssigning] = useState(false);

  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const loadList = useCallback((q: string) => {
    setListState({ status: "loading" });
    listUsers(q)
      .then((users) => setListState({ status: "ok", users }))
      .catch((err: unknown) =>
        setListState({
          status: "error",
          message: err instanceof Error ? err.message : "加载用户列表失败。",
        }),
      );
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
    setLoadState({ status: "loading" });
    setActionError("");
    setActionSuccess("");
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
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "分配套餐失败，请重试。");
    } finally {
      setAssigning(false);
    }
  }

  return (
    <div className="p-6">
      <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">
        用户管理
      </h1>
      <p className="mt-1 text-xs text-[#858a93]">
        浏览/搜索用户，充值积分、分配订阅套餐。
      </p>

      {/* List + search */}
      <form
        onSubmit={handleListSearch}
        className="mt-5 flex items-center gap-2 rounded-lg border border-[#3b3e44] bg-[#202225] px-2.5 py-2 focus-within:border-[#858a93]"
      >
        <Search className="size-4 shrink-0 text-[#777c85]" />
        <input
          value={listQuery}
          onChange={(e) => setListQuery(e.target.value)}
          placeholder="按邮箱或用户 ID 搜索…"
          className="min-w-0 flex-1 bg-transparent text-xs text-[#e0e1e4] outline-none placeholder:text-[#777c85]"
        />
        <button
          type="submit"
          disabled={listState.status === "loading"}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-[#f1f1f2] px-2.5 text-[11px] font-bold text-[#18191b] transition hover:bg-white disabled:opacity-50"
        >
          {listState.status === "loading" ? (
            <LoaderCircle className="size-3 animate-spin" />
          ) : null}
          搜索
        </button>
      </form>

      <div className="mt-4">
        {listState.status === "loading" ? (
          <div className="flex items-center justify-center py-10">
            <LoaderCircle className="size-5 animate-spin text-[#858a93]" />
          </div>
        ) : listState.status === "error" ? (
          <div className="flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {listState.message}
          </div>
        ) : listState.users.length === 0 ? (
          <div className="rounded-lg border border-[#2a2c30] bg-[#202225] py-12 text-center">
            <Users className="mx-auto size-6 text-[#555a63]" />
            <p className="mt-2 text-xs text-[#777c85]">暂无用户。</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2a2c30]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2c30] bg-[#202225] text-[#777c85]">
                <tr>
                  <th className="px-3 py-2 font-bold">邮箱</th>
                  <th className="px-3 py-2 font-bold">用户 ID</th>
                  <th className="px-3 py-2 font-bold">角色</th>
                  <th className="px-3 py-2 font-bold">状态</th>
                  <th className="px-3 py-2 font-bold">注册时间</th>
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2c30]">
                {listState.users.map((u) => {
                  const active = loadState.status === "ok" && loadState.data.userId === u.id;
                  return (
                    <tr key={u.id} className={`bg-[#18191b] ${active ? "ring-1 ring-inset ring-[#3a3d44]" : ""}`}>
                      <td className="px-3 py-2.5 text-[#c9ccd2]">{u.email}</td>
                      <td className="px-3 py-2.5 font-mono text-[10px] text-[#858a93]">{u.id}</td>
                      <td className="px-3 py-2.5">
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${ROLE_BADGE[u.role] ?? ROLE_BADGE.user}`}>
                          {u.role}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-[#858a93]">{u.status}</td>
                      <td className="px-3 py-2.5 text-[#858a93]">
                        {u.createdAt ? u.createdAt.slice(0, 10) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => loadUser(u.id)}
                          className="rounded-md px-2 py-1 text-[11px] font-bold text-[#c7cad0] transition hover:bg-[#2a2c30] hover:text-white"
                        >
                          管理
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      {actionSuccess ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#1f4a2f] bg-[#15291c] px-3.5 py-3 text-xs text-[#7ed99a]">
          <Wallet className="mt-0.5 size-4 shrink-0" />
          {actionSuccess}
        </div>
      ) : null}

      {loadState.status === "error" ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {loadState.message}
        </div>
      ) : null}

      {loadState.status === "ok" ? (
        <div className="mt-5 space-y-4">
          <div className="rounded-xl border border-[#2a2c30] bg-[#202225] p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-md bg-[#18191b] text-[#c7cad0]">
                <Users className="size-4" />
              </span>
              <div className="min-w-0">
                <div className="truncate text-xs font-black text-[#f1f1f2]">
                  {loadState.data.userId}
                </div>
                <div className="mt-0.5 flex items-center gap-3 text-[11px] text-[#777c85]">
                  <span>
                    积分余额：<b className="text-[#7dd3fc]">{loadState.data.balance}</b>
                  </span>
                  <span>
                    当前套餐：<b className="text-[#c7cad0]">{loadState.data.plan || "—"}</b>
                  </span>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleGrant} className="rounded-xl border border-[#2a2c30] bg-[#202225] p-4">
            <div className="text-xs font-black text-[#f1f1f2]">充值积分</div>
            <p className="mt-0.5 text-[11px] text-[#777c85]">正数增加、负数扣减。</p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="block">
                <span className="mb-1 flex items-center text-[11px] font-bold text-[#858a93]">数额</span>
                <input
                  type="number"
                  value={grantAmount}
                  onChange={(e) => setGrantAmount(e.target.value)}
                  placeholder="例如 100"
                  className="h-[34px] w-32 rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
                />
              </label>
              <label className="block flex-1 min-w-[160px]">
                <span className="mb-1 flex items-center text-[11px] font-bold text-[#858a93]">备注（可选）</span>
                <input
                  value={grantNote}
                  onChange={(e) => setGrantNote(e.target.value)}
                  placeholder="充值原因"
                  className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
                />
              </label>
              <button
                type="submit"
                disabled={granting}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-md bg-[#f1f1f2] px-4 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:opacity-60"
              >
                {granting ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                充值
              </button>
            </div>
          </form>

          <form onSubmit={handleAssign} className="rounded-xl border border-[#2a2c30] bg-[#202225] p-4">
            <div className="text-xs font-black text-[#f1f1f2]">分配套餐</div>
            <p className="mt-0.5 text-[11px] text-[#777c85]">选择一个套餐并分配给此用户。</p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="block flex-1 min-w-[160px]">
                <span className="mb-1 flex items-center text-[11px] font-bold text-[#858a93]">套餐</span>
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] disabled:opacity-60"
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
              <button
                type="submit"
                disabled={assigning || !selectedPlanId}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-md bg-[#f1f1f2] px-4 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:opacity-60"
              >
                {assigning ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                分配
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
