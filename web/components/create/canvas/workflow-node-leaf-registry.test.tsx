/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNodeTemplate, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { renderMiniPreview, workflowNodeLeafRenderers } from "./workflow-node-preview";
import { WORKFLOW_NODE_KINDS } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// 叶子走 next/dynamic 异步 chunk + 轮询；满载机器上会超过默认 5s，放宽本文件超时避免假红。
vi.setConfig({ testTimeout: 15000 });

const noop = () => {};

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

/**
 * 叶子走 next/dynamic：轮询到动态 chunk 解析挂载（断言回调通过）为止。
 * 按时长而非轮数等待：满载时 vite 转换 chunk 远超 50 个 tick，按轮数会在空 DOM 上假红。
 */
async function waitForRendered(assert: () => void): Promise<void> {
  const deadline = Date.now() + 12000;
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
