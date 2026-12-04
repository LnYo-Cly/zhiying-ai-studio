/** @vitest-environment jsdom */

import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { ComposerDraft, ComposerQuote } from "@/lib/zhiying/studio-agent/types";
import { getComposerSubmission, quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import { GENERATION_AUTO_ALLOW_KEY } from "./generation-confirm-prefs";
import { useComposerGeneration } from "./use-composer-generation";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  quoteComposer: vi.fn(),
  submitComposer: vi.fn(),
  getComposerSubmission: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.useRealTimers();
  vi.clearAllMocks();
  window.localStorage.clear();
});

function draft(prompt: string): Omit<ComposerDraft, "clientRequestId"> {
  return {
    schemaVersion: "1",
    projectId: "project_1",
    nodeId: "node_1",
    nodeKind: "text",
    modality: "text",
    operation: "generate",
    prompt,
    references: [],
    modelId: "text-model",
    parameters: {},
  };
}

function quote(quoteId: string): ComposerQuote {
  return {
    quoteId,
    modelId: "text-model",
    modality: "text",
    operation: "generate",
    estimatedCredits: 1,
    balance: 10,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    warnings: [],
  };
}

test("typing does not quote; submit quotes and submits the current draft once", async () => {
  // Auto-Allow：这条用例断言报价→提交直连，确认闸门在下方专项覆盖。
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("submit_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_1",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });

  function Harness() {
    const [prompt, setPrompt] = useState("初始");
    const state = useComposerGeneration({ draft: draft(prompt), modelCreditCost: 1 });
    return <><button type="button" onClick={() => setPrompt((value) => `${value}内容`)}>append</button><button type="button" onClick={() => void state.submit()}>submit</button><output>{state.quote.status}</output></>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  expect(quoteComposer).not.toHaveBeenCalled();

  await act(async () => { container?.querySelectorAll("button")[0]?.click(); await flush(); });
  expect(quoteComposer).not.toHaveBeenCalled();

  await act(async () => { container?.querySelectorAll("button")[1]?.click(); await flush(); });
  expect(quoteComposer).toHaveBeenCalledTimes(1);
  expect(vi.mocked(quoteComposer).mock.calls[0]?.[0].prompt).toBe("初始内容");
  expect(submitComposer).toHaveBeenCalledTimes(1);
  expect(container.querySelector("output")?.textContent).toBe("ready");
});

test("quote failure leaves submission in an actionable error state", async () => {
  vi.mocked(quoteComposer).mockRejectedValue(new Error("余额不足"));

  function Harness() {
    const state = useComposerGeneration({ draft: draft("待生成") });
    return <><button type="button" onClick={() => void state.submit()}>submit</button><output data-quote>{state.quote.status}</output><output data-submission>{state.submission.status}</output></>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });

  expect(container.querySelector("[data-quote]")?.textContent).toBe("error");
  expect(container.querySelector("[data-submission]")?.textContent).toBe("failed");
  expect(submitComposer).not.toHaveBeenCalled();
});

test("polls queued and running submissions until terminal", async () => {
  vi.useFakeTimers();
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("poll_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_poll",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });
  vi.mocked(getComposerSubmission)
    .mockResolvedValueOnce({ submissionId: "submission_poll", status: "running", modality: "text", reservedCredits: 1, progress: 10 })
    .mockResolvedValueOnce({ submissionId: "submission_poll", status: "running", modality: "text", reservedCredits: 1, progress: 55 })
    .mockResolvedValueOnce({ submissionId: "submission_poll", status: "succeeded", modality: "text", reservedCredits: 1, progress: 100 });

  function Harness() {
    const state = useComposerGeneration({ draft: draft("轮询") });
    return <><button type="button" onClick={() => void state.submit()}>submit</button><output>{state.submission.status}</output></>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });

  expect(getComposerSubmission).toHaveBeenCalledTimes(3);
  expect(container.querySelector("output")?.textContent).toBe("succeeded");
});

