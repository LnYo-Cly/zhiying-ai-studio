/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => []),
}));

import { api } from "@/lib/auth/auth-client";
import { PromptOptimizerOverlay } from "./prompt-optimizer-overlay";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const apiMock = vi.mocked(api);
let root: Root | null = null;

beforeEach(() => {
  apiMock.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.replaceChildren();
});

function render(props: Partial<Parameters<typeof PromptOptimizerOverlay>[0]> = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(
    <PromptOptimizerOverlay
      prompt="一个女孩在天台"
      generationMode="video"
      onAdopt={() => undefined}
      onClose={() => undefined}
      {...props}
    />,
  ));
  return document.body;
}

function click(element: Element | null | undefined) {
  expect(element, "element to click").toBeTruthy();
  act(() => element?.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function buttonByLabel(label: string) {
  return [...document.querySelectorAll("button")].find((button) => button.textContent?.includes(label));
}

async function flush() {
  await act(async () => { await Promise.resolve(); });
}

test("采用主提示词才经 onAdopt 回填", async () => {
  const adopted: string[] = [];
  apiMock.mockResolvedValue({
    optimizedPrompt: "黄昏雨后天台，少女逆光而立",
    negativePrompt: "模糊",
    changes: ["补充光线"],
    assumptions: ["默认写实"],
    variants: [],
    modelId: "agnes-2.5-flash",
  } as never);
  render({ onAdopt: (text) => adopted.push(text) });

  click(buttonByLabel("开始优化"));
  await flush();
  expect(adopted).toEqual([]);

  click(buttonByLabel("采用此提示词"));
  expect(adopted).toEqual(["黄昏雨后天台，少女逆光而立"]);
});

test("运行中取消不会回填也不会写入结果", async () => {
  const adopted: string[] = [];
  let resolve!: (value: unknown) => void;
  apiMock.mockImplementation(() => new Promise((r) => { resolve = r; }) as never);
  render({ onAdopt: (text) => adopted.push(text) });

  click(buttonByLabel("开始优化"));
  await flush();
  click(buttonByLabel("取消"));

  resolve({ optimizedPrompt: "迟到的结果" } as never);
  await flush();
  expect(adopted).toEqual([]);
  expect(buttonByLabel("采用此提示词")).toBeUndefined();
});

test("失败显示错误且不回填", async () => {
  const adopted: string[] = [];
  apiMock.mockRejectedValue(new Error("优化服务暂时不可用") as never);
  render({ onAdopt: (text) => adopted.push(text) });

  click(buttonByLabel("开始优化"));
  await flush();

  const alert = document.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("优化服务暂时不可用");
  expect(alert?.classList.contains("text-accent-danger")).toBe(true);
  expect(buttonByLabel("重试")).toBeTruthy();
  expect(adopted).toEqual([]);
});

test("无连接参考时「结合参考」不可用", async () => {
  render({ references: [] });
  await flush();
  const referenceChip = buttonByLabel("结合参考") as HTMLButtonElement | undefined;
  expect(referenceChip?.disabled).toBe(true);
});

test("有相容参考时「结合参考」可用，提交体只带相容项", async () => {
  apiMock.mockResolvedValue({
    optimizedPrompt: "x", negativePrompt: "", changes: [], assumptions: [], variants: [], modelId: "m",
  } as never);
  render({
    references: [
      { kind: "image", title: "主角定妆照", ordinal: 1 },
      { kind: "audio", title: "配乐" },
    ],
  });
  const referenceChip = buttonByLabel("结合参考") as HTMLButtonElement | undefined;
  expect(referenceChip?.disabled).toBe(false);

  click(referenceChip);
  click(buttonByLabel("开始优化"));
  await flush();
  const body = apiMock.mock.calls[0]?.[1]?.body as { references?: { kind: string }[] };
  expect(body.references?.map((reference) => reference.kind)).toEqual(["image"]);
});

test("采用备选写法回填该变体", async () => {
  const adopted: string[] = [];
  apiMock.mockResolvedValue({
    optimizedPrompt: "主提示词",
    negativePrompt: "",
    changes: [],
    assumptions: [],
    variants: ["备选甲", "备选乙"],
    modelId: "m",
  } as never);
  render({ onAdopt: (text) => adopted.push(text) });

  click(buttonByLabel("开始优化"));
  await flush();
  const adoptButtons = [...document.querySelectorAll("button")].filter(
    (button) => button.textContent?.trim() === "采用",
  );
  click(adoptButtons[1]);
  expect(adopted).toEqual(["备选乙"]);
});
