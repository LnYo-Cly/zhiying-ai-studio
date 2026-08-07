/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { StudioLauncher } from "./studio-launcher";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("renders an accessible contenteditable composer and a disabled empty submit", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  const onSkillClick = vi.fn();
  act(() => {
    root?.render(<StudioLauncher enabled placeholder="说说你的创意" maxLength={100} prompt="" model="auto" ratio="9:16" duration="auto" skills={[{ id: "skill-1", name: "分镜规划", available: true }]} onPromptChange={vi.fn()} onModelChange={vi.fn()} onRatioChange={vi.fn()} onDurationChange={vi.fn()} onSubmit={vi.fn()} onSkillClick={onSkillClick} />);
  });
  expect(container.querySelector('[role="textbox"]')?.getAttribute("contenteditable")).toBe("true");
  const attachmentInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  const attachmentClick = vi.spyOn(attachmentInput, "click");
  expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);
  act(() => container?.querySelector<HTMLButtonElement>('button:not([type="submit"])')?.click());
  expect(onSkillClick).toHaveBeenCalledTimes(0);
  attachmentClick.mockClear();
  act(() => container?.querySelector<HTMLButtonElement>('button[aria-label="添加附件"]')?.click());
  expect(attachmentClick).toHaveBeenCalledTimes(1);
  act(() => container?.querySelector<HTMLButtonElement>('button[title="说说你的创意"]')?.click());
  expect(onSkillClick).toHaveBeenCalledTimes(0);
  const skill = Array.from(container.querySelectorAll("button")).find((button) => button.textContent?.includes("分镜规划"));
  act(() => skill?.click());
  expect(onSkillClick).toHaveBeenCalledTimes(1);
});

test("expands on focus and collapses again when an empty composer loses focus", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<StudioLauncher enabled placeholder="说说你的创意" maxLength={100} prompt="" model="auto" skills={[]} onPromptChange={vi.fn()} onModelChange={vi.fn()} onSubmit={vi.fn()} onSkillClick={vi.fn()} />);
  });

  const composer = container.querySelector("section")!;
  const editor = container.querySelector<HTMLElement>('[role="textbox"]')!;
  expect(composer.className).toContain("max-w-[500px]");
  expect(composer.querySelectorAll('form > div > span[aria-hidden="true"]')).toHaveLength(2);
  expect(Array.from(composer.querySelectorAll("div")).some((node) => node.className.includes("grid-rows-[0fr]"))).toBe(true);

  act(() => editor.focus());
  expect(composer.className).toContain("min-h-[114px]");
  expect(Array.from(composer.querySelectorAll("div")).some((node) => node.className.includes("grid-rows-[1fr]"))).toBe(true);
  expect(Array.from(composer.querySelectorAll("div")).some((node) => node.className.includes("scrollbar-none"))).toBe(true);

  act(() => editor.blur());
  expect(composer.className).toContain("max-w-[500px]");
});

test("keeps an empty composer open when a toolbar popover is opened", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<StudioLauncher enabled placeholder="说说你的创意" maxLength={100} prompt="" model="auto" skills={[]} onPromptChange={vi.fn()} onModelChange={vi.fn()} onSubmit={vi.fn()} onSkillClick={vi.fn()} />);
  });

  const editor = container.querySelector<HTMLElement>('[role="textbox"]')!;
  const modelButton = container.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]')!;
  act(() => {
    editor.focus();
    const pointerDown = new MouseEvent("pointerdown", { bubbles: true, cancelable: true });
    modelButton.dispatchEvent(pointerDown);
    if (!pointerDown.defaultPrevented) modelButton.focus();
    modelButton.click();
  });

  expect(container.querySelector('[role="dialog"][aria-label="选择模型"]')).not.toBeNull();
  expect(container.querySelector("section")?.className).toContain("min-h-[114px]");
  expect(container.querySelector('[aria-haspopup="dialog"][aria-expanded="true"]')).not.toBeNull();
});

test("keeps the composer expanded when it already contains prompt text", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<StudioLauncher enabled placeholder="说说你的创意" maxLength={100} prompt="已有内容" model="auto" skills={[]} onPromptChange={vi.fn()} onModelChange={vi.fn()} onSubmit={vi.fn()} onSkillClick={vi.fn()} />);
  });

  const composer = container.querySelector("section")!;
  const editor = container.querySelector<HTMLElement>('[role="textbox"]')!;
  act(() => editor.focus());
  act(() => editor.blur());
  expect(composer.className).toContain("min-h-[114px]");
});

test("keeps LibTV popover directions per control", () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root?.render(<StudioLauncher enabled placeholder="说说你的创意" maxLength={100} prompt="已有内容" model="auto" skills={[{ id: "skill-1", name: "分镜规划", available: true }]} onPromptChange={vi.fn()} onModelChange={vi.fn()} onSubmit={vi.fn()} onSkillClick={vi.fn()} />);
  });

  const clickToolbar = (label: string) => {
    const button = container?.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
    act(() => button?.click());
  };

  clickToolbar("选择模型");
  expect(container.querySelector('[role="dialog"][aria-label="选择模型"]')?.className).toContain("top-[calc(100%+8px)]");
  clickToolbar("选择模型");
  clickToolbar("Skill");
  expect(container.querySelector('[role="dialog"][aria-label="Skill"]')?.className).toContain("top-[calc(100%+8px)]");
  clickToolbar("Skill");
  clickToolbar("生成模式");
  expect(container.querySelector('[role="dialog"][aria-label="生成模式"]')?.className).toContain("bottom-[calc(100%+8px)]");
});
