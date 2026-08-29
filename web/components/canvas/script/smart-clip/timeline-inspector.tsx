"use client";

import type { Dispatch, SetStateAction } from "react";
import { Music, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatTimecode } from "../film-tab";
import {
  clipDuration, clipStarts, MAX_TRANSITION_MS, MIN_TRANSITION_MS, removeClip, setBgm, trimClip, updateClip,
  type TimelineClip, type TimelineProject, type TimelineSelection,
} from "./timeline-model";

/**
 * 检查器（右栏）：选中 clip = 标题/入出点/时长直改/转场/删除；选中 BGM = 音量/循环/移除；
 * 无选中 = 时间线概览 + 操作提示。时长直改走 trimClip（outPoint 重设，钳 0.5s 下限）。
 */
export function TimelineInspector({ project, clip, clipIndex, bgmSelected, onProjectChange, onSelect }: {
  project: TimelineProject;
  clip: TimelineClip | null;
  /** 选中 clip 的下标（转场 UI 只对非末段开放） */
  clipIndex: number;
  bgmSelected: boolean;
  onProjectChange: Dispatch<SetStateAction<TimelineProject>>;
  onSelect: (selection: TimelineSelection) => void;
}) {
  const starts = clipStarts(project.clips);
  const total = project.clips.length ? starts[starts.length - 1] + clipDuration(project.clips[project.clips.length - 1]) : 0;
  const isLast = clipIndex === project.clips.length - 1;
  const dissolve = clip?.transitionOut === "dissolve";

  if (clip) {
    return (
      <aside className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line-soft p-3" data-timeline-inspector="clip">
        <div className="flex items-center justify-between">
          <p className="text-xs font-bold text-ink">第 {clipIndex + 1} 段 / 共 {project.clips.length} 段</p>
          <Button
            type="button" size="sm" variant="ghost" className="h-6 gap-1 px-1.5 text-[11px] text-accent-danger hover:bg-rose-400/10"
            onClick={() => { onProjectChange((prev) => removeClip(prev, clip.id)); onSelect(null); }}
          >
            <Trash2 className="size-3" /> 删除
          </Button>
        </div>
        <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
          标题
          <Input value={clip.title} onChange={(e) => onProjectChange((prev) => updateClip(prev, clip.id, { title: e.target.value }))} className="h-7 text-xs" />
        </label>
        <div className="flex items-center justify-between rounded-md bg-surface-input/50 px-2 py-1.5 text-[11px] text-ink-muted">
          <span>入点 <span className="tabular-nums text-ink">{clip.inPoint.toFixed(1)}s</span></span>
          <span>出点 <span className="tabular-nums text-ink">{clip.outPoint.toFixed(1)}s</span></span>
        </div>
        <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
          时长（秒）
          <Input
            type="number" min={0.5} step={0.1} value={clipDuration(clip)}
            onChange={(e) => onProjectChange((prev) => trimClip(prev, clip.id, { outPoint: clip.inPoint + (Number(e.target.value) || 0.5) }))}
            className="h-7 text-xs tabular-nums"
            data-timeline-inspector-duration
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
          与下一段的转场
          {isLast ? (
            <p className="text-[11px] text-ink-floor">末段无出转场</p>
          ) : (
            <Select
              value={clip.transitionOut}
              onValueChange={(next) => { if (next) onProjectChange((prev) => updateClip(prev, clip.id, { transitionOut: next as "cut" | "dissolve" })); }}
            >
              <SelectTrigger className="h-7 text-xs" aria-label="转场类型"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="cut">硬切</SelectItem>
                <SelectItem value="dissolve">叠化</SelectItem>
              </SelectContent>
            </Select>
          )}
        </label>
        {dissolve && !isLast ? (
          <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
            叠化时长 <span className="tabular-nums text-ink">{clip.transitionMs}ms</span>
            <input
              type="range" min={MIN_TRANSITION_MS} max={MAX_TRANSITION_MS} step={50} value={clip.transitionMs}
              onChange={(e) => onProjectChange((prev) => updateClip(prev, clip.id, { transitionMs: Number(e.target.value) }))}
              aria-label="叠化时长（毫秒）"
            />
          </label>
        ) : null}
      </aside>
    );
  }

  if (bgmSelected) {
    const bgm = project.bgm;
    return (
      <aside className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line-soft p-3" data-timeline-inspector="bgm">
        <p className="flex items-center gap-1.5 text-xs font-bold text-ink"><Music className="size-3.5 text-accent-info" /> 全片 BGM</p>
        {bgm ? (
          <>
            <label className="flex flex-col gap-1 text-[11px] text-ink-muted">
              音量 <span className="tabular-nums text-ink">{Math.round(bgm.volume * 100)}%</span>
              <input
                type="range" min={0} max={1} step={0.05} value={bgm.volume}
                onChange={(e) => onProjectChange((prev) => setBgm(prev, { ...bgm, volume: Number(e.target.value) }))}
                aria-label="BGM 音量"
              />
            </label>
            <Button
              type="button" size="sm" variant="outline" className="w-full text-xs"
              onClick={() => onProjectChange((prev) => setBgm(prev, { ...bgm, loop: !bgm.loop }))}
            >
              {bgm.loop ? "循环播放中（点击改为单次）" : "单次播放（点击改为循环）"}
            </Button>
            <Button
              type="button" size="sm" variant="ghost" className="gap-1 text-xs text-accent-danger hover:bg-rose-400/10"
              onClick={() => { onProjectChange((prev) => setBgm(prev, undefined)); onSelect(null); }}
            >
              <Trash2 className="size-3" /> 移除 BGM
            </Button>
          </>
        ) : (
          <p className="text-[11px] leading-5 text-ink-floor">尚未选择 BGM：工具条音乐按钮选择画布音频节点。</p>
        )}
      </aside>
    );
  }

  return (
    <aside className="flex w-60 shrink-0 flex-col gap-3 overflow-y-auto border-l border-line-soft p-3" data-timeline-inspector="none">
      <p className="text-xs font-bold text-ink">时间线</p>
      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
        <Badge variant="outline" className="tabular-nums text-[10px] text-ink-muted">{project.clips.length} 段</Badge>
        <Badge variant="outline" className="tabular-nums text-[10px] text-ink-muted">{formatTimecode(total)}</Badge>
        <Badge variant="outline" className="text-[10px] text-ink-muted">{project.aspectRatio}</Badge>
      </div>
      <ul className="flex list-disc flex-col gap-1 pl-4 text-[11px] leading-5 text-ink-floor">
        <li>点片段看详情，Delete 删除</li>
        <li>按住片段横移排序，拖两端手柄 trim（最短 0.5s）</li>
        <li>片段交界菱形设转场（叠化/时长）</li>
        <li>纵向滚轮缩放轨道，点空白处移动播放头</li>
      </ul>
    </aside>
  );
}
