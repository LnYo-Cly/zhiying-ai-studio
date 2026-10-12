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
import { RichTextEditor } from "./rich-text-editor";
import { RichTextEditorDialog } from "./rich-text-editor-dialog";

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
  mount(createRichTextDocument("内容"), { variant: "inline" });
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
  // 其余控件（撤销/背景色/H1/正文/粗体/删除线/列表/引用/代码/分割线/复制等）仍在。
  for (const label of ["撤销", "标题 1", "正文", "删除线", "引用", "无序列表", "分割线", "复制内容"]) {
    const btn = container?.querySelector(`button[aria-label="${label}"]`);
    assert(btn, `expanded toolbar must still render ${label}`);
  }
});

test("RichTextEditorDialog portals a single fixed overlay to document.body", () => {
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
  // ui Dialog portal 到 body；断言按组件库结构（backdrop/close 由 DialogContent 自带）
  const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-content"]');
  assert(overlay, "expected the dialog overlay");
  expect(overlay.closest("body")).toBe(document.body);
  expect(overlay.textContent ?? "").toContain("我的节点标题");
  const closeBtn = document.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]');
  assert(closeBtn, "missing close button");
  act(() => closeBtn.click());
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(overlay.querySelector("section")).toBeNull();
  expect(overlay.querySelector(".max-w-\\[920px\\]")).not.toBeNull();
  expect(overlay.querySelector("[data-rich-text-counts]")?.textContent).toContain("5 字");
  expect(overlay.querySelector("[data-rich-text-counts]")?.textContent).toContain("5 词");
  expect(overlay.textContent ?? "").toContain("已保存");
  const saveBtn = overlay.querySelector<HTMLButtonElement>("[data-rich-text-save]");
  assert(saveBtn, "missing save button");
  expect(saveBtn.disabled).toBe(true);
  expect(overlay.textContent ?? "").toContain("Ctrl/⌘S 保存");
  // cleanup portal
  act(() => root?.unmount());
  overlay.remove();
});

function mountDialog(initial: RichTextDocument, opts?: { onChange?: (next: RichTextDocument) => void; onClose?: () => void }) {
  const spies = { onChange: vi.fn(opts?.onChange), onClose: vi.fn(opts?.onClose) };
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <RichTextEditorDialog
        title="节点标题"
        content={initial}
        onChange={spies.onChange}
        onClose={spies.onClose}
      />,
    );
  });
  const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-content"]');
  assert(overlay, "expected the dialog overlay");
  return { overlay, spies };
}

function teardownDialog(overlay: HTMLElement) {
  act(() => root?.unmount());
  overlay.remove();
}

test("dialog buffers edits: toolbar change marks dirty, save commits once", async () => {
  const { overlay, spies } = mountDialog(createRichTextDocument("草稿内容"));
  // 分割线必改文档（插入 hr），借它把草稿变脏。
  const divider = overlay.querySelector<HTMLButtonElement>('button[aria-label="分割线"]');
  assert(divider, "missing divider button");
  act(() => { divider.click(); });
  await act(async () => { await TICK(); });
  expect(overlay.textContent ?? "").toContain("有未保存修改");
  expect(spies.onChange).not.toHaveBeenCalled();
  const saveBtn = overlay.querySelector<HTMLButtonElement>("[data-rich-text-save]");
  assert(saveBtn, "missing save button");
  expect(saveBtn.disabled).toBe(false);
  act(() => { saveBtn.click(); });
  expect(spies.onChange).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(spies.onChange.mock.calls[0]![0])).toContain("horizontalRule");
  await act(async () => { await TICK(); });
  expect(overlay.textContent ?? "").toContain("已保存");
  teardownDialog(overlay);
});

test("dialog close with dirty draft asks confirm; cancel keeps, ok closes", async () => {
  const { overlay, spies } = mountDialog(createRichTextDocument("确认内容"));
  const divider = overlay.querySelector<HTMLButtonElement>('button[aria-label="分割线"]');
  act(() => { divider!.click(); });
  await act(async () => { await TICK(); });
  const realConfirm = window.confirm;
  try {
    window.confirm = vi.fn(() => false) as unknown as typeof window.confirm;
    const closeBtn = document.querySelector<HTMLButtonElement>('[data-slot="dialog-close"]');
    act(() => { closeBtn!.click(); });
    expect(window.confirm).toHaveBeenCalledTimes(1);
    expect(spies.onClose).not.toHaveBeenCalled();
    (window.confirm as unknown as ReturnType<typeof vi.fn>).mockReturnValue(true);
    act(() => { closeBtn!.click(); });
    expect(spies.onClose).toHaveBeenCalledTimes(1);
  } finally {
    window.confirm = realConfirm;
  }
  teardownDialog(overlay);
});
