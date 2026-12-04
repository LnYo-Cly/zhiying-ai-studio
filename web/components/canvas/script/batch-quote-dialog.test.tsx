/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { BatchQuoteDialog } from "./batch-quote-dialog";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
});

function render(node: React.ReactNode) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
  return document.body;
}

test("视频批量报价弹窗展示草稿试拍优先开关并切换 480P/正片标签", () => {
  const onDraftChange = vi.fn();
  const onConfirm = vi.fn();
  render(
    <BatchQuoteDialog
      open
      quoting={false}
      rows={[{ number: 1, kind: "video", credits: 6 }, { number: 2, kind: "video", credits: 6 }]}
      draftVideoMode
      onDraftVideoModeChange={onDraftChange}
      onConfirm={onConfirm}
      onCancel={vi.fn()}
    />,
  );

  const toggleBox = document.body.querySelector("[data-batch-draft-toggle]");
  expect(toggleBox).not.toBeNull();
  expect(document.body.textContent).toContain("草稿试拍优先（480P）");
  expect(document.body.querySelector("[data-quote-rows]")?.textContent).toContain("视频 · 草稿 480P");

  const sw = toggleBox?.querySelector<HTMLElement>('[role="switch"]');
  expect(sw?.getAttribute("aria-checked")).toBe("true");
  act(() => { sw?.click(); });
  expect(onDraftChange).toHaveBeenCalledWith(false);

  act(() => {
    root!.render(
      <BatchQuoteDialog
        open
        quoting={false}
        rows={[{ number: 1, kind: "video", credits: 18 }]}
        draftVideoMode={false}
        onDraftVideoModeChange={onDraftChange}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
  });
  expect(document.body.querySelector("[data-quote-rows]")?.textContent).toContain("视频 · 正片");

  act(() => { document.body.querySelector<HTMLButtonElement>("[data-quote-confirm]")?.click(); });
  expect(onConfirm).toHaveBeenCalledTimes(1);
});

test("纯画面批量报价不渲染视频草稿试拍开关", () => {
  render(
    <BatchQuoteDialog
      open
      quoting={false}
      rows={[{ number: 1, kind: "image", credits: 2 }]}
      draftVideoMode
      onDraftVideoModeChange={vi.fn()}
      onConfirm={vi.fn()}
      onCancel={vi.fn()}
    />,
  );

  expect(document.body.querySelector("[data-batch-draft-toggle]")).toBeNull();
  expect(document.body.querySelector("[data-quote-rows]")?.textContent).toContain("画面");
});
