"use client";

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, Pencil, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  kindLabel,
  listCreativeCatalog,
  type CreativeCatalogItem,
  type CreativeCatalogKind,
} from "@/lib/zhiying/creative-catalog-api";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { CatalogItemDialog } from "./catalog-item-dialog";

const KINDS: CreativeCatalogKind[] = ["workbench_tool", "effect", "camera_move", "style_preset"];

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; items: CreativeCatalogItem[] };

export default function AdminCatalogPage() {
  const [kind, setKind] = useState<CreativeCatalogKind>("workbench_tool");
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [editing, setEditing] = useState<CreativeCatalogItem | null>(null);
  const [creating, setCreating] = useState(false);
  const [actionError, setActionError] = useState("");

  const load = useCallback(() => {
    setState({ status: "loading" });
    listCreativeCatalog({ kind, pageSize: 48 })
      .then((page) => setState({ status: "ok", items: page.items }))
      .catch((err: unknown) => {
        setState({ status: "error", message: err instanceof Error ? err.message : "加载目录失败。" });
      });
  }, [kind]);

  useEffect(() => {
    load();
  }, [load]);

  const columns: ColumnDef<CreativeCatalogItem>[] = [
    { accessorKey: "name", header: "名称" },
    {
      accessorKey: "kind",
      header: "类型",
      cell: ({ row }) => <span className="text-muted-foreground">{kindLabel(row.original.kind)}</span>,
    },
    {
      accessorKey: "tags",
      header: "标签",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.tags.join(" / ") || "—"}</span>,
    },
    {
      accessorKey: "usageCount",
      header: "使用量",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.usageCount}</span>,
    },
    {
      accessorKey: "status",
      header: "状态",
      cell: ({ row }) => <Badge variant="secondary">{row.original.status}</Badge>,
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => (
        <div className="flex items-center justify-end opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
          <Button type="button" variant="ghost" size="icon-xs" onClick={() => setEditing(row.original)} aria-label={`编辑 ${row.original.id}`} title="编辑">
            <Pencil className="size-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  const data = state.status === "ok" ? state.items : [];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="创作目录"
        description="管理特效/运镜/风格/工作台工具；workbench_tool 的 promptPayload 以 JSON 编辑，保存时服务端校验形状。"
      >
        <Button type="button" size="sm" onClick={() => { setActionError(""); setCreating(true); }}>
          <Plus className="size-3.5" />
          新建目录项
        </Button>
      </AdminPageHeader>

      <Tabs value={kind} onValueChange={(next) => setKind(next as CreativeCatalogKind)}>
        <TabsList className="mt-2">
          {KINDS.map((value) => (
            <TabsTrigger key={value} value={value}>{kindLabel(value)}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {actionError ? (
        <div className="mt-3 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-3.5 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-3">
        <DataTable
          columns={columns}
          data={data}
          searchPlaceholder="搜索名称…"
          loading={state.status === "loading"}
          emptyMessage="暂无目录项。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={setEditing}
        />
      </div>

      <CatalogItemDialog
        open={creating || editing != null}
        item={editing}
        defaultKind={kind}
        onClose={() => { setCreating(false); setEditing(null); }}
        onSaved={() => { setCreating(false); setEditing(null); load(); }}
      />
    </div>
  );
}
