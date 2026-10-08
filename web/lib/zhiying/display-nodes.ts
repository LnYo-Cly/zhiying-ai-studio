/**
 * 文本展示类节点（markdown / svg / html / chart）的批次私有内容模型与写回通道。
 *
 * 契约：shared-contract.md §4——批次私有 payload 挂在 NodeContent 最小分支
 * `{ kind; data?: Record<string, unknown> }` 的 `data` 上。
 * 写回：叶子组件无权拿到 onContentChange prop，沿用仓内既有节点动作的
 * window CustomEvent + attach*Listener 模式；监听器挂载由整合任务在
 * useCanvasEventListeners 中补一行（同 attachNodeRefineListener 等 14 处）。
 */

import type { Dispatch, SetStateAction } from "react";
import type { NodeContent, WorkflowDocument, WorkflowNode, WorkflowNodeId } from "./workflow-types";

export const DISPLAY_NODE_KINDS = ["markdown", "svg", "html", "chart"] as const;
export type DisplayNodeKind = (typeof DISPLAY_NODE_KINDS)[number];

export type ChartKind = "bar" | "line";

export function isDisplayNodeKind(kind: string): kind is DisplayNodeKind {
  return (DISPLAY_NODE_KINDS as readonly string[]).includes(kind);
}

/** 批次私有 payload 所在的最小 content 分支（shared-contract §4）。 */
type DisplayNodeContent = Extract<NodeContent, { data?: Record<string, unknown> }>;

/** content 存在、kind 与节点一致且属展示类时返回该分支，否则 undefined。 */
export function displayNodeContent(node: WorkflowNode): DisplayNodeContent | undefined {
  const content = node.content;
  return content && content.kind === node.kind && isDisplayNodeKind(content.kind) ? content as DisplayNodeContent : undefined;
}

/** 读取批次私有 payload；content 缺失或 kind 不匹配时返回空对象。 */
export function displayNodeData(node: WorkflowNode): Record<string, unknown> {
  return displayNodeContent(node)?.data ?? {};
}

/** 展示源码：data.source 非字符串（损坏 payload）返回 null，缺失返回 ""。 */
export function displayNodeSource(node: WorkflowNode): string | null {
  const data = displayNodeData(node);
  if (data.source === undefined) return "";
  return typeof data.source === "string" ? data.source : null;
}

/** produces:"text" 三兄弟的下游文本取值；chart 为查看型（produces:null）返回 ""。 */
export function displayNodeText(node: WorkflowNode): string {
  if (node.kind === "chart" || !isDisplayNodeKind(node.kind)) return "";
  return displayNodeSource(node) ?? "";
}

// ---- chart：文本数据 → 点序列 ----

export type ChartPoint = { label: string; value: number };

export type ChartParseResult = {
  points: ChartPoint[];
  /** 非空但解析失败的行号（1 起），叶子层据此展示失败态/告警条。 */
  invalidLines: number[];
};

const CHART_SEPARATOR = /[,,:\t]|：|\s+/;

/**
 * 文本数据解析：每行一个点，「标签<分隔符>数值」。分隔符取首个命中的
 * 英文逗号/中文逗号/冒号/制表符/空白；# 开头行视为注释跳过。
 * 数值用 Number() 严格解析——NaN 计入 invalidLines，不静默吞行。
 */
export function parseChartData(source: string): ChartParseResult {
  const points: ChartPoint[] = [];
  const invalidLines: number[] = [];
  source.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) return;
    const match = line.match(CHART_SEPARATOR);
    if (!match || match.index === undefined || match.index === 0) {
      invalidLines.push(index + 1);
      return;
    }
    const label = line.slice(0, match.index).trim();
    const value = Number(line.slice(match.index + match[0].length).trim());
    if (!label || !Number.isFinite(value)) {
      invalidLines.push(index + 1);
      return;
    }
    points.push({ label, value });
  });
  return { points, invalidLines };
}

export function chartTypeOf(node: WorkflowNode): ChartKind {
  return displayNodeData(node).chartType === "line" ? "line" : "bar";
}

// ---- svg：源码校验与预览装载 ----

