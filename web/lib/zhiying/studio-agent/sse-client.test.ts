import { afterEach, describe, expect, test, vi } from "vitest";
import { createEventStreamParser, subscribeRunEvents } from "./sse-client";
import type { AgentSseEvent } from "./types";

function sse(...chunks: string[]) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk));
      controller.close();
    },
  });
}

function response(stream: ReadableStream<Uint8Array>) {
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

describe("createEventStreamParser", () => {
  test("跨 chunk 切分仍能拼出完整 frame", () => {
    const frames: string[] = [];
    const parser = createEventStreamParser((frame) => frames.push(frame.event ?? "?" + frame.data));
    parser.push('data: {"type":"a"');
    parser.push('}\n\ndata: {"type":"b"}\n\n');
    expect(frames).toEqual(['?{"type":"a"}', '?{"type":"b"}']);
  });

  test("id/event/data 多行与注释行", () => {
    const frames: { id?: string; event?: string; data: string }[] = [];
    const parser = createEventStreamParser((frame) => frames.push(frame));
    parser.push(": ping\nid: 42\nevent: run.started\ndata: line1\ndata: line2\n\n");
    expect(frames).toEqual([{ id: "42", event: "run.started", data: "line1\nline2" }]);
  });
});

describe("subscribeRunEvents", () => {
  const fetchMock = vi.fn();

  afterEach(() => {
    fetchMock.mockReset();
    vi.unstubAllGlobals();
  });

  function envelope(type: string, payload: Record<string, unknown> = {}): string {
    return JSON.stringify({ schemaVersion: 1, runId: "run_1", sessionId: "ses_1", type, ts: "2026-08-15T00:00:00Z", payload });
  }

  test("Bearer 头 + 事件按序回调 + 终态后不重连", async () => {
    fetchMock.mockResolvedValueOnce(
      response(sse(`id: 1\ndata: ${envelope("run.started")}\n\n`, `id: 2\ndata: ${envelope("assistant.delta", { text: "你" })}\n\n`, `id: 3\ndata: ${envelope("run.succeeded")}\n\n`)),
    );
    vi.stubGlobal("fetch", fetchMock);
    const events: AgentSseEvent[] = [];
    const sub = subscribeRunEvents({ url: "/api/v1/studio/agent/runs/run_1/events", getToken: () => "tok", onEvent: (event) => events.push(event) });
    await vi.waitFor(() => expect(events.map((event) => event.type)).toEqual(["run.started", "assistant.delta", "run.succeeded"]));
    sub.close();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const headers = new Headers(fetchMock.mock.calls[0][1].headers);
    expect(headers.get("Authorization")).toBe("Bearer tok");
    expect(headers.get("Accept")).toBe("text/event-stream");
  });

  test("流中断未到终态：带 Last-Event-ID 指数退避重连", async () => {
    fetchMock
      .mockResolvedValueOnce(response(sse(`id: 7\ndata: ${envelope("run.started")}\n\n`))) // 断流
      .mockResolvedValueOnce(response(sse(`id: 8\ndata: ${envelope("run.succeeded")}\n\n`)));
    vi.stubGlobal("fetch", fetchMock);
    const events: AgentSseEvent[] = [];
    const attempts: number[] = [];
    subscribeRunEvents({
      url: "/events",
      getToken: () => "tok",
      onEvent: (event) => events.push(event),
      onReconnecting: (attempt) => attempts.push(attempt),
      baseDelayMs: 1,
    });
    await vi.waitFor(() => expect(events.map((event) => event.type)).toEqual(["run.started", "run.succeeded"]), { timeout: 3000 });
    expect(attempts).toEqual([1]);
    const retryHeaders = new Headers(fetchMock.mock.calls[1][1].headers);
    expect(retryHeaders.get("Last-Event-ID")).toBe("7");
  });

  test("fetch 抛错也走重连而不是中断", async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError("network down"))
      .mockResolvedValueOnce(response(sse(`data: ${envelope("run.failed", { code: "X", message: "boom" })}\n\n`)));
    vi.stubGlobal("fetch", fetchMock);
    const events: AgentSseEvent[] = [];
    subscribeRunEvents({ url: "/events", getToken: () => "", onEvent: (event) => events.push(event), baseDelayMs: 1 });
    await vi.waitFor(() => expect(events.map((event) => event.type)).toEqual(["run.failed"]), { timeout: 3000 });
  });

  test("close() 后立即停止（不再 fetch）", async () => {
    fetchMock.mockResolvedValue(response(sse(`data: ${envelope("run.started")}\n\n`)));
    vi.stubGlobal("fetch", fetchMock);
    const sub = subscribeRunEvents({ url: "/events", getToken: () => "tok", onEvent: () => {}, baseDelayMs: 1 });
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled());
    sub.close();
    const calls = fetchMock.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(fetchMock.mock.calls.length).toBe(calls);
  });

  test("重连耗尽后 onFailed，不再继续 fetch", async () => {
    fetchMock.mockRejectedValue(new TypeError("network down"));
    vi.stubGlobal("fetch", fetchMock);
    const failures: Array<{ code: string; message: string }> = [];
    subscribeRunEvents({
      url: "/events",
      getToken: () => "tok",
      onEvent: () => {},
      onFailed: (error) => failures.push(error),
      baseDelayMs: 1,
      maxAttempts: 2,
    });
    await vi.waitFor(() => expect(failures.length).toBe(1), { timeout: 3000 });
    expect(failures[0].code).toBe("sse_reconnect_exhausted");
    const calls = fetchMock.mock.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock.mock.calls.length).toBe(calls);
    expect(calls).toBe(3); // 首次 + 2 次重试
  });

  test("401 先 refreshAuth 再重试；仍 401 则永久失败", async () => {
    fetchMock
      .mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const refresh = vi.fn().mockResolvedValue(undefined);
    const failures: string[] = [];
    subscribeRunEvents({
      url: "/events",
      getToken: () => "tok",
      onEvent: () => {},
      refreshAuth: refresh,
      onFailed: (error) => failures.push(error.code),
      baseDelayMs: 1,
    });
    await vi.waitFor(() => expect(failures).toEqual(["auth_token_invalid"]), { timeout: 3000 });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  test("404 不重连，直接 onFailed", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetchMock);
    const failures: string[] = [];
    subscribeRunEvents({
      url: "/events",
      getToken: () => "tok",
      onEvent: () => {},
      onFailed: (error) => failures.push(error.code),
      baseDelayMs: 1,
    });
    await vi.waitFor(() => expect(failures).toEqual(["run_not_found"]));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
