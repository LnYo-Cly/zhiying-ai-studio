"use client";

import { useState } from "react";
import { Clapperboard, Grid3x3, Images, ListPlus, Maximize2, Sparkles } from "lucide-react";
import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/auth/auth-client";
import {
  dispatchScriptBoardContent,
  mergeBreakdown,
  newShotId,
  readScriptContent,
  renumberShots,
  scriptProgress,
} from "@/lib/zhiying/script-storyboard";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { mapBreakdownScenes, type RawBreakdownScene } from "@/components/canvas/script/script-panel-extras";
import { ScriptReviewOverlay } from "@/components/canvas/script/script-review-overlay";
import { ShotUndoBanner, useShotDeleteUndo } from "@/components/canvas/script/shot-undo-banner";
import { dispatchScriptDetailOpen } from "@/components/create/hooks/canvas-script-detail";
import { dispatchScriptCastEnrich } from "@/components/create/hooks/canvas-script-cast";
import { dispatchScriptBatch } from "@/components/create/hooks/canvas-script-batch";
import { dispatchScriptActionBoards } from "@/components/create/hooks/canvas-script-action-boards";
import { ScriptShotRow } from "./script-shot-row";

/**
 * script 卡上编辑器：
 * - 空态：提示词输入 + AI 生成分镜（structured 结果先进预审浮层，确认后落表；与抽屉同一件）；
 * - 内容态：场分组 + 镜行（10 列行内改/下拉、增删镜）+ 头部「N 镜 · Xs」+
 *   批量生图键（无首帧镜头进工作区批量队列）；
 * - 完整能力（剧本/资产/预审/批量转视频）仍在详情抽屉 ScriptPanel，
 *   经卡上「完整编辑」键或双击卡打开。
 * 写回走 SCRIPT_BOARD_EVENT 整块 V2 content（可撤销）。
 */
