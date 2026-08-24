"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Clapperboard, FileText, LoaderCircle, Maximize2, Minimize2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/auth/auth-client";
import {
  mergeBreakdown, newShotId, readScriptContent, renumberShots, scriptProgress,
} from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "@/lib/zhiying/workflow-types";
import { ScreenplayTab } from "./screenplay-tab";
import { ShotCard } from "./shot-card";
import { useScriptGenerate } from "./use-script-generate";

/**
 * 分镜脚本抽屉面板（双 Tab）：
 * - 剧本：场块编辑 + AI 拆镜（预审后落场）
 * - 分镜：按场分组镜头卡片流 + 批量生成 + 进度总览
 * 生成产物 spawn 画布媒体节点 + result 边回挂（onSpawnMedia 回调）。
 */

type PanelProps = {
  node: WorkflowNode;
  projectId?: string;
  onContentChange: (content: unknown) => void;
  /** 生成提交：spawn 画布节点 + 边 + 轮询接管（drawer 层接线）。 */
  onSpawnMedia: (input: {
    kind: "image" | "video";
    prompt: string;
    sourceAssetIds?: string[];
    firstFrameAssetId?: string;
    generationType?: string;
    clientRequestId: string;
    shotId: string;
    sceneId: string;
  }) => Promise<string | null>;
  /** result 边回查：shotId → 画布媒体节点候选 [{nodeId, url, kind, status}]。 */
  shotMedia: (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];
  /** 画布 character/image 节点（角色 chips 数据源）。 */
  characterNodes: WorkflowNode[];
  /** 画布节点 → 首个 assetId（生成源图）。 */
  assetIdOfNode: (nodeId: string) => string | undefined;
};

