import { useCallback, useRef, type Dispatch, type SetStateAction } from "react";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createTextNodeContent,
  getRichTextDocument,
  getTextContentPlainText,
  markTextEditOpened,
  removeWorkflowEdge,
  serializeRichTextMarkdown,
  type NodeContent,
  type TryActionKind,
  type WorkflowDocument,
  type WorkflowEdgeId,
  type WorkflowNode,
  type WorkflowNodeId,
  type WorkflowPoint,
} from "@/lib/zhiying/workflow-model";
import { countNodeInputs, getConnectionBlockReason, nodeCapability } from "@/lib/zhiying/node-capability-registry";
import { downloadTextFile } from "@/lib/zhiying/display-nodes";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { isCanvasComposerNode, mergeComposerSettingsIntoContent, type ComposerSettingsPatch } from "@/components/canvas/node-local-composer-types";
import { applyLocalMediaFileImpl, createNodeFromFileImpl } from "./canvas-node-media-actions";
import { applyComposerSubmissionImpl, type ComposerSubmissionOptions } from "./canvas-composer-submission";
import { markImageAssetLoading } from "./canvas-image-asset-actions";
import { buildVideoPreset, buildReversePromptPreset } from "../canvas/preset-builders";
import { runSelectionGeneration } from "../canvas/run-selection-generation";
import { useCanvasEventListeners } from "./use-canvas-event-listeners";
import { computeOverlapShifts } from "@/lib/zhiying/node-overlap";

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  /** 协作 P1：本地乐观 apply + WS 广播。 */
  dispatchCollabOp?: (ops: readonly import("@/lib/zhiying/collab/collab-ops").CollabOp[]) => void;
  /** 协作 P1（批 2b）：listener 家族（spawn/编辑/资产生成）走 diff 桥实时化。 */
  setWorkflowSynced?: import("react").Dispatch<import("react").SetStateAction<WorkflowDocument>>;
  setSelectedNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setSelectedEdgeId: (value: null) => void;
  setComposerNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setEditingTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextNodeId: Dispatch<SetStateAction<WorkflowNodeId | null>>;
  setRichTextReturnMode: Dispatch<SetStateAction<"inline" | "preview" | null>>;
  setBanner: (value: string) => void;
  pushCanvasSnapshot: () => void;
  getNode: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => WorkflowNode | undefined;
  scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void;
};

