"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Plus,
  Server,
  Trash2,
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

const TABLE_HEADS = ["ID", "名称", "Base URL", "凭证", "排序", "状态"];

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
          <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">
            Provider 管理
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            管理模型 Provider 的接入配置。
          </p>
        </div>
        <Button onClick={startCreate} size="sm">
          <Plus className="size-3.5" />
          新增 Provider
        </Button>
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <Dialog
        open={showForm}
        onOpenChange={(v) => {
          if (submitting) return;
          if (!v) cancelForm();
          else setShowForm(true);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingProvider ? "编辑 Provider" : "新增 Provider"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="ID">
                <Input
                  value={form.id}
                  onChange={(e) => setForm({ ...form, id: e.target.value })}
                  placeholder="例如 openai"
                />
              </FormField>
              <FormField label="平台">
                <Input
                  value={form.platformCode}
                  onChange={(e) =>
                    setForm({ ...form, platformCode: e.target.value })
                  }
                  placeholder="例如 openai"
                />
              </FormField>
              <FormField label="显示名称">
                <Input
                  value={form.displayName}
                  onChange={(e) =>
                    setForm({ ...form, displayName: e.target.value })
                  }
                  placeholder="例如 OpenAI"
                />
              </FormField>
              <FormField label="Base URL">
                <Input
                  value={form.baseUrl}
                  onChange={(e) =>
                    setForm({ ...form, baseUrl: e.target.value })
                  }
                  placeholder="https://api.openai.com/v1"
                />
              </FormField>
              <FormField
                label={
                  editingProvider?.apiKeyConfigured
                    ? "API Key（留空保持不变）"
                    : "API Key"
                }
              >
                <Input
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
                />
              </FormField>
              <FormField label="凭证名称">
                <Input
                  value={form.credentialName}
                  onChange={(e) =>
                    setForm({ ...form, credentialName: e.target.value })
                  }
                  placeholder="例如 text-primary"
                />
              </FormField>
              <FormField label="凭证用途">
                <select
                  value={form.credentialPurpose}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      credentialPurpose:
                        e.target.value as ProviderUpsertBody["credentialPurpose"],
                    })
                  }
                  className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-xs text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                >
                  <option value="general">通用</option>
                  <option value="text">文本</option>
                  <option value="image">图片</option>
                  <option value="video">视频</option>
                  <option value="audio">音频</option>
                </select>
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
                  启用此 Provider
                </label>
              </FormField>
            </div>

            {actionError ? (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                {actionError}
              </div>
            ) : null}

            <DialogFooter className="mt-2">
              <Button
                type="button"
                onClick={cancelForm}
                variant="outline"
                disabled={submitting}
              >
                取消
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <LoaderCircle className="size-3.5 animate-spin" />
                ) : (
                  <Check className="size-3.5" />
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
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {TABLE_HEADS.map((h) => (
                    <th key={h} className="px-3 py-2 font-bold">
                      {h}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: 5 }).map((_, i) => (
                  <tr key={i} className="bg-background">
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-16" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-24" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-40" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-16" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-3.5 w-8" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="h-4 w-12 rounded-full" />
                    </td>
                    <td className="px-3 py-2.5">
                      <Skeleton className="ml-auto h-5 w-20" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : state.status === "error" ? (
          <div className="flex flex-col items-start gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
            <div className="flex items-start gap-2">
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              {state.message}
            </div>
            <Button onClick={load} variant="outline" size="sm">
              重试
            </Button>
          </div>
        ) : state.providers.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center">
            <Server className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs text-muted-foreground">
              暂无 Provider，点击右上角新增。
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {TABLE_HEADS.map((h) => (
                    <th key={h} className="px-3 py-2 font-bold">
                      {h}
                    </th>
                  ))}
                  <th className="px-3 py-2 font-bold text-right">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.providers.map((p) => (
                  <tr key={p.id} className="bg-background">
                    <td className="px-3 py-2.5 font-bold text-foreground">
                      {p.id}
                    </td>
                    <td className="px-3 py-2.5 text-foreground">
                      {p.displayName}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.baseUrl || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.apiKeyConfigured ? "已配置" : "未配置"}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {p.sortOrder}
                    </td>
                    <td className="px-3 py-2.5">
                      <Badge variant={p.enabled ? "secondary" : "outline"}>
                        {p.enabled ? "启用" : "停用"}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => startEdit(p)}
                        >
                          编辑
                        </Button>
                        <Button
                          variant="destructive"
                          size="icon-sm"
                          onClick={() => handleDelete(p.id)}
                          disabled={deletingId === p.id}
                          aria-label={`删除 ${p.id}`}
                        >
                          {deletingId === p.id ? (
                            <LoaderCircle className="size-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="size-3.5" />
                          )}
                        </Button>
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
      <span className="mb-1 flex items-center text-[11px] font-bold text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  );
}
