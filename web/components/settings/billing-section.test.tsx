/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { BillingSection } from "./billing-section";
import type { LedgerRow } from "@/lib/zhiying/billing/types";

const mocks = vi.hoisted(() => ({
  getBalance: vi.fn(),
  getHistory: vi.fn(),
}));

vi.mock("@/lib/zhiying/billing/client", () => ({
  getBalance: mocks.getBalance,
  getHistory: mocks.getHistory,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

function row(overrides: Partial<LedgerRow> = {}): LedgerRow {
  return {
    id: "l1",
    userId: "u1",
    type: "settle",
    amount: -12,
    balanceAfter: 88,
    refType: "gen_settle",
    refId: "task1",
    note: "生成完成，扣除冻结积分",
    createdAt: "2026-09-20T10:00:00Z",
    ...overrides,
  };
}

async function renderSection() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<BillingSection />);
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.getBalance.mockReset();
  mocks.getHistory.mockReset();
  mocks.getBalance.mockResolvedValue({ balance: 100, plan: "标准版" });
  mocks.getHistory.mockResolvedValue([]);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
});

test("渲染余额与套餐徽标", async () => {
  await renderSection();
  expect(mocks.getBalance).toHaveBeenCalledOnce();
  expect(mocks.getHistory).toHaveBeenCalledWith(10);
  expect(container?.textContent).toContain("100");
  expect(container?.textContent).toContain("标准版");
  expect(container?.textContent).toContain("积分与套餐");
});

test("流水为空时显示空态", async () => {
  await renderSection();
  expect(container?.textContent).toContain("暂无积分流水");
});

test("流水行渲染类型标签、正负金额与余额快照", async () => {
  mocks.getHistory.mockResolvedValue([
    row({ id: "a", type: "grant", amount: 500, balanceAfter: 600, note: "admin_grant" }),
    row({ id: "b", type: "freeze", amount: -12, balanceAfter: 88, note: "冻结生成费用" }),
    row({ id: "c", type: "refund", amount: 12, balanceAfter: 100, note: "生成失败退款" }),
  ]);
  await renderSection();
  const text = container?.textContent ?? "";
  expect(text).toContain("充值");
  expect(text).toContain("冻结");
  expect(text).toContain("退款");
  expect(text).toContain("+500");
  expect(text).toContain("-12");
  expect(text).toContain("余额 88");
  expect(text).toContain("admin_grant");
});

test("未知流水类型回退显示原始 type", async () => {
  mocks.getHistory.mockResolvedValue([row({ type: "consume_v2" })]);
  await renderSection();
  expect(container?.textContent).toContain("consume_v2");
});

test("加载失败显示错误态且重试可恢复", async () => {
  mocks.getBalance.mockRejectedValueOnce(new Error("network down"));
  await renderSection();
  expect(container?.querySelector('[role="alert"]')?.textContent).toContain("network down");

  const retry = container?.querySelector("button");
  expect(retry?.textContent).toContain("重试");
  await act(async () => {
    retry?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
  expect(mocks.getBalance).toHaveBeenCalledTimes(2);
  expect(container?.textContent).toContain("100");
});
