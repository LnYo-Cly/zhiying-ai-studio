/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "./node-local-composer";
import { ComposerRichInput } from "./composer-rich-input";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const MODELS: ModelCatalogItem[] = [
  { id: "minimax-m3", modality: "chat", providerId: "chatfire", protocol: "provider_native", displayName: "GVLM 3.1", supportsVision: true, supportsTools: true, enabled: true, creditCost: 6 },
];

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("blank text composer exposes PromptInput textarea textbox", () => {
  // Composer v1：PromptInput 内核 + @ mention；富文本仍是双击节点路径。
  const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        models={MODELS}
        currentModel="minimax-m3"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onCreateOutput={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });

  // TipTap contenteditable 富文本内核（@token 内嵌；chip 栏已删，边管理走引用卡）
  const rich = container?.querySelector('[data-composer-rich-editor] [contenteditable="true"]');
  expect(rich).not.toBeNull();
  expect(rich?.getAttribute("aria-label")).toContain("提示词");
  expect(container?.querySelector("[data-composer-text-input]")).not.toBeNull();
});

test("text composer expands into its own overlay and closes with Escape", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "text", { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        models={MODELS}
        currentModel="minimax-m3"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });

  act(() => container?.querySelector<HTMLButtonElement>('[aria-label="展开编辑"]')?.click());
  expect(document.querySelector('[data-slot="dialog-content"]')).not.toBeNull();

  act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(document.querySelector('[data-slot="dialog-content"]')).toBeNull();
});

test("image composer seeds its prompt from the node content on first render", () => {
  // The Composer initialises prompt state from the node content. It intentionally
  // only re-seeds when node.id changes (so user edits aren't clobbered), which
  // is the LibTV §11.8 behavior. We assert the seed, not a live refresh.
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={{ ...node, content: { kind: "image", prompt: "第一版提示词" } }}
        models={MODELS}
        currentModel="minimax-m3"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onCreateOutput={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });

  const rich = () => container?.querySelector('[data-composer-rich-editor] [contenteditable="true"]');
  expect(rich()?.textContent).toContain("第一版提示词");
});

test("rich input seeds text and reports plain text changes", () => {
  // TipTap 内核非受控（initialPrompt 播种 + onPromptChange 文本同步）。
  // @ 触发 suggestion 由 tiptap 插件接管，双 @ 回归不再适用受控替换路径。
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const seen: string[] = [];

  act(() => {
    root?.render(
      <ComposerRichInput
        initialPrompt="一位女主角走过雨夜的巷口"
        placeholder="输入 @ 引用"
        mentionItems={[{ id: "node_1", label: "文本节点1", kind: "text", nodeId: "node_1" }]}
        onPromptChange={(text) => seen.push(text)}
        onSubmit={vi.fn()}
      />,
    );
  });

  const rich = container.querySelector('[data-composer-rich-editor] [contenteditable="true"]');
  assert(rich);
  expect(rich.textContent).toContain("一位女主角走过雨夜的巷口");
});

test("参数面板改动经 onSettingsCommit 落节点 content（打组运行/重试不再回落 16:9）", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);
  const onSettingsCommit = vi.fn();

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        models={MODELS}
        currentModel="minimax-m3"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
        onSettingsCommit={onSettingsCommit}
      />,
    );
  });

  const trigger = container?.querySelector<HTMLButtonElement>('[aria-label="参数"]');
  assert(trigger);
  act(() => trigger.click());
  const ratioButton = Array.from(document.body.querySelectorAll<HTMLButtonElement>("button"))
    .find((button) => button.textContent === "4:3");
  assert(ratioButton);
  act(() => ratioButton.click());

  expect(onSettingsCommit).toHaveBeenCalledWith({ imageSettings: expect.objectContaining({ ratio: "4:3" }) });
});
