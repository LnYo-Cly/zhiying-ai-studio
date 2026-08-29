import assert from "node:assert/strict";
import { test } from "vitest";

import { COMPOSE_PROMPTS_BATCH_SIZE, buildStyleContext, chunk } from "./script-compose-prompts";

test("chunk：按批大小切分，不满一批保留尾部，空数组 → []", () => {
  assert.deepEqual(chunk([], 12), []);
  assert.deepEqual(chunk([1, 2, 3], 12), [[1, 2, 3]]);
  const thirteen = Array.from({ length: 13 }, (_, i) => i);
  assert.deepEqual(chunk(thirteen, 12).map((b) => b.length), [12, 1]);
  assert.equal(COMPOSE_PROMPTS_BATCH_SIZE, 12);
});

test("buildStyleContext：styleRef 标题 + 世界书风格句拼接，均可空", () => {
  assert.equal(buildStyleContext({ styleRefNodeId: "node_style_1" }, "竖屏漫剧，冷色电影感", "赛博霓虹"), "赛博霓虹；竖屏漫剧，冷色电影感");
  assert.equal(buildStyleContext({ styleRefNodeId: "node_style_1" }, undefined, "赛博霓虹"), "赛博霓虹");
  assert.equal(buildStyleContext({ styleRefNodeId: undefined }, "冷色电影感"), "冷色电影感");
  assert.equal(buildStyleContext({ styleRefNodeId: undefined }), "");
  assert.equal(buildStyleContext({ styleRefNodeId: "node_style_1" }, "  ", "  "), ""); // 空白视为未设
});
