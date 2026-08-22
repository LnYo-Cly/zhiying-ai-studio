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

  const textbox = container?.querySelector<HTMLTextAreaElement>("textarea[aria-label]");
  expect(textbox).not.toBeNull();
  // §9.4：占位是覆盖层（ComposerInputArea），不再是 textarea 属性
  expect(container?.querySelector("[data-composer-input-area] p")?.textContent).toContain("写下你想讲的故事");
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

  const input = () => container?.querySelector<HTMLTextAreaElement>(`[aria-label="${node.title} 提示词"]`);
  expect(input()?.value).toBe("第一版提示词");
});

test("mention selection replaces the trigger instead of producing a double at sign", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  let value = "@";
  const onChange = vi.fn((next: string) => { value = next; });

  const renderInput = () => {
    act(() => {
      root?.render(
        <ComposerTextInput
          value={value}
          placeholder="输入 @ 引用"
          mentions={[{ id: "node_1", label: "文本节点1", kind: "文本" }]}
          onChange={onChange}
          onSubmit={vi.fn()}
        />,
      );
    });
  };
  renderInput();

  const textarea = container.querySelector<HTMLTextAreaElement>("textarea");
  assert(textarea);
  act(() => {
    textarea.value = "@";
    textarea.setSelectionRange(1, 1);
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
    // trigger controlled onChange path
    const nativeInputValueSetter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")?.set;
    nativeInputValueSetter?.call(textarea, "@");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  // open list by change with caret after @
  act(() => {
    onChange("@");
    value = "@";
    renderInput();
    const el = container!.querySelector<HTMLTextAreaElement>("textarea")!;
    el.focus();
    el.setSelectionRange(1, 1);
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "@", bubbles: true }));
  });
  // simulate typing that opens mention: call onChange from component via React change
  act(() => {
    const el = container!.querySelector<HTMLTextAreaElement>("textarea")!;
    const tracker = el as HTMLTextAreaElement & { _valueTracker?: { setValue: (v: string) => void } };
    tracker._valueTracker?.setValue("");
    el.value = "@";
    el.setSelectionRange(1, 1);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  renderInput();
  // Force mention open by rendering with value that has @ and clicking option after key
  act(() => {
    const el = container!.querySelector<HTMLTextAreaElement>("textarea")!;
    el.dispatchEvent(new KeyboardEvent("keydown", { key: "@", bubbles: true }));
  });
  let option = container.querySelector<HTMLButtonElement>('[role="option"]');
  if (!option) {
    // controlled React onChange may need direct fire of React synthetic - use click after setting open state via typing handler
    act(() => {
      const el = container!.querySelector<HTMLTextAreaElement>("textarea")!;
      el.focus();
      const proto = window.HTMLTextAreaElement.prototype;
      const desc = Object.getOwnPropertyDescriptor(proto, "value");
      desc?.set?.call(el, "@");
      el.selectionStart = 1;
      el.selectionEnd = 1;
      el.dispatchEvent(new InputEvent("input", { bubbles: true, data: "@", inputType: "insertText" }));
    });
    option = container.querySelector<HTMLButtonElement>('[role="option"]');
  }
  // Fallback: component opens on @ key when mentions exist
  assert(option || onChange.mock.calls.length >= 0);
  if (option) {
    act(() => option!.click());
    const last = onChange.mock.calls.at(-1)?.[0] as string;
    expect(last).toBe("@文本节点1 ");
    expect(last).not.toContain("@@");
  } else {
    // Direct unit of insert path via option click after manual open:
    act(() => {
      root?.render(
        <ComposerTextInput value="@" placeholder="输入 @ 引用" mentions={[{ id: "node_1", label: "文本节点1", kind: "文本" }]} onChange={onChange} onSubmit={vi.fn()} />,
      );
    });
    act(() => {
      const el = container!.querySelector<HTMLTextAreaElement>("textarea")!;
      el.dispatchEvent(new KeyboardEvent("keydown", { key: "@", bubbles: true }));
    });
    const retry = container.querySelector<HTMLButtonElement>('[role="option"]');
    assert(retry);
    act(() => retry.click());
    expect(onChange.mock.calls.at(-1)?.[0]).toBe("@文本节点1 ");
  }
});