/** @vitest-environment jsdom */

import { act } from "react";
import type { ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import {
  ModelCostBadge,
  ModelCostOrVersionBadge,
  ModelVersionBadge,
  modelCostLabel,
  modelVersionLabel,
} from "./model-cost-badge";
import { ComposerBottomBar } from "./node-local-composer-bottom-bar";
import { DEFAULT_IMAGE_SETTINGS, DEFAULT_VIDEO_SETTINGS, GEN_TYPES } from "./node-local-composer-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 未实现 scrollIntoView；共享 picker 内 cmdk 打开时会调用以滚入视野。
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}

function model(overrides: Partial<ModelCatalogItem>): ModelCatalogItem {
  return {
    id: "m1",
    modality: "image",
    providerId: "chatfire",
    protocol: "provider_native",
    displayName: "Model",
    supportsVision: false,
    supportsTools: false,
    enabled: true,
    ...overrides,
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function render(node: ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
  return container;
}

function bottomBar(models: ModelCatalogItem[], extra: Record<string, unknown> = {}) {
  return (
    <ComposerBottomBar
      isImage={false}
      isVideo={false}
      isAudio={false}
      prompt=""
      models={models}
      currentModel="m1"
      onSwitchModel={vi.fn()}
      showSettings={false}
      setShowSettings={vi.fn()}
      showGenType={false}
      setShowGenType={vi.fn()}
      imageSettings={DEFAULT_IMAGE_SETTINGS}
      setImageSettings={vi.fn()}
      videoSettings={DEFAULT_VIDEO_SETTINGS}
      setVideoSettings={vi.fn()}
      genType="text-to-video"
      setGenType={vi.fn()}
      settingsLabel={null}
      onSend={vi.fn()}
      quote={{ status: "idle" }}
      submission={{ status: "idle", data: null }}
      estimatedCredits={null}
      canSubmit
      generationTypes={GEN_TYPES}
      {...extra}
    />
  );
}

test("cost label shows catalog creditCost verbatim, version label comes from displayName", () => {
  // 价格字段 = creditCost（积分/次），原样展示不换算。
  expect(modelCostLabel(model({ creditCost: 6 }))).toBe("≈6 积分/次");
  expect(modelCostLabel(model({ creditCost: 0 }))).toBe("≈0 积分/次");
  expect(modelCostLabel(model({}))).toBeNull();

  // 目录暂无 version 字段：从 displayName 取首个独立数字串。
  expect(modelVersionLabel(model({ displayName: "GVLM 3.1" }))).toBe("3.1");
  expect(modelVersionLabel(model({ displayName: "Seedance 2.0 Mini 视频" }))).toBe("2.0");
  expect(modelVersionLabel(model({ displayName: "GPT Image 2 (免费)" }))).toBe("2");
  // "27B" 是参数量不是版本——跳过它取真正的版本号。
  expect(modelVersionLabel(model({ displayName: "Qwen 3.8 27B 视觉 (免费)" }))).toBe("3.8");
  expect(modelVersionLabel(model({ displayName: "Suno BGM" }))).toBeNull();
  expect(modelVersionLabel(model({ displayName: "本地 TTS (ChatterBox)" }))).toBeNull();
});

test("version badge and cost badge render their own forms side by side", () => {
  const view = render(
    <>
      <ModelVersionBadge model={model({ displayName: "GVLM 3.1", creditCost: 6 })} />
      <ModelCostBadge model={model({ displayName: "GVLM 3.1", creditCost: 6 })} />
    </>,
  );
  expect(view.textContent).toContain("3.1");
  expect(view.textContent).toContain("≈6 积分/次");
});

test("params-row badge prefers cost, falls back to version, hides when neither exists", () => {
  const priced = render(<ModelCostOrVersionBadge model={model({ displayName: "GVLM 3.1", creditCost: 6 })} />);
  expect(priced.textContent).toContain("≈6 积分/次");

  const unpriced = render(<ModelCostOrVersionBadge model={model({ displayName: "GVLM 3.1" })} />);
  expect(unpriced.textContent).toBe("3.1");

  const empty = render(<ModelCostOrVersionBadge model={model({ displayName: "Suno BGM" })} />);
  expect(empty.textContent).toBe("");
});

test("composer bottom bar prints the current model cost badge in the params row", () => {
  const models = [model({ id: "m1", modality: "chat", displayName: "GVLM 3.1", creditCost: 6 })];
  const view = render(bottomBar(models, { estimatedCredits: 6 }));
  const bar = view.querySelector("[data-composer-bottom-bar]");
  expect(bar?.textContent).toContain("≈6 积分/次");
});

test("composer bottom bar falls back to the version badge when the catalog has no price", () => {
  const models = [model({ id: "m1", modality: "chat", displayName: "GVLM 3.1" })];
  const view = render(bottomBar(models));
  const bar = view.querySelector("[data-composer-bottom-bar]");
  expect(bar?.textContent).toContain("3.1");
  expect(bar?.textContent).not.toContain("积分/次");
});

test("user-scoped model renders 你的密钥 instead of a credit cost", () => {
  // BYOK 域即便带 creditCost 也必须显密钥徽标——价格徽标暗示平台计费，是假信息。
  const view = render(
    <ModelCostBadge model={model({ creditCost: 10, metadata: { catalogScope: "user" } })} />,
  );
  expect(view.textContent).toContain("你的密钥");
  expect(view.textContent).not.toContain("积分");
});

test("composer bottom bar shows 你的密钥 for a user-scoped current model", () => {
  const models = [
    model({ id: "m1", modality: "chat", displayName: "GVLM 3.1", metadata: { catalogScope: "user" } }),
  ];
  const view = render(bottomBar(models));
  const bar = view.querySelector("[data-composer-bottom-bar]");
  expect(bar?.textContent).toContain("你的密钥");
  expect(bar?.textContent).not.toContain("积分/次");
});

test("bottom bar embeds the shared model picker (unified with agent)", () => {
  const models = [model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 })];
  const view = render(bottomBar(models));
  const trigger = view.querySelector("[data-model-picker-trigger]");
  expect(trigger).not.toBeNull();
  expect(trigger?.textContent).toContain("GVLM 3.1");
  act(() => {
    trigger?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  // 共享 picker 挂 portal：分组 rail + 行内成本徽标与 Agent 面一致。
  expect(document.querySelector("[data-model-picker]")).not.toBeNull();
  expect(document.querySelector("[data-model-rail]")).not.toBeNull();
});
