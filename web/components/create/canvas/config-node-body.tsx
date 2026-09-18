"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, FileText, Film, ImageIcon, Play, Volume2 } from "lucide-react";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerModality } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";

/**
 * 生成配置节点卡体（D1）：卡面即生成器——模式 segment + 上游输入统计 chip +
 * 模型选择 + 参数 chip + 生成键。配置持久化在 node.config（扁平 Record），
 * 写回走 zhiying:config-node-update，提交走 zhiying:config-generate——
 * 两个事件由 canvas-config-node.ts 监听统一处理，卡片不直接碰 setWorkflow。
 */

export const CONFIG_NODE_UPDATE_EVENT = "zhiying:config-node-update";
export const CONFIG_NODE_GENERATE_EVENT = "zhiying:config-generate";

const MODES: Array<{ id: ComposerModality; label: string; icon: typeof ImageIcon }> = [
  { id: "image", label: "图", icon: ImageIcon },
  { id: "video", label: "视", icon: Film },
  { id: "audio", label: "音", icon: Volume2 },
  { id: "text", label: "文", icon: FileText },
];

const INPUT_BUCKETS: Array<{ key: ComposerModality; label: string }> = [
  { key: "text", label: "提示词" },
  { key: "image", label: "参考图" },
  { key: "video", label: "参考视频" },
  { key: "audio", label: "参考音频" },
];

function configString(node: WorkflowNode, key: string, fallback = ""): string {
  const value = node.config?.[key];
  return typeof value === "string" ? value : fallback;
}

