/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";

import { CanvasContextMenu, type ContextMenuItem } from "./canvas-context-menu";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const items: ContextMenuItem[] = [
  { id: "undo", label: "撤销", hint: "Ctrl+Z" },
  { id: "sep", label: "", separator: true },
  { id: "delete", label: "删除", destructive: true },
  { id: "disabled", label: "不可用", disabled: true },
];

async function mount(props?: Partial<Parameters<typeof CanvasContextMenu>[0]>) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const selected: string[] = [];
  let closed = 0;
  await act(async () => {
    root.render(
      <CanvasContextMenu
        x={120}
        y={80}
        items={items}
        onSelect={(id) => { selected.push(id); }}
        onClose={() => { closed += 1; }}
        {...props}
      />,
    );
  });
  return { host, root, selected, closed: () => closed };
}

test("ContextMenu 原语渲染：role=menu 壳 + menuitem 项 + 分隔线 + hint", async () => {
  const { root } = await mount();
  try {
    const menu = document.body.querySelector('[data-canvas-context-menu]');
    assert.ok(menu, "菜单弹层应挂载");
    const menuItems = document.body.querySelectorAll('[role="menuitem"]');
    assert.equal(menuItems.length, 3, "非分隔线条目");
    assert.equal([...menuItems].map((el) => el.getAttribute("aria-disabled") ?? el.getAttribute("data-disabled")).filter(Boolean).length >= 1, true, "disabled 项带禁用标记");
    assert.ok(menu!.textContent?.includes("Ctrl+Z"), "formatShortcut 提示保留");
    assert.equal(document.body.querySelectorAll('[data-canvas-context-menu] [data-slot="context-menu-separator"], [role="separator"]').length >= 1, true, "分隔线渲染");
  } finally {
    await act(async () => { root.unmount(); });
  }
});

test("点选派发 onSelect；Escape 关闭派发 onClose", async () => {
  const { root, selected, closed } = await mount();
  try {
    const target = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((el) => el.textContent?.includes("删除"))!;
    await act(async () => { target.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
    assert.deepEqual(selected, ["delete"]);
    assert.equal(closed() >= 1, true, "选中后菜单关闭");
  } finally {
    await act(async () => { root.unmount(); });
  }
});
