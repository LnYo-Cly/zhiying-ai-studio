/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { beforeEach, describe, test, vi } from "vitest";

import type { ComposerDraft, ComposerSubmission } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowNode, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import {
  BATCH_TABLE_INTENT_EVENT,
  createBatchTableData,
  readBatchTable,
  serializeBatchTable,
  type BatchTableRow,
} from "@/lib/zhiying/batch-table-node";
import { attachBatchTableIntentListener } from "./canvas-batch-table-actions";

const mocks = vi.hoisted(() => ({
  quote: vi.fn(async (_draft: ComposerDraft) => ({ quoteId: "q_1" })),
  submit: vi.fn(async () => ({
    submissionId: "sub_1",
    status: "queued",
    modality: "image",
    reservedCredits: 0,
  } satisfies Partial<ComposerSubmission>)),
  cancel: vi.fn(async (submissionId: string) => ({
    submissionId,
    status: "cancelled",
    modality: "image",
    reservedCredits: 0,
  } satisfies Partial<ComposerSubmission>)),
}));
vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  quoteComposer: mocks.quote,
  submitComposer: mocks.submit,
  cancelComposerSubmission: mocks.cancel,
}));

beforeEach(() => {
  mocks.quote.mockClear();
  mocks.submit.mockClear();
  mocks.cancel.mockClear();
});

function row(id: string, init: Partial<BatchTableRow> = {}): BatchTableRow {
  return { id, enabled: true, prompt: `提示词${id}`, cells: {}, status: "idle", ...init };
}

function workflowWithTable(rows: BatchTableRow[], concurrency = 3) {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "batch-table", { x: 0, y: 0 }, {
    title: "批量表",
    content: { kind: "batch-table", data: serializeBatchTable(createBatchTableData({ rows, concurrency })) },
  });
  return { workflow: seeded.workflow, tableId: seeded.nodeId as WorkflowNodeId };
}

function mount(workflow: WorkflowDocument) {
  const store = { workflow };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const banners: string[] = [];
  const applied: Array<{ nodeId: WorkflowNodeId; submissionId: string }> = [];
  const detach = attachBatchTableIntentListener({
    workflow,
    setWorkflow,
    setBanner: (message) => { banners.push(message); },
    // 模拟真实 applyComposerSubmission 的载体落点：status generating + content.submissionId。
    applyComposerSubmission: (nodeId, submission) => {
      applied.push({ nodeId, submissionId: submission.submissionId });
      setWorkflow((current: WorkflowDocument) => ({
        ...current,
        nodes: current.nodes.map((n: WorkflowNode) => (n.id === nodeId
          ? { ...n, status: "generating" as const, content: { kind: "image" as const, submissionId: submission.submissionId } }
          : n)),
      }));
    },
  });
  const carriers = () => store.workflow.nodes.filter((n) => n.kind === "image" && n.config.batchRowId);
  const intent = (nodeId: WorkflowNodeId, detail: unknown) =>
    window.dispatchEvent(new CustomEvent(BATCH_TABLE_INTENT_EVENT, { detail: { nodeId, intent: detail } }));
  return { store, banners, applied, detach, carriers, intent };
}

describe("update intent", () => {
  test("结构性编辑规范化写回 content.data", () => {
    const { workflow, tableId } = workflowWithTable([row("a")]);
    const { store, intent, detach } = mount(workflow);
    try {
      intent(tableId, {
        type: "update",
        data: { rows: [{ id: "r2", status: "bogus" }], concurrency: 0 },
      });
      const data = readBatchTable(store.workflow.nodes[0]);
      assert.equal(data.rows.length, 1);
      assert.equal(data.rows[0].id, "r2");
      assert.equal(data.rows[0].status, "idle");
      assert.equal(data.concurrency, 1);
    } finally {
      detach();
    }
  });
});

describe("run intent → 载体物化 + 真实提交", () => {
  test("running 行各得一个 image 载体（generating+submissionId），行回填 submissionId/outputNodeId", async () => {
    const { workflow, tableId } = workflowWithTable([row("a"), row("b")]);
    const { store, applied, carriers, intent, detach } = mount(workflow);
    try {
      intent(tableId, { type: "run" });
      await vi.waitFor(() => assert.equal(mocks.submit.mock.calls.length, 2));
      const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
      for (const item of data.rows) {
        assert.equal(item.status, "running");
        assert.equal(item.submissionId, "sub_1");
        assert.ok(item.outputNodeId, "行应回指载体");
      }
      assert.equal(carriers().length, 2);
      for (const carrier of carriers()) {
        assert.equal(carrier.config.batchSourceNodeId, tableId);
        assert.ok(carrier.config.batchRowId);
        assert.deepEqual(applied.filter((a) => a.nodeId === carrier.id).length, 1);
      }
      // 草稿：提示词来自行，nodeId 是载体
      const drafts = mocks.quote.mock.calls.map(([draft]) => draft);
      assert.ok(drafts.every((draft) => draft.modality === "image" && draft.nodeId !== tableId));
      assert.ok(drafts.some((draft) => draft.prompt?.includes("提示词a")));
    } finally {
      detach();
    }
  });

  test("rowIds 重试只拾取失败行：succeeded 行不重复提交", async () => {
    const { workflow, tableId } = workflowWithTable([
      row("ok", { status: "succeeded", output: { kind: "image", url: "u://done" } }),
      row("f", { status: "failed", error: "e" }),
    ]);
    const { store, carriers, intent, detach } = mount(workflow);
    try {
      intent(tableId, { type: "run", rowIds: ["ok", "f"] });
      await vi.waitFor(() => assert.equal(mocks.submit.mock.calls.length, 1));
      const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
      assert.equal(data.rows.find((r) => r.id === "ok")?.status, "succeeded");
      assert.equal(data.rows.find((r) => r.id === "f")?.status, "running");
      assert.equal(carriers().length, 1);
      assert.equal(carriers()[0].config.batchRowId, "f");
    } finally {
      detach();
    }
  });

  test("报价失败 → 行落真实 failed + 原因 + banner，不静默成功", async () => {
    mocks.quote.mockRejectedValueOnce(new Error("未配置模型渠道"));
    const { workflow, tableId } = workflowWithTable([row("a")]);
    const { store, banners, intent, detach } = mount(workflow);
    try {
      intent(tableId, { type: "run" });
      await vi.waitFor(() => {
        const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
        assert.equal(data.rows[0].status, "failed");
      });
      const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
      assert.equal(data.rows[0].error, "未配置模型渠道");
      assert.ok(banners.some((b) => b.includes("未配置模型渠道")));
    } finally {
      detach();
    }
  });
});

