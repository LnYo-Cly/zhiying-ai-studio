/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => [
    { id: "img-m1", modality: "image", providerId: "p", protocol: "provider_native", displayName: "图像模型A", supportsVision: false, supportsTools: false, enabled: true, creditCost: 3 },
  ]),
  quoteComposer: vi.fn(async () => ({ quoteId: "q1", modelId: "img-m1", modality: "image", operation: "generate", estimatedCredits: 3, balance: 100, expiresAt: "", warnings: [] })),
  submitComposer: vi.fn(),
  getComposerSubmission: vi.fn(),
}));

import { CharacterStudioDialog, requestCharacterStudio, consumeCharacterStudioRequest, CHARACTER_STUDIO_EVENT } from "./character-studio-dialog";
import type { WorkflowNode } from "@/lib/zhiying/workflow-model";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Array<{ root: Root; container: HTMLElement }> = [];

afterEach(async () => {
  while (roots.length) {
    const { root, container } = roots.pop()!;
    await act(async () => { root.unmount(); });
    container.remove();
  }
  document.body.innerHTML = "";
});

function characterNode(): WorkflowNode {
  return {
    id: "node_c1" as WorkflowNode["id"],
    kind: "character",
    title: "林晚",
    subtitle: "", summary: "", detail: "", tags: [], metrics: [], actions: [],
    preview: { kind: "text", text: "" },
    ports: [],
    box: { x: 0, y: 0, width: 320, height: 200 },
    status: "default",
    config: {},
    content: { kind: "character", profile: { name: "林晚", appearance: "", personality: "", voiceRef: "", referenceImages: [] } },
  } as WorkflowNode;
}

async function mount() {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  roots.push({ root, container });
  await act(async () => {
    root.render(<CharacterStudioDialog node={characterNode()} projectId="p1" onContentChange={() => {}} onClose={() => {}} />);
  });
  await act(async () => { await new Promise((r) => setTimeout(r, 600)); }); // 跳过防抖 quote
  return container;
}

test("造型工作室：五区导航 + 预览区 + 底栏动作齐备", async () => {
  await mount();
  const nav = document.body.querySelector("nav[aria-label='造型分区']")!;
  for (const label of ["脸部精修", "脸部&身体特征", "身材塑形", "服装造型", "音色音调"]) {
    assert.ok(nav.textContent?.includes(label), `缺导航区：${label}`);
  }
  assert.ok(document.body.querySelector("[data-studio-params]"));
  assert.ok(document.body.querySelector("[data-studio-preview]"));
  assert.ok(document.body.querySelector("[data-studio-extra]"), "缺自由文本微调输入");
  assert.ok(document.body.querySelector("[data-studio-estimate]"));
  assert.ok(document.body.querySelector("[data-studio-save-canvas]"));
  assert.ok(document.body.textContent?.includes("保存时生成角色资产"));
  assert.ok(document.body.textContent?.includes("积分"));
});

test("造型工作室：参数点选与音色页签切换", async () => {
  await mount();
  // 点选脸型「瓜子脸」（aria-pressed 翻转）
  const chip = [...document.body.querySelectorAll("[data-studio-params] button")].find((b) => b.textContent === "瓜子脸")!;
  assert.equal(chip.getAttribute("aria-pressed"), "false");
  await act(async () => { chip.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  assert.equal(chip.getAttribute("aria-pressed"), "true");

  // 切到音色音调：三页签出现
  const navButtons = [...document.body.querySelectorAll("nav[aria-label='造型分区'] button")];
  await act(async () => { navButtons[4].dispatchEvent(new MouseEvent("click", { bubbles: true })); });
  const voice = document.body.querySelector("[data-studio-voice]")!;
  for (const label of ["音色库", "我的音色", "AI 生成"]) assert.ok(voice.textContent?.includes(label), `缺音色页签：${label}`);
});

test("requestCharacterStudio 挂起信标 + 事件语义", () => {
  requestCharacterStudio("node_c2");
  assert.ok(consumeCharacterStudioRequest("node_c2"));
  assert.ok(!consumeCharacterStudioRequest("node_c2"), "信标只能消费一次");
  assert.equal(CHARACTER_STUDIO_EVENT, "zhiying:open-character-studio");
});
