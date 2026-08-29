import assert from "node:assert/strict";
import { test } from "vitest";

import { collectHardConstraints, createDefaultWorldbook, type WorldbookEntry } from "./worldbook-model";

test("createDefaultWorldbook: tone/style 置空，demo 条目带「示例：」前缀且不置 hard（W3 止血）", () => {
  const doc = createDefaultWorldbook("proj_demo");
  assert.equal(doc.tone, "");
  assert.equal(doc.style, "");
  assert.ok(doc.entries.length > 0);
  for (const entry of doc.entries) {
    assert.ok(entry.title.startsWith("示例："), `demo 条目应带前缀：${entry.title}`);
    assert.equal(entry.hard, false, "demo 条目不得以 hard 形式进入生成注入");
  }
  for (const rule of doc.hardRules) {
    assert.ok(!rule.includes("天台") && !rule.includes("林澈"), `hardRules 不得残留 demo 专属内容：${rule}`);
  }
});

test("collectHardConstraints: hardRules 在前，hard 条目按「标题：details」拼一句（W1 接线源）", () => {
  const doc = createDefaultWorldbook("proj_demo");
  const hard: WorldbookEntry = { id: "a", kind: "character", title: "林澈", summary: "摘要兜底", details: "黑色短发、偏瘦高。", tags: [], hard: true, updatedAt: "2026-08-25T00:00:00.000Z" };
  const soft: WorldbookEntry = { id: "b", kind: "scene", title: "天台", summary: "软条目", details: "不应出现", tags: [], hard: false, updatedAt: "2026-08-25T00:00:00.000Z" };
  doc.entries = [hard, soft];
  doc.hardRules = ["保持人物脸型稳定。"];
  assert.equal(collectHardConstraints(doc), "保持人物脸型稳定。；林澈：黑色短发、偏瘦高。");
});

test("collectHardConstraints: details 为空时回退 summary；全部为空返回空串", () => {
  const doc = createDefaultWorldbook("proj_demo");
  doc.hardRules = [];
  doc.entries = [
    { id: "a", kind: "rule", title: "视觉基调", summary: "冷色高反差。", details: "", tags: [], hard: true, updatedAt: "2026-08-25T00:00:00.000Z" },
  ];
  assert.equal(collectHardConstraints(doc), "视觉基调：冷色高反差。");

  doc.entries = [];
  assert.equal(collectHardConstraints(doc), "");
});
