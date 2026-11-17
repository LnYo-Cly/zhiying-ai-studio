/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { LoginMethodsSection } from "./login-methods-section";

const mocks = vi.hoisted(() => ({
  getLoginMethods: vi.fn(),
  listOidcProviders: vi.fn(),
  linkOidcProvider: vi.fn(),
  unlinkExternalAccount: vi.fn(),
}));

vi.mock("@/lib/auth/oidc-client", () => ({
  getLoginMethods: mocks.getLoginMethods,
  listOidcProviders: mocks.listOidcProviders,
  linkOidcProvider: mocks.linkOidcProvider,
  unlinkExternalAccount: mocks.unlinkExternalAccount,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let assignSpy: ReturnType<typeof vi.fn>;

const METHODS = {
  password: true,
  canUnlink: true,
  externalAccounts: [
    {
      id: "ext_1",
      providerCode: "corp-sso",
      providerName: "企业 SSO",
      linkedAt: "2026-11-17T08:00:00Z",
      lastLoginAt: null,
    },
  ],
};

function methods(overrides: Partial<typeof METHODS> = {}) {
  return { ...METHODS, ...overrides };
}

async function renderSection(linked = false) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<LoginMethodsSection linked={linked} onNavigate={assignSpy} />);
    await Promise.resolve();
  });
}

async function click(element: Element | null | undefined) {
  await act(async () => {
    (element as HTMLElement | null)?.click();
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.getLoginMethods.mockReset();
  mocks.listOidcProviders.mockReset();
  mocks.linkOidcProvider.mockReset();
  mocks.unlinkExternalAccount.mockReset();
  mocks.getLoginMethods.mockResolvedValue(METHODS);
  mocks.listOidcProviders.mockResolvedValue([{ code: "corp-sso", displayName: "企业 SSO" }]);
  assignSpy = vi.fn();
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("渲染密码状态、外部身份与最近登录占位", async () => {
  await renderSection();

  expect(document.body.textContent).toContain("已设置");
  expect(document.body.textContent).toContain("企业 SSO");
  expect(document.body.textContent).toContain("2026-11-17 08:00");
  expect(document.body.textContent).toContain("从未");
});

test("未设置密码且存在外部身份时说明密码由组织身份提供方管理", async () => {
  mocks.getLoginMethods.mockResolvedValue(methods({ password: false }));
  await renderSection();

  expect(document.body.textContent).toContain("未设置");
  expect(document.body.textContent).toContain("密码由你的组织身份提供方管理");
});

test("绑定成功提示不渲染 linked 原文", async () => {
  await renderSection(true);

  expect(document.body.textContent).toContain("企业 SSO 已绑定");
  expect(document.body.textContent).not.toContain("?linked=");
});

test("canUnlink 为 false 时禁用解除关联并解释原因", async () => {
  mocks.getLoginMethods.mockResolvedValue(methods({ canUnlink: false }));
  await renderSection();

  const button = document.body.querySelector<HTMLButtonElement>('[data-unlink-account="ext_1"]');
  expect(button?.disabled).toBe(true);
  expect(document.body.textContent).toContain("当前只有一种可用的登录方式");
});

test("点击绑定会调用 link 接口并整页跳转到 authorizeUrl", async () => {
  mocks.linkOidcProvider.mockResolvedValue({ authorizeUrl: "https://idp.example.com/authorize?state=abc" });
  await renderSection();

  await click(document.body.querySelector('[data-bind-provider="corp-sso"]'));

  expect(mocks.linkOidcProvider).toHaveBeenCalledWith("corp-sso");
  expect(assignSpy).toHaveBeenCalledWith("https://idp.example.com/authorize?state=abc");
});

test("确认解除后调用 DELETE 并刷新登录方式列表", async () => {
  mocks.unlinkExternalAccount.mockResolvedValue(undefined);
  await renderSection();
  expect(mocks.getLoginMethods).toHaveBeenCalledTimes(1);

  await click(document.body.querySelector('[data-unlink-account="ext_1"]'));
  const confirm = Array.from(document.body.querySelectorAll("button")).find((button) => button.textContent?.trim() === "解除关联" && button.closest('[role="dialog"]'));
  await click(confirm);

  expect(mocks.unlinkExternalAccount).toHaveBeenCalledWith("ext_1");
  await vi.waitFor(() => expect(mocks.getLoginMethods).toHaveBeenCalledTimes(2));
});

test("解除关联返回 409 时显示服务端错误信息", async () => {
  mocks.unlinkExternalAccount.mockRejectedValue(new Error("这是最后一种可用的登录方式，无法解除。"));
  await renderSection();

  await click(document.body.querySelector('[data-unlink-account="ext_1"]'));
  const confirm = Array.from(document.body.querySelectorAll("button")).find((button) => button.textContent?.trim() === "解除关联" && button.closest('[role="dialog"]'));
  await click(confirm);

  await vi.waitFor(() => expect(document.body.textContent).toContain("这是最后一种可用的登录方式，无法解除。"));
});
