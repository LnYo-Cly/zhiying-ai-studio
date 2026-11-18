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

// C4 镜头认领：可创作节点在锁定项上方提供认领/取消认领入口。
test("可认领的未认领节点：认领项排在锁定节点上方", () => {
  const items = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, canClaimShot: true });
  const ids = items.map((item) => item.id);

  assert.ok(ids.includes("claim-shot"));
  assert.ok(!ids.includes("unclaim-shot"));
  assert.ok(ids.indexOf("claim-shot") < ids.indexOf("lock"));
  assert.equal(items.find((item) => item.id === "claim-shot")?.label, "认领此镜头");
});

test("他人已认领时可接手，本人已认领时提供取消认领", () => {
  const others = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, canClaimShot: true, shotHasAssignee: true });
  assert.equal(others.find((item) => item.id === "claim-shot")?.label, "接手此镜头");
  assert.equal(others.find((item) => item.id === "unclaim-shot")?.label, "取消镜头认领");

  const mine = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, canClaimShot: true, shotHasAssignee: true, shotClaimedByMe: true });
  assert.ok(!mine.map((item) => item.id).includes("claim-shot"));
  assert.ok(mine.map((item) => item.id).includes("unclaim-shot"));
});

test("不可认领节点、锁定节点与退役节点都没有认领项", () => {
  assert.ok(!canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false }).map((item) => item.id).includes("claim-shot"));
  assert.ok(!canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, canClaimShot: false, shotHasAssignee: true }).map((item) => item.id).includes("unclaim-shot"));

  const retired = canvasContextMenuItems({ nodeId: "n1", canUndo: false, canRedo: false, canClaimShot: true, nodeKind: "shot" });
  assert.deepEqual(retired.map((item) => item.id), ["locate", "sep1", "delete"]);
});
