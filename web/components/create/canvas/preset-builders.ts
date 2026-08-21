import type { NodeContent, NodeGroup, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { addWorkflowNode } from "@/lib/zhiying/workflow-model";
import { getSpawnPosition } from "./canvas-utils";

/** 预设构建依赖（来自 use-canvas-node-actions 的会话句柄）。 */
export type PresetContext = {
  workflow: WorkflowDocument;
  sourceNodeId: WorkflowNodeId;
  getNode: (workflow: WorkflowDocument, nodeId: WorkflowNodeId) => WorkflowNode | undefined;
  pushCanvasSnapshot: () => void;
  setWorkflow: (next: WorkflowDocument) => void;
  setSelectedNodeId: (id: WorkflowNodeId) => void;
  setSelectedEdgeId: (id: null) => void;
  setComposerNodeId: (id: WorkflowNodeId | null) => void;
  setBanner: (value: string) => void;
  scrollNodesIntoView: (workflow: WorkflowDocument, nodeIds: Iterable<WorkflowNodeId>) => void;
};

function makeGroup(title: string, nodeIds: WorkflowNodeId[]): NodeGroup {
  return { id: `grp_${Date.now().toString(36)}`, title, nodeIds, collapsed: false };
}

/** 文生视频/文字生音乐预设：源文本 → 媒体输出，包成「预设-」组（§11.8，可整体撤销）。 */
export function buildVideoPreset(ctx: PresetContext & { kind?: "video" | "audio" }) {
  const kind = ctx.kind ?? "video";
  const sourceNode = ctx.getNode(ctx.workflow, ctx.sourceNodeId);
  if (!sourceNode) return;
  const inserted = addWorkflowNode(ctx.workflow, kind, getSpawnPosition(kind, sourceNode, ctx.workflow), { connectFromNodeId: sourceNode.id });
  if (!inserted.nodeId) return;
  ctx.pushCanvasSnapshot();
  const content: NodeContent = kind === "video" ? { kind: "video", prompt: "" } : { kind: "audio", text: "" };
  const group = makeGroup(`预设-${kind === "video" ? "文生视频" : "文字生音乐"}`, [ctx.sourceNodeId, inserted.nodeId]);
  const next = { ...inserted.workflow, groups: [...(inserted.workflow.groups ?? []), group], updatedAt: new Date().toISOString(), nodes: inserted.workflow.nodes.map((node) => node.id === inserted.nodeId ? { ...node, content } : node) };
  ctx.setWorkflow(next);
  ctx.setSelectedNodeId(inserted.nodeId);
  ctx.setSelectedEdgeId(null);
  ctx.setComposerNodeId(inserted.nodeId);
  ctx.setBanner(`已创建 ${group.title} 分组：改写提示词后发送即可生成。`);
  ctx.scrollNodesIntoView(next, [ctx.sourceNodeId, inserted.nodeId]);
}

/** 图片反推提示词预设：图片节点 → 文本节点（图片→文本自动连线，§三.02）。 */
export function buildReversePromptPreset(ctx: PresetContext) {
  const sourceNode = ctx.getNode(ctx.workflow, ctx.sourceNodeId);
  if (!sourceNode) return;
  const inserted = addWorkflowNode(ctx.workflow, "text", getSpawnPosition("text", sourceNode, ctx.workflow), { connectFromNodeId: sourceNode.id });
  if (!inserted.nodeId) return;
  ctx.pushCanvasSnapshot();
  const group = makeGroup("预设-图片反推提示词", [ctx.sourceNodeId, inserted.nodeId]);
  const next = { ...inserted.workflow, groups: [...(inserted.workflow.groups ?? []), group], updatedAt: new Date().toISOString() };
  ctx.setWorkflow(next);
  ctx.setSelectedNodeId(inserted.nodeId);
  ctx.setSelectedEdgeId(null);
  ctx.setComposerNodeId(inserted.nodeId);
  ctx.setBanner("已创建 预设-图片反推提示词 分组：上传图片后发送即可反推。");
  ctx.scrollNodesIntoView(next, [ctx.sourceNodeId, inserted.nodeId]);
}
