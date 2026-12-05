"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { BookOpen, Clapperboard, FileText, Film, Maximize2, Minimize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  newShotId, readScriptContent, renumberShots, scriptProgress,
} from "@/lib/zhiying/script-storyboard";
import { docMarkdownOf, type ScriptAgentBridge } from "@/lib/zhiying/script-doc";
import { applyImportedStoryboard } from "@/lib/zhiying/storyboard-import";
import type { CharacterVoiceBinding, SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { ShotQueueControls } from "@/components/create/hooks/use-shot-queue";
import { ScreenplayTab } from "./screenplay-tab";
import { ScriptDocEditor } from "./script-doc-editor";
import { useScriptBreakdown } from "./use-script-breakdown";
import { ScriptReviewOverlay } from "./script-review-overlay";
import { ShotsTab } from "./shots-tab";
import { FilmTab, type FilmShotRow } from "./film-tab";
import { buildFilmRows, characterVoiceBindingOfNode } from "./film-tab-rows";
import { useFilmReorders } from "./film-reorders";
import type { DirectorCaptureOption } from "./composition-slot";
import { StyleRefSlot, type ReferenceOption } from "./style-ref-slot";
import { ScriptProgressBar } from "./script-progress-bar";
import { AssetsPrepareView, resolveGuideRefs } from "./assets-prepare-view";
import { buildBatchVoiceCharacters, persistCharacterVoiceBindings } from "./batch-character-voice-utils";
import { ScriptPanelExtrasContext, buildAtMentionCandidates, buildCharacterOptions, buildCompositionImages, type VideoNodeOption } from "./script-panel-extras";
import { AspectRatioPicker } from "./aspect-ratio-picker";
import { emitWithUndo } from "./script-undo";
import { buildShotSpawnInput, quoteShot, useScriptGenerate } from "./use-script-generate";
import { resolveVideoModeAssets, type ShotVideoMode } from "./shot-video-mode";
import { shotToImagePrompt, shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import { buildStyleContext } from "@/lib/zhiying/script-compose-prompts";
import { toast } from "@/components/ui/toast";

/**
 * 分镜脚本抽屉面板（四 Tab）：
 * - 设定：TipTap 剧本文档编辑 + 段选改写 + Agent 就地确认卡（LibTV 剧本链）
 * - 剧本：场块编辑 + AI 拆镜（预审后落场）
 * - 分镜：按场分组镜头卡片流 + 批量生成 + 进度总览
 * - 成片：摊平镜序 + 转场
 * 生成产物 spawn 画布媒体节点 + result 边回挂（onSpawnMedia 回调）。
 */

type PanelProps = {
  node: WorkflowNode;
  projectId?: string;
  /** 分镜批量队列（workspace 层挂载，关抽屉继续）。 */
  shotQueue?: ShotQueueControls;
  /** 世界书风格句（G8：style+tone，注入 prompt 风格段与拆镜上下文）。 */
  worldbookStyle?: string;
  onContentChange: (content: unknown) => void;
  /** 生成提交：spawn 画布节点 + 边 + 轮询接管（drawer 层接线）。 */
  onSpawnMedia: (input: {
    kind: "image" | "video" | "audio";
    prompt: string;
    sourceAssetIds?: string[];
    /** 场景参考资产（角色之后、构图之前并入 sourceAssetIds）。 */
    sceneRefAssetId?: string;
    /** 构图参考资产（并入 sourceAssetIds 之后，独立透传给后端 DTO）。 */
    compositionRefAssetIds?: string[];
    firstFrameAssetId?: string;
    /** 首尾帧模式的尾帧资产。 */
    lastFrameAssetId?: string;
    /** 多图参考模式的参考资产集合。 */
    referenceAssetIds?: string[];
    /** 参考视频模式的 motion 资产。 */
    motionAssetId?: string;
    generationType?: string;
    clientRequestId: string;
    /** 镜号（spawn 节点标题「镜头 #N」；缺省回落 uuid 后缀）。 */
    number?: number;
    shotId: string;
    sceneId: string;
    /** 角色音色绑定（audio：parameters.audio.voice / referenceAssetId）。 */
    voice?: string;
    voiceReferenceAssetId?: string;
  }) => Promise<string | null>;
  /** result 边回查：shotId → 画布媒体节点候选 [{nodeId, url, kind, status}]。 */
  shotMedia: (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];
  /** 画布 character/image 节点（角色 chips 数据源）。 */
  characterNodes: WorkflowNode[];
  /** 各导演台节点截图（构图参考候选，config.referenceFrames 与 preview.assets 对位）。 */
  directorCaptures: DirectorCaptureOption[];
  /** 风格/地点引用候选（画布 image/scene 节点）。 */
  referenceOptions: ReferenceOption[];
  /** 画布节点 → 首个 assetId（生成源图）。 */
  assetIdOfNode: (nodeId: string) => string | undefined;
  /** 画布 audio 节点（成片 Tab BGM 候选；assetId 缺失不可选）。 */
  audioNodes?: { nodeId: string; label: string; assetId?: string }[];
  /** 画布视频节点（参考视频模式全量候选；drawer 侧 workflow.nodes 过滤 kind==="video" 且有 videoUrl）。 */
  videoNodes?: VideoNodeOption[];
  /** 边感知就绪：character/scene 节点有 reference 边指向的有图 image 子节点（drawer 从 workflow.edges 算）。 */
  hasDerivedImage?: (nodeId: string) => boolean;
  /** 成片 Tab「剪辑」入口：跳工作区剪辑页签（剪辑能力单实现）。 */
  onOpenEditor?: () => void;
  /** 画布 Agent 会话桥（设定 tab 的段选改写/就地确认；缺省 = 无会话上下文，只读编辑）。 */
  agentBridge?: ScriptAgentBridge;
};

/** 天工式站位图前缀：先出构图稿（角色站位/空间关系），定稿选为首帧再转视频——治角色漂移。 */
const BLOCKING_PROMPT_PREFIX = "电影分镜构图稿（blocking draft）：清晰展示角色站位、朝向与空间关系，低细节占位风格，不追求最终画质。";

export function ScriptPanel({ node, projectId, shotQueue, worldbookStyle, onContentChange, onSpawnMedia, shotMedia, characterNodes, directorCaptures, referenceOptions, assetIdOfNode, audioNodes, videoNodes, hasDerivedImage, onOpenEditor, agentBridge }: PanelProps) {
  const content = useMemo(() => readScriptContent(node), [node]);
  // 已有设定文档（Agent 预设/改编链产物）默认落「设定」tab，否则沿用剧本。
  const [tab, setTab] = useState<"doc" | "screenplay" | "shots" | "film">(() => docMarkdownOf(content).trim() ? "doc" : "screenplay");
  // 展开工作台形态更适合剧本/分镜编辑（用户偏好）：默认展开，手动切换后记忆。
  const [fullscreen, setFullscreen] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.localStorage.getItem("zhiying.script.fullscreen") !== "0";
  });
  const toggleFullscreen = useCallback(() => {
    setFullscreen((v) => {
      try { window.localStorage.setItem("zhiying.script.fullscreen", v ? "0" : "1"); } catch { /* 私有模式等 */ }
      return !v;
    });
  }, []);

  const emit = useCallback((next: ScriptNodeContentV2) => {
    onContentChange(next);
  }, [onContentChange]);

  // AI 拆镜 + 预审浮层（含设定 tab「应用为场次」入口）：拆出为独立 hook。
  const { breakdownBusy, error, review, setReview, runBreakdown, confirmReview } = useScriptBreakdown({
    content, emit, characterNodes, referenceOptions, worldbookStyle, scriptNodeId: node.id,
    onConfirmed: (hasShots) => setTab(hasShots ? "shots" : "screenplay"),
  });

  // T4 模态锁定：预审浮层 / 报价弹层开着时禁 Tab 切换（共用一态）
  const [quoteModalLock, setQuoteModalLock] = useState(false);
  const modalLocked = review != null || quoteModalLock;
  // 资产准备面板（状态条缺图段 / 就绪 badge 打开）
  const [guideAssetsOpen, setGuideAssetsOpen] = useState(false);
  const { refs: guideRefs, urlOf: guideUrlOf } = resolveGuideRefs(content, characterNodes, referenceOptions, hasDerivedImage);

  // 风格句（G8）：风格引用节点标题 + 世界书 style/tone，同一「风格参考：…」段注入（G17 compose 链路共用）
  const styleTitle = content.styleRefNodeId ? referenceOptions.find((o) => o.id === content.styleRefNodeId)?.label : undefined;
  const styleLabel = buildStyleContext(content, worldbookStyle, styleTitle) || undefined;
  // T3 @ 点名：节点 id → 标题（画面 prompt 注入「画面参考：@林晚（角色）…」）
  const labelOfNode = useCallback((nodeId: string) =>
    characterNodes.find((n) => n.id === nodeId)?.title ?? referenceOptions.find((o) => o.id === nodeId)?.label, [characterNodes, referenceOptions]);
  /** 单镜生成组装与批量/预览共用（prompt override 优先、场景/构图参考并入、参考点名）。 */
  const spawnInputOf = useCallback((scene: SceneSection | undefined, shot: StoryboardShot, kind: "image" | "video" | "audio") =>
    buildShotSpawnInput(shot, scene, { kind, assetIdOfNode, labelOfNode, styleTitle: styleLabel }), [assetIdOfNode, labelOfNode, styleLabel]);
  // 台词配音音色：角色卡 profile.voice + 批量配声线本会话绑定，经 spawn 透传 parameters.audio
  const [voiceOverrides, setVoiceOverrides] = useState<Record<string, CharacterVoiceBinding>>({});
  const voiceBindingOfNode = useMemo(() => { const base = characterVoiceBindingOfNode(characterNodes); return (id: string) => voiceOverrides[id] ?? base(id); }, [characterNodes, voiceOverrides]);
  const voiceCharacters = useMemo(() => buildBatchVoiceCharacters(content, guideRefs.requiredAssets, characterNodes, guideUrlOf, voiceOverrides), [content, guideRefs.requiredAssets, characterNodes, guideUrlOf, voiceOverrides]);
  const applyVoiceBindings = useCallback(async (bindings: Record<string, CharacterVoiceBinding>) => { setVoiceOverrides((prev) => ({ ...prev, ...bindings })); await persistCharacterVoiceBindings({ projectId, characters: voiceCharacters, bindings }); }, [projectId, voiceCharacters]);
  const { pending, generateFirstFrame, generateVideo, localEdit, generateVoice } = useScriptGenerate({
    styleTitle: styleLabel,
    labelOfNode,
    voiceBindingOfNode,
    onSubmit: async (draft) => {
      const shot = draft as unknown as { prompt: string; sourceAssetIds?: string[]; sceneRefAssetId?: string; compositionRefAssetIds?: string[]; firstFrameAssetId?: string; lastFrameAssetId?: string; referenceAssetIds?: string[]; motionAssetId?: string; generationType?: string; clientRequestId: string; modelId?: string; voice?: string; voiceReferenceAssetId?: string };
      const pendingShot = content.scenes.flatMap((sc) => sc.shots).find((sh) => sh.id === pendingShotRef.current);
      const spawned = await onSpawnMedia({
        kind: spawnKindRef.current ?? "image",
        number: pendingShot?.number,
        prompt: shot.prompt,
        sourceAssetIds: shot.sourceAssetIds,
        sceneRefAssetId: shot.sceneRefAssetId,
        compositionRefAssetIds: shot.compositionRefAssetIds,
        firstFrameAssetId: shot.firstFrameAssetId,
        lastFrameAssetId: shot.lastFrameAssetId,
        referenceAssetIds: shot.referenceAssetIds,
        motionAssetId: shot.motionAssetId,
        generationType: shot.generationType,
        clientRequestId: shot.clientRequestId,
        shotId: pendingShotRef.current ?? "",
        sceneId: pendingSceneRef.current ?? "",
        voice: shot.voice,
        voiceReferenceAssetId: shot.voiceReferenceAssetId,
      });
      return spawned ? ({ submissionId: spawned, status: "queued" } as never) : null;
    },
  });
  // pending shot/scene 引用（onSubmit 闭包需要）
  const pendingShotRef = useRef<string | null>(null);
  const pendingSceneRef = useRef<string | null>(null);
  const spawnKindRef = useRef<"image" | "video" | "audio">("image");

  const patchShot = useCallback((sceneId: string, shotId: string, patch: Partial<StoryboardShot>) => {
    emit({
      ...content,
      scenes: content.scenes.map((s) => s.id === sceneId ? {
        ...s,
        shots: s.shots.map((sh) => sh.id === shotId ? { ...sh, ...patch } : sh),
      } : s),
    });
  }, [content, emit]);

  /** 单镜提交前积分预检：402（积分不足）直接拦截提示，不 spawn 不留 error 节点；
   *  其他报价失败（无法报价）放行，后端结算兜底——与批量弹层同一语义。 */
  const preflight = useCallback(async (shot: StoryboardShot, scene: SceneSection, kind: "image" | "video"): Promise<boolean> => {
    if (!projectId) return true;
    // quote 预检与实际发送同一优先级：自定义提示词 > 自动组装
    const prompt = shot.promptOverride ?? (kind === "image" ? shotToImagePrompt(shot, scene) : shotToVideoPrompt(shot, scene));
    try { await quoteShot(prompt, kind, projectId); return true; }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("积分")) { toast.add({ title: `积分不足：${message}，已阻止本次提交，可充值后重试` }); return false; }
      return true;
    }
  }, [projectId]);

  /** T2 视频五模式提交：先解析模式资产（首尾帧截上镜尾帧等），失败自然语言提示。 */
  const submitVideoMode = useCallback((scene: SceneSection, shot: StoryboardShot, mode: ShotVideoMode, referenceVideoNodeId?: string) => {
    void (async () => {
      const resolved = await resolveVideoModeAssets({
        shot, scene, mode, referenceVideoNodeId, projectId,
        allShots: content.scenes.flatMap((s) => s.shots), shotMedia, assetIdOfNode,
      });
      if ("error" in resolved) { toast.add({ title: resolved.error }); return; }
      if (!(await preflight(shot, scene, "video"))) return;
      pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "video";
      void generateVideo(shot, scene, resolved);
    })();
  }, [content.scenes, projectId, shotMedia, assetIdOfNode, preflight, generateVideo]);

  const progress = scriptProgress(content, new Set(characterNodes.map((n) => n.id)));
  const characterOptions = useMemo(() => buildCharacterOptions(characterNodes), [characterNodes]);
  // 构图参考候选：画布 image 节点（hasAsset = 可解析为生成源资产）
  const compositionImages = useMemo(() => buildCompositionImages(characterNodes), [characterNodes]);
  // 深层组件旁路数据（@ 点名候选 + 参考视频全量候选 + 镜头参考 id 集）：经 extras context 直送 ShotsTab 之下（prop 链并行禁碰）
  const shotRefNodeIds = useMemo(() => new Set([...characterNodes.map((n) => n.id), ...referenceOptions.map((o) => o.id)]), [characterNodes, referenceOptions]);
  const panelExtras = useMemo(() => ({ atMentionCandidates: buildAtMentionCandidates(content, characterNodes, referenceOptions), videoNodes, shotRefNodeIds }), [content, characterNodes, referenceOptions, videoNodes, shotRefNodeIds]);

  // 成片 Tab：摊平镜序行 + 转场回写 + 缺镜跳转
  const filmRows = useMemo<FilmShotRow[]>(() => buildFilmRows(content, shotMedia, assetIdOfNode), [content, shotMedia, assetIdOfNode]);
  // 状态条跳转：切分镜 Tab 并滚动到首个命中镜头（成片 Tab 缺镜跳转共用）
  const jumpToShot = useCallback((pick: (shot: StoryboardShot) => boolean) => {
    setTab("shots");
    const shot = content.scenes.flatMap((s) => s.shots).find(pick);
    if (shot) requestAnimationFrame(() => document.querySelector(`[data-shot-card="${shot.id}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }));
  }, [content]);
  const onJumpShot = useCallback((row: FilmShotRow) => jumpToShot((s) => s.number === row.number), [jumpToShot]);
  const { onReorderShots, onReorderScenes, onPatchDuration, onPatchTransition } = useFilmReorders(content, emit, patchShot);
  // 状态条计数（script-storyboard 被并行占用：视频/配音就地数 content + filmRows）
  const allShots = content.scenes.flatMap((s) => s.shots);
  const dialogueShots = allShots.filter((s) => s.dialogue.trim()).length;
  const voicedShots = allShots.filter((s) => s.dialogue.trim() && s.audioNodeId).length;
  // Fountain 对白 cue：character/image 节点 id → 标题
  const characterNames = useMemo(() => Object.fromEntries(characterNodes.map((n) => [n.id, n.title])), [characterNodes]);

  return (
    <ScriptPanelExtrasContext.Provider value={panelExtras}>
    {fullscreen ? <div className="fixed inset-0 z-[94] bg-surface-app/95 backdrop-blur-xs" aria-hidden="true" /> : null}
    <div className={`flex flex-col ${fullscreen ? "fixed inset-4 z-[95] overflow-hidden rounded-2xl border border-line-strong bg-surface-panel shadow-pop" : "size-full"}`} data-script-panel>
      {/* 全片进度状态条：计数 + 唯一主动引导（资产缺图） */}
      <ScriptProgressBar
        stats={{ total: progress.total, images: progress.withFirstFrame, videos: filmRows.filter((r) => r.videoUrl).length, voices: voicedShots, dialogue: dialogueShots, staleScenes: progress.staleScenes, missingAssets: guideRefs.missingAssets }}
        onJumpImages={() => jumpToShot((s) => !s.firstFrameNodeId)}
        onJumpVoices={() => jumpToShot((s) => s.dialogue.trim().length > 0 && !s.audioNodeId)}
        onOpenFilm={() => setTab("film")}
        onPrepareAssets={() => setGuideAssetsOpen(true)}
      />

      {/* 头部：四 Tab + 全屏（预审/报价弹层开着时锁定 Tab） */}
      <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 py-2">
        <div className="flex rounded-lg bg-surface-hover/50 p-0.5" role="tablist" aria-label="剧本分镜">
          {([["doc", "设定", BookOpen], ["screenplay", "剧本", FileText], ["shots", "分镜", Clapperboard], ["film", "成片", Film]] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} disabled={modalLocked}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${tab === key ? "bg-surface-card text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
              onClick={() => setTab(key)}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1" />
        <Button type="button" variant="ghost" size="icon-sm" aria-label={fullscreen ? "退出全屏" : "全屏"} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </Button>
      </div>

      {error ? <p role="alert" className="px-3 pt-2 text-xs text-accent-danger">{error}</p> : null}

      {/* 资产条：风格引用 + 资产就绪 badge + 画幅（横贯 Tabs 与内容之间） */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line-soft px-3 py-1.5" data-script-assets>
        <StyleRefSlot value={content.styleRefNodeId} options={referenceOptions} onPatch={(styleRefNodeId) => emit({ ...content, styleRefNodeId })} />
        <div className="min-w-0 flex-1" />
        <AspectRatioPicker value={content.aspectRatio ?? "16:9"} onPick={(aspectRatio) => emit({ ...content, aspectRatio })} />
      </div>

      {/* 资产准备面板 / 预审浮层 / 三 Tab 内容（互斥视口） */}
      {guideAssetsOpen ? (
        <AssetsPrepareView assets={guideRefs.requiredAssets} urlOf={guideUrlOf} projectId={projectId} voiceCharacters={voiceCharacters} onApplyVoiceBindings={applyVoiceBindings} onClose={() => setGuideAssetsOpen(false)} onNext={() => { setGuideAssetsOpen(false); setTab("shots"); }} />
      ) : review ? (
        <ScriptReviewOverlay
          review={review}
          onConfirm={confirmReview}
          onCancel={() => setReview(null)}
          onRemoveScene={(i) => setReview((r) => r?.filter((_, j) => j !== i) ?? null)}
        />
      ) : tab === "doc" ? (
        <ScriptDocEditor
          content={content}
          title={node.title}
          onChange={emit}
          bridge={agentBridge}
          onApplyScenes={(scenes) => setReview(scenes)}
        />
      ) : tab === "screenplay" ? (
        <ScreenplayTab content={content} onChange={emit} onBreakdown={(src) => void runBreakdown(src)} breakdownBusy={breakdownBusy} locationOptions={referenceOptions} title={node.title} characterNames={characterNames} />
      ) : tab === "film" ? (
        <FilmTab projectId={projectId} rows={filmRows} content={content} audioNodes={audioNodes} title={node.title}
          onPatchTransition={onPatchTransition} onJumpShot={onJumpShot}
          onReorderShots={onReorderShots}
          onReorderScenes={onReorderScenes}
          onPatchDuration={onPatchDuration} onOpenEditor={onOpenEditor} />
      ) : (
        <ShotsTab
          content={content}
          scriptNodeId={node.id}
          projectId={projectId}
          shotQueue={shotQueue}
          characterOptions={characterOptions}
          compositionImages={compositionImages}
          directorCaptures={directorCaptures}
          pending={pending}
          shotMedia={shotMedia}
          onPatchShot={patchShot}
          onAddShot={(sceneId) => emit({ ...content, scenes: renumberShots(content.scenes.map((s) => s.id === sceneId ? {
            ...s, shots: [...s.shots, { id: newShotId(), number: 0, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] }],
          } : s)) })}
          onGenerateFirstFrame={(scene, shot) => { void (async () => { if (!(await preflight(shot, scene, "image"))) return; pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image"; void generateFirstFrame(shot, scene, spawnInputOf(scene, shot, "image")); })(); }}
          onGenerateBlocking={(scene, shot) => { void (async () => { if (!(await preflight(shot, scene, "image"))) return; pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image"; const input = spawnInputOf(scene, shot, "image"); void generateFirstFrame(shot, scene, { ...input, promptOverride: BLOCKING_PROMPT_PREFIX + (shot.promptOverride ?? input.prompt) }); })(); }}
          onGenerateVideo={submitVideoMode}
          onGenerateVoice={(scene, shot) => { pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "audio"; void generateVoice(shot); }}
          previewPrompt={(scene, shot) => spawnInputOf(scene, shot, "image").prompt}
          currentAssetIds={(scene, shot) => { const input = spawnInputOf(scene, shot, "image"); return [...input.sourceAssetIds, ...(input.sceneRefAssetId ? [input.sceneRefAssetId] : []), ...(input.compositionRefAssetIds ?? [])]; }}
          onDeleteShot={(sceneId, shotId) => emitWithUndo(`已删除镜头 #${content.scenes.find((s) => s.id === sceneId)?.shots.find((sh) => sh.id === shotId)?.number ?? ""}`, content, { ...content, scenes: renumberShots(content.scenes.map((s) => s.id === sceneId ? { ...s, shots: s.shots.filter((sh) => sh.id !== shotId) } : s)) }, emit)}
          onClearSceneShots={(sceneId) => emitWithUndo(`已清空本场镜头（${content.scenes.find((s) => s.id === sceneId)?.shots.length ?? 0} 镜）`, content, { ...content, scenes: content.scenes.map((s) => s.id === sceneId ? { ...s, shots: [], stale: undefined } : s) }, emit)}
          composeStyleContext={styleLabel}
          onApplyPrompts={(updates) => emit({ ...content, scenes: content.scenes.map((s) => { const ups = updates.filter((u) => u.sceneId === s.id); return ups.length ? { ...s, shots: s.shots.map((sh) => { const u = ups.find((x) => x.shotId === sh.id); return u ? { ...sh, promptOverride: u.promptOverride } : sh; }) } : s; }) })}
          onSelectCandidate={(shotId, nodeId) => emit({ ...content, scenes: content.scenes.map((s) => ({ ...s, shots: s.shots.map((sh) => sh.id === shotId ? { ...sh, firstFrameNodeId: nodeId } : sh) })) })}
          onMakeVariant={(scene, shot, sourceNodeId) => {
            const asset = assetIdOfNode(sourceNodeId);
            if (!asset) return;
            void (async () => {
              if (!(await preflight(shot, scene, "image"))) return;
              pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image";
              // 做同款：候选图为源 + 复用当前完整 prompt 再生成一张
              void generateFirstFrame(shot, scene, { sourceAssetIds: [asset], promptOverride: spawnInputOf(scene, shot, "image").prompt });
            })();
          }}
          onLocalEdit={(scene, shot, instruction, sourceNodeId) => {
            const source = sourceNodeId ?? shot.firstFrameNodeId;
            const ffAsset = source ? assetIdOfNode(source) : undefined;
            if (!ffAsset) return;
            pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image";
            // 指令式：prompt 只含指令（不拼全量 visual），G8 优先 gpt-image*
            void (async () => { if (!(await preflight(shot, scene, "image"))) return; void localEdit(shot, [ffAsset], instruction); })();
          }}
          onModalLockChange={setQuoteModalLock}
          onImportShots={(shots, mode) => { emit(applyImportedStoryboard(content, shots, mode, characterNodes)); toast.add({ title: `已导入 ${shots.length} 个镜头` }); }}
          onRestoreContent={emit}
        />
      )}
    </div>
    </ScriptPanelExtrasContext.Provider>
  );
}
