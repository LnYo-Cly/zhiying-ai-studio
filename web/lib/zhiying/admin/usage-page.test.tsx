/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listLlmUsageRecent: vi.fn(),
  getLlmUsageAggregates: vi.fn(),
}));

vi.mock("@/lib/zhiying/admin/ops-monitor", () => ({
  listLlmUsageRecent: mocks.listLlmUsageRecent,
  getLlmUsageAggregates: mocks.getLlmUsageAggregates,
}));

vi.mock("@/app/admin/usage/provider-call-logs", () => ({
  ProviderCallLogsSection: () => <div data-testid="provider-call-logs" />,
}));

vi.mock("@/app/admin/usage/anonymous-visit-card", () => ({
  AnonymousVisitCard: () => <div data-testid="anonymous-visit-card" />,
}));

import AdminUsagePage from "@/app/admin/usage/page";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  mocks.listLlmUsageRecent.mockReset();
  mocks.getLlmUsageAggregates.mockReset();
});

test("AdminUsagePage 单次拉取最近样本同时供给列表切片与耗时分位统计", async () => {
  const items = Array.from({ length: 40 }, (_, index) => ({
    id: index + 1,
    timestamp: "2026-12-05T08:00:00Z",
    userId: `usr_${index + 1}`,
    modelId: "agnes-2.5-flash",
    providerId: "agnes",
    requestId: `req_${index + 1}`,
    inputTokens: 100,
    outputTokens: 50,
    totalMs: (index + 1) * 10,
    status: "ok",
    errorMessage: null,
  }));
  mocks.listLlmUsageRecent.mockResolvedValueOnce({ items, total: 40, page: 1, size: 200 });
  mocks.getLlmUsageAggregates.mockResolvedValueOnce([]);

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root?.render(<AdminUsagePage />);
    await Promise.resolve();
    await Promise.resolve();
  });

  // 合并后仅发起一次 listLlmUsageRecent（不再同时查 size=30 和 size=200）
  expect(mocks.listLlmUsageRecent).toHaveBeenCalledTimes(1);
  expect(mocks.listLlmUsageRecent).toHaveBeenCalledWith(
    expect.objectContaining({ page: 1, size: 200 }),
  );
  // 样本数与分位统计基于全量 40 条（max = 400 ms, p50 = 200 ms）
  expect(container.textContent).toContain("40");
  expect(container.textContent).toContain("200 ms");
  expect(container.textContent).toContain("400 ms");
});
