/** @vitest-environment jsdom */

/**
 * 详情抽屉 data 钩子回归：data-node-detail-drawer 必须落在 DOM 上（Sheet Root
 * 是 context 不渲染元素，之前挂错位置导致探针永远查不到）。
 * 用 smart-clip 节点渲染（占位面板，最轻量）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { NodeDetailDrawer } from "./node-detail-drawer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

test("data-node-detail-drawer 落在 DOM 上", async () => {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "smart-clip", { x: 0, y: 0 }).workflow;
  const node = workflow.nodes.at(-1)!;
  const noop = () => {};
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  await act(async () => {
    root.render(
      <NodeDetailDrawer
        node={node}
        workflow={workflow}
        onClose={noop}
        onContentChange={noop}
        onLocateNode={noop}
        onDirectorRouteChange={noop}
        onOpenDirectorDesk={noop}
      />,
    );
  });
  hosts.push({ host, root });
  const drawer = document.querySelector("[data-node-detail-drawer]");
  assert.ok(drawer, "抽屉 data 钩子应落在 DOM 上");
  const badge = [...drawer!.querySelectorAll("span")].find((el) => el.textContent === "智能剪辑");
  assert.ok(badge?.classList.contains("bg-surface-hover"), "浅色主题下节点类型徽标应与抽屉底色有对比");
  assert.ok(badge?.classList.contains("border-line-soft"));
});
