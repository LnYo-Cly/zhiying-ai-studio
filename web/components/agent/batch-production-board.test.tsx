/** @vitest-environment jsdom */

// Y7-PR3 制作看板：四种批状态、逐项重试/取消调用正确接口、批终态后停止轮询。
// 数据源是 GET /generation-batches/{batchId}（会话级 hook 轮询），SSE 只做生命周期提示。

import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { BatchProductionBoard } from "./batch-production-board";
import { useAgentBatch, type AgentBatchHint } from "./use-agent-batch";
import type { GenerationBatchDetail, GenerationBatchStatus } from "@/lib/zhiying/studio-agent/types";
import { cancelGenerationBatch, getGenerationBatch, getLatestSessionBatch, retryGenerationBatchItem } from "@/lib/zhiying/studio-agent/client";

vi.mock("@/lib/zhiying/studio-agent/client", () => ({
  getGenerationBatch: vi.fn(),
  getLatestSessionBatch: vi.fn(),
  cancelGenerationBatch: vi.fn(),
  retryGenerationBatchItem: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

function detailOf(status: GenerationBatchStatus, itemStatuses: GenerationBatchDetail["items"][number]["status"][] = ["running", "queued"]): GenerationBatchDetail {
  return {
    batchId: "batch_1",
    status,
    approvalWaitId: "wait_1",
    itemCount: itemStatuses.length,
    selectedCount: itemStatuses.length,
    totalCredits: 20,
    createdAt: "2026-11-20T00:00:00Z",
    updatedAt: "2026-11-20T00:00:02Z",
    items: itemStatuses.map((itemStatus, index) => ({
      index,
      selected: true,
      status: itemStatus,
      taskId: `gen_${index}`,
      modelId: "m-video-a",
      spec: { aspectRatio: "9:16", count: 1 },
      task: { taskId: `gen_${index}`, status: itemStatus === "running" ? "running" : itemStatus, assetIds: [] },
    })),
  };
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(getGenerationBatch).mockReset();
  vi.mocked(getLatestSessionBatch).mockReset();
  vi.mocked(cancelGenerationBatch).mockReset();
  vi.mocked(retryGenerationBatchItem).mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
});

function Harness({ sessionId = "s1", hint, pendingAsyncBatch, resolveItemNodeId, onLocateNode }: {
  sessionId?: string;
  hint?: AgentBatchHint | null;
  pendingAsyncBatch?: string | null;
  resolveItemNodeId?: (item: GenerationBatchDetail["items"][number]) => string | null;
  onLocateNode?: (nodeId: string) => void;
}) {
  const batch = useAgentBatch({
    sessionId,
    pendingAsync: pendingAsyncBatch ? { waitId: "wait_1", taskId: pendingAsyncBatch } : null,
    hint,
  });
  return <BatchProductionBoard detail={batch.detail} error={batch.error} onCancel={() => void batch.cancel()} onRetry={(index) => void batch.retry(index)} resolveItemNodeId={resolveItemNodeId} onLocateNode={onLocateNode} />;
}

function render(node: ReactElement) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(node));
}

async function flush(ms = 0) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

test("running：展开逐项进度，不画假的进度百分比", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running"));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  expect(document.querySelector("[data-batch-board]")).toBeTruthy();
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("已成功 0/2");
  expect(document.querySelector('[data-batch-board-item="0"]')?.textContent).toContain("生成中");
  expect(document.querySelector('[data-batch-board-item="1"]')?.textContent).toContain("排队中");
  expect(document.body.textContent).not.toContain("%");
});

test("partial：终态后折叠成一行摘要，失败项仍留在摘要里", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("partial", ["succeeded", "failed"]));
  render(<Harness hint={{ kind: "completed", batchId: "batch_1" }} />);
  await flush(0);
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("部分完成");
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("已成功 1/2");
  // 折叠后失败项仍以摘要形式保留（逐项行随折叠隐藏）。
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("失败 1");
  expect(document.querySelector('[data-batch-board-item="1"]')).toBeNull();
  // 批已收口，逐项重试不可用。
  expect(document.querySelector('[data-batch-retry="1"]')).toBeNull();
});

test("succeeded / failed：状态与摘要随批状态变化", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("succeeded", ["succeeded", "succeeded"]));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("全部完成");
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("已成功 2/2");
  act(() => root!.unmount());

  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("failed", ["failed", "failed"]));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("全部失败");
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("失败 2");
});

test("重试：批未收口时调用 items/{index}/retry 并采用返回的快照", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running", ["failed", "running"]));
  vi.mocked(retryGenerationBatchItem).mockResolvedValue(detailOf("running", ["queued", "running"]));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  const retry = document.querySelector<HTMLButtonElement>('[data-batch-retry="0"]')!;
  expect(retry).toBeTruthy();
  await act(async () => { retry.click(); await vi.advanceTimersByTimeAsync(0); });
  expect(retryGenerationBatchItem).toHaveBeenCalledWith("batch_1", 0);
  expect(document.querySelector('[data-batch-board-item="0"]')?.textContent).toContain("排队中");
});

test("取消：对非终态批调用 /cancel", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running"));
  vi.mocked(cancelGenerationBatch).mockResolvedValue(detailOf("cancelled", ["cancelled", "cancelled"]));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  await act(async () => {
    document.querySelector<HTMLButtonElement>("[data-batch-cancel]")!.click();
    await vi.advanceTimersByTimeAsync(0);
  });
  expect(cancelGenerationBatch).toHaveBeenCalledWith("batch_1");
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("已取消");
});

