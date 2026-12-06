/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { CredentialEditDialog } from "./credential-edit-dialog";
import type { UserProviderCredentialRow } from "@/lib/zhiying/settings/client";

const mocks = vi.hoisted(() => ({
  save: vi.fn(),
  test: vi.fn(),
}));

vi.mock("@/lib/zhiying/settings/client", () => ({
  saveProviderCredential: mocks.save,
  testProviderCredential: mocks.test,
}));

vi.mock("next/link", () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const ROW: UserProviderCredentialRow = {
  platformCode: "chatfire",
  platformName: "Chatfire",
  configured: true,
  enabled: true,
  baseUrl: null,
  secretLast4: "1234",
  updatedAt: null,
};

async function renderDialog(row: UserProviderCredentialRow | null = ROW) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<CredentialEditDialog row={row} onClose={() => {}} onSaved={() => {}} />);
    await Promise.resolve();
  });
}

function findButton(text: string): HTMLButtonElement | undefined {
  return Array.from(document.body.querySelectorAll("button"))
    .find((b) => b.textContent?.includes(text));
}

beforeEach(() => {
  mocks.save.mockReset();
  mocks.test.mockReset();
  mocks.test.mockResolvedValue({ status: "ok", message: "连接成功", latencyMs: 42 });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("点击测试连接调用真实端点并展示成功结果", async () => {
  await renderDialog();
  const testButton = findButton("测试连接");
  expect(testButton).toBeDefined();

  await act(async () => {
    testButton?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  expect(mocks.test).toHaveBeenCalledWith("chatfire", { apiKey: undefined, baseUrl: undefined });
  const status = document.body.querySelector('[role="status"]');
  expect(status?.textContent).toContain("连接成功");
  expect(status?.textContent).toContain("42ms");
});

test("未配置平台且未填 Key 时测试被拦截提示", async () => {
  await renderDialog({ ...ROW, configured: false, secretLast4: null });

  await act(async () => {
    findButton("测试连接")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  expect(mocks.test).not.toHaveBeenCalled();
  const alert = document.body.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("请先填写 API Key 再测试");
});

test("invalid_key 结果以 alert 语义与错误样式展示", async () => {
  mocks.test.mockResolvedValue({ status: "invalid_key", message: "密钥无效或权限不足（HTTP 401）", latencyMs: 88 });
  await renderDialog();

  await act(async () => {
    findButton("测试连接")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  const alert = document.body.querySelector('[role="alert"]');
  expect(alert?.textContent).toContain("密钥无效");
});

test("切换编辑平台后丢弃旧平台的在途测试结果", async () => {
  let resolveSlow!: (v: { status: string; message: string; latencyMs: number }) => void;
  mocks.test.mockReturnValue(new Promise((resolve) => { resolveSlow = resolve; }));
  await renderDialog(ROW);

  await act(async () => {
    findButton("测试连接")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  const otherRow: UserProviderCredentialRow = {
    ...ROW,
    platformCode: "kling",
    platformName: "Kling",
    secretLast4: "9999",
  };
  await act(async () => {
    root?.render(<CredentialEditDialog row={otherRow} onClose={() => {}} onSaved={() => {}} />);
    await Promise.resolve();
  });

  await act(async () => {
    resolveSlow({ status: "ok", message: "旧平台延迟返回", latencyMs: 300 });
    await Promise.resolve();
  });

  expect(document.body.textContent).toContain("配置 Kling");
  expect(document.body.textContent).not.toContain("旧平台延迟返回");
});
