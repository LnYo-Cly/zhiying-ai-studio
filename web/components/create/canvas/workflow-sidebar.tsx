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

  // 资产角色徽章：弱底语义色（替代此前三组深色 hex 拼贴）。
  const roleBadge = (role: string) =>
    role === "scene-background" ? "bg-emerald-400/12 text-emerald-300"
      : role === "style" ? "bg-amber-400/12 text-amber-300"
        : "bg-sky-400/12 text-sky-300";
  const roleLabel = (role: string) => (role === "scene-background" ? "景" : role === "style" ? "风" : "图");

  return (
    <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink">
      <Tabs value={tab} onValueChange={(value) => setTab(value as "canvas" | "assets")} className="flex min-h-0 flex-1 flex-col gap-0">
        {/* 头部 = tabs（带计数，唯一信息源）+ 搜索。此前「画布元素」标签行与底部统计行
            与 tabs 三重重复同一信息，删。 */}
        <TabsList variant="line" className="h-10 w-full shrink-0 justify-center gap-0 rounded-none border-b border-line-soft p-0">
          <TabsTrigger value="canvas" className="flex-1 text-xs font-bold">画布 <span className="ml-1 text-[10px] font-medium text-ink-floor">{filteredNodes.length}</span></TabsTrigger>
          <TabsTrigger value="assets" className="flex-1 text-xs font-bold">资产 <span className="ml-1 text-[10px] font-medium text-ink-floor">{filteredAssets.length}</span></TabsTrigger>
        </TabsList>
        <div className="shrink-0 px-3 pb-2 pt-2.5">
          <label className="flex h-8 items-center gap-2 rounded-lg bg-surface-input px-2.5 text-ink-floor transition focus-within:bg-surface-node focus-within:ring-1 focus-within:ring-line-strong">
            <Search className="size-3.5 shrink-0" />
            <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tab === "canvas" ? "搜索节点" : "搜索资产"} className="min-w-0 flex-1 bg-transparent text-[12px] text-ink-soft outline-none placeholder:text-ink-floor" aria-label="搜索画布和资产" />
            {query ? <button type="button" className="grid size-4 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => setQuery("")} aria-label="清空搜索"><X className="size-3" /></button> : null}
          </label>
        </div>
        <TabsContent value="canvas" className="min-h-0 flex-1 outline-none">
        <div className="min-h-0 flex-1 overflow-auto px-1.5 pb-2">
          {filteredNodes.length > 0 ? filteredNodes.map((node) => {
            const meta = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
            const Icon = meta.icon;
            const active = selectedNodeId === node.id;
            return (
              <div
                key={node.id}
                draggable
                className={`group mb-0.5 flex w-full items-center gap-1 rounded-lg px-2 py-1.5 transition-colors ${active ? "bg-surface-hover" : "hover:bg-surface-hover/60"}`}
                onDragStart={(event) => {
                  event.dataTransfer.effectAllowed = "copy";
                  event.dataTransfer.setData("application/x-zhiying-node", node.id);
                  event.dataTransfer.setData("text/plain", node.title);
                }}
              >
                <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md py-0.5 text-left" onClick={() => onLocateNode(node.id)} title="定位到画布节点">
                  <span className={`grid size-[18px] shrink-0 place-items-center rounded-[5px] ${meta.port}`}>
                    <Icon className="size-3 text-white" />
                  </span>
                  <span className={`min-w-0 flex-1 truncate text-xs ${active ? "font-semibold text-ink" : "font-medium text-ink-soft"}`}>{node.title}</span>
                </button>
                <button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-ink-floor opacity-0 transition hover:bg-surface-card hover:text-ink group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onSendToAgent(node.id)} aria-label={`将 ${node.title} 发送给 Agent`} title="发送给 Agent">
                  <Bot className="size-3.5" />
                </button>
              </div>
            );
          }) : <div className="px-4 py-10 text-center text-xs text-ink-floor">{normalizedQuery ? "没有匹配「{q}」的节点".replace("{q}", normalizedQuery) : "画布还是空的<br/>双击画布开始创作"}</div>}
        </div>
        </TabsContent>
        <TabsContent value="assets" className="min-h-0 flex-1 outline-none">
        <div className="relative min-h-0 flex-1 overflow-auto p-1.5">
          {previewAsset ? (
            <div className="mb-2 rounded-xl border border-line-soft bg-surface-node p-2.5 text-xs shadow-card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-bold text-ink">{previewAsset.label}</div>
                  <div className="mt-1 text-[11px] leading-4 text-ink-muted">{previewAsset.notes}</div>
                </div>
                <button type="button" className="grid size-5 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => setPreviewAssetId(null)} aria-label="关闭资产预览"><X className="size-3" /></button>
              </div>
              <button type="button" className="mt-2 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground transition hover:opacity-90" onClick={() => onCreateAssetNode(previewAsset.id)}>
                创建节点
              </button>
            </div>
          ) : null}
          {filteredAssets.map((asset) => (
            <div key={asset.id} draggable role="button" tabIndex={0} aria-label={`资产 ${asset.label}，回车预览`} className="mb-0.5 flex cursor-grab items-center gap-2.5 rounded-lg px-2 py-2 outline-none transition-colors hover:bg-surface-hover/60 focus-visible:bg-surface-hover active:cursor-grabbing" onClick={() => setPreviewAssetId(asset.id)} onKeyDown={(event) => { if (event.key === "Enter") setPreviewAssetId(asset.id); if (event.key === " " && !event.repeat) { event.preventDefault(); onCreateAssetNode(asset.id); } }} onDoubleClick={() => onCreateAssetNode(asset.id)} onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-zhiying-asset", asset.id); event.dataTransfer.setData("text/plain", asset.label); }}>
              <span className={`grid size-[26px] shrink-0 place-items-center rounded-lg text-[11px] font-black ${roleBadge(asset.role)}`}>{roleLabel(asset.role)}</span>
              <span className="min-w-0"><span className="block truncate text-xs font-semibold text-ink-soft">{asset.label}</span><span className="mt-0.5 block truncate text-[10px] text-ink-floor">{asset.notes}</span></span>
            </div>
          ))}
          {filteredAssets.length === 0 ? <div className="px-4 py-10 text-center text-[11px] leading-5 text-ink-floor">{normalizedQuery ? "没有匹配的资产" : <>暂无资产<br />上传图片后会出现在这里</>}</div> : null}
        </div>
        </TabsContent>
      </Tabs>
      {/* 资产 tab 的拖拽提示移到底部一行（此前挤在列表首行） */}
      {tab === "assets" && filteredAssets.length > 0 ? (
        <div className="flex h-7 shrink-0 items-center border-t border-line-soft px-3 text-[10px] text-ink-floor">拖入画布即可创建节点</div>
      ) : null}
    </div>
  );
}
