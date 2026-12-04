/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { DraftModePill } from "./draft-mode-pill";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
  return container;
}

test("DraftModePill toggles draft mode and displays low-cost preview badge only when enabled", () => {
  const onChange = vi.fn();
  const view = render(<DraftModePill checked={false} onCheckedChange={onChange} finalCredits={24} draftCredits={4} />);

  const pill = view.querySelector("[data-draft-mode-pill]");
  expect(pill?.getAttribute("data-draft-active")).toBe("false");
  expect(pill?.textContent).toContain("草稿试拍");
  expect(view.querySelector("[data-draft-preview-badge]")).toBeNull();

  const toggle = view.querySelector<HTMLElement>('[role="switch"]');
  expect(toggle?.getAttribute("aria-checked")).toBe("false");
  act(() => { toggle?.click(); });
  expect(onChange).toHaveBeenCalledWith(true);

  act(() => {
    root?.render(<DraftModePill checked onCheckedChange={onChange} draftModelName="Seedance Lite" finalCredits={24} draftCredits={4} />);
  });
  expect(view.querySelector("[data-draft-mode-pill]")?.getAttribute("data-draft-active")).toBe("true");
  expect(view.querySelector("[data-draft-preview-badge]")?.textContent).toBe("草稿 · 低耗预览");
});

test("DraftModePill ignores clicks while disabled", () => {
  const onChange = vi.fn();
  const view = render(<DraftModePill checked={false} disabled onCheckedChange={onChange} />);
  const labelSpan = view.querySelector<HTMLElement>("[data-draft-mode-pill] span");
  act(() => { labelSpan?.click(); });
  expect(onChange).not.toHaveBeenCalled();
});
