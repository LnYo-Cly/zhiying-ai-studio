"use client";

import { useEffect, useState } from "react";
import { Check, ChevronDown, Clapperboard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/components/ui/toast";
import { shotToVideoPrompt } from "@/lib/zhiying/script-storyboard";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot } from "@/lib/zhiying/workflow-types";
import { dispatchShotNodeBatch } from "@/components/create/hooks/canvas-shot-node-batch";
import { shotRowTitle } from "./film-tab-rows";
import { useScriptPanelExtras } from "./script-panel-extras";

/**
 * LibTV 1.5 分镜提示词表格视图（分镜 Tab 第三视图）：
 * 列 EP/镜头号/镜头名/节点ID/时长/参考图数——行数据全来自真实 shot + result 边回查；
 * 顶栏批量配置（视频模型 + 画幅摘要来自 content.aspectRatio）+「创建视频节点」
 * 走 zhiying:shot-node-batch → 画布层 applyShotNodeBatch（真实 add/connect 链）。
 */

type ShotMediaLookup = (shotId: string) => { nodeId: string; url?: string; kind: string; status: string }[];

/** 单镜引用节点（角色/构图/场景参考）：去重 + 可选有效集过滤；批量建边与「参考图数」列共用。 */
export function shotTableRefNodeIds(scene: SceneSection, shot: StoryboardShot, validIds?: ReadonlySet<string>): string[] {
  const ids = [
    ...shot.characterRefs,
    ...(shot.compositionRefNodeIds ?? (shot.compositionRefNodeId ? [shot.compositionRefNodeId] : [])),
    ...(scene.locationRefAsReference && scene.locationRef ? [scene.locationRef] : []),
  ];
  return [...new Set(ids)].filter((id) => !validIds || validIds.has(id));
}

type PromptRow = { scene: SceneSection; sceneIndex: number; shot: StoryboardShot; refNodeIds: string[]; videoNodeId?: string };

