"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRightLeft, ChevronDown, FileText, Film, ImageIcon, Play, SlidersHorizontal, Volume2 } from "lucide-react";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { modelCredentialReady } from "@/lib/zhiying/studio-agent/model-catalog";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerModality } from "@/lib/zhiying/studio-agent/types";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { ComposerReferenceCard } from "@/components/canvas/composer-reference-cards";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ImageSettingsPopup, VideoSettingsPopup } from "@/components/canvas/node-local-composer-popups";
import {
  DEFAULT_IMAGE_SETTINGS,
  DEFAULT_VIDEO_SETTINGS,
  GEN_TYPES,
  type ImageSettings,
  type VideoSettings,
} from "@/components/canvas/node-local-composer-types";

/**
 * 存量生成配置节点卡体（dec_1DE650D7/CH2 兼容面）：
 * 新建入口已下架，本卡只服务已持久化工作区——可读、可跑、可迁。
 * 参数区与 Composer 同源（ImageSettingsPopup/VideoSettingsPopup），
 * 配置持久化在 node.config（扁平 Record）；「转为普通节点」走
 * zhiying:config-node-migrate，三个事件由 canvas-config-node.ts 统一处理。
 */

export const CONFIG_NODE_UPDATE_EVENT = "zhiying:config-node-update";
export const CONFIG_NODE_GENERATE_EVENT = "zhiying:config-generate";
export const CONFIG_NODE_MIGRATE_EVENT = "zhiying:config-node-migrate";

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

type ConfigPatch = Record<string, string | number | boolean | undefined>;

function updateConfig(nodeId: string, patch: ConfigPatch) {
  window.dispatchEvent(new CustomEvent(CONFIG_NODE_UPDATE_EVENT, { detail: { nodeId, patch } }));
}

/** node.config 扁平键 ↔ Composer 结构化 settings（同一份参数 schema 的两种持久化形态）。 */
function toImageSettings(node: WorkflowNode): ImageSettings {
  const count = configNumber(node, "imageCount", DEFAULT_IMAGE_SETTINGS.count);
  const strength = Number(node.config?.referenceStrength);
  return {
    ratio: configString(node, "imageRatio", DEFAULT_IMAGE_SETTINGS.ratio),
    resolution: (configString(node, "imageResolution") || DEFAULT_IMAGE_SETTINGS.resolution) as ImageSettings["resolution"],
    count: (count === 2 || count === 4 ? count : 1) as ImageSettings["count"],
    referenceStrength: Number.isFinite(strength) && strength >= 0 ? strength : undefined,
  };
}

function fromImageSettings(settings: ImageSettings): ConfigPatch {
  return {
    imageRatio: settings.ratio,
    imageResolution: settings.resolution,
    imageCount: settings.count,
    referenceStrength: settings.referenceStrength,
  };
}

function toVideoSettings(node: WorkflowNode): VideoSettings {
  const count = configNumber(node, "videoCount", DEFAULT_VIDEO_SETTINGS.count);
  const quality = configString(node, "videoQuality") || DEFAULT_VIDEO_SETTINGS.quality;
  return {
    ratio: configString(node, "videoRatio", DEFAULT_VIDEO_SETTINGS.ratio),
    quality: (["480p", "720p", "1080p", "4k"].includes(quality) ? quality : "720p") as VideoSettings["quality"],
    durationSeconds: configNumber(node, "videoDuration", DEFAULT_VIDEO_SETTINGS.durationSeconds),
    generateAudio: node.config?.generateAudio !== false,
    count: (count === 2 || count === 4 ? count : 1) as VideoSettings["count"],
  };
}

function fromVideoSettings(settings: VideoSettings): ConfigPatch {
  return {
    videoRatio: settings.ratio,
    videoQuality: settings.quality,
    videoDuration: settings.durationSeconds,
    generateAudio: settings.generateAudio,
    videoCount: settings.count,
  };
}

