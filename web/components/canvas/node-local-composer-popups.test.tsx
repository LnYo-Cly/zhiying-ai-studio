/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { ImageSettingsPopup, optionButtonClass, VideoSettingsPopup } from "./node-local-composer-popups";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  document.body.innerHTML = "";
});

function mount(element: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => { root?.render(element); });
}

function clickLabel(label: string) {
  const button = [...document.querySelectorAll<HTMLButtonElement>("button")]
    .find((item) => item.textContent === label);
  expect(button, `missing ${label}`).toBeTruthy();
  act(() => button!.click());
}

test("图片数量按钮支持 3 张并回传 count = 3", () => {
  const onChange = vi.fn();
  mount(<ImageSettingsPopup settings={{ ratio: "Auto", resolution: "1k", count: 1 }} onChange={onChange} />);
  clickLabel("3张");
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ count: 3 }));
});

test("视频数量按钮支持 3 个并回传 count = 3", () => {
  const onChange = vi.fn();
  mount(<VideoSettingsPopup settings={{ ratio: "16:9", quality: "720p", durationSeconds: 5, generateAudio: true, count: 1 }} onChange={onChange} />);
  clickLabel("3个");
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ count: 3 }));
});

test("设置选项按钮区分选中态、静息态与悬停态并标注 aria-pressed", () => {
  expect(optionButtonClass(true)).toContain("border-canvas-emphasis/55");
  expect(optionButtonClass(false)).toContain("bg-surface-input/70");
  expect(optionButtonClass(false)).toContain("hover:bg-surface-hover");

  mount(<ImageSettingsPopup settings={{ ratio: "16:9", resolution: "2k", count: 2 }} onChange={vi.fn()} />);
  const activeRes = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "2K");
  const idleRes = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === "1K");
  expect(activeRes?.getAttribute("aria-pressed")).toBe("true");
  expect(idleRes?.getAttribute("aria-pressed")).toBe("false");
});
