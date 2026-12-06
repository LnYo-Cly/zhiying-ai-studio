/** @vitest-environment jsdom */

import { act, type ComponentType, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { WorkflowNodeLeafProps } from "@/components/create/canvas/workflow-node-preview";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { DISPLAY_NODE_CONTENT_EVENT, type DisplayNodeContentDetail } from "@/lib/zhiying/display-nodes";
import { ChartNodeLeaf } from "./chart-node-leaf";
import { HtmlNodeLeaf } from "./html-node-leaf";
import { MarkdownNodeLeaf } from "./markdown-node-leaf";
import { SvgNodeLeaf } from "./svg-node-leaf";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// streamdown 拖 shiki/mermaid 重链——叶子单测只验证「把 source 交给渲染器」这一事实。
vi.mock("@/components/ai-elements/message", () => ({
  MessageResponse: ({ children }: { children?: ReactNode }) => <div data-md-inner>{children}</div>,
}));

// recharts ResponsiveContainer 在 jsdom 量不到尺寸；stub 后断言「数据列与图型」真实送达。
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children?: ReactNode }) => <div data-rc>{children}</div>,
  BarChart: ({ data, children }: { data: unknown[]; children?: ReactNode }) => <div data-barchart data-count={data.length}>{children}</div>,
  LineChart: ({ data, children }: { data: unknown[]; children?: ReactNode }) => <div data-linechart data-count={data.length}>{children}</div>,
  Bar: () => null,
  Line: () => null,
  CartesianGrid: () => null,
  XAxis: () => null,
  YAxis: () => null,
  Tooltip: () => null,
}));

let container: HTMLDivElement | null = null;
let root: Root | null = null;
const captured: DisplayNodeContentDetail[] = [];
const onContent = (event: Event) => { captured.push((event as CustomEvent<DisplayNodeContentDetail>).detail); };

function mountLeaf(Leaf: ComponentType<WorkflowNodeLeafProps>, node: WorkflowNode) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => root!.render(<Leaf node={node} onTryAction={() => undefined} />));
  return container;
}

function nodeOf(kind: "markdown" | "svg" | "html" | "chart", data?: Record<string, unknown>): WorkflowNode {
  let workflow = createEmptyWorkflow();
  const result = addWorkflowNode(workflow, kind, { x: 0, y: 0 });
  workflow = result.workflow;
  const nodeId = result.nodeId as WorkflowNodeId;
  if (data !== undefined) {
    workflow = {
      ...workflow,
      nodes: workflow.nodes.map((node) => node.id === nodeId ? { ...node, content: { kind: node.kind, data } as NodeContent } : node),
    };
  }
  return workflow.nodes.find((n) => n.id === nodeId)!;
}

function clickButton(scope: ParentNode, label: string) {
  const button = Array.from(scope.querySelectorAll("button")).find((item) => (item.getAttribute("aria-label") ?? item.textContent ?? "").includes(label));
  if (!button) throw new Error(`button not found: ${label}`);
  act(() => button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
}

function commitEditor(scope: ParentNode, text: string) {
  const area = scope.querySelector("textarea");
  if (!area) throw new Error("editor textarea not found");
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(area, text);
    area.dispatchEvent(new Event("input", { bubbles: true }));
  });
  clickButton(scope, "保存");
}

beforeEach(() => {
  captured.length = 0;
  window.addEventListener(DISPLAY_NODE_CONTENT_EVENT, onContent);
});

