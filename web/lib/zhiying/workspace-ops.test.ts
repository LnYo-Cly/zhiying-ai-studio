import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, createSeedWorkflow, getWorkflowNode, type WorkflowNodeId } from "./workflow-model";
import { createDefaultWorldbook, createWorldbookEntry } from "./worldbook-model";
import {
  applyWorkspaceOps,
  cloneWorkspaceSnapshot,
  type WorkspaceSnapshot,
} from "./workspace-ops";

function baseSnapshot(prompt = "rain night"): WorkspaceSnapshot {
  const workflow = createSeedWorkflow(prompt);
  return {
    workflow,
    worldbook: createDefaultWorldbook(workflow.projectId),
  };
}

test("add-node / delete-node / update-node mutate workflow only", () => {
  const snap = baseSnapshot();
  const beforeCount = snap.workflow.nodes.length;
  const character = snap.workflow.nodes.find((node) => node.kind === "character");
  assert.ok(character);

  const withNode = applyWorkspaceOps(snap, [
    {
      kind: "add-node",
      nodeKind: "script",
      position: { x: 100, y: 100 },
      connectFromNodeId: character.id,
      status: "default",
    },
  ]);
  assert.equal(withNode.workflow.nodes.length, beforeCount + 1);
  assert.equal(withNode.worldbook.entries.length, snap.worldbook.entries.length);

  const added = withNode.workflow.nodes.at(-1);
  assert.ok(added);
  assert.equal(added.kind, "script");
  assert.ok(withNode.workflow.edges.some((edge) => edge.source.nodeId === character.id && edge.target.nodeId === added.id));

  const updated = applyWorkspaceOps(withNode, [
    { kind: "update-node", nodeId: added.id, status: "active", summary: "patched" },
  ]);
  const patched = getWorkflowNode(updated.workflow, added.id);
  assert.equal(patched?.status, "active");
  assert.equal(patched?.summary, "patched");

  const deleted = applyWorkspaceOps(updated, [{ kind: "delete-node", nodeId: added.id }]);
  assert.equal(deleted.workflow.nodes.length, beforeCount);
  assert.equal(getWorkflowNode(deleted.workflow, added.id), undefined);
  assert.ok(!deleted.workflow.edges.some((edge) => edge.source.nodeId === added.id || edge.target.nodeId === added.id));
});

test("add-node nudges an occupied spawn position by (+40,+40) steps (I5, agent ops 同一开口)", () => {
  const empty = createEmptyWorkflow();
  const existing = addWorkflowNode(empty, "scene", { x: 100, y: 100 });
  const snap: WorkspaceSnapshot = {
    workflow: existing.workflow,
    worldbook: createDefaultWorldbook(existing.workflow.projectId),
  };
  const applied = applyWorkspaceOps(snap, [
    { kind: "add-node", nodeKind: "scene", position: { x: 100, y: 100 } },
  ]);
  const added = applied.workflow.nodes.at(-1)!;
  // scene 模板 184x126：(100,100)..(220,220) 逐步仍与既有节点相交，(260,260) 脱开。
  assert.deepEqual({ x: added.box.x, y: added.box.y }, { x: 260, y: 260 });
});

test("upsert-worldbook-entry inserts then updates", () => {
  const snap = baseSnapshot("worldbook ops");
  const entry = createWorldbookEntry("character", "2026-07-26T00:00:00.000Z");
  entry.title = "新角色";
  entry.summary = "摘要";

  const inserted = applyWorkspaceOps(snap, [{ kind: "upsert-worldbook-entry", entry }]);
  assert.equal(inserted.worldbook.entries.length, snap.worldbook.entries.length + 1);
  assert.ok(inserted.worldbook.entries.some((item) => item.id === entry.id && item.title === "新角色"));

  const next = { ...entry, title: "改名", summary: "更新后" };
  const updated = applyWorkspaceOps(inserted, [{ kind: "upsert-worldbook-entry", entry: next }]);
  assert.equal(updated.worldbook.entries.length, inserted.worldbook.entries.length);
  const found = updated.worldbook.entries.find((item) => item.id === entry.id);
  assert.equal(found?.title, "改名");
  assert.equal(found?.summary, "更新后");
});

