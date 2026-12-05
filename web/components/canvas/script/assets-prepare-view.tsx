"use client";

import { useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, AudioLines, Check, Loader2, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { voiceBindingLabel } from "@/lib/zhiying/character-studio";
import { collectGuideRefs, type GuideRefsStatus } from "@/lib/zhiying/script-guide";
import type { CharacterVoiceBinding, ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { ReferenceOption } from "./style-ref-slot";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { BatchCharacterVoiceDialog } from "./batch-character-voice-dialog";
import { persistCharacterVoiceBindings, type BatchVoiceCharacterItem } from "./batch-character-voice-utils";

/**
 * 资产准备面板（状态条缺图段 / 就绪 badge 打开，Esc 或返回关闭）：
 * Cast 自动化心智——AI 已备好底稿，用户替换不满意的；缺图项可当场发起生成。
 */

type GuideAsset = GuideRefsStatus["requiredAssets"][number];

const KIND_BADGES: Record<GuideAsset["kind"], { label: string; cls: string }> = {
  character: { label: "角色", cls: "bg-accent-info/10 text-accent-info" },
  scene: { label: "场景", cls: "bg-violet-400/10 text-violet-300" },
  style: { label: "风格", cls: "bg-accent-warning/10 text-accent-warning" },
  composition: { label: "构图", cls: "bg-teal-400/10 text-teal-300" },
};

const KIND_HINTS: Record<GuideAsset["kind"], string> = {
  character: "外形 / 服装 / 气质，一句话描述（可留空）",
  scene: "空间 / 时间 / 光线氛围，一句话描述（可留空）",
  style: "色调 / 质感 / 题材，一句话描述（可留空）",
  composition: "景别 / 机位 / 画面结构，一句话描述（可留空）",
};

/** 缺图 → 当场生成的提示词（按类型套模板，描述可空）。 */
export function quickAssetPrompt(kind: GuideAsset["kind"], name: string, description = ""): string {
  const desc = description.trim();
  if (kind === "character") return ["角色设定图，全身正面，白背景", name, desc].filter(Boolean).join("，");
  if (kind === "scene") return ["场景概念图", name, desc, "无人物"].filter(Boolean).join("，");
  if (kind === "composition") return ["构图参考图", name, desc].filter(Boolean).join("，");
  return ["风格参考图", name, desc].filter(Boolean).join("，");
}

/** 全局事件契约：canvas 层（canvas-quick-asset.ts）监听后生成图片落画布并挂回 nodeId 节点。 */
export function quickAssetDetail(asset: GuideAsset, description = ""): { nodeId: string; name: string; kind: GuideAsset["kind"]; prompt: string } {
  return { nodeId: asset.nodeId, name: asset.label, kind: asset.kind, prompt: quickAssetPrompt(asset.kind, asset.label, description) };
}

function dispatchQuickAsset(asset: GuideAsset, name?: string, description = "") {
  const detail = { ...quickAssetDetail(asset, description), name: name?.trim() || asset.label };
  window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset", { detail }));
  return detail;
}

/** panel 接线辅助：collectGuideRefs 的标题/缺图判定从画布节点解析（缩略 url 顺带带回）。
 * hasDerivedImage（可选）：边感知就绪——character/scene 节点若有 reference 边指向它的有图 image 子节点也算就绪；
 * 由调用方从 workflow.edges 算出「有图派生子节点的节点集」传入（panel 暂传 undefined，行为不变，drawer 接线后启用）。 */
export function resolveGuideRefs(content: ScriptNodeContentV2, characterNodes: WorkflowNode[], referenceOptions: ReferenceOption[], hasDerivedImage?: (nodeId: string) => boolean): { refs: GuideRefsStatus; urlOf: (nodeId: string) => string | undefined } {
  const optionOf = (id: string) => referenceOptions.find((o) => o.id === id);
  const nodeOf = (id: string) => characterNodes.find((n) => n.id === id);
  const urlOf = (id: string) => {
    const option = optionOf(id);
    if (option?.url) return option.url;
    const node = nodeOf(id);
    return node?.content?.kind === "image" ? node.content.url : undefined;
  };
  const refs = collectGuideRefs(
    content,
    (id) => optionOf(id)?.label ?? nodeOf(id)?.title,
    (id) => Boolean(urlOf(id) || nodeOf(id)?.preview?.assets?.length || hasDerivedImage?.(id)),
  );
  return { refs, urlOf };
}

export function AssetsPrepareView({
  assets, urlOf, onClose, onNext, projectId, voiceCharacters, onApplyVoiceBindings,
}: {
  assets: GuideAsset[];
  urlOf: (nodeId: string) => string | undefined;
  onClose: () => void;
  onNext: () => void;
  projectId?: string;
  /** 可选角色声线清单（由 ScriptPanel 注入；缺省时由 assets 中的角色项自动派生）。 */
  voiceCharacters?: BatchVoiceCharacterItem[];
  /** 批量应用角色声线绑定回调（缺省时走本地覆写 + 写回事件）。 */
  onApplyVoiceBindings?: (bindings: Record<string, CharacterVoiceBinding>) => Promise<void> | void;
}) {
  const missing = assets.filter((a) => !a.hasImage);
  // 假反馈：dispatch 后行内 spinner 3s，真实完成由节点状态/hasImage 随 workflow 重渲染反映。
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [localBindings, setLocalBindings] = useState<Record<string, CharacterVoiceBinding>>({});

  const effectiveCharacters = useMemo<BatchVoiceCharacterItem[]>(() => {
    const base = voiceCharacters ?? assets
      .filter((a) => a.kind === "character")
      .map((a) => ({
        nodeId: a.nodeId,
        name: a.label,
        previewUrl: urlOf(a.nodeId),
        defaultAuditionLine: `你好，我是${a.label}，很高兴见到你。`,
      }));
    return base.map((item) => (
      localBindings[item.nodeId] ? { ...item, currentBinding: localBindings[item.nodeId] } : item
    ));
  }, [voiceCharacters, assets, urlOf, localBindings]);

  const voiceByNodeId = useMemo(
    () => new Map(effectiveCharacters.map((c) => [c.nodeId, c.currentBinding])),
    [effectiveCharacters],
  );

  const handleApplyVoiceBindings = async (bindings: Record<string, CharacterVoiceBinding>) => {
    setLocalBindings((prev) => ({ ...prev, ...bindings }));
    if (onApplyVoiceBindings) {
      await onApplyVoiceBindings(bindings);
    } else {
      await persistCharacterVoiceBindings({ projectId, characters: effectiveCharacters, bindings });
    }
  };

  const markPending = (nodeId: string) => {
    setPending((current) => ({ ...current, [nodeId]: true }));
    window.setTimeout(() => setPending((current) => ({ ...current, [nodeId]: false })), 3000);
  };
  const generateOne = (asset: GuideAsset, name?: string, description?: string) => {
    const detail = dispatchQuickAsset(asset, name, description);
    toast.add({ title: `已发起生成：${detail.name}` });
    markPending(asset.nodeId);
  };
  const generateAll = (list: GuideAsset[]) => {
    for (const asset of list) dispatchQuickAsset(asset);
    toast.add({ title: list.length > 1 ? `已发起 ${list.length} 个资产生成` : `已发起生成：${list[0].label}` });
    for (const asset of list) markPending(asset.nodeId);
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !voiceOpen) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, voiceOpen]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-assets-prepare>
      <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 py-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="返回" onClick={onClose}>
          <ArrowLeft className="size-3.5" />
        </Button>
        <p className="text-sm font-bold text-ink">资产准备</p>
        <span className="text-[11px] tabular-nums text-ink-muted" data-assets-ready>{assets.length - missing.length}/{assets.length} 就绪</span>
        <div className="min-w-0 flex-1" />
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 gap-1 px-2 text-[11px]"
          disabled={effectiveCharacters.length === 0}
          onClick={() => setVoiceOpen(true)}
          data-assets-batch-voice
        >
          <AudioLines className="size-3" />批量配声线
        </Button>
        <Button type="button" size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" disabled={missing.length === 0} onClick={() => generateAll(missing)} data-assets-generate-all>
          <Wand2 className="size-3" />一键补全缺失
        </Button>
      </div>
      <p className="shrink-0 border-b border-line-soft px-3 py-1.5 text-[11px] text-ink-floor">AI 已备好底稿——缺项先生成，不满意的稍后重新生成替换。</p>

      <div className="min-h-0 flex-1 divide-y divide-line-soft/70 overflow-y-auto px-3 py-1">
        {assets.length === 0 ? (
          <p className="px-1 py-6 text-center text-[11px] leading-5 text-ink-floor">还没有引用任何角色/场景/风格。<br />在剧本场块或镜头卡片上选择引用后，这里会自动收集。</p>
        ) : assets.map((asset) => {
          const url = urlOf(asset.nodeId);
          const badge = KIND_BADGES[asset.kind];
          return (
            <div key={asset.nodeId} className="flex items-center gap-2.5 py-2.5 transition-colors hover:bg-surface-hover/25" data-asset-row={asset.nodeId}>
              {asset.hasImage && url ? (
                <DeliveryImage src={url} alt="" className="size-10 shrink-0 rounded-lg object-cover ring-1 ring-line-strong" />
              ) : (
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-dashed border-line-strong text-[11px] text-ink-floor">缺</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-ink">{asset.label}</p>
                <div className="mt-0.5 flex flex-wrap items-center gap-1">
                  <span className={`inline-block rounded px-1.5 py-px text-[11px] ${badge.cls}`}>{badge.label}</span>
                  {asset.kind === "character" && voiceByNodeId.get(asset.nodeId) ? (
                    <span className="inline-block rounded bg-accent-success/10 px-1.5 py-px text-[11px] text-accent-success" data-asset-voice-badge={asset.nodeId}>
                      声线 · {voiceBindingLabel(voiceByNodeId.get(asset.nodeId))}
                    </span>
                  ) : null}
                </div>
              </div>
              {!asset.hasImage ? (
                pending[asset.nodeId] ? (
                  <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 gap-1 px-2 text-[11px]" disabled data-quick-asset-pending={asset.nodeId}>
                    <Loader2 className="size-3 animate-spin" />生成中
                  </Button>
                ) : (
                  <QuickAssetButton asset={asset} onGenerate={(name, description) => generateOne(asset, name, description)} />
                )
              ) : (
                <span className="flex shrink-0 items-center gap-1 text-[11px] text-accent-success"><Check className="size-3" />底稿就绪</span>
              )}
            </div>
          );
        })}
      </div>

      {assets.length > 0 && missing.length === 0 ? (
        <div className="shrink-0 border-t border-line-soft p-3">
          <Button type="button" size="sm" className="w-full gap-1 text-xs" data-assets-next onClick={onNext}>
            下一步：合成提示词 <ArrowRight className="size-3.5" />
          </Button>
          <p className="mt-1 text-center text-[11px] text-ink-floor">到分镜 Tab 选中镜头后用「AI 合成提示词」</p>
        </div>
      ) : null}

      <BatchCharacterVoiceDialog
        open={voiceOpen}
        projectId={projectId}
        characters={effectiveCharacters}
        onApplyBindings={handleApplyVoiceBindings}
        onClose={() => setVoiceOpen(false)}
      />
    </div>
  );
}

/** 缺图行「生成」：Popover 小表单（名称 + 一句描述）→ 组装 prompt 派发事件。 */
function QuickAssetButton({ asset, onGenerate }: { asset: GuideAsset; onGenerate: (name: string, description: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(asset.label);
  const [description, setDescription] = useState("");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={
        <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 gap-1 px-2 text-[11px]" data-quick-asset={asset.nodeId} />
      }>
        <Wand2 className="size-3" />生成
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-2.5" data-quick-asset-form={asset.nodeId}>
        <label className="block text-[11px] text-ink-floor">名称</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          data-quick-asset-name={asset.nodeId}
          className="mt-0.5 w-full rounded-lg border border-line-soft bg-surface-deep px-2 py-1 text-xs text-ink outline-none focus:border-accent-success/50"
        />
        <label className="mt-1.5 block text-[11px] text-ink-floor">{KIND_BADGES[asset.kind].label}描述</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder={KIND_HINTS[asset.kind]}
          rows={2}
          data-quick-asset-desc={asset.nodeId}
          className="mt-0.5 w-full resize-none rounded-lg border border-line-soft bg-surface-deep px-2 py-1 text-xs text-ink outline-none placeholder:text-ink-floor focus:border-accent-success/50"
        />
        <Button
          type="button"
          size="sm"
          className="mt-1.5 h-6 w-full gap-1 text-[11px]"
          data-quick-asset-submit={asset.nodeId}
          onClick={() => { onGenerate(name, description); setOpen(false); }}
        >
          <Wand2 className="size-3" />生成底稿
        </Button>
      </PopoverContent>
    </Popover>
  );
}
