import assert from "node:assert/strict";
import { test } from "vitest";

import { createEmptyWorkflow } from "./workflow-model";
import { createDefaultWorldbook } from "./worldbook-model";
import { parseCanvasProject, parseProjectWorkspace } from "./project-workspace-api";

test("parses a project-owned workspace and rejects foreign documents", () => {
  const workflow = createEmptyWorkflow();
  const worldbook = createDefaultWorldbook(workflow.projectId);
  const workspace = parseProjectWorkspace({
    schemaVersion: "workspace-document.v1",
    projectId: workflow.projectId,
    revision: 1,
    workflow,
    worldbook,
    updatedAt: "2026-07-30T00:00:00.000Z",
  });

  assert.equal(workspace.projectId, workflow.projectId);
  assert.equal(workspace.revision, 1);
  assert.throws(() => parseProjectWorkspace({
    schemaVersion: "workspace-document.v1",
    projectId: "prj_foreign",
    revision: 1,
    workflow,
    worldbook,
    updatedAt: "2026-07-30T00:00:00.000Z",
  }), /项目不匹配/);
});

test("parses only a valid project creation response", () => {
  assert.deepEqual(parseCanvasProject({ schemaVersion: "project.v1", projectId: "prj_123", title: "新项目" }), {
    projectId: "prj_123",
    title: "新项目",
  });
  assert.throws(() => parseCanvasProject({ schemaVersion: "project.v1", projectId: "", title: "新项目" }), /项目响应格式无效/);
});
