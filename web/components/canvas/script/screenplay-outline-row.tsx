"use client";

import { GripVertical } from "lucide-react";
import { parseHeading } from "@/lib/zhiying/script-storyboard";
import type { SceneSection } from "@/lib/zhiying/workflow-types";
import { formatSceneMeta } from "./screenplay-scene-meta";

/**
 * 大纲栏两行式场导航行（Final Draft Scene Navigator）：
 * 主行＝场号 tabular-nums + 地点截断；副行＝INT/EXT 徽章 + 时间 + 秒数标签。
 * 行高约 44px，保留拖拽手柄与 stale/生成状态点。
 */
export function OutlineRow({ scene, index, active, onDragStart, onDropRow, onSelect }: {
  scene: SceneSection;
  index: number;
  active: boolean;
  onDragStart: () => void;
  onDropRow: () => void;
  onSelect: () => void;
}) {
  const head = parseHeading(scene.heading);
  const meta = formatSceneMeta(scene, index);
  const statusDot = scene.stale ? "bg-accent-warning"
    : scene.shots.some((s) => s.firstFrameNodeId) ? "bg-accent-success"
    : scene.shots.length ? "bg-accent-info/60" : "bg-line-strong";
  return (
    <div
      draggable
      onDragStart={onDragStart}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDropRow}
      className={`group mb-0.5 flex min-h-11 cursor-grab items-start gap-1.5 rounded-md px-2 py-1.5 transition-colors ${active ? "bg-surface-hover text-ink" : "text-ink-muted hover:bg-surface-hover/50"}`}
      onClick={onSelect}
    >
      <GripVertical className="mt-0.5 size-3 shrink-0 text-ink-floor opacity-0 group-hover:opacity-100" aria-hidden />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[12px]">
          <span className={`size-1.5 shrink-0 rounded-full ${statusDot}`} title={scene.stale ? "已过期，需重拆" : undefined} />
          <span className="shrink-0 tabular-nums font-semibold">{meta.number}</span>
          <span className="min-w-0 flex-1 truncate">{head.location || scene.heading}</span>
        </div>
        <div className="mt-0.5 flex items-center gap-1 text-[9px] text-ink-floor">
          {meta.intExt ? <span className="shrink-0 rounded bg-accent-info/10 px-1 py-px text-[8px] font-bold tracking-wide text-accent-info/90">{meta.intExt}</span> : null}
          {meta.time ? <span className="min-w-0 truncate">{meta.time}</span> : null}
          <span className="ml-auto shrink-0 tabular-nums">{meta.secondsLabel}</span>
        </div>
      </div>
    </div>
  );
}
