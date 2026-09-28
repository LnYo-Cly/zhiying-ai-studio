import type { Dispatch, SetStateAction } from "react";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 提示词表「创建视频节点」批量事件（zhiying:shot-node-batch，shots-prompt-table 派发）：
 * 逐镜在 script 节点下方批量 spawn 视频节点——真实 composer 语义：prompt/model/画幅/时长写进
 * 节点 content（composer 打开即预填、成片链读 settings.durationSeconds），不启动生成（零积分）。
 * script→video 建 result 边（note=shotId，workflowShotMedia 按 note.includes 回查「节点ID」列）；
 * 镜引用的角色/场景/构图节点 → reference 边（composer 参考槽自动拾取）。
 * 幂等：已有视频 result 节点的镜跳过；connectWorkflowNodes 自身按 (源,目标,kind) 去重。
 * 回执 zhiying:shot-node-batch-done {marker, created, nodeIds}。
 */
export type ShotNodeBatchItem = {
  sceneId: string;
  shotId: string;
  /** 镜号（节点标题「镜头 #N」，与 spawn 生成节点同一命名）。 */
  number?: number;
  prompt?: string;
  durationSeconds?: number;
  /** 引用画布节点（character/image/scene），逐镜建 reference 边。 */
  refNodeIds?: string[];
};

export type ShotNodeBatchInput = {
  items: ShotNodeBatchItem[];
  /** 批量栏选中的视频模型（写节点 content.model）。 */
  modelId?: string;
  /** 剧本画幅（写节点 content.settings.ratio）。 */
  ratio?: string;
};

type ShotNodeBatchDetail = ShotNodeBatchInput & { scriptNodeId: string; marker: string };

/** 派发批量建节点并等画布层回执（created/nodeIds）；30s 兜底返回 0。 */
export function dispatchShotNodeBatch(scriptNodeId: string, input: ShotNodeBatchInput): Promise<{ created: number; nodeIds: string[] }> {
  return new Promise((resolve) => {
    const marker = `shotbatch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const onDone = (e: Event) => {
      const detail = (e as CustomEvent<{ marker?: string; created?: number; nodeIds?: string[] }>).detail;
      if (detail?.marker !== marker) return;
      window.removeEventListener("zhiying:shot-node-batch-done", onDone);
      resolve({ created: detail.created ?? 0, nodeIds: detail.nodeIds ?? [] });
    };
    window.addEventListener("zhiying:shot-node-batch-done", onDone);
    window.dispatchEvent(new CustomEvent("zhiying:shot-node-batch", { detail: { ...input, scriptNodeId, marker } }));
    setTimeout(() => { window.removeEventListener("zhiying:shot-node-batch-done", onDone); resolve({ created: 0, nodeIds: [] }); }, 30_000);
  });
}

/** 纯函数本体：在 current 上批量落节点+边（listener 于函数式更新内调用，供测试直用）。 */
export function applyShotNodeBatch(
  workflow: WorkflowDocument,
  scriptNodeId: WorkflowNodeId,
  input: ShotNodeBatchInput,
): { workflow: WorkflowDocument; createdIds: WorkflowNodeId[] } {
  const scriptNode = workflow.nodes.find((node) => node.id === scriptNodeId);
  if (!scriptNode || !input.items?.length) return { workflow, createdIds: [] };
  let next = workflow;
  const createdIds: WorkflowNodeId[] = [];
  for (const item of input.items) {
    // 已有视频类 result 节点挂在此镜下 → 跳过（workflowShotMedia 同一 note.includes 键）
    const linked = next.edges.some((edge) =>
      edge.source.nodeId === scriptNodeId && edge.kind === "result" && (edge.note ?? "").includes(item.shotId)
      && next.nodes.some((node) => node.id === edge.target.nodeId && node.kind === "video"));
    if (linked) continue;
    // spawn 位置与 script-spawn 同约定：script 下方两列交错，index = 已有 result 边数
    const index = next.edges.filter((edge) => edge.source.nodeId === scriptNodeId && edge.kind === "result").length;
    const inserted = addWorkflowNode(next, "video", {
      x: scriptNode.box.x + (index % 2 === 0 ? -180 : 180),
      y: scriptNode.box.y + scriptNode.box.height + 80 + index * 320,
    }, {
      title: `镜头 ${item.number != null ? `#${item.number}` : item.shotId.slice(-4)}`,
      content: {
        kind: "video" as const,
        ...(item.prompt ? { prompt: item.prompt } : {}),
        ...(input.modelId ? { model: input.modelId } : {}),
        settings: {
          ...(input.ratio ? { ratio: input.ratio } : {}),
          ...(item.durationSeconds != null ? { durationSeconds: item.durationSeconds } : {}),
        },
      },
    });
    if (!inserted.nodeId) continue;
    next = inserted.workflow;
    const wired = connectWorkflowNodes(next, scriptNodeId, inserted.nodeId, "result");
    // connectWorkflowNodes 无 note 参数：result 边 note 覆写为 shotId（与 spawn 一致）
    next = wired.edgeId
      ? { ...wired.workflow, edges: wired.workflow.edges.map((edge) => edge.id === wired.edgeId ? { ...edge, note: item.shotId } : edge) }
      : wired.workflow;
    for (const refId of new Set(item.refNodeIds ?? [])) {
      next = connectWorkflowNodes(next, refId as WorkflowNodeId, inserted.nodeId, "reference").workflow;
    }
    createdIds.push(inserted.nodeId);
  }
  return { workflow: next, createdIds };
}

export function attachShotNodeBatchListener(args: {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setBanner: (message: string) => void;
}) {
  const onBatch = (event: Event) => {
    const detail = (event as CustomEvent<ShotNodeBatchDetail>).detail;
    if (!detail?.marker) return;
    const done = (createdIds: WorkflowNodeId[]) =>
      window.dispatchEvent(new CustomEvent("zhiying:shot-node-batch-done", { detail: { marker: detail.marker, created: createdIds.length, nodeIds: createdIds } }));
    if (!detail.scriptNodeId || !detail.items?.length) { done([]); return; }
    // 图变更走函数式更新：createdIds 由 updater 内纯函数整体赋值（StrictMode 双调用同输入同值，自幂等）
    let createdIds: WorkflowNodeId[] = [];
    args.setWorkflow((current) => {
      const applied = applyShotNodeBatch(current, detail.scriptNodeId as WorkflowNodeId, detail);
      createdIds = applied.createdIds;
      return applied.workflow;
    });
    if (createdIds.length) args.setBanner(`已创建 ${createdIds.length} 个视频节点并接入参考。`);
    done(createdIds);
  };
  window.addEventListener("zhiying:shot-node-batch", onBatch);
  return () => window.removeEventListener("zhiying:shot-node-batch", onBatch);
}
