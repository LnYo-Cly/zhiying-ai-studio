/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "./node-local-composer";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("blank text composer exposes real downstream creation entries", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);

  const onOpenTextEditor = vi.fn();
  const onCreateOutput = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        onClose={vi.fn()}
        onOpenTextEditor={onOpenTextEditor}
        onOpenDetails={vi.fn()}
        onPromptCommit={vi.fn()}
        onCreateOutput={onCreateOutput}
      />,
    );
  });

  const click = (title: string) => act(() => (container?.querySelector(`[title="${title}"]`) as HTMLButtonElement).click());
  click("手写");
  click("生成视频");
  click("图片提示词");
  click("音频");

  expect(onOpenTextEditor).toHaveBeenCalledTimes(1);
  expect(onCreateOutput).toHaveBeenNthCalledWith(1, "video", "");
  expect(onCreateOutput).toHaveBeenNthCalledWith(2, "image", "");
  expect(onCreateOutput).toHaveBeenNthCalledWith(3, "audio", "");
});

test("composer refreshes a selected output prompt after an external update", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  const render = (prompt: string) => root?.render(
    <NodeLocalComposer
      node={{ ...node, content: { kind: "image", prompt } }}
      onClose={vi.fn()}
      onOpenTextEditor={vi.fn()}
      onOpenDetails={vi.fn()}
      onPromptCommit={vi.fn()}
      onCreateOutput={vi.fn()}
    />,
  );

  act(() => render("第一版提示词"));
  const input = () => container?.querySelector<HTMLInputElement>(`[aria-label="${node.title} 提示词"]`);
  expect(input()?.value).toBe("第一版提示词");

  act(() => render("第二版提示词"));
  expect(input()?.value).toBe("第二版提示词");
});
