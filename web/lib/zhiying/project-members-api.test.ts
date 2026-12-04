/**
 * 项目成员 / 分享 API 契约回归。
 *
 * 这两个模块此前函数覆盖 12.5% 与 0%，而且在成员菜单测试里被我 mock 掉了——
 * 真实请求形状与响应解析因此没有任何验证。这里补上：路径与 HTTP 方法、
 * 请求体、畸形响应的显式报错、以及角色回落的兜底规则。
 */

import assert from "node:assert/strict";
import { beforeEach, test, vi } from "vitest";

const apiMock = vi.fn<(path: string, init?: { method?: string; body?: unknown }) => Promise<unknown>>();
vi.mock("@/lib/auth/auth-client", () => ({
  api: (path: string, init?: { method?: string; body?: unknown }) => apiMock(path, init),
}));

const {
  addProjectMember,
  agentApprovalRestricted,
  DEFAULT_PROJECT_ACTION_POLICY,
  loadProjectMembers,
  removeProjectMember,
  roleOfUser,
  updateProjectActionPolicy,
  updateProjectMemberRole,
  videoGenerationRestricted,
} = await import("./project-members-api");
const { disableProjectShare, enableProjectShare, redeemProjectShare } = await import("./project-share-api");

beforeEach(() => { apiMock.mockReset(); });

const memberPayload = { userId: "usr_a", email: "a@example.test", displayName: "甲", role: "editor", createdAt: "2026-01-01T00:00:00Z" };

// ---------- 成员列表 ----------

test("loadProjectMembers 走 GET 且项目 id 被 URL 编码", async () => {
  apiMock.mockResolvedValue({ projectId: "prj 1", members: [memberPayload] });
  const list = await loadProjectMembers("prj 1");
  assert.deepEqual(apiMock.mock.calls[0], ["/api/v1/projects/prj%201/members", undefined]);
  assert.equal(list.projectId, "prj 1");
  assert.equal(list.members.length, 1);
  assert.equal(list.members[0]!.role, "editor");
});

test("成员列表响应畸形时显式报错，不静默返回空列表", async () => {
  apiMock.mockResolvedValue({ members: [] });
  await assert.rejects(() => loadProjectMembers("p"), /成员列表响应格式不正确/);
  apiMock.mockResolvedValue({ projectId: "p", members: "nope" });
  await assert.rejects(() => loadProjectMembers("p"), /成员列表响应格式不正确/);
});

test("成员条目缺 userId 或 role 时报错", async () => {
  apiMock.mockResolvedValue({ projectId: "p", members: [{ role: "editor" }] });
  await assert.rejects(() => loadProjectMembers("p"), /成员响应格式不正确/);
  apiMock.mockResolvedValue({ projectId: "p", members: [{ userId: "u" }] });
  await assert.rejects(() => loadProjectMembers("p"), /成员响应格式不正确/);
});

test("成员条目可选字段缺失时补空串，未知角色回落 editor", async () => {
  apiMock.mockResolvedValue({ projectId: "p", members: [{ userId: "u", role: "超级管理员" }] });
  const list = await loadProjectMembers("p");
  assert.deepEqual(list.members[0], { userId: "u", email: "", displayName: "", role: "editor", createdAt: "" });
});

// ---------- 增改删 ----------

test("addProjectMember 用 POST 提交邮箱与角色", async () => {
  apiMock.mockResolvedValue(memberPayload);
  await addProjectMember("p", "b@example.test", "viewer");
  const [path, init] = apiMock.mock.calls[0]!;
  assert.equal(path, "/api/v1/projects/p/members");
  assert.equal(init?.method, "POST");
  assert.deepEqual(init?.body, { email: "b@example.test", role: "viewer" });
});

test("updateProjectMemberRole 用 PATCH 且路径含编码后的 userId", async () => {
  apiMock.mockResolvedValue({ ...memberPayload, role: "viewer" });
  const updated = await updateProjectMemberRole("p", "usr a", "viewer");
  const [path, init] = apiMock.mock.calls[0]!;
  assert.equal(path, "/api/v1/projects/p/members/usr%20a");
  assert.equal(init?.method, "PATCH");
  assert.deepEqual(init?.body, { role: "viewer" });
  assert.equal(updated.role, "viewer");
});