export function useCanvasNodeActions({
  workflow,
  setWorkflow,
  dispatchCollabOp,
  setWorkflowSynced,
  setSelectedNodeId,
  setSelectedEdgeId,
  setComposerNodeId,
  setEditingTextNodeId,
  setRichTextNodeId,
  setRichTextReturnMode,
  setBanner,
  pushCanvasSnapshot,
  getNode,
  scrollNodesIntoView,
}: Args) {
  // 协作 P1 批 4：全部 content 编辑的统一漏斗走 diff 桥（content 整块 prop-patch 广播；
  // 分镜卡 shot 级 id: 寻址的细粒度化留 script-panel 专项）。生成态 echo 不经此路。
  const handleNodeContentChange = useCallback((nodeId: WorkflowNodeId, content: NodeContent) => {
    const normalizedContent = content.kind === "text" && content.document ? createTextNodeContent(content.document) : content;
    const setter = setWorkflowSynced ?? setWorkflow;
    setter((current) => ({
      ...current, updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        // 角色卡：设定图同步为节点封面（preview.assets），过期 URL 由 rehydrate 按 previewAssetId 重签。
        if (normalizedContent.kind === "character") {
          const cover = normalizedContent.profile.previewUrl?.trim();
          return {
            ...node,
            content: normalizedContent,
            preview: cover ? { ...node.preview, kind: "image" as const, assets: [cover] } : { ...node.preview, assets: [] },
            status: cover ? "success" as const : node.status,
          };
        }
        return { ...node, content: normalizedContent };
      }),
    }));
  }, [setWorkflow, setWorkflowSynced]);
  const handleComposerPromptCommit = useCallback((nodeId: WorkflowNodeId, prompt: string) => {
    const setter = setWorkflowSynced ?? setWorkflow;
    setter((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        if (node.kind === "image") {
          const content = node.content?.kind === "image" ? node.content : { kind: "image" as const };
          if (content.prompt === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, prompt } };
        }
        if (node.kind === "video") {
          const content = node.content?.kind === "video" ? node.content : { kind: "video" as const };
          if (content.prompt === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, prompt } };
        }
        if (node.kind === "audio") {
          const content = node.content?.kind === "audio" ? node.content : { kind: "audio" as const };
          if (content.text === prompt) return node;
          changed = true;
          return { ...node, content: { ...content, text: prompt } };
        }
        if (node.kind === "director" || node.kind === "smart-clip") {
          if (node.config.instruction === prompt) return node;
          changed = true;
          return { ...node, config: { ...node.config, instruction: prompt } };
        }
        return node;
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }, [setWorkflow, setWorkflowSynced]);

  // Composer 参数改动 → content：打组运行/重试/重拍按 content 重建请求，只留 Composer state 会回落默认值。
  const handleComposerSettingsCommit = useCallback((nodeId: WorkflowNodeId, patch: ComposerSettingsPatch) => {
    const setter = setWorkflowSynced ?? setWorkflow;
    setter((current) => {
      let changed = false;
      const nodes = current.nodes.map((node) => {
        if (node.id !== nodeId) return node;
        const content = mergeComposerSettingsIntoContent(node.content, node.kind, patch);
        if (content === node.content) return node;
        changed = true;
        return { ...node, content };
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }, [setWorkflow, setWorkflowSynced]);

  const applyComposerSubmission = useCallback((nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string, options?: ComposerSubmissionOptions) => {
    applyComposerSubmissionImpl({ workflow, setWorkflow, setComposerNodeId, setBanner }, nodeId, submission, prompt, options);
  }, [setBanner, setComposerNodeId, setWorkflow, workflow]);
  const retryComposerSubmission = useCallback((nodeId: WorkflowNodeId, imageIndex?: number) => {
    if (imageIndex !== undefined) markImageAssetLoading(setWorkflow, nodeId, imageIndex);
    void runSelectionGeneration({
      workflow,
      projectId: workflow.projectId,
      setBanner,
      applyComposerSubmission,
    }, [nodeId], imageIndex === undefined ? { includeText: true } : { imageCount: 1, imageIndex });
  }, [applyComposerSubmission, setBanner, setWorkflow, workflow]);
  const removeComposerReference = useCallback((edgeId: string) => {
    if (!workflow.edges.some((edge) => String(edge.id) === edgeId)) return;
    pushCanvasSnapshot();
    setWorkflow((current) => removeWorkflowEdge(current, edgeId as WorkflowEdgeId));
    setBanner("已移除当前引用，源节点保持不变。");
  }, [pushCanvasSnapshot, setBanner, setWorkflow, workflow.edges]);

  const addComposerReference = useCallback((sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => {
    if (!getNode(workflow, sourceNodeId) || !getNode(workflow, targetNodeId)) return;
    // I：注册表校验（自连/类型矩阵/重复/maxInputs）可能拒绝——把一行原因透出来，不报假成功。
    const blocked = getConnectionBlockReason(workflow, sourceNodeId, targetNodeId);
    if (blocked) { setBanner(blocked); return; }
    pushCanvasSnapshot();
    setWorkflow((current) => connectWorkflowNodes(current, sourceNodeId, targetNodeId, "reference").workflow);
    setBanner("已添加参考引用。");
  }, [getNode, pushCanvasSnapshot, setBanner, setWorkflow, workflow]);

  /** CMP-01: 资产库/角色库条目 → 复用或新建 image 节点并连到当前 Composer 节点。 */
  const addComposerReferenceFromAsset = useCallback((targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => {
    if (!getNode(workflow, targetNodeId)) return;
    // I：复用已存在源节点时走统一阻断原因；新建 image 源则先验「接受 image + 输入未满」。
    const existingSource = workflow.nodes.find((node) =>
      node.kind === "image"
      && (node.config?.assetId === item.assetId || (node.content?.kind === "image" && node.content.assetIds?.includes(item.assetId))),
    );
    const blocked = existingSource
      ? getConnectionBlockReason(workflow, existingSource.id, targetNodeId)
      : (() => {
        const targetCap = nodeCapability(getNode(workflow, targetNodeId)?.kind);
        if (!targetCap || !targetCap.accepts.includes("image")) return "目标节点不接受该类型输出。";
        if (countNodeInputs(workflow, targetNodeId) >= targetCap.maxInputs) return "目标节点输入已满。";
        return null;
      })();
    if (blocked) { setBanner(blocked); return; }
    pushCanvasSnapshot();
    setWorkflow((current) => {
      const target = getNode(current, targetNodeId);
      if (!target) return current;
      const existing = current.nodes.find((node) =>
        node.kind === "image"
        && (node.config?.assetId === item.assetId || (node.content?.kind === "image" && node.content.assetIds?.includes(item.assetId))),
      );
      let sourceId = existing?.id;
      let next = current;
      if (!sourceId) {
        const inserted = addWorkflowNode(
          current,
          "image",
          getSpawnPosition("image", target, current),
          {
            title: item.label.slice(0, 40) || "参考图",
            config: { assetId: item.assetId },
            status: "success",
            content: {
              kind: "image",
              url: item.previewUrl,
              urls: item.previewUrl ? [item.previewUrl] : undefined,
              assetIds: [item.assetId],
            },
          },
        );
        if (!inserted.nodeId) return current;
        sourceId = inserted.nodeId;
        next = inserted.workflow;
      }
      return connectWorkflowNodes(next, sourceId, targetNodeId, "reference").workflow;
    });
    setBanner(`已引用「${item.label}」。`);
  }, [getNode, pushCanvasSnapshot, setBanner, setWorkflow, workflow]);

  const beginInlineTextEdit = useCallback((nodeId: WorkflowNodeId) => {
    setWorkflow((current) => markTextEditOpened(current, nodeId));
    setComposerNodeId(null); setEditingTextNodeId(nodeId); setRichTextNodeId(null); setSelectedNodeId(nodeId);
    setBanner("已进入富文本编辑。按 Esc 退出，点展开进入全屏。");
  }, [setBanner, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setSelectedNodeId, setWorkflow]);

  const handleTryAction = useCallback((action: TryActionKind, nodeId: WorkflowNodeId) => {
    const sourceNodeId = nodeId;
    const node = getNode(workflow, nodeId);
    if (!node) return;
    if (action === "open-text-editor") beginInlineTextEdit(nodeId);
    else if (action === "open-composer") {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
    setComposerNodeId(isCanvasComposerNode(node) ? nodeId : null);
      setBanner("已打开生成面板。");
    } else if (action === "upload-media") {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      setComposerNodeId(null);
      window.dispatchEvent(new CustomEvent("zhiying:canvas-upload-media", { detail: { nodeId, kind: node.kind } }));
    } else if (action === "create-video" || action === "audio-to-video") buildVideoPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView });
    else if (action === "create-image") buildReversePromptPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView });
    else if (action === "create-audio") buildVideoPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView, kind: "audio" });
  }, [beginInlineTextEdit, getNode, pushCanvasSnapshot, scrollNodesIntoView, setBanner, setComposerNodeId, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);

  useCanvasEventListeners({ workflow, getNode, pushCanvasSnapshot, setWorkflow: setWorkflowSynced ?? setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, applyComposerSubmission });

  const mediaDeps = { workflow, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, pushCanvasSnapshot, getNode };
  const applyLocalMediaFile = useCallback((nodeId: WorkflowNodeId, file: File) => applyLocalMediaFileImpl(mediaDeps, nodeId, file), [mediaDeps]);
  const createNodeFromFile = useCallback((file: File, point?: WorkflowPoint) => createNodeFromFileImpl(mediaDeps, file, point), [mediaDeps]);

  const endInlineTextEdit = useCallback(() => setEditingTextNodeId(null), []);
  const expandInlineTextEdit = useCallback((nodeId: WorkflowNodeId) => { setRichTextReturnMode("preview"); setRichTextNodeId(nodeId); }, [setRichTextNodeId, setRichTextReturnMode]);
  const closeRichTextEdit = useCallback((returnMode: "inline" | "preview" | null) => { setRichTextNodeId(null); setRichTextReturnMode(null); if (returnMode === "preview") setEditingTextNodeId(null); }, [setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode]);

  const handleTitleRename = useCallback((nodeId: WorkflowNodeId, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (dispatchCollabOp && workflow.nodes.some((node) => node.id === nodeId && node.title !== trimmed)) {
      dispatchCollabOp([{ op: "prop-patch", nodeId, pointer: "/title", value: trimmed }]);
    } else {
      setWorkflow((current) => ({ ...current, updatedAt: new Date().toISOString(), nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, title: trimmed } : node) }));
    }
    setBanner(`已将节点重命名为 ${trimmed}。`);
  }, [dispatchCollabOp, workflow.nodes, setBanner, setWorkflow]);
  const downloadTextNode = useCallback((node: WorkflowNode) => {
    if (node.kind !== "text") return;
    const markdown = serializeRichTextMarkdown(getRichTextDocument(node.content?.kind === "text" ? node.content : undefined));
    if (!markdown.trim()) return;
    // 下载实现统一在 display-nodes.downloadTextFile（同一能力只留一个实现）。
    downloadTextFile(`${node.title || "文本节点"}.md`, markdown, "text/markdown");
    setBanner(`已下载 ${node.title} Markdown。`);
  }, [setBanner]);
  // 媒体定尺避让（D）：ref 保证回调身份稳定（它是 memo 卡片的 props），
  // 快照只在确认会产生变更时推一次——定尺+避让合成一条 undo 记录。
  const workflowRef = useRef(workflow);
  workflowRef.current = workflow;
  const pushSnapshotRef = useRef(pushCanvasSnapshot);
  pushSnapshotRef.current = pushCanvasSnapshot;
  /** 图片/视频内容按真实宽高比适配节点高度（宽 350 基准，200–720 clamp）；
   *  定尺同时把与新包围盒相交且水平重叠的邻居整体下推（相交高度+24px，单轮）。 */
  const adaptImageNodeBox = useCallback((nodeId: string, width: number, height: number) => {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    const nextHeight = Math.max(200, Math.min(720, Math.round(350 * height / width)));
    // 用最新 workflow 预判是否会产生变更，避免无操作时污染撤销栈。
    const target = workflowRef.current.nodes.find((item) => item.id === nodeId);
    if (!target || (target.kind !== "image" && target.kind !== "video")) return;
    const dimsRecorded = target.content && (target.content.kind === "image" || target.content.kind === "video") && target.content.width === width && target.content.height === height;
    if (target.box.width === 350 && target.box.height === nextHeight && dimsRecorded) return;
    pushSnapshotRef.current();
    setWorkflow((current: WorkflowDocument) => {
      const currentTarget = current.nodes.find((item) => item.id === nodeId);
      if (!currentTarget || (currentTarget.kind !== "image" && currentTarget.kind !== "video")) return current;
      const content = currentTarget.content;
      const newBox = { x: currentTarget.box.x, y: currentTarget.box.y, width: 350, height: nextHeight };
      const shifts = computeOverlapShifts(newBox, current.nodes, nodeId);
      return {
        ...current,
        nodes: current.nodes.map((item: WorkflowDocument["nodes"][number]) => {
          if (item.id === nodeId) {
            return { ...item, box: { ...item.box, width: 350, height: nextHeight }, content: content && (content.kind === "image" || content.kind === "video") ? { ...content, width, height } : content };
          }
          const dy = shifts.get(item.id);
          return dy ? { ...item, box: { ...item.box, y: item.box.y + dy } } : item;
        }),
      };
    });
  }, [setWorkflow]);

  return {
    adaptMediaNodeBox: adaptImageNodeBox,
    handleNodeContentChange, handleComposerPromptCommit, handleComposerSettingsCommit, applyComposerSubmission, retryComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset,
    handleTryAction, applyLocalMediaFile, createNodeFromFile, beginInlineTextEdit, endInlineTextEdit,
    expandInlineTextEdit, closeRichTextEdit, handleTitleRename, downloadTextNode, getTextContentPlainText,
  };
}
