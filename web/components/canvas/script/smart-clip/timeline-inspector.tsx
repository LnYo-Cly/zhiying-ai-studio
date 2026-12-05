"use client";

import type { MutableRefObject } from "react";
import { Crosshair, Music, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatTimecode } from "../film-tab";
import { addCaptionAt } from "./timeline-caption-actions";
import {
  clipDuration, clipEnd, findClip, MAX_TRANSITION_MS, MIN_TRANSITION_MS, timelineDuration, trackClipCount,
  TRACK_KIND_LABELS, type TimelineProject, type TimelineSelection,
} from "./timeline-model";
import { removeClips, trimClip, updateClip } from "./timeline-ops";

type Commit = (mutate: (project: TimelineProject) => TimelineProject, tag?: string) => void;

/**
 * 检查器（右栏）v2：
 * - 单选 clip：轨属/落位/标题/入出点/时长直改/转场（与下一 clip 相邻才开放）/
 *   音量（音频轨）/字幕文本（字幕轨）/溯源（来源节点定位回画布）/删除。
 * - 多选：数量摘要 + 批量删除。
 * - 无选中：时间线概览 + 字幕操作面（字幕轨计数/空态 + 在播放头加字幕）+ 操作提示。
 * 全部走 onCommit（编辑器历史栈记账）。
 */
