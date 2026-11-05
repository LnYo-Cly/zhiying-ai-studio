/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNodeTemplate, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { renderMiniPreview, workflowNodeLeafRenderers } from "./workflow-node-preview";
import { WORKFLOW_NODE_KINDS } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// 叶子一律走 next/dynamic（见 nodes/leaf-registry.ts）。全量并行时 vite 首次转换
// 这 14 个 chunk 及其重依赖链（recharts / streamdown / mediabunny 等）可耗数秒，
// 若落在断言等待窗口里就会出现「空 DOM」假红。断言前把整条链转换+求值完，
// 渲染阶段的 dynamic import 直接命中已缓存模块；不 mock next/dynamic，动态边界仍被覆盖。
// 与 leaf-registry.ts 的 14 个 dynamic loader 一一对应；新增 kind 时「登记表覆盖 14 个」用例会先红。
// 必须写成静态字面量 import()：vite 只在此形式下把模块纳入转换图，变量路径会绕过预转换。
const LEAF_MODULE_LOADERS = [
  () => import("./nodes/script-batch/batch-table-node-leaf"),
  () => import("./nodes/display/chart-node-leaf"),
  () => import("./nodes/image/colorgrade-node-leaf"),
  () => import("./nodes/image/compare-node-leaf"),
  () => import("./nodes/skill-config/config-node-leaf"),
  () => import("./nodes/drawing/drawing-node-leaf"),
  () => import("./nodes/frame/frame-node-leaf"),
  () => import("./nodes/display/html-node-leaf"),
  () => import("./nodes/display/markdown-node-leaf"),
  () => import("./nodes/media/media-conversion-node"),
  () => import("./nodes/image/panorama-node-leaf"),
  () => import("./nodes/script-board/script-node-leaf"),
  () => import("./nodes/skill-config/skill-node-leaf"),
  () => import("./nodes/display/svg-node-leaf"),
];

beforeAll(async () => {
  // 顺序预热：并行 import 会把 14 条重依赖链同时压到 vite 转换队列，反而放大满载尖峰。
  for (const load of LEAF_MODULE_LOADERS) {
    await load();
  }
}, 120000);

// 叶子走 next/dynamic 异步 chunk + 轮询；预热后剩余只是 React.lazy 调度。
vi.setConfig({ testTimeout: 15000 });

const noop = () => {};

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

/** chunk 已在 beforeAll 预热；这里只等 React.lazy 的异步解析与 act 内的重渲染。 */
async function waitForRendered(assert: () => void): Promise<void> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    try {
      assert();
      return;
    } catch {
      await flush();
    }
  }
  assert();
}

function makeNode(kind: WorkflowNodeKind): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: 100, y: 100 }).workflow;
  return workflow.nodes.at(-1)!;
}

/** 本任务登记了叶子的新 kind（art-critique 无能力未登记，故不在列）。 */
const REGISTERED_KINDS = Object.keys(workflowNodeLeafRenderers) as WorkflowNodeKind[];

describe("整合接线：新 kind 走叶子渲染而非兜底", () => {
  let host: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });

  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  test("登记表覆盖 14 个新 kind，且全部属于白名单", () => {
    expect(REGISTERED_KINDS.length).toBe(14);
    for (const kind of REGISTERED_KINDS) {
      expect(WORKFLOW_NODE_KINDS).toContain(kind);
    }
  });

  test.each(REGISTERED_KINDS)("%s 渲染真实叶子，不落「未实现」兜底", async (kind) => {
    await act(async () => {
      root.render(<>{renderMiniPreview(makeNode(kind), getWorkflowNodeTemplate(kind), noop)}</>);
    });
    await waitForRendered(() => {
      expect(host.innerHTML).not.toBe("");
    });
    expect(host.querySelector("[data-node-unimplemented]")).toBeNull();
  });

  test("未登记的白名单 kind（art-critique）落兜底且文案明确", () => {
    expect(workflowNodeLeafRenderers["art-critique"]).toBeUndefined();
    act(() => {
      root.render(<>{renderMiniPreview(makeNode("art-critique"), getWorkflowNodeTemplate("art-critique"), noop)}</>);
    });
    expect(host.querySelector("[data-node-unimplemented]")).not.toBeNull();
    expect(host.textContent).toContain("内容预览未实现");
  });

  test("背板容器渲染容器提示，不是占位图", async () => {
    await act(async () => {
      root.render(<>{renderMiniPreview(makeNode("frame"), getWorkflowNodeTemplate("frame"), noop)}</>);
    });
    await waitForRendered(() => {
      expect(host.querySelector("[data-node-frame]")).not.toBeNull();
    });
    expect(host.textContent).toContain("拖动节点进此区域即可收纳");
  });
});

describe("形态对齐：新 kind 默认尺寸与影策 NODE_DEFAULT_SIZE 一致", () => {
  // 影策基准：.harness/tmp/yingce-canvas-0b1d5073 web/src/constant/canvas.ts
  const REFERENCE_SIZE: Record<string, [number, number]> = {
    drawing: [440, 300], frame: [760, 520], markdown: [420, 320], svg: [420, 320],
    html: [520, 380], panorama: [520, 300], compare: [520, 320], chart: [480, 320],
    colorgrade: [420, 360], "media-conversion": [480, 460], "batch-table": [1280, 560],
    skill: [360, 220], config: [480, 390], script: [920, 360],
  };

  test.each(Object.entries(REFERENCE_SIZE))("%s 默认尺寸对齐影策", (kind, [width, height]) => {
    const template = getWorkflowNodeTemplate(kind as WorkflowNodeKind);
    expect(template, `${kind} 模板存在`).toBeDefined();
    const box = template?.box;
    expect([box?.width, box?.height]).toEqual([width, height]);
  });
});
