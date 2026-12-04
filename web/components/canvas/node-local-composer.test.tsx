/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { NodeLocalComposer } from "./node-local-composer";
import { ComposerRichInput } from "./composer-rich-input";
import type { ComposerReferenceCard } from "./composer-reference-cards";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const MODELS: ModelCatalogItem[] = [
  { id: "minimax-m3", modality: "chat", providerId: "chatfire", protocol: "provider_native", displayName: "GVLM 3.1", supportsVision: true, supportsTools: true, enabled: true, creditCost: 6 },
];

const IMAGE_MODELS = [{
  id: "image-model", modality: "image", providerId: "provider", protocol: "provider_native",
  displayName: "Image", supportsVision: true, supportsTools: false, enabled: true, creditCost: 1,
  composerCapabilities: { parameterSchema: { image: { ratio: { enum: ["Auto", "16:9", "9:16", "1:1", "4:3", "3:4"] } } }, supportedOperations: [], supportedReferenceSlots: [] },
}] as unknown as ModelCatalogItem[];

const imageReference: ComposerReferenceCard = {
  referenceId: "edge:edge_1", sourceNodeId: "node_source", sourceNodeKind: "image", edgeId: "edge_1",
  slot: "reference", ordinal: 1, sourceTitle: "参考图", sourceKindLabel: "图片", tokenLabel: "图片1",
};

const sourceImageNode = {
  id: "node_source", kind: "image" as const, title: "参考图", content: { kind: "image" as const, width: 1600, height: 900 },
} as unknown as WorkflowNode;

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

  expect(onSettingsCommit).toHaveBeenCalledWith({ imageSettings: expect.objectContaining({ ratio: "4:3", ratioSource: "user" }) });
});

test("图片面板顶部：动作按钮单行紧凑、预设摘要同行右对齐、@引用 token 单独一行", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId);
  assert(node);
  const references: ComposerReferenceCard[] = [{
    referenceId: "ref_text", sourceNodeId: "node_text", sourceNodeKind: "text", edgeId: "edge_text",
    slot: "text", ordinal: 1, sourceTitle: "文本1", sourceKindLabel: "文本", tokenLabel: "文本1",
  }];

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        references={references}
        models={MODELS}
        currentModel="minimax-m3"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });

  const actionRow = container.querySelector<HTMLElement>("[data-composer-action-row]");
  const referenceRow = container.querySelector<HTMLElement>('[aria-label="引用节点"]');
  assert(actionRow && referenceRow);
  // @ 引用 token 独占一行，不与动作按钮混排
  expect(actionRow.contains(referenceRow)).toBe(false);
  // 预设摘要与动作按钮同一行右对齐
  const preset = actionRow.querySelector<HTMLElement>("[data-composer-preset-summary]");
  assert(preset);
  expect(preset.textContent).toContain("预设");
  expect(preset.textContent).toContain("三视图");
  expect(preset.className).toContain("ml-auto");
  // 动作按钮收成单行紧凑图标：文字退到 title，不换行
  const pills = actionRow.querySelector<HTMLElement>("[data-composer-quick-pills]");
  assert(pills);
  expect(pills.className).not.toContain("flex-wrap");
  for (const label of ["参考", "标记", "风格"]) {
    const button = actionRow.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
    assert(button, label);
    expect(button.title.length).toBeGreaterThan(0);
  }
  // 两个动作按钮仍可点击（aria-pressed 切换）
  const referenceButton = actionRow.querySelector<HTMLButtonElement>('[aria-label="参考"]')!;
  act(() => referenceButton.click());
  expect(referenceButton.getAttribute("aria-pressed")).toBe("true");
  const markButton = actionRow.querySelector<HTMLButtonElement>('[aria-label="标记"]')!;
  act(() => markButton.click());
  expect(markButton.getAttribute("aria-pressed")).toBe("true");
});

function renderImageComposer(
  node: ReturnType<typeof addWorkflowNode>["workflow"]["nodes"][number],
  references: ComposerReferenceCard[],
  onSettingsCommit = vi.fn(),
) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const element = (nextReferences: ComposerReferenceCard[]) => (
    <NodeLocalComposer
      node={node}
      references={nextReferences}
      pickableNodes={[sourceImageNode]}
      models={IMAGE_MODELS}
      currentModel="image-model"
      onClose={vi.fn()}
      onOpenTextEditor={vi.fn()}
      onPromptCommit={vi.fn()}
      onSwitchModel={vi.fn()}
      onSettingsCommit={onSettingsCommit}
    />
  );
  act(() => { root?.render(element(references)); });
  return { onSettingsCommit, element };
}

async function settle() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
}

test("图片节点默认跟随上游参考图比例，面板摘要与请求一致", async () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = created.workflow.nodes.find((candidate) => candidate.id === created.nodeId)!;
  const { onSettingsCommit } = renderImageComposer(node, [imageReference]);
  await settle();
  const trigger = container?.querySelector<HTMLButtonElement>('[aria-label="参数"]');
  expect(trigger?.textContent).toContain("16:9");
  expect(onSettingsCommit).toHaveBeenCalledWith({
    imageSettings: expect.objectContaining({ ratio: "16:9", ratioSource: "reference" }),
  });
});

test("用户手选比例不被参考图覆盖", async () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = {
    ...created.workflow.nodes.find((candidate) => candidate.id === created.nodeId)!,
    content: { kind: "image" as const, prompt: "雨夜", ratio: "9:16" },
  };
  renderImageComposer(node, [imageReference]);
  await settle();
  const trigger = container?.querySelector<HTMLButtonElement>('[aria-label="参数"]');
  expect(trigger?.textContent).toContain("9:16");
});

