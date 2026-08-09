"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Plus,
  Server,
  Trash2,
  X,
} from "lucide-react";

import {
  deleteProvider,
  listProviders,
  upsertProvider,
  type ProviderRow,
  type ProviderUpsertBody,
} from "@/lib/zhiying/admin/client";

const EMPTY_FORM: ProviderUpsertBody = {
  id: "",
  platformCode: "openai",
  displayName: "",
  baseUrl: "",
  apiKey: "",
  credentialName: "default",
  credentialPurpose: "general",
  enabled: true,
  sortOrder: 0,
};

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; providers: ProviderRow[] };

export default function AdminProvidersPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [form, setForm] = useState<ProviderUpsertBody>(EMPTY_FORM);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    listProviders()
      .then((providers) => setState({ status: "ok", providers }))
      .catch((err: unknown) => {
        const msg =
          err instanceof Error ? err.message : "加载 Provider 列表失败。";
        setState({ status: "error", message: msg });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const editingProvider =
    state.status === "ok"
      ? state.providers.find((provider) => provider.id === form.id) ?? null
      : null;

  function startEdit(provider: ProviderRow) {
    setForm({
      id: provider.id,
      platformCode: provider.platformCode || "openai",
      displayName: provider.displayName,
      baseUrl: provider.baseUrl,
      apiKey: "",
      credentialName: provider.credentialName || "default",
      credentialPurpose:
        provider.credentialPurpose === "text" ||
        provider.credentialPurpose === "image" ||
        provider.credentialPurpose === "video" ||
        provider.credentialPurpose === "audio"
          ? provider.credentialPurpose
          : "general",
      enabled: provider.enabled,
      sortOrder: provider.sortOrder,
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
    if (!form.id.trim() || !form.displayName.trim()) {
      setActionError("ID 和显示名称不能为空。");
      return;
    }
    setSubmitting(true);
    setActionError("");
    try {
      await upsertProvider({ ...form, sortOrder: Number(form.sortOrder) || 0 });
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

  async function handleDelete(id: string) {
    if (!window.confirm(`确定删除 Provider「${id}」？`)) return;
    setDeletingId(id);
    setActionError("");
    try {
      await deleteProvider(id);
      load();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "删除失败，请重试。",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="p-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">
            Provider 管理
          </h1>
          <p className="mt-1 text-xs text-[#858a93]">
            管理模型 Provider 的接入配置。
          </p>
        </div>
        {!showForm ? (
          <button
            type="button"
            onClick={startCreate}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#f1f1f2] px-3 text-xs font-bold text-[#18191b] transition hover:bg-white"
          >
            <Plus className="size-3.5" />
            新增 Provider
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
              {editingProvider
                ? "编辑 Provider"
                : "新增 Provider"}
            </span>
            <button
              type="button"
              onClick={cancelForm}
              className="grid size-7 place-items-center rounded-md text-[#858a93] transition hover:bg-[#2a2c30] hover:text-white"
            >
              <X className="size-3.5" />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label="ID">
              <input
                value={form.id}
                onChange={(e) =>
                  setForm({ ...form, id: e.target.value })
                }
                placeholder="例如 openai"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="平台">
              <input
                value={form.platformCode}
                onChange={(e) =>
                  setForm({ ...form, platformCode: e.target.value })
                }
                placeholder="例如 openai"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="显示名称">
              <input
                value={form.displayName}
                onChange={(e) =>
                  setForm({ ...form, displayName: e.target.value })
                }
                placeholder="例如 OpenAI"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="Base URL">
              <input
                value={form.baseUrl}
                onChange={(e) =>
                  setForm({ ...form, baseUrl: e.target.value })
                }
                placeholder="https://api.openai.com/v1"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField
              label={
                editingProvider?.apiKeyConfigured
                  ? "API Key（留空保持不变）"
                  : "API Key"
              }
            >
              <input
                type="password"
                value={form.apiKey}
                onChange={(e) =>
                  setForm({ ...form, apiKey: e.target.value })
                }
                required={!editingProvider?.apiKeyConfigured}
                autoComplete="new-password"
                placeholder={
                  editingProvider?.apiKeyConfigured
                    ? "已配置，留空保持不变"
                    : "请输入 API Key"
                }
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="凭证名称">
              <input
                value={form.credentialName}
                onChange={(e) =>
                  setForm({ ...form, credentialName: e.target.value })
                }
                placeholder="例如 text-primary"
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93] placeholder:text-[#777c85]"
              />
            </FormField>
            <FormField label="凭证用途">
              <select
                value={form.credentialPurpose}
                onChange={(e) =>
                  setForm({
                    ...form,
                    credentialPurpose: e.target.value as ProviderUpsertBody["credentialPurpose"],
                  })
                }
                className="h-[34px] w-full rounded-md border border-[#3b3e44] bg-[#18191b] px-2.5 text-xs text-[#e0e1e4] outline-none transition focus:border-[#858a93]"
              >
                <option value="general">通用</option>
                <option value="text">文本</option>
                <option value="image">图片</option>
                <option value="video">视频</option>
                <option value="audio">音频</option>
              </select>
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
                启用此 Provider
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
        ) : state.providers.length === 0 ? (
          <div className="rounded-lg border border-[#2a2c30] bg-[#202225] py-12 text-center">
            <Server className="mx-auto size-6 text-[#555a63]" />
            <p className="mt-2 text-xs text-[#777c85]">
              暂无 Provider，点击右上角新增。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2a2c30]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2c30] bg-[#202225] text-[#777c85]">
                <tr>
                  <th className="px-3 py-2 font-bold">ID</th>
                  <th className="px-3 py-2 font-bold">名称</th>
                  <th className="px-3 py-2 font-bold">Base URL</th>
                  <th className="px-3 py-2 font-bold">凭证</th>
                  <th className="px-3 py-2 font-bold">排序</th>
                  <th className="px-3 py-2 font-bold">状态</th>
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2c30]">
                {state.providers.map((p) => (
                  <tr key={p.id} className="bg-[#18191b]">
                    <td className="px-3 py-2.5 font-bold text-[#e0e1e4]">
                      {p.id}
                    </td>
                    <td className="px-3 py-2.5 text-[#c9ccd2]">
                      {p.displayName}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.baseUrl || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {p.apiKeyConfigured ? "已配置" : "未配置"}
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
                    <td className="px-3 py-2.5">
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => startEdit(p)}
                          className="rounded-md px-2 py-1 text-[11px] font-bold text-[#c7cad0] transition hover:bg-[#2a2c30] hover:text-white"
                        >
                          编辑
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(p.id)}
                          disabled={deletingId === p.id}
                          className="grid size-7 place-items-center rounded-md text-[#858a93] transition hover:bg-[#2a1512] hover:text-[#e8a09a] disabled:opacity-40"
                        >
                          {deletingId === p.id ? (
                            <LoaderCircle className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                        </button>
                      </div>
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
