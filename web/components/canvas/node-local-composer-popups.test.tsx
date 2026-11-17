/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { ImageSettingsPopup, VideoSettingsPopup } from "./node-local-composer-popups";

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
