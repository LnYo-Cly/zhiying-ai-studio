import type { WorkflowDocument, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import type { ShotQueueControls } from "./use-shot-queue";

/**
 * 卡上批量生成（对齐影策 StoryboardMiniPipeline）：
 * 卡头按钮只派事件，工作区层按当前 workflow 算出目标镜头，一次性喂给
 * 批量队列（与抽屉批量同引擎、同并发、同轮询）。
 * image = 无首帧镜头出分镜图；video = 有首帧镜头转视频（与抽屉批量同口径）。
 */
export const SCRIPT_BATCH_EVENT = "zhiying:script-batch-generate";

export type ScriptBatchKind = "image" | "video";

export function dispatchScriptBatch(nodeId: WorkflowNodeId, kind: ScriptBatchKind) {
  window.dispatchEvent(new CustomEvent<{ nodeId: WorkflowNodeId; kind: ScriptBatchKind }>(SCRIPT_BATCH_EVENT, {
    detail: { nodeId, kind },
  }));
}

export function attachScriptBatchListener(args: {
  workflow: WorkflowDocument;
  shotQueue: ShotQueueControls;
  setBanner: (message: string) => void;
}) {
  const onBatch = (event: Event) => {
    const detail = (event as CustomEvent<{ nodeId?: WorkflowNodeId; kind?: ScriptBatchKind }>).detail;
    if (!detail?.nodeId || (detail.kind !== "image" && detail.kind !== "video")) return;
    const node = args.workflow.nodes.find((n) => n.id === detail.nodeId);
    if (!node || node.kind !== "script" || node.content?.kind !== "script" || !("scenes" in node.content)) return;
    const wantVideo = detail.kind === "video";
    const tasks = node.content.scenes.flatMap((scene) =>
      scene.shots
        .filter((shot) => wantVideo ? Boolean(shot.firstFrameNodeId) : !shot.firstFrameNodeId)
        .map((shot) => ({ scriptNodeId: node.id as string, sceneId: scene.id, shotId: shot.id, kind: detail.kind! })),
    );
    if (!tasks.length) {
      args.setBanner(wantVideo ? "没有可转视频的镜头（需先出首帧）。" : "没有待生成的镜头（每镜已有首帧）。");
      return;
    }
    args.shotQueue.enqueue(tasks);
    args.setBanner(`已将 ${tasks.length} 个镜头加入批量队列。`);
  };
  window.addEventListener(SCRIPT_BATCH_EVENT, onBatch);
  return () => window.removeEventListener(SCRIPT_BATCH_EVENT, onBatch);
}
