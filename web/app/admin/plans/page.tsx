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
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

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

const TABLE_COLS = [
  "ID",
  "名称",
  "价格",
  "月积分",
  "模型档位",
  "并发",
  "排序",
  "状态",
] as const;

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

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">
            订阅套餐管理
          </h1>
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
        {state.status === "loading" ? (
          <div className="overflow-hidden rounded-lg border border-border">
            <div className="border-b border-border bg-card px-3 py-2">
              <Skeleton className="h-4 w-full" />
            </div>
            <div className="bg-background">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="border-b border-border px-3 py-2.5 last:border-b-0"
                >
                  <Skeleton className="h-4 w-full" />
                </div>
              ))}
            </div>
          </div>
        ) : state.status === "error" ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive sm:flex-row sm:items-center sm:justify-between">
            <span className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {state.message}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={load}>
              重试
            </Button>
          </div>
        ) : state.plans.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center">
            <CreditCard className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs text-muted-foreground">
              暂无套餐，点击右上角新增。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {TABLE_COLS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">
                      {c}
                    </th>
                  ))}
                  <th className="px-3 py-2 text-right font-bold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.plans.map((p) => (
                  <tr key={p.id} className="bg-background">
                    <td className="px-3 py-2.5 font-bold text-foreground">
                      {p.id}
                    </td>
                    <td className="px-3 py-2.5 text-foreground">{p.name}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {formatPrice(p.priceCents)}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.creditsMonthly}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.modelTier || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.maxConcurrentGen}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.sortOrder}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant={p.enabled ? "secondary" : "outline"}>
                        {p.enabled ? "启用" : "停用"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="xs"
                        onClick={() => startEdit(p)}
                      >
                        编辑
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
