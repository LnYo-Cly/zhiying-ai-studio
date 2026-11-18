/** @vitest-environment jsdom */

import { describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { createDefaultWorldbook } from "@/lib/zhiying/worldbook-model";
import { applyCollabOps } from "./collab/collab-ops";
import { diffWorkflowToOps } from "./collab/workflow-diff";
import {
  SHOT_CLAIM_PATCH_EVENT,
  SHOT_PROGRESS_LABELS,
  SHOT_PROGRESS_STATUSES,
  applyShotClaimPatch,
  attachShotClaimPatchListener,
  canClaimShotNode,
  dispatchShotClaimPatch,
  matchesShotClaimFilter,
  readShotClaim,
  summarizeShotClaims,
  takeShotClaimPatch,
} from "./shot-claim";

function makeWorkflow() {
  let workflow: WorkflowDocument = createEmptyWorkflow();
  const add = (kind: "image" | "video", title: string): WorkflowNodeId => {
    const result = addWorkflowNode(workflow, kind, { x: 0, y: 0 }, { title });
    workflow = result.workflow;
    return result.nodeId!;
  };
  const imageId = add("image", "图片节点");
  const videoId = add("video", "视频节点");
  return { workflow, imageId, videoId };
}

function nodeOf(workflow: WorkflowDocument, nodeId: WorkflowNodeId): WorkflowNode {
  const node = workflow.nodes.find((item) => item.id === nodeId);
  if (!node) throw new Error("fixture node was not created");
  return node;
}

describe("四态进度与认领结构", () => {
  test("状态枚举顺序与中文标签是唯一真源", () => {
    expect(SHOT_PROGRESS_STATUSES).toEqual(["todo", "in_progress", "review", "done"]);
    expect(SHOT_PROGRESS_LABELS).toEqual({ todo: "待制作", in_progress: "制作中", review: "待审阅", done: "已完成" });
  });
});

describe("readShotClaim", () => {
  test("无认领、空配置与非法结构都归一为 null", () => {
    const { workflow, imageId } = makeWorkflow();
    expect(readShotClaim(undefined)).toBeNull();
    expect(readShotClaim(nodeOf(workflow, imageId))).toBeNull();
    expect(readShotClaim({ ...nodeOf(workflow, imageId), config: { shotClaim: "坏数据" } } as unknown as WorkflowNode)).toBeNull();
    expect(readShotClaim({ ...nodeOf(workflow, imageId), config: { shotClaim: { status: "todo" } } } as unknown as WorkflowNode)).toBeNull();
  });

  test("只有认领人时状态回落 todo，非法状态同样回落 todo", () => {
    const { workflow, videoId } = makeWorkflow();
    const node = nodeOf(workflow, videoId);
    expect(readShotClaim({ ...node, config: { shotClaim: { assigneeId: "u1", assigneeName: "小林" } } } as unknown as WorkflowNode))
      .toEqual({ assigneeId: "u1", assigneeName: "小林", status: "todo" });
    expect(readShotClaim({ ...node, config: { shotClaim: { status: "shooting" } } } as unknown as WorkflowNode)).toBeNull();
  });

  test("非 todo 进度即使无人认领也是有效认领", () => {
    const { workflow, videoId } = makeWorkflow();
    const node = nodeOf(workflow, videoId);
    expect(readShotClaim({ ...node, config: { shotClaim: { status: "review", updatedAt: "2026-01-01T00:00:00.000Z" } } } as unknown as WorkflowNode))
      .toEqual({ status: "review", updatedAt: "2026-01-01T00:00:00.000Z" });
  });
});

describe("applyShotClaimPatch", () => {
  test("认领写入 config.shotClaim 且不改动原文档（不可变更新）", () => {
    const { workflow, imageId } = makeWorkflow();
    const next = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });

    const claim = readShotClaim(nodeOf(next, imageId));
    expect(claim).toMatchObject({ assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    expect(claim?.updatedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    // 同一节点其余字段共享引用；原文档未被就地改写。
    expect(nodeOf(next, imageId).title).toBe("图片节点");
    expect(readShotClaim(nodeOf(workflow, imageId))).toBeNull();
    expect(next.nodes[0].config).not.toBe(workflow.nodes[0].config);
  });

  test("四态可来回流转并保留既有认领人", () => {
    const { workflow, imageId } = makeWorkflow();
    let next = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    for (const status of ["review", "done", "todo", "review"] as const) {
      next = applyShotClaimPatch(next, imageId, { status });
      expect(readShotClaim(nodeOf(next, imageId))).toMatchObject({ assigneeId: "u1", assigneeName: "小林", status });
    }
  });

  test("清空指派且回到 todo 时移除 shotClaim 键保持文档干净", () => {
    const { workflow, imageId } = makeWorkflow();
    const claimed = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    const released = applyShotClaimPatch(claimed, imageId, { assigneeId: null, assigneeName: null, status: "todo" });

    expect("shotClaim" in nodeOf(released, imageId).config).toBe(false);
    expect(readShotClaim(nodeOf(released, imageId))).toBeNull();
  });

  test("释放认领但保留进度时不删键（进度本身就是认领状态）", () => {
    const { workflow, imageId } = makeWorkflow();
    const claimed = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "review" });
    const released = applyShotClaimPatch(claimed, imageId, { assigneeId: null, assigneeName: null });

    expect(readShotClaim(nodeOf(released, imageId))).toEqual({ status: "review", updatedAt: expect.any(String) });
  });

  test("锁定节点、退役节点与不存在的节点原样返回同一引用（防误改边界）", () => {
    const { workflow, imageId, videoId } = makeWorkflow();
    const locked: WorkflowDocument = {
      ...workflow,
      nodes: workflow.nodes.map((node) => (node.id === imageId ? { ...node, locked: true } : node)),
    };
    expect(applyShotClaimPatch(locked, imageId, { assigneeId: "u1" })).toBe(locked);

    const retired: WorkflowDocument = {
      ...workflow,
      nodes: workflow.nodes.map((node) => (node.id === videoId ? { ...node, kind: "shot" as WorkflowNode["kind"] } : node)),
    };
    expect(applyShotClaimPatch(retired, videoId, { status: "done" })).toBe(retired);
    expect(applyShotClaimPatch(workflow, "node_missing" as WorkflowNodeId, { status: "done" })).toBe(workflow);
  });
});

