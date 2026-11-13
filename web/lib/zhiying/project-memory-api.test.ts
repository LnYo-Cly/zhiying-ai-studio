/**
 * Y3-PR3 / G6 项目记忆 API 契约：路径与查询参数、响应校验、删除/清空/开关的动词。
 */

import assert from "node:assert/strict";
import { afterEach, beforeEach, test, vi } from "vitest";

type Call = { url: string; init?: { method?: string; body?: unknown } };

const calls: Call[] = [];
const restMock = vi.fn(async (url: string, init?: { method?: string; body?: unknown }) => {
  calls.push({ url, init });
  return responses.shift();
});
const responses: unknown[] = [];

vi.mock("@/lib/auth/auth-client", () => ({
  api: (url: string, init?: { method?: string; body?: unknown }) => restMock(url, init),
}));

const {
  PROJECT_MEMORY_LIST_SCHEMA,
  clearProjectMemories,
  deleteProjectMemory,
  loadProjectMemories,
  loadProjectMemoryEnabled,
  updateProjectMemoryEnabled,
} = await import("./project-memory-api");

const item = (id: string, text: string) => ({
  id, kind: "character", text, confidence: 0.9, sourceSessionId: "ses_1",
  createdAt: "2026-11-10T09:12:00Z", updatedAt: "2026-11-10T09:12:00Z", score: 0.71,
});

beforeEach(() => {
  calls.length = 0;
  responses.length = 0;
  restMock.mockClear();
});

afterEach(() => { vi.restoreAllMocks(); });

test("loadProjectMemories 带 kind 与 q 且项目 id 被 URL 编码", async () => {
  responses.push({ schemaVersion: PROJECT_MEMORY_LIST_SCHEMA, projectId: "prj 1", items: [item("mem_1", "林澈")] });

  const list = await loadProjectMemories("prj 1", { kind: "character", query: " 林澈 " });

  assert.equal(calls[0]!.url, "/api/v1/projects/prj%201/agent-memories?kind=character&q=%E6%9E%97%E6%BE%88");
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0]!.text, "林澈");
  assert.equal(list.items[0]!.score, 0.71);
});

test("loadProjectMemories 没有筛选时不拼查询串", async () => {
  responses.push({ schemaVersion: PROJECT_MEMORY_LIST_SCHEMA, projectId: "p", items: [] });

  await loadProjectMemories("p", { query: "   " });

  assert.equal(calls[0]!.url, "/api/v1/projects/p/agent-memories");
});

test("列表响应 schema 不对要报错而不是静默空列表", async () => {
  responses.push({ schemaVersion: "other", items: [] });

  await assert.rejects(() => loadProjectMemories("p"), /记忆列表响应格式不正确/);
});

test("deleteProjectMemory 走 DELETE 且 memoryId 被 URL 编码", async () => {
  responses.push(undefined);

  await deleteProjectMemory("p", "mem 1");

  assert.equal(calls[0]!.url, "/api/v1/projects/p/agent-memories/mem%201");
  assert.equal(calls[0]!.init?.method, "DELETE");
});

test("clearProjectMemories 返回后端报告的行数", async () => {
  responses.push(3);

  assert.equal(await clearProjectMemories("p"), 3);
  assert.equal(calls[0]!.init?.method, "DELETE");
  assert.equal(calls[0]!.url, "/api/v1/projects/p/agent-memories");
});

test("开关读走 GET、写走 PUT 且带 enabled", async () => {
  responses.push({ projectId: "p", enabled: true }, { projectId: "p", enabled: false });

  assert.equal(await loadProjectMemoryEnabled("p"), true);
  assert.equal(await updateProjectMemoryEnabled("p", false), false);
  assert.equal(calls[1]!.init?.method, "PUT");
  assert.deepEqual(calls[1]!.init?.body, { enabled: false });
});

test("开关响应缺 enabled 报错", async () => {
  responses.push({ projectId: "p" });

  await assert.rejects(() => loadProjectMemoryEnabled("p"), /记忆开关响应格式不正确/);
});
