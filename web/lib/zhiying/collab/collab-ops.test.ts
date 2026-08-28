import { describe, expect, test } from "vitest";

import { applyCollabOps, type CollabOp } from "./collab-ops";
import type { WorkflowDocument } from "@/lib/zhiying/workflow-types";
import type { WorldbookDocument } from "@/lib/zhiying/worldbook-model";

/** P1-3：前端应用器与服务端 CollabOpApplier 同构——id 寻址、级联删边、不可变更新。 */
describe("applyCollabOps", () => {
  test("prop-patch 按 id 寻址 shot，并发删除后不漂移", () => {
    const pair = fixture();
    const patched = applyCollabOps(pair, [
      { op: "prop-patch", nodeId: "n_script", pointer: "/content/scenes/id:sc_1/shots/id:sh_1/visual", value: "夜巷追逐" },
    ]);
    expect((patched.workflow.nodes[0].content as unknown as { scenes: { shots: { visual: string }[] }[] }).scenes[0].shots[0].visual).toBe("夜巷追逐");
    // 原对象不被修改（不可变）
    expect((pair.workflow.nodes[0].content as unknown as { scenes: { shots: { visual: string }[] }[] }).scenes[0].shots[0].visual).toBe("旧画面");

    // 删掉 sh_1（整组重写）后，sh_2 的 id 寻址依然准确
    const removed = applyCollabOps(patched, [
      { op: "prop-patch", nodeId: "n_script", pointer: "/content/scenes/id:sc_1/shots", value: [{ id: "sh_2", visual: "保留" }] },
      { op: "prop-patch", nodeId: "n_script", pointer: "/content/scenes/id:sc_1/shots/id:sh_2/visual", value: "天台对峙" },
    ]);
    const shots = (removed.workflow.nodes[0].content as unknown as { scenes: { shots: { id: string; visual: string }[] }[] }).scenes[0].shots ?? [];
    expect(shots).toHaveLength(1);
    expect(shots[0].id).toBe("sh_2");
    expect(shots[0].visual).toBe("天台对峙");
  });

  test("node-delete 级联清理引用边且幂等", () => {
    const pair = fixture();
    const once = applyCollabOps(pair, [{ op: "node-delete", nodeId: "n_char" }]);
    expect(once.workflow.nodes.map((n) => n.id)).toEqual(["n_script"]);
    expect(once.workflow.edges).toHaveLength(0);
    const twice = applyCollabOps(once, [{ op: "node-delete", nodeId: "n_char" }]);
    expect(twice.workflow).toBe(once.workflow); // 无变化时同引用
  });

  test("edge-upsert 悬空端点忽略；doc-patch 改根 title", () => {
    const pair = fixture();
    const next = applyCollabOps(pair, [
      { op: "edge-upsert", edge: { id: "edge_e2", kind: "reference", source: { nodeId: "node_ghost" as never, side: "output" }, target: { nodeId: "node_script" as never, side: "input" } } as never },
      { op: "doc-patch", field: "title", value: "新标题" },
    ]);
    expect(next.workflow.edges).toHaveLength(1);
    expect(next.workflow.title).toBe("新标题");
  });

  test("worldbook upsert/delete 与 group upsert", () => {
    const pair = fixture();
    const next = applyCollabOps(pair, [
      { op: "worldbook-upsert", entry: { id: "wb_1", kind: "character", title: "主角", summary: "", details: "", tags: [], hard: false, updatedAt: "" } },
      { op: "group-upsert", group: { id: "g_1", title: "组", nodeIds: [], collapsed: false } },
    ]);
    expect(next.worldbook.entries).toHaveLength(1);
    expect(next.workflow.groups?.[0].id).toBe("g_1");
    const deleted = applyCollabOps(next, [{ op: "worldbook-delete", entryId: "wb_1" }]);
    expect(deleted.worldbook.entries).toHaveLength(0);
  });

  test("数字下标与未知节点为 no-op（服务器侧同款 op 会被拒绝，客户端静默忽略）", () => {
    const pair = fixture();
    const ops: CollabOp[] = [
      { op: "prop-patch", nodeId: "node_script", pointer: "/content/scenes/0/shots/0/visual", value: "x" },
      { op: "prop-patch", nodeId: "node_ghost", pointer: "/title", value: "x" },
    ];
    expect(applyCollabOps(pair, ops).workflow).toEqual(pair.workflow);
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
      {
        id: "n_script",
        kind: "script",
        title: "剧本",
        box: { x: 0, y: 0, width: 320, height: 200 },
        content: { scenes: [{ id: "sc_1", shots: [{ id: "sh_1", visual: "旧画面" }, { id: "sh_2", visual: "保留" }] }] },
      } as never,
      { id: "n_char", kind: "character", title: "主角", box: { x: 400, y: 0, width: 240, height: 160 } } as never,
    ],
    edges: [
      { id: "e1", kind: "reference", source: { nodeId: "n_char", side: "output" }, target: { nodeId: "n_script", side: "input" } } as never,
    ],
  } as unknown as WorkflowDocument;
  const worldbook = { schemaVersion: 1, projectId: "prj_1", tone: "", entries: [] } as unknown as WorldbookDocument;
  return { workflow, worldbook };
}
