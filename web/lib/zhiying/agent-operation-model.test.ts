import assert from "node:assert/strict";
import { test } from "vitest";

import {
  mergeGenerationIntentsIntoPreview,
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

test("connect-nodes / select-nodes ops parse into the shared canvas vocabulary", () => {
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      { kind: "connect-nodes", sourceNodeId: "node_a", targetNodeId: "node_b" },
      { kind: "connect", source: "node_c", to: "node_d" },
      { kind: "select-nodes", nodeIds: ["node_a", "node_b"] },
      { kind: "select", nodeId: "node_e" },
    ]),
    "reply",
  );

  assert.ok(preview);
  assert.deepEqual(preview.operations.map((op) => op.kind), ["connect-nodes", "connect-nodes", "select-nodes", "select-nodes"]);
  assert.equal(preview.operations[0].sourceNodeId, "node_a");
  assert.equal(preview.operations[0].targetNodeId, "node_b");
  assert.equal(preview.operations[1].sourceNodeId, "node_c");
  assert.equal(preview.operations[1].targetNodeId, "node_d");
  assert.equal(preview.operations[2].title, "选中 2 个节点");
  assert.deepEqual(preview.operations[2].payload?.nodeIds, ["node_a", "node_b"]);
  assert.equal(preview.operations[3].targetNodeId, "node_e");
  assert.ok(preview.operations.every((op) => !op.confirmRequired));
});

test("addEdge camelCase kind from live backend output maps to connect-nodes", () => {
  // Real model output (recorded in agent_message.content_json) uses
  // {kind:"addEdge", from, to}; without normalisation the whole preview
  // silently parsed to null and the approval card never rendered.
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      { kind: "addEdge", from: "node_a", to: "node_b" },
      { kind: "add_edge", from: "node_c", to: "node_d" },
    ]),
    "reply",
  );

  assert.ok(preview);
  assert.equal(preview.operations.length, 2);
  assert.ok(preview.operations.every((op) => op.kind === "connect-nodes"));
  assert.equal(preview.operations[0].sourceNodeId, "node_a");
  assert.equal(preview.operations[0].targetNodeId, "node_b");
});

test("connect-nodes without both endpoints is dropped, not guessed", () => {
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      { kind: "connect-nodes", sourceNodeId: "node_a" },
      { kind: "select-nodes" },
    ]),
    "reply",
  );

  assert.equal(preview, null);
});

test("generation intents are not canvas ops", () => {
  // request_generation records a batch shaped {kind, previewId, payload} with no ops array.
  const preview = previewFromBackendWorkspaceOps(
    [{ previewId: "gen_1", summary: undefined, ops: undefined }],
    "reply",
  );

  assert.equal(preview, null);
});

test("live generation.intents merge into the pending preview (or create one)", () => {
  const intents = [
    { previewId: "gen_1", status: "needs_confirm" as const, modality: "video", prompt: "雨夜" },
  ];
  const created = mergeGenerationIntentsIntoPreview(null, intents, "reply");
  assert.ok(created);
  assert.equal(created.operations.length, 1);
  assert.equal(created.operations[0].kind, "generate-video");
  assert.equal(created.operations[0].confirmRequired, true);

  const merged = mergeGenerationIntentsIntoPreview(created, intents, "reply");
  assert.equal(merged?.operations.length, 2);
  assert.equal(mergeGenerationIntentsIntoPreview(merged, [], "reply"), merged);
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
