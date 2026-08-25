/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

import { ScriptAssetReadiness, collectMissingRefs } from "./script-asset-readiness";
import type { WorkflowNode } from "@/lib/zhiying/workflow-types";

const referenceOptions = [
  { id: "img_style", label: "风格A", url: "https://storage/a.png" },
  { id: "img_comp", label: "构图B" }, // 无 url → 缺图
];
const characterNodes = [
  { id: "char_ok", title: "林知远", content: { kind: "image", url: "https://storage/c.png" } },
  { id: "char_no", title: "苏晚" }, // 无图 → 缺图
] as unknown as WorkflowNode[];
const content = {
  kind: "script" as const,
  styleRefNodeId: "img_style",
  scenes: [{
    id: "sc1", heading: "INT. 天台 - 夜", synopsis: "", body: "",
    locationRef: "img_comp", characterRefs: ["char_ok", "char_no"],
    shots: [{ id: "sh1", compositionRefNodeId: "img_style", number: 1, shotSize: "MS" as const, cameraAngle: "eye" as const, cameraMove: "static" as const, visual: "", dialogue: "", sfx: "", durationSeconds: 5, characterRefs: [] }],
  }],
};

test("G10：缺图清单 = 引用中无 url 的节点（去重、dangling 不算）", () => {
  const missing = collectMissingRefs(content, characterNodes, referenceOptions);
  assert.deepEqual(missing.map((m) => `${m.type}:${m.label}`).sort(), ["character:苏晚", "location:构图B"]);
});

test("G10：全部引用有图 → 清单为空、badge 隐藏", () => {
  const okContent = { ...content, scenes: [{ ...content.scenes[0], locationRef: "img_style", characterRefs: ["char_ok"], shots: [] }] };
  assert.equal(collectMissingRefs(okContent, characterNodes, referenceOptions).length, 0);
  const html = renderToStaticMarkup(<ScriptAssetReadiness content={okContent} characterNodes={characterNodes} referenceOptions={referenceOptions} />);
  assert.ok(!html.includes("引用缺图"));
});

test("G10：有缺图 → badge 计数渲染", () => {
  const html = renderToStaticMarkup(<ScriptAssetReadiness content={content} characterNodes={characterNodes} referenceOptions={referenceOptions} />);
  assert.ok(html.includes('data-asset-missing-count="2"'));
});
