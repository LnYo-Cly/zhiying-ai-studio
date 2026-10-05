"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Check, ChevronDown, ChevronRight, Copy, MoreHorizontal, Pencil, Search, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getImageContentUrls, getWorkflowVisibleNodes, isWorkflowNodeKind, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import { nodeKindMeta } from "./canvas-types";
import { dispatchTimelineDeliver } from "./film-workspace-surface";

/** 可投递到剪辑时间线的画布媒体节点 → 首个资产 id（无资产不可投递）。 */
function deliverableAssetId(node: WorkflowNode): string | undefined {
  const content = node.content;
  if (!content || (content.kind !== "image" && content.kind !== "video" && content.kind !== "audio")) return undefined;
  return content.assetIds?.[0];
}

export type CanvasNodeKindFilter = "all" | WorkflowNodeKind;
export type CanvasNodeGroup = { kind: WorkflowNodeKind; nodes: WorkflowNode[] };

const GROUP_ORDER: CanvasNodeGroup["kind"][] = [
  "text", "image", "video", "audio", "director", "smart-clip", "character", "scene", "script",
];

function normalized(value: string) {
  return value.trim().toLocaleLowerCase();
}

export function getCanvasNodeGroups(workflow: WorkflowDocument, filter: CanvasNodeKindFilter, query: string): CanvasNodeGroup[] {
  const search = normalized(query);
  const byKind = new Map<CanvasNodeGroup["kind"], WorkflowNode[]>();
  for (const node of getWorkflowVisibleNodes(workflow)) {
    // 退役节点（已停用兜底卡）不进资产板分组/筛选——列表只承载可工作 kind。
    if (!isWorkflowNodeKind(node.kind)) continue;
    if (filter !== "all" && node.kind !== filter) continue;
    const meta = nodeKindMeta[node.kind];
    const haystack = normalized([node.title, node.summary, node.detail, meta.label, ...node.tags].join(" "));
    if (search && !haystack.includes(search)) continue;
    const list = byKind.get(node.kind) ?? [];
    list.push(node);
    byKind.set(node.kind, list);
  }
  return [...byKind.entries()]
    .sort(([left], [right]) => GROUP_ORDER.indexOf(left) - GROUP_ORDER.indexOf(right))
    .map(([kind, nodes]) => ({ kind, nodes }));
}

function nodeThumbnail(node: WorkflowNode) {
  const content = node.content;
  // 与资产列表同一归一化：/api/ → /api/backend 代理；storage:// 等不可达 scheme → null 走图标占位（D1）。
  const resolve = (value: string | null | undefined) => (value ? toBrowserAssetUrl(value) || null : null);
  if (content?.kind === "image") return resolve(content.url ?? getImageContentUrls(content.urls)[0] ?? content.base64);
  if (content?.kind === "video") return resolve(content.thumbnailUrl);
  return resolve(node.preview.assets?.[0]);
}

function nodeMetadata(node: WorkflowNode) {
  const content = node.content;
  if ((content?.kind === "image" || content?.kind === "video") && content.width && content.height) return `${content.width}×${content.height}`;
  if (content?.kind === "audio" && content.durationMs) return `${Math.round(content.durationMs / 1000)} 秒`;
  return null;
}

