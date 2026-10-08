/** @vitest-environment jsdom */

/**
 * 显示类叶子（markdown / svg / html / chart）的交互回归。
 *
 * 此前这些叶子只有浏览器人工点击证据，函数覆盖率 18–56%，改坏不会有人发现。
 * 这里把「点哪个按钮 → 出现什么 DOM / 派发什么事件」固化成断言。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { DISPLAY_NODE_CONTENT_EVENT, type DisplayNodeContentDetail } from "@/lib/zhiying/display-nodes";
import { MarkdownNodeLeaf } from "./markdown-node-leaf";
import { SvgNodeLeaf } from "./svg-node-leaf";
import { HtmlNodeLeaf } from "./html-node-leaf";
import { ChartNodeLeaf } from "./chart-node-leaf";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const downloadSpy = vi.fn();
vi.mock("@/lib/zhiying/display-nodes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/zhiying/display-nodes")>();
  return { ...actual, downloadTextFile: (...args: unknown[]) => downloadSpy(...args) };
});

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  downloadSpy.mockClear();
});

function makeNode(kind: Parameters<typeof addWorkflowNode>[1], data?: Record<string, unknown>, title?: string): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 }, {
    ...(data ? { content: { kind, data } as NodeContent } : {}),
    ...(title ? { title } : {}),
  });
  return result.workflow.nodes.at(-1)!;
}

const noop = () => {};
const byLabel = (host: HTMLElement, label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLButtonElement | null;

// ---------- markdown：预览 ↔ 源码 ----------

test("markdown 默认预览，点「源码」切源码视图，点「预览」切回", () => {
  const host = render(<MarkdownNodeLeaf node={makeNode("markdown", { source: "# 标题\n正文" })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-md-preview]"), "默认应渲染预览");
  assert.equal(host.querySelector("[data-md-source]"), null);

  act(() => byLabel(host, "源码")!.click());
  assert.ok(host.querySelector("[data-md-source]"), "切源码后应出现源码视图");
  assert.equal(host.querySelector("[data-md-preview]"), null);

  act(() => byLabel(host, "预览")!.click());
  assert.ok(host.querySelector("[data-md-preview]"));
  assert.equal(host.querySelector("[data-md-source]"), null);
});

test("markdown 工具栏 active 态跟随当前视图", () => {
  const host = render(<MarkdownNodeLeaf node={makeNode("markdown", { source: "x" })} onTryAction={noop} />);
  assert.equal(byLabel(host, "预览")!.getAttribute("aria-pressed"), "true");
  assert.equal(byLabel(host, "源码")!.getAttribute("aria-pressed"), "false");
  act(() => byLabel(host, "源码")!.click());
  assert.equal(byLabel(host, "源码")!.getAttribute("aria-pressed"), "true");
});

test("markdown 点「编辑」进入源码编辑态", () => {
  const host = render(<MarkdownNodeLeaf node={makeNode("markdown", { source: "x" })} onTryAction={noop} />);
  act(() => byLabel(host, "编辑")!.click());
  assert.ok(host.querySelector("[data-source-editor]"), "编辑后应出现源码编辑器");
});

test("markdown 空内容渲染空态而非空白", () => {
  const host = render(<MarkdownNodeLeaf node={makeNode("markdown")} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-node-empty]"));
});

// ---------- svg：预览 / 源码 / 导出 ----------

test("svg 点「源码」切源码视图，点「预览」切回矢量预览", () => {
  const host = render(<SvgNodeLeaf node={makeNode("svg", { source: '<svg xmlns="http://www.w3.org/2000/svg"/>' })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-svg-preview]"));
  act(() => byLabel(host, "源码")!.click());
  assert.ok(host.querySelector("[data-svg-source]"));
  assert.equal(host.querySelector("[data-svg-preview]"), null);
});

test("svg「导出 SVG」带文件名与 mime 调下载", () => {
  const host = render(<SvgNodeLeaf node={makeNode("svg", { source: "<svg/>" }, "分镜矢量")} onTryAction={noop} />);
  act(() => byLabel(host, "导出 SVG")!.click());
  assert.equal(downloadSpy.mock.calls.length, 1);
  const [fileName, text, mime] = downloadSpy.mock.calls[0]!;
  assert.equal(fileName, "分镜矢量.svg");
  assert.equal(text, "<svg/>");
  assert.equal(mime, "image/svg+xml");
});

test("svg 空源码渲染空态", () => {
  const host = render(<SvgNodeLeaf node={makeNode("svg")} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-node-empty]"));
});

// ---------- html：沙箱隔离 ----------

test("html 预览 iframe 是裸 sandbox（无 token，脚本/表单/同源全禁）", () => {
  const host = render(<HtmlNodeLeaf node={makeNode("html", { source: "<h1>hi</h1>" })} onTryAction={noop} />);
  const frame = host.querySelector("iframe");
  assert.ok(frame, "应渲染 iframe");
  assert.equal(frame!.getAttribute("sandbox"), "");
});

test("html 点「源码」切源码视图", () => {
  const host = render(<HtmlNodeLeaf node={makeNode("html", { source: "<h1>hi</h1>" })} onTryAction={noop} />);
  act(() => byLabel(host, "源码")!.click());
  assert.ok(host.querySelector("[data-html-source]"));
});

test("html 空源码渲染空态", () => {
  const host = render(<HtmlNodeLeaf node={makeNode("html")} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-node-empty]"));
});

// ---------- chart：柱/折线切换与失败态 ----------

function captureDisplayEvents(): { detail: DisplayNodeContentDetail[]; stop: () => void } {
  const detail: DisplayNodeContentDetail[] = [];
  const listener = (event: Event) => detail.push((event as CustomEvent<DisplayNodeContentDetail>).detail);
  window.addEventListener(DISPLAY_NODE_CONTENT_EVENT, listener);
  return { detail, stop: () => window.removeEventListener(DISPLAY_NODE_CONTENT_EVENT, listener) };
}

test("chart 点「折线图」派发 chartType=line 的展示内容补丁", () => {
  const node = makeNode("chart", { source: "开场,12\n高潮,45", chartType: "bar" });
  const host = render(<ChartNodeLeaf node={node} onTryAction={noop} />);
  const captured = captureDisplayEvents();
  act(() => byLabel(host, "折线图")!.click());
  captured.stop();
  assert.equal(captured.detail.length, 1);
  assert.deepEqual(captured.detail[0]!.data, { chartType: "line" });
  assert.equal(captured.detail[0]!.nodeId, node.id);
});

test("chart 当前类型由 content.data.chartType 决定 active 态", () => {
  const bar = render(<ChartNodeLeaf node={makeNode("chart", { source: "a,1", chartType: "bar" })} onTryAction={noop} />);
  assert.equal(byLabel(bar, "柱状图")!.getAttribute("aria-pressed"), "true");
  const line = render(<ChartNodeLeaf node={makeNode("chart", { source: "a,1", chartType: "line" })} onTryAction={noop} />);
  assert.equal(byLabel(line, "折线图")!.getAttribute("aria-pressed"), "true");
  assert.equal(byLabel(line, "柱状图")!.getAttribute("aria-pressed"), "false");
});

test("chart 全部行不可解析时呈现失败态并给出原因，不静默吞", () => {
  const host = render(<ChartNodeLeaf node={makeNode("chart", { source: "这不是数值行", chartType: "bar" })} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-node-error]"), "应呈现失败态");
  assert.match(host.textContent ?? "", /无法解析/);
  assert.equal(host.querySelector("[data-chart-state]"), null);
});

test("chart 部分行不可解析时仍出图，并告警列出被跳过的行号", () => {
  const host = render(<ChartNodeLeaf node={makeNode("chart", { source: "开场,12\n坏行\n高潮,45", chartType: "bar" })} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-chart-state]")?.getAttribute("data-chart-state"), "ready");
  const warning = host.querySelector("[data-chart-warning]");
  assert.ok(warning, "应给出跳过告警");
  assert.match(warning!.textContent ?? "", /2/);
});

test("chart 空数据渲染空态", () => {
  const host = render(<ChartNodeLeaf node={makeNode("chart")} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-node-empty]"));
});
