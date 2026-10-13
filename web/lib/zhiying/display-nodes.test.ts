/** @vitest-environment jsdom */

import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode, type WorkflowNodeId } from "./workflow-model";
import {
  applyDisplayNodePatch,
  attachDisplayNodeContentListener,
  chartTypeOf,
  DISPLAY_NODE_CONTENT_EVENT,
  dispatchDisplayNodeContent,
  displayNodeSource,
  displayNodeText,
  htmlPreviewDocument,
  parseChartData,
  svgDataUrl,
  svgSourceError,
} from "./display-nodes";

function nodeWith(kind: "markdown" | "svg" | "html" | "chart" | "text", data?: Record<string, unknown>): { node: WorkflowNode; workflow: ReturnType<typeof createEmptyWorkflow> } {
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
  return { node: workflow.nodes.find((n) => n.id === nodeId)!, workflow };
}

describe("parseChartData", () => {
  test("解析「标签, 数值」行表，支持中英文分隔符与注释行", () => {
    const result = parseChartData("# 注释\n一月, 12\n二月：19\n三月\t7\n四月 3\n");
    expect(result.points).toEqual([
      { label: "一月", value: 12 },
      { label: "二月", value: 19 },
      { label: "三月", value: 7 },
      { label: "四月", value: 3 },
    ]);
    expect(result.invalidLines).toEqual([]);
  });

  test("非数值行计入 invalidLines 且不静默吞", () => {
    const result = parseChartData("一月, 12\n坏行\n三月, abc\n,5");
    expect(result.points).toEqual([{ label: "一月", value: 12 }]);
    expect(result.invalidLines).toEqual([2, 3, 4]);
  });

  test("全空与全坏输入返回空点列", () => {
    expect(parseChartData("").points).toEqual([]);
    expect(parseChartData("a\nb,c").points).toEqual([]);
    expect(parseChartData("a\nb,c").invalidLines).toEqual([1, 2]);
  });
});

describe("svgSourceError / svgDataUrl", () => {
  test("空源、缺根、未闭合分别报错；合法源通过", () => {
    expect(svgSourceError("")).toBeTruthy();
    expect(svgSourceError("<div/>")).toBeTruthy();
    expect(svgSourceError("<svg><rect/")).toBeTruthy();
    expect(svgSourceError("<svg><rect/></svg>")).toBeNull();
    expect(svgSourceError("<svg/>")).toBeNull();
  });

  test("svgDataUrl 产出 data:image/svg+xml 且含编码源", () => {
    const url = svgDataUrl("<svg><rect/></svg>");
    expect(url.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(url)).toContain("<svg><rect/></svg>");
  });
});

describe("htmlPreviewDocument", () => {
  test("包装为完整文档并内嵌源片段", () => {
    const doc = htmlPreviewDocument("<p>hi</p>");
    expect(doc).toContain("<!doctype html>");
    expect(doc).toContain("<meta charset=\"utf-8\">");
    expect(doc).toContain("<p>hi</p>");
  });
});

describe("displayNodeSource / displayNodeText", () => {
  test("无 content 返回空串；kind 不匹配返回空串", () => {
    const { node } = nodeWith("markdown");
    expect(displayNodeSource(node)).toBe("");
    expect(displayNodeText(node)).toBe("");
  });

  test("markdown/svg/html 的 produces:text 语义取 source；chart 恒为空", () => {
    const md = nodeWith("markdown", { source: "# hi" });
    expect(displayNodeSource(md.node)).toBe("# hi");
    expect(displayNodeText(md.node)).toBe("# hi");
    const chart = nodeWith("chart", { source: "a,1" });
    expect(displayNodeText(chart.node)).toBe("");
  });

  test("损坏 payload（source 非字符串）返回 null 由叶子层落失败态", () => {
    const { node } = nodeWith("svg", { source: 42 as unknown as string });
    expect(displayNodeSource(node)).toBeNull();
  });
});

describe("chartTypeOf", () => {
  test("缺省 bar；data.chartType=line 读回 line；非法值回退 bar", () => {
    expect(chartTypeOf(nodeWith("chart", { source: "a,1" }).node)).toBe("bar");
    expect(chartTypeOf(nodeWith("chart", { source: "a,1", chartType: "line" }).node)).toBe("line");
    expect(chartTypeOf(nodeWith("chart", { source: "a,1", chartType: "pie" }).node)).toBe("bar");
  });
});

describe("applyDisplayNodePatch", () => {
  test("并入 data、保留既有字段；无 content 时建 content", () => {
    const { node, workflow } = nodeWith("markdown", { source: "old", keep: 1 });
    const next = applyDisplayNodePatch(workflow, node.id, { source: "new" });
    const patched = next.nodes.find((n) => n.id === node.id)!;
    expect(patched.content).toMatchObject({ kind: "markdown", data: { source: "new", keep: 1 } });
    expect(next).not.toBe(workflow);
  });

  test("无 content 的节点补丁后获得最小 content 分支", () => {
    const { node, workflow } = nodeWith("html");
    const next = applyDisplayNodePatch(workflow, node.id, { source: "<b>x</b>" });
    const patched = next.nodes.find((n) => n.id === node.id)!;
    expect(patched.content).toMatchObject({ kind: "html", data: { source: "<b>x</b>" } });
  });

  test("非展示 kind 与未知 nodeId 原样返回", () => {
    const { node, workflow } = nodeWith("text");
    expect(applyDisplayNodePatch(workflow, node.id, { source: "x" })).toBe(workflow);
    expect(applyDisplayNodePatch(workflow, "node_missing" as WorkflowNodeId, { source: "x" })).toBe(workflow);
  });

  test("error 状态节点写回后复位为 success（失败可恢复）", () => {
    const { node, workflow } = nodeWith("svg", { source: "<svg/>" });
    const errored = { ...workflow, nodes: workflow.nodes.map((n) => n.id === node.id ? { ...n, status: "error" as const } : n) };
    const next = applyDisplayNodePatch(errored, node.id, { source: "<svg><rect/></svg>" });
    expect(next.nodes.find((n) => n.id === node.id)!.status).toBe("success");
  });
});

describe("dispatchDisplayNodeContent + attachDisplayNodeContentListener", () => {
  test("事件经监听器写入 workflow；快照回调先于 mutation", () => {
    const { node, workflow } = nodeWith("markdown", { source: "old" });
    let current = workflow;
    const order: string[] = [];
    const detach = attachDisplayNodeContentListener({
      setWorkflow: (fn) => { order.push("set"); current = typeof fn === "function" ? fn(current) : fn; },
      pushCanvasSnapshot: () => order.push("snapshot"),
    });
    dispatchDisplayNodeContent(node.id, { source: "new" });
    expect(order).toEqual(["snapshot", "set"]);
    expect(current.nodes.find((n) => n.id === node.id)!.content).toMatchObject({ data: { source: "new" } });
    detach();
    dispatchDisplayNodeContent(node.id, { source: "after-detach" });
    expect(current.nodes.find((n) => n.id === node.id)!.content).toMatchObject({ data: { source: "new" } });
  });

  test("畸形 detail 不触发 mutation", () => {
    let called = 0;
    const detach = attachDisplayNodeContentListener({ setWorkflow: () => { called += 1; } });
    window.dispatchEvent(new CustomEvent(DISPLAY_NODE_CONTENT_EVENT, { detail: { nodeId: "n1", data: null } }));
    window.dispatchEvent(new CustomEvent(DISPLAY_NODE_CONTENT_EVENT, { detail: {} }));
    expect(called).toBe(0);
    detach();
  });
});
