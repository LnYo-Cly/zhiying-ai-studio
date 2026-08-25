"use client";

import { useEffect } from "react";
import { ArrowLeft, ArrowRight, Check, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { collectGuideRefs, type GuideRefsStatus } from "@/lib/zhiying/script-guide";
import type { ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * 资产准备面板（状态条缺图段 / 就绪 badge 打开，Esc 或返回关闭）：
 * Cast 自动化心智——AI 已备好底稿，用户替换不满意的；缺图项可当场发起生成。
 */

type GuideAsset = GuideRefsStatus["requiredAssets"][number];

const KIND_BADGES: Record<GuideAsset["kind"], { label: string; cls: string }> = {
  character: { label: "角色", cls: "bg-sky-400/10 text-sky-300" },
  scene: { label: "场景", cls: "bg-violet-400/10 text-violet-300" },
  style: { label: "风格", cls: "bg-amber-400/10 text-amber-300" },
};

/** 缺图 → 当场生成的提示词（按类型套模板）。 */
export function quickAssetPrompt(kind: GuideAsset["kind"], name: string): string {
  if (kind === "character") return `影视角色设定图：${name}，半身正面像，干净浅色背景，服装发型清晰，写实短剧风格`;
  if (kind === "scene") return `影视场景概念图：${name}，空镜无人物，光线氛围贴合剧情，写实短剧风格`;
  return `风格参考图：${name}，最能体现该风格的典型画面，色调与质感统一`;
}

/** 全局事件契约：canvas 层监听后生成图片落画布并挂回 nodeId 节点。 */
// ponytail: TODO 下一波接线 zhiying:script-quick-asset——submitInpaintGeneration 需源图+mask，不适配无图新生成，闭环要走 addWorkflowNode+generate draft，超出本波 30 行预算
export function quickAssetDetail(asset: GuideAsset): { nodeId: string; name: string; kind: string; prompt: string } {
  return { nodeId: asset.nodeId, name: asset.label, kind: asset.kind, prompt: quickAssetPrompt(asset.kind, asset.label) };
}

function dispatchQuickAssets(list: GuideAsset[]) {
  for (const asset of list) window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset", { detail: quickAssetDetail(asset) }));
  toast.add({ title: list.length > 1 ? `已发起 ${list.length} 个资产生成` : `已发起生成：${list[0].label}` });
}

/** panel 接线辅助：collectGuideRefs 的标题/缺图判定从画布节点解析（缩略 url 顺带带回）。 */
export function resolveGuideRefs(content: ScriptNodeContentV2, characterNodes: WorkflowNode[], referenceOptions: ReferenceOption[]): { refs: GuideRefsStatus; urlOf: (nodeId: string) => string | undefined } {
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
    (id) => Boolean(urlOf(id) || nodeOf(id)?.preview?.assets?.length),
  );
  return { refs, urlOf };
}

export function AssetsPrepareView({ assets, urlOf, onClose, onNext }: {
  assets: GuideAsset[];
  urlOf: (nodeId: string) => string | undefined;
  onClose: () => void;
  onNext: () => void;
}) {
  const missing = assets.filter((a) => !a.hasImage);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-assets-prepare>
      <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 py-2">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="返回" onClick={onClose}>
          <ArrowLeft className="size-3.5" />
        </Button>
        <p className="text-sm font-bold text-ink">资产准备</p>
        <span className="text-[11px] tabular-nums text-ink-muted" data-assets-ready>{assets.length - missing.length}/{assets.length} 就绪</span>
        <div className="min-w-0 flex-1" />
        <Button type="button" size="sm" variant="outline" className="h-6 gap-1 px-2 text-[11px]" disabled={missing.length === 0} onClick={() => dispatchQuickAssets(missing)}>
          <Wand2 className="size-3" />一键补全缺失
        </Button>
      </div>
      <p className="shrink-0 border-b border-line-soft px-3 py-1 text-[10px] text-ink-floor">AI 已备好底稿——缺项先生成，不满意的稍后重新生成替换。</p>

      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-3">
        {assets.length === 0 ? (
          <p className="px-1 py-6 text-center text-[11px] leading-5 text-ink-floor">还没有引用任何角色/场景/风格。<br />在剧本场块或镜头卡片上选择引用后，这里会自动收集。</p>
        ) : assets.map((asset) => {
          const url = urlOf(asset.nodeId);
          const badge = KIND_BADGES[asset.kind];
          return (
            <div key={asset.nodeId} className="flex items-center gap-2.5 rounded-lg border border-line-soft bg-surface-node/60 p-2" data-asset-row={asset.nodeId}>
              {asset.hasImage && url ? (
                <img src={url} alt="" className="size-10 shrink-0 rounded object-cover ring-1 ring-line-strong" />
              ) : (
                <span className="grid size-10 shrink-0 place-items-center rounded border border-dashed border-line-strong text-[10px] text-ink-floor">缺</span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-bold text-ink">{asset.label}</p>
                <span className={`mt-0.5 inline-block rounded px-1 py-px text-[9px] ${badge.cls}`}>{badge.label}</span>
              </div>
              {!asset.hasImage ? (
                <Button type="button" size="sm" variant="outline" className="h-6 shrink-0 gap-1 px-2 text-[11px]" data-quick-asset={asset.nodeId} onClick={() => dispatchQuickAssets([asset])}>
                  <Wand2 className="size-3" />生成
                </Button>
              ) : (
                <span className="flex shrink-0 items-center gap-1 text-[11px] text-emerald-300"><Check className="size-3" />底稿就绪</span>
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
          <p className="mt-1 text-center text-[10px] text-ink-floor">到分镜 Tab 选中镜头后用「AI 合成提示词」</p>
        </div>
      ) : null}
    </div>
  );
}
