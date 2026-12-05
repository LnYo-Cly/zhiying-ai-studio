"use client";

import { useMemo, useState } from "react";
import { Clapperboard, GripVertical, Music } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { compileTransition, formatTimecode, type FilmShotRow } from "./film-tab";
import { groupFilmScenes } from "./film-tab-rows";
import { DeliveryVideo } from "@/components/canvas/asset-delivery-media";

/**
 * 时间轨道（即梦故事模式形态）：横向卡片条 = 场头分隔卡 + 场内镜卡列。
 * 每列顶槽是起始时间码细条（只累计就绪镜，未就绪 --:--）；镜卡可拖拽场内重排、
 * 场头卡可拖拽整场左右移；跨场拖镜回弹并 toast（跨场调整去剧本 Tab）。
 * onReorderShots/onReorderScenes/onPatchDuration 未接线时对应交互禁用（只读展示）。
 */

type DragItem =
  | { kind: "shot"; sceneId: string; index: number }
  | { kind: "scene"; sceneId: string };

export function FilmTrack({ rows, selectedNumber, onPatchTransition, onPatchDuration, onReorderShots, onReorderScenes, onSelect, onJumpShot }: {
  /** 全量镜序行（内部按 number 排序并按场分组） */
  rows: FilmShotRow[];
  /** 单镜播放中的镜号（选中态描边） */
  selectedNumber?: number;
  onPatchTransition: (shotNumber: number, transition: "cut" | "dissolve") => void;
  onPatchDuration?: (shotNumber: number, seconds: number) => void;
  onReorderShots?: (sceneId: string, fromIdx: number, toIdx: number) => void;
  onReorderScenes?: (fromSceneId: string, toSceneId: string) => void;
  /** 点就绪镜卡 → 播放器单镜模式 */
  onSelect: (row: FilmShotRow) => void;
  onJumpShot: (row: FilmShotRow) => void;
}) {
  const [drag, setDrag] = useState<DragItem | null>(null);
  const groups = useMemo(() => groupFilmScenes(rows), [rows]);
  const canDragShot = Boolean(onReorderShots);
  const canDragScene = Boolean(onReorderScenes);

  /** 镜列 drop：同场重排；跨场（含落场头卡）回弹 + toast；场卡只认场头 drop。 */
  const dropOnShot = (sceneId: string, index: number) => {
    if (drag?.kind === "shot") {
      if (drag.sceneId === sceneId && drag.index !== index) onReorderShots?.(sceneId, drag.index, index);
      else if (drag.sceneId !== sceneId) toast.add({ title: "跨场调整请到剧本 Tab" });
    }
    setDrag(null);
  };
  const dropOnScene = (sceneId: string) => {
    if (drag?.kind === "scene" && drag.sceneId !== sceneId) onReorderScenes?.(drag.sceneId, sceneId);
    else if (drag?.kind === "shot") toast.add({ title: "跨场调整请到剧本 Tab" });
    setDrag(null);
  };

  let accumulated = 0;
  return (
    <div className="flex shrink-0 items-stretch gap-2 overflow-x-auto border-t border-line-soft bg-surface-deep/30 p-2" data-film-track>
      {groups.map((group, sceneIdx) => (
        <div key={group.sceneId} className="flex shrink-0 items-stretch gap-2">
          {/* 场头分隔卡：整场左右移的拖拽手柄 */}
          <div
            className="flex w-24 shrink-0 flex-col"
            data-film-scene={group.sceneId}
            onDragOver={canDragScene || canDragShot ? (e) => e.preventDefault() : undefined}
            onDrop={() => dropOnScene(group.sceneId)}
          >
            <span className="h-4 shrink-0 text-[11px] font-bold tabular-nums text-ink-floor">场 {sceneIdx + 1}</span>
            <div
              draggable={canDragScene}
              onDragStart={() => setDrag({ kind: "scene", sceneId: group.sceneId })}
              onDragEnd={() => setDrag(null)}
              className={`flex flex-1 flex-col justify-between gap-1 rounded-md px-2 py-1.5 transition-colors ${
                canDragScene ? "cursor-grab bg-surface-node/45 hover:bg-surface-node/70" : "bg-surface-node/25"
              } ${drag?.kind === "scene" && drag.sceneId === group.sceneId ? "opacity-40" : ""}`}
              title={group.heading}
            >
              <p className="line-clamp-3 text-[11px] leading-4 text-ink-muted">{group.heading || "未命名场次"}</p>
              {canDragScene ? <GripVertical className="size-3 self-end text-ink-floor" aria-hidden /> : null}
            </div>
          </div>
          {group.rows.map((row, i) => {
            const start = accumulated;
            if (row.ready) accumulated += row.durationSeconds; // 未就绪镜不占时间轴
            const selected = selectedNumber === row.number;
            return (
              <div
                key={row.number}
                className="flex w-36 shrink-0 flex-col"
                onDragOver={canDragShot ? (e) => e.preventDefault() : undefined}
                onDrop={() => dropOnShot(group.sceneId, i)}
              >
                <span className={`h-4 shrink-0 text-[11px] tabular-nums ${row.ready ? "text-ink-muted" : "text-ink-floor"}`}>
                  {row.ready ? formatTimecode(start) : "--:--"}
                </span>
                <div
                  data-film-card={row.number}
                  draggable={canDragShot}
                  onDragStart={() => setDrag({ kind: "shot", sceneId: group.sceneId, index: i })}
                  onDragEnd={() => setDrag(null)}
                  onClick={() => (row.ready ? onSelect(row) : onJumpShot(row))}
                  className={`flex flex-1 cursor-pointer flex-col overflow-hidden rounded-lg border text-xs transition ${
                    row.ready
                      ? `border-line-soft/80 bg-surface-node/45 hover:border-line-strong ${selected ? "border-accent-info/60 ring-1 ring-accent-info/50" : ""}`
                      : "border-dashed border-accent-danger/50 bg-accent-danger/5 hover:bg-accent-danger/10"
                  } ${drag?.kind === "shot" && drag.sceneId === group.sceneId && drag.index === i ? "opacity-40" : ""}`}
                >
                  <div className="flex items-center gap-1 px-1.5 pt-1">
                    {canDragShot ? <GripVertical className="size-3 shrink-0 cursor-grab text-ink-floor" aria-hidden /> : null}
                    <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-ink">#{row.number} {row.title}</span>
                    {row.audioAssetId ? <Music className="size-3 shrink-0 text-accent-info" data-film-dub aria-label="已配音" /> : null}
                  </div>
                  {row.ready && row.videoUrl ? (
                    <DeliveryVideo src={row.videoUrl} assetId={row.assetId} muted preload="metadata" className="min-h-20 w-full flex-1 bg-surface-deep object-cover" />
                  ) : (
                    <button
                      type="button"
                      className="flex min-h-20 flex-1 flex-col items-center justify-center gap-1 text-[11px] text-accent-danger"
                      data-film-generate={row.number}
                      onClick={(e) => { e.stopPropagation(); onJumpShot(row); }}
                    >
                      <Clapperboard className="size-4" aria-hidden />
                      生成画面
                    </button>
                  )}
                  <div className="flex items-center gap-1 px-1.5 pb-1">
                    <label className="flex shrink-0 items-center gap-0.5 text-[11px] text-ink-muted">
                      {row.measured ? "" : "~"}
                      <input
                        type="number" min={1} max={60} step={0.5} value={row.durationSeconds}
                        readOnly={!onPatchDuration}
                        onChange={(e) => onPatchDuration?.(row.number, Math.max(1, Math.min(60, Number(e.target.value) || 5)))}
                        className="w-10 rounded bg-surface-input px-1 py-0.5 text-right tabular-nums text-ink outline-none ring-line-strong focus:ring-1 read-only:opacity-80"
                        aria-label={`第${row.number}镜时长（秒）`}
                        data-film-duration={row.number}
                      />s
                    </label>
                    <div className="min-w-0 flex-1" />
                    {row.transition === "match-cut" ? (
                      <Badge variant="outline" className="shrink-0 px-1 text-[11px] text-ink-muted">承接上镜</Badge>
                    ) : (
                      <Select
                        value={compileTransition(row.transition)}
                        onValueChange={(next) => { if (next) onPatchTransition(row.number, next as "cut" | "dissolve"); }}
                      >
                        <SelectTrigger className="h-5 w-[60px] px-1 text-[11px]" aria-label={`第${row.number}镜转场`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="cut">硬切</SelectItem>
                          <SelectItem value="dissolve">叠化</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
