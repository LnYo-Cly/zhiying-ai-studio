"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  CreditCard,
  LoaderCircle,
  Plus,
  X,
} from "lucide-react";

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
          <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">
            订阅套餐管理
          </h1>
          <p className="mt-1 text-xs text-[#858a93]">
            编辑可用的订阅套餐和定价。
          </p>
        </div>
        {!showForm ? (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#f1f1f2] px-3 text-xs font-bold text-[#18191b] transition hover:bg-white"
          >
            <Plus className="size-3.5" />
            新增套餐
          </button>
        ) : null}
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      {/* Inline form */}
      {showForm ? (
        <form
          onSubmit={handleSubmit}
          className="mt-4 rounded-xl border border-[#2a2c30] bg-[#202225] p-4"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-black text-[#f1f1f2]">
              {form.id && state.status === "ok" &&
              state.plans.some((p) => p.id === form.id)
                ? "编辑套餐"
                : "新增套餐"}
            </span>
            <button
              type="button"
              onClick={cancelForm}
              className="grid size-7 place-items-center rounded-md text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <FormField label="ID">
              <input
                value={form.id}
                onChange={(e) => setForm({ ...form, id: e.target.value })}
                placeholder="例如 free"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="名称">
              <input
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="例如 免费版"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="价格（分）">
              <input
                type="number"
                value={form.priceCents}
                onChange={(e) =>
                  setForm({ ...form, priceCents: Number(e.target.value) })
                }
                placeholder="0 表示免费"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="月积分">
              <input
                type="number"
                value={form.creditsMonthly}
                onChange={(e) =>
                  setForm({ ...form, creditsMonthly: Number(e.target.value) })
                }
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="模型档位">
              <input
                value={form.modelTier}
                onChange={(e) =>
                  setForm({ ...form, modelTier: e.target.value })
                }
                placeholder="例如 standard"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="最大并发">
              <input
                type="number"
                value={form.maxConcurrentGen}
                onChange={(e) =>
                  setForm({
                    ...form,
                    maxConcurrentGen: Number(e.target.value),
                  })
                }
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="排序">
              <input
                type="number"
                value={form.sortOrder}
                onChange={(e) =>
                  setForm({ ...form, sortOrder: Number(e.target.value) })
                }
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="启用">
              <label className="flex h-[34px] items-center gap-2 text-xs text-[#c7cad0]">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) =>
                    setForm({ ...form, enabled: e.target.checked })
                  }
                  className="size-4 accent-[#7dd3fc]"
                />
                启用此套餐
              </label>
            </FormField>
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#f1f1f2] px-4 text-xs font-bold text-[#18191b] transition hover:bg-white disabled:opacity-60"
            >
              {submitting ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : (
                <Check className="size-3.5" />
              )}
              保存
            </button>
            <button
              type="button"
              onClick={cancelForm}
              className="inline-flex h-8 items-center rounded-md border border-[#35383e] px-3 text-xs font-bold text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white"
            >
              取消
            </button>
          </div>
        </form>
      ) : null}

      {/* Table */}
      <div className="mt-5">
        {state.status === "loading" ? (
          <div className="flex items-center justify-center py-12">
            <LoaderCircle className="size-5 animate-spin text-[#858a93]" />
          </div>
        ) : state.status === "error" ? (
          <div className="flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            {state.message}
          </div>
        ) : state.plans.length === 0 ? (
          <div className="rounded-lg border border-[#2a2c30] bg-[#202225] py-12 text-center">
            <CreditCard className="mx-auto size-6 text-[#555a63]" />
            <p className="mt-2 text-xs text-[#777c85]">
              暂无套餐，点击右上角新增。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2a2c30]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2c30] bg-[#202225] text-[#777c85]">
                <tr>
                  <th className="px-3 py-2 font-bold">ID</th>
                  <th className="px-3 py-2 font-bold">名称</th>
                  <th className="px-3 py-2 font-bold">价格</th>
                  <th className="px-3 py-2 font-bold">月积分</th>
                  <th className="px-3 py-2 font-bold">模型档位</th>
                  <th className="px-3 py-2 font-bold">并发</th>
                  <th className="px-3 py-2 font-bold">排序</th>
                  <th className="px-3 py-2 font-bold">状态</th>
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2c30]">
                {state.plans.map((p) => (
                  <tr key={p.id} className="bg-[#18191b]">
                    <td className="px-3 py-2.5 font-bold text-[#e0e1e4]">
                      {p.id}
                    </td>
                    <td className="px-3 py-2.5 text-[#c9ccd2]">{p.name}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {formatPrice(p.priceCents)}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.creditsMonthly}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.modelTier || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.maxConcurrentGen}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.sortOrder}
                    </td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                          p.enabled
                            ? "border border-[#1f4a2f] bg-[#15291c] text-[#7ed99a]"
                            : "border border-[#4a4a4a] bg-[#2a2a2a] text-[#858a93]"
                        }`}
                      >
                        {p.enabled ? "启用" : "停用"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => startEdit(p)}
                        className="rounded-md px-2 py-1 text-[11px] font-bold text-[#c7cad0] transition hover:bg-[#2a2c30] hover:text-white"
                      >
                        编辑
                      </button>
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
      <span className="mb-1 flex items-center text-[11px] font-bold text-[#858a93]">
        {label}
      </span>
      {children}
    </label>
  );
}