test("removeProjectMember 用 DELETE", async () => {
  apiMock.mockResolvedValue(undefined);
  await removeProjectMember("p", "usr_a");
  assert.deepEqual(apiMock.mock.calls[0], ["/api/v1/projects/p/members/usr_a", { method: "DELETE" }]);
});

// ---------- roleOfUser ----------

test("roleOfUser 在缺列表或缺 userId 时返回 null", () => {
  assert.equal(roleOfUser(null, "usr_a"), null);
  assert.equal(roleOfUser({ projectId: "p", members: [], policy: DEFAULT_PROJECT_ACTION_POLICY }, undefined), null);
});

test("roleOfUser 找不到成员返回 null，找到返回其角色", () => {
  const list = {
    projectId: "p",
    policy: DEFAULT_PROJECT_ACTION_POLICY,
    members: [{ ...memberPayload, userId: "usr_a", role: "owner" as const }],
  };
  assert.equal(roleOfUser(list, "usr_a"), "owner");
  assert.equal(roleOfUser(list, "usr_missing"), null);
});

// ---------- C3：项目动作策略 ----------

test("成员列表缺失 policy 时按放行解析（存量响应兼容）", async () => {
  apiMock.mockResolvedValue({ projectId: "p", members: [memberPayload] });
  const list = await loadProjectMembers("p");
  assert.deepEqual(list.policy, { editorCanApproveAgent: true, editorCanGenerateVideo: true });
});

test("成员列表带 policy 时逐字段解析，非布尔字段回落放行", async () => {
  apiMock.mockResolvedValue({
    projectId: "p",
    members: [memberPayload],
    policy: { editorCanApproveAgent: false, editorCanGenerateVideo: "no" },
  });
  const list = await loadProjectMembers("p");
  assert.deepEqual(list.policy, { editorCanApproveAgent: false, editorCanGenerateVideo: true });
});

test("updateProjectActionPolicy 走 PATCH /members/policy 且原样提交部分字段", async () => {
  apiMock.mockResolvedValue({ editorCanApproveAgent: true, editorCanGenerateVideo: false });
  const next = await updateProjectActionPolicy("prj 1", { editorCanGenerateVideo: false });
  const [path, init] = apiMock.mock.calls[0]!;
  assert.equal(path, "/api/v1/projects/prj%201/members/policy");
  assert.equal(init?.method, "PATCH");
  assert.deepEqual(init?.body, { editorCanGenerateVideo: false });
  assert.deepEqual(next, { editorCanApproveAgent: true, editorCanGenerateVideo: false });
});

test("受限判定只约束 editor：owner/viewer/未知角色不受前端策略阻断", () => {
  const restricted = { editorCanApproveAgent: false, editorCanGenerateVideo: false };
  assert.equal(agentApprovalRestricted("editor", restricted), true);
  assert.equal(videoGenerationRestricted("editor", restricted), true);
  assert.equal(agentApprovalRestricted("owner", restricted), false);
  assert.equal(videoGenerationRestricted("viewer", restricted), false);
  assert.equal(agentApprovalRestricted(null, restricted), false);
  assert.equal(agentApprovalRestricted("editor", DEFAULT_PROJECT_ACTION_POLICY), false);
});

// ---------- 分享 ----------

test("enableProjectShare 用 POST 并返回 token", async () => {
  apiMock.mockResolvedValue({ token: "tok_1" });
  assert.equal(await enableProjectShare("p"), "tok_1");
  assert.deepEqual(apiMock.mock.calls[0], ["/api/v1/projects/p/share", { method: "POST", body: {} }]);
});

test("分享 token 缺失或为空时报错，不返回空串", async () => {
  apiMock.mockResolvedValue({});
  await assert.rejects(() => enableProjectShare("p"), /分享开启失败/);
  apiMock.mockResolvedValue({ token: "" });
  await assert.rejects(() => enableProjectShare("p"), /分享开启失败/);
});

test("disableProjectShare 用 DELETE，redeemProjectShare 用 POST 带 token", async () => {
  apiMock.mockResolvedValue(undefined);
  await disableProjectShare("p");
  assert.deepEqual(apiMock.mock.calls[0], ["/api/v1/projects/p/share", { method: "DELETE" }]);
  await redeemProjectShare("p", "tok_2");
  assert.deepEqual(apiMock.mock.calls[1], ["/api/v1/projects/p/share/redeem", { method: "POST", body: { token: "tok_2" } }]);
});