describe("summarizeShotClaims", () => {
  test("按 nodeId 去重，同节点多张副本只算一次", () => {
    const { workflow, imageId, videoId } = makeWorkflow();
    const claimed = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    const claim = readShotClaim(nodeOf(claimed, imageId));
    const items = [
      { nodeId: imageId, shotClaim: claim },
      { nodeId: imageId, shotClaim: claim },
      { nodeId: videoId, shotClaim: null },
    ];

    expect(summarizeShotClaims(items, "u1")).toEqual({
      totalNodes: 2,
      claimedNodes: 1,
      mineNodes: 1,
      byStatus: { todo: 1, in_progress: 1, review: 0, done: 0 },
    });
    expect(summarizeShotClaims(items, "u2").mineNodes).toBe(0);
    expect(summarizeShotClaims([])).toEqual({ totalNodes: 0, claimedNodes: 0, mineNodes: 0, byStatus: { todo: 0, in_progress: 0, review: 0, done: 0 } });
  });
});

describe("matchesShotClaimFilter", () => {
  const mine = { assigneeId: "u1", assigneeName: "小林", status: "in_progress" } as const;
  const others = { assigneeId: "u2", assigneeName: "阿May", status: "review" } as const;

  test("归属筛选区分全部 / 我认领的 / 未认领", () => {
    expect(matchesShotClaimFilter(mine, { owner: "all", status: "all" }, "u1")).toBe(true);
    expect(matchesShotClaimFilter(mine, { owner: "mine", status: "all" }, "u1")).toBe(true);
    expect(matchesShotClaimFilter(others, { owner: "mine", status: "all" }, "u1")).toBe(false);
    expect(matchesShotClaimFilter(null, { owner: "unclaimed", status: "all" }, "u1")).toBe(true);
    expect(matchesShotClaimFilter(mine, { owner: "unclaimed", status: "all" }, "u1")).toBe(false);
    // 无当前用户时「我认领的」不应命中任何人。
    expect(matchesShotClaimFilter(mine, { owner: "mine", status: "all" }, undefined)).toBe(false);
  });

  test("状态筛选按四态命中，无认领视为待制作", () => {
    expect(matchesShotClaimFilter(null, { owner: "all", status: "todo" })).toBe(true);
    expect(matchesShotClaimFilter(mine, { owner: "all", status: "todo" })).toBe(false);
    expect(matchesShotClaimFilter(mine, { owner: "all", status: "in_progress" })).toBe(true);
    expect(matchesShotClaimFilter(others, { owner: "all", status: "review" })).toBe(true);
    expect(matchesShotClaimFilter(others, { owner: "all", status: "done" })).toBe(false);
  });
});

