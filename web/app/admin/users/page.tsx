"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertCircle, RotateCw, Wallet } from "lucide-react";
import type { ColumnDef } from "@tanstack/react-table";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import {
  assignSubscription,
  getUserCredits,
  grantCredits,
  kickoutUser,
  listPlans,
  listUsers,
  updateUserRole,
  updateUserStatus,
  type UserCreditsResponse,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";
import {
  ROLE_OPTIONS,
  ROLE_VARIANT,
  roleLabel,
  STATUS_OPTIONS,
  statusLabel,
  statusVariant,
} from "./user-labels";
import { UserManageSheet } from "./user-manage-sheet";

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: UserCreditsResponse };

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
  const [roleBusy, setRoleBusy] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);
  const [kickoutBusy, setKickoutBusy] = useState(false);
  const [grantOpen, setGrantOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionSuccess, setActionSuccess] = useState("");

  const loadList = useCallback((q: string) => {
    setSearching(true);
    setListError(null);
    listUsers(q)
      .then(setUsers)
      .catch((err: unknown) => setListError(err instanceof Error ? err.message : "加载用户列表失败。"))
      .finally(() => setSearching(false));
  }, []);

  useEffect(() => { loadList(""); }, [loadList]);
  useEffect(() => {
    listPlans().then(setPlans).catch(() => undefined).finally(() => setPlansLoading(false));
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
      setLoadState({ status: "error", message: err instanceof Error ? err.message : "查询用户失败。" });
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
      await grantCredits(loadState.data.userId, { amount, note: grantNote.trim() || undefined });
      const data = await getUserCredits(loadState.data.userId);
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
      await assignSubscription(loadState.data.userId, { planId: selectedPlanId });
      const data = await getUserCredits(loadState.data.userId);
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

  function patchSelectedUser(next: UserSummaryRow) {
    setSelectedUser(next);
    setUsers((rows) => (rows ? rows.map((row) => (row.id === next.id ? { ...row, ...next } : row)) : rows));
  }

  async function handleRoleChange(role: (typeof ROLE_OPTIONS)[number]) {
    if (!selectedUser || selectedUser.role === role) return;
    setRoleBusy(true);
    setActionError("");
    setActionSuccess("");
    try {
      const updated = await updateUserRole(selectedUser.id, role);
      patchSelectedUser({ ...selectedUser, ...updated });
      setActionSuccess(`角色已设为「${roleLabel(updated.role)}」。`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "修改角色失败。");
    } finally {
      setRoleBusy(false);
    }
  }

  async function handleStatusChange(status: (typeof STATUS_OPTIONS)[number]) {
    if (!selectedUser || selectedUser.status === status) return;
    setStatusBusy(true);
    setActionError("");
    setActionSuccess("");
    try {
      const updated = await updateUserStatus(selectedUser.id, status);
      patchSelectedUser({ ...selectedUser, ...updated });
      setActionSuccess(`状态已设为「${statusLabel(updated.status)}」。`);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "修改状态失败。");
    } finally {
      setStatusBusy(false);
    }
  }

  async function handleKickout() {
    if (!selectedUser) return;
    setKickoutBusy(true);
    setActionError("");
    setActionSuccess("");
    try {
      await kickoutUser(selectedUser.id);
      setActionSuccess("已强制下线该用户的全部会话。");
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "强制下线失败。");
    } finally {
      setKickoutBusy(false);
    }
  }

  function openManage(user: UserSummaryRow) {
    setSelectedUser(user);
    void loadUser(user.id);
  }

  const firstLoad = users == null && searching;
  const columns: ColumnDef<UserSummaryRow>[] = [
    { accessorKey: "email", header: "邮箱", cell: ({ row }) => <span className="text-foreground">{row.original.email}</span> },
    { accessorKey: "id", header: "用户 ID", cell: ({ row }) => <span className="font-mono text-[11px] text-muted-foreground">{row.original.id}</span> },
    { accessorKey: "role", header: "角色", cell: ({ row }) => <Badge variant={ROLE_VARIANT[row.original.role] ?? "outline"}>{roleLabel(row.original.role)}</Badge> },
    { accessorKey: "status", header: "状态", cell: ({ row }) => <Badge variant={statusVariant(row.original.status)}>{statusLabel(row.original.status)}</Badge> },
    {
      accessorKey: "createdAt",
      header: "注册时间",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.createdAt ? row.original.createdAt.slice(0, 10) : "—"}</span>,
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button variant="ghost" size="xs" onClick={() => openManage(row.original)}>
            管理
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="用户" description="浏览/搜索用户，调整角色与状态，充值积分、分配订阅套餐。" />
      {users != null && listError ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          <span className="flex-1">{listError}</span>
          <Button variant="outline" size="xs" onClick={() => loadList("")}><RotateCw className="size-3" />重试</Button>
        </div>
      ) : null}
      <div className="mt-3">
        <DataTable
          columns={columns}
          data={users ?? []}
          searchPlaceholder="按邮箱或用户 ID 搜索…"
          loading={firstLoad}
          emptyMessage="暂无用户。"
          pageSize={20}
          error={users == null && listError ? { message: listError } : null}
          onRetry={() => loadList("")}
          onRowActivate={openManage}
        />
      </div>
      {actionSuccess ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-border/60 bg-muted/40 px-3 py-2.5 text-xs text-foreground">
          <Wallet className="mt-0.5 size-3.5 shrink-0" />{actionSuccess}
        </div>
      ) : null}
      <UserManageSheet
        loadState={loadState}
        selectedUser={selectedUser}
        lastUserId={lastUserId}
        plans={plans}
        plansLoading={plansLoading}
        actionError={actionError}
        roleBusy={roleBusy}
        statusBusy={statusBusy}
        granting={granting}
        assigning={assigning}
        grantOpen={grantOpen}
        assignOpen={assignOpen}
        grantAmount={grantAmount}
        grantNote={grantNote}
        selectedPlanId={selectedPlanId}
        onClose={() => { setLoadState({ status: "idle" }); setSelectedUser(null); setActionError(""); }}
        onRetryLoad={() => void loadUser(lastUserId)}
        onGrantOpen={setGrantOpen}
        onAssignOpen={setAssignOpen}
        onGrantAmount={setGrantAmount}
        onGrantNote={setGrantNote}
        onSelectedPlanId={setSelectedPlanId}
        onRoleChange={(role) => void handleRoleChange(role)}
        onStatusChange={(status) => void handleStatusChange(status)}
        onGrant={(e) => void handleGrant(e)}
        onAssign={(e) => void handleAssign(e)}
        onOpenGrant={() => { setActionError(""); setGrantOpen(true); }}
        onOpenAssign={() => { setActionError(""); setAssignOpen(true); }}
        onKickout={() => void handleKickout()}
        kickoutBusy={kickoutBusy}
      />
    </div>
  );
}
