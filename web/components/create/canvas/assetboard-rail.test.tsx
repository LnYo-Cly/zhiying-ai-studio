/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { AssetboardRail } from "./assetboard-rail";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

const render = (view: "workflow" | "worldbook", onOpenTab = vi.fn(), onToggleWorldbook = vi.fn()) => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<AssetboardRail view={view} onOpenTab={onOpenTab} onToggleWorldbook={onToggleWorldbook} />));
  return { onOpenTab, onToggleWorldbook };
};

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

test("窄轨图标展开并直达对应 tab", () => {
  const { onOpenTab } = render("workflow");
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="画布"]')?.click());
  expect(onOpenTab).toHaveBeenCalledWith("canvas");
  act(() => host?.querySelector<HTMLButtonElement>('[aria-label="资产"]')?.click());
  expect(onOpenTab).toHaveBeenCalledWith("assets");
});

test("worldbook 视图渲染世界书目录开关并触发回调", () => {
  const { onToggleWorldbook } = render("worldbook");
  const btn = host?.querySelector<HTMLButtonElement>('[aria-label="世界书目录"]');
  expect(btn).not.toBeNull();
  act(() => btn?.click());
  expect(onToggleWorldbook).toHaveBeenCalledTimes(1);
});
