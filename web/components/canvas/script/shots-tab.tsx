"use client";

import { useState } from "react";
import { Clapperboard, Film, LoaderCircle, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { ShotQueueControls, ShotQueueStatus, ShotQueueTask } from "@/components/create/hooks/use-shot-queue";
import { quoteShot } from "./use-script-generate";
import { ShotCard } from "./shot-card";
import { BatchQuoteDialog, type QuoteRow } from "./batch-quote-dialog";
import type { CompositionImageOption, DirectorCaptureOption } from "./composition-slot";

/** 分镜 Tab：按场分组镜头卡片流 + 场级工具条；批量走积分确认（G6）→ 队列。 */
type BatchItem = { scene: SceneSection; shot: StoryboardShot; kind: "image" | "video" };

export function ShotsTab({
  content, scriptNodeId, projectId, shotQueue, characterOptions, compositionImages, directorCaptures, pending, shotMedia, onPatchShot, onAddShot,
  onGenerateFirstFrame, onGenerateVideo, onReroll, onSelectCandidate, onLocalEdit,
}: {
  content: ScriptNodeContentV2;
  scriptNodeId: string;
  projectId?: string;
  shotQueue?: ShotQueueControls;
  characterOptions: { id: string; label: string; previewUrl?: string }[];
  compositionImages: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  pending: Record<string, "image" | "video">;
  shotMedia: (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];
  onPatchShot: (sceneId: string, shotId: string, patch: Partial<StoryboardShot>) => void;
  onAddShot: (sceneId: string) => void;
  onGenerateFirstFrame: (scene: SceneSection, shot: StoryboardShot) => void;
  onGenerateVideo: (scene: SceneSection, shot: StoryboardShot) => void;
  onReroll: (scene: SceneSection, shot: StoryboardShot) => void;
  onSelectCandidate: (shotId: string, nodeId: string) => void;
  onLocalEdit: (scene: SceneSection, shot: StoryboardShot, instruction: string) => void;
}) {
  const [quotePlan, setQuotePlan] = useState<{ rows: QuoteRow[]; tasks: ShotQueueTask[] } | null>(null);
  const [quoting, setQuoting] = useState(false);

  /** G6 批量确认：并行 quoteShot 汇总 → Dialog → 确认才入队。 */
  const quoteBatch = async (items: BatchItem[]) => {
    if (!shotQueue || !items.length || !projectId) return;
    setQuoting(true);
    setQuotePlan({ rows: [], tasks: [] });
    const rows = await Promise.all(items.map(async ({ scene, shot, kind }) => {
      const prompt = kind === "image" ? shotToImagePrompt(shot, scene) : shotToVideoPrompt(shot, scene);
      try {
        const quote = await quoteShot(prompt, kind, projectId);
        return { number: shot.number, kind, credits: quote.estimatedCredits };
      } catch {
        return { number: shot.number, kind, unavailable: true }; // 无法报价：仍可入队，后端结算
      }
    }));
    setQuotePlan({
      rows,
      tasks: items.map(({ scene, shot, kind }) => ({ scriptNodeId, sceneId: scene.id, shotId: shot.id, kind })),
    });
    setQuoting(false);
  };

  const queueStatus = (shotId: string): ShotQueueStatus | undefined => {
    if (!shotQueue) return undefined;
    const { pending, running, failed } = shotQueue.snapshot;
    if (running.includes(shotId)) return { phase: "running" };
    const index = pending.indexOf(shotId);
    if (index >= 0) return { phase: "queued", position: index + 1 };
    return failed.includes(shotId) ? { phase: "failed" } : undefined;
  };

  const activeScenes = content.scenes.filter((s) => s.shots.length > 0);
  const wholeFilmItems: BatchItem[] = activeScenes.flatMap((scene) => scene.shots.map((shot) =>
    ({ scene, shot, kind: shot.firstFrameNodeId ? ("video" as const) : ("image" as const) })));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3" data-shots-tab>
      {/* 队列进行条 + 一键全片 */}
      {activeScenes.length > 0 ? (
        <div className="mb-3 flex items-center gap-2 rounded-lg border border-line-soft bg-surface-node/50 px-2.5 py-1.5" data-shot-queue-bar>
          <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting || wholeFilmItems.length === 0} onClick={() => void quoteBatch(wholeFilmItems)}>
            <Film className="size-3" />一键全片
          </Button>
          {shotQueue && shotQueue.snapshot.pending.length + shotQueue.snapshot.running.length > 0 ? (
            <>
              <span className="text-[11px] tabular-nums text-ink-muted" data-shot-queue-count>
                队列 {shotQueue.snapshot.running.length} 进行 / {shotQueue.snapshot.pending.length} 排队{shotQueue.snapshot.failed.length ? ` / ${shotQueue.snapshot.failed.length} 失败` : ""}
              </span>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-0.5 px-1.5 text-[11px] text-ink-floor hover:text-ink" onClick={shotQueue.cancel}>
                <X className="size-3" />取消队列
              </Button>
            </>
          ) : null}
        </div>
      ) : null}

      {content.scenes.length === 0 ? (
        <div className="grid h-full place-items-center text-center text-xs text-ink-floor">先在「剧本」Tab 拆出场次，分镜将按场分组展示。</div>
      ) : activeScenes.length === 0 ? (
        <div className="grid h-full place-items-center text-center text-xs text-ink-floor">场次已就绪（{content.scenes.length} 场）。回到「剧本」Tab 点 AI 拆镜生成镜头。</div>
      ) : (
        activeScenes.map((scene) => (
          <section key={scene.id} className="mb-4" data-scene-group={scene.id}>
            {/* 场级工具条 */}
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[13px] font-black text-ink">{scene.heading}</span>
              <span className="text-[10px] text-ink-floor">{scene.shots.length} 镜</span>
              <div className="min-w-0 flex-1" />
              <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting} onClick={() => void quoteBatch(scene.shots.filter((sh) => !sh.firstFrameNodeId).map((sh) => ({ scene, shot: sh, kind: "image" as const })))}>
                <LoaderCircle className="size-3" />整场首帧
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px] text-ink-muted" disabled={!shotQueue || quoting} onClick={() => void quoteBatch(scene.shots.filter((sh) => sh.firstFrameNodeId).map((sh) => ({ scene, shot: sh, kind: "video" as const })))}>
                <Clapperboard className="size-3" />批量转视频
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-ink-muted" onClick={() => onAddShot(scene.id)}>+ 镜头</Button>
            </div>
            {scene.stale ? (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-amber-400/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                <TriangleAlert className="size-3" />本场正文已修改，镜头可能过期——回「剧本」Tab 重拆此场。
              </div>
            ) : null}
            <div className="space-y-2">
              {scene.shots.map((shot) => {
                const media = shotMedia(shot.id).filter((m) => m.kind === "image" && m.url);
                return (
                  <ShotCard
                    key={shot.id}
                    shot={shot}
                    scene={scene}
                    characterOptions={characterOptions}
                    compositionImages={compositionImages}
                    directorCaptures={directorCaptures}
                    candidateThumbs={media.map((m) => ({ nodeId: m.nodeId, url: m.url! }))}
                    pending={pending[shot.id]}
                    queueStatus={queueStatus(shot.id)}
                    onQueueRetry={shotQueue ? () => shotQueue.retry(shot.id) : undefined}
                    onPatch={(patch) => onPatchShot(scene.id, shot.id, patch)}
                    onGenerateFirstFrame={() => onGenerateFirstFrame(scene, shot)}
                    onGenerateVideo={() => onGenerateVideo(scene, shot)}
                    onReroll={() => onReroll(scene, shot)}
                    onLocalEdit={(instruction) => onLocalEdit(scene, shot, instruction)}
                    onSelectCandidate={(nodeId) => onSelectCandidate(shot.id, nodeId)}
                  />
                );
              })}
            </div>
          </section>
        ))
      )}

      <BatchQuoteDialog
        open={quotePlan != null}
        quoting={quoting}
        rows={quotePlan?.rows ?? []}
        onConfirm={() => { if (quotePlan?.tasks.length && shotQueue) shotQueue.enqueue(quotePlan.tasks); setQuotePlan(null); }}
        onCancel={() => setQuotePlan(null)}
      />
    </div>
  );
}
