/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { AssetsPrepareView, quickAssetPrompt, resolveGuideRefs } from "./assets-prepare-view";
import type { GuideRefsStatus } from "@/lib/zhiying/script-guide";
import type { ScriptNodeContentV2, WorkflowNode } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const referenceOptions = [
  { id: "st1", label: "冷色调", url: "https://storage/style.png" },
  { id: "sc1", label: "便利店" }, // 无 url → 缺图
];
const characterNodes = [
  { id: "c1", title: "林晚", content: { kind: "image", url: "https://storage/c1.png" } },
  { id: "c2", title: "陈默" }, // 无图无 preview → 缺图
  { id: "c3", title: "老周", preview: { kind: "image", assets: ["blob:preview"] } }, // preview.assets 兜底 → 就绪
] as unknown as WorkflowNode[];

const content: ScriptNodeContentV2 = {
  kind: "script",
  styleRefNodeId: "st1",
  scenes: [{
    id: "s1", heading: "h", synopsis: "", body: "b", locationRef: "sc1", characterRefs: [], shots: [
      { id: "a", number: 1, shotSize: "MS", cameraAngle: "eye", cameraMove: "static", visual: "v", dialogue: "", sfx: "", durationSeconds: 4, characterRefs: ["c1", "c2", "c3"] },
    ],
  }],
};

const { refs, urlOf } = resolveGuideRefs(content, characterNodes, referenceOptions);

test("resolveGuideRefs：去重收集、url/preview.assets 判就绪、urlOf 带缩略地址", () => {
  assert.equal(refs.requiredAssets.length, 5);
  assert.equal(refs.missingAssets, 2);
  assert.deepEqual(refs.requiredAssets.filter((a) => !a.hasImage).map((a) => a.nodeId).sort(), ["c2", "sc1"]);
  assert.deepEqual(refs.requiredAssets.find((a) => a.nodeId === "st1"), { nodeId: "st1", label: "冷色调", kind: "style", hasImage: true });
  assert.equal(urlOf("st1"), "https://storage/style.png");
  assert.equal(urlOf("sc1"), undefined);
});

test("resolveGuideRefs 边感知：hasDerivedImage 把 reference 连线派生图的节点判就绪（缺省不启用）", () => {
  const withDerived = resolveGuideRefs(content, characterNodes, referenceOptions, (id) => id === "c2");
  assert.equal(withDerived.refs.missingAssets, 1); // 只剩 sc1（场景仍缺图）
  assert.deepEqual(withDerived.refs.requiredAssets.find((a) => a.nodeId === "c2"), { nodeId: "c2", label: "陈默", kind: "character", hasImage: true });
  assert.equal(resolveGuideRefs(content, characterNodes, referenceOptions, undefined).refs.missingAssets, 2); // 不传 → 行为不变
});

test("资产准备面板：混合清单 → 缺图行有生成按钮、就绪行打勾、无下一步", () => {
  const html = renderToStaticMarkup(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => {}} onNext={() => {}} />);
  assert.equal((html.match(/data-asset-row=/gu) ?? []).length, 5);
  assert.equal((html.match(/data-quick-asset=/gu) ?? []).length, 2);
  assert.equal((html.match(/>底稿就绪</gu) ?? []).length, 3);
  assert.ok(html.includes("3/5 就绪"));
  assert.ok(html.includes("AI 已备好底稿"));
  assert.ok(!html.includes("data-assets-next"));
});

test("资产准备面板：全就绪 → 主按钮下一步出现、无生成按钮", () => {
  const allReady: GuideRefsStatus["requiredAssets"] = refs.requiredAssets.map((a) => ({ ...a, hasImage: true }));
  const html = renderToStaticMarkup(<AssetsPrepareView assets={allReady} urlOf={urlOf} onClose={() => {}} onNext={() => {}} />);
  assert.ok(html.includes("data-assets-next"));
  assert.ok(html.includes("下一步：合成提示词"));
  assert.ok(!html.includes("data-quick-asset"));
});

