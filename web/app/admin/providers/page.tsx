"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Check,
  LoaderCircle,
  Pencil,
  Plus,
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DataTable } from "../_components/data-table";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { AdminPageHeader } from "../_components/page-header";
import type { ColumnDef } from "@tanstack/react-table";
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
  const [showDisabled, setShowDisabled] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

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

  // 默认只显示启用渠道（V60 后剩 agnes / siliconflow-asr / local-tts）；
  // 「显示已停用渠道」切换为全量视图，便于审计与回滚操作。
  const visibleProviders =
    state.status === "ok"
      ? state.providers.filter((provider) => showDisabled || provider.enabled)
      : [];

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
      setDeleteTarget(null);
    }
  }

  const columns: ColumnDef<ProviderRow>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => (
        <span className="font-bold text-foreground">{row.original.id}</span>
      ),
    },
    {
      accessorKey: "displayName",
      header: "名称",
      cell: ({ row }) => (
        <span className="text-foreground">{row.original.displayName}</span>
      ),
    },
    {
      accessorKey: "baseUrl",
      header: "Base URL",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.baseUrl || "—"}
        </span>
      ),
    },
    {
      accessorKey: "apiKeyConfigured",
      header: "凭证",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.apiKeyConfigured ? "已配置" : "未配置"}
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
        <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button
            variant="ghost"
            size="icon-xs"
            onClick={() => startEdit(row.original)}
            aria-label={`编辑 ${row.original.id}`}
            title="编辑"
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            className="hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setDeleteTarget(row.original.id)}
            disabled={deletingId === row.original.id}
            aria-label={`删除 ${row.original.id}`}
            title="删除"
          >
            {deletingId === row.original.id ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Trash2 className="size-3.5" />
            )}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="Provider" description="管理模型 Provider 的接入配置。">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setShowDisabled((v) => !v)}
        >
          {showDisabled ? "隐藏已停用渠道" : "显示已停用渠道"}
        </Button>
        <Button onClick={startCreate} size="sm">
          <Plus className="size-3.5" />
          新增 Provider
        </Button>
      </AdminPageHeader>

      {actionError && !showForm ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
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
                  disabled={!!editingProvider}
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
                <Select
                  value={form.credentialPurpose}
                  onValueChange={(v) =>
                    setForm({
                      ...form,
                      credentialPurpose:
                        v as ProviderUpsertBody["credentialPurpose"],
                    })
                  }
                >
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="general">通用</SelectItem>
                    <SelectItem value="text">文本</SelectItem>
                    <SelectItem value="image">图片</SelectItem>
                    <SelectItem value="video">视频</SelectItem>
                    <SelectItem value="audio">音频</SelectItem>
                  </SelectContent>
                </Select>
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
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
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

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(v) => { if (!v) setDeleteTarget(null); }}
        title="删除 Provider"
        description={<>确定删除「{deleteTarget}」？此操作不可撤销。</>}
        confirmText="删除"
        destructive
        loading={deletingId === deleteTarget}
        onConfirm={() => { if (deleteTarget) handleDelete(deleteTarget); }}
      />

      {/* Table */}
      <div className="mt-3">
        <DataTable
          columns={columns}
          data={visibleProviders}
          searchPlaceholder="搜索 ID、名称、Base URL…"
          loading={state.status === "loading"}
          emptyMessage={
            showDisabled
              ? "暂无 Provider，点击右上角新增。"
              : "暂无启用的 Provider。"
          }
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={startEdit}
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
