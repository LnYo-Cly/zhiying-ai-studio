import assert from "node:assert/strict";
import { test } from "vitest";

import {
  createAgentPreview,
  operationsFromGenerationIntents,
  previewFromBackendWorkspaceOps,
} from "./agent-operation-model";

function opsBatch(ops: unknown[]) {
  return [{ previewId: "prev_1", summary: "后端提议", ops }];
}

test("backend nodeKind is trusted verbatim", () => {
  // The Chinese text heuristic matches none of the canonical English kinds, so routing every
  // op through it turned "character"/"scene" into the default "shot".
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      { kind: "add-node", nodeKind: "character", title: "主角色卡" },
      { kind: "add-node", nodeKind: "scene", title: "场景卡" },
      { kind: "add-node", nodeKind: "director" },
    ]),
    "reply",
  );

  assert.ok(preview);
  assert.deepEqual(preview.operations.map((op) => op.nodeKind), ["character", "scene", "director"]);
});

test("falls back to the text heuristic only when nodeKind is absent or unknown", () => {
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      { kind: "add-node", title: "加一个角色" },
      { kind: "add-node", nodeKind: "not-a-kind", title: "场景说明" },
    ]),
    "reply",
  );

  assert.ok(preview);
  assert.deepEqual(preview.operations.map((op) => op.nodeKind), ["character", "scene"]);
});

test("an agent-proposed title reaches apply, not just the card", () => {
  // The card promised 主角色卡 while apply wrote the node template's default text.
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([{ kind: "add-node", nodeKind: "character", title: "主角色卡" }]),
    "reply",
  );

  assert.equal(preview?.operations[0].title, "主角色卡");
  assert.equal(preview?.operations[0].payload?.title, "主角色卡");
});

test("no title proposed means apply keeps the node template default", () => {
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([{ kind: "add-node", nodeKind: "character" }]),
    "reply",
  );

  assert.equal(preview?.operations[0].title, "新增角色");
  assert.equal(preview?.operations[0].payload?.title, undefined);
});

test("generation intents are not canvas ops", () => {
  // request_generation records a batch shaped {kind, previewId, payload} with no ops array.
  const preview = previewFromBackendWorkspaceOps(
    [{ previewId: "gen_1", summary: undefined, ops: undefined }],
    "reply",
  );

  assert.equal(preview, null);
});

test("generation intents map to confirm-required ops carrying their previewId", () => {
  const operations = operationsFromGenerationIntents([
    { previewId: "gen_1", status: "needs_confirm", modality: "video", modelId: "seedance-2.0", prompt: "雨夜街道" },
    { previewId: "gen_2", status: "needs_confirm", modality: "image", modelId: "gpt-image-2", prompt: "角色定妆" },
  ]);

  assert.equal(operations.length, 2);
  assert.ok(operations.every((op) => op.confirmRequired), "generation spends credits, must be gated");
  assert.deepEqual(operations.map((op) => op.payload?.generationPreviewId), ["gen_1", "gen_2"]);
  assert.equal(operations[0].title, "生成视频");
  assert.equal(operations[1].title, "生成图片");
});

test("explicitOnly keeps free-form messages out of the local fast path", () => {
  const context = { selectedNodeId: "node_1" as never, selectedNodeTitle: "分镜 01" };

  // Without it, any text with a node selected resolves locally and never reaches the agent.
  assert.ok(createAgentPreview("帮我想想这段怎么改", context));
  assert.equal(createAgentPreview("帮我想想这段怎么改", { ...context, explicitOnly: true }), null);

  // Explicit structural commands still short-circuit locally.
  assert.ok(createAgentPreview("添加一个角色节点", { ...context, explicitOnly: true }));
});