test("replace-workspace swaps both docs; undo restores via replace", () => {
  const emptyWorkflow = createEmptyWorkflow();
  const empty: WorkspaceSnapshot = {
    workflow: emptyWorkflow,
    worldbook: createDefaultWorldbook(emptyWorkflow.projectId),
  };
  const openingWorkflow = createSeedWorkflow("opening prompt");
  const opening: WorkspaceSnapshot = {
    workflow: openingWorkflow,
    worldbook: createDefaultWorldbook(openingWorkflow.projectId),
  };

  const before = cloneWorkspaceSnapshot(empty);
  const applied = applyWorkspaceOps(empty, [
    { kind: "replace-workspace", workflow: opening.workflow, worldbook: opening.worldbook },
  ]);
  assert.equal(applied.workflow.nodes.length, opening.workflow.nodes.length);
  assert.equal(applied.workflow.prompt, "opening prompt");
  assert.notEqual(applied.workflow.nodes.length, before.workflow.nodes.length);

  const undone = applyWorkspaceOps(applied, [
    { kind: "replace-workspace", workflow: before.workflow, worldbook: before.worldbook },
  ]);
  assert.equal(undone.workflow.nodes.length, before.workflow.nodes.length);
  assert.equal(undone.workflow.prompt, before.workflow.prompt);
  assert.deepEqual(
    undone.worldbook.entries.map((entry) => entry.id),
    before.worldbook.entries.map((entry) => entry.id),
  );
});

test("reconnect-edge rewires endpoints", () => {
  const snap = baseSnapshot("reconnect");
  // Prefer a concrete known edge from seed: character -> script
  const character = snap.workflow.nodes.find((node) => node.kind === "character");
  const script = snap.workflow.nodes.find((node) => node.kind === "script");
  const scene = snap.workflow.nodes.find((node) => node.kind === "scene");
  assert.ok(character && script && scene);
  const targetEdge = snap.workflow.edges.find(
    (item) => item.source.nodeId === character.id && item.target.nodeId === script.id,
  );
  assert.ok(targetEdge);

  const rewired = applyWorkspaceOps(snap, [
    {
      kind: "reconnect-edge",
      edgeId: targetEdge.id,
      sourceNodeId: scene.id,
      targetNodeId: script.id,
    },
  ]);
  assert.ok(!rewired.workflow.edges.some((item) => item.id === targetEdge.id));
  assert.ok(
    rewired.workflow.edges.some(
      (item) => item.source.nodeId === scene.id && item.target.nodeId === script.id,
    ),
  );
});

test("connect-nodes creates an edge between two existing nodes (F3 shared vocabulary)", () => {
  const snap = baseSnapshot("connect");
  const scene = snap.workflow.nodes.find((node) => node.kind === "scene");
  const image = snap.workflow.nodes.find((node) => node.kind === "image");
  assert.ok(scene && image);
  const beforeEdges = snap.workflow.edges.length;
  const before = snap.workflow.edges.some(
    (edge) => edge.source.nodeId === scene.id && edge.target.nodeId === image.id,
  );

  const connected = applyWorkspaceOps(snap, [
    { kind: "connect-nodes", sourceNodeId: scene.id, targetNodeId: image.id },
  ]);
  if (before) {
    assert.equal(connected.workflow.edges.length, beforeEdges, "existing edge stays a no-op");
  } else {
    assert.equal(connected.workflow.edges.length, beforeEdges + 1);
    assert.ok(connected.workflow.edges.some(
      (edge) => edge.source.nodeId === scene.id && edge.target.nodeId === image.id,
    ));
  }

  // Idempotent: applying the same op twice does not duplicate the edge.
  const again = applyWorkspaceOps(connected, [
    { kind: "connect-nodes", sourceNodeId: scene.id, targetNodeId: image.id },
  ]);
  assert.equal(again.workflow.edges.length, connected.workflow.edges.length);

  // Invalid endpoints are a no-op, not an error and not a stray edge.
  const invalid = applyWorkspaceOps(connected, [
    { kind: "connect-nodes", sourceNodeId: "node_missing" as WorkflowNodeId, targetNodeId: image.id },
  ]);
  assert.equal(invalid.workflow.edges.length, connected.workflow.edges.length);
});
