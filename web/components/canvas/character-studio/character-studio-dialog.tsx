"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Alert } from "@/components/ui/alert";
import { CHARACTER_STUDIO_NAV, type CharacterStudioSectionId } from "@/lib/zhiying/character-studio";
import type { NodeContent, WorkflowNode } from "@/lib/zhiying/workflow-model";
import { StudioParamPanel } from "./studio-param-panel";
import { StudioVoicePanel } from "./voice-panel";
import { STUDIO_RATIOS, useCharacterStudio, type StudioRatio } from "./use-character-studio";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/** 造型工作室打开请求：右键菜单先到、面板后到时的跨挂载信标。 */
const pendingStudioNodes = new Set<string>();
export function requestCharacterStudio(nodeId: string) {
  pendingStudioNodes.add(nodeId);
  window.dispatchEvent(new CustomEvent("zhiying:open-character-studio", { detail: { nodeId } }));
}
export function consumeCharacterStudioRequest(nodeId: string): boolean {
  return pendingStudioNodes.delete(nodeId);
}
export const CHARACTER_STUDIO_EVENT = "zhiying:open-character-studio";

/**
 * 造型工作室（LibTV1.5）：左导航五区 / 中央设定图预览+自由文本微调 / 右侧参数或音色绑定 /
 * 底栏积分预估 + 保存（可选生成角色资产）/ 保存并添加到画布。
 */
export function CharacterStudioDialog({ node, projectId, onContentChange, onClose }: {
  node: WorkflowNode;
  projectId?: string;
  onContentChange: (content: NodeContent) => void;
  onClose: () => void;
}) {
  const [section, setSection] = useState<CharacterStudioSectionId>("face");
  const studio = useCharacterStudio({ node, projectId, onContentChange });
  const {
    stored, styling, previewUrl, previewAssetId, models, modelId, setModelId, ratio, setRatio,
    quote, quoting, generating, saving, createAsset, setCreateAsset,
    error, notice, backendReady, generate, save,
  } = studio;

  const busy = generating || saving;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <DialogContent
        showCloseButton
        className="flex h-[min(82vh,640px)] w-[min(96vw,1024px)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
        data-character-studio
      >
        <DialogTitle className="sr-only">造型工作室 · {stored.name || node.title}</DialogTitle>

        {/* 头部 */}
        <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-4 py-2.5">
          <Sparkles className="size-4 text-ink-muted" aria-hidden="true" />
          <span className="text-sm font-bold text-ink">造型工作室</span>
          <span className="truncate text-xs text-ink-floor">{stored.name || node.title || "未命名角色"}</span>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* 左导航 */}
          <nav className="flex w-[104px] shrink-0 flex-col gap-0.5 border-r border-line-soft bg-surface-deep/60 p-2" aria-label="造型分区">
            {CHARACTER_STUDIO_NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={section === item.id}
                onClick={() => setSection(item.id)}
                className={`rounded-md px-2.5 py-2 text-left text-[12px] font-medium transition ${
                  section === item.id ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover/60 hover:text-ink"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* 中央预览 + 自由文本微调 */}
          <div className="flex min-w-0 flex-1 flex-col gap-2 p-3">
            <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-line-soft bg-surface-deep" data-studio-preview>
              {previewUrl ? (
                <DeliveryImage src={previewUrl} assetId={previewAssetId} projectId={projectId} alt={`${stored.name || node.title} 设定图`} className="size-full object-contain" />
              ) : (
                <div className="grid size-full place-items-center px-6 text-center">
                  <p className="text-[12px] leading-5 text-ink-floor">
                    {generating ? "设定图生成中…" : "调整右侧参数后点「生成预览」"}
                  </p>
                </div>
              )}
              {generating ? (
                <div className="absolute inset-0 grid place-items-center bg-surface-deep/60">
                  <Loader2 className="size-6 animate-spin text-ink-muted" />
                </div>
              ) : null}
            </div>
            <input
              type="text"
              className="shrink-0 rounded-md border border-line-soft bg-surface-node px-2.5 py-1.5 text-xs text-ink-soft outline-none focus:border-line-strong"
              placeholder="特征微调（自由文本，例：眼角美人痣）"
              value={styling.extra}
              onChange={(e) => studio.setExtra(e.target.value)}
              data-studio-extra
            />
          </div>

          {/* 右侧参数 / 音色 */}
          <div className="w-[240px] shrink-0 overflow-y-auto border-l border-line-soft p-3">
            {section === "voice" ? (
              <StudioVoicePanel
                projectId={projectId ?? ""}
                nodeId={node.id}
                binding={studio.voice}
                onBind={studio.setVoice}
                backendReady={backendReady}
              />
            ) : (
              <StudioParamPanel
                sectionId={section}
                styling={styling}
                onSelect={studio.setSelection}
                onToggle={studio.toggleMulti}
              />
            )}
          </div>
        </div>

        {error ? (
          <Alert variant="destructive" className="mx-3 mb-1 rounded-md border-red-900/60 bg-red-950/40 px-2.5 py-1.5 text-[11px] text-red-300">
            {error}
          </Alert>
        ) : notice ? (
          <p className="mx-3 mb-1 text-[11px] text-accent-success">{notice}</p>
        ) : null}

        {/* 底栏：模型/画幅/生成 + 积分预估 + 保存动作 */}
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-line-soft px-3 py-2">
          <Select value={modelId ?? ""} onValueChange={(v) => setModelId(v || undefined)}>
            <SelectTrigger size="sm" className="w-[168px] text-[11px]">
              <SelectValue placeholder={models.length ? "图像模型" : "无可用图像模型"} />
            </SelectTrigger>
            <SelectContent>
              {models.map((m) => (
                <SelectItem key={m.id} value={m.id} className="text-[11px]">{m.displayName}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={ratio} onValueChange={(v) => setRatio((v || "3:4") as StudioRatio)}>
            <SelectTrigger size="sm" className="w-[76px] text-[11px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              {STUDIO_RATIOS.map((r) => <SelectItem key={r} value={r} className="text-[11px]">{r}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button
            type="button" variant="outline" size="sm" className="h-7 text-[11px]"
            disabled={!backendReady || busy || !modelId}
            onClick={() => void generate()}
          >
            {generating ? "生成中…" : "生成预览"}
          </Button>

          <span className="ml-auto text-[11px] tabular-nums text-ink-muted" data-studio-estimate>
            {quoting
              ? "预估中…"
              : quote
                ? `预估 ${quote.estimatedCredits} 积分 · 余额 ${quote.balance}`
                : models.find((m) => m.id === modelId)?.creditCost != null
                  ? `约 ${models.find((m) => m.id === modelId)!.creditCost} 积分/次（目录价，未报价）`
                  : backendReady ? "暂无报价" : "离线草稿无报价"}
          </span>

          <label className="flex items-center gap-1.5 text-[11px] text-ink-soft">
            <input
              type="checkbox"
              className="size-3.5 accent-[var(--color-ink)]"
              checked={createAsset}
              onChange={(e) => setCreateAsset(e.target.checked)}
              disabled={!backendReady}
            />
            保存时生成角色资产
          </label>
          <Button
            type="button" variant="outline" size="sm" className="h-7 text-[11px]"
            disabled={busy}
            onClick={() => void save(false)}
          >
            {saving ? "保存中…" : "保存"}
          </Button>
          <Button
            type="button" size="sm" className="h-7 text-[11px]"
            disabled={busy}
            onClick={() => void save(true).then((ok) => { if (ok) onClose(); })}
            data-studio-save-canvas
          >
            保存并添加到画布
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