/** 最小合法性：含 <svg 开标签且闭合（</svg> 或自闭合）。渲染走 <img data:> 天然隔离脚本。 */
export function svgSourceError(source: string): string | null {
  const trimmed = source.trim();
  if (!trimmed) return "SVG 源码为空。";
  if (!/<svg[\s/>]/i.test(trimmed)) return "缺少 <svg> 根元素。";
  if (!/<\/svg\s*>/i.test(trimmed) && !/\/>/.test(trimmed)) return "<svg> 标签未闭合。";
  return null;
}

/** <img> 加载的 SVG 不执行脚本、不进宿主 DOM——天然满足隔离预览。 */
export function svgDataUrl(source: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}

// ---- html：iframe sandbox 隔离预览 ----

/**
 * 包成完整文档喂给 iframe srcDoc；iframe 必须带裸 `sandbox` 属性（无 token），
 * 脚本/表单/弹窗/同源全部禁用——预览不得注入宿主。叶子层负责带 sandbox 渲染，
 * 本函数只产出文档串。
 */
export function htmlPreviewDocument(source: string): string {
  return [
    "<!doctype html><html><head><meta charset=\"utf-8\">",
    "<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">",
    "<style>html,body{margin:0;padding:8px;font:14px/1.6 system-ui,sans-serif;color:#222;background:#fff;overflow-wrap:break-word}img,video{max-width:100%}</style>",
    "</head><body>",
    source,
    "</body></html>",
  ].join("");
}

// ---- 导出 ----

/** 与 downloadTextNode（use-canvas-node-actions）同款的纯前端下载。 */
export function downloadTextFile(fileName: string, text: string, mimeType: string) {
  const url = URL.createObjectURL(new Blob([text], { type: `${mimeType};charset=utf-8` }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

// ---- 写回通道：CustomEvent + attach*Listener（同仓内节点动作模式） ----

export const DISPLAY_NODE_CONTENT_EVENT = "zhiying:display-node-content";

export type DisplayNodeContentDetail = {
  nodeId: WorkflowNodeId;
  /** 并入 content.data 的字段补丁（整量替换字段值，不做深合并）。 */
  data: Record<string, unknown>;
};

/** 叶子组件提交内容修改的唯一入口；监听挂载见 attachDisplayNodeContentListener。 */
export function dispatchDisplayNodeContent(nodeId: WorkflowNodeId, data: Record<string, unknown>) {
  window.dispatchEvent(new CustomEvent<DisplayNodeContentDetail>(DISPLAY_NODE_CONTENT_EVENT, {
    detail: { nodeId, data },
  }));
}

/** 纯 reducer：把 data 补丁并入目标展示节点的 content.data；非展示节点原样返回。 */
export function applyDisplayNodePatch(
  workflow: WorkflowDocument,
  nodeId: WorkflowNodeId,
  data: Record<string, unknown>,
): WorkflowDocument {
  const target = workflow.nodes.find((node) => node.id === nodeId);
  if (!target || !isDisplayNodeKind(target.kind)) return workflow;
  return {
    ...workflow,
    updatedAt: new Date().toISOString(),
    nodes: workflow.nodes.map((node) => {
      if (node.id !== nodeId) return node;
      return {
        ...node,
        status: node.status === "error" ? "success" as const : node.status,
        content: { kind: node.kind, data: { ...displayNodeData(node), ...data } } as NodeContent,
      };
    }),
  };
}

/**
 * 监听挂载（整合任务在 useCanvasEventListeners 里补一行调用）。
 * pushCanvasSnapshot 传入则先压撤销栈，保证编辑可撤销。
 */
export function attachDisplayNodeContentListener(args: {
  setWorkflow: Dispatch<SetStateAction<WorkflowDocument>>;
  pushCanvasSnapshot?: (label?: string) => void;
  setBanner?: (message: string) => void;
}) {
  const onContent = (event: Event) => {
    const detail = (event as CustomEvent<DisplayNodeContentDetail>).detail;
    if (!detail?.nodeId || typeof detail.data !== "object" || detail.data === null) return;
    args.pushCanvasSnapshot?.();
    args.setWorkflow((current) => applyDisplayNodePatch(current, detail.nodeId, detail.data));
  };
  window.addEventListener(DISPLAY_NODE_CONTENT_EVENT, onContent);
  return () => window.removeEventListener(DISPLAY_NODE_CONTENT_EVENT, onContent);
}
