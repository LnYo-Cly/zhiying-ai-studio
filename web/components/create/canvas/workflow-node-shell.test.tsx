/** @vitest-environment jsdom */

import { act } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNodeTemplate, type WorkflowNode, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { renderMiniPreview } from "./workflow-node-preview";
import { WorkflowNodeCard } from "./workflow-node-card";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const noop = () => {};

function makeNode(kind: WorkflowNodeKind, overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), kind, { x: 100, y: 100 }).workflow;
  return { ...workflow.nodes.at(-1)!, ...overrides };
}

const CARD_PROPS = {
  selected: false,
  highlighted: false,
  connectionDraft: null,
  inputConnectable: true,
  outputConnectable: true,
  canvasZoom: 1,
  onSelect: noop,
  onFocusAgent: noop,
  onPortClick: noop,
  onPortPointerDown: noop,
  onDragStart: noop,
  onResizeStart: noop,
  onTryAction: noop,
  onTitleRename: noop,
};

describe("D 节点外壳与状态语法", () => {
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

  test("文本/图片/视频/音频空态共用同一实现（data-node-empty）", () => {
    for (const kind of ["text", "image", "video", "audio"] as const) {
      const node = makeNode(kind);
      const template = getWorkflowNodeTemplate(kind);
      act(() => root.render(<div>{renderMiniPreview(node, template, noop)}</div>));
      const empty = host.querySelector("[data-node-empty]");
      expect(empty, `${kind} 应渲染统一空态`).toBeTruthy();
      // 尝试项上限 3 条；动作按钮走统一行样式。
      expect(empty!.querySelectorAll("button").length).toBeLessThanOrEqual(3);
    }
  });

  test("标题常显：无 hover 门控，带 data-node-title 与重命名入口", () => {
    const node = makeNode("image", { title: "分镜图" });
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    const titleBar = host.querySelector("[data-node-title]");
    expect(titleBar).toBeTruthy();
    expect(titleBar!.textContent).toContain("分镜图");
    // 标题条本体不再有 hover 门控（铅笔重命名钮自身的 hover 显现不受此约束）。
    expect(titleBar!.querySelector(":scope > .opacity-0")).toBeNull();
    expect(titleBar!.firstElementChild!.className).not.toContain("opacity-0");
    expect(host.querySelector('[aria-label="重命名节点"]')).toBeTruthy();
    // 虚线下划线已移除
    expect(titleBar!.innerHTML).not.toContain("decoration-dashed");
  });

  test("缩放分级 CSS：far 隐藏标题，mid/far 空态只留图标", () => {
    const css = readFileSync(join(__dirname, "../../../app/globals.css"), "utf8");
    expect(css).toContain('[data-canvas-zoom-tier="far"] [data-node-title]');
    expect(css).toContain('[data-canvas-zoom-tier="mid"] [data-node-empty-actions]');
    expect(css).toContain('[data-canvas-zoom-tier="far"] [data-node-empty-actions]');
    // near 档不得隐藏标题
    expect(css).not.toContain('[data-canvas-zoom-tier="near"] [data-node-title]');
  });

  test("外壳：12px 圆角 + 1px 边框，idle 无投影；选中用强调色", () => {
    const node = makeNode("text");
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    const article = host.querySelector("article")!;
    expect(article.className).toContain("rounded-[12px]");
    expect(article.className).not.toContain("border-2");
    expect(article.className).not.toContain("border-accent-danger");
    expect(article.className).not.toContain("shadow");

    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} selected />));
    expect(host.querySelector("article")!.className).toContain("border-canvas-emphasis");
  });

  test("错误态：右上角标 + 底部一行重试条，不整卡刷红", () => {
    const node = makeNode("image", { status: "error", errorDetails: "额度不足" });
    act(() => root.render(<WorkflowNodeCard node={node} {...CARD_PROPS} />));
    expect(host.querySelector("[data-node-error-strip]")).toBeTruthy();
    expect(host.querySelector('[role="alert"]')?.textContent).toBe("额度不足");
    expect(host.querySelector('[aria-label="直接重试生成"]')).toBeTruthy();
    // 不允许整卡覆盖层；外壳不描红边。
    const article = host.querySelector("article")!;
    expect(article.className).not.toContain("accent-danger");
    expect(host.querySelector(".absolute.inset-0")).toBeNull();
  });
});
