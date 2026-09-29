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
import { ModelSelectorPopup } from "./node-local-composer-popups";
import { DEFAULT_IMAGE_SETTINGS, DEFAULT_VIDEO_SETTINGS, GEN_TYPES } from "./node-local-composer-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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

test("model selector rows show version badge and cost together", () => {
  const models = [
    model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 }),
    model({ id: "m2", displayName: "Suno BGM", creditCost: 20 }),
  ];
  const view = render(<ModelSelectorPopup models={models} currentModel="m1" onSelect={vi.fn()} />);
  expect(view.textContent).toContain("官方模型");
  expect(view.textContent).toContain("3.1");
  expect(view.textContent).toContain("≈6 积分/次");
  // 无版本号的行照样显成本，不补假版本。
  expect(view.textContent).toContain("≈20 积分/次");
});

test("composer bottom bar shows credits once in the zap zone, no ≈N 积分/次 duplicate", () => {
  // Composer 瘦身：「≈N 积分/次」徽标与 ⚡ 合并为单处积分显示。
  const models = [model({ id: "m1", modality: "chat", displayName: "GVLM 3.1", creditCost: 6 })];
  const view = render(
    <ComposerBottomBar
      isImage={false} isVideo={false} isAudio={false} prompt=""
      models={models} currentModel="m1" onSwitchModel={vi.fn()}
      showModel={false} setShowModel={vi.fn()}
      showSettings={false} setShowSettings={vi.fn()}
      showGenType={false} setShowGenType={vi.fn()}
      imageSettings={DEFAULT_IMAGE_SETTINGS} setImageSettings={vi.fn()}
      videoSettings={DEFAULT_VIDEO_SETTINGS} setVideoSettings={vi.fn()}
      genType="text-to-video" setGenType={vi.fn()}
      settingsLabel={null} onSend={vi.fn()}
      quote={{ status: "idle" }} submission={{ status: "idle", data: null }}
      estimatedCredits={6} canSubmit generationTypes={GEN_TYPES}
    />,
  );
  const bar = view.querySelector("[data-composer-bottom-bar]");
  expect(bar?.querySelectorAll('[aria-label="预计消耗积分"]')).toHaveLength(1);
  expect(bar?.querySelector('[aria-label="预计消耗积分"]')?.textContent).toContain("6");
  expect(bar?.textContent).not.toContain("积分/次");
});

test("composer bottom bar omits the version badge for unpriced platform models", () => {
  // 版本徽标仍可在模型选择弹层中看到；底栏不再为它单独占位（积分单显）。
  const models = [model({ id: "m1", modality: "chat", displayName: "GVLM 3.1" })];
  const view = render(
    <ComposerBottomBar
      isImage={false} isVideo={false} isAudio={false} prompt=""
      models={models} currentModel="m1" onSwitchModel={vi.fn()}
      showModel={false} setShowModel={vi.fn()}
      showSettings={false} setShowSettings={vi.fn()}
      showGenType={false} setShowGenType={vi.fn()}
      imageSettings={DEFAULT_IMAGE_SETTINGS} setImageSettings={vi.fn()}
      videoSettings={DEFAULT_VIDEO_SETTINGS} setVideoSettings={vi.fn()}
      genType="text-to-video" setGenType={vi.fn()}
      settingsLabel={null} onSend={vi.fn()}
      quote={{ status: "idle" }} submission={{ status: "idle", data: null }}
      estimatedCredits={null} canSubmit generationTypes={GEN_TYPES}
    />,
  );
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

test("model selector puts user-scope rows in 我的模型 with the key badge", () => {
  const models = [
    model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 }),
    model({ id: "m2", displayName: "自有模型", metadata: { catalogScope: "user" } }),
  ];
  const view = render(<ModelSelectorPopup models={models} currentModel="m1" onSelect={vi.fn()} />);
  expect(view.textContent).toContain("官方模型");
  expect(view.textContent).toContain("我的模型");
  expect(view.textContent).toContain("你的密钥");
  // user 域行不显积分价。
  expect(view.textContent).not.toContain("≈0 积分/次");
});

test("not-ready BYOK row stays visible but disabled with a settings CTA", () => {
  // 常驻条目（credentialReady=false）：仍列在「我的模型」，不可选，行内给设置页 CTA。
  const onSelect = vi.fn();
  const models = [
    model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 }),
    model({ id: "m2", displayName: "自有模型", metadata: { catalogScope: "user" }, credentialReady: false }),
  ];
  const view = render(<ModelSelectorPopup models={models} currentModel="m1" onSelect={onSelect} />);
  expect(view.textContent).toContain("我的模型");
  expect(view.textContent).toContain("自有模型");
  expect(view.textContent).toContain("需配置密钥");
  const link = view.querySelector('a[href="/settings"]');
  expect(link).not.toBeNull();
  expect(link?.textContent).toContain("去设置页配置密钥");
  // 禁用态不是 button——点击不回传选择。
  const row = view.querySelector('[aria-disabled="true"]');
  expect(row).not.toBeNull();
  row?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(onSelect).not.toHaveBeenCalled();
});

test("ready BYOK row stays selectable and keeps the 你的密钥 badge", () => {
  const onSelect = vi.fn();
  const models = [
    model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 }),
    model({ id: "m2", displayName: "自有模型", metadata: { catalogScope: "user" }, credentialReady: true }),
  ];
  const view = render(<ModelSelectorPopup models={models} currentModel="m1" onSelect={onSelect} />);
  expect(view.textContent).toContain("你的密钥");
  const button = [...view.querySelectorAll("button")].find((node) => node.textContent?.includes("自有模型"));
  button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  expect(onSelect).toHaveBeenCalledWith("m2");
});

test("model selector offers the settings entry when 我的模型 is empty", () => {
  const models = [model({ id: "m1", displayName: "GVLM 3.1", creditCost: 6 })];
  const view = render(<ModelSelectorPopup models={models} currentModel="m1" onSelect={vi.fn()} />);
  const link = view.querySelector('a[href="/settings"]');
  expect(link).not.toBeNull();
  expect(link?.textContent).toContain("接入自己的密钥");
});

test("composer bottom bar shows 你的密钥 for a user-scoped current model", () => {
  const models = [
    model({ id: "m1", modality: "chat", displayName: "GVLM 3.1", metadata: { catalogScope: "user" } }),
  ];
  const view = render(
    <ComposerBottomBar
      isImage={false} isVideo={false} isAudio={false} prompt=""
      models={models} currentModel="m1" onSwitchModel={vi.fn()}
      showModel={false} setShowModel={vi.fn()}
      showSettings={false} setShowSettings={vi.fn()}
      showGenType={false} setShowGenType={vi.fn()}
      imageSettings={DEFAULT_IMAGE_SETTINGS} setImageSettings={vi.fn()}
      videoSettings={DEFAULT_VIDEO_SETTINGS} setVideoSettings={vi.fn()}
      genType="text-to-video" setGenType={vi.fn()}
      settingsLabel={null} onSend={vi.fn()}
      quote={{ status: "idle" }} submission={{ status: "idle", data: null }}
      estimatedCredits={null} canSubmit generationTypes={GEN_TYPES}
    />,
  );
  const bar = view.querySelector("[data-composer-bottom-bar]");
  expect(bar?.textContent).toContain("你的密钥");
  expect(bar?.textContent).not.toContain("积分/次");
});
