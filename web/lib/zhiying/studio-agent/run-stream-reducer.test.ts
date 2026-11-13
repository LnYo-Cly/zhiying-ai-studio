import { describe, expect, test } from "vitest";
import { applyRunStreamEvent, initialRunStreamState, isStreamEndEvent, isTerminalRunEvent, type RunStreamState } from "./run-stream-reducer";
import type { AgentSseEvent } from "./types";

function event(type: string, payload: Record<string, unknown> = {}): AgentSseEvent {
  return { schemaVersion: 1, runId: "run_1", sessionId: "ses_1", type, ts: "2026-08-15T00:00:00Z", payload };
}

function run(events: AgentSseEvent[], from: RunStreamState = initialRunStreamState): RunStreamState {
  return events.reduce((state, item) => applyRunStreamEvent(state, item), from);
}

describe("SSE → parts 归并", () => {
  test("assistant.delta 是段快照：同 partId 替换而非拼接（契约 §12.1）", () => {
    const state = run([
      event("run.started"),
      event("assistant.delta", { text: "你", partId: "text_0" }),
      event("assistant.delta", { text: "你好", partId: "text_0" }),
      event("assistant.message", { messageId: "m1", text: "你好" }),
      event("run.succeeded"),
    ]);
    expect(state.parts).toEqual([{ type: "text", text: "你好", state: "done", partId: "text_0" }]);
    expect(state.phase).toBe("done");
    expect(state.runStatus).toBe("succeeded");
  });

  test("reasoning.delta 仍为增量追加，先于正文形成独立 part", () => {
    const state = run([
      event("run.started"),
      event("reasoning.delta", { text: "先想" }),
      event("reasoning.delta", { text: "一想" }),
      event("assistant.delta", { text: "回答", partId: "text_0" }),
    ]);
    // 正文开新段时思考段收口：同一时刻只有一个段处于 streaming（契约 §10.1）。
    expect(state.parts).toEqual([
      { type: "reasoning", text: "先想一想", state: "done" },
      { type: "text", text: "回答", state: "streaming", partId: "text_0" },
    ]);
    expect(state.phase).toBe("streaming");
  });

  test("第二段思考开始时上一段收口，工具事件也收口", () => {
    const state = run([
      event("reasoning.delta", { text: "第一段" }),
      event("assistant.delta", { text: "先说一句", partId: "text_0" }),
      event("tool.started", { toolName: "read_file", callId: "c1" }),
      event("reasoning.delta", { text: "第二段" }),
    ]);
    expect(state.parts).toEqual([
      { type: "reasoning", text: "第一段", state: "done" },
      { type: "text", text: "先说一句", state: "done", partId: "text_0" },
      { type: "tool", toolName: "read_file", callId: "c1", state: "running" },
      { type: "reasoning", text: "第二段", state: "streaming" },
    ]);
  });

  test("工具事件后的新 partId 开新段，顺序保持", () => {
    const state = run([
      event("assistant.delta", { text: "前置说明", partId: "text_0" }),
      event("tool.started", { toolName: "read_file", callId: "c1" }),
      event("assistant.delta", { text: "后置总结", partId: "text_1" }),
    ]);
    expect(state.parts.map((part) => part.type)).toEqual(["text", "tool", "text"]);
    expect(state.parts.filter((part) => part.type === "text").map((part) => (part as { text: string }).text)).toEqual(["前置说明", "后置总结"]);
  });

  test("tool.started → tool.finished 按 callId upsert", () => {
    const state = run([
      event("tool.started", { toolName: "canvas_get_state", callId: "c1", args: { deep: false } }),
      event("tool.finished", { toolName: "canvas_get_state", callId: "c1", result: { nodes: 3 }, ok: true }),
      event("tool.started", { toolName: "list_models", callId: "c2" }),
    ]);
    const tools = state.parts.filter((part) => part.type === "tool");
    expect(tools).toEqual([
      { type: "tool", toolName: "canvas_get_state", callId: "c1", args: { deep: false }, result: { nodes: 3 }, ok: true, state: "finished" },
      { type: "tool", toolName: "list_models", callId: "c2", state: "running" },
    ]);
  });

  test("task.updated 按 taskId upsert 并更新状态", () => {
    const state = run([
      event("task.updated", { taskId: "t1", title: "生成分镜", status: "created" }),
      event("task.updated", { taskId: "t1", title: "生成分镜", status: "done" }),
    ]);
    expect(state.parts).toEqual([{ type: "task", taskId: "t1", title: "生成分镜", status: "done" }]);
  });

  test("ask_user.requested 暂停为 waiting_user 并携带问卷", () => {
    const askUser = { id: "ask_1", runId: "run_1", sessionId: "ses_1", status: "pending", request: { question: "选哪个？", options: [{ id: "a", label: "A" }] } };
    const state = run([event("run.started"), event("ask_user.requested", { askUser }), event("run.waiting_user")]);
    expect(state.phase).toBe("waiting_user");
    expect(state.pendingAskUser?.request?.question).toBe("选哪个？");
    // waiting_user 是流收线条件（不重连），但不是 run 终态（不触发 finishRun）。
    expect(isStreamEndEvent(event("run.waiting_user"))).toBe(true);
    expect(isTerminalRunEvent(event("run.waiting_user"))).toBe(false);
  });

  test("approval.requested 暂停为 waiting_approval 并携带 durable wait", () => {
    const approval = { waitId: "wait_1", toolName: "workspace_propose_ops", callId: "c1", arguments: { summary: "加一个分镜", ops: [{ kind: "add-node" }] } };
    const state = run([event("run.started"), event("approval.requested", { approval }), event("run.waiting_approval", { waitId: "wait_1" })]);
    expect(state.phase).toBe("waiting_approval");
    expect(state.runStatus).toBe("waiting_approval");
    expect(state.pendingApproval).toEqual(approval);
    // waiting_approval 是流收线条件（不重连），但不是 run 终态（不触发 finishRun）。
    expect(isStreamEndEvent(event("run.waiting_approval"))).toBe(true);
    expect(isTerminalRunEvent(event("run.waiting_approval"))).toBe(false);
  });

  test("sources.message 追加 source parts", () => {
    const state = run([event("sources.message", { sources: [{ sourceId: "s1", label: "角色卡", uri: "asset://a1" }] })]);
    expect(state.parts).toEqual([{ type: "source", sourceId: "s1", label: "角色卡", uri: "asset://a1" }]);
  });

  test("memory.compacted 追加压缩分隔条（不是消息）并保留到达顺序", () => {
    const state = run([
      event("run.started"),
      event("assistant.delta", { text: "继续这集", partId: "text_0" }),
      event("memory.compacted", { summarizedItems: 42, keptItems: 8, summary: "## 目标\n拍一集" }),
    ]);
    expect(state.parts).toEqual([
      { type: "text", text: "继续这集", state: "done", partId: "text_0" },
      { type: "compaction", summarizedItems: 42, keptItems: 8, summary: "## 目标\n拍一集" },
    ]);
    expect(state.phase).toBe("streaming");
  });

  test("memory.compaction_failed 只落失败分隔条，不宣称压缩条数", () => {
    const state = run([event("run.started"), event("memory.compaction_failed", { reason: "provider_error" })]);
    expect(state.parts).toEqual([
      { type: "compaction", summarizedItems: 0, keptItems: 0, failed: true, reason: "provider_error" },
    ]);
  });

  test("run.failed 记录错误并定稿 streaming parts", () => {
    const state = run([event("assistant.delta", { text: "写到一半" }), event("run.failed", { code: "PROVIDER_ERROR", message: "上游超时" })]);
    expect(state.error).toEqual({ code: "PROVIDER_ERROR", message: "上游超时" });
    expect(state.parts[0]).toMatchObject({ state: "done" });
  });

  test("ping 与未知类型不改变状态", () => {
    expect(run([event("ping")])).toEqual(initialRunStreamState);
  });

  test("整段返回时 assistant.message 补一个 text part（协议容错）", () => {
    const state = run([event("assistant.message", { messageId: "m1", text: "整段回复" })]);
    expect(state.parts).toEqual([{ type: "text", text: "整段回复", state: "done" }]);
  });

  test("assistant.message 透传本回合输出与缓存桶；缺失保持 null", () => {
    const state = run([event("assistant.message", {
      messageId: "m1", text: "回复", tokenInput: 12340, tokenOutput: 812,
      cacheReadTokens: 9120, cacheCreationTokens: null, reasoningTokens: 40, creditsCharged: 1,
    })]);
    expect(state.tokenInput).toBe(12340);
    expect(state.tokenOutput).toBe(812);
    expect(state.cacheReadTokens).toBe(9120);
    expect(state.cacheCreationTokens).toBeNull();
    expect(state.reasoningTokens).toBe(40);
    expect(state.creditsCharged).toBe(1);
  });

  test("运行挂起/终止时仍 running 的工具段收口为「已中断」", () => {
    const started = event("tool.started", { toolName: "workspace_propose_ops", callId: "c1" });
    const approval = { waitId: "wait_1", toolName: "workspace_propose_ops", callId: "c1", arguments: {} };
    const suspended = run([started, event("approval.requested", { approval })]);
    expect(suspended.parts[0]).toMatchObject({ type: "tool", callId: "c1", state: "finished", interrupted: true, ok: false });

    const failed = run([started, event("run.failed", { code: "LLM_ERROR", message: "上游超时" })]);
    expect(failed.parts[0]).toMatchObject({ state: "finished", interrupted: true });

    const cancelled = run([started, event("run.cancelled")]);
    expect(cancelled.parts[0]).toMatchObject({ state: "finished", interrupted: true });

    const asyncWait = run([started, event("generation.submitted", { waitId: "w1", taskId: "t1" })]);
    expect(asyncWait.parts[0]).toMatchObject({ state: "finished", interrupted: true });
  });

  test("正常返回的工具段不受收口影响（回归）", () => {
    const state = run([
      event("tool.started", { toolName: "list_models", callId: "c1" }),
      event("tool.finished", { toolName: "list_models", callId: "c1", ok: true, result: { models: [] } }),
    ]);
    expect(state.parts[0]).toEqual({ type: "tool", toolName: "list_models", callId: "c1", state: "finished", ok: true, result: { models: [] } });
  });
});
