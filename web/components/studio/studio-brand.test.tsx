/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";

import { StudioBrand } from "./studio-brand";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function renderBrand() {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<StudioBrand />));
  return host;
}

test("品牌字标使用主题墨色，浅色主题下不写死白字", () => {
  const container = renderBrand();
  const link = container.querySelector<HTMLAnchorElement>('a[aria-label="知影首页"]');
  const strokeGroup = container.querySelector<SVGGElement>("svg g");

  expect(link?.className).toContain("text-ink");
  expect(link?.className).not.toContain("text-white");
  expect(strokeGroup?.getAttribute("stroke")).toBe("currentColor");
});