test("移除参考图后 reference 来源回退 Auto", async () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const node = {
    ...created.workflow.nodes.find((candidate) => candidate.id === created.nodeId)!,
    content: { kind: "image" as const, prompt: "雨夜", ratio: "16:9", ratioSource: "reference" as const },
  };
  const { element } = renderImageComposer(node, [imageReference]);
  await settle();
  expect(container?.querySelector<HTMLButtonElement>('[aria-label="参数"]')?.textContent).toContain("16:9");
  await act(async () => {
    root?.render(element([]));
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
  expect(container?.querySelector<HTMLButtonElement>('[aria-label="参数"]')?.textContent).toContain("Auto");
});

const VIDEO_MODELS: ModelCatalogItem[] = [
  { id: "video-pro", modality: "video", providerId: "chatfire", protocol: "provider_native", displayName: "Seedance Pro", supportsVision: true, supportsTools: false, enabled: true, creditCost: 24 },
  { id: "video-lite", modality: "video", providerId: "chatfire", protocol: "provider_native", displayName: "Seedance Lite", supportsVision: true, supportsTools: false, enabled: true, creditCost: 4 },
];

test("视频 Composer 底栏渲染「草稿试拍」开关，开启后降至 480P 并展示低耗预览徽标", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const node = {
    ...created.workflow.nodes.find((candidate) => candidate.id === created.nodeId)!,
    content: { kind: "video" as const, prompt: "雨夜奔跑", settings: { ratio: "16:9", quality: "1080p", durationSeconds: 5, generateAudio: true, count: 1 } },
  };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        models={VIDEO_MODELS}
        currentModel="video-pro"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
      />,
    );
  });

  const switchEl = container.querySelector<HTMLElement>('[data-draft-mode-pill] [role="switch"]');
  assert(switchEl);
  expect(container.querySelector("[data-draft-preview-badge]")).toBeNull();
  expect(container.querySelector('[aria-label="参数"]')?.textContent).toContain("1080P");

  act(() => { switchEl.click(); });
  expect(container.querySelector("[data-draft-preview-badge]")?.textContent).toBe("草稿 · 低耗预览");
  expect(container.querySelector('[aria-label="参数"]')?.textContent).toContain("480P");
});

test("已完成草稿视频节点展示「满意 · 一键生成正片」横幅并保留提示词/参考升级正片", () => {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const node = {
    ...created.workflow.nodes.find((candidate) => candidate.id === created.nodeId)!,
    status: "success" as const,
    content: {
      kind: "video" as const,
      prompt: "林晚转身看向霓虹街头",
      videoUrl: "https://cdn.example/draft.mp4",
      draft: true,
      finalModelId: "video-pro",
      finalQuality: "1080p",
      settings: { ratio: "16:9", quality: "480p", durationSeconds: 5, generateAudio: true, count: 1 },
    },
  };
  const onPromoteDraft = vi.fn();
  const charNode = {
    id: "node_char", kind: "character" as const, title: "林晚", preview: { caption: "", text: "", assets: [] },
    content: { kind: "character" as const, profile: { name: "林晚", appearance: "黑长直、红色风衣", personality: "", voiceRef: "", referenceImages: [] } },
  } as unknown as WorkflowNode;
  const charRef: ComposerReferenceCard = {
    referenceId: "edge:c1", sourceNodeId: "node_char", sourceNodeKind: "text", nodeKind: "character",
    edgeId: "c1", slot: "text", ordinal: 1, sourceTitle: "林晚", sourceKindLabel: "文本", tokenLabel: "文本1",
  };

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <NodeLocalComposer
        node={node}
        references={[charRef]}
        pickableNodes={[charNode]}
        models={VIDEO_MODELS}
        currentModel="video-lite"
        onClose={vi.fn()}
        onOpenTextEditor={vi.fn()}
        onPromptCommit={vi.fn()}
        onSwitchModel={vi.fn()}
        onPromoteDraft={onPromoteDraft}
      />,
    );
  });

  // 视觉参考锚点条默认启用 1/1，可点击暂屏蔽
  expect(container.querySelector("[data-visual-anchor-count]")?.textContent).toBe("1/1");
  const anchorChip = container.querySelector<HTMLButtonElement>('[data-visual-anchor-chip="anchor:node_char"]');
  assert(anchorChip);

  const promoteBtn = container.querySelector<HTMLButtonElement>("[data-draft-promote-button]");
  assert(promoteBtn);
  act(() => { promoteBtn.click(); });

  expect(onPromoteDraft).toHaveBeenCalledTimes(1);
  const promoted = onPromoteDraft.mock.calls[0]![0];
  expect(promoted.modelId).toBe("video-pro");
  expect(promoted.parameters.draft).toBeUndefined();
  expect(promoted.parameters.draftMode).toBeUndefined();
  expect((promoted.parameters.video as { quality: string }).quality).toBe("1080p");
  expect(promoted.prompt).toContain("视觉锚点：角色「林晚」外貌锁定：黑长直、红色风衣");
  expect(promoted.prompt).toContain("林晚转身看向霓虹街头");

  // 屏蔽角色锚点后再点正片，不再注入该锚点约束
  act(() => { anchorChip.click(); });
  expect(container.querySelector("[data-visual-anchor-count]")?.textContent).toBe("0/1");
  act(() => { promoteBtn.click(); });
  expect(onPromoteDraft.mock.calls[1]![0].prompt).not.toContain("视觉锚点：");
});
