/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import AdminSsoPage from "@/app/admin/sso/page";

const mocks = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
}));

vi.mock("@/lib/auth/oidc-admin-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth/oidc-admin-client")>();
  return {
    ...actual,
    listOidcProviderConfigs: mocks.list,
    createOidcProviderConfig: mocks.create,
    updateOidcProviderConfig: mocks.update,
    deleteOidcProviderConfig: mocks.remove,
  };
});

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const ROW = {
  id: "oidp_1",
  code: "corp-sso",
  displayName: "企业 SSO",
  issuer: "https://idp.example.com",
  clientId: "zhiying-web",
  clientSecretConfigured: true,
  scopes: "openid email profile",
  signingAlgs: "RS256",
  allowedEmailDomains: "example.com",
  enforceForDomains: "",
  autoProvision: false,
  emailLinkMode: "manual" as const,
  defaultRole: "user" as const,
  fetchUserinfo: false,
  enabled: true,
};

async function renderPage() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root?.render(<AdminSsoPage />);
    await Promise.resolve();
  });
  await act(async () => {
    await Promise.resolve();
  });
}

async function click(element: Element | null | undefined) {
  await act(async () => {
    (element as HTMLElement | null)?.click();
    await Promise.resolve();
  });
}

function buttonByText(text: string, withinDialog = false) {
  return Array.from(document.body.querySelectorAll("button")).find((button) => {
    if (button.textContent?.trim() !== text) return false;
    return withinDialog ? Boolean(button.closest('[role="dialog"]')) : true;
  });
}

beforeEach(() => {
  mocks.list.mockReset();
  mocks.create.mockReset();
  mocks.update.mockReset();
  mocks.remove.mockReset();
  mocks.list.mockResolvedValue([ROW]);
  mocks.update.mockResolvedValue(ROW);
  mocks.remove.mockResolvedValue(undefined);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  document.body.innerHTML = "";
});

test("列表渲染提供方与「已配置」，且不回显密钥", async () => {
  mocks.list.mockResolvedValue([{ ...ROW, clientSecret: "super-secret-value" }]);
  await renderPage();

  expect(document.body.textContent).toContain("企业 SSO");
  expect(document.body.textContent).toContain("已配置");
  expect(document.body.textContent).not.toContain("super-secret-value");
});

test("编辑时密钥输入框留空，提交请求体不携带原密钥", async () => {
  await renderPage();
  await click(document.body.querySelector('[aria-label="编辑 corp-sso"]'));

  const secretInput = document.body.querySelector<HTMLInputElement>('input[type="password"]');
  expect(secretInput?.value).toBe("");

  await click(buttonByText("保存", true));

  await vi.waitFor(() => expect(mocks.update).toHaveBeenCalled());
  const [id, body] = mocks.update.mock.calls[0] as [string, Record<string, unknown>];
  expect(id).toBe("oidp_1");
  expect(body.clientSecret).toBe("");
  expect(JSON.stringify(body)).not.toContain("super-secret-value");
});

test("默认角色只有 user/staff，没有 admin", async () => {
  await renderPage();
  await click(document.body.querySelector('[aria-label="编辑 corp-sso"]'));

  await click(document.body.querySelector('[aria-label="默认角色"]'));
  const options = Array.from(document.body.querySelectorAll('[role="option"]')).map((option) => option.textContent?.trim());
  expect(options).toContain("普通用户");
  expect(options).toContain("员工");
  expect(options).not.toContain("管理员");
});

test("保存返回 409 时直接显示服务端错误信息", async () => {
  mocks.update.mockRejectedValue(new Error("保存后会导致管理员无法通过 SSO 登录。"));
  await renderPage();
  await click(document.body.querySelector('[aria-label="编辑 corp-sso"]'));
  await click(buttonByText("保存", true));

  await vi.waitFor(() => expect(document.body.textContent).toContain("保存后会导致管理员无法通过 SSO 登录。"));
});

test("删除返回 409 时直接显示服务端错误信息", async () => {
  mocks.remove.mockRejectedValue(new Error("该提供方仍有外部身份在使用，不能删除。"));
  await renderPage();
  await click(document.body.querySelector('[aria-label="删除 corp-sso"]'));
  await click(buttonByText("删除", true));

  await vi.waitFor(() => expect(document.body.textContent).toContain("该提供方仍有外部身份在使用，不能删除。"));
});
