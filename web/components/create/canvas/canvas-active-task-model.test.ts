import { describe, expect, test } from "vitest";

import type { WorkflowDocument, WorkflowNode } from "@/lib/zhiying/workflow-model";
import { deriveActiveTasks, formatWaitDuration } from "./canvas-active-task-model";

const NOW = Date.parse("2026-11-20T12:04:30.000Z");

function workflow(nodes: WorkflowNode[]): WorkflowDocument {
  return {
    schemaVersion: 1,
    projectId: "project_1",
    title: "画布",
    prompt: "",
    updatedAt: "2026-11-20T12:04:29.000Z",
    nodes,
    edges: [],
  };
}

function node(id: string, patch: Partial<WorkflowNode>): WorkflowNode {
  return {
    id: `node_${id}` as WorkflowNode["id"],
    kind: "image",
    title: id,
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "image" },
    box: { x: 0, y: 0, width: 100, height: 100 },
    status: "generating",
    config: {},
    ...patch,
  } as WorkflowNode;
}

describe("deriveActiveTasks", () => {
  test("判据与画布/轮询一致：node.status=generating 且有 submissionId，不看 content.status 是否终态", () => {
    const doc = workflow([
      node("queued", { content: { kind: "image", status: "queued", progress: 0, submissionId: "sub_queued" } }),
      node("running", { kind: "video", content: { kind: "video", status: "running", progress: 42, submissionId: "sub_running" } }),
      // 轮询器只认 submissionId；无 submissionId 的 generating 是载入恢复钩要转 error 的孤儿。
      node("no-submission", { content: { kind: "image", progress: 50 } }),
      node("succeeded", { status: "success", content: { kind: "image", status: "succeeded", progress: 100, submissionId: "sub_done" } }),
      // 取消回写只改 node.status，content.status 仍是 running——按内容状态派生会留幽灵行。
      node("cancelled", { status: "default", content: { kind: "video", status: "running", progress: 20, submissionId: "sub_cancel" } }),
      // 多图槽位仍在落库：content.status 已 succeeded，画布仍显生成中。
      node("hydrating", { content: { kind: "image", status: "succeeded", progress: 80, submissionId: "sub_hydrate" } }),
      node("text", { kind: "text", content: { kind: "text", body: "", status: "queued", progress: 0, submissionId: "sub_text" } }),
    ]);
    const tasks = deriveActiveTasks(doc, NOW);

    expect(tasks.map((task) => task.nodeId)).toEqual([
      "node_hydrating", "node_running", "node_queued", "node_text",
    ]);
    expect(tasks[1]).toMatchObject({ title: "running", kindLabel: "视频", status: "running", statusLabel: "生成中", progress: 42, submissionId: "sub_running" });
    expect(tasks[2]).toMatchObject({ kindLabel: "图片", status: "queued", statusLabel: "排队中", progress: 0 });
    expect(tasks[3]).toMatchObject({ kindLabel: "文本", status: "queued" });
    expect(tasks[0]).toMatchObject({ status: "running", statusLabel: "生成中", progress: 80 });
  });

  test("等待时长按首次观察该 submission 的时刻计算，缺失或时钟倒退都不为负", () => {
    const doc = workflow([
      node("a", { content: { kind: "image", status: "running", progress: 10, submissionId: "sub_a" } }),
      node("b", { kind: "video", content: { kind: "video", status: "running", progress: 20, submissionId: "sub_b" } }),
    ]);
    const startedAt = new Map([["sub_a", NOW - 65_000], ["sub_b", NOW + 5_000]]);
    const tasks = deriveActiveTasks(doc, NOW, startedAt);

    expect(tasks.map((task) => task.submissionId)).toEqual(["sub_b", "sub_a"]);
    expect(tasks.map((task) => task.waitedMs)).toEqual([0, 65_000]);
    // 首次看到即 now：面板刚挂载时不显示凭空的等待时长。
    expect(deriveActiveTasks(doc, NOW).map((task) => task.waitedMs)).toEqual([0, 0]);
  });

  test("同状态同进度保持文档顺序", () => {
    const doc = workflow([
      node("first", { content: { kind: "image", status: "running", progress: 10, submissionId: "sub_1" } }),
      node("second", { content: { kind: "image", status: "running", progress: 10, submissionId: "sub_2" } }),
    ]);
    expect(deriveActiveTasks(doc, NOW).map((task) => task.nodeId)).toEqual(["node_first", "node_second"]);
  });

  test("全部终态的文档返回空数组", () => {
    const doc = workflow([
      node("success", { status: "success", content: { kind: "image", status: "succeeded", progress: 100, submissionId: "sub_1" } }),
      node("cancelled", { status: "default", content: { kind: "video", status: "cancelled", progress: 0, submissionId: "sub_2" } }),
    ]);
    expect(deriveActiveTasks(doc, NOW)).toEqual([]);
  });
});

