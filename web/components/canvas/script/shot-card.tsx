"use client";

import { useState } from "react";
import { AudioLines, ChevronLeft, ChevronRight, ImagePlus, Maximize2, MoreHorizontal, RefreshCw, TriangleAlert, Wand2, X, Grid2x2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  CAMERA_MOVE_GLYPHS, CAMERA_MOVE_LABELS, CAMERA_MOVE_PRESETS, SHOT_SIZE_LABELS, shotToImagePrompt,
} from "@/lib/zhiying/script-storyboard";
import type { CameraMove, SceneSection, ShotSize, StoryboardShot } from "@/lib/zhiying/workflow-types";
import type { ShotQueueStatus } from "@/components/create/hooks/use-shot-queue";
import type { CompositionImageOption, DirectorCaptureOption } from "./composition-slot";
import { ShotAdvancedBlock } from "./shot-advanced-block";
import { ShotCandidateStrip } from "./shot-candidate-strip";
import { DeliveryImage } from "@/components/canvas/asset-delivery-media";
import { ShotRefsBlock } from "./shot-refs-block";
import { ShotVideoMenu } from "./shot-video-menu";
import type { ShotVideoMode } from "./shot-video-mode";

/**
 * T1 三级分层（Boords Frame/Panel 模式）：
 * 面上只留画面框（画幅动态）+ 镜号 + 景别/运镜 chips（含运镜箭头图形语言）
 * + 台词行（有台词 violet 高亮 + 角色名前缀）+ 时长；
 * 焦距/机位/SFX/光线/表演/衔接/提示词收进「高级」折叠区（两列网格）。
 * 动作：生成画面（无画面=生成、有画面=重新生成）/ 视频（五模式菜单）/ 配音。
 */

