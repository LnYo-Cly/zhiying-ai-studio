/** @vitest-environment jsdom */

/** script 完整面板入口事件：双击卡 / 卡上「完整编辑」键 → 选中 + 开详情抽屉。 */

import assert from "node:assert/strict";
import { test, vi } from "vitest";
import {
  attachScriptDetailOpenListener,
  dispatchScriptDetailOpen,
  SCRIPT_DETAIL_OPEN_EVENT,
} from "./canvas-script-detail";

test("dispatch → 选中节点并打开详情抽屉", () => {
  const setSelectedNodeId = vi.fn();
  const setDetailNodeId = vi.fn();
  const detach = attachScriptDetailOpenListener({ setSelectedNodeId: setSelectedNodeId as never, setDetailNodeId: setDetailNodeId as never });
  try {
    dispatchScriptDetailOpen("node_script" as never);
    assert.deepEqual(setSelectedNodeId.mock.calls, [["node_script"]]);
    assert.deepEqual(setDetailNodeId.mock.calls, [["node_script"]]);
  } finally {
    detach();
  }
});

test("空 detail 不触发", () => {
  const setSelectedNodeId = vi.fn();
  const setDetailNodeId = vi.fn();
  const detach = attachScriptDetailOpenListener({ setSelectedNodeId: setSelectedNodeId as never, setDetailNodeId: setDetailNodeId as never });
  try {
    window.dispatchEvent(new CustomEvent(SCRIPT_DETAIL_OPEN_EVENT, { detail: null }));
    window.dispatchEvent(new CustomEvent(SCRIPT_DETAIL_OPEN_EVENT, { detail: {} }));
    assert.equal(setSelectedNodeId.mock.calls.length, 0);
    assert.equal(setDetailNodeId.mock.calls.length, 0);
  } finally {
    detach();
  }
});
