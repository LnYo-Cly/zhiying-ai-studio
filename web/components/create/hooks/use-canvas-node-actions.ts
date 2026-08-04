import { useCallback, type Dispatch, type SetStateAction } from "react";
import {
  addWorkflowNode,
  createTextNodeContent,
  getRichTextDocument,
  getTextContentPlainText,
  markTextEditOpened,
  serializeRichTextMarkdown,
  type NodeContent,
  type TryActionKind,
  type WorkflowDocument,
  type WorkflowNode,
  type WorkflowNodeId,
} from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "../canvas/canvas-utils";
import { getNodeDisplayLabel } from "../canvas/director-desk-utils";
import { isLocalComposerNode } from "@/components/canvas/node-local-composer";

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
      ...current,
      updatedAt: new Date().toISOString(),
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

  const handleTryAction = useCallback((action: TryActionKind, nodeId: WorkflowNodeId) => {
    if (!getNode(workflow, nodeId)) return;
    if (action === "open-text-editor") beginInlineTextEdit(nodeId);
    else if (action === "create-video" || action === "audio-to-video") createComposerOutput(nodeId, "video", "");
    else if (action === "create-image") createComposerOutput(nodeId, "image", "");
    else if (action === "create-audio") createComposerOutput(nodeId, "audio", "");
  }, [createComposerOutput, getNode, workflow]);

  const beginInlineTextEdit = useCallback((nodeId: WorkflowNodeId) => {
    setWorkflow((current) => markTextEditOpened(current, nodeId));
    setComposerNodeId(null);
    setEditingTextNodeId(nodeId);
    setRichTextNodeId(null);
    setSelectedNodeId(nodeId);
    setBanner("已进入富文本编辑。按 Esc 退出，点展开进入全屏。");
  }, [setBanner, setComposerNodeId, setEditingTextNodeId, setRichTextNodeId, setSelectedNodeId, setWorkflow]);

  const endInlineTextEdit = useCallback(() => setEditingTextNodeId(null), [setEditingTextNodeId]);

  const expandInlineTextEdit = useCallback((nodeId: WorkflowNodeId) => {
    setRichTextReturnMode("preview");
    setRichTextNodeId(nodeId);
  }, [setRichTextNodeId, setRichTextReturnMode]);

  const closeRichTextEdit = useCallback((returnMode: "inline" | "preview" | null) => {
    setRichTextNodeId(null);
    setRichTextReturnMode(null);
    if (returnMode === "preview") setEditingTextNodeId(null);
  }, [setEditingTextNodeId, setRichTextNodeId, setRichTextReturnMode]);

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

  return { handleNodeContentChange, handleComposerPromptCommit, createComposerOutput, handleTryAction, beginInlineTextEdit, endInlineTextEdit, expandInlineTextEdit, closeRichTextEdit, handleTitleRename, downloadTextNode, getTextContentPlainText };
}