test("批终态后停止轮询；非终态时每 2 秒轮询一次", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running"));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  expect(getGenerationBatch).toHaveBeenCalledTimes(1);
  await flush(2000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(2);

  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("succeeded", ["succeeded", "succeeded"]));
  await flush(2000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(3);
  await flush(10_000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(3);
});

test("单任务 async wait（不是批）：看板不出现，也不进入轮询", async () => {
  vi.mocked(getGenerationBatch).mockRejectedValue(Object.assign(new Error("generation batch not found"), { status: 404 }));
  render(<Harness pendingAsyncBatch="gen_single" />);
  await flush(0);
  expect(document.querySelector("[data-batch-board]")).toBeNull();
  await flush(10_000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(1);
});

// 刷新/切回会话：没有 pendingAsync、也没有 SSE hint 时，看板按会话回查最近一批。
test("刷新恢复：latest 是终态批时直接折叠展示，不再轮询", async () => {
  vi.mocked(getLatestSessionBatch).mockResolvedValue(detailOf("succeeded", ["succeeded", "succeeded"]));
  render(<Harness />);
  await flush(0);
  expect(getLatestSessionBatch).toHaveBeenCalledWith("s1");
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("全部完成");
  await flush(10_000);
  expect(getGenerationBatch).not.toHaveBeenCalled();
});

test("刷新恢复：latest 仍进行中时进入既有 2 秒轮询直至收口", async () => {
  vi.mocked(getLatestSessionBatch).mockResolvedValue(detailOf("running"));
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running"));
  render(<Harness />);
  await flush(0);
  expect(getGenerationBatch).toHaveBeenCalledTimes(1);
  expect(getGenerationBatch).toHaveBeenCalledWith("batch_1");
  await flush(2000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(2);

  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("partial", ["succeeded", "failed"]));
  await flush(2000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(3);
  await flush(10_000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(3);
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("部分完成");
});

test("切会话：清空上一会话的批并按新会话重新回查，不串显", async () => {
  vi.mocked(getLatestSessionBatch).mockImplementation(async (sessionId) =>
    sessionId === "s1" ? detailOf("succeeded", ["succeeded", "succeeded"]) : null);
  render(<Harness sessionId="s1" />);
  await flush(0);
  expect(document.querySelector("[data-batch-board-summary]")?.textContent).toContain("已成功 2/2");

  act(() => root!.render(<Harness sessionId="s2" />));
  await flush(0);
  expect(getLatestSessionBatch).toHaveBeenLastCalledWith("s2");
  expect(document.querySelector("[data-batch-board]")).toBeNull();
});

test("在画布定位：解析出节点的项渲染定位按钮并回调 nodeId", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running", ["succeeded", "running"]));
  const onLocateNode = vi.fn();
  render(<Harness pendingAsyncBatch="batch_1" onLocateNode={onLocateNode}
    resolveItemNodeId={(item) => (item.index === 0 ? "node_done" : null)} />);
  await flush(0);
  expect(document.querySelector('[data-batch-locate="1"]')).toBeNull();
  const locate = document.querySelector<HTMLButtonElement>('[data-batch-locate="0"]');
  expect(locate?.textContent).toContain("在画布定位");
  act(() => locate!.click());
  expect(onLocateNode).toHaveBeenCalledWith("node_done");
});

test("在画布定位：宿主未提供 onLocateNode 时不渲染定位按钮", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running", ["succeeded", "running"]));
  render(<Harness pendingAsyncBatch="batch_1" resolveItemNodeId={() => "node_done"} />);
  await flush(0);
  expect(document.querySelector('[data-batch-locate="0"]')).toBeNull();
});

test("batch.completed 生命周期事件：再取一次最终快照后停止轮询", async () => {
  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("running"));
  render(<Harness pendingAsyncBatch="batch_1" />);
  await flush(0);
  expect(getGenerationBatch).toHaveBeenCalledTimes(1);

  vi.mocked(getGenerationBatch).mockResolvedValue(detailOf("partial", ["succeeded", "failed"]));
  act(() => root!.render(<Harness hint={{ kind: "completed", batchId: "batch_1" }} />));
  await flush(0);
  expect(getGenerationBatch).toHaveBeenCalledTimes(2);
  await flush(10_000);
  expect(getGenerationBatch).toHaveBeenCalledTimes(2);
});

test("错误回退条与单任务失败消息都声明 role=alert", () => {
  render(<BatchProductionBoard detail={null} error="拉取批进度失败" onCancel={() => {}} onRetry={() => {}} />);
  expect(document.querySelector("[data-batch-board]")?.getAttribute("role")).toBe("alert");
  act(() => root!.unmount());

  const detail = detailOf("running", ["failed"]);
  detail.items[0].task = { taskId: "gen_0", status: "failed", assetIds: [], error: { code: "UPSTREAM_ERR", message: "上游超时" } };
  render(<BatchProductionBoard detail={detail} onCancel={() => {}} onRetry={() => {}} />);
  const alert = document.querySelector('[data-batch-board-item="0"] [role="alert"]');
  expect(alert?.textContent).toContain("上游超时");
});
