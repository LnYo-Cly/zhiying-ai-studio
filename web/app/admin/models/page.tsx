"use client";

import { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { AlertCircle, LoaderCircle, Pencil, Route } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { listModels, saveModel, type ModelRow, type ModelSaveBody } from "@/lib/zhiying/admin/model-catalog";
import { DataTable } from "../_components/data-table";
import { AdminPageHeader } from "../_components/page-header";
import { ModelDetailSheet } from "./model-detail-sheet";
import { ModelEditDialog } from "./model-edit-dialog";

const MODALITY_LABEL: Record<string, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
};

type PageState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ok"; models: ModelRow[] };

function toSaveBody(model: ModelRow, enabled: boolean): ModelSaveBody {
  return {
    id: model.id,
    modality: model.modality,
    providerInstanceId: model.providerInstanceId,
    protocol: model.protocol,
    displayName: model.displayName,
    contextWindowTokens: model.contextWindowTokens,
    supportsVision: model.supportsVision,
    supportsTools: model.supportsTools,
    enabled,
    metadataJson: model.metadataJson,
    creditCost: model.creditCost,
    minModelTier: model.minModelTier,
  };
}

export default function AdminModelsPage() {
  const [state, setState] = useState<PageState>({ status: "loading" });
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [detail, setDetail] = useState<ModelRow | null>(null);
  const [edit, setEdit] = useState<ModelRow | null>(null);

  const load = useCallback(() => {
    setState({ status: "loading" });
    listModels()
      .then((models) => setState({ status: "ok", models }))
      .catch((err: unknown) => {
        const msg = err instanceof Error ? err.message : "加载模型列表失败。";
        setState({ status: "error", message: msg });
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleEnabled(model: ModelRow) {
    setTogglingId(model.id);
    setActionError("");
    try {
      await saveModel(toSaveBody(model, !model.enabled));
      load();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : "切换失败，请重试。");
    } finally {
      setTogglingId(null);
    }
  }

  // ponytail: defined in-component because the 操作 cell closes over toggleEnabled/togglingId
  const columns: ColumnDef<ModelRow>[] = [
    {
      accessorKey: "id",
      header: "ID",
      cell: ({ row }) => <span className="font-bold text-foreground">{row.original.id}</span>,
    },
    { accessorKey: "displayName", header: "名称" },
    {
      accessorKey: "modality",
      header: "模态",
      cell: ({ row }) => (
        <span className="text-muted-foreground">{MODALITY_LABEL[row.original.modality] ?? row.original.modality}</span>
      ),
    },
    {
      accessorKey: "providerInstanceId",
      header: "Provider",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.providerInstanceId || "—"}</span>,
    },
    {
      accessorKey: "protocol",
      header: "协议",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.protocol || "—"}</span>,
    },
    {
      accessorKey: "creditCost",
      header: "积分",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.creditCost}</span>,
    },
    {
      accessorKey: "minModelTier",
      header: "最低等级",
      cell: ({ row }) => <span className="text-muted-foreground">{row.original.minModelTier || "—"}</span>,
    },
    {
      id: "ability",
      header: "能力",
      enableSorting: false,
      cell: ({ row }) => {
        const m = row.original;
        return (
          <div className="flex flex-wrap gap-1">
            {m.supportsVision ? <Badge variant="secondary">视觉</Badge> : null}
            {m.supportsTools ? <Badge variant="secondary">工具</Badge> : null}
            {!m.supportsVision && !m.supportsTools ? <span className="text-muted-foreground">—</span> : null}
          </div>
        );
      },
    },
    {
      id: "actions",
      header: "操作",
      enableHiding: false,
      enableSorting: false,
      cell: ({ row }) => {
        const m = row.original;
        return (
          <div className="flex items-center justify-end gap-0.5 opacity-0 transition-opacity group-hover/row:opacity-100 focus-within:opacity-100">
            <Button type="button" variant="ghost" size="icon-xs" onClick={() => setEdit(m)} aria-label={`编辑 ${m.id}`} title="编辑">
              <Pencil className="size-3.5" />
            </Button>
            <Button type="button" variant="ghost" size="icon-xs" onClick={() => setDetail(m)} aria-label={`路由/能力 ${m.id}`} title="路由/能力">
              <Route className="size-3.5" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => toggleEnabled(m)}
              disabled={togglingId === m.id}
              title={m.enabled ? "点击停用" : "点击启用"}
              className={m.enabled ? "text-foreground" : "text-muted-foreground"}
            >
              {togglingId === m.id ? <LoaderCircle className="size-3.5 animate-spin" /> : null}
              {m.enabled ? "启用" : "停用"}
            </Button>
          </div>
        );
      },
    },
  ];

  const data = state.status === "ok" ? state.models : [];

  return (
    <div className="p-4 lg:p-6">
      <AdminPageHeader
        title="可用模型"
        description="管理面向用户的模型目录、启用状态与路由/能力。模型中立：仅已验证的模型应启用。"
      />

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
          searchPlaceholder="搜索模型 ID / 名称…"
          loading={state.status === "loading"}
          emptyMessage="暂无模型记录。"
          error={state.status === "error" ? { message: state.message } : null}
          onRetry={load}
          pageSize={20}
          onRowActivate={setDetail}
        />
      </div>

      <ModelDetailSheet model={detail} open={detail != null} onOpenChange={(open) => { if (!open) setDetail(null); }} />
      <ModelEditDialog model={edit} open={edit != null} onOpenChange={(open) => { if (!open) setEdit(null); }} onSaved={load} />
    </div>
  );
}
