/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { LoginGateDialog } from "./portal-dialogs";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
}));

vi.mock("@/lib/auth/oidc-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/oidc-client")>();
  return { ...actual, listOidcProviders: mocks.list };
});

vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn(),
  loginWithEmail: vi.fn(),
  registerWithEmail: vi.fn(),
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function renderDialog() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<LoginGateDialog open onClose={() => {}} />);
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.list.mockReset();
  window.history.replaceState({}, "", "/portal?tab=works");
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("门户登录弹窗有提供方时显示企业 SSO 入口并保留当前页回跳", async () => {
  mocks.list.mockResolvedValue([{ code: "corp-sso", displayName: "企业 SSO" }]);
  await renderDialog();

  const link = document.body.querySelector<HTMLAnchorElement>("[data-portal-sso-login]");
  expect(link).toBeTruthy();
  expect(link?.getAttribute("href")).toBe("/login?returnTo=%2Fportal%3Ftab%3Dworks");
});

test("门户登录弹窗没有提供方时不显示企业 SSO 入口", async () => {
  mocks.list.mockResolvedValue([]);
  await renderDialog();

  expect(document.body.querySelector("[data-portal-sso-login]")).toBeNull();
});
