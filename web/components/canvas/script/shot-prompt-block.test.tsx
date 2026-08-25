/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

vi.mock("@/components/ui/toast", () => ({ toast: { add: vi.fn() } }));
vi.mock("@/lib/zhiying/script-compose-prompts", () => ({ composeShotPrompts: vi.fn() }));

import { toast } from "@/components/ui/toast";
import { composeShotPrompts } from "@/lib/zhiying/script-compose-prompts";
import { ShotPromptBlock } from "./shot-prompt-block";
import type { StoryboardShot } from "@/lib/zhiying/workflow-types";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const shot = {
  id: "shot-7", number: 7, shotSize: "MS", cameraAngle: "low", cameraMove: "dolly-in",
  visual: "旧画面", lighting: "侧逆光", performance: "紧张", dialogue: "别动", sfx: "雨声",
  durationSeconds: 4, focalLength: 35, characterRefs: [],
} as StoryboardShot;

const setValue = (textarea: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  setter.call(textarea, value);
  textarea.dispatchEvent(new Event("input", { bubbles: true }));
};

const mount = async (props: Record<string, unknown> = {}) => {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onPatch = vi.fn();
  await act(async () => {
    root.render(
      <ShotPromptBlock
        shot={shot} previewPrompt="预览prompt" onPatch={onPatch} projectId="p1"
        sceneHeading="内景 便利店 夜" styleContext="冷色调；35mm 胶片" {...props}
      />,
    );
  });
  return { container, root, onPatch };
};

test("AI 润色：以当前编辑文本为 visual 单镜调用 composeShotPrompts，结果填入 textarea 但不自动保存", async () => {
  vi.mocked(composeShotPrompts).mockResolvedValue(new Map([["shot-7", "电影级完整提示词"]]));
  const { container, root, onPatch } = await mount();
  try {
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="生成提示词"]')!;
    await act(async () => { setValue(textarea, "用户刚改的一句话描述"); });
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-shot-prompt-polish]")!.click(); });
    const call = vi.mocked(composeShotPrompts).mock.calls[0]!;
    assert.equal(call[0], "p1");
    assert.deepEqual(call[2], { styleContext: "冷色调；35mm 胶片", sceneHeading: "内景 便利店 夜" });
    assert.equal(call[1].length, 1);
    assert.equal(call[1][0].visual, "用户刚改的一句话描述"); // 含未保存编辑的 textarea 当前值
    assert.equal(call[1][0].number, 7);
    assert.equal(call[1][0].dialogue, "别动");
    assert.equal(textarea.value, "电影级完整提示词");
    assert.ok(container.querySelector("[data-shot-prompt-dirty]"), "填入后处于未保存编辑态（黄点）");
    assert.equal(onPatch.mock.calls.length, 0, "不自动写 promptOverride");
    assert.equal(vi.mocked(toast.add).mock.calls.length, 0);
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("AI 润色：失败 toast「润色失败：…」且文本保持不变", async () => {
  vi.mocked(composeShotPrompts).mockRejectedValue(new Error("积分不足"));
  const { container, root } = await mount();
  try {
    const textarea = container.querySelector<HTMLTextAreaElement>('textarea[aria-label="生成提示词"]')!;
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-shot-prompt-polish]")!.click(); });
    assert.equal(vi.mocked(toast.add).mock.calls[0]?.[0].title, "润色失败：积分不足");
    assert.equal(textarea.value, "预览prompt");
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("AI 润色：返回空串按失败处理（toast、不覆盖文本）", async () => {
  vi.mocked(composeShotPrompts).mockResolvedValue(new Map());
  const { container, root } = await mount();
  try {
    await act(async () => { container.querySelector<HTMLButtonElement>("[data-shot-prompt-polish]")!.click(); });
    assert.equal(vi.mocked(toast.add).mock.calls[0]?.[0].type, "error");
    assert.equal(container.querySelector<HTMLTextAreaElement>('textarea[aria-label="生成提示词"]')!.value, "预览prompt");
  } finally {
    await act(async () => { root.unmount(); });
    container.remove();
  }
});

test("无 projectId 不渲染按钮；空文本时按钮禁用", async () => {
  const hidden = await mount({ projectId: undefined });
  try {
    assert.equal(hidden.container.querySelector("[data-shot-prompt-polish]"), null);
  } finally {
    await act(async () => { hidden.root.unmount(); });
    hidden.container.remove();
  }
  vi.mocked(composeShotPrompts).mockClear();
  const empty = await mount();
  try {
    const textarea = empty.container.querySelector<HTMLTextAreaElement>('textarea[aria-label="生成提示词"]')!;
    await act(async () => { setValue(textarea, ""); });
    assert.equal(empty.container.querySelector<HTMLButtonElement>("[data-shot-prompt-polish]")!.disabled, true);
    assert.equal(vi.mocked(composeShotPrompts).mock.calls.length, 0);
  } finally {
    await act(async () => { empty.root.unmount(); });
    empty.container.remove();
  }
});
