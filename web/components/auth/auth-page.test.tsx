/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AuthPage } from "./auth-page";

const mocks = vi.hoisted(() => ({
  getStoredUser: vi.fn(),
  fetchCurrentUser: vi.fn(),
}));

vi.mock("next/link", () => ({
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn() }),
}));

vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn().mockResolvedValue([]),
  fetchCurrentUser: mocks.fetchCurrentUser,
  forgotPassword: vi.fn(),
  getStoredUser: mocks.getStoredUser,
  loginWithEmail: vi.fn(),
  logout: vi.fn(),
  registerWithEmail: vi.fn(),
  resetPassword: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function renderLogin(oidcError: string) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<AuthPage mode="login" oidcError={oidcError} />);
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.getStoredUser.mockReset();
  mocks.fetchCurrentUser.mockReset();
  const user = { userId: "u1", email: "creator@example.com", displayName: "创作者", roles: ["user"] };
  mocks.getStoredUser.mockReturnValue(user);
  mocks.fetchCurrentUser.mockResolvedValue(user);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("已登录用户访问带 oidcError 的登录页也能看到错误文案", async () => {
  await renderLogin("identity_taken");

  expect(document.body.textContent).toContain("已登录为");
  expect(document.body.querySelector("[role=alert]")?.textContent).toContain("该企业身份已绑定其他知影账号");
});

test("未知 oidcError 显示兜底文案且不回显查询参数原文", async () => {
  await renderLogin("unknown_oidc_error_raw");

  const alert = document.body.querySelector("[role=alert]");
  expect(alert?.textContent).toBeTruthy();
  expect(alert?.textContent).not.toContain("unknown_oidc_error_raw");
});