test("生成表单：Popover 补一句描述 → dispatch zhiying:script-quick-asset（描述并入 prompt）", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const events: unknown[] = [];
  const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("zhiying:script-quick-asset", onEvent);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => {}} onNext={() => {}} />); });
    await act(async () => {
      const trigger = container.querySelector<HTMLButtonElement>('[data-quick-asset="c2"]')!;
      const pointerDown = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
      trigger.dispatchEvent(pointerDown);
      if (!pointerDown.defaultPrevented) trigger.focus();
      trigger.click();
    });
    // Popover portal 到 body：表单出现且占位符按类型引导
    const desc = document.body.querySelector<HTMLTextAreaElement>('[data-quick-asset-desc="c2"]')!;
    assert.ok(desc.placeholder.includes("外形"));
    const nameInput = document.body.querySelector<HTMLInputElement>('[data-quick-asset-name="c2"]')!;
    assert.equal(nameInput.value, "陈默");
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(desc, "白发红瞳，黑色风衣");
      desc.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => { document.body.querySelector<HTMLButtonElement>('[data-quick-asset-submit="c2"]')?.click(); });
    assert.equal(events.length, 1);
    assert.deepEqual(events[0], { nodeId: "c2", name: "陈默", kind: "character", prompt: "角色设定图，全身正面，白背景，陈默，白发红瞳，黑色风衣" });
  } finally {
    await act(async () => { root.unmount(); });
    window.removeEventListener("zhiying:script-quick-asset", onEvent);
    container.remove();
  }
});

test("一键补全缺失：缺图行全部 dispatch（空描述模板 prompt）", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const events: unknown[] = [];
  const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("zhiying:script-quick-asset", onEvent);
  const root = createRoot(container);
  try {
    await act(async () => { root.render(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => {}} onNext={() => {}} />); });
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-assets-generate-all]")?.click(); });
    assert.equal(events.length, 2); // sc1（场景）+ c2（角色），按 collectGuideRefs 收集顺序
    const kinds = (events as Array<{ name: string; kind: string; prompt: string }>).map((d) => [d.name, d.kind]);
    assert.deepEqual(kinds, [["便利店", "scene"], ["陈默", "character"]]);
    for (const detail of events as Array<{ prompt: string }>) assert.ok(detail.prompt.length > 0);
  } finally {
    await act(async () => { root.unmount(); });
    window.removeEventListener("zhiying:script-quick-asset", onEvent);
    container.remove();
  }
});

test("quickAssetPrompt 模板：三类型含名称，描述并入、空描述不残留逗号", () => {
  assert.equal(quickAssetPrompt("character", "林晚"), "角色设定图，全身正面，白背景，林晚");
  assert.equal(quickAssetPrompt("character", "林晚", " 白发红瞳 "), "角色设定图，全身正面，白背景，林晚，白发红瞳");
  assert.equal(quickAssetPrompt("scene", "便利店"), "场景概念图，便利店，无人物");
  assert.equal(quickAssetPrompt("scene", "便利店", "雨夜霓虹"), "场景概念图，便利店，雨夜霓虹，无人物");
  assert.equal(quickAssetPrompt("style", "冷色调", "青蓝低饱和"), "风格参考图，冷色调，青蓝低饱和");
  assert.equal(quickAssetPrompt("style", "冷色调"), "风格参考图，冷色调");
});

test("Esc 关闭面板", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let closed = false;
  const root = createRoot(container);
  await act(async () => { root.render(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => { closed = true; }} onNext={() => {}} />); });
  await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
  assert.equal(closed, true);
  await act(async () => { root.unmount(); });
  container.remove();
});

test("批量配声线入口：点击打开批量声线弹窗，且弹窗打开时 Esc 不误关资产准备面板", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  let closed = false;
  const root = createRoot(container);
  try {
    await act(async () => {
      root.render(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => { closed = true; }} onNext={() => {}} />);
    });
    const voiceBtn = container.querySelector<HTMLButtonElement>("[data-assets-batch-voice]");
    assert.ok(voiceBtn, "应展示批量配声线按钮");
    await act(async () => { voiceBtn.click(); });
    assert.ok(document.body.querySelector("[data-batch-voice-dialog]"), "点击后应打开批量配声线弹窗");
    await act(async () => { window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" })); });
    assert.equal(closed, false, "弹窗打开时 Esc 不应关闭资产准备面板");
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
    document.body.innerHTML = "";
  }
});
