"use client";

import { useMemo } from "react";
import { ImageOff } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * G10 资产就绪 badge：统计 content 引用的节点（角色/地点/风格/构图）中缺图（无 url）的清单。
 * Popover 列出「类型 · 节点名 · 缺图」；空清单整个 badge 隐藏。
 * dangling 引用（节点已删）不算缺图——各 chip 已自行显示「已失效」。
 */
const TYPE_LABELS = { character: "角色", location: "地点", style: "风格", composition: "构图" } as const;
type RefType = keyof typeof TYPE_LABELS;

/** content 引用节点 → 缺图清单（去重；有 url / dangling 不算缺图）。 */
export function collectMissingRefs(content: ScriptNodeContentV2, characterNodes: WorkflowNode[], referenceOptions: ReferenceOption[]): Array<{ label: string; type: RefType }> {
  const refs: Array<[string, RefType]> = [];
  if (content.styleRefNodeId) refs.push([content.styleRefNodeId, "style"]);
  for (const scene of content.scenes) {
    if (scene.locationRef) refs.push([scene.locationRef, "location"]);
    for (const id of scene.characterRefs) refs.push([id, "character"]);
    for (const shot of scene.shots) {
      // compositionRefNodeIds（数组，新）优先，回落旧单值字段
      const comps = shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : []);
      for (const id of comps) refs.push([id, "composition"]);
    }
  }
  const seen = new Set<string>();
  const list: Array<{ label: string; type: RefType }> = [];
  for (const [id, type] of refs) {
    if (seen.has(id)) continue;
    seen.add(id);
    const option = referenceOptions.find((o) => o.id === id);
    const node = characterNodes.find((n) => n.id === id);
    const url = option?.url ?? (node?.content?.kind === "image" ? node.content.url : undefined);
    if (url) continue;
    const label = option?.label ?? node?.title;
    if (label) list.push({ label, type });
  }
  return list;
}

export function ScriptAssetReadiness({ content, characterNodes, referenceOptions, onOpen }: {
  content: ScriptNodeContentV2;
  characterNodes: WorkflowNode[];
  referenceOptions: ReferenceOption[];
  /** 传入则点击 badge 直接打开资产准备面板（script-panel 接线），不走 Popover。 */
  onOpen?: () => void;
}) {
  const missing = useMemo(() => collectMissingRefs(content, characterNodes, referenceOptions), [content, characterNodes, referenceOptions]);

  if (missing.length === 0) return null;
  if (onOpen) {
    return (
      <button type="button" onClick={onOpen} className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20" aria-label="打开资产准备面板" data-asset-missing-count={missing.length}>
        <ImageOff className="size-3" />{missing.length} 引用缺图
      </button>
    );
  }
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/30 bg-amber-400/10 px-2 py-0.5 text-[11px] font-bold text-amber-300 hover:bg-amber-400/20" aria-label="引用资产缺图清单" data-asset-missing-count={missing.length} />}>
        <ImageOff className="size-3" />{missing.length} 引用缺图
      </PopoverTrigger>
      <PopoverContent align="end" className="w-60 p-1.5">
        <p className="px-1 pb-1 text-[11px] font-bold text-ink-muted">以下引用节点还没有图片</p>
        {missing.map((item, i) => (
          <p key={`${item.label}-${i}`} className="flex items-center gap-1.5 rounded-md px-1 py-1 text-[11px] text-ink-soft" data-asset-missing={item.label}>
            <span className="shrink-0 rounded bg-surface-hover px-1 py-px text-[9px] text-ink-muted">{TYPE_LABELS[item.type]}</span>
            <span className="min-w-0 flex-1 truncate">{item.label}</span>
            <span className="shrink-0 text-amber-300">缺图</span>
          </p>
        ))}
        <p className="px-1 pt-1 text-[10px] leading-4 text-ink-floor">缺图的角色/地点/风格仍可生成，但一致性不保证；先在画布补齐参考图。</p>
      </PopoverContent>
    </Popover>
  );
}
