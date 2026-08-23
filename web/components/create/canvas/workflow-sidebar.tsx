"use client";

import { useState } from "react";
import { Bot, Search, X } from "lucide-react";
import { getWorkflowVisibleNodes, type WorkflowDocument, type WorkflowNodeId, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nodeKindMeta } from "./canvas-types";

export function WorkflowSidebar({
  workflow,
  library,
  selectedNodeId,
  onLocateNode,
  onSendToAgent,
  onCreateAssetNode,
}: {
  workflow: WorkflowDocument;
  library: AssetLibrary;
  selectedNodeId: WorkflowNodeId | null;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onSendToAgent: (nodeId: WorkflowNodeId) => void;
  onCreateAssetNode: (assetId: string) => void;
}) {
  const [tab, setTab] = useState<"canvas" | "assets">("canvas");
  const [query, setQuery] = useState("");
  const [previewAssetId, setPreviewAssetId] = useState<string | null>(null);
  const nodes = getWorkflowVisibleNodes(workflow);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredNodes = normalizedQuery ? nodes.filter((node) => node.title.toLowerCase().includes(normalizedQuery) || node.summary.toLowerCase().includes(normalizedQuery)) : nodes;
  const filteredAssets = normalizedQuery ? library.referenceImages.filter((asset) => asset.label.toLowerCase().includes(normalizedQuery) || (asset.notes ?? "").toLowerCase().includes(normalizedQuery)) : library.referenceImages;
  const previewAsset = library.referenceImages.find((asset) => asset.id === previewAssetId);

  return (
    <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink">
      <Tabs value={tab} onValueChange={(value) => setTab(value as "canvas" | "assets")} className="flex min-h-0 flex-1 flex-col gap-0">
        <TabsList variant="line" className="h-10 w-full shrink-0 justify-center gap-0 rounded-none border-b border-line-soft p-0">
          <TabsTrigger value="canvas" className="flex-1 text-xs font-bold">画布 <span className="ml-1 text-[10px] font-medium text-ink-floor">{filteredNodes.length}</span></TabsTrigger>
          <TabsTrigger value="assets" className="flex-1 text-xs font-bold">资产 <span className="ml-1 text-[10px] font-medium text-ink-floor">{filteredAssets.length}</span></TabsTrigger>
        </TabsList>
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-line-soft px-3">
          <span className="min-w-0 flex-1 truncate text-[11px] font-black text-ink-soft">{tab === "canvas" ? "画布元素" : "个人资产"}</span>
          <label className="flex h-7 w-[min(58%,190px)] items-center gap-1.5 rounded-md border border-line-soft bg-surface-node px-2 text-ink-floor focus-within:border-line-strong">
            <Search className="size-3.5 shrink-0" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索" className="min-w-0 flex-1 bg-transparent text-[11px] text-ink-soft outline-none placeholder:text-ink-floor" aria-label="搜索画布和资产" />
            {query ? <button type="button" className="grid size-4 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => setQuery("")} aria-label="清空搜索"><X className="size-3" /></button> : null}
          </label>
        </div>
        <TabsContent value="canvas" className="min-h-0 flex-1 outline-none">
        <div className="min-h-0 flex-1 overflow-auto">
          {filteredNodes.length > 0 ? filteredNodes.map((node) => {
            const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
            const Icon = meta.icon;
            return (
              <div
                key={node.id}
                draggable
                className={`group flex w-full items-center gap-2 border-b border-[#27292d] px-3 py-2 transition ${selectedNodeId === node.id ? "bg-[#26282d]" : "hover:bg-[#1f2124]"}`}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "copy";
                  event.dataTransfer.setData("application/x-zhiying-node", node.id);
                  event.dataTransfer.setData("text/plain", node.title);
                }}
              >
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => onLocateNode(node.id)} title="定位到画布节点">
                  <span className={`grid size-4 shrink-0 place-items-center rounded ${meta.port}`}>
                    <Icon className="size-2.5 text-white" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-ink-soft">{node.title}</span>
                </button>
                <button type="button" className="grid size-6 shrink-0 place-items-center rounded text-ink-floor opacity-70 transition hover:bg-surface-hover hover:text-ink group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onSendToAgent(node.id)} aria-label={`将 ${node.title} 发送给 Agent`} title="发送给 Agent">
                  <Bot className="size-3.5" />
                </button>
              </div>
            );
          }) : <div className="p-4 text-center text-xs text-ink-floor">{normalizedQuery ? "暂无匹配节点" : "画布暂无节点"}</div>}
        </div>
        </TabsContent>
        <TabsContent value="assets" className="min-h-0 flex-1 outline-none">
        <div className="relative min-h-0 flex-1 overflow-auto p-2">
          <div className="px-2 py-2 text-[10px] leading-4 text-ink-floor">拖入画布即可创建节点</div>
          {previewAsset ? (
            <div className="mb-2 rounded-lg border border-[#34373d] bg-surface-node p-2 text-xs shadow-pop">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-black text-ink">{previewAsset.label}</div>
                  <div className="mt-1 text-[11px] leading-4 text-ink-muted">{previewAsset.notes}</div>
                </div>
                <button type="button" className="text-ink-floor hover:text-ink" onClick={() => setPreviewAssetId(null)} aria-label="关闭资产预览">×</button>
              </div>
              <button type="button" className="mt-2 rounded-md border border-[#3b3e44] px-2 py-1 text-[11px] font-bold text-ink-soft hover:bg-surface-card" onClick={() => onCreateAssetNode(previewAsset.id)}>
                创建节点
              </button>
            </div>
          ) : null}
          {filteredAssets.map((asset) => <div key={asset.id} draggable role="button" tabIndex={0} aria-label={`资产 ${asset.label}，回车预览`} className="flex cursor-grab items-center gap-2 border-b border-[#27292d] px-2 py-2.5 outline-none focus-visible:bg-surface-hover active:cursor-grabbing" onClick={() => setPreviewAssetId(asset.id)} onKeyDown={(event) => { if (event.key === "Enter") setPreviewAssetId(asset.id); if (event.key === " " && !event.repeat) { event.preventDefault(); onCreateAssetNode(asset.id); } }} onDoubleClick={() => onCreateAssetNode(asset.id)} onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-zhiying-asset", asset.id); event.dataTransfer.setData("text/plain", asset.label); }}><span className={`grid size-8 shrink-0 place-items-center rounded-md text-[10px] font-black ${asset.role === "scene-background" ? "bg-[#17362d] text-[#93e9bf]" : asset.role === "style" ? "bg-[#3b2b12] text-[#f7d995]" : "bg-[#15383d] text-[#8debf2]"}`}>{asset.role === "scene-background" ? "景" : asset.role === "style" ? "风" : "图"}</span><span className="min-w-0"><span className="block truncate text-xs font-bold text-ink-soft">{asset.label}</span><span className="mt-0.5 block truncate text-[10px] text-ink-floor">{asset.notes}</span></span></div>)}
          {filteredAssets.length === 0 ? <div className="p-4 text-center text-xs text-ink-floor">暂无匹配资产</div> : null}
        </div>
        </TabsContent>
      </Tabs>
      <div className="flex h-8 shrink-0 items-center justify-between border-t border-line-soft px-3 text-[10px] text-ink-floor">
        <span>{tab === "canvas" ? "画布元素" : "个人资产"}</span>
        <span>{tab === "canvas" ? filteredNodes.length : filteredAssets.length} 项</span>
      </div>
    </div>
  );
}