export function AssetboardCanvasTab({
  workflow,
  selectedNodeId,
  query,
  onQueryChange,
  onLocateNode,
  onRenameNode,
  onDuplicateNode,
  onSendToAgent,
}: {
  workflow: WorkflowDocument;
  selectedNodeId: WorkflowNodeId | null;
  query: string;
  onQueryChange: (value: string) => void;
  onLocateNode: (nodeId: WorkflowNodeId) => void;
  onRenameNode: (nodeId: WorkflowNodeId, title: string) => void;
  onDuplicateNode: (nodeId: WorkflowNodeId) => void;
  onSendToAgent?: (nodeId: WorkflowNodeId) => void;
}) {
  const [kindFilter, setKindFilter] = useState<CanvasNodeKindFilter>("all");
  const [collapsedKinds, setCollapsedKinds] = useState<Set<CanvasNodeGroup["kind"]>>(new Set());
  const [renamingNodeId, setRenamingNodeId] = useState<WorkflowNodeId | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const renameInputRef = useRef<HTMLInputElement | null>(null);
  const groups = useMemo(() => getCanvasNodeGroups(workflow, kindFilter, query), [workflow, kindFilter, query]);
  const visibleCount = groups.reduce((count, group) => count + group.nodes.length, 0);

  useEffect(() => {
    if (renamingNodeId) renameInputRef.current?.focus();
  }, [renamingNodeId]);

  const startRename = (node: WorkflowNode) => {
    setRenamingNodeId(node.id);
    setRenameValue(node.title);
  };
  const cancelRename = () => {
    setRenamingNodeId(null);
    setRenameValue("");
  };
  const commitRename = () => {
    const title = renameValue.trim();
    if (!renamingNodeId || !title) return;
    onRenameNode(renamingNodeId, title);
    cancelRename();
  };
  const toggleGroup = (kind: CanvasNodeGroup["kind"]) => setCollapsedKinds((current) => {
    const next = new Set(current);
    if (next.has(kind)) next.delete(kind); else next.add(kind);
    return next;
  });
  const collapseAll = () => setCollapsedKinds(new Set(groups.map((group) => group.kind)));

  return (
    <div className="flex size-full min-h-0 flex-col text-ink" data-assetboard-canvas-tab>
      <div className="shrink-0 border-b border-line-soft px-3 pb-2.5 pt-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold tracking-wide text-ink">画布元素</h2>
          <button type="button" onClick={collapseAll} disabled={!groups.length} className="text-[10px] font-medium text-ink-floor transition hover:text-ink disabled:pointer-events-none disabled:opacity-40" aria-label="收起全部分组">
            收起全部分组
          </button>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="flex h-7 min-w-0 items-center gap-1 rounded-md bg-surface-input px-2 text-[11px] font-semibold text-ink-soft outline-none transition hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-line-strong" aria-label="筛选节点类型" />}>
              <span className="truncate">筛选类型：{kindFilter === "all" ? "全部" : nodeKindMeta[kindFilter].label}</span>
              <ChevronDown className="size-3 shrink-0 text-ink-floor" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" data-left-panel-overlay className="min-w-36">
              <DropdownMenuRadioGroup value={kindFilter} onValueChange={(value) => setKindFilter(value as CanvasNodeKindFilter)}>
                <DropdownMenuRadioItem value="all">全部</DropdownMenuRadioItem>
                {GROUP_ORDER.map((kind) => <DropdownMenuRadioItem key={kind} value={kind}>{nodeKindMeta[kind].label}</DropdownMenuRadioItem>)}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
          <label className="flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-md bg-surface-input px-2 text-ink-floor focus-within:ring-1 focus-within:ring-line-strong">
            <Search className="size-3.5 shrink-0" />
            <Input value={query} onChange={(event) => onQueryChange(event.target.value)} placeholder="搜索节点" aria-label="搜索节点" className="h-6 border-0 bg-transparent px-0 text-[11px] shadow-none focus-visible:ring-0" />
          </label>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2" data-assetboard-node-list>
        {groups.map((group) => {
          const open = !collapsedKinds.has(group.kind);
          const meta = nodeKindMeta[group.kind];
          return (
            <section key={group.kind} className="mb-2" data-canvas-node-group={group.kind}>
              <button type="button" onClick={() => toggleGroup(group.kind)} className="flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-left transition hover:bg-surface-hover" aria-label={`${open ? "收起" : "展开"}${meta.label}分组`}>
                {open ? <ChevronDown className="size-3 text-ink-floor" /> : <ChevronRight className="size-3 text-ink-floor" />}
                <span className="text-[10px] font-bold tracking-wide text-ink-muted">{meta.label}</span>
                <span className="text-[10px] tabular-nums text-ink-floor">{group.nodes.length}</span>
              </button>
              {open ? group.nodes.map((node) => <CanvasNodeRow key={node.id} node={node} active={selectedNodeId === node.id} renaming={renamingNodeId === node.id} renameValue={renameValue} renameInputRef={renameInputRef} onLocate={() => onLocateNode(node.id)} onMenuRename={() => startRename(node)} onDuplicate={() => onDuplicateNode(node.id)} onSendToAgent={onSendToAgent ? () => onSendToAgent(node.id) : undefined} onRenameValueChange={setRenameValue} onCommitRename={commitRename} onCancelRename={cancelRename} />) : null}
            </section>
          );
        })}
        {!groups.length ? <div className="px-4 py-12 text-center text-xs leading-5 text-ink-floor">{query.trim() || kindFilter !== "all" ? "没有匹配的节点" : "画布还是空的"}</div> : null}
      </div>
      <div className="flex h-9 shrink-0 items-center justify-between border-t border-line-soft px-3 text-[11px] text-ink-floor">
        <span>共 {visibleCount} 节点</span>
        {kindFilter !== "all" || query.trim() ? <span>已筛选</span> : null}
      </div>
    </div>
  );
}