test("stops polling on a permanent submission error", async () => {
  vi.useFakeTimers();
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("error_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_error",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });
  const error = Object.assign(new Error("不存在"), { status: 404, retryable: false });
  vi.mocked(getComposerSubmission).mockRejectedValue(error);
  const changes: string[] = [];

  function Harness() {
    const state = useComposerGeneration({ draft: draft("错误"), onSubmissionChange: (value) => changes.push(value.status) });
    return <>
      <button type="button" onClick={() => void state.submit()} disabled={!state.canSubmit}>submit</button>
      <output data-status>{state.submission.status}</output>
      <output data-error>{state.submission.error}</output>
    </>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

  expect(getComposerSubmission).toHaveBeenCalledTimes(1);
  expect(container.querySelector("[data-status]")?.textContent).toBe("failed");
  expect(container.querySelector("[data-error]")?.textContent).toBe("不存在");
  expect(container.querySelector("button")?.disabled).toBe(false);
  expect(changes[changes.length - 1]).toBe("failed");
});

test("honors retryable false for transient HTTP polling errors", async () => {
  vi.useFakeTimers();
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("server_error_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_server_error",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });
  vi.mocked(getComposerSubmission).mockRejectedValue(
    Object.assign(new Error("服务不可用"), { status: 500, retryable: false }),
  );

  function Harness() {
    const state = useComposerGeneration({ draft: draft("服务器错误") });
    return <><button type="button" onClick={() => void state.submit()}>submit</button><output>{state.submission.status}</output></>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });
  await act(async () => { await vi.advanceTimersByTimeAsync(900); });
  await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });

  expect(getComposerSubmission).toHaveBeenCalledTimes(1);
  expect(container.querySelector("output")?.textContent).toBe("failed");
});

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}

test("submit pauses at the confirm gate: quote fetched, card pending, nothing submitted", async () => {
  vi.mocked(quoteComposer).mockResolvedValue(quote("gate_quote"));

  function Harness() {
    const state = useComposerGeneration({ draft: draft("生成一张图") });
    return <>
      <button type="button" onClick={() => void state.submit()}>submit</button>
      <output data-pending>{state.pendingConfirm ? "pending" : "none"}</output>
      <output data-credits>{state.pendingConfirm?.quote.estimatedCredits ?? ""}</output>
      <output data-submission>{state.submission.status}</output>
    </>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });

  expect(quoteComposer).toHaveBeenCalledTimes(1);
  expect(submitComposer).not.toHaveBeenCalled();
  expect(container.querySelector("[data-pending]")?.textContent).toBe("pending");
  expect(container.querySelector("[data-credits]")?.textContent).toBe("1");
  expect(container.querySelector("[data-submission]")?.textContent).toBe("idle");
});

test("confirmPendingGeneration submits the quoted draft; cancel drops it without submitting", async () => {
  vi.mocked(quoteComposer).mockResolvedValue(quote("confirm_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_confirm",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });

  function Harness() {
    const state = useComposerGeneration({ draft: draft("生成") });
    return <>
      <button type="button" data-submit onClick={() => void state.submit()}>submit</button>
      <button type="button" data-confirm onClick={() => void state.confirmPendingGeneration()}>confirm</button>
      <button type="button" data-cancel onClick={() => state.cancelPendingGeneration()}>cancel</button>
      <output data-pending>{state.pendingConfirm ? "pending" : "none"}</output>
      <output data-status>{state.submission.status}</output>
    </>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector<HTMLButtonElement>("[data-submit]")?.click(); await flush(); });
  expect(container.querySelector("[data-pending]")?.textContent).toBe("pending");

  await act(async () => { container?.querySelector<HTMLButtonElement>("[data-confirm]")?.click(); await flush(); });
  expect(submitComposer).toHaveBeenCalledTimes(1);
  expect(vi.mocked(submitComposer).mock.calls[0]?.[0]).toBe("confirm_quote");
  expect(container.querySelector("[data-status]")?.textContent).toBe("queued");
});

