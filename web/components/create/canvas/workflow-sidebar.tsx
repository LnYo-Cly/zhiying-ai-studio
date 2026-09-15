"use client";

import { useMemo, useState } from "react";
import Image from "next/image";
import { Bot, ChevronDown, Search, X } from "lucide-react";
import { getImageContentUrls, getWorkflowVisibleNodes, type WorkflowDocument, type WorkflowNodeId, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import type { AssetLibrary } from "@/lib/zhiying/asset-model";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { nodeKindMeta } from "./canvas-types";

/**
 * 左侧资产面板（图层式）：
 * - 画布 tab：按节点类型分组（组头可折叠），媒体节点带缩略图行
 * - 资产 tab：缩略图网格（视觉内容用网格呈现，点击预览/拖拽建节点）
 */

// shot（分镜）无节点产生：不设分组；若历史数据出现则排到末尾（indexOf -1 → 99）。
const GROUP_ORDER: Exclude<WorkflowNodeKind, "start" | "end">[] = ["text", "image", "video", "audio", "director", "smart-clip", "comfyui", "character", "scene", "script", "shot", "frame-analysis"];

function nodeThumb(node: WorkflowDocument["nodes"][number]): string | null {
  const c = node.content;
  if (c?.kind === "image") return c.url ?? getImageContentUrls(c.urls)[0] ?? c.base64 ?? null;
  if (c?.kind === "video") return c.thumbnailUrl ?? null;
  if (c?.kind === "audio") return null;
  return node.preview?.assets?.[0] ?? null;
}

function nodeMeta(node: WorkflowDocument["nodes"][number]): string | null {
  const c = node.content;
  if (c?.kind === "image" || c?.kind === "video") return c.width && c.height ? `${c.width}×${c.height}` : null;
  return null;
}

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
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const nodes = getWorkflowVisibleNodes(workflow);
  const normalizedQuery = query.trim().toLowerCase();
  const filteredNodes = normalizedQuery ? nodes.filter((node) => node.title.toLowerCase().includes(normalizedQuery) || node.summary.toLowerCase().includes(normalizedQuery)) : nodes;
  const filteredAssets = normalizedQuery ? library.referenceImages.filter((asset) => asset.label.toLowerCase().includes(normalizedQuery) || (asset.notes ?? "").toLowerCase().includes(normalizedQuery)) : library.referenceImages;
  const previewAsset = library.referenceImages.find((asset) => asset.id === previewAssetId);

  const groups = useMemo(() => {
    const byKind = new Map<string, WorkflowDocument["nodes"]>();
    for (const node of filteredNodes) {
      const list = byKind.get(node.kind) ?? [];
      list.push(node);
      byKind.set(node.kind, list);
    }
    return [...byKind.entries()].sort((a, b) => {
      const ia = GROUP_ORDER.indexOf(a[0] as never);
      const ib = GROUP_ORDER.indexOf(b[0] as never);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
  }, [filteredNodes]);

  const toggleGroup = (kind: string) => setCollapsed((current) => {
    const next = new Set(current);
    if (next.has(kind)) next.delete(kind); else next.add(kind);
    return next;
  });

  // 资产角色徽章：弱底语义色。
  const roleBadge = (role: string) =>
    role === "scene-background" ? "bg-accent-success/12 text-accent-success"
      : role === "style" ? "bg-accent-warning/12 text-accent-warning"
        : "bg-accent-info/12 text-accent-info";
  const roleLabel = (role: string) => (role === "scene-background" ? "景" : role === "style" ? "风" : "图");

  return (
    <div className="flex size-full min-h-0 flex-col bg-surface-panel text-ink">
      <Tabs value={tab} onValueChange={(value) => setTab(value as "canvas" | "assets")} className="flex min-h-0 flex-1 flex-col gap-0">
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
          {groups.map(([kind, items]) => {
            const meta = nodeKindMeta[kind as Exclude<WorkflowNodeKind, "start" | "end">];
            const open = !collapsed.has(kind);
            return (
              <div key={kind} className="mb-1">
                <button type="button" className="group/head flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left" onClick={() => toggleGroup(kind)}>
                  <ChevronDown className={`size-3 shrink-0 text-ink-floor transition-transform ${open ? "" : "-rotate-90"}`} />
                  <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-ink-muted">{meta?.label ?? kind}</span>
                  <span className="text-[10px] font-medium text-ink-floor">{items.length}</span>
                </button>
                {open ? items.map((node) => {
                  const meta2 = nodeKindMeta[node.kind as Exclude<WorkflowNodeKind, "start" | "end">];
                  const Icon = meta2.icon;
                  const active = selectedNodeId === node.id;
                  const thumb = nodeThumb(node);
                  const info = nodeMeta(node);
                  return (
                    <div
                      key={node.id}
                      draggable
                      className={`group mb-0.5 flex w-full items-center gap-2 rounded-lg px-2 py-1.5 transition-colors ${active ? "bg-surface-hover" : "hover:bg-surface-hover/60"}`}
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "copy";
                        event.dataTransfer.setData("application/x-zhiying-node", node.id);
                        event.dataTransfer.setData("text/plain", node.title);
                      }}
                    >
                      <button type="button" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left" onClick={() => onLocateNode(node.id)} title="定位到画布节点">
                        {thumb ? (
                          <span className="relative h-[30px] w-[42px] shrink-0 overflow-hidden rounded-[5px] bg-surface-deep">
                            <Image src={thumb} alt="" fill sizes="42px" unoptimized className="object-cover" />
                          </span>
                        ) : (
                          <span className={`grid h-[30px] w-[42px] shrink-0 place-items-center rounded-[5px] ${meta2.port}`}>
                            <Icon className="size-3.5 text-white" />
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className={`block truncate text-xs ${active ? "font-semibold text-ink" : "font-medium text-ink-soft"}`}>{node.title}</span>
                          {info ? <span className="mt-0.5 block text-[10px] tabular-nums text-ink-floor">{info}</span> : null}
                        </span>
                      </button>
                      <button type="button" className="grid size-6 shrink-0 place-items-center rounded-md text-ink-floor opacity-0 transition hover:bg-surface-card hover:text-ink group-hover:opacity-100 focus-visible:opacity-100" onClick={() => onSendToAgent(node.id)} aria-label={`将 ${node.title} 发送给 Agent`} title="发送给 Agent">
                        <Bot className="size-3.5" />
                      </button>
                    </div>
                  );
                }) : null}
              </div>
            );
          })}
          {filteredNodes.length === 0 ? <div className="px-4 py-10 text-center text-xs leading-5 text-ink-floor">{normalizedQuery ? <>没有匹配「{normalizedQuery}」的节点</> : <>画布还是空的<br />双击画布开始创作</>}</div> : null}
        </div>
        </TabsContent>

        <TabsContent value="assets" className="min-h-0 flex-1 outline-none">
        <div className="relative min-h-0 flex-1 overflow-auto p-2">
          {previewAsset ? (
            <div className="mb-2 overflow-hidden rounded-xl border border-line-soft bg-surface-node shadow-card">
              {previewAsset.uri ? <div className="relative aspect-video bg-surface-deep"><Image src={previewAsset.uri} alt={previewAsset.label} fill sizes="300px" unoptimized className="object-cover" /></div> : null}
              <div className="p-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate font-bold text-ink">{previewAsset.label}</div>
                    {previewAsset.notes ? <div className="mt-1 text-[11px] leading-4 text-ink-muted">{previewAsset.notes}</div> : null}
                  </div>
                  <button type="button" className="grid size-5 shrink-0 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => setPreviewAssetId(null)} aria-label="关闭资产预览"><X className="size-3" /></button>
                </div>
                <button type="button" className="mt-2 rounded-lg bg-primary px-2.5 py-1 text-[11px] font-bold text-primary-foreground transition hover:opacity-90" onClick={() => onCreateAssetNode(previewAsset.id)}>
                  创建节点
                </button>
              </div>
            </div>
          ) : null}
          <div className="grid grid-cols-2 gap-2">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                draggable
                role="button"
                tabIndex={0}
                aria-label={`资产 ${asset.label}，回车预览`}
                className="group cursor-grab overflow-hidden rounded-xl border border-line-soft bg-surface-node outline-none transition-colors hover:border-line-strong focus-visible:border-line-strong active:cursor-grabbing"
                onClick={() => setPreviewAssetId(asset.id)}
                onKeyDown={(event) => { if (event.key === "Enter") setPreviewAssetId(asset.id); if (event.key === " " && !event.repeat) { event.preventDefault(); onCreateAssetNode(asset.id); } }}
                onDoubleClick={() => onCreateAssetNode(asset.id)}
                onDragStart={(event) => { event.dataTransfer.effectAllowed = "copy"; event.dataTransfer.setData("application/x-zhiying-asset", asset.id); event.dataTransfer.setData("text/plain", asset.label); }}
              >
                <div className="relative aspect-[4/3] bg-surface-deep">
                  {asset.uri ? <Image src={asset.uri} alt="" fill sizes="150px" unoptimized className="object-cover" /> : null}
                  <span className={`absolute left-1.5 top-1.5 grid size-4 place-items-center rounded text-[9px] font-black ${roleBadge(asset.role)}`}>{roleLabel(asset.role)}</span>
                </div>
                <div className="truncate px-2 py-1.5 text-[11px] font-semibold text-ink-soft">{asset.label}</div>
              </div>
            ))}
          </div>
          {filteredAssets.length === 0 ? <div className="px-4 py-10 text-center text-[11px] leading-5 text-ink-floor">{normalizedQuery ? "没有匹配的资产" : <>暂无资产<br />上传图片后会出现在这里</>}</div> : null}
        </div>
        </TabsContent>
      </Tabs>
      {tab === "assets" && filteredAssets.length > 0 ? (
        <div className="flex h-7 shrink-0 items-center border-t border-line-soft px-3 text-[10px] text-ink-floor">拖入画布即可创建节点</div>
      ) : null}
    </div>
  );
}
