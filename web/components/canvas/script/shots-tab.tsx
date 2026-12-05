"use client";

import { useEffect, useRef, useState } from "react";
import { Clapperboard, Film, ImagePlus, LayoutGrid, List, RefreshCw, Table2, Trash2, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import type { ImportedStoryboardShot } from "@/lib/zhiying/storyboard-import";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { ShotQueueControls, ShotQueueStatus, ShotQueueTask } from "@/components/create/hooks/use-shot-queue";
import { quoteShot } from "./use-script-generate";
import { ShotCard } from "./shot-card";
import { ShotsCompactList } from "./shots-compact-list";
import { ShotsPromptTable } from "./shots-prompt-table";
import { ShotsComposeButton } from "./shots-compose-button";
import { StoryboardImportButton, type StoryboardImportMode } from "./storyboard-import-dialog";
import { StoryboardExportMenu } from "./storyboard-export-menu";
import { ShotUndoBanner, useShotDeleteUndo } from "./shot-undo-banner";
import { BatchQuoteDialog, type QuoteRow } from "./batch-quote-dialog";
import { FIRST_FRAME_MOTION_HINT, isImageDrivenVideoMode, type ShotVideoMode } from "./shot-video-mode";
import type { CompositionImageOption, DirectorCaptureOption } from "./composition-slot";

/** 分镜 Tab：按场分组镜头卡片流 + 场级工具条；批量走积分确认（G6）→ 队列。 */
type BatchItem = { scene: SceneSection; shot: StoryboardShot; kind: "image" | "video" };

export function ShotsTab({
  content, scriptNodeId, projectId, shotQueue, characterOptions, compositionImages, directorCaptures, pending, shotMedia, onPatchShot, onAddShot,
  onGenerateFirstFrame, onGenerateVideo, onGenerateVoice, onSelectCandidate, onLocalEdit, onMakeVariant, previewPrompt, currentAssetIds, onDeleteShot, onClearSceneShots, onGenerateBlocking,
  composeStyleContext, onApplyPrompts, onModalLockChange, onImportShots, onRestoreContent,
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
  /** 站位图（构图稿）生成——天工 blocking 前置。 */
  onGenerateBlocking?: (scene: SceneSection, shot: StoryboardShot) => void;
  /** T2 视频生成：模式 + 参考视频节点（panel 解析资产后提交）。 */
  onGenerateVideo: (scene: SceneSection, shot: StoryboardShot, mode: ShotVideoMode, referenceVideoNodeId?: string) => void;
  /** G2 台词配音透传（panel 组装 spawn 输入）。 */
  onGenerateVoice?: (scene: SceneSection, shot: StoryboardShot) => void;
  onSelectCandidate: (shotId: string, nodeId: string) => void;
  /** 指令式局部修（sourceNodeId 缺省当前画面）。 */
  onLocalEdit: (scene: SceneSection, shot: StoryboardShot, instruction: string, sourceNodeId?: string) => void;
  /** T2 做同款：以候选为源、当前 prompt 再生成。 */
  onMakeVariant: (scene: SceneSection, shot: StoryboardShot, sourceNodeId: string) => void;
  /** G5 卡片高级区「即将发送」完整 prompt（panel spawnInputOf）。 */
  previewPrompt?: (scene: SceneSection, shot: StoryboardShot) => string;
  /** G6 当前将用的引用资产（卡片黄点比对）。 */
  currentAssetIds?: (scene: SceneSection, shot: StoryboardShot) => string[] | undefined;
  /** G14 删除镜头（panel 带 toast 撤销）。 */
  onDeleteShot: (sceneId: string, shotId: string) => void;
  /** G14 清空本场镜头（panel 带 toast 撤销）。 */
  onClearSceneShots: (sceneId: string) => void;
  /** G17 风格语境（buildStyleContext 产物，透传 compose-prompts 端点）。 */
  composeStyleContext?: string;
  /** G17 全量回写 promptOverride（panel 单次 emit）。 */
  onApplyPrompts: (updates: Array<{ sceneId: string; shotId: string; promptOverride: string }>) => void;
  /** T4 报价弹层开着时上报「模态锁定」（panel 据此禁 Tab 切换，与预审浮层共用）。 */
  onModalLockChange?: (locked: boolean) => void;
  /** 分镜保真导入回写（追加/替换）。 */
  onImportShots?: (shots: ImportedStoryboardShot[], mode: StoryboardImportMode) => void;
  /** 删镜一键撤销回写快照。 */
  onRestoreContent?: (next: ScriptNodeContentV2) => void;
}) {
  const [quotePlan, setQuotePlan] = useState<{ rows: QuoteRow[]; tasks: ShotQueueTask[] } | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [batchDraftVideo, setBatchDraftVideo] = useState(true);
  const [importOpen, setImportOpen] = useState(false);
  const undo = useShotDeleteUndo(content, onRestoreContent);
  const handleDeleteShot = (sceneId: string, shotId: string) => { undo.recordDelete(sceneId, shotId); onDeleteShot(sceneId, shotId); };
  const handleClearSceneShots = (sceneId: string) => { undo.recordClear(sceneId); onClearSceneShots(sceneId); };
  // 报价代际：取消/新报价后旧 Promise 的 setQuotePlan 丢弃（弹层不复活）
  const quoteSeqRef = useRef(0);
  const [clearOpen, setClearOpen] = useState<string | null>(null);
  // G9 视图切换：默认卡片，用户切换后记忆（与全屏偏好同 key 前缀）；LibTV1.5 加第三视图「提示词表」
  const [view, setView] = useState<"cards" | "list" | "prompts">(() => {
    const saved = typeof window !== "undefined" ? window.localStorage.getItem("zhiying.script.view") : null;
    return saved === "list" || saved === "prompts" ? saved : "cards";
  });
  const switchView = (next: "cards" | "list" | "prompts") => {
    setView(next);
    try { window.localStorage.setItem("zhiying.script.view", next); } catch { /* 私有模式等 */ }
  };
  /** 紧凑行点击 → 切回卡片并滚动定位镜头卡。 */
  const jumpToCard = (shotId: string) => {
    switchView("cards");
    requestAnimationFrame(() => document.querySelector(`[data-shot-card="${shotId}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  };

  /** G6 批量确认：并行 quoteShot 汇总 → Dialog → 确认才入队。代际 token：关闭/重开后旧结果丢弃。 */
  const quoteBatch = async (items: BatchItem[]) => {
    if (!shotQueue || !items.length || !projectId) return;
    const seq = ++quoteSeqRef.current;
    setQuoting(true);
    setQuotePlan({ rows: [], tasks: [] });
    try {
      const rows = await Promise.all(items.map(async ({ scene, shot, kind }) => {
        // 与实际发送同一优先级：自定义提示词 > 自动组装
        const prompt = shot.promptOverride ?? (kind === "image" ? shotToImagePrompt(shot, scene) : shotToVideoPrompt(shot, scene));
        try {
          const quote = await quoteShot(prompt, kind, projectId);
          return { number: shot.number, kind, credits: quote.estimatedCredits };
        } catch {
          return { number: shot.number, kind, unavailable: true }; // 无法报价：仍可入队，后端结算
        }
      }));
      if (seq !== quoteSeqRef.current) return; // 已取消/已被新报价取代
      setQuotePlan({
        rows,
        tasks: items.map(({ scene, shot, kind }) => ({ scriptNodeId, sceneId: scene.id, shotId: shot.id, kind })),
      });
    } finally {
      if (seq === quoteSeqRef.current) setQuoting(false);
    }
  };
  /** 关闭报价弹层并作废在途报价（取消/确认共用）。 */
  const closeQuote = () => { quoteSeqRef.current += 1; setQuotePlan(null); setQuoting(false); };

  // T4 模态锁定上报：报价/导入弹层开 → panel 禁 Tab（卸载复位）
  const quoteLocked = quotePlan != null || importOpen;
  useEffect(() => {
    onModalLockChange?.(quoteLocked);
    return () => onModalLockChange?.(false);
  }, [quoteLocked, onModalLockChange]);

  const queueStatus = (shotId: string): ShotQueueStatus | undefined => {
    if (!shotQueue) return undefined;
    const { pending, running, failed } = shotQueue.snapshot;
    if (running.includes(shotId)) return { phase: "running" };
    const index = pending.indexOf(shotId);
    if (index >= 0) return { phase: "queued", position: index + 1 };
    return failed.includes(shotId) ? { phase: "failed" } : undefined;
  };

  const activeScenes = content.scenes.filter((s) => s.shots.length > 0);

  /** 键盘流（StudioBinder/Boords）：↑↓/J/K 在镜头卡间移动焦点；焦点在卡内字段时 ↑↓ 归原生（光标），Esc 回卡片根。 */
  const cardsRootRef = useRef<HTMLDivElement>(null);
  const onCardsKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const items = Array.from(cardsRootRef.current?.querySelectorAll<HTMLElement>("[data-shot-card-item]") ?? []);
    const active = document.activeElement as HTMLElement | null;
    if (e.key === "Escape" && active && !items.includes(active)) {
      const card = active.closest("[data-shot-card-item]") as HTMLElement | null;
      if (card) { card.focus(); e.preventDefault(); }
      return;
    }
    const delta = e.key === "ArrowDown" || e.key === "k" || e.key === "K" ? 1
      : e.key === "ArrowUp" || e.key === "j" || e.key === "J" ? -1 : 0;
    if (!delta || !active || !items.includes(active)) return;
    e.preventDefault();
    const next = items[Math.min(items.length - 1, Math.max(0, items.indexOf(active) + delta))];
    next.focus();
    next.scrollIntoView({ block: "nearest" });
  };

  // 首帧 dangling（节点已删/边已断）视为无首帧：一键全片按 image 重新生成
  const frameAlive = (shot: StoryboardShot) => shot.firstFrameNodeId != null && shotMedia(shot.id).some((m) => m.nodeId === shot.firstFrameNodeId);
  const wholeFilmItems: BatchItem[] = activeScenes.flatMap((scene) => scene.shots.map((shot) =>
    ({ scene, shot, kind: frameAlive(shot) ? ("video" as const) : ("image" as const) })));
  const readyVideoItems: BatchItem[] = activeScenes.flatMap((scene) => scene.shots.filter(frameAlive).map((shot) => ({ scene, shot, kind: "video" as const })));
  /** 资产实体化改动传播：引用资产已变（lastGenAssetIds ≠ 当前解析）→ 一键重生成（LTX Elements 语义）。 */
  const staleRefShots = currentAssetIds
    ? activeScenes.flatMap((scene) => scene.shots.filter((shot) => {
        if (!shot.firstFrameNodeId || !shot.lastGenAssetIds?.length) return false;
        const current = currentAssetIds(scene, shot);
        return current != null && current.length > 0 && [...shot.lastGenAssetIds].sort().join() !== [...current].sort().join();
      }).map((shot) => ({ scene, shot, kind: "image" as const })))
    : [];

  return (
    <div ref={cardsRootRef} onKeyDown={onCardsKeyDown} className="min-h-0 flex-1 overflow-y-auto p-3" data-shots-tab data-shots-view={view}>
      <ShotUndoBanner record={undo.latest} stackDepth={undo.depth} onUndo={undo.undo} onDismiss={undo.dismiss} className="sticky top-0 z-20 mb-2" />
      {/* 队列进行条 + 一键全片 + 视图切换 */}
      {activeScenes.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-line-soft bg-surface-node/50 px-2.5 py-1.5" data-shot-queue-bar>
          <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting || wholeFilmItems.length === 0} onClick={() => void quoteBatch(wholeFilmItems)}>
            <Film className="size-3" />一键全片
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting || readyVideoItems.length === 0} data-batch-i2v-btn onClick={() => void quoteBatch(readyVideoItems)}>
            <Clapperboard className="size-3" />批量图生视频{readyVideoItems.length > 0 ? ` (${readyVideoItems.length})` : ""}
          </Button>
          <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting || staleRefShots.length === 0} data-stale-regen onClick={() => void quoteBatch(staleRefShots)}>
            <RefreshCw className="size-3" />重生成过期{staleRefShots.length > 0 ? ` (${staleRefShots.length})` : ""}
          </Button>
          <ShotsComposeButton projectId={projectId} scenes={activeScenes} styleContext={composeStyleContext} onApply={onApplyPrompts} />
          {onImportShots ? <StoryboardImportButton existingShotCount={wholeFilmItems.length} onImport={onImportShots} onOpenChange={setImportOpen} /> : null}
          <StoryboardExportMenu content={content} />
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
          <div className="min-w-0 flex-1" />
          <div className="flex shrink-0 rounded-lg bg-surface-hover/50 p-0.5" role="group" aria-label="分镜视图" title="↑↓ 切换镜头">
            {([["cards", LayoutGrid, "卡片视图"], ["list", List, "紧凑列表"], ["prompts", Table2, "提示词表"]] as const).map(([key, Icon, label]) => (
              <button key={key} type="button" aria-label={label} aria-pressed={view === key}
                className={`grid size-6 place-items-center rounded-md transition ${view === key ? "bg-surface-card text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
                onClick={() => switchView(key)} data-shots-view-toggle={key}>
                <Icon className="size-3.5" />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {content.scenes.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-xs text-ink-floor">
          <span>先在「剧本」Tab 拆出场次，或直接保真导入已有分镜表。</span>
          {onImportShots ? <StoryboardImportButton existingShotCount={0} onImport={onImportShots} onOpenChange={setImportOpen} variant="default" /> : null}
        </div>
      ) : activeScenes.length === 0 ? (
        <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-xs text-ink-floor">
          <span>场次已就绪（{content.scenes.length} 场）。回到「剧本」Tab 点 AI 拆镜，或直接导入分镜。</span>
          {onImportShots ? <StoryboardImportButton existingShotCount={0} onImport={onImportShots} onOpenChange={setImportOpen} variant="default" /> : null}
        </div>
      ) : view === "prompts" ? (
        <ShotsPromptTable content={content} scriptNodeId={scriptNodeId} shotMedia={shotMedia} />
      ) : view === "list" ? (
        <ShotsCompactList
          scenes={activeScenes}
          pending={pending}
          shotMedia={shotMedia}
          queueStatus={queueStatus}
          currentAssetIds={currentAssetIds}
          onJump={jumpToCard}
          onGenerateFirstFrame={onGenerateFirstFrame}
          onGenerateBlocking={onGenerateBlocking}
          onGenerateVoice={onGenerateVoice}
          onDeleteShot={handleDeleteShot}
        />
      ) : (
        activeScenes.map((scene) => (
          <section key={scene.id} className="mb-4" data-scene-group={scene.id}>
            {/* 场级工具条 */}
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs font-black text-ink">{scene.heading}</span>
              <span className="text-[11px] text-ink-floor">{scene.shots.length} 镜</span>
              <div className="min-w-0 flex-1" />
              <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={!shotQueue || quoting} onClick={() => void quoteBatch(scene.shots.filter((sh) => !frameAlive(sh)).map((sh) => ({ scene, shot: sh, kind: "image" as const })))}>
                <ImagePlus className="size-3" />整场生成画面
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px] text-ink-muted" disabled={!shotQueue || quoting} onClick={() => void quoteBatch(scene.shots.filter(frameAlive).map((sh) => ({ scene, shot: sh, kind: "video" as const })))}>
                <Clapperboard className="size-3" />批量转视频
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-ink-muted" onClick={() => onAddShot(scene.id)}>+ 镜头</Button>
              {/* G14 清空本场镜头：Popover 二次确认，删除可撤销 */}
              <Popover open={clearOpen === scene.id} onOpenChange={(next) => setClearOpen(next ? scene.id : null)}>
                <PopoverTrigger render={<Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px] text-ink-floor hover:text-accent-danger" />}>
                  <Trash2 className="size-3" />清空
                </PopoverTrigger>
                <PopoverContent align="end" className="w-56 p-2">
                  <p className="text-[11px] leading-4 text-ink-muted">清空本场 {scene.shots.length} 个镜头？删除后 8 秒内可在提示条撤销。</p>
                  <div className="mt-1.5 flex justify-end gap-1.5">
                    <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-ink-muted" onClick={() => setClearOpen(null)}>取消</Button>
                    <Button type="button" size="sm" className="h-6 px-2 text-[11px]" onClick={() => { handleClearSceneShots(scene.id); setClearOpen(null); }}>清空本场</Button>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
            {scene.stale ? (
              <div className="mb-2 flex items-center gap-1.5 rounded-lg border border-accent-warning/25 bg-accent-warning/10 px-2.5 py-1.5 text-[11px] text-accent-warning">
                <TriangleAlert className="size-3" />本场正文已修改，镜头可能过期——回「剧本」Tab 重拆此场。
              </div>
            ) : null}
            <div className="space-y-2">
              {scene.shots.map((shot) => {
                const media = shotMedia(shot.id).filter((m) => m.kind === "image" && m.url);
                const videos = shotMedia(shot.id).filter((m) => m.kind === "video" && m.url);
                return (
                  // 键盘流卡根：tabIndex=-1 可编程聚焦（ShotCard 本体不动），↑↓ 在此移动
                  <div key={shot.id} tabIndex={-1} data-shot-card-item className="rounded-xl focus-visible:ring-1 focus-visible:ring-accent-info/70">
                    <ShotCard
                      shot={shot}
                      scene={scene}
                      aspectRatio={content.aspectRatio}
                      projectId={projectId}
                      polishStyleContext={composeStyleContext}
                      characterOptions={characterOptions}
                      compositionImages={compositionImages}
                      directorCaptures={directorCaptures}
                      candidateThumbs={media.map((m) => ({ nodeId: m.nodeId, url: m.url! }))}
                      videoCandidates={videos.map((m) => ({ nodeId: m.nodeId, url: m.url! }))}
                      pending={pending[shot.id]}
                      queueStatus={queueStatus(shot.id)}
                      onQueueRetry={shotQueue ? () => shotQueue.retry(shot.id) : undefined}
                      onPatch={(patch) => onPatchShot(scene.id, shot.id, patch)}
                      onGenerateFirstFrame={() => onGenerateFirstFrame(scene, shot)}
                      onGenerateBlocking={onGenerateBlocking ? () => onGenerateBlocking(scene, shot) : undefined}
                      onGenerateVideo={(mode, referenceVideoNodeId) => {
                        // Runway Gen-4：首帧类（I2V）提交后引导提示词侧重运动；已自定义提示词则不打扰
                        if (isImageDrivenVideoMode(mode) && !shot.promptOverride?.trim()) toast.add({ title: FIRST_FRAME_MOTION_HINT });
                        onGenerateVideo(scene, shot, mode, referenceVideoNodeId);
                      }}
                      onGenerateVoice={onGenerateVoice ? () => onGenerateVoice(scene, shot) : undefined}
                      onLocalEdit={(instruction, sourceNodeId) => onLocalEdit(scene, shot, instruction, sourceNodeId)}
                      onSelectCandidate={(nodeId) => onSelectCandidate(shot.id, nodeId)}
                      onMakeVariant={(nodeId) => onMakeVariant(scene, shot, nodeId)}
                      previewPrompt={previewPrompt ? previewPrompt(scene, shot) : undefined}
                      currentAssetIds={currentAssetIds ? currentAssetIds(scene, shot) : undefined}
                      onDelete={() => handleDeleteShot(scene.id, shot.id)}
                      />
                  </div>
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
        draftVideoMode={batchDraftVideo}
        onDraftVideoModeChange={setBatchDraftVideo}
        onConfirm={() => { if (quotePlan?.tasks.length && shotQueue) shotQueue.enqueue(quotePlan.tasks.map((t) => (t.kind === "video" && batchDraftVideo ? { ...t, draft: true } : t))); closeQuote(); }}
        onCancel={closeQuote}
      />
    </div>
  );
}