export function ScriptPanel({ node, projectId: _projectId, onContentChange, onSpawnMedia, shotMedia, characterNodes, assetIdOfNode }: PanelProps) {
  const content = useMemo(() => readScriptContent(node), [node]);
  const [tab, setTab] = useState<"screenplay" | "shots">("screenplay");
  const [fullscreen, setFullscreen] = useState(false);
  const [breakdownBusy, setBreakdownBusy] = useState(false);
  const [review, setReview] = useState<SceneSection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const emit = useCallback((next: ScriptNodeContentV2) => {
    onContentChange(next);
  }, [onContentChange]);

  const { pending, generateFirstFrame, generateVideo, reroll } = useScriptGenerate({
    onSubmit: async (draft) => {
      const shot = draft as unknown as { prompt: string; sourceAssetIds?: string[]; imageFirstFrameAssetId?: string; generationType?: string; clientRequestId: string; modelId?: string };
      // useScriptGenerate 传 nodeKind 在 onSubmit 闭包外——通过 shotId 从 scene 找
      const found = findShot(content, pendingShotRef.current ?? "");
      void found;
      const spawned = await onSpawnMedia({
        kind: spawnKindRef.current ?? "image",
        prompt: shot.prompt,
        sourceAssetIds: shot.sourceAssetIds,
        firstFrameAssetId: shot.imageFirstFrameAssetId,
        generationType: shot.generationType,
        clientRequestId: shot.clientRequestId,
        shotId: pendingShotRef.current ?? "",
        sceneId: pendingSceneRef.current ?? "",
      });
      return spawned ? ({ submissionId: spawned, status: "queued" } as never) : null;
    },
  });
  // pending shot/scene 引用（onSubmit 闭包需要）
  const pendingShotRef = useRef<string | null>(null);
  const pendingSceneRef = useRef<string | null>(null);
  const spawnKindRef = useRef<"image" | "video">("image");

  const patchShot = useCallback((sceneId: string, shotId: string, patch: Partial<StoryboardShot>) => {
    emit({
      ...content,
      scenes: content.scenes.map((s) => s.id === sceneId ? {
        ...s,
        shots: s.shots.map((sh) => sh.id === shotId ? { ...sh, ...patch } : sh),
      } : s),
    });
  }, [content, emit]);

  const runBreakdown = useCallback(async (source: string) => {
    if (!source.trim() || breakdownBusy) return;
    setBreakdownBusy(true);
    setError(null);
    try {
      const ctxNodes = characterNodes
        .filter((n) => content.scenes.some((s) => s.characterRefs.includes(n.id)))
        .map((n) => `${n.title}（${n.kind === "character" ? "角色" : "参考图"}）`)
        .join("、");
      const result = await api<{ scenes: SceneSection[] }>("/api/v1/script/generate", {
        method: "POST",
        body: { context: source, contextAssets: ctxNodes, structured: true },
      });
      if (!result.scenes?.length) throw new Error("拆镜返回为空");
      setReview(result.scenes);
    } catch (e) {
      setError(e instanceof Error ? e.message : "拆镜失败，请重试");
    } finally {
      setBreakdownBusy(false);
    }
  }, [breakdownBusy, characterNodes, content.scenes]);

  const confirmReview = useCallback(() => {
    if (!review) return;
    emit(mergeBreakdown(content, review, { keepIds: true }));
    setReview(null);
    setTab("shots");
  }, [review, content, emit]);

  const progress = scriptProgress(content);
  const characterOptions = useMemo(() => characterNodes.map((n) => ({
    id: n.id,
    label: n.title,
    previewUrl: n.content?.kind === "image" ? n.content.url : undefined,
  })), [characterNodes]);

  return (
    <div className={`flex flex-col ${fullscreen ? "fixed inset-4 z-[95] rounded-2xl border border-line-strong bg-surface-panel shadow-pop" : "size-full"}`} data-script-panel>
      {/* 头部：双 Tab + 进度 + 全屏 */}
      <div className="flex shrink-0 items-center gap-2 border-b border-line-soft px-3 py-2">
        <div className="flex rounded-lg bg-surface-hover/50 p-0.5" role="tablist" aria-label="剧本分镜">
          {([["screenplay", "剧本", FileText], ["shots", "分镜", Clapperboard]] as const).map(([key, label, Icon]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key}
              className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-bold transition ${tab === key ? "bg-surface-card text-ink shadow-sm" : "text-ink-muted hover:text-ink"}`}
              onClick={() => setTab(key)}>
              <Icon className="size-3.5" />{label}
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1" />
        {progress.total > 0 ? (
          <span className="shrink-0 text-[11px] tabular-nums text-ink-muted" data-script-progress>
            {progress.total} 镜 · 首帧 {progress.withFirstFrame}/{progress.total}
            {progress.staleScenes > 0 ? <span className="ml-1 text-amber-300">· {progress.staleScenes} 场待重拆</span> : null}
          </span>
        ) : null}
        <Button type="button" variant="ghost" size="icon-sm" aria-label={fullscreen ? "退出全屏" : "全屏"} onClick={() => setFullscreen((v) => !v)}>
          {fullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
        </Button>
      </div>

      {error ? <p role="alert" className="px-3 pt-2 text-xs text-red-300">{error}</p> : null}

      {/* 预审浮层 */}
      {review ? (
        <div className="flex min-h-0 flex-1 flex-col p-3" data-script-review>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-bold text-ink">AI 拆镜结果（{review.length} 场 · {review.reduce((n, s) => n + s.shots.length, 0)} 镜）</p>
            <span className="text-[11px] text-ink-floor">预览不消耗积分</span>
          </div>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto">
            {review.map((scene, i) => (
              <div key={i} className="rounded-lg border border-line-soft bg-surface-node/50 p-2.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[13px] font-bold text-ink">{scene.heading}</span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-ink-floor">{scene.shots.length} 镜</span>
                    <button type="button" className="grid size-5 place-items-center rounded text-ink-floor hover:bg-surface-hover hover:text-ink" onClick={() => setReview((r) => r?.filter((_, j) => j !== i) ?? null)} aria-label="移除此场">✕</button>
                  </div>
                </div>
                {scene.synopsis ? <p className="mb-1.5 text-[11px] leading-4 text-ink-muted">{scene.synopsis}</p> : null}
                <div className="space-y-1">
                  {scene.shots.map((shot, j) => (
                    <p key={j} className="text-[11px] leading-4 text-ink-soft">
                      <span className="font-bold tabular-nums">#{j + 1}</span> {shot.visual.slice(0, 60)}{shot.visual.length > 60 ? "…" : ""} <span className="text-ink-floor">({shot.durationSeconds}s)</span>
                    </p>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="flex shrink-0 justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" className="text-xs" onClick={() => setReview(null)}>取消</Button>
            <Button type="button" size="sm" className="text-xs" onClick={confirmReview}>确认进入分镜</Button>
          </div>
        </div>
      ) : tab === "screenplay" ? (
        <ScreenplayTab content={content} onChange={emit} onBreakdown={(src) => void runBreakdown(src)} breakdownBusy={breakdownBusy} />
      ) : (
        <ShotsTab
          content={content}
          characterOptions={characterOptions}
          pending={pending}
          shotMedia={shotMedia}
          onPatchShot={patchShot}
          onAddShot={(sceneId) => emit({ ...content, scenes: renumberShots(content.scenes.map((s) => s.id === sceneId ? {
            ...s, shots: [...s.shots, { id: newShotId(), number: 0, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] }],
          } : s)) })}
          onGenerateFirstFrame={(scene, shot) => { pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image"; void generateFirstFrame(shot, scene, shot.characterRefs.map(assetIdOfNode).filter(Boolean) as string[]); }}
          onGenerateVideo={(scene, shot) => { pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "video"; const ffAsset = shot.firstFrameNodeId ? assetIdOfNode(shot.firstFrameNodeId) : undefined; void generateVideo(shot, scene, ffAsset); }}
          onReroll={(scene, shot) => { pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image"; void reroll(shot, scene, shot.characterRefs.map(assetIdOfNode).filter(Boolean) as string[]); }}
          onSelectCandidate={(shotId, nodeId) => {
            emit({ ...content, scenes: content.scenes.map((s) => ({ ...s, shots: s.shots.map((sh) => sh.id === shotId ? { ...sh, firstFrameNodeId: nodeId } : sh) })) });
          }}
          onLocalEdit={(scene, shot, instruction) => {
            const ffAsset = shot.firstFrameNodeId ? assetIdOfNode(shot.firstFrameNodeId) : undefined;
            if (!ffAsset) return;
            pendingShotRef.current = shot.id; pendingSceneRef.current = scene.id; spawnKindRef.current = "image";
            const edited: StoryboardShot = { ...shot, visual: `${shot.visual}；${instruction}` };
            void generateFirstFrame(edited, scene, [ffAsset]);
          }}
        />
      )}
    </div>
  );
}

function ShotsTab({
  content, characterOptions, pending, shotMedia, onPatchShot, onAddShot,
  onGenerateFirstFrame, onGenerateVideo, onReroll, onSelectCandidate, onLocalEdit,
}: {
  content: ScriptNodeContentV2;
  characterOptions: { id: string; label: string; previewUrl?: string }[];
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
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3" data-shots-tab>
      {content.scenes.length === 0 ? (
        <div className="grid h-full place-items-center text-center text-xs text-ink-floor">先在「剧本」Tab 拆出场次，分镜将按场分组展示。</div>
      ) : content.scenes.every((s) => s.shots.length === 0) ? (
        <div className="grid h-full place-items-center text-center text-xs text-ink-floor">场次已就绪（{content.scenes.length} 场）。回到「剧本」Tab 点 AI 拆镜生成镜头。</div>
      ) : (
        content.scenes.filter((s) => s.shots.length > 0).map((scene) => (
          <section key={scene.id} className="mb-4" data-scene-group={scene.id}>
            {/* 场级工具条 */}
            <div className="mb-2 flex items-center gap-2">
              <span className="text-[13px] font-black text-ink">{scene.heading}</span>
              <span className="text-[10px] text-ink-floor">{scene.shots.length} 镜</span>
              <div className="min-w-0 flex-1" />
              <Button type="button" variant="outline" size="sm" className="h-6 gap-1 border-line px-2 text-[11px] text-ink-muted hover:bg-surface-hover hover:text-ink" onClick={() => scene.shots.forEach((sh) => !sh.firstFrameNodeId && onGenerateFirstFrame(scene, sh))}>
                <LoaderCircle className="size-3" />整场首帧
              </Button>
              <Button type="button" variant="ghost" size="sm" className="h-6 gap-1 px-2 text-[11px] text-ink-muted" onClick={() => scene.shots.forEach((sh) => sh.firstFrameNodeId && onGenerateVideo(scene, sh))}>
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
                    candidateThumbs={media.map((m) => ({ nodeId: m.nodeId, url: m.url! }))}
                    pending={pending[shot.id]}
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
    </div>
  );
}

function findShot(content: ScriptNodeContentV2, shotId: string): { scene?: SceneSection; shot?: StoryboardShot } {
  for (const scene of content.scenes) {
    const shot = scene.shots.find((s) => s.id === shotId);
    if (shot) return { scene, shot };
  }
  return {};
}