describe("cancel intent", () => {
  test("行落回 idle；在途 submission 真实取消", async () => {
    const { workflow, tableId } = workflowWithTable([
      row("a", { status: "running", submissionId: "sub_live" }),
      row("b", { status: "succeeded", output: { kind: "image", url: "u://keep" } }),
    ]);
    const { store, intent, detach } = mount(workflow);
    try {
      intent(tableId, { type: "cancel" });
      const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
      assert.equal(data.rows[0].status, "idle");
      assert.equal(data.rows[1].status, "succeeded");
      assert.equal(data.rows[1].output?.url, "u://keep");
      await vi.waitFor(() => assert.equal(mocks.cancel.mock.calls.length, 1));
      assert.equal(mocks.cancel.mock.calls[0][0], "sub_live");
    } finally {
      detach();
    }
  });
});

describe("重挂对账（刷新/轮询写回后）", () => {
  test("载体 success → 行落 succeeded + output；error → failed + 原因；载体丢失 → 真实失败", async () => {
    const { workflow, tableId } = workflowWithTable([
      row("a", { status: "running", submissionId: "s_a" }),
      row("b", { status: "running", submissionId: "s_b" }),
      row("c", { status: "running", submissionId: "s_c" }),
    ], 3);
    // 载体就位：a 成功、b 失败、c 无载体
    const carrierA = addWorkflowNode(workflow, "image", { x: 500, y: 0 }, {
      status: "success",
      config: { batchSourceNodeId: tableId, batchRowId: "a" },
      content: { kind: "image", url: "u://a", submissionId: "s_a" },
    });
    const carrierB = addWorkflowNode(carrierA.workflow, "image", { x: 500, y: 300 }, {
      status: "error",
      config: { batchSourceNodeId: tableId, batchRowId: "b" },
      content: { kind: "image", submissionId: "s_b" },
    });
    const seeded = {
      ...carrierB.workflow,
      nodes: carrierB.workflow.nodes.map((n) => (n.id === carrierB.nodeId ? { ...n, errorDetails: "模型超时" } : n)),
    };
    const { store, detach } = mount(seeded);
    try {
      // attach 即对账，无需事件
      await vi.waitFor(() => {
        const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
        assert.equal(data.rows.find((r) => r.id === "c")?.status, "failed");
      });
      const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
      const a = data.rows.find((r) => r.id === "a")!;
      const b = data.rows.find((r) => r.id === "b")!;
      const c = data.rows.find((r) => r.id === "c")!;
      assert.equal(a.status, "succeeded");
      assert.equal(a.output?.url, "u://a");
      assert.equal(b.status, "failed");
      assert.equal(b.error, "模型超时");
      assert.equal(c.status, "failed");
      assert.equal(c.error, "行输出节点已删除");
    } finally {
      detach();
    }
  });

  test("行缺 submissionId 但载体已有 → 对账补记（刷新自愈）", async () => {
    const { workflow, tableId } = workflowWithTable([row("a", { status: "running" })]);
    const carrier = addWorkflowNode(workflow, "image", { x: 500, y: 0 }, {
      status: "generating",
      config: { batchSourceNodeId: tableId, batchRowId: "a" },
      content: { kind: "image", submissionId: "s_heal" },
    });
    const { store, detach } = mount(carrier.workflow);
    try {
      await vi.waitFor(() => {
        const data = readBatchTable(store.workflow.nodes.find((n) => n.id === tableId)!);
        assert.equal(data.rows[0].submissionId, "s_heal");
        assert.equal(data.rows[0].outputNodeId, carrier.nodeId);
      });
      assert.equal(mocks.submit.mock.calls.length, 0);
    } finally {
      detach();
    }
  });
});

describe("detach", () => {
  test("解绑后 intent 不再消费", () => {
    const { workflow, tableId } = workflowWithTable([row("a")]);
    const { store, intent, detach } = mount(workflow);
    detach();
    intent(tableId, { type: "update", data: { rows: [] } });
    assert.equal(readBatchTable(store.workflow.nodes[0]).rows.length, 1);
  });
});
