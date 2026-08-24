import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, connectWorkflowNodes, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";

/**
 * 剧本面板生成事件（zhiying:script-spawn，node-detail-drawer 派发）：
 * 在 script 节点下方 spawn 媒体节点 + result 边（note=shotId，scriptShotMedia
 * 按 note.includes(shotId) 回查候选），headless 提交后回发
 * zhiying:script-spawn-done { marker, nodeId }（drawer 的 Promise 据此 resolve）。
 * 单独成文件：canvas-node-media-actions.ts 已贴 300 行规模门禁。
 */
type ScriptSpawnDetail = {
  kind: "image" | "video";
  prompt?: string;
  sourceAssetIds?: string[];
  /** 构图参考资产（并入 sourceAssetIds 之后，独立字段供后端 DTO 识别）。 */
  compositionRefAssetId?: string;
  firstFrameAssetId?: string;
  generationType?: string;
  clientRequestId: string;
  shotId: string;
  sceneId: string;
  scriptNodeId: string;
  marker: string;
};

/** 派发侧输入（marker/scriptNodeId 由 dispatch 填）。 */
export type ScriptSpawnInput = Omit<ScriptSpawnDetail, "marker" | "scriptNodeId">;

/**
 * 派发生成事件并等待画布层回执（nodeId + submissionId）。
 * 抽屉单镜（makeScriptSpawn）与批量队列共用；90s 兜底超时返回 null。
 */
export function dispatchScriptSpawn(scriptNodeId: string, input: ScriptSpawnInput): Promise<{ nodeId: string | null; submissionId?: string }> {
  return new Promise((resolve) => {
    const marker = `spawn_${input.clientRequestId}`;
    const onDone = (e: Event) => {
      const detail = (e as CustomEvent<{ marker?: string; nodeId?: string; submissionId?: string }>).detail;
      if (detail?.marker !== marker) return;
      window.removeEventListener("zhiying:script-spawn-done", onDone);
      resolve({ nodeId: detail.nodeId ?? null, submissionId: detail.submissionId });
    };
    window.addEventListener("zhiying:script-spawn-done", onDone);
    window.dispatchEvent(new CustomEvent("zhiying:script-spawn", { detail: { ...input, scriptNodeId, marker } }));
    setTimeout(() => { window.removeEventListener("zhiying:script-spawn-done", onDone); resolve({ nodeId: null }); }, 90_000);
  });
}

type ScriptSpawnArgs = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setBanner: (message: string) => void;
  applyComposerSubmission: (nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => void;
};

export function attachScriptSpawnListener(args: ScriptSpawnArgs) {
  const onSpawn = async (event: Event) => {
    const detail = (event as CustomEvent<ScriptSpawnDetail>).detail;
    if (!detail?.marker) return;
    // 任何失败路径都立刻回发 done(null)，drawer 侧不必等 90s 超时兜底。
    const done = (nodeId: WorkflowNodeId | null, submissionId?: string) =>
      window.dispatchEvent(new CustomEvent("zhiying:script-spawn-done", { detail: { marker: detail.marker, nodeId, submissionId } }));
    if (!detail.scriptNodeId || !detail.shotId) { done(null); return; }
    const scriptNode = args.workflow.nodes.find((node) => node.id === detail.scriptNodeId);
    if (!scriptNode) { done(null); return; }
    // spawn 位置：script 节点下方两列交错垂直序列，index = 已有 result 边数。
    const index = args.workflow.edges.filter((edge) => edge.source.nodeId === detail.scriptNodeId && edge.kind === "result").length;
    const inserted = addWorkflowNode(args.workflow, detail.kind, {
      x: scriptNode.box.x + (index % 2 === 0 ? -180 : 180),
      y: scriptNode.box.y + scriptNode.box.height + 80 + index * 320,
    }, {
      title: `镜头 ${detail.shotId.slice(-4)}`,
      status: "generating",
      content: detail.kind === "image" ? { kind: "image", prompt: detail.prompt } : { kind: "video", prompt: detail.prompt },
    });
    if (!inserted.nodeId) { done(null); return; }
    const wired = connectWorkflowNodes(inserted.workflow, detail.scriptNodeId as WorkflowNodeId, inserted.nodeId, "result");
    // connectWorkflowNodes 无 note 参数：result 边 note 覆写为 shotId（候选回查键）。
    args.setWorkflow(wired.edgeId
      ? { ...wired.workflow, edges: wired.workflow.edges.map((edge) => edge.id === wired.edgeId ? { ...edge, note: detail.shotId } : edge) }
      : wired.workflow);
    args.setSelectedNodeId(inserted.nodeId);
    try {
      let modelId: string | undefined;
      try {
        const models = await listComposerModels(detail.kind);
        modelId = models.find((model) => model.enabled)?.id;
      } catch { /* 沿用后端默认路由 */ }
      // 构图参考资产跟在角色 refs 之后并入 sourceAssetIds
      const sourceAssetIds = [...(detail.sourceAssetIds ?? []), ...(detail.kind === "image" && detail.compositionRefAssetId ? [detail.compositionRefAssetId] : [])];
      const draft: ComposerDraft = {
        schemaVersion: "1",
        projectId: args.workflow.projectId || "local-canvas",
        nodeId: inserted.nodeId,
        nodeKind: detail.kind,
        modality: detail.kind,
        operation: "generate",
        prompt: detail.prompt,
        references: detail.kind === "video" && detail.firstFrameAssetId
          ? [{ referenceId: `${inserted.nodeId}_ff`, sourceNodeId: inserted.nodeId, sourceNodeKind: "image", slot: "first-frame", ordinal: 1, assetId: detail.firstFrameAssetId }]
          : [],
        modelId,
        parameters: {
          generationType: detail.kind === "video" ? detail.generationType : undefined,
          image: detail.kind === "image"
            ? { ratio: "16:9", resolution: "1k", count: 1, sourceAssetIds: sourceAssetIds.length ? sourceAssetIds : undefined }
            : undefined,
          autoValidateAssets: true,
          autoLinkReferences: true,
        },
        clientRequestId: detail.clientRequestId,
      };
      const quote = await quoteComposer(draft);
      const result = await submitComposer(quote.quoteId, draft);
      args.applyComposerSubmission(inserted.nodeId, result, draft.prompt ?? "");
      // 首帧成功回写：script.content 里该 shot 的 firstFrameNodeId 指向 spawn 节点
      // （卡片进度/候选选中态据此点亮）。轮询终态由 workspace poller 接管，
      // 这里写的是「生成中节点」id，完成后媒体渲染即替换。
      if (detail.kind === "image") {
        args.setWorkflow((current) => ({
          ...current,
          nodes: current.nodes.map((node) => {
            if (node.id !== detail.scriptNodeId || node.content?.kind !== "script" || !("scenes" in node.content)) return node;
            return {
              ...node,
              content: {
                ...node.content,
                scenes: node.content.scenes.map((scene) => ({
                  ...scene,
                  shots: scene.shots.map((shot) => shot.id === detail.shotId ? { ...shot, firstFrameNodeId: inserted.nodeId } : shot),
                })),
              },
            };
          }),
        }));
      }
      done(inserted.nodeId, result.submissionId);
    } catch (error) {
      args.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === inserted.nodeId ? { ...node, status: "error" as const } : node),
      }));
      args.setBanner("镜头生成提交失败：" + (error instanceof Error ? error.message : "请重试"));
      done(null);
    }
  };
  window.addEventListener("zhiying:script-spawn", onSpawn);
  return () => window.removeEventListener("zhiying:script-spawn", onSpawn);
}
