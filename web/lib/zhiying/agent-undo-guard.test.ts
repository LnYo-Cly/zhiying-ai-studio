import assert from "node:assert/strict";
import { test } from "vitest";

import { carryMarkBelow, isUntouchedSince, type AgentUndoMark } from "./agent-undo-guard";
import type { WorkspaceSnapshot } from "./workspace-ops";

const ws = (): WorkspaceSnapshot => ({ workflow: { nodes: [], edges: [] }, worldbook: { entries: [] } } as unknown as WorkspaceSnapshot);

test("undo is allowed only while the canvas still holds the applied objects", () => {
  const base = ws();
  const applied = ws();
  const mark: AgentUndoMark = { applied, base };

  assert.equal(isUntouchedSince(mark, applied), true);
  assert.equal(isUntouchedSince(mark, { ...applied, workflow: { ...applied.workflow } }), false);
  assert.equal(isUntouchedSince(mark, { ...applied, worldbook: { ...applied.worldbook } }), false);
  assert.equal(isUntouchedSince(undefined, applied), false);
});

test("mark carries to the entry below only when the two applies were back to back", () => {
  const first: AgentUndoMark = { base: ws(), applied: ws() };
  const second: AgentUndoMark = { base: first.applied, applied: ws() };
  const restored = ws();

  assert.deepEqual(carryMarkBelow(second, first, restored), { applied: restored, base: first.base });
  const editedBetween: AgentUndoMark = { base: ws(), applied: ws() };
  assert.equal(carryMarkBelow(editedBetween, first, restored), undefined);
  assert.equal(carryMarkBelow(second, undefined, restored), undefined);
});