describe("认领快捷补丁", () => {
  test("一键认领把 todo 推进为制作中，其余状态保持不变", () => {
    expect(takeShotClaimPatch(null, { userId: "u1", displayName: "小林" }))
      .toEqual({ assigneeId: "u1", assigneeName: "小林", status: "in_progress" });
    expect(takeShotClaimPatch({ status: "review" }, { userId: "u1", email: "lin@test.dev" }))
      .toEqual({ assigneeId: "u1", assigneeName: "lin@test.dev" });
  });

  test("仅可创作节点可被认领：容器、退役节点与锁定节点排除", () => {
    const { workflow, imageId } = makeWorkflow();
    expect(canClaimShotNode(nodeOf(workflow, imageId))).toBe(true);
    expect(canClaimShotNode(undefined)).toBe(false);
    expect(canClaimShotNode({ ...nodeOf(workflow, imageId), locked: true })).toBe(false);
    expect(canClaimShotNode({ ...nodeOf(workflow, imageId), kind: "frame" })).toBe(false);
    expect(canClaimShotNode({ ...nodeOf(workflow, imageId), kind: "director" })).toBe(false);
    expect(canClaimShotNode({ ...nodeOf(workflow, imageId), kind: "shot" as WorkflowNode["kind"] })).toBe(false);
  });
});

describe("协作收敛：/config prop-patch", () => {
  test("认领写入后 diff 出单条 /config prop-patch，远端 apply 后等价", () => {
    const { workflow, imageId } = makeWorkflow();
    const after = applyShotClaimPatch(workflow, imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });

    const ops = diffWorkflowToOps(workflow, after);
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({ op: "prop-patch", nodeId: imageId, pointer: "/config" });
    expect((ops[0] as { value: WorkflowNode["config"] }).value.shotClaim).toMatchObject({ assigneeId: "u1", status: "in_progress" });

    const remote = applyCollabOps({ workflow, worldbook: createDefaultWorldbook(workflow.projectId) }, ops);
    expect(JSON.stringify(remote.workflow.nodes)).toBe(JSON.stringify(after.nodes));
  });
});

describe("事件桥 attachShotClaimPatchListener", () => {
  test("右键菜单派发的已领取补丁经 reducer 收敛并压入撤销快照", () => {
    const { workflow, imageId } = makeWorkflow();
    let current = workflow;
    const pushCanvasSnapshot = vi.fn();
    const detach = attachShotClaimPatchListener({
      getWorkflow: () => current,
      setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
      pushCanvasSnapshot,
    });

    dispatchShotClaimPatch(imageId, { assigneeId: "u1", assigneeName: "小林", status: "in_progress" });

    expect(pushCanvasSnapshot).toHaveBeenCalledWith("更新镜头认领");
    expect(readShotClaim(nodeOf(current, imageId))).toMatchObject({ assigneeId: "u1", status: "in_progress" });
    detach();
    expect(SHOT_CLAIM_PATCH_EVENT).toBe("zhiying:shot-claim-patch");
  });

  test("锁定节点与不存在的节点既不写回也不压撤销快照", () => {
    const { workflow, imageId } = makeWorkflow();
    const locked: WorkflowDocument = {
      ...workflow,
      nodes: workflow.nodes.map((node) => (node.id === imageId ? { ...node, locked: true } : node)),
    };
    let current = locked;
    const pushCanvasSnapshot = vi.fn();
    const detach = attachShotClaimPatchListener({
      getWorkflow: () => current,
      setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
      pushCanvasSnapshot,
    });

    dispatchShotClaimPatch(imageId, { status: "done" });
    dispatchShotClaimPatch("node_missing" as WorkflowNodeId, { status: "done" });

    expect(pushCanvasSnapshot).not.toHaveBeenCalled();
    expect(current).toBe(locked);
    detach();
  });
});
