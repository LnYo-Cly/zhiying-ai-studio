/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { describe, test, vi } from "vitest";
import type { ComposerSubmission } from "./studio-agent/types";
import { createEmptyWorkflow, type WorkflowDocument, type WorkflowNode } from "./workflow-model";
import {
  attachConfigSubmissionListener,
  CONFIG_SUBMISSION_EVENT,
  configSubmissionWriteback,
  dispatchConfigNodeSubmission,
  parseConfigParams,
  readConfigParams,
  serializeConfigParams,
} from "./skill-config-nodes";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  getComposerSubmission: vi.fn(async () => ({
    submissionId: "sub_stale",
    status: "succeeded",
    modality: "image",
    reservedCredits: 0,
    result: { assetIds: ["a1"] },
  })),
}));

function configNode(data?: Record<string, unknown>): WorkflowNode {
  return {
    id: "node_cfg1",
    kind: "config",
    title: "生成配置",
    subtitle: "",
    summary: "",
    detail: "",
    tags: [],
    metrics: [],
    actions: [],
    preview: { kind: "text", text: "", caption: "生成配置" },
    box: { x: 0, y: 0, width: 300, height: 200 },
    status: "default",
    config: {},
    content: data === undefined ? { kind: "config", data: {} } : { kind: "config", data },
  };
}

function workflowWith(node: WorkflowNode): WorkflowDocument {
  return { ...createEmptyWorkflow(), nodes: [node] };
}

function submission(overrides: Partial<ComposerSubmission>): ComposerSubmission {
  return { submissionId: "sub_1", status: "queued", modality: "image", reservedCredits: 0, ...overrides };
}

describe("configSubmissionWriteback：提交 → 持久化快照 + 节点状态", () => {
  test("queued/running → generating；succeeded → success + 资产/结果回指；failed → error + 原因；cancelled → default", () => {
    assert.equal(configSubmissionWriteback(submission({ status: "queued" })).status, "generating");
    assert.equal(configSubmissionWriteback(submission({ status: "running" })).status, "generating");
    assert.equal(configSubmissionWriteback(submission({ status: "cancelled" })).status, "default");

    const ok = configSubmissionWriteback(submission({
      status: "succeeded",
      result: { assetIds: ["a1", "a2"], outputNodeId: "node_out" },
    }));
    assert.equal(ok.status, "success");
    assert.deepEqual(ok.lastSubmission.assetIds, ["a1", "a2"]);
    assert.equal(ok.lastSubmission.outputNodeId, "node_out");

    const bad = configSubmissionWriteback(submission({
      status: "failed",
      error: { code: "model_unavailable", message: "未配置模型渠道" },
    }));
    assert.equal(bad.status, "error");
    assert.equal(bad.lastSubmission.error, "未配置模型渠道");
    assert.equal(bad.lastSubmission.submissionId, "sub_1");
  });

  test("lastSubmission 字段经 serialize/parse 往返（assetIds/outputNodeId 不丢）", () => {
    const params = parseConfigParams(serializeConfigParams({
      prompt: "", references: [], image: {}, video: {},
      lastSubmission: { submissionId: "s", status: "succeeded", assetIds: ["a"], outputNodeId: "n" },
    }));
    assert.deepEqual(params.lastSubmission, { submissionId: "s", status: "succeeded", assetIds: ["a"], outputNodeId: "n" });
  });
});

describe("attachConfigSubmissionListener：事件 → content.data.lastSubmission 写回", () => {
  function mount(workflow: WorkflowDocument) {
    const store = { workflow };
    const setWorkflow = (updater: (current: WorkflowDocument) => WorkflowDocument) => {
      store.workflow = updater(store.workflow);
    };
    const detach = attachConfigSubmissionListener({ workflow, setWorkflow });
    return { store, detach };
  }

  test("派发提交 → 节点 status 与 lastSubmission 落地", () => {
    const { store, detach } = mount(workflowWith(configNode({ prompt: "画海报" })));
    dispatchConfigNodeSubmission("node_cfg1", submission({ status: "running" }));
    let node = store.workflow.nodes[0];
    assert.equal(node.status, "generating");
    assert.deepEqual(readConfigParams(node).lastSubmission, { submissionId: "sub_1", status: "running" });

    dispatchConfigNodeSubmission("node_cfg1", submission({
      status: "failed",
      error: { code: "no_model", message: "未配置模型渠道" },
    }));
    node = store.workflow.nodes[0];
    assert.equal(node.status, "error");
    const last = readConfigParams(node).lastSubmission;
    assert.equal(last?.status, "failed");
    assert.equal(last?.error, "未配置模型渠道");
    detach();
  });

  test("无节点/畸形 detail 不写；detach 后不再消费", () => {
    const { store, detach } = mount(workflowWith(configNode()));
    dispatchConfigNodeSubmission("node_missing", submission({ status: "succeeded" }));
    window.dispatchEvent(new CustomEvent(CONFIG_SUBMISSION_EVENT, { detail: {} }));
    assert.equal(store.workflow.nodes[0].status, "default");
    detach();
    dispatchConfigNodeSubmission("node_cfg1", submission({ status: "failed" }));
    assert.equal(store.workflow.nodes[0].status, "default");
  });
});

describe("刷新自愈：lastSubmission 停在在途态时按 submissionId 拉真实终态", () => {
  test("重挂 listener 把 queued/running 的持久化提交拉成终态", async () => {
    const node = configNode({ lastSubmission: { submissionId: "sub_stale", status: "running" } });
    const store = { workflow: workflowWith({ ...node, status: "generating" as const }) };
    const setWorkflow = (updater: (current: WorkflowDocument) => WorkflowDocument) => {
      store.workflow = updater(store.workflow);
    };
    const detach = attachConfigSubmissionListener({ workflow: store.workflow, setWorkflow });
    await vi.waitFor(() => assert.equal(store.workflow.nodes[0].status, "success"));
    assert.equal(readConfigParams(store.workflow.nodes[0]).lastSubmission?.status, "succeeded");
    detach();
  });
});