describe("deriveActiveTasks · 批量表（batch-table）", () => {
  function batchNode(rows: Array<{ id: string; status: string }>, extra: Partial<WorkflowNode> = {}): WorkflowNode {
    return node("batch", {
      kind: "batch-table",
      title: "批量出图",
      status: "default",
      content: {
        kind: "batch-table",
        data: {
          columns: [],
          concurrency: 2,
          rows: rows.map((row) => ({ id: row.id, enabled: true, prompt: "", cells: {}, status: row.status })),
        },
      } as WorkflowNode["content"],
      ...extra,
    });
  }

  test("运行/排队行生成一条进行中任务：状态取 running 优先，进度按已完成行占比", () => {
    const doc = workflow([batchNode([
      { id: "r1", status: "running" },
      { id: "r2", status: "queued" },
      { id: "r3", status: "succeeded" },
      { id: "r4", status: "failed" },
      { id: "r5", status: "idle" },
    ])]);
    const tasks = deriveActiveTasks(doc, NOW);

    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({
      nodeId: "node_batch",
      title: "批量出图",
      kindLabel: "批量表",
      status: "running",
      statusLabel: "生成中 (2/4)",
      progress: 50,
      cancelKind: "batch-table",
      submissionId: "batch:node_batch:r1,r2",
    });
  });

  test("只有排队行时状态为 queued；全部终态/未运行时不出现", () => {
    const queued = deriveActiveTasks(workflow([batchNode([{ id: "r1", status: "queued" }, { id: "r2", status: "idle" }])]), NOW);
    expect(queued[0]).toMatchObject({ status: "queued", statusLabel: "排队中 (0/1)", progress: 0 });

    expect(deriveActiveTasks(workflow([batchNode([{ id: "r1", status: "succeeded" }, { id: "r2", status: "idle" }])]), NOW)).toEqual([]);
    expect(deriveActiveTasks(workflow([batchNode([])]), NOW)).toEqual([]);
  });

  test("活跃行集合变化（重新运行）换 submissionId，等待时长从 0 重算", () => {
    const first = deriveActiveTasks(workflow([batchNode([{ id: "r1", status: "running" }, { id: "r2", status: "queued" }])]), NOW);
    const rerun = deriveActiveTasks(workflow([batchNode([
      { id: "r1", status: "running" },
      { id: "r2", status: "running" },
      { id: "r3", status: "queued" },
    ])]), NOW, new Map([[first[0]!.submissionId, NOW - 90_000]]));
    expect(rerun[0]!.submissionId).toBe("batch:node_batch:r1,r2,r3");
    expect(rerun[0]!.waitedMs).toBe(0);
  });
});

describe("formatWaitDuration", () => {
  test("按分钟秒与小时展示等待时间", () => {
    expect(formatWaitDuration(0)).toBe("0秒");
    expect(formatWaitDuration(65_000)).toBe("1分5秒");
    expect(formatWaitDuration(3_723_000)).toBe("1小时2分");
  });
});
