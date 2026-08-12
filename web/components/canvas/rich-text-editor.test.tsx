/** @vitest-environment jsdom */

// LibTV 11.11/11.12 regression tests for the canvas rich-text editor.
//
// These tests pin the root causes fixed in this change:
//   1. Heading buttons drive setHeading (not toggleHeading), so re-clicking
//      the current level stays at that level instead of toggling off to a
//      paragraph.
//   2. List buttons first leave a heading (setParagraph) before toggling the
//      list, so the list action is not "dead" when the selection is inside a
//      heading node.
//   3. The expanded/fullscreen toolbar variant drops the expand/collapse control.
//   4. The inline editor surface sits above the selected node article (z-40 so
//      it is no longer hidden behind the z-30 selected article).
//   5. The expanded dialog is a single fixed inset-0 overlay (z-index 400,
//      8px backdrop blur) with a header carrying the node title and a
//      "close (ESC)" button - no second bordered editor card.
//   6. Toolbar buttons preserve the editor selection via mousedown.preventDefault
//      (LibTV 11.11).

import { beforeAll } from "vitest";
import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import {
  createRichTextDocument,
  type RichTextDocument,
} from "@/lib/zhiying/workflow-model";
import { RichTextEditor, RichTextEditorDialog } from "./rich-text-editor";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom does not implement getClientRects / getBoundingClientRect on Range
// (and on some code paths Element either), which ProseMirror's scrollIntoView
// calls after `chain().focus()`. The command still updates the document state;
// we just stub the rect APIs so the dispatched transaction does not throw an
// unhandled error mid-update. The empty rect/list is sufficient because the
// tests assert on the editor JSON, never on caret coordinates.
beforeAll(() => {
  const emptyRect: DOMRect = {
    x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0,
    toJSON: () => ({}),
  } as DOMRect;
  const emptyList: DOMRectList = {
    item: () => null,
    length: 0,
  } as unknown as DOMRectList;
  Element.prototype.getClientRects = function getClientRects() { return emptyList; };
  Element.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  const rangeCtor = globalThis.Range;
  if (rangeCtor?.prototype) {
    rangeCtor.prototype.getClientRects = function getClientRects() { return emptyList; };
    rangeCtor.prototype.getBoundingClientRect = function getBoundingClientRect() { return emptyRect; };
  }
});

const TICK = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function mount(initial: RichTextDocument, props?: Partial<React.ComponentProps<typeof RichTextEditor>>) {
  const captured: { document: RichTextDocument | null } = { document: null };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <RichTextEditor
        content={initial}
        onChange={(next) => { captured.document = next; }}
        {...props}
      />,
    );
  });
  return captured;
}

function clickButton(name: string) {
  const btn = container?.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
  assert(btn, `missing toolbar button ${name}`);
  act(() => { btn.click(); });
}

test("heading buttons use setHeading: re-clicking the current level keeps it as a heading", async () => {
  const captured = mount(createRichTextDocument("标题文字"));
  await act(async () => { clickButton("标题 1"); await TICK(); });
  const afterFirst = captured.document;
  assert(afterFirst, "expected an onChange after the first heading click");
  assert(
    afterFirst.content?.some((n) => n.type === "heading" && n.attrs?.level === 1),
    `expected a level-1 heading in the JSON, got ${JSON.stringify(afterFirst)}`,
  );

  // Second click on the SAME level: with setHeading the node stays a heading.
  // The legacy toggleHeading implementation would have flipped it back to a
  // paragraph here, which is the bug LibTV 11.11 calls out.
  await act(async () => { clickButton("标题 1"); await TICK(); });
  const afterSecond = captured.document;
  assert(afterSecond, "expected a second onChange");
  assert(
    afterSecond.content?.some((n) => n.type === "heading" && n.attrs?.level === 1),
    `re-clicking H1 must keep the heading (setHeading), got ${JSON.stringify(afterSecond)}`,
  );
});

test("list buttons leave a heading before toggling, so the list action is not dead", async () => {
  // Start inside a level-2 heading. Without the setParagraph step, TipTap
  // toggleBulletList is a no-op against a heading selection (LibTV 11.11).
  const headingDoc: RichTextDocument = {
    type: "doc",
    content: [{ type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "列表项" }] }],
  };
  const captured = mount(headingDoc);
  await act(async () => { clickButton("无序列表"); await TICK(); });
  const after = captured.document;
  assert(after, "expected an onChange after the bullet-list click");
  const stillHeading = after.content?.some((n) => n.type === "heading");
  const hasBulletList = after.content?.some((n) => n.type === "bulletList");
  assert(!stillHeading, `the heading must be converted before the list, got ${JSON.stringify(after)}`);
  assert(hasBulletList, `expected a bulletList in the JSON, got ${JSON.stringify(after)}`);
});