function configNumber(node: WorkflowNode, key: string, fallback: number): number {
  const value = Number(node.config?.[key]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function updateConfig(nodeId: string, patch: Record<string, string | number>) {
  window.dispatchEvent(new CustomEvent(CONFIG_NODE_UPDATE_EVENT, { detail: { nodeId, patch } }));
}

export function ConfigNodeBody({ node, inputs }: { node: WorkflowNode; inputs: ComposerReferenceCard[] }) {
  const mode = (MODES.some((item) => item.id === node.config?.mode) ? configString(node, "mode") : "image") as ComposerModality;
  const prompt = configString(node, "prompt");
  const imageCount = configNumber(node, "imageCount", 1);
  const videoDuration = configNumber(node, "videoDuration", 5);
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const counts = useMemo(() => {
    const tally = { text: 0, image: 0, video: 0, audio: 0 } as Record<ComposerModality, number>;
    for (const input of inputs) tally[input.sourceNodeKind] += 1;
    return tally;
  }, [inputs]);

  useEffect(() => {
    let cancelled = false;
    void listComposerModels(mode)
      .then((catalog) => { if (!cancelled) setModels(catalog); })
      .catch(() => { if (!cancelled) setModels([]); });
    return () => { cancelled = true; };
  }, [mode]);

  const enabledModels = models.filter((model) => model.enabled);
  const configuredModel = configString(node, "modelId");
  const effectiveModel = enabledModels.some((model) => model.id === configuredModel)
    ? configuredModel
    : enabledModels[0]?.id ?? configuredModel;
  const modelLabel = enabledModels.find((model) => model.id === effectiveModel)?.displayName ?? effectiveModel ?? "自动";
  const canGenerate = Boolean(prompt.trim() || inputs.length) && !submitting;

  const generate = () => {
    if (!canGenerate) return;
    // 提交前把模型选择固化进 config，handler 只读 node.config（单一事实源）。
    if (effectiveModel && effectiveModel !== configuredModel) updateConfig(node.id, { modelId: effectiveModel });
    setSubmitting(true);
    window.dispatchEvent(new CustomEvent(CONFIG_NODE_GENERATE_EVENT, {
      detail: {
        nodeId: node.id,
        done: () => setSubmitting(false),
      },
    }));
    // handler 异步提交；若 3s 内未回 done（如事件未挂载），自动解锁防卡死。
    window.setTimeout(() => setSubmitting(false), 3000);
  };

  return (
    <div className="flex size-full flex-col gap-1.5 bg-surface-deep p-2.5" data-config-node-body>
      {/* 模式 segment */}
      <div className="flex items-center gap-1">
        <span className="mr-auto text-[11px] font-semibold text-ink">生成配置</span>
        <div className="flex rounded-md border border-line-soft bg-surface-node p-0.5" role="group" aria-label="生成模式">
          {MODES.map((item) => {
            const active = item.id === mode;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                title={item.label}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors duration-150 ${active ? "bg-surface-hover text-ink" : "text-ink-floor hover:text-ink-muted"}`}
                onClick={(event) => { event.stopPropagation(); updateConfig(node.id, { mode: item.id }); }}
              >
                <item.icon className="size-3" />{item.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* 上游输入统计 */}
      <div className="flex flex-wrap gap-1" aria-label="上游输入">
        {INPUT_BUCKETS.map((bucket) => (
          <span
            key={bucket.key}
            className={`rounded border px-1.5 py-0.5 text-[10px] tabular-nums ${counts[bucket.key] ? "border-line-soft bg-surface-node text-ink-muted" : "border-line-soft/50 text-ink-floor/60"}`}
          >
            {bucket.label} {counts[bucket.key]}
          </span>
        ))}
      </div>

      {/* 提示词 */}
      <textarea
        value={prompt}
        rows={3}
        placeholder="描述要生成的内容，@ 可引用上游节点…"
        aria-label="配置提示词"
        className="min-h-0 flex-1 resize-none rounded-md border border-line-soft bg-surface-node px-2 py-1.5 text-[11px] leading-4 text-ink placeholder:text-ink-floor/60 focus:border-line-strong focus:outline-none"
        onChange={(event) => updateConfig(node.id, { prompt: event.target.value })}
        onPointerDown={(event) => event.stopPropagation()}
      />

      {/* 模型 + 参数 */}
      <div className="flex items-center gap-1">
        <div className="relative min-w-0 flex-1">
          <select
            value={effectiveModel}
            aria-label="生成模型"
            className="w-full appearance-none truncate rounded-md border border-line-soft bg-surface-node py-1 pl-2 pr-6 text-[10px] text-ink-muted focus:border-line-strong focus:outline-none"
            onChange={(event) => updateConfig(node.id, { modelId: event.target.value })}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {enabledModels.length
              ? enabledModels.map((model) => <option key={model.id} value={model.id}>{model.displayName}</option>)
              : <option value={effectiveModel}>{modelLabel}</option>}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-3 -translate-y-1/2 text-ink-floor" aria-hidden="true" />
        </div>
        {mode === "image" ? (
          <select
            value={imageCount}
            aria-label="生成张数"
            className="rounded-md border border-line-soft bg-surface-node px-1.5 py-1 text-[10px] text-ink-muted focus:border-line-strong focus:outline-none"
            onChange={(event) => updateConfig(node.id, { imageCount: Number(event.target.value) })}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {[1, 2, 4].map((count) => <option key={count} value={count}>{count} 张</option>)}
          </select>
        ) : null}
        {mode === "video" ? (
          <select
            value={videoDuration}
            aria-label="视频时长"
            className="rounded-md border border-line-soft bg-surface-node px-1.5 py-1 text-[10px] text-ink-muted focus:border-line-strong focus:outline-none"
            onChange={(event) => updateConfig(node.id, { videoDuration: Number(event.target.value) })}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {[5, 10].map((seconds) => <option key={seconds} value={seconds}>{seconds}s</option>)}
          </select>
        ) : null}
      </div>

      {/* 生成键 */}
      <button
        type="button"
        disabled={!canGenerate}
        className="flex items-center justify-center gap-1.5 rounded-md border border-line-soft bg-surface-hover py-1.5 text-[11px] font-semibold text-ink transition-colors duration-150 hover:bg-surface-node disabled:cursor-not-allowed disabled:opacity-40"
        onClick={(event) => { event.stopPropagation(); generate(); }}
      >
        {submitting
          ? <span className="size-3 animate-spin rounded-full border border-line border-t-ink-soft" />
          : <Play className="size-3" />}
        {submitting ? "提交中" : "开始生成"}
      </button>
    </div>
  );
}
