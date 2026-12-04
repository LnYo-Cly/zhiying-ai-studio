import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { formatRefRankBadge, moveByDelta, moveToFront, reorderList } from "./reference-order-utils";

describe("reference-order-utils", () => {
  test("reorderList：前移、后移、越界与不可变性", () => {
    const base = ["a", "b", "c", "d"];
    assert.deepEqual(reorderList(base, 0, 2), ["b", "c", "a", "d"]);
    assert.deepEqual(reorderList(base, 3, 1), ["a", "d", "b", "c"]);
    assert.deepEqual(reorderList(base, 1, 1), ["a", "b", "c", "d"]);
    assert.deepEqual(reorderList(base, -1, 2), ["a", "b", "c", "d"]);
    assert.deepEqual(reorderList(base, 1, 9), ["a", "b", "c", "d"]);
    assert.deepEqual(base, ["a", "b", "c", "d"]); // 原数组不被原地修改
  });

  test("moveToFront：置顶为首参考", () => {
    assert.deepEqual(moveToFront(["a", "b", "c"], 2), ["c", "a", "b"]);
    assert.deepEqual(moveToFront(["a", "b", "c"], 0), ["a", "b", "c"]);
    assert.deepEqual(moveToFront(["only"], 0), ["only"]);
  });

  test("moveByDelta：左移/右移及边界钳制", () => {
    assert.deepEqual(moveByDelta(["a", "b", "c"], 1, -1), ["b", "a", "c"]);
    assert.deepEqual(moveByDelta(["a", "b", "c"], 1, 1), ["a", "c", "b"]);
    assert.deepEqual(moveByDelta(["a", "b", "c"], 0, -1), ["a", "b", "c"]);
    assert.deepEqual(moveByDelta(["a", "b", "c"], 2, 1), ["a", "b", "c"]);
  });

  test("formatRefRankBadge：首参考高亮徽标与序号徽标", () => {
    assert.deepEqual(formatRefRankBadge(0), { rank: 1, label: "#1 首参考", shortLabel: "#1", isPrimary: true });
    assert.deepEqual(formatRefRankBadge(1), { rank: 2, label: "#2", shortLabel: "#2", isPrimary: false });
    assert.deepEqual(formatRefRankBadge(2), { rank: 3, label: "#3", shortLabel: "#3", isPrimary: false });
  });
});
