import assert from "node:assert/strict";
import { test } from "vitest";

import {
  previewFromApproval,
  previewFromBackendWorkspaceOps,
} from "./agent-operation-model";

function opsBatch(ops: unknown[]) {
  return [{ previewId: "prev_1", summary: "后端提议", ops }];
}

test("backend nodeKind is trusted verbatim", () => {
  // The Chinese text heuristic matches none of the canonical English kinds, so routing every
  // op through it turned "character"/"scene" into the default kind.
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

test("upsert-worldbook-entry maps to a worldbook op with the proposed entry intact", () => {
  // H5 reflow: the agent promotes a session fact into a project-level worldbook entry;
  // the approval card must surface it instead of silently dropping the op.
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([
      {
        kind: "upsert-worldbook-entry",
        entry: { kind: "character", title: "林晚", summary: "冷峻黑发的调查员", details: "黑色短发、左眉有疤", tags: ["主角"], hard: true },
      },
      // 模型可能拍平字段不带 entry 包装——同样要能进审批卡。
      { kind: "addWorldbookEntry", kind2: "ignored", title: "雨夜天台", summary: "旧城区天台" },
    ]),
    "reply",
  );

  assert.ok(preview);
  assert.equal(preview.operations.length, 2);
  assert.equal(preview.operations[0].kind, "upsert-worldbook-entry");
  assert.equal(preview.operations[0].title, "世界书·林晚");
  const entry = preview.operations[0].payload?.entry as Record<string, unknown>;
  assert.equal(entry.title, "林晚");
  assert.equal(entry.hard, true);
  assert.equal(preview.operations[1].kind, "upsert-worldbook-entry");
  assert.equal(preview.operations[1].title, "世界书·雨夜天台");
});

test("upsert-worldbook-entry without a title is dropped, not guessed", () => {
  const preview = previewFromBackendWorkspaceOps(
    opsBatch([{ kind: "upsert-worldbook-entry", entry: { kind: "scene", summary: "没标题" } }]),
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

test("workspace_propose_ops wait → 画布操作审批卡（携带 waitId）", () => {
  const preview = previewFromApproval({
    waitId: "wait_1",
    toolName: "workspace_propose_ops",
    callId: "c1",
    arguments: { summary: "加一个分镜", ops: [{ kind: "add-node", nodeKind: "shot", title: "分镜A" }] },
  });
  assert.ok(preview);
  assert.equal(preview.waitId, "wait_1");
  assert.equal(preview.toolName, "workspace_propose_ops");
  assert.equal(preview.operations.length, 1);
  assert.equal(preview.operations[0].kind, "add-node");
  // shot 已退役：声明 kind 不被承认，「分镜」启发式降级映射到脚本节点。
  assert.equal(preview.operations[0].nodeKind, "script");
});

test("request_generation wait → 生成审批卡（confirm-required op，携带 waitId）", () => {
  const preview = previewFromApproval({
    waitId: "wait_9",
    toolName: "request_generation",
    arguments: { modality: "image", modelId: "gpt-image-2", prompt: "角色定妆", aspectRatio: "16:9" },
  });
  assert.ok(preview);
  assert.equal(preview.waitId, "wait_9");
  assert.equal(preview.operations.length, 1);
  assert.equal(preview.operations[0].kind, "generate-video");
  assert.equal(preview.operations[0].confirmRequired, true);
  assert.equal(preview.operations[0].title, "生成图片");
  assert.equal(preview.operations[0].payload?.modelId, "gpt-image-2");
});

test("未知审批工具兜底成通用卡而不是消失", () => {
  const preview = previewFromApproval({ waitId: "wait_x", toolName: "some_future_tool", arguments: {} });
  assert.ok(preview);
  assert.equal(preview.waitId, "wait_x");
  assert.equal(preview.operations[0].confirmRequired, true);
});

test("空 ops 的 ops 审批不产生卡", () => {
  const preview = previewFromApproval({ waitId: "wait_e", toolName: "workspace_propose_ops", arguments: { ops: [] } });
  assert.equal(preview, null);
});
