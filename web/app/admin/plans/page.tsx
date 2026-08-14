"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CreditCard,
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
import { DataTable, type Column } from "../_components/data-table";

import {
  listPlans,
  upsertPlan,
  type PlanUpsertBody,
} from "@/lib/zhiying/admin/client";
import type { PlanRow } from "@/lib/zhiying/billing/types";

const EMPTY_FORM: PlanUpsertBody = {
  id: "",
  name: "",
  priceCents: 0,
  creditsMonthly: 0,
  modelTier: "",
  maxConcurrentGen: 1,
  enabled: true,
  sortOrder: 0,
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

  const columns: Column<PlanRow>[] = [
    {
      key: "id",
      header: "ID",
      render: (p) => <span className="font-bold">{p.id}</span>,
    },
    { key: "name", header: "名称", render: (p) => p.name },
    {
      key: "price",
      header: "价格",
      render: (p) => (
        <span className="text-muted-foreground">{formatPrice(p.priceCents)}</span>
      ),
    },
    {
      key: "credits",
      header: "月积分",
      render: (p) => (
        <span className="text-muted-foreground">{p.creditsMonthly}</span>
      ),
    },
    {
      key: "tier",
      header: "模型档位",
      render: (p) => (
        <span className="text-muted-foreground">{p.modelTier || "—"}</span>
      ),
    },
    {
      key: "concurrent",
      header: "并发",
      render: (p) => (
        <span className="text-muted-foreground">{p.maxConcurrentGen}</span>
      ),
    },
    {
      key: "sort",
      header: "排序",
      render: (p) => <span className="text-muted-foreground">{p.sortOrder}</span>,
    },
    {
      key: "status",
      header: "状态",
      render: (p) => (
        <Badge variant={p.enabled ? "secondary" : "outline"}>
          {p.enabled ? "启用" : "停用"}
        </Badge>
      ),
    },
    {
      key: "actions",
      header: "操作",
      align: "right",
      render: (p) => (
        <Button
          type="button"
          variant="ghost"
          size="xs"
          onClick={() => startEdit(p)}
        >
          编辑
        </Button>
      ),
    },
  ];

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="mt-1 text-xs text-muted-foreground">
            编辑可用的订阅套餐和定价。
          </p>
        </div>
        <Button type="button" onClick={startCreate} size="sm">
          <Plus />
          新增套餐
        </Button>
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

      {/* Table */}
      <div className="mt-5">
        <DataTable
          columns={columns}
          rows={state.status === "ok" ? state.plans : []}
          rowKey={(p) => p.id}
          loading={state.status === "loading"}
          empty={
            <>
              <CreditCard className="mx-auto size-6 text-muted-foreground" />
              <p className="mt-2 text-xs text-muted-foreground">
                暂无套餐，点击右上角新增。
              </p>
            </>
          }
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
        />
      </div>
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