export function ConfigNodeBody({ node, inputs }: { node: WorkflowNode; inputs: ComposerReferenceCard[] }) {
  const mode = (MODES.some((item) => item.id === node.config?.mode) ? configString(node, "mode") : "image") as ComposerModality;
  const prompt = configString(node, "prompt");
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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
  // 生效模型：持久化选择优先；缺失时落到第一个「凭据就绪」条目，再退化到首条。
  const effectiveModel = enabledModels.some((model) => model.id === configuredModel)
    ? configuredModel
    : (enabledModels.find(modelCredentialReady) ?? enabledModels[0])?.id ?? configuredModel;
  const effectiveModelItem = enabledModels.find((model) => model.id === effectiveModel);
  const modelLabel = effectiveModelItem?.displayName ?? effectiveModel ?? "自动";
  // credentialReady=false 的常驻 BYOK 条目：可见可选中但不可生成——不静默回落平台价。
  const modelBlocked = effectiveModelItem ? !modelCredentialReady(effectiveModelItem) : false;
  const canGenerate = Boolean(prompt.trim() || inputs.length) && !submitting && !modelBlocked;

  const imageSettings = toImageSettings(node);
  const videoSettings = toVideoSettings(node);
  const settingsLabel = mode === "image"
    ? `${imageSettings.ratio} · ${imageSettings.resolution.toUpperCase()} · ${imageSettings.count}张`
    : mode === "video"
      ? `${videoSettings.ratio} · ${videoSettings.quality.toUpperCase()} · ${videoSettings.durationSeconds}s`
      : null;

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

  const migrate = () => {
    window.dispatchEvent(new CustomEvent(CONFIG_NODE_MIGRATE_EVENT, { detail: { nodeId: node.id } }));
  };

  return (
    <div className="flex size-full flex-col gap-1.5 bg-surface-deep p-2.5" data-config-node-body>
      {/* 模式 segment + 迁移 CTA */}
      <div className="flex items-center gap-1">
        <span className="mr-auto text-[11px] font-semibold text-ink">生成配置</span>
        <button
          type="button"
          title="转为普通节点：配置与连线迁移到同类型节点，此后用节点 Composer 生成"
          aria-label="转为普通节点"
          className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-ink-floor transition-colors duration-150 hover:bg-surface-hover hover:text-ink-muted"
          onClick={(event) => { event.stopPropagation(); migrate(); }}
          onPointerDown={(event) => event.stopPropagation()}
        >
          <ArrowRightLeft className="size-3" />转普通
        </button>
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

      {/* 模型 + 参数（与 Composer 同源的设置弹层） */}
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
              ? enabledModels.map((model) => (
                  <option key={model.id} value={model.id} disabled={!modelCredentialReady(model)}>
                    {model.displayName}{modelCredentialReady(model) ? "" : "（需配置密钥）"}
                  </option>
                ))
              : <option value={effectiveModel}>{modelLabel}</option>}
          </select>
          <ChevronDown className="pointer-events-none absolute right-1.5 top-1/2 size-3 -translate-y-1/2 text-ink-floor" aria-hidden="true" />
        </div>
        {mode === "video" ? (
          <select
            value={configString(node, "generationType") || "text-to-video"}
            aria-label="视频生成类型"
            className="shrink-0 rounded-md border border-line-soft bg-surface-node px-1.5 py-1 text-[10px] text-ink-muted focus:border-line-strong focus:outline-none"
            onChange={(event) => updateConfig(node.id, { generationType: event.target.value })}
            onPointerDown={(event) => event.stopPropagation()}
          >
            {GEN_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
          </select>
        ) : null}
        {settingsLabel ? (
          <Popover open={settingsOpen} onOpenChange={setSettingsOpen}>
            <PopoverTrigger
              render={(
                <button
                  type="button"
                  aria-label="生成参数"
                  className="flex shrink-0 items-center gap-1 rounded-md border border-line-soft bg-surface-node px-1.5 py-1 text-[10px] text-ink-muted transition-colors duration-150 hover:text-ink focus:border-line-strong focus:outline-none"
                  onPointerDown={(event) => event.stopPropagation()}
                />
              )}
            >
              <SlidersHorizontal className="size-3" /><span className="max-w-[92px] truncate">{settingsLabel}</span>
            </PopoverTrigger>
            <PopoverContent side="top" align="end" className="w-auto p-0">
              {mode === "image"
                ? <ImageSettingsPopup settings={imageSettings} onChange={(next) => updateConfig(node.id, fromImageSettings(next))} />
                : null}
              {mode === "video"
                ? <VideoSettingsPopup settings={videoSettings} onChange={(next) => updateConfig(node.id, fromVideoSettings(next))} />
                : null}
            </PopoverContent>
          </Popover>
        ) : null}
      </div>

      {/* BYOK 常驻条目凭据未就绪：可见但不可生成，给出去设置页的 CTA。 */}
      {modelBlocked ? (
        <p className="text-[10px] leading-4 text-ink-floor">
          该模型需要先配置平台密钥 ·{" "}
          <Link href="/settings" className="text-accent-info underline underline-offset-2 transition hover:opacity-80">
            去设置页配置密钥
          </Link>
        </p>
      ) : null}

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
