import type { Dispatch, SetStateAction } from "react";
import { listComposerModels, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, connectWorkflowNodes, createWorkflowId, type WorkflowDocument, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { DRAFT_VIDEO_QUALITY, pickDraftModel } from "@/components/canvas/node-local-composer-types";

/**
 * 剧本面板生成事件（zhiying:script-spawn，node-detail-drawer 派发）：
 * 在 script 节点下方 spawn 媒体节点 + result 边（note=shotId，scriptShotMedia
 * 按 note.includes(shotId) 回查候选），headless 提交后回发
 * zhiying:script-spawn-done { marker, nodeId }（drawer 的 Promise 据此 resolve）。
 * 单独成文件：canvas-node-media-actions.ts 已贴 300 行规模门禁。
 */
type ScriptSpawnDetail = {
  kind: "image" | "video" | "audio";
  prompt?: string;
  sourceAssetIds?: string[];
  /** 场景参考资产（角色之后、构图之前并入 sourceAssetIds）。 */
  sceneRefAssetId?: string;
  /** 构图参考资产（并入 sourceAssetIds 之后，独立字段供后端 DTO 识别）。 */
  compositionRefAssetIds?: string[];
  firstFrameAssetId?: string;
  /** 首尾帧模式的尾帧资产（slot last-frame）。 */
  lastFrameAssetId?: string;
  /** 多图参考模式的参考资产集合（slot reference）。 */
  referenceAssetIds?: string[];
  /** 参考视频模式的 motion 资产。 */
  motionAssetId?: string;
  generationType?: string;
  /** 视频批量草稿试拍优先（480P 低耗预览，满意后再在画布一键升正片）。 */
  draft?: boolean;
  /** 镜号（script-panel 侧 shot.number；缺省回落 shotId 尾 4 位旧形态）。 */
  number?: number;
  clientRequestId: string;
  shotId: string;
  sceneId: string;
  /** 角色音色绑定（audio：parameters.audio.voice / referenceAssetId，配音链真实消费）。 */
  voice?: string;
  voiceReferenceAssetId?: string;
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

/** video 模式 references 组装（T2）：首帧/尾帧/多图参考/motion 各按 slot 映射。 */
function videoReferences(nodeId: string, detail: ScriptSpawnDetail): ComposerDraft["references"] {
  if (detail.kind !== "video") return [];
  return [
    ...(detail.firstFrameAssetId ? [{ referenceId: `${nodeId}_ff`, sourceNodeId: nodeId, sourceNodeKind: "image" as const, slot: "first-frame" as const, ordinal: 1, assetId: detail.firstFrameAssetId }] : []),
    ...(detail.lastFrameAssetId ? [{ referenceId: `${nodeId}_lf`, sourceNodeId: nodeId, sourceNodeKind: "image" as const, slot: "last-frame" as const, ordinal: 2, assetId: detail.lastFrameAssetId }] : []),
    ...(detail.referenceAssetIds ?? []).map((assetId, i) => ({ referenceId: `${nodeId}_ref${i}`, sourceNodeId: nodeId, sourceNodeKind: "image" as const, slot: "reference" as const, ordinal: 3 + i, assetId })),
    ...(detail.motionAssetId ? [{ referenceId: `${nodeId}_motion`, sourceNodeId: nodeId, sourceNodeKind: "video" as const, slot: "motion" as const, ordinal: 9, assetId: detail.motionAssetId }] : []),
  ];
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
    // 画幅全链路继承：script content.aspectRatio（G1），缺省 16:9
    const scriptContent = scriptNode.content?.kind === "script" && "scenes" in scriptNode.content ? scriptNode.content : undefined;
    const ratio = scriptContent?.aspectRatio ?? "16:9";
    // 图变更（节点创建/连边/index 计算）全部在函数式更新内基于 current：
    // 并发 spawn（image 并发 2）不再共享过期快照——否则 index 相同同位置、后写覆盖前写丢节点。
    // nodeId 在块外预生成：quote/submit 链路需要同步持有（函数式更新内不能 await）。
    const nodeId = createWorkflowId("node") as WorkflowNodeId;
    const shotTitle = `镜头 ${detail.number != null ? `#${detail.number}` : detail.shotId.slice(-4)}`;
    args.setWorkflow((current) => {
      const target = current.nodes.find((node) => node.id === detail.scriptNodeId);
      if (!target) return current;
      // spawn 位置：script 节点下方两列交错垂直序列，index = 已有 result 边数。
      const index = current.edges.filter((edge) => edge.source.nodeId === detail.scriptNodeId && edge.kind === "result").length;
      const inserted = addWorkflowNode(current, detail.kind, {
        x: target.box.x + (index % 2 === 0 ? -180 : 180),
        y: target.box.y + target.box.height + 80 + index * 320,
      }, {
        title: `${shotTitle}${detail.kind === "audio" ? " 配音" : ""}`,
        status: "generating",
        content: detail.kind === "image" ? { kind: "image", prompt: detail.prompt }
          : detail.kind === "audio" ? { kind: "audio", text: detail.prompt }
            : { kind: "video", prompt: detail.prompt, ...(detail.draft ? { draft: true, finalQuality: "1080p" as const } : {}) },
      });
      if (!inserted.nodeId) return current;
      // addWorkflowNode 不支持注入 id：追加后覆写为预生成 id（不依赖 updater 执行时机）
      const renamed = inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, id: nodeId } : node);
      const wired = connectWorkflowNodes({ ...inserted.workflow, nodes: renamed }, detail.scriptNodeId as WorkflowNodeId, nodeId, "result");
      // connectWorkflowNodes 无 note 参数：result 边 note 覆写为 shotId（候选回查键）。
      return wired.edgeId
        ? { ...wired.workflow, edges: wired.workflow.edges.map((edge) => edge.id === wired.edgeId ? { ...edge, note: detail.shotId } : edge) }
        : wired.workflow;
    });
    args.setSelectedNodeId(nodeId);
    try {
      let modelId: string | undefined;
      let finalModelId: string | undefined;
      try {
        const models = await listComposerModels(detail.kind);
        const primary = models.find((model) => model.enabled);
        finalModelId = primary?.id;
        modelId = detail.kind === "video" && detail.draft
          ? (pickDraftModel(models, primary)?.id ?? primary?.id)
          : primary?.id;
      } catch { /* 沿用后端默认路由 */ }
      const isDraftVideo = detail.kind === "video" && detail.draft === true;
      // 源资产合并顺序：角色 refs → 场景参考 → 构图参考（audio 不带资产）
      const sourceAssetIds = detail.kind === "image"
        ? [...(detail.sourceAssetIds ?? []),
          ...(detail.sceneRefAssetId ? [detail.sceneRefAssetId] : []),
          ...(detail.compositionRefAssetIds ?? [])]
        : [];
      const draft: ComposerDraft = {
        schemaVersion: "1",
        projectId: args.workflow.projectId || "local-canvas",
        nodeId,
        nodeKind: detail.kind,
        modality: detail.kind,
        operation: "generate",
        prompt: detail.prompt,
        references: videoReferences(nodeId, detail),
        modelId,
        parameters: {
          generationType: detail.kind === "video" ? detail.generationType : undefined,
          draft: isDraftVideo ? true : undefined,
          finalModelId: isDraftVideo ? finalModelId : undefined,
          finalQuality: isDraftVideo ? "1080p" : undefined,
          image: detail.kind === "image"
            ? { ratio, resolution: "1k", count: 1, sourceAssetIds: sourceAssetIds.length ? sourceAssetIds : undefined }
            : undefined,
          video: detail.kind === "video" ? { ratio, ...(isDraftVideo ? { quality: DRAFT_VIDEO_QUALITY } : {}) } : undefined,
          // 角色音色绑定 → parameters.audio.{voice,referenceAssetId}（ComposerMediaGenerator 消费面）
          audio: detail.kind === "audio"
            ? { voice: detail.voice, referenceAssetId: detail.voiceReferenceAssetId }
            : undefined,
          autoValidateAssets: true,
          autoLinkReferences: true,
        },
        clientRequestId: detail.clientRequestId,
      };
      const quote = await quoteComposer(draft);
      const result = await submitComposer(quote.quoteId, draft);
      args.applyComposerSubmission(nodeId, result, draft.prompt ?? "");
      // 成功回写（G2/G6）：image → firstFrameNodeId + lastGenAssetIds（本次提交的源资产快照，
      // 卡片「引用已变」标记据此对比）；audio → audioNodeId。轮询终态由 workspace poller 接管。
      const writeBack = detail.kind === "image"
        ? { firstFrameNodeId: nodeId, lastGenAssetIds: sourceAssetIds }
        : detail.kind === "audio" ? { audioNodeId: nodeId } : null;
      if (writeBack) {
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
                  shots: scene.shots.map((shot) => shot.id === detail.shotId ? { ...shot, ...writeBack } : shot),
                })),
              },
            };
          }),
        }));
      }
      done(nodeId, result.submissionId);
    } catch (error) {
      args.setWorkflow((current) => ({
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, status: "error" as const } : node),
      }));
      args.setBanner("镜头生成提交失败：" + (error instanceof Error ? error.message : "请重试"));
      done(null);
    }
  };
  window.addEventListener("zhiying:script-spawn", onSpawn);
  return () => window.removeEventListener("zhiying:script-spawn", onSpawn);
}
