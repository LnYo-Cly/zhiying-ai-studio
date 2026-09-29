"use client";

import { useRef } from "react";
import { AudioLines, ImagePlus, Trash2, Grid2x2 } from "lucide-react";
import { CAMERA_MOVE_LABELS, SHOT_SIZE_LABELS } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { ShotQueueStatus } from "@/components/create/hooks/use-shot-queue";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";

/**
 * G9 紧凑总览：按场分组的单行镜序列表（镜号/32px 缩略/景别·焦距·运镜摘要/时长/状态徽章）。
 * 点击行 → 切回卡片视图并定位对应镜头卡；行内快捷动作：画面/配音/删除（G14 撤销走 toast）。
 */

type ShotMediaLookup = (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];

export function ShotsCompactList({ scenes, pending, shotMedia, queueStatus, currentAssetIds, onJump, onGenerateFirstFrame, onGenerateBlocking, onGenerateVoice, onDeleteShot }: {
  scenes: SceneSection[];
  pending: Record<string, "image" | "video">;
  shotMedia: ShotMediaLookup;
  queueStatus: (shotId: string) => ShotQueueStatus | undefined;
  /** 与卡片视图同源的当前引用资产（引用过期黄点判断）。 */
  currentAssetIds?: (scene: SceneSection, shot: StoryboardShot) => string[] | undefined;
  onJump: (shotId: string) => void;
  onGenerateFirstFrame: (scene: SceneSection, shot: StoryboardShot) => void;
  onGenerateBlocking?: (scene: SceneSection, shot: StoryboardShot) => void;
  onGenerateVoice?: (scene: SceneSection, shot: StoryboardShot) => void;
  onDeleteShot: (sceneId: string, shotId: string) => void;
}) {
  // 同款键盘流：↑↓ 在行间移动（焦点在行内按钮时归原生）
  const rootRef = useRef<HTMLDivElement>(null);
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const rows = Array.from(rootRef.current?.querySelectorAll<HTMLElement>("[data-shot-compact]") ?? []);
    const index = rows.indexOf(document.activeElement as HTMLElement);
    if (index < 0) return;
    e.preventDefault();
    const next = rows[Math.min(rows.length - 1, Math.max(0, index + (e.key === "ArrowDown" ? 1 : -1)))];
    next.focus();
    next.scrollIntoView({ block: "nearest" });
  };
  return (
    <div ref={rootRef} onKeyDown={onKeyDown} className="space-y-3" data-shots-compact>
      {scenes.map((scene) => (
        <section key={scene.id} data-scene-compact={scene.id}>
          <p className="mb-1 text-[12px] font-black text-ink">
            {scene.heading}
            <span className="ml-1.5 text-[10px] font-normal text-ink-floor">{scene.shots.length} 镜</span>
          </p>
          <div className="divide-y divide-line-soft overflow-hidden rounded-xl border border-line-soft bg-surface-node/60">
            {scene.shots.map((shot) => (
              <CompactRow
                key={shot.id}
                scene={scene}
                shot={shot}
                pending={pending[shot.id]}
                queueStatus={queueStatus(shot.id)}
                media={shotMedia(shot.id).filter((m) => m.kind === "image" && m.url).map((m) => ({ nodeId: m.nodeId, url: m.url! }))}
                currentAssetIds={currentAssetIds?.(scene, shot)}
                onJump={onJump}
                onGenerateFirstFrame={onGenerateFirstFrame}
                onGenerateBlocking={onGenerateBlocking ? () => onGenerateBlocking(scene, shot) : undefined}
                onGenerateVoice={onGenerateVoice}
                onDeleteShot={onDeleteShot}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function CompactRow({ scene, shot, pending, queueStatus, media, currentAssetIds, onJump, onGenerateFirstFrame, onGenerateBlocking, onGenerateVoice, onDeleteShot }: {
  scene: SceneSection;
  shot: StoryboardShot;
  pending?: "image" | "video";
  queueStatus?: ShotQueueStatus;
  media: { nodeId: string; url: string }[];
  currentAssetIds?: string[];
  onJump: (shotId: string) => void;
  onGenerateFirstFrame: (scene: SceneSection, shot: StoryboardShot) => void;
  onGenerateBlocking?: (scene: SceneSection, shot: StoryboardShot) => void;
  onGenerateVoice?: (scene: SceneSection, shot: StoryboardShot) => void;
  onDeleteShot: (sceneId: string, shotId: string) => void;
}) {
  const busy = pending != null || queueStatus?.phase === "queued" || queueStatus?.phase === "running";
  const thumb = media.find((m) => m.nodeId === shot.firstFrameNodeId)?.url ?? media[0]?.url;
  const staleRef = shot.firstFrameNodeId != null && shot.lastGenAssetIds?.length != null && currentAssetIds != null
    && [...shot.lastGenAssetIds].sort().join() !== [...currentAssetIds].sort().join();
  const needVoice = Boolean(shot.dialogue.trim()) && !shot.audioNodeId;
  // 主状态优先级：生成中 > 引用过期 > 未生成 > 就绪；缺配音作附加提示
  const main = busy
    ? { cls: "bg-accent-info/10 text-accent-info", text: "生成中" }
    : staleRef
      ? { cls: "bg-accent-warning/10 text-accent-warning", text: "引用过期" }
      : !shot.firstFrameNodeId
        ? { cls: "bg-surface-hover text-ink-floor", text: "未生成" }
        : { cls: "bg-accent-success/10 text-accent-success", text: "就绪" };
  const summary = [
    SHOT_SIZE_LABELS[shot.shotSize],
    shot.focalLength ? `${shot.focalLength}mm` : undefined,
    CAMERA_MOVE_LABELS[shot.cameraMove],
  ].filter(Boolean).join(" · ");
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div
      role="button"
      tabIndex={0}
      className="group flex cursor-pointer items-center gap-2 bg-surface-node/40 px-2 py-1.5 transition-colors hover:bg-surface-hover/60"
      onClick={() => onJump(shot.id)}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onJump(shot.id); } }}
      data-shot-compact={shot.id}
    >
      <span className="w-8 shrink-0 text-[11px] font-black tabular-nums text-ink-muted">#{shot.number}</span>
      {thumb ? (
        <DeliveryImage src={thumb} alt="" className="size-8 shrink-0 rounded object-cover" />
      ) : (
        <span className={`grid size-8 shrink-0 place-items-center rounded border border-dashed text-ink-floor ${shot.firstFrameNodeId ? "border-amber-400/50 bg-accent-warning/5" : "border-line-strong bg-surface-deep"}`}>
          <ImagePlus className="size-3" />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate text-[11px] text-ink-soft">
        <span className="font-semibold text-ink-muted">{summary}</span>
        {shot.visual ? <span className="ml-1.5 align-baseline">{shot.visual}</span> : null}
      </span>
      <span className="shrink-0 text-[11px] tabular-nums text-ink-floor">{shot.durationSeconds}s</span>
      <span className={`shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${main.cls}`} data-compact-status={main.text}>{main.text}</span>
      {needVoice ? <span className="shrink-0 rounded-full bg-violet-400/10 px-1.5 py-0.5 text-[10px] font-bold text-violet-300">缺配音</span> : null}
      <span className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
        <button type="button" className="grid size-6 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink disabled:opacity-40" disabled={busy} onClick={(e) => { stop(e); onGenerateFirstFrame(scene, shot); }} title={shot.firstFrameNodeId ? "重新生成画面" : "生成画面"} aria-label="生成画面">
          <ImagePlus className="size-3" />
        </button>
        {onGenerateBlocking ? (
          <button type="button" className="grid size-6 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink disabled:opacity-40" disabled={busy} onClick={(e) => { stop(e); onGenerateBlocking(scene, shot); }} title="生成站位/构图稿" aria-label="生成站位图">
            <Grid2x2 className="size-3" />
          </button>
        ) : null}
        {onGenerateVoice ? (
          <button type="button" className="grid size-6 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink disabled:opacity-40" disabled={busy || !shot.dialogue.trim()} onClick={(e) => { stop(e); onGenerateVoice(scene, shot); }} title={shot.dialogue.trim() ? (shot.audioNodeId ? "已配音，重新生成" : "生成配音") : "先填写台词"} aria-label="生成配音">
            <AudioLines className={`size-3 ${shot.audioNodeId ? "text-accent-success" : ""}`} />
          </button>
        ) : null}
        <button type="button" className="grid size-6 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-accent-danger" onClick={(e) => { stop(e); onDeleteShot(scene.id, shot.id); }} title="删除镜头（可撤销）" aria-label="删除镜头">
          <Trash2 className="size-3" />
        </button>
      </span>
    </div>
  );
}
