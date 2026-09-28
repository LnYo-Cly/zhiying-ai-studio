import { createContext, useContext } from "react";
import { matchCastToNodes } from "@/lib/zhiying/script-storyboard";
import { dispatchCastNodeCreate } from "@/components/create/hooks/canvas-quick-asset";
import type { SceneSection, ScriptNodeContentV2, StoryboardShot, WorkflowNode } from "@/lib/zhiying/workflow-types";
import type { AtMentionCandidate } from "./at-mention-autocomplete";
import type { CompositionImageOption } from "./composition-slot";
import type { ReferenceOption } from "./style-ref-slot";

/**
 * panel 接线辅助（与 assets-prepare-view 的 resolveGuideRefs 同模式）+ panel→卡片深层组件的旁路 context：
 * ShotsTab→ShotCard→ShotAdvancedBlock 的 prop 链由并行改动独占（禁碰），
 * @ 候选 / 参考视频全量候选走 context 直送，消费端（ShotPromptBlock/ShotVideoMenu）零中间层改动即可取数。
 */

/** 参考视频候选：画布 video 节点（drawer 从 workflow.nodes 过滤 kind==="video" 且有 videoUrl 传入）。 */
export type VideoNodeOption = { nodeId: string; url?: string };

export type ScriptPanelExtras = {
  /** @ 点名候选（角色/场景/构图/风格）。 */
  atMentionCandidates?: AtMentionCandidate[];
  /** 画布全部可用视频节点（参考视频模式全量候选，与本镜 result 视频合并）。 */
  videoNodes?: VideoNodeOption[];
  /** 可作镜头参考的画布节点 id 全集（characterNodes∪referenceOptions；提示词表「参考图数」与批量建边过滤）。 */
  shotRefNodeIds?: ReadonlySet<string>;
};

export const ScriptPanelExtrasContext = createContext<ScriptPanelExtras>({});

export function useScriptPanelExtras(): ScriptPanelExtras {
  return useContext(ScriptPanelExtrasContext);
}

/** @ 候选组装：角色（character 节点）→ 场景（场 locationRef 指向的 referenceOption）→ 构图（image 节点）
 *  → 风格（其余 referenceOption）；按 id 去重先到先得，空名跳过。 */
export function buildAtMentionCandidates(content: ScriptNodeContentV2, characterNodes: WorkflowNode[], referenceOptions: ReferenceOption[]): AtMentionCandidate[] {
  const locationIds = new Set(content.scenes.map((s) => s.locationRef).filter(Boolean));
  const seen = new Set<string>();
  const out: AtMentionCandidate[] = [];
  const push = (id: string, label: string, kind: AtMentionCandidate["kind"]) => {
    if (!seen.has(id) && label.trim()) {
      seen.add(id);
      out.push({ id, label, kind });
    }
  };
  for (const n of characterNodes) if (n.kind === "character") push(n.id, n.title, "character");
  for (const o of referenceOptions) if (locationIds.has(o.id)) push(o.id, o.label, "scene");
  for (const n of characterNodes) if (n.content?.kind === "image") push(n.id, n.title, "composition");
  for (const o of referenceOptions) push(o.id, o.label, "style");
  return out;
}

/** 角色 chips 数据源（characterNodes → {id,label,previewUrl}；原 panel 内联迁出）。 */
export function buildCharacterOptions(characterNodes: WorkflowNode[]) {
  return characterNodes.map((n) => ({
    id: n.id,
    label: n.title,
    previewUrl: n.content?.kind === "image" ? n.content.url : undefined,
  }));
}

/** 构图参考候选：画布 image 节点（hasAsset = 可解析为生成源资产；原 panel 内联迁出）。 */
export function buildCompositionImages(characterNodes: WorkflowNode[]): CompositionImageOption[] {
  return characterNodes.flatMap((n) => n.content?.kind === "image"
    ? [{ id: n.id, label: n.title, url: n.content.url, hasAsset: Boolean(n.content.assetIds?.length) }]
    : []);
}

/** 后端拆镜响应镜次：cast 为后端字段名，前端类型为 castNames（runBreakdown 落 review 时映射）。 */
export type RawBreakdownScene = Omit<SceneSection, "shots"> & {
  shots: Array<Omit<StoryboardShot, "castNames"> & { cast?: string[] }>;
};

/** 后端 cast → 前端 castNames（LLM 角色名，confirmReview Cast 自动匹配用）。 */
export function mapBreakdownScenes(scenes: RawBreakdownScene[]): SceneSection[] {
  return scenes.map((scene) => ({
    ...scene,
    shots: scene.shots.map(({ cast, ...shot }) => ({ ...shot, castNames: cast })),
  }));
}

/**
 * Cast 自动化（Boords Cast 模式）：确认拆镜时 castNames 自动匹配画布角色节点并入 characterRefs；
 * 未命中名自动建空 character 节点（不生成图、零积分）再挂引用。返回落地用的 content（无 cast 时原样返回）。
 */
export async function applyCastAutomation(
  merged: ScriptNodeContentV2,
  characterNodes: WorkflowNode[],
  scriptNodeId: string,
): Promise<ScriptNodeContentV2> {
  const { byShotId, unmatched } = matchCastToNodes(merged.scenes, characterNodes);
  if (!Object.keys(byShotId).length && !unmatched.length) return merged;
  const createdByName: Record<string, string> = {};
  for (const name of unmatched) {
    const nodeId = await dispatchCastNodeCreate(scriptNodeId, name);
    if (nodeId) createdByName[name] = nodeId;
  }
  return {
    ...merged,
    scenes: merged.scenes.map((s) => ({ ...s, shots: s.shots.map((sh) => {
      const castIds = [
        ...(byShotId[sh.id] ?? []),
        ...(sh.castNames ?? []).map((n) => createdByName[n]).filter((id): id is string => Boolean(id)),
      ];
      return castIds.length ? { ...sh, characterRefs: [...new Set([...sh.characterRefs, ...castIds])] } : sh;
    }) })),
  };
}
