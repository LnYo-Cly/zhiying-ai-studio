"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Plus,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";

import {
  listPlans,
  upsertPlan,
  type PlanUpsertBody,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";
import {
  DEFAULT_PLAN_ENTITLEMENTS,
  ENTITLEMENT_FLAG_DEFS,
} from "@/lib/zhiying/entitlements";

const EMPTY_FORM: PlanUpsertBody = {
  id: "",
  name: "",
  priceCents: 0,
  creditsMonthly: 0,
  modelTier: "",
  maxConcurrentGen: 1,
  enabled: true,
  sortOrder: 0,
  // 新套餐默认全开（与 V58 回填/dec_61749EF5 推广期一致），收档由 admin 逐键关闭。
  entitlements: { ...DEFAULT_PLAN_ENTITLEMENTS },
};

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; plans: PlanRow[] };

function formatPrice(cents: number) {
  return `¥${(cents / 100).toFixed(2)}`;
}

export default function AdminPlansPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [form, setForm] = useState<PlanUpsertBody>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(() => {
    setState({ status: "loading" });
    listPlans()
      .then((plans) => setState({ status: "ok", plans }))
      .catch((err: unknown) => {
        const msg =
          err instanceof Error ? err.message : "加载套餐列表失败。";
        setState({ status: "error", message: msg });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const isEditing =
    !!form.id &&
    state.status === "ok" &&
    state.plans.some((p) => p.id === form.id);

  function startEdit(plan: PlanRow) {
    setForm({
      id: plan.id,
      name: plan.name,
      priceCents: plan.priceCents,
      creditsMonthly: plan.creditsMonthly,
      modelTier: plan.modelTier,
      maxConcurrentGen: plan.maxConcurrentGen,
      enabled: plan.enabled,
      sortOrder: plan.sortOrder,
      entitlements: { ...(plan.entitlements ?? {}) },
    });
    setShowForm(true);
    setActionError("");
  }

  function startCreate() {
    setForm(EMPTY_FORM);
    setShowForm(true);
    setActionError("");
  }

  function cancelForm() {
    setShowForm(false);
    setForm(EMPTY_FORM);
    setActionError("");
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!form.id.trim() || !form.name.trim()) {
      setActionError("ID 和名称不能为空。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      await upsertPlan({
        ...form,
        priceCents: Number(form.priceCents) || 0,
        creditsMonthly: Number(form.creditsMonthly) || 0,
        maxConcurrentGen: Number(form.maxConcurrentGen) || 1,
        sortOrder: Number(form.sortOrder) || 0,
      });
      setShowForm(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "保存失败，请重试。",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const columns: ColumnDef<PlanRow>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => <span className="font-bold">{row.original.id}</span>,
    },
    { accessorKey: "name", header: "名称" },
    {
      accessorKey: "priceCents",
      header: "价格",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {formatPrice(row.original.priceCents)}
        </span>
      ),
    },
    {
      accessorKey: "creditsMonthly",
      header: "月积分",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.creditsMonthly}
        </span>
      ),
    },
    {
      accessorKey: "modelTier",
      header: "模型档位",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.modelTier || "—"}
        </span>
      ),
    },
    {
      accessorKey: "maxConcurrentGen",
      header: "并发",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.maxConcurrentGen}
        </span>
      ),
    },
    {
      accessorKey: "sortOrder",
      header: "排序",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.sortOrder}</span>
      ),
    },
    {
      accessorKey: "enabled",
      header: "状态",
      cell: ({ row }) => (
        <Badge variant={row.original.enabled ? "secondary" : "outline"}>
          {row.original.enabled ? "启用" : "停用"}
        </Badge>
      ),
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => startEdit(row.original)}
          >
            编辑
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="订阅套餐" description="编辑可用的订阅套餐和定价。">
        <Button type="button" onClick={startCreate} size="sm">
          <Plus className="size-3.5" />
          新增套餐
        </Button>
      </AdminPageHeader>

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={state.status === "ok" ? state.plans : []}
          searchPlaceholder="搜索套餐 ID / 名称…"
          loading={state.status === "loading"}
          emptyMessage="暂无套餐，点击「新增套餐」添加。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={startEdit}
        />
      </div>

      {/* Form dialog */}
      <Dialog
        open={showForm}
        onOpenChange={(open) => {
          if (submitting) return; // block close while submitting
          if (!open) cancelForm();
          else setShowForm(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{isEditing ? "编辑套餐" : "新增套餐"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="ID">
                <Input
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                  placeholder="例如 free"
                  disabled={isEditing}
                />
              </FormField>
              <FormField label="名称">
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="例如 免费版"
                />
              </FormField>
              <FormField label="价格（分）">
                <Input
                  type="number"
                  value={form.priceCents}
                  onChange={(e) =>
                    setForm({ ...form, priceCents: Number(e.target.value) })
                  }
                  placeholder="0 表示免费"
                />
              </FormField>
              <FormField label="月积分">
                <Input
                  type="number"
                  value={form.creditsMonthly}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      creditsMonthly: Number(e.target.value),
                    })
                  }
                />
              </FormField>
              <FormField label="模型档位">
                <Input
                  value={form.modelTier}
                  onChange={(e) =>
                    setForm({ ...form, modelTier: e.target.value })
                  }
                  placeholder="例如 standard"
                />
              </FormField>
              <FormField label="最大并发">
                <Input
                  type="number"
                  value={form.maxConcurrentGen}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      maxConcurrentGen: Number(e.target.value),
                    })
                  }
                />
              </FormField>
              <FormField label="排序">
                <Input
                  type="number"
                  value={form.sortOrder}
                  onChange={(e) =>
                    setForm({ ...form, sortOrder: Number(e.target.value) })
                  }
                />
              </FormField>
              <FormField label="启用">
                <label className="flex h-8 items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) =>
                      setForm({ ...form, enabled: e.target.checked })
                    }
                    className="size-4 accent-foreground"
                  />
                  启用此套餐
                </label>
              </FormField>
            </div>

            {/* entitlements-v1：plan→feature 门；勾选=该套餐开放此功能。 */}
            <FormField label="功能开关（entitlements）">
              <div className="grid gap-1.5 rounded-md border border-border/60 px-3 py-2">
                {ENTITLEMENT_FLAG_DEFS.map((flag) => (
                  <label
                    key={flag.key}
                    className="flex items-center gap-2 text-xs text-foreground"
                  >
                    <input
                      type="checkbox"
                      checked={form.entitlements[flag.key] === true}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          entitlements: {
                            ...form.entitlements,
                            [flag.key]: e.target.checked,
                          },
                        })
                      }
                      className="size-4 accent-foreground"
                    />
                    {flag.label}
                    <span className="text-muted-foreground/70">{flag.key}</span>
                  </label>
                ))}
              </div>
            </FormField>

            {actionError ? (
              <div className="flex items-start gap-2 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}

            <DialogFooter className="mt-2">
              <Button
                type="button"
                variant="outline"
                onClick={cancelForm}
                disabled={submitting}
              >
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Check />
                )}
                保存
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function FormField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
