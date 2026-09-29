import { describe, expect, test, vi, beforeEach } from "vitest";

vi.mock("./client", () => ({
  sendMessage: vi.fn(),
  getRun: vi.fn(),
  listPendingAskUser: vi.fn(),
  listPendingApprovals: vi.fn(),
  answerAskUser: vi.fn(),
  deliverApproval: vi.fn(),
  cancelRun: vi.fn(),
}));

import * as client from "./client";
import {
  cancelNodeTask,
  createNodeTaskRequest,
  deliverNodeTaskAnswer,
  deliverNodeTaskApproval,
  getNodeTaskState,
  submitNodeTask,
} from "./node-task-client";

const sendMessage = vi.mocked(client.sendMessage);
const getRun = vi.mocked(client.getRun);
const listPendingAskUser = vi.mocked(client.listPendingAskUser);
const listPendingApprovals = vi.mocked(client.listPendingApprovals);
const answerAskUser = vi.mocked(client.answerAskUser);
const deliverApproval = vi.mocked(client.deliverApproval);
const cancelRun = vi.mocked(client.cancelRun);

beforeEach(() => vi.clearAllMocks());

describe("submitNodeTask", () => {
  test("提交为 message + node 附件 + taskScope 业务域标记，返回任务句柄", async () => {
    sendMessage.mockResolvedValue({
      message: { id: "m1" },
      run: { id: "run_1", sessionId: "ses_1", status: "queued" },
      streamUrl: "/x",
    } as never);
    const request = createNodeTaskRequest("node_1", "smart-clip", "按节奏混剪");
    const handle = await submitNodeTask("ses_1", request, { title: "p" });
    expect(handle).toEqual({ sessionId: "ses_1", runId: "run_1" });
    expect(sendMessage).toHaveBeenCalledWith("ses_1", {
      text: "按节奏混剪",
      attachments: [{ kind: "node", nodeId: "node_1" }],
      clientRequestId: request.clientRequestId,
      workspaceSnapshot: {
        title: "p",
        taskScope: { kind: "node-task", nodeId: "node_1", nodeKind: "smart-clip" },
      },
    });
  });

  test("createNodeTaskRequest 生成幂等键", () => {
    const a = createNodeTaskRequest("n", "director", "x");
    const b = createNodeTaskRequest("n", "director", "x");
    expect(a.clientRequestId).toBeTruthy();
    expect(a.clientRequestId).not.toBe(b.clientRequestId);
  });
});

describe("getNodeTaskState", () => {
  test("waiting_user 按 runId 过滤 pending ask-user", async () => {
    getRun.mockResolvedValue({ id: "run_1", status: "waiting_user" } as never);
    listPendingAskUser.mockResolvedValue([
      { id: "a_other", runId: "run_9", request: { question: "别的" } },
      { id: "a_mine", runId: "run_1", request: { question: "要保留原声吗？" } },
    ] as never);
    const state = await getNodeTaskState("ses_1", "run_1");
    expect(state.status).toBe("waiting_user");
    expect(state.askUser?.id).toBe("a_mine");
  });

  test("waiting_approval 取最新 pending 审批", async () => {
    getRun.mockResolvedValue({ id: "run_1", status: "waiting_approval" } as never);
    listPendingApprovals.mockResolvedValue([
      { waitId: "w_old" },
      { waitId: "w_new", toolName: "workspace_propose_ops" },
    ] as never);
    const state = await getNodeTaskState("ses_1", "run_1");
    expect(state.approval?.waitId).toBe("w_new");
  });

  test("running 态不拉 pending", async () => {
    getRun.mockResolvedValue({ id: "run_1", status: "running" } as never);
    const state = await getNodeTaskState("ses_1", "run_1");
    expect(state.status).toBe("running");
    expect(listPendingAskUser).not.toHaveBeenCalled();
    expect(listPendingApprovals).not.toHaveBeenCalled();
  });
});

describe("deliver / cancel", () => {
  test("回答返回续跑 run 句柄", async () => {
    answerAskUser.mockResolvedValue({ run: { id: "run_2", sessionId: "ses_1" } } as never);
    const next = await deliverNodeTaskAnswer("ask_1", "保留原声");
    expect(answerAskUser).toHaveBeenCalledWith("ask_1", { freeText: "保留原声" });
    expect(next).toEqual({ sessionId: "ses_1", runId: "run_2" });
  });

  test("审批裁决返回续跑 run 句柄", async () => {
    deliverApproval.mockResolvedValue({ run: { id: "run_3", sessionId: "ses_1" } } as never);
    const next = await deliverNodeTaskApproval("ses_1", "wait_1", "approve");
    expect(deliverApproval).toHaveBeenCalledWith("ses_1", "wait_1", { decision: "approve" });
    expect(next.runId).toBe("run_3");
  });

  test("取消透传 cancelRun", async () => {
    cancelRun.mockResolvedValue({ id: "run_1", status: "cancelled" } as never);
    await cancelNodeTask("run_1");
    expect(cancelRun).toHaveBeenCalledWith("run_1");
  });
});
