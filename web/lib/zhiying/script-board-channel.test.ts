/** @vitest-environment jsdom */

/**
 * script 卡上编辑器写回通道：整块 V2 content 经 CustomEvent 写回节点（可撤销）。
 * 同 display-nodes 通道模式：dispatch* 派发 → attach*Listener 落 setWorkflow。
 */

import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import {
  applyScriptBoardContent,
  attachScriptBoardListener,
  dispatchScriptBoardContent,
  SCRIPT_BOARD_EVENT,
} from "./script-storyboard";
import type { ScriptNodeContentV2, WorkflowDocument } from "./workflow-types";
import { createEmptyWorkflow } from "./workflow-model";

function workflowWith(nodes: WorkflowDocument["nodes"]): WorkflowDocument {
  return { ...createEmptyWorkflow(), nodes };
}

function scriptNode(content: ScriptNodeContentV2) {
  return {
    id: "node_script", kind: "script", title: "分镜脚本", box: { x: 0, y: 0, width: 920, height: 360 },
    status: "idle", content,
  };
}

const CONTENT: ScriptNodeContentV2 = {
  kind: "script",
  scenes: [{
    id: "sc_1", heading: "INT. 天台 - 夜", synopsis: "", body: "", characterRefs: [],
    shots: [{
      id: "sh_1", number: 1, shotSize: "WS", cameraAngle: "low", cameraMove: "static",
      visual: "少女眺望灯火", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [],
    }],
  }],
};

afterEach(() => {
  vi.restoreAllMocks();
});

test("applyScriptBoardContent：整块替换 script 节点 content", () => {
  const before = workflowWith([scriptNode({ kind: "script", scenes: [] }) as never]);
  const next = applyScriptBoardContent(before, "node_script" as never, CONTENT);
  assert.equal(next.nodes[0].content, CONTENT);
  assert.notEqual(next, before);
});

test("applyScriptBoardContent：非 script 节点原样返回", () => {
  const before = workflowWith([{ ...scriptNode(CONTENT), id: "node_text", kind: "text" } as never]);
  assert.equal(applyScriptBoardContent(before, "node_text" as never, CONTENT), before);
});

test("attach + dispatch 往返：写回落 setWorkflow 并压撤销栈", () => {
  const before = workflowWith([scriptNode({ kind: "script", scenes: [] }) as never]);
  let current = before;
  const setWorkflow = vi.fn((updater: (w: WorkflowDocument) => WorkflowDocument) => { current = updater(current); });
  const pushCanvasSnapshot = vi.fn();
  const detach = attachScriptBoardListener({ setWorkflow: setWorkflow as never, pushCanvasSnapshot });
  try {
    dispatchScriptBoardContent("node_script" as never, CONTENT);
    assert.equal(setWorkflow.mock.calls.length, 1);
    assert.equal(pushCanvasSnapshot.mock.calls.length, 1);
    assert.equal(current.nodes[0].content, CONTENT);
  } finally {
    detach();
  }
});

test("attach：非法 detail 不写回", () => {
  const setWorkflow = vi.fn();
  const detach = attachScriptBoardListener({ setWorkflow: setWorkflow as never });
  try {
    window.dispatchEvent(new CustomEvent(SCRIPT_BOARD_EVENT, { detail: null }));
    window.dispatchEvent(new CustomEvent(SCRIPT_BOARD_EVENT, { detail: { nodeId: "node_script" } }));
    window.dispatchEvent(new CustomEvent(SCRIPT_BOARD_EVENT, { detail: { nodeId: "node_script", content: { kind: "text" } } }));
    assert.equal(setWorkflow.mock.calls.length, 0);
  } finally {
    detach();
  }
});
