"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Boxes, LoaderCircle } from "lucide-react";

import { listModels, saveModel, type ModelRow, type ModelSaveBody } from "@/lib/zhiying/admin/client";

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
        <h1 className="text-lg font-black tracking-[-0.04em] text-[#f1f1f2]">
          可用模型
        </h1>
        <p className="mt-1 text-xs text-[#858a93]">
          管理面向用户的模型目录与启用状态。模型中立：仅已验证的模型应启用（当前 Seedance 经 Chatfire 可用；Kling 需凭证）。
        </p>
      </div>

      {actionError ? (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-[#5a3530] bg-[#2a1512] px-3.5 py-3 text-xs text-[#e8a09a]">
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          {actionError}
        </div>
      ) : null}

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
        ) : state.models.length === 0 ? (
          <div className="rounded-lg border border-[#2a2c30] bg-[#202225] py-12 text-center">
            <Boxes className="mx-auto size-6 text-[#555a63]" />
            <p className="mt-2 text-xs text-[#777c85]">暂无模型记录。</p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2a2c30]">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#2a2c30] bg-[#202225] text-[#777c85]">
                <tr>
                  <th className="px-3 py-2 font-bold">ID</th>
                  <th className="px-3 py-2 font-bold">名称</th>
                  <th className="px-3 py-2 font-bold">模态</th>
                  <th className="px-3 py-2 font-bold">Provider</th>
                  <th className="px-3 py-2 font-bold">协议</th>
                  <th className="px-3 py-2 font-bold">积分</th>
                  <th className="px-3 py-2 font-bold">最低等级</th>
                  <th className="px-3 py-2 font-bold">能力</th>
                  <th className="px-3 py-2 font-bold">状态</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2a2c30]">
                {state.models.map((m) => (
                  <tr key={m.id} className="bg-[#18191b]">
                    <td className="px-3 py-2.5 font-bold text-[#e0e1e4]">{m.id}</td>
                    <td className="px-3 py-2.5 text-[#c9ccd2]">{m.displayName}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {MODALITY_LABEL[m.modality] ?? m.modality}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">
                      {m.providerInstanceId || "—"}
                    </td>
                    <td className="px-3 py-2.5 text-[#858a93]">{m.protocol || "—"}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">{m.creditCost}</td>
                    <td className="px-3 py-2.5 text-[#858a93]">{m.minModelTier || "—"}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {m.supportsVision ? (
                          <span className="rounded border border-[#2a4a4a] bg-[#15291f] px-1.5 py-0.5 text-[10px] text-[#7ed99a]">视觉</span>
                        ) : null}
                        {m.supportsTools ? (
                          <span className="rounded border border-[#3a3a2a] bg-[#2a2a1c] px-1.5 py-0.5 text-[10px] text-[#d9c97a]">工具</span>
                        ) : null}
                        {!m.supportsVision && !m.supportsTools ? (
                          <span className="text-[#5f646d]">—</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <button
                        type="button"
                        onClick={() => toggleEnabled(m)}
                        disabled={togglingId === m.id}
                        title={m.enabled ? "点击停用" : "点击启用"}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold transition disabled:opacity-60 ${
                          m.enabled
                            ? "border border-[#1f4a2f] bg-[#15291c] text-[#7ed99a] hover:bg-[#1a3324]"
                            : "border border-[#4a4a4a] bg-[#2a2a2a] text-[#858a93] hover:bg-[#333]"
                        }`}
                      >
                        {togglingId === m.id ? (
                          <LoaderCircle className="size-3 animate-spin" />
                        ) : null}
                        {m.enabled ? "启用" : "停用"}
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