afterEach(() => {
  window.removeEventListener(DISPLAY_NODE_CONTENT_EVENT, onContent);
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

describe("MarkdownNodeLeaf", () => {
  test("空态：引导语 + 编辑入口", () => {
    const scope = mountLeaf(MarkdownNodeLeaf, nodeOf("markdown"));
    expect(scope.querySelector("[data-node-empty]")).toBeTruthy();
    expect(scope.textContent).toContain("空 Markdown 文档");
  });

  test("内容态：源码交给 markdown 渲染器；可切源码视图且当前激活钮高亮", () => {
    const scope = mountLeaf(MarkdownNodeLeaf, nodeOf("markdown", { source: "# 标题" }));
    expect(scope.querySelector("[data-md-inner]")?.textContent).toBe("# 标题");
    expect(scope.querySelector('button[aria-label="预览"]')?.classList.contains("bg-surface-hover")).toBe(true);
    expect(scope.querySelector('button[aria-label="预览"]')?.classList.contains("ring-1")).toBe(true);
    expect(scope.querySelector('button[aria-label="源码"]')?.classList.contains("bg-surface-hover")).toBe(false);
    clickButton(scope, "源码");
    expect(scope.querySelector("[data-md-source]")?.textContent).toBe("# 标题");
    expect(scope.querySelector('button[aria-label="源码"]')?.classList.contains("bg-surface-hover")).toBe(true);
    expect(scope.querySelector('button[aria-label="源码"]')?.classList.contains("ring-1")).toBe(true);
  });

  test("编辑→保存经 display-node-content 事件写回 source", () => {
    const node = nodeOf("markdown", { source: "old" });
    const scope = mountLeaf(MarkdownNodeLeaf, node);
    clickButton(scope, "编辑");
    commitEditor(scope, "new body");
    expect(captured).toEqual([{ nodeId: node.id, data: { source: "new body" } }]);
  });

  test("失败态：source 非字符串 → 可见错误 + 清空可恢复", () => {
    const node = nodeOf("markdown", { source: 1 as unknown as string });
    const scope = mountLeaf(MarkdownNodeLeaf, node);
    expect(scope.querySelector("[data-node-error]")).toBeTruthy();
    clickButton(scope, "清空内容");
    expect(captured).toEqual([{ nodeId: node.id, data: { source: "" } }]);
  });
});

describe("SvgNodeLeaf", () => {
  test("空态 + 编辑入口", () => {
    const scope = mountLeaf(SvgNodeLeaf, nodeOf("svg"));
    expect(scope.querySelector("[data-node-empty]")).toBeTruthy();
  });

  test("内容态：<img data:URL> 隔离预览且配棋盘格背景；源码视图可看", () => {
    const scope = mountLeaf(SvgNodeLeaf, nodeOf("svg", { source: "<svg><rect/></svg>" }));
    const preview = scope.querySelector("[data-svg-preview]") as HTMLElement;
    expect(preview.classList.contains("bg-surface-deep/40")).toBe(true);
    expect(preview.style.backgroundSize).toBe("16px 16px");
    const img = preview.querySelector("img");
    expect(img?.getAttribute("src")).toContain("data:image/svg+xml");
    clickButton(scope, "源码");
    expect(scope.querySelector("[data-svg-source]")?.textContent).toBe("<svg><rect/></svg>");
  });

  test("失败态：非法 SVG 报具体原因，不空白不吞错", () => {
    const scope = mountLeaf(SvgNodeLeaf, nodeOf("svg", { source: "<svg><rect/" }));
    expect(scope.querySelector("[data-node-error]")).toBeTruthy();
    expect(scope.textContent).toContain("未闭合");
  });

  test("导出动作产出 .svg 下载", () => {
    const createUrl = vi.fn(() => "blob:mock");
    const revokeUrl = vi.fn();
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const scope = mountLeaf(SvgNodeLeaf, nodeOf("svg", { source: "<svg><rect/></svg>" }));
    clickButton(scope, "导出 SVG");
    expect(createUrl).toHaveBeenCalledOnce();
    expect(revokeUrl).toHaveBeenCalledWith("blob:mock");
  });

  test("编辑写回 source", () => {
    const node = nodeOf("svg");
    const scope = mountLeaf(SvgNodeLeaf, node);
    clickButton(scope, "编辑");
    commitEditor(scope, "<svg/>");
    expect(captured).toEqual([{ nodeId: node.id, data: { source: "<svg/>" } }]);
  });
});

describe("HtmlNodeLeaf", () => {
  test("内容态：iframe 裸 sandbox + srcDoc，宿主零注入", () => {
    const scope = mountLeaf(HtmlNodeLeaf, nodeOf("html", { source: "<p>hi</p>" }));
    const iframe = scope.querySelector("iframe[data-html-preview]");
    expect(iframe?.getAttribute("sandbox")).toBe("");
    expect(iframe?.getAttribute("srcdoc")).toContain("<p>hi</p>");
    expect(iframe?.getAttribute("srcdoc")).toContain("<!doctype html>");
  });

  test("空态与编辑写回", () => {
    const node = nodeOf("html");
    const scope = mountLeaf(HtmlNodeLeaf, node);
    expect(scope.querySelector("[data-node-empty]")).toBeTruthy();
    clickButton(scope, "编辑");
    commitEditor(scope, "<b>x</b>");
    expect(captured).toEqual([{ nodeId: node.id, data: { source: "<b>x</b>" } }]);
  });
});

describe("ChartNodeLeaf", () => {
  test("空态：格式引导 + 编辑入口", () => {
    const scope = mountLeaf(ChartNodeLeaf, nodeOf("chart"));
    expect(scope.querySelector("[data-node-empty]")).toBeTruthy();
    expect(scope.textContent).toContain("标签, 数值");
  });

  test("内容态：默认柱状图，解析行数真实送达", () => {
    const scope = mountLeaf(ChartNodeLeaf, nodeOf("chart", { source: "a,1\nb,2" }));
    expect(scope.querySelector("[data-chart-state='ready']")).toBeTruthy();
    expect(scope.querySelector("[data-barchart]")?.getAttribute("data-count")).toBe("2");
  });

  test("切折线：事件写回 chartType；持久化 line 时渲染折线", () => {
    const node = nodeOf("chart", { source: "a,1", chartType: "line" });
    const scope = mountLeaf(ChartNodeLeaf, node);
    expect(scope.querySelector("[data-linechart]")).toBeTruthy();
    clickButton(scope, "柱状图");
    expect(captured).toEqual([{ nodeId: node.id, data: { chartType: "bar" } }]);
  });

  test("失败态：全部行无法解析 → 错误可见可修复", () => {
    const scope = mountLeaf(ChartNodeLeaf, nodeOf("chart", { source: "坏行\n更坏" }));
    expect(scope.querySelector("[data-node-error]")).toBeTruthy();
    expect(scope.textContent).toContain("第 1、2 行");
  });

  test("部分坏行：图照画 + 告警条标行号", () => {
    const scope = mountLeaf(ChartNodeLeaf, nodeOf("chart", { source: "a,1\n坏行\nb,2" }));
    expect(scope.querySelector("[data-barchart]")?.getAttribute("data-count")).toBe("2");
    expect(scope.querySelector("[data-chart-warning]")?.textContent).toContain("第 2 行");
  });
});
