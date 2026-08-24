import assert from "node:assert/strict";
import { test } from "vitest";

import { lastFrameSeekTime } from "./video-frame";

test("lastFrameSeekTime：duration-margin 且钳到 ≥0", () => {
  assert.equal(lastFrameSeekTime(10), 9.85);
  assert.equal(lastFrameSeekTime(0.1), 0);
  assert.equal(lastFrameSeekTime(1, 1), 0);
  assert.equal(lastFrameSeekTime(5, 1), 4);
  assert.equal(lastFrameSeekTime(Number.NaN), 0);
});
