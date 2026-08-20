"use client";

import { useMemo, useState } from "react";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";

export type AssetPickItem = {
  id: string;
  label: string;
  kind: "image" | "video" | "audio" | "text";
  source: "node" | "asset";
  nodeId?: string;
  assetId?: string;
  previewUrl?: string;
};

/** 通道 B：素材/历史引用选择器（fixed 小面板）。 */
export function ComposerAssetPicker({
  open,
  nodes,
  library,
  onPick,
  onClose,
}: {
  open: boolean;
  nodes: WorkflowNode[];
  library?: AssetLibrary | null;
  onPick: (item: AssetPickItem) => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<"all" | "image" | "video" | "audio" | "text">("all");
  const items = useMemo(() => collectPickItems(nodes, library), [library, nodes]);
  const visible = items.filter((item) => filter === "all" || item.kind === filter);
  if (!open) return null;
  return (
    <div className="absolute bottom-full left-2 z-[620] mb-2 w-[200px] overflow-hidden rounded-xl border border-line-strong bg-surface-panel shadow-[0_16px_40px_rgba(0,0,0,.45)]" data-composer-asset-picker role="listbox" aria-label="素材引用">
      <div className="flex gap-1 border-b border-line-soft p-1.5">
        {(["all", "image", "video", "audio", "text"] as const).map((value) => (
          <button key={value} type="button" className={`rounded px-1.5 py-0.5 text-[10px] ${filter === value ? "bg-white/15 text-white" : "text-ink-floor"}`} onClick={() => setFilter(value)}>
            {value === "all" ? "全部" : value === "image" ? "图" : value === "video" ? "视" : value === "audio" ? "音" : "文"}
          </button>
        ))}
        <button type="button" className="ml-auto text-[10px] text-ink-floor hover:text-white" onClick={onClose}>关闭</button>
      </div>
      <div className="max-h-[224px] overflow-auto p-1">
        {!visible.length ? <p className="px-2 py-6 text-center text-[11px] text-ink-floor">暂无可引用素材</p> : null}
        {visible.map((item) => (
          <button
            key={item.id}
            type="button"
            role="option"
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-white/10"
            onClick={() => onPick(item)}
          >
            <span className="grid size-7 shrink-0 place-items-center overflow-hidden rounded bg-[#2a2a2a] text-[9px] text-[#b8b8b8]" style={item.previewUrl ? { backgroundImage: `url(${JSON.stringify(item.previewUrl)})`, backgroundSize: "cover" } : undefined}>
              {!item.previewUrl ? item.kind.slice(0, 1).toUpperCase() : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[11px] text-ink">{item.label}</span>
              <span className="block text-[10px] text-ink-floor">{item.source === "node" ? "画布节点" : "资产库"}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function collectPickItems(nodes: WorkflowNode[], library?: AssetLibrary | null): AssetPickItem[] {
  const items: AssetPickItem[] = [];
  for (const node of nodes) {
    if (node.kind === "image" || node.kind === "video" || node.kind === "audio" || node.kind === "text") {
      const preview = node.content?.kind === "image"
        ? (node.content.urls?.[node.content.selectedIndex ?? 0] ?? node.content.url)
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
  return items;
}
