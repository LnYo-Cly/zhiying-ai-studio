/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));

import { AssetsPrepareView, quickAssetDetail, resolveGuideRefs } from "./assets-prepare-view";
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

test("生成/一键补全：dispatch zhiying:script-quick-asset 且 detail 含契约字段", async () => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const events: unknown[] = [];
  const onEvent = (e: Event) => events.push((e as CustomEvent).detail);
  window.addEventListener("zhiying:script-quick-asset", onEvent);
  const root = createRoot(container);
  await act(async () => { root.render(<AssetsPrepareView assets={refs.requiredAssets} urlOf={urlOf} onClose={() => {}} onNext={() => {}} />); });
  await act(async () => { container.querySelector<HTMLButtonElement>('[data-quick-asset="c2"]')?.click(); });
  assert.equal(events.length, 1);
  assert.deepEqual(events[0], { nodeId: "c2", name: "陈默", kind: "character", prompt: quickAssetPromptText("陈默") });
  await act(async () => { root.unmount(); });
  window.removeEventListener("zhiying:script-quick-asset", onEvent);
  container.remove();
});

function quickAssetPromptText(name: string) {
  return quickAssetDetail({ nodeId: "c2", label: name, kind: "character", hasImage: false }).prompt;
}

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
