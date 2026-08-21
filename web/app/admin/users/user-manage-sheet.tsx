"use client";

import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, LoaderCircle } from "lucide-react";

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
import {
  listUserCreditLedger,
  type CreditLedgerRow,
  type UserCreditsResponse,
  type UserSummaryRow,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";
import {
  planLabel,
  ROLE_OPTIONS,
  ROLE_VARIANT,
  roleLabel,
  STATUS_OPTIONS,
  statusLabel,
  statusVariant,
} from "./user-labels";

type LoadState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; data: UserCreditsResponse };

type Props = {
  loadState: LoadState;
  selectedUser: UserSummaryRow | null;
  lastUserId: string;
  plans: PlanRow[];
  plansLoading: boolean;
  actionError: string;
  roleBusy: boolean;
  statusBusy: boolean;
  granting: boolean;
  assigning: boolean;
  grantOpen: boolean;
  assignOpen: boolean;
  grantAmount: string;
  grantNote: string;
  selectedPlanId: string;
  onClose: () => void;
  onRetryLoad: () => void;
  onGrantOpen: (open: boolean) => void;
  onAssignOpen: (open: boolean) => void;
  onGrantAmount: (value: string) => void;
  onGrantNote: (value: string) => void;
  onSelectedPlanId: (value: string) => void;
  onRoleChange: (role: (typeof ROLE_OPTIONS)[number]) => void;
  onStatusChange: (status: (typeof STATUS_OPTIONS)[number]) => void;
  onGrant: (e: FormEvent) => void;
  onAssign: (e: FormEvent) => void;
  onOpenGrant: () => void;
  onOpenAssign: () => void;
  onKickout?: () => void;
  kickoutBusy?: boolean;
};

const LEDGER_TYPE_LABEL: Record<string, string> = {
  grant: "赠送",
  grant_monthly: "月度发放",
  freeze: "冻结",
  settle: "结算",
  refund: "退还",
  deduct: "扣减",
};