export function ScriptNodeLeaf({ node }: WorkflowNodeLeafProps) {
  const content = readScriptContent(node);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [review, setReview] = useState<SceneSection[] | null>(null);

  const emit = (next: ScriptNodeContentV2) => dispatchScriptBoardContent(node.id, next);
  const undo = useShotDeleteUndo(content, emit);
  const totalSeconds = content.scenes.reduce(
    (sum, scene) => sum + scene.shots.reduce((s, shot) => s + (shot.durationSeconds || 0), 0),
    0,
  );
  const progress = scriptProgress(content);
  const isEmpty = progress.total === 0;
  const unfinishedCount = progress.total - progress.withFirstFrame;

  const runGenerate = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ scenes: RawBreakdownScene[] }>("/api/v1/script/generate", {
        method: "POST",
        body: { context: prompt.trim(), contextAssets: "", structured: true },
      });
      if (!result.scenes?.length) throw new Error("拆镜返回为空");
      setReview(mapBreakdownScenes(result.scenes));
    } catch (e) {
      setError(e instanceof Error ? e.message : "生成失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const confirmReview = () => {
    if (!review) return;
    const merged = mergeBreakdown(content, review, { keepIds: true });
    emit(merged);
    dispatchScriptCastEnrich(node.id, merged.scenes);
    setReview(null);
    setPrompt("");
  };

  const patchShot = (sceneId: string, shotId: string, patch: Partial<StoryboardShot>) => {
    emit({
      ...content,
      scenes: content.scenes.map((scene) =>
        scene.id === sceneId
          ? { ...scene, shots: scene.shots.map((shot) => (shot.id === shotId ? { ...shot, ...patch } : shot)) }
          : scene,
      ),
    });
  };

  const deleteShot = (sceneId: string, shotId: string) => {
    const res = undo.recordDelete(sceneId, shotId);
    if (res) emit(res.next);
  };

  const addShot = (sceneId: string) => {
    const shot: StoryboardShot = {
      id: newShotId(),
      number: 0,
      shotSize: "MS",
      cameraAngle: "eye",
      cameraMove: "static",
      visual: "",
      dialogue: "",
      sfx: "",
      durationSeconds: 5,
      characterRefs: [],
    };
    emit({
      ...content,
      scenes: renumberShots(
        content.scenes.map((scene) =>
          scene.id === sceneId ? { ...scene, shots: [...scene.shots, shot] } : scene,
        ),
      ),
    });
  };

  return (
    <div className="flex size-full flex-col overflow-hidden bg-transparent" data-script-board>
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-line-soft px-3 py-1.5">
        <p className="text-[11px] font-semibold tabular-nums text-ink-muted">
          {progress.total} 镜 · {Math.round(totalSeconds)}s
          {progress.withFirstFrame > 0 ? <span className="ml-1.5 font-normal text-ink-floor">首帧 {progress.withFirstFrame}/{progress.total}</span> : null}
        </p>
        <div className="flex shrink-0 items-center gap-1">
          {isEmpty ? null : (
            <>
              <Button type="button" variant="ghost" size="sm" onClick={() => dispatchScriptBatch(node.id, "image")}>
                <Images className="size-3.5" aria-hidden="true" />
                批量生图{unfinishedCount > 0 ? `(${unfinishedCount})` : null}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => dispatchScriptBatch(node.id, "video")}>
                <Clapperboard className="size-3.5" aria-hidden="true" />
                批量生视频{progress.withFirstFrame > 0 ? `(${progress.withFirstFrame})` : null}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => dispatchScriptActionBoards(node.id)} title="每镜 spawn 动作拆分 12 宫格图片节点并连线（逐个经 Composer 提交）">
                <Grid3x3 className="size-3.5" aria-hidden="true" />
                动作拆分
              </Button>
            </>
          )}
          <Button type="button" variant="ghost" size="sm" onClick={() => dispatchScriptDetailOpen(node.id)}>
            <Maximize2 className="size-3.5" aria-hidden="true" />
            完整编辑
          </Button>
        </div>
      </div>

      {undo.latest ? (
        <div className="shrink-0 border-b border-line-soft bg-surface-node/40 px-2.5 py-1.5">
          <ShotUndoBanner record={undo.latest} stackDepth={undo.depth} onUndo={undo.undo} onDismiss={undo.dismiss} />
        </div>
      ) : null}

      {review ? (
        <ScriptReviewOverlay
          review={review}
          onConfirm={confirmReview}
          onCancel={() => setReview(null)}
          onRemoveScene={(index) => setReview(review.filter((_, i) => i !== index))}
          confirmLabel="确认生成分镜"
        />
      ) : isEmpty ? (
        <div className="flex flex-1 flex-col justify-center gap-2 px-4 py-3">
          <Textarea
            value={prompt}
            rows={3}
            placeholder="粘贴剧本或描述剧情与总时长，AI 自动拆成镜头"
            aria-label="分镜生成提示词"
            onChange={(event) => setPrompt(event.target.value)}
            className="resize-none text-xs"
          />
          {error ? <p className="text-xs text-accent-danger" role="alert">{error}</p> : null}
          <Button type="button" size="sm" disabled={!prompt.trim() || busy} onClick={runGenerate}>
            <Sparkles className="size-3.5" aria-hidden="true" />
            {busy ? "生成中…" : "AI 生成分镜"}
          </Button>
        </div>
      ) : null}

      {content.scenes.length > 0 ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          {content.scenes.map((scene) => (
            <SceneGroup
              key={scene.id}
              scene={scene}
              onPatchShot={(shotId, patch) => patchShot(scene.id, shotId, patch)}
              onDeleteShot={(shotId) => deleteShot(scene.id, shotId)}
              onAddShot={() => addShot(scene.id)}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SceneGroup({
  scene,
  onPatchShot,
  onDeleteShot,
  onAddShot,
}: {
  scene: SceneSection;
  onPatchShot: (shotId: string, patch: Partial<StoryboardShot>) => void;
  onDeleteShot: (shotId: string) => void;
  onAddShot: () => void;
}) {
  return (
    <section aria-label={scene.heading || "未命名场"}>
      <div className="flex items-center justify-between gap-2 border-b border-line-soft bg-surface-hover/55 px-3 py-1">
        <p className="truncate text-[11px] font-semibold text-ink-soft">
          {scene.heading || "未命名场"}
          <span className="ml-1.5 font-normal tabular-nums text-ink-floor">{scene.shots.length} 镜</span>
          {scene.stale ? <span className="ml-1.5 font-normal text-accent-warning">正文已改待重拆</span> : null}
        </p>
        <button
          type="button"
          aria-label={`在${scene.heading || "未命名场"}加一镜`}
          onClick={onAddShot}
          className="flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
        >
          <ListPlus className="size-3.5" aria-hidden="true" />
          加一镜
        </button>
      </div>
      {scene.shots.map((shot) => (
        <ScriptShotRow
          key={shot.id}
          shot={shot}
          onCommit={(patch) => onPatchShot(shot.id, patch)}
          onDelete={() => onDeleteShot(shot.id)}
        />
      ))}
    </section>
  );
}
