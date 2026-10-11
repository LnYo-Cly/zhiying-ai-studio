import type { Dispatch, SetStateAction } from "react";
import { matchCastToNodes } from "@/lib/zhiying/script-storyboard";
import type { SceneSection, WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-types";
import { dispatchCastNodeCreate } from "./canvas-quick-asset";

/**
 * 卡上生成 Cast 自动化（Boords Cast 模式；抽屉 confirmReview→applyCastAutomation
 * 的卡上对应）：确认落表后，castNames 自动匹配画布角色/参考图节点并入
 * characterRefs；未命中名自动建空 character 节点（不生成图、零积分）再挂引用。
 *
 * 与抽屉不同：此处是落表后的第二次写回——函数式按镜 id 只补 characterRefs
 * （独立快照），不覆盖确认与 enrich 之间用户的卡上编辑。
 */
export const SCRIPT_CAST_ENRICH_EVENT = "zhiying:script-cast-enrich";

export type ScriptCastEnrichDetail = {
  nodeId: WorkflowNodeId;
  scenes: SceneSection[];
};

export function dispatchScriptCastEnrich(nodeId: WorkflowNodeId, scenes: SceneSection[]) {
  window.dispatchEvent(new CustomEvent<ScriptCastEnrichDetail>(SCRIPT_CAST_ENRICH_EVENT, {
    detail: { nodeId, scenes },
  }));
}

/** 纯 reducer：按镜 id 把角色 id 并入 characterRefs（去重）；目标非 script 原样返回。 */
export function applyScriptCastRefs(
  workflow: WorkflowDocument,
  nodeId: WorkflowNodeId,
  refsByShotId: Record<string, string[]>,
): WorkflowDocument {
  const target = workflow.nodes.find((node) => node.id === nodeId);
  if (!target || target.kind !== "script" || target.content?.kind !== "script" || !("scenes" in target.content)) {
    return workflow;
  }
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => {
      if (node.id !== nodeId || node.content?.kind !== "script" || !("scenes" in node.content)) return node;
      return {
        ...node,
        content: {
          ...node.content,
          scenes: node.content.scenes.map((scene) => ({
            ...scene,
            shots: scene.shots.map((shot) => {
              const extra = refsByShotId[shot.id];
              return extra?.length
                ? { ...shot, characterRefs: [...new Set([...shot.characterRefs, ...extra])] }
                : shot;
            }),
          })),
        },
      };
    }),
  };
}

export function attachScriptCastEnrichListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot?: (label?: string) => void;
  setBanner?: (message: string) => void;
}) {
  const onEnrich = async (event: Event) => {
    const detail = (event as CustomEvent<ScriptCastEnrichDetail>).detail;
    if (!detail?.nodeId || !Array.isArray(detail.scenes) || !detail.scenes.length) return;
    // 候选污染防御（同抽屉 renderNodePanel）：本 script 已 spawn 的 result 媒体节点不进候选。
    const spawnedIds = new Set(
      args.workflow.edges
        .filter((e) => e.kind === "result" && e.source.nodeId === detail.nodeId)
        .map((e) => e.target.nodeId),
    );
    const characterNodes = args.workflow.nodes.filter(
      (n) => (n.kind === "character" || (n.kind === "image" && n.content?.kind === "image")) && !spawnedIds.has(n.id),
    );
    const { byShotId, unmatched } = matchCastToNodes(detail.scenes, characterNodes);
    if (!Object.keys(byShotId).length && !unmatched.length) return;
    const createdByName: Record<string, string> = {};
    for (const name of unmatched) {
      const created = await dispatchCastNodeCreate(detail.nodeId, name);
      if (created) createdByName[name] = created;
    }
    const refsByShotId: Record<string, string[]> = {};
    for (const scene of detail.scenes) {
      for (const shot of scene.shots) {
        const ids = [
          ...(byShotId[shot.id] ?? []),
          ...(shot.castNames ?? []).map((n) => createdByName[n]).filter((id): id is string => Boolean(id)),
        ];
        if (ids.length) refsByShotId[shot.id] = [...new Set(ids)];
      }
    }
    if (!Object.keys(refsByShotId).length) return;
    args.pushCanvasSnapshot?.();
    args.setWorkflow((current) => applyScriptCastRefs(current, detail.nodeId, refsByShotId));
    args.setBanner?.(`已关联 ${Object.keys(refsByShotId).length} 个镜头的角色引用。`);
  };
  window.addEventListener(SCRIPT_CAST_ENRICH_EVENT, onEnrich);
  return () => window.removeEventListener(SCRIPT_CAST_ENRICH_EVENT, onEnrich);
}
