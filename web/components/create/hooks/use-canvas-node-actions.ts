import { useCallback, type Dispatch, type SetStateAction, useEffect } from "react";
import {
  addWorkflowNode,
  connectWorkflowNodes,
  createTextNodeContent,
  getRichTextDocument,
  getTextContentPlainText,
  markTextEditOpened,
  parseMarkdownToRichText,
  removeWorkflowEdge,
  serializeRichTextMarkdown,
  type NodeContent,
  type TryActionKind,
  type WorkflowDocument,
  type WorkflowEdgeId,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import type { ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { getNodeDisplayLabel } from "../canvas/director-desk-utils";
import { isLocalComposerNode } from "@/components/canvas/node-local-composer";
import { applyLocalMediaFileImpl, attachComposerEditIntentListener, attachImageEditListeners, attachSetPrimaryListener, createNodeFromFileImpl, hydrateSubmissionMedia, spawnEditResultNode } from "./canvas-node-media-actions";
import { attachQuickAssetListener, attachSaveReferenceListener } from "./canvas-quick-asset";
import { attachScriptSpawnListener } from "./canvas-script-spawn";
import { attachCapturePromoteListener } from "./canvas-capture-promote";
import { buildVideoPreset, buildReversePromptPreset } from "../canvas/preset-builders";

type Args = {
  workflow: WorkflowDocument;
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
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
  const handleNodeContentChange = useCallback((nodeId: WorkflowNodeId, content: NodeContent) => {
    const normalizedContent = content.kind === "text" && content.document ? createTextNodeContent(content.document) : content;
    setWorkflow((current) => ({
      ...current, updatedAt: new Date().toISOString(),
      nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, content: normalizedContent } : node),
    }));
  }, [setWorkflow]);
  const handleComposerPromptCommit = useCallback((nodeId: WorkflowNodeId, prompt: string) => {
    setWorkflow((current) => {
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
        return node;
      });
      return changed ? { ...current, updatedAt: new Date().toISOString(), nodes } : current;
    });
  }, [setWorkflow]);

  const applyComposerSubmission = useCallback((nodeId: WorkflowNodeId, submission: ComposerSubmission, prompt: string) => {
    const submitted = submission.status === "queued" || submission.status === "running" || submission.status === "succeeded";
    const hasTextResult = submission.status === "succeeded"
      && (Boolean(submission.result?.markdown?.trim()) || Boolean(submission.result?.richText));
    const assetIds = submission.result?.assetIds?.filter(Boolean) ?? [];
    setWorkflow((current) => {
      const target = current.nodes.find((node) => node.id === nodeId);
      if (!target) return current;
      const nextStatus = submission.status === "queued" || submission.status === "running"
        ? "generating"
        : submission.status === "succeeded" ? "success"
          : submission.status === "failed" ? "error"
            : submission.status === "cancelled" ? "default" : "default";
      let content = target.content;
      if (target.kind === "text" && (submission.status === "queued" || submission.status === "running")) {
        const existing = target.content?.kind === "text" ? target.content : { kind: "text" as const, body: "" };
        content = { ...existing, status: submission.status, progress: submission.progress ?? 0, submissionId: submission.submissionId };
      } else if (target.kind === "text" && submission.status === "succeeded") {
        const result = submission.result;
        if (result?.richText && typeof result.richText === "object") {
          content = { ...createTextNodeContent(result.richText as ReturnType<typeof getRichTextDocument>), status: submission.status, progress: submission.progress ?? 100, submissionId: submission.submissionId };
        } else if (result?.markdown?.trim()) {
          content = { ...createTextNodeContent(parseMarkdownToRichText(result.markdown)), status: submission.status, progress: submission.progress ?? 100, submissionId: submission.submissionId };
        }
      } else if (target.kind === "text" && (submission.status === "failed" || submission.status === "cancelled")) {
        const existing = target.content?.kind === "text" ? target.content : { kind: "text" as const, body: "" };
        content = { ...existing, status: submission.status, progress: submission.progress ?? 0, submissionId: submission.submissionId };
      } else if (target.kind === "image" || target.kind === "video" || target.kind === "audio") {
        const existing = (target.content?.kind === target.kind ? target.content : { kind: target.kind }) as NodeContent;
        content = {
          ...existing,
          ...(target.kind === "audio" ? { text: prompt } : { prompt }),
          taskId: submission.taskId,
          submissionId: submission.submissionId,
          status: submission.status,
          progress: submission.progress,
          assetIds: assetIds.length ? assetIds : (existing as { assetIds?: string[] }).assetIds,
        } as NodeContent;
      }
      // 轮询空转早退（同 handleComposerPromptCommit 的 changed 模式）：状态与内容快照
      // 都没变时保持引用不变，避免每 900ms 全树重渲 + 持续触发持久化 debounce。
      if (target.status === nextStatus && JSON.stringify(content) === JSON.stringify(target.content ?? null)) {
        return current;
      }
      return {
        ...current,
        updatedAt: new Date().toISOString(),
        nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, status: nextStatus, content } : node),
      };
    });
    // Close Composer once generation is handed to the workspace poller (or finished).
    if (submitted || submission.status === "cancelled") setComposerNodeId((current) => current === nodeId ? null : current);
    if (hasTextResult) setBanner("文本已生成并写回当前节点。");
    if (submission.status === "succeeded" && assetIds.length) {
      // 编辑结果落新节点（见 canvas-node-media-actions.spawnEditResultNode）。
      const source = workflow.nodes.find((item) => item.id === nodeId);
      const isEdit = Array.isArray(source?.config?.sourceAssetIds) && (source?.config?.sourceAssetIds as string[]).length > 0;
      if (isEdit && source) {
        const spawned = spawnEditResultNode(setWorkflow, workflow, nodeId, source.title);
        if (spawned) {
          hydrateSubmissionMedia({ workflow, setWorkflow, setBanner }, spawned as WorkflowNodeId, assetIds, prompt);
          setBanner("编辑结果已生成到新节点（原图保留）。");
          return;
        }
      }
      hydrateSubmissionMedia({ workflow, setWorkflow, setBanner }, nodeId, assetIds, prompt);
    }
  }, [setBanner, setComposerNodeId, setWorkflow, workflow]);
  const removeComposerReference = useCallback((edgeId: string) => {
    if (!workflow.edges.some((edge) => String(edge.id) === edgeId)) return;
    pushCanvasSnapshot();
    setWorkflow((current) => removeWorkflowEdge(current, edgeId as WorkflowEdgeId));
    setBanner("已移除当前引用，源节点保持不变。");
  }, [pushCanvasSnapshot, setBanner, setWorkflow, workflow.edges]);

  const addComposerReference = useCallback((sourceNodeId: WorkflowNodeId, targetNodeId: WorkflowNodeId) => {
    if (sourceNodeId === targetNodeId) return;
    if (!getNode(workflow, sourceNodeId) || !getNode(workflow, targetNodeId)) return;
    pushCanvasSnapshot();
    setWorkflow((current) => connectWorkflowNodes(current, sourceNodeId, targetNodeId, "reference").workflow);
    setBanner("已添加参考引用。");
  }, [getNode, pushCanvasSnapshot, setBanner, setWorkflow, workflow]);

  /** CMP-01: 资产库/角色库条目 → 复用或新建 image 节点并连到当前 Composer 节点。 */
  const addComposerReferenceFromAsset = useCallback((targetNodeId: WorkflowNodeId, item: { assetId: string; label: string; previewUrl?: string }) => {
    if (!getNode(workflow, targetNodeId)) return;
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

  const createComposerOutput = useCallback((sourceNodeId: WorkflowNodeId, kind: "image" | "video" | "audio", prompt: string) => {
    const sourceNode = getNode(workflow, sourceNodeId);
    if (!sourceNode) return;
    const inserted = addWorkflowNode(workflow, kind, getSpawnPosition(kind, sourceNode, workflow), { connectFromNodeId: sourceNode.id });
    if (!inserted.nodeId) return;
    pushCanvasSnapshot();
    const content: NodeContent = kind === "image" ? { kind: "image", prompt } : kind === "video" ? { kind: "video", prompt } : { kind: "audio", text: prompt };
    const next = { ...inserted.workflow, nodes: inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, content } : node) };
    const insertedNode = getNode(next, inserted.nodeId);
    setWorkflow(next);
    setSelectedNodeId(inserted.nodeId);
    setSelectedEdgeId(null);
    setComposerNodeId(isLocalComposerNode(insertedNode) ? inserted.nodeId : null);
    setBanner(`已创建并连接${getNodeDisplayLabel(kind)}节点，可继续配置后提交生成。`);
    scrollNodesIntoView(next, [sourceNode.id, inserted.nodeId]);
  }, [getNode, pushCanvasSnapshot, scrollNodesIntoView, setBanner, setComposerNodeId, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);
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
      setComposerNodeId(isLocalComposerNode(node) ? nodeId : null);
      setBanner("已打开生成面板。");
    } else if (action === "upload-media") {
      setSelectedNodeId(nodeId);
      setSelectedEdgeId(null);
      setComposerNodeId(null);
      window.dispatchEvent(new CustomEvent("zhiying:canvas-upload-media", { detail: { nodeId, kind: node.kind } }));
    } else if (action === "create-video" || action === "audio-to-video") buildVideoPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView });
    else if (action === "create-image") buildReversePromptPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView });
    else if (action === "create-audio") buildVideoPreset({ workflow, sourceNodeId, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, scrollNodesIntoView, kind: "audio" });
  }, [beginInlineTextEdit, createComposerOutput, getNode, pushCanvasSnapshot, scrollNodesIntoView, setBanner, setComposerNodeId, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);

  useEffect(() => attachComposerEditIntentListener({
    workflow, getNode, pushCanvasSnapshot, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner,
  }), [getNode, pushCanvasSnapshot, setBanner, setComposerNodeId, setSelectedEdgeId, setSelectedNodeId, setWorkflow, workflow]);
  useEffect(() => attachImageEditListeners({ workflow, projectId: workflow.projectId, setBanner, setWorkflow, applyComposerSubmission }), [setBanner, workflow]);
  useEffect(() => attachSetPrimaryListener({ setWorkflow }), [setWorkflow]);
  useEffect(() => {
    const offSpawn = attachScriptSpawnListener({ workflow, setWorkflow, setSelectedNodeId, setBanner, applyComposerSubmission });
    const offSave = attachSaveReferenceListener({ workflow, setWorkflow, setBanner });
    return () => { offSpawn(); offSave(); };
  }, [setBanner, workflow]);
  useEffect(() => attachQuickAssetListener({ workflow, setWorkflow, setBanner, applyComposerSubmission }), [setBanner, workflow]);
  useEffect(() => attachCapturePromoteListener({ workflow, setWorkflow, setBanner }), [setBanner, workflow]);

  const mediaDeps = { workflow, setWorkflow, setSelectedNodeId, setSelectedEdgeId, setComposerNodeId, setBanner, pushCanvasSnapshot, getNode };
  const applyLocalMediaFile = useCallback((nodeId: WorkflowNodeId, file: File) => applyLocalMediaFileImpl(mediaDeps, nodeId, file), [mediaDeps]);
  const createNodeFromFile = useCallback((file: File) => createNodeFromFileImpl(mediaDeps, file), [mediaDeps]);

  const endInlineTextEdit = useCallback(() => setEditingTextNodeId(null), []);
  const expandInlineTextEdit = useCallback((nodeId: WorkflowNodeId) => { setRichTextReturnMode("preview"); setRichTextNodeId(nodeId); }, [setRichTextNodeId, setRichTextReturnMode]);
  const closeRichTextEdit = useCallback((returnMode: "inline" | "preview" | null) => { setRichTextNodeId(null); setRichTextReturnMode(null); if (returnMode === "preview") setEditingTextNodeId(null); }, [setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode]);

  const handleTitleRename = useCallback((nodeId: WorkflowNodeId, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setWorkflow((current) => ({ ...current, updatedAt: new Date().toISOString(), nodes: current.nodes.map((node) => node.id === nodeId ? { ...node, title: trimmed } : node) }));
    setBanner(`已将节点重命名为 ${trimmed}。`);
  }, [setBanner, setWorkflow]);
  const downloadTextNode = useCallback((node: WorkflowNode) => {
    if (node.kind !== "text") return;
    const markdown = serializeRichTextMarkdown(getRichTextDocument(node.content?.kind === "text" ? node.content : undefined));
    if (!markdown.trim()) return;
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${node.title || "文本节点"}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    setBanner(`已下载 ${node.title} Markdown。`);
  }, [setBanner]);
  /** 图片内容按真实宽高比适配节点高度（宽 350 基准，200–720 clamp），只调一次。 */
  const adaptImageNodeBox = useCallback((nodeId: string, width: number, height: number) => {
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;
    setWorkflow((current: WorkflowDocument) => {
      const target = current.nodes.find((item) => item.id === nodeId);
      if (!target || (target.kind !== "image" && target.kind !== "video")) return current;
      const nextHeight = Math.max(200, Math.min(720, Math.round(350 * height / width)));
      const content = target.content;
      const dimsRecorded = content && (content.kind === "image" || content.kind === "video") && content.width === width && content.height === height;
      if (target.box.width === 350 && target.box.height === nextHeight && dimsRecorded) return current;
      return {
        ...current,
        nodes: current.nodes.map((item: WorkflowDocument["nodes"][number]) => item.id === nodeId
          ? { ...item, box: { ...item.box, width: 350, height: nextHeight }, content: content && (content.kind === "image" || content.kind === "video") ? { ...content, width, height } : content }
          : item),
      };
    });
  }, [setWorkflow]);

  return {
    adaptMediaNodeBox: adaptImageNodeBox,
    handleNodeContentChange, handleComposerPromptCommit, applyComposerSubmission, removeComposerReference, addComposerReference, addComposerReferenceFromAsset,
    createComposerOutput, handleTryAction, applyLocalMediaFile, createNodeFromFile, beginInlineTextEdit, endInlineTextEdit,
    expandInlineTextEdit, closeRichTextEdit, handleTitleRename, downloadTextNode, getTextContentPlainText,
  };
}