function CanvasNodeRow({
  node,
  active,
  renaming,
  renameValue,
  renameInputRef,
  onLocate,
  onMenuRename,
  onDuplicate,
  onSendToAgent,
  onRenameValueChange,
  onCommitRename,
  onCancelRename,
}: {
  node: WorkflowNode;
  active: boolean;
  renaming: boolean;
  renameValue: string;
  renameInputRef: React.RefObject<HTMLInputElement | null>;
  onLocate: () => void;
  onMenuRename: () => void;
  onDuplicate: () => void;
  onSendToAgent?: () => void;
  onRenameValueChange: (value: string) => void;
  onCommitRename: () => void;
  onCancelRename: () => void;
}) {
  const meta = nodeKindMeta[node.kind];
  const Icon = meta.icon;
  const thumbnail = nodeThumbnail(node);
  const metadata = nodeMetadata(node);
  const assetId = deliverableAssetId(node);
  // 可投递媒体行：单击延迟 220ms 等双击判定（双击 = 投递到时间线，不再触发定位跳视图）。
  const locateTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(locateTimerRef.current), []);
  const handleLocateClick = assetId
    ? () => { window.clearTimeout(locateTimerRef.current); locateTimerRef.current = window.setTimeout(onLocate, 220); }
    : onLocate;
  const handleDeliverDoubleClick = assetId
    ? () => { window.clearTimeout(locateTimerRef.current); dispatchTimelineDeliver(assetId, node.id); }
    : undefined;
  return (
    <div
      className={`group mb-1 flex min-h-14 items-center gap-2 rounded-lg px-1.5 py-1 transition-colors ${active ? "bg-surface-hover" : "hover:bg-surface-hover/60"}`}
      data-canvas-node-row={node.id}
      draggable={Boolean(assetId)}
      onDragStart={assetId ? (event) => {
        event.dataTransfer.effectAllowed = "copy";
        event.dataTransfer.setData("application/x-zhiying-asset", assetId);
        // 媒体类型标记（type 携带，dragover 阶段可读）：时间线轨道按落点 kind 过滤。
        event.dataTransfer.setData(`application/x-zhiying-kind-${node.content?.kind ?? "image"}`, "1");
        event.dataTransfer.setData("text/plain", node.title);
      } : undefined}
      onDoubleClick={handleDeliverDoubleClick}
      title={assetId ? "拖到剪辑页签轨道，或双击追加到当前时间线" : undefined}
    >
      {renaming ? (
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <input ref={renameInputRef} name="asset-rename" value={renameValue} onChange={(event) => onRenameValueChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") onCommitRename(); if (event.key === "Escape") onCancelRename(); }} aria-label={`重命名 ${node.title}`} className="h-8 min-w-0 flex-1 rounded-md border border-line-strong bg-surface-input px-2 text-xs text-ink outline-none focus:ring-2 focus:ring-line-strong" />
          <button type="button" onClick={onCommitRename} aria-label="确认重命名" className="grid size-7 shrink-0 place-items-center rounded-md text-accent-success hover:bg-surface-card"><Check className="size-3.5" /></button>
          <button type="button" onClick={onCancelRename} aria-label="取消重命名" className="grid size-7 shrink-0 place-items-center rounded-md text-ink-floor hover:bg-surface-card hover:text-ink"><ChevronDown className="size-3.5 rotate-45" /></button>
        </div>
      ) : (
        <>
          <button type="button" onClick={handleLocateClick} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-line-strong" aria-label={`定位到节点：${node.title}`} title={assetId ? "单击定位到节点，双击追加到剪辑时间线" : "定位到节点"}>
            {thumbnail ? <span className="relative size-10 shrink-0 overflow-hidden rounded-[10px] bg-surface-deep"><Image src={thumbnail} alt="" fill sizes="40px" unoptimized className="object-cover" /></span> : <span className="grid size-10 shrink-0 place-items-center rounded-[10px] border border-line-soft bg-surface-hover text-ink-muted"><Icon className="size-4" /></span>}
            <span className="min-w-0 flex-1"><span className={`block truncate text-xs ${active ? "font-bold text-ink" : "font-semibold text-ink-soft"}`}>{node.title}</span>{metadata ? <span className="mt-0.5 block text-[10px] tabular-nums text-ink-floor">{metadata}</span> : null}</span>
          </button>
          <DropdownMenu>
            <DropdownMenuTrigger render={<button type="button" className="grid size-7 shrink-0 place-items-center rounded-md text-ink-floor opacity-0 outline-none transition hover:bg-surface-card hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-line-strong group-hover:opacity-100" aria-label={`更多操作：${node.title}`} title="更多操作" />}>
              <MoreHorizontal className="size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" data-left-panel-overlay className="min-w-32">
              <DropdownMenuItem onClick={onMenuRename}><Pencil className="size-3.5" />重命名</DropdownMenuItem>
              <DropdownMenuItem onClick={onDuplicate}><Copy className="size-3.5" />复制</DropdownMenuItem>
              {onSendToAgent ? <><DropdownMenuSeparator /><DropdownMenuItem onClick={onSendToAgent}><UserRound className="size-3.5" />发送给 Agent</DropdownMenuItem></> : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
    </div>
  );
}