export function ShotsPromptTable({ content, scriptNodeId, shotMedia }: {
  content: ScriptNodeContentV2;
  scriptNodeId: string;
  shotMedia: ShotMediaLookup;
}) {
  const { shotRefNodeIds: validRefIds } = useScriptPanelExtras();
  const [models, setModels] = useState<ModelCatalogItem[]>([]);
  const [modelId, setModelId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  useEffect(() => {
    let live = true;
    listComposerModels("video")
      .then((items) => {
        if (!live) return;
        const enabled = items.filter((model) => model.enabled);
        setModels(enabled);
        setModelId((current) => current ?? enabled[0]?.id ?? null);
      })
      .catch(() => { /* 目录不可达：保留「默认路由」文案，建节点不带 modelId */ });
    return () => { live = false; };
  }, []);

  const ratio = content.aspectRatio ?? "16:9";
  const modelLabel = models.find((model) => model.id === modelId)?.displayName ?? "默认路由";
  const rows: PromptRow[] = content.scenes
    .flatMap((scene, sceneIndex) => scene.shots.map((shot) => ({ scene, sceneIndex, shot })))
    .map(({ scene, sceneIndex, shot }) => ({
      scene, sceneIndex, shot,
      refNodeIds: shotTableRefNodeIds(scene, shot, validRefIds),
      videoNodeId: shotMedia(shot.id).find((media) => media.kind === "video")?.nodeId,
    }));
  const pendingRows = rows.filter((row) => !row.videoNodeId);
  const unreferenced = rows.filter((row) => row.refNodeIds.length === 0).length;

  const createNodes = async () => {
    if (creating || !pendingRows.length) return;
    setCreating(true);
    try {
      const { created } = await dispatchShotNodeBatch(scriptNodeId, {
        modelId: modelId ?? undefined,
        ratio,
        items: pendingRows.map(({ scene, shot, refNodeIds }) => ({
          sceneId: scene.id,
          shotId: shot.id,
          number: shot.number,
          prompt: shot.promptOverride ?? shotToVideoPrompt(shot, scene),
          durationSeconds: shot.durationSeconds,
          refNodeIds,
        })),
      });
      toast.add({ title: created ? `已创建 ${created} 个视频节点（${modelLabel} · ${ratio}）` : "所有分镜均已关联视频节点" });
    } finally {
      setCreating(false);
    }
  };

  return (
    <div data-shots-prompt-table>
      {/* 顶栏：批量摘要（真实节点数/选中模型/画幅）+ 素材就绪 + 模型选择 + 建节点 */}
      <div className="mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-line-soft bg-surface-node/60 px-2.5 py-1.5" data-shot-batch-bar>
        <span className="text-[11px] font-bold text-ink" data-shot-batch-summary>
          {rows.length}个分镜已接 {modelLabel} + {ratio}
        </span>
        <span className="text-[10px] text-ink-floor">
          {unreferenced ? `${unreferenced} 镜未接参考` : "素材齐备"} · 未启动生成
        </span>
        <div className="min-w-0 flex-1" />
        {models.length ? (
          <Popover>
            <PopoverTrigger render={<button type="button" className="flex h-6 items-center gap-1 rounded-full border border-line bg-surface-hover/40 px-2 text-[11px] font-bold text-ink-soft hover:bg-surface-hover" aria-label="视频模型" />}>
              {modelLabel}<ChevronDown className="size-3" />
            </PopoverTrigger>
            <PopoverContent align="end" className="w-52 p-1.5">
              {models.map((model) => (
                <button key={model.id} type="button" className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[12px] transition hover:bg-surface-hover ${model.id === modelId ? "font-bold text-ink" : "text-ink-soft"}`} onClick={() => setModelId(model.id)}>
                  <span className="truncate">{model.displayName}</span>
                  {model.id === modelId ? <Check className="size-3 shrink-0" /> : null}
                </button>
              ))}
            </PopoverContent>
          </Popover>
        ) : null}
        <Button type="button" size="sm" className="h-6 gap-1 px-2 text-[11px]" disabled={creating || pendingRows.length === 0} onClick={() => void createNodes()} data-shot-batch-create>
          <Clapperboard className="size-3" />{creating ? "创建中…" : `创建视频节点${pendingRows.length ? `（${pendingRows.length}）` : ""}`}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-line-soft">
        <table className="w-full min-w-[560px] border-collapse text-left text-[11px]">
          <thead>
            <tr className="border-b border-line-soft bg-surface-node/60 text-[10px] font-bold text-ink-floor">
              <th className="px-2 py-1.5 font-bold">EP</th>
              <th className="px-2 py-1.5 font-bold">镜头</th>
              <th className="px-2 py-1.5 font-bold">镜头名</th>
              <th className="px-2 py-1.5 font-bold">节点 ID</th>
              <th className="px-2 py-1.5 font-bold">时长</th>
              <th className="px-2 py-1.5 font-bold">参考图</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-soft">
            {rows.map(({ sceneIndex, shot, refNodeIds, videoNodeId, scene }) => (
              <tr key={shot.id} className="bg-surface-node/30 transition-colors hover:bg-surface-hover/40" data-shot-prompt-row={shot.id}>
                <td className="px-2 py-1.5 font-bold tabular-nums text-ink-muted">EP{String(sceneIndex + 1).padStart(2, "0")}</td>
                <td className="px-2 py-1.5 tabular-nums text-ink-muted">#{shot.number}</td>
                <td className="max-w-48 truncate px-2 py-1.5 text-ink-soft" title={shot.promptOverride ?? shotToVideoPrompt(shot, scene)}>
                  {shotRowTitle(shot)}
                </td>
                <td className="px-2 py-1.5 font-mono text-[10px] text-ink-floor" title={videoNodeId}>
                  {videoNodeId ? `…${videoNodeId.slice(-6)}` : "—"}
                </td>
                <td className="px-2 py-1.5 tabular-nums text-ink-muted">{shot.durationSeconds}s</td>
                <td className={`px-2 py-1.5 tabular-nums ${refNodeIds.length ? "text-ink-muted" : "text-accent-warning"}`}>
                  {refNodeIds.length ? `${refNodeIds.length} 张` : "缺"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
