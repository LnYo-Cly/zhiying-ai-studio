import assert from "node:assert/strict";
import { describe, test } from "vitest";

import type { WorkflowNode } from "./workflow-model";
import { buildSnapLines, resolveBoxSnap, snapThreshold } from "./canvas-snap";

function node(id: string, x: number, y: number, width = 320, height = 180): WorkflowNode {
  return { id: id as WorkflowNode["id"], kind: "text", title: id, box: { x, y, width, height } } as WorkflowNode;
}

describe("snapThreshold", () => {
  test("随 zoom 收缩且保底 4", () => {
    assert.equal(snapThreshold(1), 8);
    assert.equal(snapThreshold(0.5), 16);
    assert.equal(snapThreshold(8), 4);
    assert.equal(snapThreshold(0.01), 800); // 屏幕距离恒定 8px：世界阈值 = 8/zoom
    assert.equal(snapThreshold(4), 4); // base/zoom=2 触保底 4
  });
});

describe("buildSnapLines", () => {
  test("每节点贡献边+中心六条线，排除被拖集合", () => {
    const lines = buildSnapLines([node("a", 0, 0, 100, 50), node("b", 200, 300)], new Set(["a" as WorkflowNode["id"]]));
    assert.deepEqual(lines.x, [200, 360, 520]);
    assert.deepEqual(lines.y, [300, 390, 480]);
  });
  test("端口吸附等价于「边界 x + 中心 y」：候选集天然包含端口点", () => {
    const lines = buildSnapLines([node("a", 100, 40, 200, 80)], new Set());
    // 输出端口 = (x+width, y+height/2) = (300, 80)
    assert.ok(lines.x.includes(300));
    assert.ok(lines.y.includes(80));
  });
});

describe("resolveBoxSnap", () => {
  const lines = buildSnapLines([node("target", 400, 200, 200, 100)], new Set());
  // target 候选 x: 400/500/600;y: 200/250/300

  test("阈值内吸附到最近候选线，guide 记录命中线", () => {
    const res = resolveBoxSnap({ x: 396, y: 190, width: 100, height: 50 }, lines, 8);
    assert.equal(res.x, 400);
    assert.equal(res.guides.x, 400);
    assert.equal(res.y, 190); // y 无命中原样返回
    assert.equal(res.guides.y, undefined);
  });

  test("右缘可对齐目标右缘，中心可对齐中心", () => {
    const res = resolveBoxSnap({ x: 295, y: 0, width: 210, height: 50 }, lines, 8);
    // 中心 x=295+105=400 → 命中 target 左边 400
    assert.equal(res.x, 295);
    assert.equal(res.guides.x, 400);
  });

  test("超阈值不吸附", () => {
    const res = resolveBoxSnap({ x: 380, y: 0, width: 100, height: 50 }, lines, 8);
    assert.equal(res.x, 380);
    assert.equal(res.guides.x, undefined);
    assert.equal(res.guides.y, undefined);
  });

  test("多个候选取 |delta| 最小者", () => {
    // own left=401：候选 400 delta=-1,候选 500 delta=+99 —— 取 400
    const res = resolveBoxSnap({ x: 401, y: 0, width: 100, height: 50 }, lines, 8);
    assert.equal(res.guides.x, 400);
  });

  test("空候选集恒不吸附", () => {
    const res = resolveBoxSnap({ x: 396, y: 196, width: 100, height: 50 }, { x: [], y: [] }, 8);
    assert.equal(res.x, 396);
    assert.equal(res.y, 196);
    assert.equal(res.guides.x, undefined);
    assert.equal(res.guides.y, undefined);
  });
});
