import { describe, expect, test } from "vitest";

import { applyCollabOps } from "./collab-ops";
import { diffWorkflowToOps } from "./workflow-diff";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

/** 回归契约：任意节点顶层 key 的变更（含 directorScene 绑定）都必须 diff 成 prop-patch，
 * 远端经 applyCollabOps 收敛到同值——director overlay 等写入方走 setWorkflowSynced 才落远端。 */
describe("diffWorkflowToOps", () => {
  test("节点新增 directorScene 绑定 → prop-patch /directorScene，远端 apply 收敛", () => {
    const before = fixture();
    const binding = { directorSceneId: "ds_1", shotId: "shot_1", scene: { id: "ds_1", objects: [{ id: "obj_1" }] } };
    const after = {
      ...before.workflow,
      nodes: before.workflow.nodes.map((node) =>
        node.id === "node_n_dir" ? { ...node, directorScene: binding } : node),
    } as WorkflowDocument;

    const ops = diffWorkflowToOps(before.workflow, after);
    expect(ops).toEqual([
      { op: "prop-patch", nodeId: "node_n_dir", pointer: "/directorScene", value: binding },
    ]);

    const remote = applyCollabOps({ workflow: before.workflow, worldbook: before.worldbook }, ops);
    const applied = remote.workflow.nodes.find((node) => node.id === "node_n_dir");
    expect((applied as unknown as { directorScene: unknown }).directorScene).toEqual(binding);
    // 本地与远端序列化同值（收敛语义，不是引用相等）
    expect(JSON.stringify(remote.workflow.nodes)).toBe(JSON.stringify(after.nodes));
  });

  test("updatedAt 不参与 diff；无变化时零 ops", () => {
    const { workflow } = fixture();
    const after = { ...workflow, updatedAt: "2026-09-29T00:00:00Z", nodes: workflow.nodes.map((node) => ({ ...node, updatedAt: "x" })) };
    expect(diffWorkflowToOps(workflow, after as WorkflowDocument)).toEqual([]);
  });
});

function fixture(): { workflow: WorkflowDocument; worldbook: WorldbookDocument } {
  const workflow = {
    schemaVersion: 1,
    projectId: "prj_1",
    title: "t",
    prompt: "",
    updatedAt: "",
    nodes: [
      { id: "node_n_dir" as never, kind: "director", title: "3D-BOX", box: { x: 0, y: 0, width: 196, height: 142 } } as never,
    ],
    edges: [],
  } as unknown as WorkflowDocument;
  const worldbook = { schemaVersion: 1, projectId: "prj_1", tone: "", entries: [] } as unknown as WorldbookDocument;
  return { workflow, worldbook };
}