test("cancelPendingGeneration clears the card without submitting anything", async () => {
  vi.mocked(quoteComposer).mockResolvedValue(quote("cancel_quote"));

  function Harness() {
    const state = useComposerGeneration({ draft: draft("先挂起再取消") });
    return <>
      <button type="button" data-submit onClick={() => void state.submit()}>submit</button>
      <button type="button" data-cancel onClick={() => state.cancelPendingGeneration()}>cancel</button>
      <output data-pending>{state.pendingConfirm ? "pending" : "none"}</output>
      <output data-status>{state.submission.status}</output>
    </>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector<HTMLButtonElement>("[data-submit]")?.click(); await flush(); });
  expect(container.querySelector("[data-pending]")?.textContent).toBe("pending");

  await act(async () => { container?.querySelector<HTMLButtonElement>("[data-cancel]")?.click(); await flush(); });
  expect(submitComposer).not.toHaveBeenCalled();
  expect(container.querySelector("[data-pending]")?.textContent).toBe("none");
  expect(container.querySelector("[data-status]")?.textContent).toBe("idle");
});

test("persisted auto-allow skips the confirm gate and submits straight through", async () => {
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("auto_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_auto",
    status: "queued",
    modality: "text",
    reservedCredits: 1,
    progress: 0,
  });

  function Harness() {
    const state = useComposerGeneration({ draft: draft("直接生成") });
    return <><button type="button" onClick={() => void state.submit()}>submit</button><output data-pending>{state.pendingConfirm ? "pending" : "none"}</output><output>{state.submission.status}</output></>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });

  expect(container.querySelector("[data-pending]")?.textContent).toBe("none");
  expect(submitComposer).toHaveBeenCalledTimes(1);
  expect(container.querySelector("output:not([data-pending])")?.textContent).toBe("queued");
});

test("visualAnchors enriches submitted prompt without duplicating and submit(overrideDraft) forwards the override draft", async () => {
  window.localStorage.setItem(GENERATION_AUTO_ALLOW_KEY, "1");
  vi.mocked(quoteComposer).mockResolvedValue(quote("anchor_quote"));
  vi.mocked(submitComposer).mockResolvedValue({
    submissionId: "submission_anchor",
    status: "queued",
    modality: "video",
    reservedCredits: 12,
    progress: 0,
  });
  const onSubmissionChange = vi.fn();
  const anchors = [
    { id: "anchor:c1", kind: "character" as const, label: "林晚", constraintText: "角色「林晚」外貌锁定：黑长直" },
  ];
  const productionDraft: Omit<ComposerDraft, "clientRequestId"> = {
    ...draft("林晚走向雨夜巷口"),
    nodeKind: "video",
    modality: "video",
    modelId: "video-pro",
    parameters: { video: { quality: "1080p" } },
  };

  function Harness() {
    const state = useComposerGeneration({
      draft: draft("草稿画面"),
      visualAnchors: anchors,
      onSubmissionChange,
    });
    return <button type="button" onClick={() => void state.submit(productionDraft)}>promote</button>;
  }

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root?.render(<Harness />); await flush(); });
  await act(async () => { container?.querySelector("button")?.click(); await flush(); });

  expect(quoteComposer).toHaveBeenCalledTimes(1);
  const quoted = vi.mocked(quoteComposer).mock.calls[0]?.[0];
  expect(quoted?.modelId).toBe("video-pro");
  expect(quoted?.prompt).toBe("视觉锚点：角色「林晚」外貌锁定：黑长直\n林晚走向雨夜巷口");
  expect(onSubmissionChange).toHaveBeenCalledWith(
    expect.objectContaining({ submissionId: "submission_anchor" }),
    expect.objectContaining({ modelId: "video-pro" }),
  );
});
