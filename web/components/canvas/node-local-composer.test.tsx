/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "./node-local-composer";
import { ComposerTextInput } from "./composer-text-input";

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

test("blank text composer exposes a real contenteditable textbox", () => {
  // Composer v1 keeps prompt drafting in the Composer itself. Rich text editing
  // remains the separate node double-click path.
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

  const textbox = container?.querySelector<HTMLElement>('[role="textbox"]');
  expect(textbox).not.toBeNull();
  expect(textbox?.getAttribute("contenteditable")).toBe("true");
  expect(textbox?.getAttribute("data-placeholder")).toContain("写下你想讲的故事");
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
  expect(container?.querySelector('[data-composer-expanded]')).not.toBeNull();

  act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  expect(container?.querySelector('[data-composer-expanded]')).toBeNull();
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

  const input = () => container?.querySelector<HTMLTextAreaElement>(`[aria-label="${node.title} 提示词"]`);
  expect(input()?.value).toBe("第一版提示词");
});

test("mention selection replaces the trigger instead of producing a double at sign", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const onChange = vi.fn();

  act(() => {
    root?.render(
      <ComposerTextInput
        value=""
        placeholder="输入 @ 引用"
        mentions={[{ id: "node_1", label: "文本节点1", kind: "文本" }]}
        onChange={onChange}
        onSubmit={vi.fn()}
      />,
    );
  });

  const textbox = container.querySelector<HTMLElement>('[role="textbox"]');
  assert(textbox);
  act(() => {
    textbox.textContent = "@";
    const range = document.createRange();
    range.selectNodeContents(textbox);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);
    textbox.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "@" }));
  });

  const option = container.querySelector<HTMLButtonElement>('[role="option"]');
  assert(option);
  act(() => option.click());
  expect(textbox.textContent).toBe("@文本节点1 ");
  expect(textbox.textContent).not.toContain("@@");
});
