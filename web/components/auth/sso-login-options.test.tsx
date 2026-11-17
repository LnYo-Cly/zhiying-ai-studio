/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { SsoLoginOptions } from "./sso-login-options";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
}));

vi.mock("@/lib/auth/oidc-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/oidc-client")>();
  return { ...actual, listOidcProviders: mocks.list };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

async function renderOptions(returnTo = "/canvas?projectId=prj_1") {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<SsoLoginOptions returnTo={returnTo} />);
    await Promise.resolve();
  });
}

beforeEach(() => {
  mocks.list.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("有提供方时渲染整页导航链接，returnTo 已 URL 编码", async () => {
  mocks.list.mockResolvedValue([{ code: "corp-sso", displayName: "企业 SSO" }]);
  await renderOptions();

  const link = document.body.querySelector<HTMLAnchorElement>("[data-sso-login-options] a");
  expect(link?.textContent).toContain("企业 SSO");
  expect(link?.getAttribute("href")).toBe(
    "/api/backend/api/v1/auth/oidc/corp-sso/authorize?returnTo=%2Fcanvas%3FprojectId%3Dprj_1"
  );
});

test("非法 returnTo 在链接里回落为 /", async () => {
  mocks.list.mockResolvedValue([{ code: "corp-sso", displayName: "企业 SSO" }]);
  await renderOptions("//evil.com");

  const link = document.body.querySelector<HTMLAnchorElement>("[data-sso-login-options] a");
  expect(link?.getAttribute("href")).toBe(
    "/api/backend/api/v1/auth/oidc/corp-sso/authorize?returnTo=%2F"
  );
});

test("没有启用的提供方时整块不渲染", async () => {
  mocks.list.mockResolvedValue([]);
  await renderOptions();

  expect(document.body.querySelector("[data-sso-login-options]")).toBeNull();
});
