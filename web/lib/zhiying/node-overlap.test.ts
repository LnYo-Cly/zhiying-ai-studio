import { describe, expect, test } from "vitest";
import { computeOverlapShifts } from "./node-overlap";

const box = (x: number, y: number, width = 200, height = 200) => ({ x, y, width, height });
const node = (id: string, x: number, y: number, width = 200, height = 200) => ({ id, box: box(x, y, width, height) });

describe("computeOverlapShifts", () => {
  test("returns no shifts when nothing intersects the new box", () => {
    const nodes = [node("a", 0, 800), node("b", 800, 0)];
    expect(computeOverlapShifts(box(100, 100, 350, 400), nodes).size).toBe(0);
  });

  test("moves one intersecting node below the new box bottom plus spacing", () => {
    // 节点 a 顶边在 400，新盒底边 500：统一位移 124，下移后顶边 = 524。
    const nodes = [node("a", 100, 400)];
    const shifts = computeOverlapShifts(box(100, 100, 350, 400), nodes);
    expect(shifts.get("a")).toBe(124);
  });

  test("moves a column of intersecting nodes as a group, preserving relative layout", () => {
    // a/b 都相交：按最靠上的 a 让出下缘算统一位移 124，b 也走 124（相对位置不变）。
    const nodes = [node("a", 100, 400), node("b", 100, 450)];
    const shifts = computeOverlapShifts(box(100, 100, 350, 400), nodes);
    expect(shifts.get("a")).toBe(124); // 500 - 400 + 24
    expect(shifts.get("b")).toBe(124);
  });

  test("does not chase nodes pushed onto lower nodes — single pass only", () => {
    // b 顶边 700 在新盒底边 500 之下、不相交 → 不动（即使 a 被推下来可能压到它）。
    const nodes = [node("a", 100, 400), node("b", 100, 700)];
    const shifts = computeOverlapShifts(box(100, 100, 350, 400), nodes);
    expect(shifts.get("a")).toBe(124);
    expect(shifts.has("b")).toBe(false);
  });

  test("does not move nodes in a different column even when vertically inside the box range", () => {
    const nodes = [node("a", 600, 300)]; // 水平不相交
    expect(computeOverlapShifts(box(100, 100, 350, 400), nodes).size).toBe(0);
  });

  test("skips the resized node itself and nodes merely touching edges", () => {
    const nodes = [node("self", 100, 100), node("edge", 100, 500)]; // edge 顶边 == 盒底边 → 不相交
    const shifts = computeOverlapShifts(box(100, 100, 350, 400), nodes, "self");
    expect(shifts.size).toBe(0);
  });
});