export function UserManageSheet({
  loadState, selectedUser, lastUserId, plans, plansLoading, actionError,
  roleBusy, statusBusy, granting, assigning, grantOpen, assignOpen,
  grantAmount, grantNote, selectedPlanId,
  onClose, onRetryLoad, onGrantOpen, onAssignOpen, onGrantAmount, onGrantNote,
  onSelectedPlanId, onRoleChange, onStatusChange, onGrant, onAssign, onOpenGrant, onOpenAssign,
  onKickout, kickoutBusy = false,
}: Props) {
  const busy = granting || assigning || roleBusy || statusBusy || kickoutBusy;
  const statusValue = STATUS_OPTIONS.includes((selectedUser?.status ?? "active") as (typeof STATUS_OPTIONS)[number])
    ? (selectedUser?.status as (typeof STATUS_OPTIONS)[number])
    : "active";

  const [ledger, setLedger] = useState<CreditLedgerRow[] | null>(null);
  const [ledgerError, setLedgerError] = useState<string | null>(null);
  const userId = loadState.status === "ok" ? loadState.data.userId : "";
  const balanceKey = loadState.status === "ok" ? loadState.data.balance : null;

  useEffect(() => {
    if (!userId) {
      setLedger(null);
      setLedgerError(null);
      return;
    }
    let cancelled = false;
    setLedger(null);
    setLedgerError(null);
    listUserCreditLedger(userId, 20)
      .then((rows) => { if (!cancelled) setLedger(rows); })
      .catch((err: unknown) => {
        if (!cancelled) setLedgerError(err instanceof Error ? err.message : "加载流水失败");
      });
    return () => { cancelled = true; };
  }, [userId, balanceKey]);

  return (
    <>
      <Sheet open={loadState.status !== "idle"} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
        <SheetContent side="right" className="w-full sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="truncate">{selectedUser?.email ?? "用户"}</SheetTitle>
            <SheetDescription className="flex flex-wrap items-center gap-2 font-mono text-[11px]">
              <span>{selectedUser?.id ?? ""}</span>
              {selectedUser ? (
                <>
                  <Badge variant={ROLE_VARIANT[selectedUser.role] ?? "outline"}>{roleLabel(selectedUser.role)}</Badge>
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
                <Button variant="outline" size="xs" onClick={onRetryLoad} disabled={!lastUserId}>重试</Button>
              </div>
            ) : loadState.status === "ok" ? (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-[11px] text-muted-foreground">积分余额</div>
                    <div className="mt-1 text-lg font-black text-foreground">{loadState.data.balance}</div>
                  </div>
                  <div className="rounded-lg border border-border bg-card p-3">
                    <div className="text-[11px] text-muted-foreground">当前套餐</div>
                    <div className="mt-1 text-lg font-black text-foreground">{planLabel(loadState.data.plan, plans)}</div>
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button className="flex-1" variant="outline" onClick={onOpenGrant}>充值积分</Button>
                  <Button className="flex-1" variant="outline" onClick={onOpenAssign}>分配套餐</Button>
                </div>
                {onKickout ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={kickoutBusy}
                    onClick={onKickout}
                  >
                    {kickoutBusy ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
                    强制下线
                  </Button>
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block">
                    <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">角色</span>
                    <select
                      value={selectedUser?.role ?? "user"}
                      disabled={roleBusy || !selectedUser}
                      onChange={(e) => onRoleChange(e.target.value as (typeof ROLE_OPTIONS)[number])}
                      className="h-[34px] w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                    >
                      {ROLE_OPTIONS.map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">状态</span>
                    <select
                      value={statusValue}
                      disabled={statusBusy || !selectedUser}
                      onChange={(e) => onStatusChange(e.target.value as (typeof STATUS_OPTIONS)[number])}
                      className="h-[34px] w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                    >
                      {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{statusLabel(status)}</option>)}
                    </select>
                  </label>
                </div>
                {actionError ? (
                  <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                    <AlertCircle className="mt-0.5 size-4 shrink-0" />
                    {actionError}
                  </div>
                ) : null}
                <p className="text-[11px] text-muted-foreground">不能修改自己的角色/状态；停用与封禁会阻止登录。</p>

                <div>
                  <div className="mb-2 text-[11px] font-bold text-muted-foreground">积分流水（最近 20 条）</div>
                  {ledgerError ? (
                    <p className="text-xs text-destructive">{ledgerError}</p>
                  ) : ledger == null ? (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <LoaderCircle className="size-3.5 animate-spin" /> 加载流水…
                    </div>
                  ) : ledger.length === 0 ? (
                    <p className="text-xs text-muted-foreground">暂无流水。</p>
                  ) : (
                    <ul className="max-h-56 space-y-1.5 overflow-auto">
                      {ledger.map((row) => (
                        <li key={row.id} className="rounded-md border border-border bg-card px-2.5 py-1.5 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-muted-foreground">
                              {row.createdAt ? new Date(row.createdAt).toLocaleString("zh-CN") : "—"}
                            </span>
                            <span className={`font-bold tabular-nums ${row.amount >= 0 ? "text-foreground" : "text-destructive"}`}>
                              {row.amount > 0 ? `+${row.amount}` : row.amount}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-muted-foreground">
                            <Badge variant="outline" className="text-[11px]">{LEDGER_TYPE_LABEL[row.type] ?? row.type}</Badge>
                            <span>余额 {row.balanceAfter}</span>
                            {row.note ? <span className="truncate">· {row.note}</span> : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </>
            ) : null}
          </div>
        </SheetContent>
      </Sheet>

      <Dialog open={grantOpen} onOpenChange={(open) => { if (!granting) onGrantOpen(open); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>充值积分</DialogTitle></DialogHeader>
          <form onSubmit={onGrant} className="space-y-3">
            <p className="text-[11px] text-muted-foreground">正数增加、负数扣减。</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">数额</span>
                <Input type="number" value={grantAmount} onChange={(e) => onGrantAmount(e.target.value)} placeholder="例如 100" className="h-[34px] w-32" />
              </label>
              <label className="block min-w-[160px] flex-1">
                <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">备注（可选）</span>
                <Input value={grantNote} onChange={(e) => onGrantNote(e.target.value)} placeholder="充值原因" className="h-[34px]" />
              </label>
            </div>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />{actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => onGrantOpen(false)} disabled={granting}>取消</Button>
              <Button type="submit" disabled={granting}>{granting ? <LoaderCircle className="size-3.5 animate-spin" /> : null}保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={(open) => { if (!assigning) onAssignOpen(open); }}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>分配套餐</DialogTitle></DialogHeader>
          <form onSubmit={onAssign} className="space-y-3">
            <p className="text-[11px] text-muted-foreground">选择一个套餐并分配给此用户。</p>
            <label className="block">
              <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">套餐</span>
              <select
                value={selectedPlanId}
                onChange={(e) => onSelectedPlanId(e.target.value)}
                className="h-[34px] w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
                disabled={plansLoading}
              >
                <option value="">{plansLoading ? "加载中…" : "请选择套餐"}</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}（{p.id}）{p.enabled ? "" : " · 已停用"}</option>
                ))}
              </select>
            </label>
            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />{actionError}
              </div>
            ) : null}
            <DialogFooter className="mt-2">
              <Button type="button" variant="outline" onClick={() => onAssignOpen(false)} disabled={assigning}>取消</Button>
              <Button type="submit" disabled={assigning || !selectedPlanId}>{assigning ? <LoaderCircle className="size-3.5 animate-spin" /> : null}保存</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