export function TimelineInspector({ project, selection, readOnly, onCommit, onSelect, nodeTitle, onLocateNode, onRegenerateClip, playheadTRef }: {
  project: TimelineProject;
  selection: TimelineSelection;
  readOnly?: boolean;
  onCommit: Commit;
  onSelect: (selection: TimelineSelection) => void;
  /** clip.sourceNodeId → 画布节点显示名（溯源） */
  nodeTitle?: (nodeId: string) => string | undefined;
  /** 「回到来源节点」→ 工作区定位画布节点 */
  onLocateNode?: (nodeId: string) => void;
  /** G6 定点重拍：clip.sourceNodeId 参数重生成，完成后原位替换媒体 */
  onRegenerateClip?: (clipId: string) => void;
  /** 播放头时间 ref（「在播放头加字幕」读它；未接入时按钮禁用而非隐藏） */
  playheadTRef?: MutableRefObject<number>;
}) {
  const ids = selection?.ids ?? [];
  const total = timelineDuration(project);

  if (ids.length > 1) {
    const hits = ids.map((id) => findClip(project, id)).filter((hit): hit is NonNullable<typeof hit> => Boolean(hit));
    return (
      <aside className="flex size-full flex-col gap-3 overflow-y-auto p-3" data-timeline-inspector="multi">
        <p className="text-xs font-bold text-ink">已选 {hits.length} 个片段</p>
        <div className="flex flex-wrap gap-1.5 text-[11px] text-ink-muted">
          {(["video", "audio", "caption"] as const).map((kind) => {
            const count = hits.filter((hit) => hit.track.kind === kind).length;
            return count ? <Badge key={kind} variant="outline" className="text-[11px] text-ink-muted">{TRACK_KIND_LABELS[kind]} ×{count}</Badge> : null;
          })}
        </div>
        <p className="text-[11px] leading-5 text-ink-floor">拖动任一选中片段整组平移；Ctrl 拖拽复制整组；跨轨移动只允许同类型轨道。</p>
        {!readOnly ? (
          <Button type="button" size="sm" variant="ghost" className="gap-1 self-start text-xs text-accent-danger hover:bg-accent-danger/10" onClick={() => { onCommit((p) => removeClips(p, ids)); onSelect(null); }}>
            <Trash2 className="size-3" /> 删除所选
          </Button>
        ) : null}
      </aside>
    );
  }

  const hit = ids.length === 1 ? findClip(project, ids[0]) : null;
  if (hit) {
    const { clip, track, clipIndex } = hit;
    const next = track.clips[clipIndex + 1];
    const adjacent = next && next.start <= clipEnd(clip) + 1e-6;
    const mediaType = clip.mediaType ?? (track.kind === "audio" ? "audio" : track.kind === "caption" ? "caption" : "video");
    const sourceTitle = clip.sourceNodeId ? nodeTitle?.(clip.sourceNodeId) : undefined;
    return (
      <aside className="flex size-full flex-col gap-3 overflow-y-auto p-3" data-timeline-inspector="clip">
        <div className="flex items-center justify-between gap-2">
          <p className="min-w-0 truncate text-xs font-bold text-ink">
            {TRACK_KIND_LABELS[track.kind]} · {track.name}
          </p>
          {!readOnly && !track.locked ? (
            <Button type="button" size="sm" variant="ghost" className="h-6 shrink-0 gap-1 px-1.5 text-[11px] text-accent-danger hover:bg-accent-danger/10" onClick={() => { onCommit((p) => removeClips(p, [clip.id])); onSelect(null); }}>
              <Trash2 className="size-3" /> 删除
            </Button>
          ) : null}
        </div>
        <div className="flex items-center justify-between border-y border-line-soft/70 py-1.5 text-[11px] text-ink-muted">
          <span>开始 <span className="tabular-nums text-ink">{formatTimecode(clip.start)}</span></span>
          <span>结束 <span className="tabular-nums text-ink">{formatTimecode(clipEnd(clip))}</span></span>
        </div>
        <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
          标题
          <Input value={clip.title} disabled={readOnly} onChange={(e) => onCommit((p) => updateClip(p, clip.id, { title: e.target.value }), `title:${clip.id}`)} className="h-7 text-xs" />
        </label>
        <div className="flex items-center justify-between border-y border-line-soft/70 py-1.5 text-[11px] text-ink-muted">
          <span>入点 <span className="tabular-nums text-ink">{clip.inPoint.toFixed(1)}s</span></span>
          <span>出点 <span className="tabular-nums text-ink">{clip.outPoint.toFixed(1)}s</span></span>
        </div>
        {!readOnly && !track.locked ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            时长（秒）
            <Input
              type="number" min={0.5} step={0.1} value={clipDuration(clip)}
              onChange={(e) => onCommit((p) => trimClip(p, clip.id, { outPoint: clip.inPoint + (Number(e.target.value) || 0.5) }), `dur:${clip.id}`)}
              className="h-7 text-xs tabular-nums"
              data-timeline-inspector-duration
            />
          </label>
        ) : null}
        {track.kind === "video" ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            与下一段的转场
            {!adjacent ? (
              <p className="text-[11px] text-ink-floor">{next ? "与下一段有空隙/末段，无出转场" : "末段无出转场"}</p>
            ) : (
              <Select value={clip.transitionOut} onValueChange={(value) => { if (value) onCommit((p) => updateClip(p, clip.id, { transitionOut: value as "cut" | "dissolve" })); }}>
                <SelectTrigger className="h-7 text-xs" aria-label="转场类型" disabled={readOnly}><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cut">硬切</SelectItem>
                  <SelectItem value="dissolve">叠化</SelectItem>
                </SelectContent>
              </Select>
            )}
          </label>
        ) : null}
        {track.kind === "video" && adjacent && clip.transitionOut === "dissolve" ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            叠化时长 <span className="tabular-nums text-ink">{clip.transitionMs}ms</span>
            <input type="range" min={MIN_TRANSITION_MS} max={MAX_TRANSITION_MS} step={50} value={clip.transitionMs} disabled={readOnly} onChange={(e) => onCommit((p) => updateClip(p, clip.id, { transitionMs: Number(e.target.value) }), `trms:${clip.id}`)} aria-label="叠化时长（毫秒）" />
          </label>
        ) : null}
        {track.kind === "audio" ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            音量 <span className="tabular-nums text-ink">{Math.round((clip.volume ?? 1) * 100)}%</span>
            {clip.role === "bgm" ? <span className="flex items-center gap-1 text-[11px] text-accent-info"><Music className="size-3" /> BGM 槽位（工具条选择会替换本段）</span> : null}
            <input type="range" min={0} max={1} step={0.05} value={clip.volume ?? 1} disabled={readOnly} onChange={(e) => onCommit((p) => updateClip(p, clip.id, { volume: Number(e.target.value) }), `vol:${clip.id}`)} aria-label="音量" />
          </label>
        ) : null}
        {track.kind === "caption" ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            字幕文本
            <Input value={clip.text ?? ""} disabled={readOnly} onChange={(e) => onCommit((p) => updateClip(p, clip.id, { text: e.target.value, title: e.target.value.slice(0, 16) || clip.title }), `cap:${clip.id}`)} className="h-7 text-xs" placeholder="字幕内容（占位）" />
          </label>
        ) : null}
        <div className="flex flex-col gap-1.5 border-t border-line-soft/70 pt-2.5 text-[11px] text-ink-muted" data-timeline-source>
          <span className="truncate">资产 <span className="font-mono text-[11px] text-ink-floor">{clip.assetId || "—"}</span></span>
          {clip.sourceNodeId ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button type="button" size="sm" variant="outline" className="h-6 gap-1 px-1.5 text-[11px]" onClick={() => onLocateNode?.(clip.sourceNodeId!)} disabled={!onLocateNode} title="在工作流画布上定位来源节点">
                <Crosshair className="size-3" /> 回画布：{sourceTitle ?? clip.sourceNodeId}
              </Button>
              {!readOnly && !track.locked && mediaType !== "caption" && onRegenerateClip ? (
                <Button
                  type="button" size="sm" variant="outline"
                  className="h-6 gap-1 px-1.5 text-[11px]"
                  onClick={() => onRegenerateClip(clip.id)}
                  title="沿用来源节点参数整段重生成（非破坏：完成后才原位替换，源节点派生新结果）"
                  data-regenerate-clip={clip.id}
                >
                  <RefreshCw className="size-3" /> 重生成片段
                </Button>
              ) : null}
            </div>
          ) : mediaType === "image" ? (
            <span className="text-[11px] text-ink-floor">静帧资产（资产投递进轨）</span>
          ) : (
            <span className="text-[11px] text-ink-floor">无来源节点（手动添加）</span>
          )}
        </div>
      </aside>
    );
  }

  const captionTracks = project.tracks.filter((track) => track.kind === "caption");
  const captionCount = captionTracks.reduce((count, track) => count + track.clips.length, 0);
  return (
    <aside className="flex size-full flex-col gap-3 overflow-y-auto p-3" data-timeline-inspector="none">
      <div className="flex flex-col gap-1">
        <p className="text-xs font-bold text-ink">时间线</p>
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums text-[11px] text-ink-muted">
          <span>{trackClipCount(project)} 段</span>
          <span className="text-ink-floor">·</span>
          <span>{formatTimecode(total)}</span>
          <span className="text-ink-floor">·</span>
          <span>{project.aspectRatio}</span>
          <span className="text-ink-floor">·</span>
          <span>{project.tracks.length} 轨</span>
        </p>
      </div>
      {/* 字幕操作面：无字幕轨时给空态说明但不藏按钮（addCaptionItem 会自建字幕轨）。 */}
      <div className="flex flex-col gap-1.5 border-t border-line-soft/70 pt-2.5" data-timeline-caption-box>
        <p className="text-[11px] font-bold text-ink-muted">字幕</p>
        {captionTracks.length ? (
          <p className="text-[11px] text-ink-floor">{captionTracks.length} 条字幕轨 · {captionCount} 条字幕</p>
        ) : (
          <p className="text-[11px] leading-4 text-ink-floor">还没有字幕轨——加字幕时会自动创建。</p>
        )}
        <Button
          type="button" size="sm" variant="outline"
          className="h-6 gap-1 self-start px-1.5 text-[11px]"
          disabled={readOnly || !playheadTRef}
          title={playheadTRef ? "在当前播放头位置加一条字幕" : "播放头未接入"}
          data-timeline-add-caption
          onClick={() => { if (playheadTRef) addCaptionAt(onCommit, onSelect, playheadTRef.current); }}
        >
          <Plus className="size-3" /> 在播放头加字幕
        </Button>
      </div>
      <p className="border-t border-line-soft/70 pt-2.5 text-[11px] leading-5 text-ink-floor">点选片段查看与编辑属性；全部快捷键见工具条「?」。</p>
    </aside>
  );
}
