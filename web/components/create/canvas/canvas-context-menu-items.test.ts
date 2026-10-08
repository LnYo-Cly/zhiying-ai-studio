import assert from "node:assert/strict";
import { test } from "vitest";

import { canvasContextMenuItems } from "./canvas-context-menu-items";

// vitest node 环境无 navigator → formatShortcut 按非 Apple 平台输出。
test("空白画布菜单项 hint 平台化且无游离字符（D5/D6）", () => {
  const items = canvasContextMenuItems({ nodeId: null, canUndo: true, canRedo: true });
  const byId = new Map(items.map((item) => [item.id, item]));

  assert.equal(byId.get("undo")?.hint, "Ctrl+Z");
  assert.equal(byId.get("redo")?.hint, "Ctrl+Shift+Z");
  // 整理画布显示真实快捷键而非裸 "0"；缩放适配随影策契约改为 Ctrl/Cmd+2（适配全部）。
  assert.equal(byId.get("fit")?.hint, "Alt+Shift+F");
  assert.equal(byId.get("zoomfit")?.hint, "Ctrl+2");
  for (const item of items) assert.notEqual(item.hint, "0");
});

test("节点右键菜单不含快捷键 hint", () => {
  const items = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false });
  assert.ok(items.every((item) => item.hint === undefined));
});
