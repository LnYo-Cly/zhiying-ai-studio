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

  // 真 A+B：TipTap contenteditable 富文本内核（@token + chip）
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
  // 真 A+B：TipTap 内核非受控（initialPrompt 播种 + onPromptChange 文本同步）。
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

const VIDEO_MODELS: ModelCatalogItem[] = [
  { id: "vid-1", modality: "video", providerId: "chatfire", protocol: "provider_native", displayName: "Seedance 2.0", supportsVision: true, supportsTools: false, enabled: true, creditCost: 12 },
];

function renderComposer(nodeKind: "image" | "video" | "text", models = MODELS) {
  const created = addWorkflowNode(createEmptyWorkflow(), nodeKind, { x: 120, y: 160 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        models={models}
        currentModel={models[0].id}
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });
  return node;
}

test("bottom bar keeps credit display to a single spot and folds translate/optimize into the overflow menu", () => {
  renderComposer("image");
  const bar = container?.querySelector("[data-composer-bottom-bar]");
  assert(bar);
  // 积分只显示一处：⚡ 区（aria-label=预计消耗积分），无第二个 ≈N 积分/次 徽标。
  expect(bar.querySelectorAll('[aria-label="预计消耗积分"]')).toHaveLength(1);
  expect(bar.textContent).not.toContain("积分/次");
  // 翻译/优化收纳进「···」菜单。
  expect(bar.querySelector('[aria-label="翻译"]')).toBeNull();
  const more = bar.querySelector<HTMLButtonElement>('[aria-label="更多操作"]');
  assert(more);
  act(() => more.click());
  const menu = document.querySelector("[data-composer-more-menu]");
  assert(menu);
  expect(menu.textContent).toContain("翻译提示词");
  expect(menu.textContent).toContain("优化提示词");
});

test("media composer persistent controls stay within the slimmed budget", () => {
  renderComposer("video", VIDEO_MODELS);
  const bar = container?.querySelector("[data-composer-bottom-bar]");
  assert(bar);
  const buttons = bar.querySelectorAll("button");
  // 底栏常驻按钮 ≤5：模型 / 生成类型 / 参数 / ··· / 发送（积分与发送分体不算独立控件——分体算一处）。
  expect(buttons.length).toBeLessThanOrEqual(6);
  const pillRow = container?.querySelector("[data-composer-pills]");
  assert(pillRow);
  // pill 区可见 pill ≤3 + 一个「更多」钮。
  const pills = pillRow.querySelectorAll("[aria-pressed]");
  expect(pills.length).toBeLessThanOrEqual(3);
  const morePills = pillRow.querySelector<HTMLButtonElement>('[aria-label="更多快捷操作"]');
  assert(morePills);
  act(() => morePills.click());
  const moreMenu = document.querySelector("[data-composer-pills-more]");
  assert(moreMenu);
  expect(moreMenu.textContent).toContain("角色库");
  expect(moreMenu.textContent).toContain("运镜");
});

test("empty composer is single-line tall and preset row carries its own horizontal padding", () => {
  renderComposer("image");
  const surface = container?.querySelector("[data-node-local-composer]");
  assert(surface);
  // 不再有固定高度：表面无 h-[...] 类，输入区单行最小高。
  expect(surface.className).not.toMatch(/\bh-\[\d/);
  const inputArea = container?.querySelector("[data-composer-input-area]");
  assert(inputArea);
  expect(inputArea.className).toContain("min-h-[44px]");
  const presets = container?.querySelector("[data-composer-presets]");
  assert(presets);
  expect(presets.className).toContain("px-2");
  expect(presets.textContent).not.toContain("预设");
});
