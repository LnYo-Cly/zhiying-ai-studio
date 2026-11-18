/**
 * Y11a K5/K9 共享节点展示态写回：文本字号、背板颜色都存 content.data，
 * 走与 display-nodes 相同的 CustomEvent → reducer → setWorkflow 通道
 * （宿主挂的是 setWorkflowSynced，持久化/协作同步/撤销沿用既有链路）。
 */
import type { Dispatch, SetStateAction } from "react";
import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "./workflow-model";

// ---- K5 文本字号 ----

export const TEXT_FONT_SIZE_DEFAULT = 14;
export const TEXT_FONT_SIZE_MIN = 12;
export const TEXT_FONT_SIZE_MAX = 48;
export const TEXT_FONT_SIZE_STEP = 2;

export function readTextFontSize(node: WorkflowNode | undefined): number {
  const raw = node?.content?.kind === "text" ? node.content.data?.fontSize : undefined;
  return typeof raw === "number" && Number.isFinite(raw)
    ? Math.min(TEXT_FONT_SIZE_MAX, Math.max(TEXT_FONT_SIZE_MIN, raw))
    : TEXT_FONT_SIZE_DEFAULT;
}

/** 步进 2 并夹在 12–48；未设置时以当前默认 14 为基准。 */
export function stepFontSize(current: number | undefined, direction: "up" | "down"): number {
  const base = typeof current === "number" && Number.isFinite(current) ? current : TEXT_FONT_SIZE_DEFAULT;
  const next = base + (direction === "up" ? TEXT_FONT_SIZE_STEP : -TEXT_FONT_SIZE_STEP);
  return Math.min(TEXT_FONT_SIZE_MAX, Math.max(TEXT_FONT_SIZE_MIN, next));
}

// ---- K9 背板颜色 ----

/** 7 色（含默认无色）。固定色板：明暗主题下都可辨，不写死白字/白边。 */
export const FRAME_COLORS = [
  { id: "none", label: "无色", border: "", fill: "" },
  { id: "slate", label: "石板", border: "#64748b", fill: "rgba(100,116,139,.12)" },
  { id: "blue", label: "蓝", border: "#3b82f6", fill: "rgba(59,130,246,.12)" },
  { id: "teal", label: "青", border: "#0d9488", fill: "rgba(13,148,136,.12)" },
  { id: "amber", label: "琥珀", border: "#d97706", fill: "rgba(217,119,6,.12)" },
  { id: "rose", label: "玫红", border: "#e11d48", fill: "rgba(225,29,72,.12)" },
  { id: "violet", label: "紫", border: "#7c3aed", fill: "rgba(124,58,237,.12)" },
] as const;

export type FrameColorId = (typeof FRAME_COLORS)[number]["id"];

export function frameColorStyle(id: string): { borderColor?: string; backgroundColor?: string } | undefined {
  const color = FRAME_COLORS.find((item) => item.id === id);
  if (!color || color.id === "none") return undefined;
  return { borderColor: color.border, backgroundColor: color.fill };
}

export function readFrameColor(node: WorkflowNode | undefined): FrameColorId {
  const raw = node?.content?.kind === "frame" ? node.content.data?.color : undefined;
  return FRAME_COLORS.some((item) => item.id === raw) ? raw as FrameColorId : "none";
}

// ---- K11 文件夹 ----

export function isFolderNode(node: WorkflowNode | undefined): boolean {
  return node?.content?.kind === "frame" && node.content.data?.folder === true;
}

/** 文件夹折叠态存 content.data.folderCollapsed；普通背板仍读 config.collapsed。 */
export function readFolderCollapsed(node: WorkflowNode | undefined): boolean {
  if (!node || node.content?.kind !== "frame" || !isFolderNode(node)) return false;
  return node.content.data?.folderCollapsed === true;
}

// ---- 写回通道 ----

export const NODE_DATA_PATCH_EVENT = "zhiying:node-data-patch";

export type NodeDataPatchDetail = {
  nodeId: WorkflowNodeId;
  data: Record<string, unknown>;
};

export function dispatchNodeDataPatch(nodeId: WorkflowNodeId, data: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent<NodeDataPatchDetail>(NODE_DATA_PATCH_EVENT, {
    detail: { nodeId, data },
  }));
}

/** 把 data 补丁并入目标节点 content.data，保留既有字段（含 document/body/folder）。 */
export function applyNodeDataPatch(workflow: WorkflowDocument, nodeId: WorkflowNodeId, data: Record<string, unknown>): WorkflowDocument {
  const target = workflow.nodes.find((node) => node.id === nodeId);
  if (!target || target.locked === true || (target.kind !== "text" && target.kind !== "frame")) return workflow;
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => {
      if (node.id !== nodeId) return node;
      const content = node.content;
      const existing = content && "data" in content && content.data ? content.data : {};
      return {
        ...node,
        content: { ...content, kind: content?.kind ?? node.kind, data: { ...existing, ...data } } as NodeContent,
      };
    }),
  };
}

export function attachNodeDataPatchListener(args: {
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot?: (label?: string) => void;
  /** 读当前文档以判定锁定态；缺省（旧挂载点）不判锁，行为与引入守卫前一致。 */
  getWorkflow?: () => WorkflowDocument;
}) {
  const onPatch = (event: Event) => {
    const detail = (event as CustomEvent<NodeDataPatchDetail>).detail;
    if (!detail?.nodeId || typeof detail.data !== "object" || detail.data === null) return;
    // 锁定节点/不存在的目标是防误改边界：既不写回也不压空白撤销快照。
    const workflow = args.getWorkflow?.();
    if (workflow) {
      const target = workflow.nodes.find((node) => node.id === detail.nodeId);
      if (!target || target.locked === true) return;
    }
    args.pushCanvasSnapshot?.();
    args.setWorkflow((current) => applyNodeDataPatch(current, detail.nodeId, detail.data));
  };
  window.addEventListener(NODE_DATA_PATCH_EVENT, onPatch);
  return () => window.removeEventListener(NODE_DATA_PATCH_EVENT, onPatch);
}
