"use client";

import { useEffect, useMemo, useState } from "react";
import { getImageContentAssets, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { SuggestionListbox } from "./suggestion-listbox";
import { DeliveryImage } from "./asset-delivery-media";

export type AssetPickItem = {
  id: string;
  label: string;
  kind: "image" | "video" | "audio" | "text" | "character";
  source: "node" | "asset" | "character";
  nodeId?: string;
  assetId?: string;
  previewUrl?: string;
};

export type AssetPickerMode = "all" | "character";

/** 通道 B：素材/历史/角色引用选择器。 */
export function ComposerAssetPicker({
  open,
  mode = "all",
  nodes,
  library,
  onPick,
  onClose,
}: {
  open: boolean;
  mode?: AssetPickerMode;
  nodes: WorkflowNode[];
  library?: AssetLibrary | null;
  onPick: (item: AssetPickItem) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "image" | "video" | "audio" | "text" | "character">("all");
  const items = useMemo(() => collectPickItems(nodes, library, mode), [library, mode, nodes]);
  const visible = items.filter((item) => {
    if (mode === "character") return item.source === "character" || item.kind === "character";
    return filter === "all" || item.kind === filter || (filter === "character" && item.source === "character");
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="absolute bottom-full left-2 z-[620] mb-2 w-[200px] overflow-hidden rounded-xl border border-line-strong bg-surface-panel shadow-pop" data-composer-asset-picker>
      <div className="flex gap-1 border-b border-line-soft p-1.5">
        {mode === "character" ? (
          <span className="px-1.5 py-0.5 text-[10px] text-ink-soft">角色</span>
        ) : (
          (["all", "image", "video", "audio", "text", "character"] as const).map((value) => (
            <button key={value} type="button" className={`rounded px-1.5 py-0.5 text-[10px] ${filter === value ? "bg-surface-hover text-ink" : "text-ink-floor"}`} onClick={() => setFilter(value)}>
              {value === "all" ? "全部" : value === "image" ? "图" : value === "video" ? "视" : value === "audio" ? "音" : value === "text" ? "文" : "角"}
            </button>
          ))
        )}
        <button type="button" className="ml-auto text-[10px] text-ink-floor hover:text-ink" onClick={onClose}>关闭</button>
      </div>
      {!visible.length ? (
        <p className="m-1 px-2 py-6 text-center text-[11px] text-ink-floor">{mode === "character" ? "暂无角色资产" : "暂无可引用素材"}</p>
      ) : (
        <SuggestionListbox
          items={visible}
          activeIndex={null}
          onSelect={(item) => onPick(item)}
          aria-label={mode === "character" ? "角色库" : "素材引用"}
          className="max-h-[224px] overflow-auto p-1"
          getOptionProps={() => ({
            className: "gap-2 rounded-lg px-2 py-1.5 hover:bg-surface-hover",
          })}
          renderItem={(item) => (
            <>
              <span className="relative grid size-7 shrink-0 place-items-center overflow-hidden rounded bg-surface-node text-[9px] text-ink-muted">
                {item.previewUrl ? (
                  <DeliveryImage src={item.previewUrl} assetId={item.assetId} alt="" className="absolute inset-0 size-full object-cover" />
                ) : (item.kind === "character" ? "角" : item.kind.slice(0, 1).toUpperCase())}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[11px] text-ink">{item.label}</span>
                <span className="block text-[10px] text-ink-floor">
                  {item.source === "node" ? "画布节点" : item.source === "character" ? "角色库" : "资产库"}
                </span>
              </span>
            </>
          )}
        />
      )}
    </div>
  );
}

function collectPickItems(nodes: WorkflowNode[], library: AssetLibrary | null | undefined, mode: AssetPickerMode): AssetPickItem[] {
  const items: AssetPickItem[] = [];
  if (mode !== "character") {
    for (const node of nodes) {
      if (node.kind === "image" || node.kind === "video" || node.kind === "audio" || node.kind === "text") {
        const preview = node.content?.kind === "image"
          ? (getImageContentAssets(node.content.urls)[node.content.selectedIndex ?? 0]?.url || node.content.url)
          : node.content?.kind === "video"
            ? node.content.thumbnailUrl
            : undefined;
        items.push({
          id: `node:${node.id}`,
          label: node.title || node.id,
          kind: node.kind === "text" ? "text" : node.kind,
          source: "node",
          nodeId: node.id,
          previewUrl: preview,
        });
      }
    }
    for (const asset of library?.referenceImages ?? []) {
      items.push({
        id: `asset:${asset.id}`,
        label: asset.label || asset.id,
        kind: "image",
        source: "asset",
        assetId: asset.id,
        previewUrl: asset.uri,
      });
    }
  }

  const refs = library?.referenceImages ?? [];
  for (const character of library?.characters ?? []) {
    const candidateIds = [
      character.referenceImageIds.front,
      character.referenceImageIds.side,
      character.referenceImageIds.back,
      ...character.referenceImageIds.expressions,
      ...character.referenceImageIds.poses,
    ].filter(Boolean);
    const preview = candidateIds
      .map((id) => refs.find((asset) => asset.id === id))
      .find((asset): asset is NonNullable<typeof asset> => Boolean(asset));
    items.push({
      id: `character:${character.id}`,
      label: character.name || character.id,
      kind: "character",
      source: "character",
      // prefer a concrete reference image so we can spawn an image node + edge
      assetId: preview?.id,
      previewUrl: preview?.uri,
    });
  }
  return items;
}
