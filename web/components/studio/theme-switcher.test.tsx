/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test } from "vitest";

import { setTheme } from "@/lib/theme/theme-store";
import { ThemeSwitcher } from "./theme-switcher";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.className = "dark";
  document.documentElement.dataset.skin = "graphite";
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<ThemeSwitcher />));
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  act(() => setTheme({ mode: "dark", skin: "graphite" }));
  window.localStorage.clear();
});

function trigger() {
  return document.querySelector<HTMLButtonElement>('button[aria-label="外观与主题"]');
}

async function openPanel() {
  await act(async () => { trigger()?.click(); });
  const panel = document.querySelector<HTMLElement>('[data-slot="popover-content"]');
  expect(panel).toBeTruthy();
  return panel!;
}

function option(panel: HTMLElement, label: string) {
  return Array.from(panel.querySelectorAll("button")).find((item) => item.textContent?.includes(label));
}

test("外观与主题入口默认收起，展开后给出明暗模式与皮肤主题包", async () => {
  expect(trigger()?.getAttribute("aria-expanded")).toBe("false");
  const panel = await openPanel();

  expect(panel.textContent).toContain("深色");
  expect(panel.textContent).toContain("浅色");
  expect(panel.textContent).toContain("跟随系统");
  expect(panel.textContent).toContain("冷峻石墨");
  expect(panel.textContent).toContain("水墨宣纸");
  expect(panel.textContent).toContain("青瓷云观");
});

test("一键切浅色：门户根元素去掉 .dark 并持久化", async () => {
  const panel = await openPanel();
  await act(async () => { option(panel, "浅色")?.click(); });

  expect(document.documentElement.classList.contains("dark")).toBe(false);
  expect(JSON.parse(window.localStorage.getItem("zhiying.canvas.appearance")!).mode).toBe("light");
});

test("一键切换皮肤主题包：写 data-skin 并持久化", async () => {
  const panel = await openPanel();
  await act(async () => { option(panel, "青瓷云观")?.click(); });

  expect(document.documentElement.dataset.skin).toBe("celadon");
  expect(JSON.parse(window.localStorage.getItem("zhiying.canvas.appearance")!).skin).toBe("celadon");
});