test("inline variant editor surface uses z-40 so it renders above the z-30 selected article", () => {
  mount(createRichTextDocument("内容"), { variant: "inline", canvasZoom: 1 });
  const editorSurface = container?.querySelector<HTMLElement>("[data-rich-text-inline-editor]");
  assert(editorSurface, "expected the inline editor surface to be mounted");
  // z-40 places it above the selected node article (z-30); z-10 (the buggy
  // value) would be hidden behind the empty article background.
  expect(editorSurface.className).toContain("z-40");
  // Toolbar must also be counter-scaled and present, anchored separately.
  const toolbar = container?.querySelector<HTMLElement>("[data-rich-text-toolbar]");
  assert(toolbar, "expected the floating toolbar to be mounted");
  expect(toolbar.className).toContain("z-40");
  expect(editorSurface.className).toContain("overflow-hidden");
  const proseMirror = editorSurface.querySelector<HTMLElement>(".ProseMirror");
  assert(proseMirror, "expected the inline ProseMirror surface");
  expect(proseMirror.className).toContain("max-h-full");
  expect(proseMirror.className).toContain("overflow-y-auto");
});

test("toolbar buttons call preventDefault on mousedown to preserve the editor selection", () => {
  mount(createRichTextDocument("选择我"));
  const preventSpy = vi.spyOn(MouseEvent.prototype, "preventDefault");
  const h1 = container?.querySelector<HTMLButtonElement>('button[aria-label="标题 1"]');
  assert(h1);
  h1.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  expect(preventSpy).toHaveBeenCalled();
  preventSpy.mockRestore();
});

test("expanded variant drops the expand/collapse toolbar button", () => {
  // LibTV 11.11: the fullscreen toolbar does not render the expand/collapse
  // control. Closing happens only via the overlay header.
  mount(createRichTextDocument("展开态"), { expanded: true });
  const expand = container?.querySelector('button[aria-label="展开编辑"]');
  const collapse = container?.querySelector('button[aria-label="收起编辑"]');
  expect(expand).toBeNull();
  expect(collapse).toBeNull();
  // The other 11 controls (background, H1, H2, H3, paragraph, bold, italic,
  // bullet list, ordered list, divider, copy) must still be present.
  for (const label of ["标题 1", "正文", "无序列表", "分割线", "复制内容"]) {
    const btn = container?.querySelector(`button[aria-label="${label}"]`);
    assert(btn, `expanded toolbar must still render ${label}`);
  }
});

test("RichTextEditorDialog renders a single fixed overlay with title, close button, and no bordered editor card", () => {
  const onClose = vi.fn();
  const initial = createRichTextDocument("对话框内容");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <RichTextEditorDialog
        title="我的节点标题"
        content={initial}
        onChange={() => {}}
        onClose={onClose}
      />,
    );
  });
  const overlay = container?.querySelector<HTMLElement>("[data-rich-text-dialog]");
  assert(overlay, "expected the dialog overlay");
  // LibTV 11.12: z-index 400, 8px backdrop blur, single inset-0 overlay.
  expect(overlay.className).toContain("z-[400]");
  expect(overlay.className).toContain("backdrop-blur-[8px]");
  expect(overlay.className).toContain("fixed");
  expect(overlay.className).toContain("inset-0");
  // Title is rendered in the header (the previous layout only had the close button).
  expect(overlay.textContent ?? "").toContain("我的节点标题");
  // Close button keeps the LibTV ESC contract.
  const closeBtn = overlay.querySelector<HTMLButtonElement>('button[aria-label="关闭 (ESC)"]');
  assert(closeBtn, "missing close button");
  act(() => closeBtn.click());
  expect(onClose).toHaveBeenCalledTimes(1);
  // LibTV 11.11: no second bordered editor card - the only section/card
  // chrome was removed; the sticky toolbar lives inside the max-w-3xl column.
  expect(overlay.querySelector("section")).toBeNull();
  // The centered content column is the LibTV 11.11 max-w-3xl container.
  expect(overlay.querySelector(".max-w-3xl")).not.toBeNull();
});
