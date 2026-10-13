/** @vitest-environment jsdom */

/**
 * 协作成员菜单（CanvasMemberMenu）回归。此前函数覆盖 10%。
 *
 * 覆盖：加载成员与角色回传、owner 与只读两种视图差异、邀请门槛与角色切换、
 * 移除成员、开启/关闭分享的文案，以及加载失败时的降级。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import type { ProjectMember, ProjectRole } from "@/lib/zhiying/project-members-api";

const loadMock = vi.fn<() => Promise<{ members: ProjectMember[] }>>();
const addMock = vi.fn<() => Promise<void>>();
const removeMock = vi.fn<() => Promise<void>>();
const updateRoleMock = vi.fn<() => Promise<void>>();
const enableShareMock = vi.fn<() => Promise<string>>();
const disableShareMock = vi.fn<() => Promise<void>>();

vi.mock("@/lib/zhiying/project-members-api", () => ({
  loadProjectMembers: () => loadMock(),
  addProjectMember: () => addMock(),
  removeProjectMember: () => removeMock(),
  updateProjectMemberRole: () => updateRoleMock(),
  roleOfUser: (list: { members: ProjectMember[] }, userId?: string) =>
    list.members.find((member) => member.userId === userId)?.role ?? null,
}));
vi.mock("@/lib/zhiying/project-share-api", () => ({
  enableProjectShare: () => enableShareMock(),
  disableProjectShare: () => disableShareMock(),
}));
vi.mock("@/components/auth/require-auth", () => ({
  useOptionalAuthUser: () => ({ userId: "usr_me", email: "me@example.test" }),
}));

const { CanvasMemberMenu } = await import("./canvas-member-menu");

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
  document.body.innerHTML = "";
});

const member = (userId: string, role: ProjectRole, email = `${userId}@example.test`): ProjectMember =>
  ({ userId, role, email, displayName: userId } as ProjectMember);

beforeEach(() => {
  loadMock.mockReset().mockResolvedValue({ members: [member("usr_me", "owner"), member("usr_b", "editor")] });
  addMock.mockReset().mockResolvedValue(undefined);
  removeMock.mockReset().mockResolvedValue(undefined);
  updateRoleMock.mockReset().mockResolvedValue(undefined);
  enableShareMock.mockReset().mockResolvedValue("tok_123");
  disableShareMock.mockReset().mockResolvedValue(undefined);
  Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});

const byLabel = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
const text = () => document.body.textContent ?? "";

async function openMenu(projectId = "prj_1") {
  const onRoleResolved = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<CanvasMemberMenu projectId={projectId} onRoleResolved={onRoleResolved} />));
  hosts.push({ host, root });
  await act(async () => { byLabel("项目成员")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  return { host, onRoleResolved };
}

test("打开菜单加载成员并回传我的角色", async () => {
  const { onRoleResolved } = await openMenu();
  assert.equal(loadMock.mock.calls.length, 1);
  assert.ok(document.querySelector("[data-member-list]"), "应渲染成员列表");
  assert.match(text(), /项目成员（所有者）/);
  assert.match(text(), /usr_b@example\.test/);
  assert.equal(onRoleResolved.mock.calls.at(-1)![0], "owner");
});

test("owner 视图提供角色切换与移除；只读成员无管理动作", async () => {
  await openMenu();
  assert.ok(byLabel("移除 usr_b@example.test"), "owner 应能移除成员");
  assert.match(text(), /可编辑|只读/);
});

test("非 owner 只见只读角色文字，无移除按钮", async () => {
  loadMock.mockResolvedValue({ members: [member("usr_owner", "owner"), member("usr_me", "viewer")] });
  await openMenu();
  assert.match(text(), /项目成员（只读）/);
  assert.equal(byLabel("移除 usr_owner@example.test"), null, "只读成员不应有移除入口");
});

test("加载失败时角色回传 null 且不渲染列表", async () => {
  loadMock.mockRejectedValue(new Error("boom"));
  const { onRoleResolved } = await openMenu();
  assert.equal(onRoleResolved.mock.calls.at(-1)![0], null);
  assert.equal(document.querySelector("[data-member-list]"), null);
});

test("邀请：邮箱为空时提交禁用，填写后提交并清空输入", async () => {
  await openMenu();
  const submit = document.querySelector("[data-member-invite-submit]") as HTMLButtonElement;
  assert.equal(submit.disabled, true, "空邮箱不得提交");
  const input = byLabel("邀请成员邮箱") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, "newbie@example.test");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal((document.querySelector("[data-member-invite-submit]") as HTMLButtonElement).disabled, false);
  await act(async () => { (document.querySelector("[data-member-invite-submit]") as HTMLButtonElement).click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(addMock.mock.calls.length, 1);
  assert.match(text(), /已添加 newbie@example\.test/);
  assert.equal((byLabel("邀请成员邮箱") as HTMLInputElement).value, "", "提交后应清空输入");
});

test("邀请角色按钮在可编辑/只读间切换", async () => {
  await openMenu();
  const toggle = byLabel("邀请角色") as HTMLButtonElement;
  const before = toggle.textContent;
  act(() => { toggle.click(); });
  assert.notEqual((byLabel("邀请角色") as HTMLButtonElement).textContent, before, "点击应切换角色");
});

test("移除成员调用接口并刷新列表", async () => {
  await openMenu();
  await act(async () => { byLabel("移除 usr_b@example.test")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(removeMock.mock.calls.length, 1);
  assert.equal(loadMock.mock.calls.length, 2, "移除后应重新加载");
});

test("开启分享写入提示，关闭分享也有对应文案", async () => {
  await openMenu();
  await act(async () => { (document.querySelector("[data-share-enable]") as HTMLButtonElement).click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(enableShareMock.mock.calls.length, 1);
  assert.match(text(), /分享链接已复制/);

  await act(async () => { (document.querySelector("[data-share-disable]") as HTMLButtonElement).click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  assert.equal(disableShareMock.mock.calls.length, 1);
  assert.match(text(), /已关闭分享/);
});
