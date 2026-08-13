"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Boxes, LoaderCircle } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { listModels, saveModel, type ModelRow, type ModelSaveBody } from "@/lib/zhiying/admin/client";

const MODALITY_LABEL: Record<string, string> = {
  text: "文本",
  image: "图片",
  video: "视频",
  audio: "音频",
};

const COLUMNS = ["ID", "名称", "模态", "Provider", "协议", "积分", "最低等级", "能力", "状态"] as const;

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

  return (
    <div className="p-6">
      <div>
        <h1 className="text-lg font-black tracking-[-0.04em] text-foreground">
          可用模型
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          管理面向用户的模型目录与启用状态。模型中立：仅已验证的模型应启用（当前 Seedance 经 Chatfire 可用；Kling 需凭证）。
        </p>
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs text-destructive">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

      <div className="mt-5">
        {state.status === "loading" ? (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {COLUMNS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="bg-background">
                    {COLUMNS.map((c) => (
                      <td key={c} className="px-3 py-2.5">
                        <Skeleton className="h-3 w-full max-w-[6rem]" />
                      </td>
                    ))}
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
            <Button variant="outline" size="xs" onClick={load}>
              重试
            </Button>
          </div>
        ) : state.models.length === 0 ? (
          <div className="rounded-lg border border-border bg-card py-12 text-center">
            <Boxes className="mx-auto size-6 text-muted-foreground" />
            <p className="mt-2 text-xs text-muted-foreground">暂无模型记录。</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-card text-muted-foreground">
                <tr>
                  {COLUMNS.map((c) => (
                    <th key={c} className="px-3 py-2 font-bold">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {state.models.map((m) => (
                  <tr key={m.id} className="bg-background">
                    <td className="px-3 py-2.5 font-bold text-foreground">{m.id}</td>
                    <td className="px-3 py-2.5 text-foreground">{m.displayName}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {MODALITY_LABEL[m.modality] ?? m.modality}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">
                      {m.providerInstanceId || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.protocol || "—"}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.creditCost}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{m.minModelTier || "—"}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {m.supportsVision ? <Badge variant="secondary">视觉</Badge> : null}
                        {m.supportsTools ? <Badge variant="secondary">工具</Badge> : null}
                        {!m.supportsVision && !m.supportsTools ? (
                          <span className="text-muted-foreground">—</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <Button
                        type="button"
                        variant={m.enabled ? "secondary" : "outline"}
                        size="xs"
                        onClick={() => toggleEnabled(m)}
                        disabled={togglingId === m.id}
                        title={m.enabled ? "点击停用" : "点击启用"}
                      >
                        {togglingId === m.id ? <LoaderCircle className="animate-spin" /> : null}
                        {m.enabled ? "启用" : "停用"}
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