export function ShotCard({
  shot,  scene,
  aspectRatio,  projectId,
  polishStyleContext,  characterOptions,
  compositionImages,  directorCaptures,
  candidateThumbs,  videoCandidates,
  pending,  queueStatus,
  onQueueRetry,  onPatch,
  onGenerateFirstFrame,  onGenerateBlocking,
  onGenerateVideo,  onGenerateVoice,
  onLocalEdit,  onSelectCandidate,
  onMakeVariant,  previewPrompt,
  currentAssetIds,
}: {
  shot: StoryboardShot;  scene: SceneSection | undefined;
  /** AI 润色入参（透传提示词块）。 */
  projectId?: string;
  polishStyleContext?: string;
  /** 画幅（content.aspectRatio，画面框 aspect-ratio 动态）。 */
  aspectRatio?: string;
  /** 画布 character/image 节点（角色 chips 选择器数据源）。 */
  characterOptions: { id: string; label: string; previewUrl?: string }[];
  /** 构图参考候选：画布图片节点 + 各导演台截图。 */
  compositionImages: CompositionImageOption[];
  directorCaptures: DirectorCaptureOption[];
  /** 候选缩略条数据：result 边指向的画布媒体节点 [{nodeId, url}]。 */
  candidateThumbs: { nodeId: string; url: string }[];
  /** 本镜视频候选（参考视频模式的 motion 参考）。 */
  videoCandidates: { nodeId: string; url?: string }[];
  pending: "image" | "video" | undefined;
  /** 批量队列态（排队位次/进行中/失败重试）。 */
  queueStatus?: ShotQueueStatus;
  onQueueRetry?: () => void;
  onPatch: (patch: Partial<StoryboardShot>) => void;
  onGenerateFirstFrame: () => void;
  /** 天工式站位图（P-backlog）：构图稿先行——产物为普通 image 候选，选为首帧即成强约束。 */
  onGenerateBlocking?: () => void;
  /** 视频生成（模式 + 参考视频节点）。 */
  onGenerateVideo: (mode: ShotVideoMode, referenceVideoNodeId?: string) => void;
  /** 台词配音（G2）：dialogue 非空才可用；有 audioNodeId 可重新生成。 */
  onGenerateVoice?: () => void;
  /** 指令式局部修（sourceNodeId 缺省当前画面）。 */
  onLocalEdit: (instruction: string, sourceNodeId?: string) => void;
  onSelectCandidate: (nodeId: string) => void;
  /** 做同款：以候选为源、当前 prompt 再生成。 */
  onMakeVariant: (nodeId: string) => void;
  /** 即将发送的完整 prompt（panel buildShotSpawnInput image 形态；缺省本地近似组装）。 */
  previewPrompt?: string;
  /** 当前将用的源资产列表（G6：与 shot.lastGenAssetIds 对比标「引用已变」）。 */
  currentAssetIds?: string[];
}) {
  const [advanced, setAdvanced] = useState(false);
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editText, setEditText] = useState("");
  const [editSource, setEditSource] = useState<string | undefined>(undefined);
  const busy = pending != null || queueStatus?.phase === "queued" || queueStatus?.phase === "running";
  // 画面 dangling：firstFrameNodeId 指向的节点已不存在（无缩略可回查）——失效槽 + 清除，视频/局部修禁用
  const frameDangling = shot.firstFrameNodeId != null && !candidateThumbs.some((t) => t.nodeId === shot.firstFrameNodeId);
  const hasFrame = shot.firstFrameNodeId != null && !frameDangling;
  // G6：已生成画面且当前引用资产 ≠ 上次生成快照 → 建议重生成
  const staleRef = shot.firstFrameNodeId != null && shot.lastGenAssetIds?.length != null && currentAssetIds != null
    && [...shot.lastGenAssetIds].sort().join() !== [...currentAssetIds].sort().join();
  // T1 台词行：有台词高亮；说话人从首个 @角色引用 推断
  const hasDialogue = Boolean(shot.dialogue.trim());
  const speaker = characterOptions.find((o) => shot.characterRefs.includes(o.id))?.label;
  const hasAnyRefs = shot.characterRefs.length > 0 || (shot.compositionRefNodeIds?.length ?? 0) > 0
    || Boolean(scene?.locationRefAsReference && scene.locationRef);
  const ratioCss = (aspectRatio ?? "16:9").replace(":", " / ");

  return (
    <article className={`rounded-xl border bg-surface-node/60 p-2.5 transition-colors ${busy ? "border-accent-info/40" : "border-line-soft hover:border-line"}`} data-shot-card={shot.id}>
      {/* 行 1：镜号 + 景别/运镜 chips + 队列态 + 时长 */}
      <div className="mb-1.5 flex items-center gap-1.5">
        <span className="flex shrink-0 items-center gap-1" aria-label={`镜头 ${shot.number}`}>
          <span className="grid size-6 place-items-center rounded-md bg-surface-hover text-[11px] font-black tabular-nums text-ink">#{shot.number}</span>
          {staleRef ? <span className="size-2 shrink-0 rounded-full bg-accent-warning" title="引用资产已变化，建议重新生成" data-shot-ref-stale /> : null}
        </span>
        <ShotSelector
          shotSize={shot.shotSize} cameraMove={shot.cameraMove}
          onChange={(size, move) => onPatch({ shotSize: size, cameraMove: move })}
          onPreset={(preset) => onPatch({
            cameraMove: preset.move as CameraMove,
            performance: [shot.performance, preset.promptFragment].filter(Boolean).join("；") || undefined,
          })}
        />
        {queueStatus ? (
          queueStatus.phase === "failed" ? (
            <button type="button" className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-400/30 bg-red-400/10 px-2 py-0.5 text-[10px] font-bold text-red-300 hover:bg-red-400/20" onClick={onQueueRetry} data-shot-queue="failed">
              失败·重试
            </button>
          ) : (
            <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${queueStatus.phase === "running" ? "bg-accent-info/10 text-accent-info" : "bg-surface-hover text-ink-muted"}`} data-shot-queue={queueStatus.phase}>
              {queueStatus.phase === "running"
                ? <><span className="size-2.5 animate-spin rounded-full border-2 border-line border-t-accent-info" />生成中</>
                : <>排队 #{queueStatus.position}</>}
            </span>
          )
        ) : null}
        <div className="min-w-0 flex-1" />
        <label className="flex shrink-0 items-center gap-1 text-[11px] text-ink-muted">
          <input
            type="number" min={1} max={60} value={shot.durationSeconds}
            onChange={(e) => onPatch({ durationSeconds: Math.max(1, Math.min(60, Number(e.target.value) || 5)) })}
            className="w-11 rounded bg-surface-input px-1 py-0.5 text-right tabular-nums text-ink outline-none ring-line-strong focus:ring-1"
            aria-label="时长（秒）"
          />s
        </label>
      </div>

      <div className="flex gap-2.5">
        {/* 画面框（画幅动态：16:9 更矮、9:16 更高） */}
        <div className="w-[72px] shrink-0">
          {busy ? (
            <div className="grid w-full place-items-center rounded-lg bg-surface-deep" style={{ aspectRatio: ratioCss }} data-shot-frame-loading>
              <span className="size-5 animate-spin rounded-full border-2 border-line border-t-ink-soft" />
            </div>
          ) : frameDangling ? (
            <div className="relative grid w-full place-items-center gap-1 rounded-lg border border-dashed border-accent-danger/40 bg-surface-deep px-1 py-1 text-center" style={{ aspectRatio: ratioCss }} data-shot-frame-dangling>
              <TriangleAlert className="size-4 text-accent-danger/80" />
              <span className="text-[10px] leading-3 text-accent-danger">引用已失效</span>
              <button type="button" className="text-[10px] text-ink-floor hover:text-ink" onClick={onGenerateFirstFrame}>重新生成</button>
              <button type="button" className="absolute right-0.5 top-0.5 grid size-6 place-items-center rounded bg-surface-node text-ink-floor ring-1 ring-line-strong hover:text-ink" onClick={() => onPatch({ firstFrameNodeId: undefined })} aria-label="清除失效的画面引用">
                <X className="size-2.5" />
              </button>
            </div>
          ) : shot.firstFrameNodeId ? (
            <button type="button" className="group relative w-full overflow-hidden rounded-lg bg-surface-deep" style={{ aspectRatio: ratioCss }} onClick={() => setPreviewIdx(Math.max(0, candidateThumbs.findIndex((t) => t.nodeId === shot.firstFrameNodeId)))} title="点击放大预览" data-shot-frame-preview>
              <DeliveryImage src={candidateThumbs.find((t) => t.nodeId === shot.firstFrameNodeId)?.url ?? ""} projectId={projectId} alt={`镜头 ${shot.number} 画面`} className="size-full object-cover" />
              <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity group-hover:opacity-100">
                <Maximize2 className="size-4 text-white" />
              </span>
            </button>
          ) : (
            <button type="button" className="grid w-full place-items-center gap-1 rounded-lg border border-dashed border-line-strong bg-surface-deep text-ink-floor transition hover:border-accent-info/50 hover:text-accent-info" style={{ aspectRatio: ratioCss }} onClick={onGenerateFirstFrame} title="生成画面">
              <ImagePlus className="size-4" />
              <span className="text-[10px]">画面</span>
            </button>
          )}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          {/* 画面描述 */}
          <textarea
            value={shot.visual}
            onChange={(e) => onPatch({ visual: e.target.value })}
            className="min-h-11 w-full resize-y rounded-lg bg-surface-input px-2 py-1.5 text-[12px] leading-5 text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1"
            placeholder="画面描述（景别构图、动作、氛围…）"
            aria-label={`镜头 ${shot.number} 画面`}
          />
          {/* 参考聚合区（角色/构图，@ 形态） */}
          <ShotRefsBlock
            shot={shot}
            scene={scene}
            characterOptions={characterOptions}
            compositionImages={compositionImages}
            directorCaptures={directorCaptures}
            onPatch={onPatch}
          />
          {/* 台词行（有台词 violet 高亮 + 说话人前缀；SFX 收进高级区） */}
          <div className={`flex items-center gap-1 rounded px-1.5 ${hasDialogue ? "bg-violet-400/10 ring-1 ring-violet-400/25" : ""}`}>
            {hasDialogue && speaker ? <span className="shrink-0 text-[11px] font-bold text-violet-300">{speaker}：</span> : null}
            <input
              value={shot.dialogue}
              onChange={(e) => onPatch({ dialogue: e.target.value })}
              className={`min-w-0 flex-1 rounded bg-transparent py-1 text-[11px] outline-none ring-transparent placeholder:text-ink-floor focus:ring-0 ${hasDialogue ? "text-ink font-medium" : "px-0 text-ink-muted hover:bg-surface-hover/40 focus:bg-surface-hover/60"}`}
              placeholder="台词（可空）"
              aria-label="台词"
            />
          </div>
        </div>
      </div>

      {/* 候选缩略条（动作菜单化） */}
      <ShotCandidateStrip
        shotNumber={shot.number}
        thumbs={candidateThumbs}
        selectedNodeId={shot.firstFrameNodeId}
        onSelect={onSelectCandidate}
        onMakeVariant={onMakeVariant}
        onRequestEdit={(nodeId) => { setEditSource(nodeId); setEditText(""); setEditOpen(true); }}
      />

      {/* 动作行：生成画面（合并旧「首帧」「重roll」）+ 视频（五模式）+ 配音 + 指令式局部修 + 高级 */}
      <div className="mt-1.5 flex items-center gap-1">
        <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy} onClick={onGenerateFirstFrame} title={hasFrame ? "重新生成画面" : "生成画面"} data-shot-generate-image={hasFrame ? "regen" : "new"}>
          {hasFrame ? <RefreshCw className="size-3" /> : <ImagePlus className="size-3" />}{hasFrame ? "重新生成" : "生成画面"}
        </Button>
        {onGenerateBlocking ? (
          <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy} onClick={onGenerateBlocking} title="先生成站位/构图稿（治角色漂移），满意后选为首帧再转视频" data-shot-blocking>
            <Grid2x2 className="size-3" />站位图
          </Button>
        ) : null}
        <ShotVideoMenu
          busy={busy}
          hasFrame={hasFrame}
          matchCut={shot.continuityFromPrev === "match-cut"}
          hasRefs={hasAnyRefs}
          videoCandidates={videoCandidates}
          onPick={onGenerateVideo}
        />
        {onGenerateVoice ? (
          <Button type="button" variant="outline" size="sm" className={`h-6 gap-1 border-line px-2 text-[11px] hover:bg-surface-hover hover:text-ink ${shot.audioNodeId ? "text-accent-success" : "text-ink-muted"}`} disabled={busy || !shot.dialogue.trim()} onClick={onGenerateVoice} title={shot.dialogue.trim() ? (shot.audioNodeId ? "已配音，点击重新生成" : "用台词生成配音") : "先填写台词"} data-shot-voice={shot.audioNodeId ? "done" : "idle"}>
            <AudioLines className={`size-3 ${shot.audioNodeId ? "" : "opacity-60"}`} />{shot.audioNodeId ? "已配音" : "配音"}
          </Button>
        ) : null}
        <Popover open={editOpen} onOpenChange={setEditOpen}>
          <PopoverTrigger render={(
            <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" disabled={busy || !hasFrame} aria-label="指令式局部修改" />
          )}>
            <Wand2 className="size-3" />局部修
          </PopoverTrigger>
          <PopoverContent align="start" className="w-64 p-2">
            <p className="mb-1.5 text-[11px] font-bold text-ink">指令式修改（保留源图，只改所述部分）</p>
            <textarea value={editText} onChange={(e) => setEditText(e.target.value)} className="h-16 w-full resize-none rounded bg-surface-input px-2 py-1.5 text-[12px] text-ink outline-none ring-line-strong placeholder:text-ink-floor focus:ring-1" placeholder="如：背景换成暖灰色，人物不变" />
            <div className="mt-1.5 flex justify-end">
              <Button type="button" size="sm" className="h-6 px-2 text-[11px]" disabled={!editText.trim()} onClick={() => { onLocalEdit(editText.trim(), editSource); setEditText(""); setEditSource(undefined); setEditOpen(false); }}>执行</Button>
            </div>
          </PopoverContent>
        </Popover>
        <div className="min-w-0 flex-1" />
        <Button type="button" variant="ghost" size="icon-sm" aria-label="高级选项" aria-expanded={advanced} onClick={() => setAdvanced((v) => !v)}>
          <MoreHorizontal className="size-3.5" />
        </Button>
      </div>

      {/* 展开区：高级（焦距/机位/SFX/光线/表演/衔接/提示词，两列网格紧凑化） */}
      {advanced ? (
        <ShotAdvancedBlock
          projectId={projectId}
          sceneHeading={scene?.heading}
          styleContext={polishStyleContext}
          shot={shot}
          previewPrompt={previewPrompt ?? shotToImagePrompt(shot, scene, { compositionRef: shot.compositionRefNodeIds?.length ? true : shot.compositionRefNodeId })}
          onPatch={onPatch}
        />
      ) : null}

      {/* S4 大图预览：帧点击只查看（浏览≠消费，视频走动作行菜单），左右切候选 */}
      {previewIdx != null && candidateThumbs[previewIdx] ? (
        <Dialog open onOpenChange={(open) => { if (!open) setPreviewIdx(null); }}>
          <DialogContent showCloseButton className="max-h-[92vh] w-auto max-w-[92vw] border-0 bg-transparent p-0 shadow-none sm:max-w-[92vw]">
            <DialogTitle className="sr-only">镜头 {shot.number} 画面预览</DialogTitle>
            <div className="relative">
              <DeliveryImage src={candidateThumbs[previewIdx].url} projectId={projectId} alt={`镜头 ${shot.number} 候选 ${previewIdx + 1}`} className="max-h-[92vh] max-w-[92vw] rounded-lg object-contain" />
              {candidateThumbs.length > 1 ? (<>
                <button type="button" aria-label="上一张候选" className="absolute left-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80" data-shot-preview-prev onClick={() => setPreviewIdx((i) => ((i ?? 0) - 1 + candidateThumbs.length) % candidateThumbs.length)}><ChevronLeft className="size-4" /></button>
                <button type="button" aria-label="下一张候选" className="absolute right-2 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80" data-shot-preview-next onClick={() => setPreviewIdx((i) => ((i ?? 0) + 1) % candidateThumbs.length)}><ChevronRight className="size-4" /></button>
              </>) : null}
            </div>
          </DialogContent>
        </Dialog>
      ) : null}
    </article>
  );
}

/** 景别×运镜 组合 chips（一个 Popover 编辑；运镜带图形语言箭头）。 */
function ShotSelector({ shotSize, cameraMove, onChange, onPreset }: {
  shotSize: ShotSize; cameraMove: CameraMove;
  onChange: (size: ShotSize, move: CameraMove) => void;
  onPreset: (preset: (typeof CAMERA_MOVE_PRESETS)[number]) => void;
}) {
  const [open, setOpen] = useState(false);
  const Cell = ({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) => <button type="button" className={`rounded px-1.5 py-1 text-[11px] transition ${active ? "bg-primary text-primary-foreground font-bold" : "text-ink-soft hover:bg-surface-hover"}`} onClick={onClick}>{children}</button>;
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={(
        <button type="button" className="flex shrink-0 items-center gap-1" aria-label="景别运镜" />
      )}>
        <span className="rounded-full border border-line-strong bg-surface-hover/50 px-2 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover">
          {SHOT_SIZE_LABELS[shotSize]}
        </span>
        <span className="flex items-center gap-0.5 rounded-full border border-line-strong bg-surface-hover/50 px-2 py-0.5 text-[11px] text-ink-soft hover:bg-surface-hover">
          <span className="text-[10px] leading-none text-accent-info" data-shot-move-glyph>{CAMERA_MOVE_GLYPHS[cameraMove] ?? "·"}</span>
          {CAMERA_MOVE_LABELS[cameraMove]}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-2">
        <div className="grid grid-cols-2 gap-3">
          {([["景别", SHOT_SIZE_LABELS, shotSize], ["运镜", CAMERA_MOVE_LABELS, cameraMove]] as const).map(([title, labels, current]) => (
            <div key={title} className="flex flex-col gap-0.5">
              <span className="mb-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-floor">{title}</span>
              {Object.entries(labels).map(([value, label]) => (
                <Cell key={value} active={current === value} onClick={() => onChange(
                  (title === "景别" ? value : shotSize) as ShotSize,
                  (title === "运镜" ? value : cameraMove) as CameraMove,
                )}>{label}</Cell>
              ))}
            </div>
          ))}
        </div>
        <div className="mt-2 border-t border-line-soft pt-1.5">
          <span className="mb-0.5 block text-[10px] font-bold uppercase tracking-wider text-ink-floor">电影感运镜预设（点选 = 运镜 + 运动描述）</span>
          <div className="grid grid-cols-3 gap-0.5">
            {CAMERA_MOVE_PRESETS.map((preset) => (
              <button key={preset.id} type="button" className="rounded px-1.5 py-1 text-left text-[11px] text-ink-soft transition hover:bg-surface-hover" onClick={() => onPreset(preset)} title={preset.promptFragment}>
                {preset.label}<span className="ml-1 text-[9px] text-ink-floor">{"●".repeat(preset.intensity)}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="mt-1 text-[10px] text-ink-floor">机位/焦距在「高级」区设置。</p>
      </PopoverContent>
    </Popover>
  );
}
