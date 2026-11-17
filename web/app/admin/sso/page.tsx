"use client";

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "../_components/confirm-dialog";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { deleteOidcProviderConfig, listOidcProviderConfigs, type OidcProviderRow } from "@/lib/auth/oidc-admin-client";
import { OidcProviderForm } from "./_components/oidc-provider-form";

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; providers: OidcProviderRow[] };

export default function AdminSsoPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<OidcProviderRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OidcProviderRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(() => {
    setState({ status: "loading" });
    listOidcProviderConfigs()
      .then((providers) => setState({ status: "ok", providers }))
      .catch((err: unknown) => {
        setState({
          status: "error",
          message: err instanceof Error ? err.message : "加载身份提供方列表失败。",
        });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function startCreate() {
    setEditing(null);
    setShowForm(true);
    setActionError("");
  }

  function startEdit(provider: OidcProviderRow) {
    setEditing(provider);
    setShowForm(true);
    setActionError("");
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
  }

  async function handleDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    setActionError("");
    try {
      await deleteOidcProviderConfig(deleteTarget.id);
      setDeleteTarget(null);
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "删除失败，请重试。");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  }

  const columns: ColumnDef<OidcProviderRow>[] = [
    {
      accessorKey: "displayName",
      header: "名称",
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.displayName}</span>,
    },
    {
      accessorKey: "code",
      header: "code",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.code}</span>,
    },
    {
      accessorKey: "issuer",
      header: "issuer",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.issuer}</span>,
    },
    {
      accessorKey: "emailLinkMode",
      header: "账号关联",
      cell: ({ row }) => (
        <span className="text-muted-foreground">
          {row.original.emailLinkMode === "auto" ? "自动合并" : "手动绑定"}
        </span>
      ),
    },
    {
      accessorKey: "clientSecretConfigured",
      header: "密钥",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{row.original.clientSecretConfigured ? "已配置" : "未配置"}</span>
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
            aria-label={`编辑 ${row.original.code}`}
            title="编辑"
          >
            <Pencil className="size-3.5" />
          </Button>
          <Button
            variant="ghost"
            size="icon-xs"
            className="hover:bg-destructive/10 hover:text-destructive"
            onClick={() => setDeleteTarget(row.original)}
            disabled={deleting}
            aria-label={`删除 ${row.original.code}`}
            title="删除"
          >
            {deleting ? <LoaderCircle className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader title="企业 SSO" description="管理 OIDC 身份提供方与企业登录策略。">
        <Button onClick={startCreate} size="sm">
          <Plus className="size-3.5" />
          新增身份提供方
        </Button>
      </AdminPageHeader>

      {actionError && !showForm ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={state.status === "ok" ? state.providers : []}
          searchPlaceholder="搜索名称、code、issuer…"
          loading={state.status === "loading"}
          emptyMessage="暂无身份提供方，点击右上角新增。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={startEdit}
        />
      </div>

      <OidcProviderForm
        open={showForm}
        provider={editing}
        onClose={closeForm}
        onSaved={() => {
          closeForm();
          load();
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="删除身份提供方"
        description={<>确定删除「{deleteTarget?.displayName}」？仍有外部身份使用它时服务端会拒绝删除。</>}
        confirmText="删除"
        destructive
        loading={deleting}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
