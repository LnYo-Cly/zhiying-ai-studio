"use client";

import { useState } from "react";
import { FileText, Image as ImageIcon, MessageSquarePlus, Music2, PanelTopOpen, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { toBrowserAssetUrl } from "@/lib/zhiying/canvas-media-persist";
import type { ProjectMember } from "@/lib/zhiying/project-members-api";
import {
  dispatchShotClaimPatch,
  matchesShotClaimFilter,
  summarizeShotClaims,
  type ShotClaimFilter,
  type ShotClaimPatch,
  type ShotClaimUser,
} from "@/lib/zhiying/shot-claim";
import { DeliveryAudio, DeliveryImage, DeliveryVideo } from "@/components/canvas/asset-delivery-media";
import { deriveStoryboardColumns, type StoryboardColumnKind, type StoryboardItem } from "./storyboard-data";
import { StoryboardClaimFilterBar, StoryboardItemClaimRow, type StoryboardClaimControls } from "./storyboard-claim-controls";

const ALL_FILTER: ShotClaimFilter = { owner: "all", status: "all" };

export function StoryboardView({ workflow, onAddToChat, onOpenDetails, currentUser, members, readOnly, onPatchShotClaim }: {
  workflow: Pick<WorkflowDocument, "nodes" | "groups">;
  onAddToChat: (item: StoryboardItem) => void;
  onOpenDetails: (nodeId: WorkflowNodeId) => void;
  /** C4 镜头认领：以下全部可选，既有调用方不传时行为不变。 */
  currentUser?: ShotClaimUser | null;
  members?: readonly ProjectMember[];
  readOnly?: boolean;
  onPatchShotClaim?: (nodeId: WorkflowNodeId, patch: ShotClaimPatch) => void;
}) {
  const [filter, setFilter] = useState<ShotClaimFilter>(ALL_FILTER);
  const columns = deriveStoryboardColumns(workflow);
  const summary = summarizeShotClaims(columns.flatMap((column) => column.items), currentUser?.userId);
  const visibleColumns = columns.flatMap((column) => {
    const items = column.items.filter((item) => matchesShotClaimFilter(item.shotClaim, filter, currentUser?.userId));
    return items.length ? [{ ...column, items }] : [];
  });
  const controls: StoryboardClaimControls = {
    currentUser,
    members,
    readOnly,
    onPatch: onPatchShotClaim ?? dispatchShotClaimPatch,
  };

  return (
    <section className="flex size-full min-h-0 flex-col bg-surface-canvas text-ink" aria-label="故事板视图" data-storyboard-view>
      <div className="min-h-0 flex-1 overflow-auto px-4 pb-8 pt-20 pe-[calc(1rem_+_var(--agent-overlay-w,0px))] lg:px-6 lg:pe-[calc(1.5rem_+_var(--agent-overlay-w,0px))]">
        {columns.length ? (
          <>
            <StoryboardClaimFilterBar filter={filter} onFilterChange={setFilter} summary={summary} />
            {visibleColumns.length ? (
              <div
                className="grid min-h-full min-w-[280px] gap-4"
                style={{ gridTemplateColumns: `repeat(${visibleColumns.length}, minmax(280px, 1fr))` }}
              >
                {visibleColumns.map((column) => (
                  <StoryboardColumn key={column.kind} kind={column.kind} label={column.label} items={column.items} onAddToChat={onAddToChat} onOpenDetails={onOpenDetails} controls={controls} />
                ))}
              </div>
            ) : (
              <Empty className="h-full border-0 bg-surface-canvas" data-storyboard-claim-empty>
                <EmptyHeader>
                  <EmptyTitle className="text-ink">当前筛选下暂无匹配镜头</EmptyTitle>
                  <EmptyDescription className="text-ink-muted">换一个归属或进度条件，或重置筛选查看全部镜头。</EmptyDescription>
                </EmptyHeader>
                <Button type="button" size="sm" variant="outline" onClick={() => setFilter(ALL_FILTER)}>重置筛选</Button>
              </Empty>
            )}
          </>
        ) : (
          <Empty className="h-full border-0 bg-surface-canvas">
            <EmptyMedia variant="icon" className="bg-surface-panel text-ink-muted"><FilmStripIcon /></EmptyMedia>
            <EmptyHeader>
              <EmptyTitle className="text-ink">暂无媒体资产</EmptyTitle>
              <EmptyDescription className="text-ink-muted">在工作流中添加图片、视频、音频或文本节点后，这里会按资产整理。</EmptyDescription>
            </EmptyHeader>
          </Empty>
        )}
      </div>
    </section>
  );
}

function StoryboardColumn({ kind, label, items, onAddToChat, onOpenDetails, controls }: {
  kind: StoryboardColumnKind;
  label: string;
  items: StoryboardItem[];
  onAddToChat: (item: StoryboardItem) => void;
  onOpenDetails: (nodeId: WorkflowNodeId) => void;
  controls: StoryboardClaimControls;
}) {
  return (
    <section className="flex min-h-[calc(100dvh-7rem)] flex-col overflow-hidden rounded-xl border border-line-soft bg-surface-panel/85" aria-label={`${label}列`} data-storyboard-column={kind}>
      <header className="flex shrink-0 items-center justify-between border-b border-line-soft px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-ink">{label}</h2>
          <span className="rounded-full bg-surface-hover px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">{items.length}</span>
        </div>
        <span className="text-[10px] font-medium tracking-[0.08em] text-ink-floor">媒体资产</span>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {items.map((item) => (
          <StoryboardItemCard key={item.id} item={item} onAddToChat={onAddToChat} onOpenDetails={onOpenDetails} controls={controls} />
        ))}
      </div>
    </section>
  );
}

function StoryboardItemCard({ item, onAddToChat, onOpenDetails, controls }: {
  item: StoryboardItem;
  onAddToChat: (item: StoryboardItem) => void;
  onOpenDetails: (nodeId: WorkflowNodeId) => void;
  controls: StoryboardClaimControls;
}) {
  return (
    <article className="overflow-hidden rounded-lg border border-line-soft bg-surface-node shadow-card" data-storyboard-item={item.id} data-node-id={item.nodeId}>
      {item.kind === "text" ? <TextPreview item={item} /> : <MediaPreview item={item} />}
      <div className="space-y-2.5 p-3">
        <div className="flex items-center gap-1.5">
          {item.shotNumber ? <span className="shrink-0 rounded-full border border-line-soft bg-surface-hover px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-ink-muted">镜头 {item.shotNumber}</span> : null}
          <h3 className="truncate text-xs font-semibold text-ink" title={item.title}>{item.title}</h3>
        </div>
        {item.metadata.length ? (
          <div className="flex flex-wrap gap-1.5" aria-label="资产元数据">
            {item.metadata.map((value) => <span key={value} className="rounded-full border border-line-soft bg-surface-hover px-2 py-0.5 text-[10px] tabular-nums text-ink-muted">{value}</span>)}
          </div>
        ) : null}
        <StoryboardItemClaimRow item={item} controls={controls} />
        <div className="flex items-center gap-1.5 border-t border-line-soft pt-2">
          <Button type="button" variant="ghost" size="sm" className="h-7 min-w-0 flex-1 gap-1 px-2 text-[11px] text-ink-muted hover:text-ink" onClick={() => onAddToChat(item)} aria-label={`添加到对话：${item.title}`}>
            <MessageSquarePlus className="size-3.5" />
            <span className="truncate">添加到对话</span>
          </Button>
          <Button type="button" variant="ghost" size="sm" className="h-7 min-w-0 flex-1 gap-1 px-2 text-[11px] text-ink-muted hover:text-ink" onClick={() => onOpenDetails(item.nodeId)} aria-label={`查看详情：${item.title}`}>
            <PanelTopOpen className="size-3.5" />
            <span className="truncate">查看详情</span>
          </Button>
        </div>
      </div>
    </article>
  );
}

function TextPreview({ item }: { item: StoryboardItem }) {
  return (
    <div className="flex min-h-28 items-start gap-3 bg-surface-deep/70 p-3">
      <span className="grid size-8 shrink-0 place-items-center rounded-md border border-line-soft bg-surface-hover text-ink-muted"><FileText className="size-4" aria-hidden="true" /></span>
      <p className="line-clamp-5 min-w-0 text-xs leading-5 text-ink-soft">{item.text || "待确认后生成"}</p>
    </div>
  );
}

function MediaPreview({ item }: { item: StoryboardItem }) {
  if (item.kind === "text") return null;
  if (item.placeholder) return <Placeholder kind={item.kind} />;
  // 归一化媒体地址：/api/ 走 /api/backend 代理；storage:// 等浏览器不可达的 scheme 归一为空 → 占位而非黑块（D1）。
  const src = item.url ? toBrowserAssetUrl(item.url) : "";
  const poster = item.thumbnailUrl ? toBrowserAssetUrl(item.thumbnailUrl) : undefined;
  if (!src) return <Placeholder kind={item.kind} />;
  if (item.kind === "image") {
    return <div className="relative aspect-video overflow-hidden bg-surface-deep"><DeliveryImage src={src} assetId={item.assetId} alt={item.title} className="absolute inset-0 size-full object-cover" /></div>;
  }
  if (item.kind === "video") {
    // preview_uri=NULL 的视频没有海报帧：无 poster 的 <video> 渲成黑块，
    // 退化为既有播放钮占位视觉（后端海报帧另行处理）。
    if (!poster) {
      return (
        <div className="relative grid aspect-video place-items-center bg-surface-deep" aria-label={item.title}>
          <span className="grid size-10 place-items-center rounded-full bg-black/55 text-white shadow-lg"><Play className="size-5 translate-x-px" fill="currentColor" /></span>
        </div>
      );
    }
    return (
      <div className="relative aspect-video overflow-hidden bg-black">
        <DeliveryVideo src={src} assetId={item.assetId} poster={poster} muted playsInline preload="metadata" className="size-full object-cover" aria-label={item.title} />
        <span className="pointer-events-none absolute inset-0 grid place-items-center"><span className="grid size-10 place-items-center rounded-full bg-black/55 text-white shadow-lg"><Play className="size-5 translate-x-px" fill="currentColor" /></span></span>
      </div>
    );
  }
  return <div className="relative flex aspect-video items-center justify-center bg-surface-deep"><Music2 className="size-10 text-ink-muted" aria-hidden="true" /><DeliveryAudio src={src} assetId={item.assetId} controls className="absolute inset-x-3 bottom-3 w-[calc(100%-1.5rem)]" aria-label={item.title} /></div>;
}

function Placeholder({ kind }: { kind: Exclude<StoryboardColumnKind, "text"> }) {
  return (
    <div className="flex aspect-video flex-col items-center justify-center gap-2 bg-surface-deep text-center">
      {kind === "image" ? <ImageIcon className="size-8 text-ink-floor" aria-hidden="true" /> : kind === "video" ? <Play className="size-8 fill-ink-floor text-ink-floor" aria-hidden="true" /> : <Music2 className="size-8 text-ink-floor" aria-hidden="true" />}
      <span className="text-[11px] text-ink-floor">待确认后生成</span>
    </div>
  );
}

function FilmStripIcon() {
  return <div className="grid size-8 place-items-center rounded-md border border-line-soft bg-surface-hover"><Play className="size-4 translate-x-px text-ink-muted" /></div>;
}
