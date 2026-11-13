/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";

const preferenceApi = vi.hoisted(() => ({
  getThinkingPreference: vi.fn(),
  saveThinkingPreference: vi.fn(async () => undefined),
}));

vi.mock("@/lib/zhiying/studio-agent/thinking-preference-client", () => preferenceApi);

import { AgentThinkingLevelPicker } from "./agent-thinking-level-picker";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  preferenceApi.getThinkingPreference.mockResolvedValue({
    modelId: "reasoning-model",
    level: "MEDIUM",
    supported: true,
    levels: ["low", "medium"],
  });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.clearAllMocks();
});

function model(id: string, reasoning?: Record<string, unknown>): ModelCatalogItem {
  return {
    id,
    modality: "chat",
    providerId: "provider",
    protocol: "openai_chat_completions",
    displayName: id,
    supportsVision: false,
    supportsTools: true,
    enabled: true,
    metadata: reasoning ? { reasoning } : {},
  };
}

function mount(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => { root?.render(node); });
  return container;
}

async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

test("未声明推理能力的模型不渲染选择器", async () => {
  const view = mount(<AgentThinkingLevelPicker model={model("plain-model")} />);
  await settle();
  expect(view.querySelector("[data-thinking-level-trigger]")).toBeNull();
  expect(preferenceApi.getThinkingPreference).not.toHaveBeenCalled();
});

test("supported=true 时只列出 levels 加关闭，并读取当前模型偏好", async () => {
  preferenceApi.getThinkingPreference.mockResolvedValueOnce({
    modelId: "reasoning-model",
    level: "LOW",
    supported: true,
    levels: ["low", "medium"],
  });
  const view = mount(<AgentThinkingLevelPicker model={model("reasoning-model", {
    supported: true,
    levels: ["low", "medium"],
    dialect: "openai_reasoning_effort",
  })} />);
  await settle();
  expect(preferenceApi.getThinkingPreference).toHaveBeenCalledWith("reasoning-model");

  act(() => { view.querySelector<HTMLElement>("[data-thinking-level-trigger]")!.click(); });
  const content = document.querySelector("[data-thinking-level-content]")!;
  const options = [...content.querySelectorAll<HTMLElement>("[data-thinking-option]")];
  expect(options.map((option) => option.getAttribute("data-thinking-option")))
    .toEqual(["OFF", "LOW", "MEDIUM"]);
  expect(options.map((option) => option.textContent?.trim()))
    .toEqual(["关闭", "低", "中"]);
});

test("切换等级调用 PUT，切换模型重新读取该模型偏好", async () => {
  const view = mount(<AgentThinkingLevelPicker model={model("reasoning-model", {
    supported: true,
    levels: ["low", "medium"],
    dialect: "openai_reasoning_effort",
  })} />);
  await settle();

  act(() => { view.querySelector<HTMLElement>("[data-thinking-level-trigger]")!.click(); });
  const content = document.querySelector("[data-thinking-level-content]")!;
  act(() => { content.querySelector<HTMLElement>('[data-thinking-option="LOW"]')!.click(); });
  expect(preferenceApi.saveThinkingPreference).toHaveBeenCalledWith("reasoning-model", "LOW");

  act(() => {
    root?.render(<AgentThinkingLevelPicker model={model("second-model", {
      supported: true,
      levels: ["high"],
      dialect: "openai_reasoning_effort",
    })} />);
  });
  await settle();
  expect(preferenceApi.getThinkingPreference).toHaveBeenCalledWith("second-model");
});
