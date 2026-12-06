/** @vitest-environment jsdom */

/**
 * Y3-PR3 / G6 项目设置「Agent 记忆」区块回归：
 * 列表渲染、类别筛选与搜索传参、单条删除、清空二次确认、开关渲染与 owner 限制。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import type { ProjectMemoryItem, ProjectMemoryKind } from "@/lib/zhiying/project-memory-api";
import type { ProjectRole } from "@/lib/zhiying/project-members-api";

const loadMemoriesMock = vi.fn<(projectId: string, filters?: { kind?: ProjectMemoryKind | null; query?: string }) => Promise<{ projectId: string; items: ProjectMemoryItem[] }>>();
const deleteMemoryMock = vi.fn<(projectId: string, memoryId: string) => Promise<void>>();
const clearMemoriesMock = vi.fn<(projectId: string) => Promise<number>>();
const loadEnabledMock = vi.fn<(projectId: string) => Promise<boolean>>();
const updateEnabledMock = vi.fn<(projectId: string, enabled: boolean) => Promise<boolean>>();
const roleMock = vi.fn<() => ProjectRole | null>();

vi.mock("@/lib/zhiying/project-memory-api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/zhiying/project-memory-api")>("@/lib/zhiying/project-memory-api");
  return {
    ...actual,
    loadProjectMemories: (projectId: string, filters?: { kind?: ProjectMemoryKind | null; query?: string }) =>
      loadMemoriesMock(projectId, filters),
    deleteProjectMemory: (projectId: string, memoryId: string) => deleteMemoryMock(projectId, memoryId),
    clearProjectMemories: (projectId: string) => clearMemoriesMock(projectId),
    loadProjectMemoryEnabled: (projectId: string) => loadEnabledMock(projectId),
    updateProjectMemoryEnabled: (projectId: string, enabled: boolean) => updateEnabledMock(projectId, enabled),
  };
});
vi.mock("@/components/create/hooks/use-collab-role", () => ({
  useCollabRole: () => ({ role: roleMock(), reload: () => undefined }),
}));

const { AgentMemorySection } = await import("./agent-memory-section");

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

const memory = (id: string, text: string, kind: ProjectMemoryKind = "character"): ProjectMemoryItem => ({
  id, kind, text, confidence: 0.9, sourceSessionId: "ses_1",
  createdAt: "2026-11-10T09:12:00Z", updatedAt: "2026-11-10T09:12:00Z", score: null,
});

beforeEach(() => {
  loadMemoriesMock.mockReset().mockResolvedValue({ projectId: "prj_1", items: [memory("mem_1", "林澈：雨夜侦探")] });
  deleteMemoryMock.mockReset().mockResolvedValue(undefined);
  clearMemoriesMock.mockReset().mockResolvedValue(1);
  loadEnabledMock.mockReset().mockResolvedValue(true);
  updateEnabledMock.mockReset().mockResolvedValue(false);
  roleMock.mockReset().mockReturnValue("owner");
});

const byLabel = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
const byAttr = (attr: string) => document.querySelector(`[${attr}]`) as HTMLElement | null;
const text = () => document.body.textContent ?? "";
const flush = async () => { await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); }); };

async function mount() {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<AgentMemorySection projectId="prj_1" />));
  hosts.push({ host, root });
  await flush();
}

async function openDialog() {
  await mount();
  await act(async () => { byAttr("data-agent-memory-entry")!.click(); });
  await flush();
}

test("打开区块加载开关与记忆列表", async () => {
  await openDialog();

  assert.equal(loadEnabledMock.mock.calls.length, 1);
  assert.equal(loadMemoriesMock.mock.calls.length, 1);
  assert.ok(document.querySelector("[data-agent-memory-list]"), "应渲染记忆列表");
  assert.equal(byAttr("data-agent-memory-notice")?.getAttribute("role"), "status");
  assert.match(byLabel("记忆类别")?.className ?? "", /\bborder-line\b/);
  assert.match(byLabel("搜索记忆")?.className ?? "", /\bborder-line\b/);
  assert.match(text(), /林澈：雨夜侦探/);
  assert.match(text(), /角色/);
});

test("没有记忆时显示空态", async () => {
  loadMemoriesMock.mockResolvedValue({ projectId: "prj_1", items: [] });
  await openDialog();

  assert.match(text(), /本项目还没有沉淀记忆/);
  assert.equal(document.querySelector("[data-agent-memory-list]"), null);
});

test("类别筛选与搜索按参数重新拉取", async () => {
  await openDialog();
  const select = byLabel("记忆类别") as HTMLSelectElement;
  await act(async () => {
    select.value = "style";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await flush();
  assert.equal(loadMemoriesMock.mock.calls.at(-1)![1]!.kind, "style");

  const input = byLabel("搜索记忆") as HTMLInputElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input, "蓝紫霓虹");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () => { byLabel("搜索")!.click(); });
  await flush();
  assert.equal(loadMemoriesMock.mock.calls.at(-1)![1]!.query, "蓝紫霓虹");
});

test("删除单条记忆调用接口并把该条从列表移除", async () => {
  loadMemoriesMock.mockResolvedValue({
    projectId: "prj_1",
    items: [memory("mem_1", "林澈：雨夜侦探"), memory("mem_2", "冷色高反差", "style")],
  });
  await openDialog();

  await act(async () => { byLabel("删除记忆 林澈：雨夜侦探")!.click(); });
  await flush();

  assert.deepEqual(deleteMemoryMock.mock.calls[0], ["prj_1", "mem_1"]);
  assert.doesNotMatch(text(), /林澈：雨夜侦探/);
  assert.match(text(), /冷色高反差/);
});

test("清空需要二次确认，确认后才调用接口", async () => {
  await openDialog();

  await act(async () => { byAttr("data-agent-memory-clear")!.click(); });
  assert.equal(clearMemoriesMock.mock.calls.length, 0, "第一次点击只进入确认态");
  assert.ok(byAttr("data-agent-memory-clear-confirm"), "应出现确认按钮");

  await act(async () => { byAttr("data-agent-memory-clear-confirm")!.click(); });
  await flush();
  assert.equal(clearMemoriesMock.mock.calls.length, 1);
  assert.match(text(), /已清空本项目的 1 条记忆/);
});

test("viewer 看不到删除与清空，也不能改开关", async () => {
  roleMock.mockReturnValue("viewer");
  await openDialog();

  assert.equal(byLabel("删除记忆 林澈：雨夜侦探"), null);
  assert.equal(byAttr("data-agent-memory-clear"), null);
  assert.match(text(), /只有项目所有者可以修改开关和清空记忆/);

  await act(async () => { byLabel("开启项目记忆")!.click(); });
  await flush();
  assert.equal(updateEnabledMock.mock.calls.length, 0, "非 owner 不得改开关");
});

test("owner 切换开关写入后端结果", async () => {
  await openDialog();

  const toggle = byLabel("开启项目记忆") as HTMLButtonElement;
  await act(async () => { toggle.click(); });
  await flush();

  assert.deepEqual(updateEnabledMock.mock.calls[0], ["prj_1", false]);
  assert.match(text(), /已关闭项目记忆/);
});
