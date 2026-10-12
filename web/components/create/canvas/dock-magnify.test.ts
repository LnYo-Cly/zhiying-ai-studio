import assert from "node:assert/strict";
import { test } from "vitest";

import { DOCK_MAGNIFY, proximitySize } from "./dock-magnify";

const { base, magnified, distance: range } = DOCK_MAGNIFY;

test("proximitySize returns magnified at center", () => {
  assert.equal(proximitySize(0, base, magnified, range, true), magnified);
});

test("proximitySize falls back to base at and beyond range", () => {
  assert.equal(proximitySize(range, base, magnified, range, true), base);
  assert.equal(proximitySize(range + 50, base, magnified, range, true), base);
  assert.equal(proximitySize(-range - 1, base, magnified, range, true), base);
});

test("proximitySize decays quadratically inside range", () => {
  const half = proximitySize(range / 2, base, magnified, range, true);
  // proximity=0.5 → base + 6*0.25
  assert.equal(half, base + (magnified - base) * 0.25);
  const quarter = proximitySize(range / 4, base, magnified, range, true);
  assert.ok(quarter > half && quarter < magnified);
});

test("proximitySize is symmetric around center", () => {
  assert.equal(
    proximitySize(30, base, magnified, range, true),
    proximitySize(-30, base, magnified, range, true),
  );
});

test("proximitySize returns base when disabled or mouse left", () => {
  assert.equal(proximitySize(0, base, magnified, range, false), base);
  assert.equal(proximitySize(Number.POSITIVE_INFINITY, base, magnified, range, true), base);
  assert.equal(proximitySize(Number.NaN, base, magnified, range, true), base);
});
