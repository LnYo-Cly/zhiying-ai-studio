/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { RechargeDialog } from "./recharge-dialog";
import type { PlanRow } from "@/lib/zhiying/billing/types";

const mocks = vi.hoisted(() => ({
  getPlans: vi.fn(),
  checkout: vi.fn(),
  listMyOrders: vi.fn(),
  toastAdd: vi.fn(),
}));

vi.mock("@/lib/zhiying/billing/client", () => ({
  getPlans: mocks.getPlans,
  checkout: mocks.checkout,
  listMyOrders: mocks.listMyOrders,
}));

vi.mock("@/components/ui/toast", () => ({
  toast: { add: mocks.toastAdd },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const PLAN: PlanRow = {
  id: "plan_pro",
  name: "专业版",
  priceCents: 9900,
  creditsMonthly: 2000,
  modelTier: "pro",
  maxConcurrentGen: 4,
  enabled: true,
  sortOrder: 1,
};

async function renderDialog(open = true) {
  if (!container) {
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  }
  await act(async () => {
    root?.render(<RechargeDialog open={open} onOpenChange={() => {}} />);
    await Promise.resolve();
  });
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll("button"))
    .find((b) => b.textContent?.includes(text));
}

beforeEach(() => {
  mocks.getPlans.mockReset();
  mocks.checkout.mockReset();
  mocks.listMyOrders.mockReset();
  mocks.toastAdd.mockReset();
  mocks.getPlans.mockResolvedValue([PLAN]);
  mocks.listMyOrders.mockResolvedValue([]);
  vi.spyOn(window, "open").mockImplementation(() => null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("轮询超时后退出等待态并显示 alert 超时提示", async () => {
  vi.useFakeTimers();
  mocks.checkout.mockResolvedValue({
    id: "ord_timeout",
    gatewayPayUrl: "",
    amountCents: 9900,
    credits: 2000,
  });

  await renderDialog(true);
  await act(async () => {
    findButton("专业版")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  // 空 gatewayPayUrl 不渲染残缺外链
  expect(document.body.querySelector('a[target="_blank"]')).toBeNull();
  expect(document.body.querySelector('[role="status"]')?.textContent).toContain("等待支付入账");

  await act(async () => {
    await vi.advanceTimersByTimeAsync(185_000);
  });

  const alert = document.body.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("等待支付确认超时");
});

test("下单在途时关闭弹窗不打开支付窗口也不启动孤儿轮询", async () => {
  let resolveCheckout!: (v: { id: string; gatewayPayUrl: string; amountCents: number; credits: number }) => void;
  mocks.checkout.mockReturnValue(new Promise((resolve) => { resolveCheckout = resolve; }));

  await renderDialog(true);
  await act(async () => {
    findButton("专业版")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  await renderDialog(false);

  await act(async () => {
    resolveCheckout({
      id: "ord_closed",
      gatewayPayUrl: "https://pay.example.com/ord_closed",
      amountCents: 9900,
      credits: 2000,
    });
    await Promise.resolve();
  });

  expect(window.open).not.toHaveBeenCalled();
  expect(mocks.listMyOrders).not.toHaveBeenCalled();
});

test("加载套餐失败以 role=alert 展示错误", async () => {
  mocks.getPlans.mockRejectedValueOnce(new Error("计费服务不可用"));
  await renderDialog(true);

  const alert = document.body.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("计费服务不可用");
});
