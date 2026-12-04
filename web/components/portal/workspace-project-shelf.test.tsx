/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceProjectShelf } from "./workspace-project-shelf";
import type { RecentProject } from "./portal-api";

const mocks = vi.hoisted(() => ({ fetchRecentProjects: vi.fn() }));
vi.mock("./portal-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./portal-api")>()),
  fetchRecentProjects: mocks.fetchRecentProjects,
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
  mocks.fetchRecentProjects.mockReset();
  vi.restoreAllMocks();
});

function project(overrides: Partial<RecentProject> = {}): RecentProject {
  return {
    id: "prj_1",
    name: "我的项目",
    updatedAt: "2026-11-12T10:00:00.000Z",
    status: "active",
    ...overrides,
  };
}

function render(projects: RecentProject[]) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(
    <WorkspaceProjectShelf authenticated state="ready" projects={projects} onOpenProject={vi.fn()} onCreateCanvas={vi.fn()} />,
  ));
  return container;
}

test("有封面时显示 lazy 缩略图，无封面时保持现有无图样式", () => {
  const host = render([
    project({ id: "prj_cover", coverUrl: "/api/v1/projects/prj_cover/assets/ast_1/files/asf_1/content?expires=1&signature=s" }),
    project({ id: "prj_empty" }),
  ]);

  const cards = Array.from(host.querySelectorAll<HTMLElement>("li > button"));
  expect(cards).toHaveLength(2);

  const image = cards[0].querySelector("img");
  expect(image).not.toBeNull();
  expect(image?.getAttribute("loading")).toBe("lazy");
  expect(image?.getAttribute("src")).toContain("/api/backend/api/v1/projects/prj_cover/assets/ast_1/files/asf_1/content");
  expect(image?.getAttribute("alt")).toBe("我的项目");
  expect(cards[1].querySelector("img")).toBeNull();
  expect(cards[1].textContent).toContain("继续创作");
});

test("封面加载失败回退到无图样式", () => {
  const host = render([
    project({ coverUrl: "/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=1&signature=s" }),
  ]);
  const card = host.querySelector<HTMLElement>("li > button")!;
  expect(card.querySelector("img")).not.toBeNull();

  act(() => { card.querySelector("img")!.dispatchEvent(new Event("error", { bubbles: false })); });

  expect(card.querySelector("img")).toBeNull();
  expect(card.textContent).toContain("继续创作");
});

test("项目不超过首屏数量时不出现「查看更多」", () => {
  const host = render([project({ id: "prj_1" }), project({ id: "prj_2" }), project({ id: "prj_3" })]);

  expect(findMoreButton(host)).toBeUndefined();
  expect(host.querySelectorAll("li > button")).toHaveLength(3);
  expect(mocks.fetchRecentProjects).not.toHaveBeenCalled();
});

test("项目超过首屏数量出现「查看更多」，点击后显示更多项目", async () => {
  const firstPage = Array.from({ length: 8 }, (_, index) => project({ id: `prj_${index + 1}`, name: `项目${index + 1}` }));
  const all = [
    ...firstPage,
    project({ id: "prj_9", name: "更早的项目九" }),
    project({ id: "prj_10", name: "更早的项目十" }),
    project({ id: "prj_11", name: "更早的项目十一" }),
  ];
  mocks.fetchRecentProjects.mockResolvedValue(all);
  const host = render(firstPage);

  const more = findMoreButton(host);
  expect(more).toBeDefined();
  expect(host.querySelectorAll("li > button")).toHaveLength(8);
  expect(host.textContent).not.toContain("更早的项目九");

  await act(async () => {
    more!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });

  expect(mocks.fetchRecentProjects).toHaveBeenCalledWith(50);
  expect(host.querySelectorAll("li > button")).toHaveLength(11);
  expect(host.textContent).toContain("更早的项目九");
  expect(host.textContent).toContain("更早的项目十一");
  expect(findMoreButton(host)).toBeUndefined();
});

test("「查看更多」请求失败时保留首屏项目并允许重试", async () => {
  const firstPage = Array.from({ length: 8 }, (_, index) => project({ id: `prj_${index + 1}` }));
  mocks.fetchRecentProjects.mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce([
    ...firstPage,
    project({ id: "prj_9", name: "更早的项目九" }),
  ]);
  const host = render(firstPage);

  await act(async () => {
    findMoreButton(host)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
  expect(host.textContent).toContain("加载更多项目失败");
  expect(host.querySelectorAll("li > button")).toHaveLength(8);

  await act(async () => {
    findMoreButton(host)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    await Promise.resolve();
  });
  expect(host.querySelectorAll("li > button")).toHaveLength(9);
});

function findMoreButton(host: HTMLElement) {
  return Array.from(host.querySelectorAll("button")).find((item) => item.textContent?.includes("查看更多"));
}

test("点击卡片仍走 onOpenProject，封面 img 不吞掉点击", () => {
  const onOpenProject = vi.fn();
  const value = project({ coverUrl: "/api/v1/x" });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(
    <WorkspaceProjectShelf authenticated state="ready" projects={[value]} onOpenProject={onOpenProject} onCreateCanvas={vi.fn()} />,
  ));

  const card = container.querySelector<HTMLElement>("li > button")!;
  act(() => card.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(onOpenProject).toHaveBeenCalledWith(value);
});

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value")?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

test("项目数 >= 2 时显示本地搜索与排序切换，支持按名称过滤与排序", () => {
  const host = render([
    project({ id: "prj_old", name: "Alpha 预告片", updatedAt: "2026-12-01T08:00:00.000Z" }),
    project({ id: "prj_new", name: "Zeta 雨夜分镜", updatedAt: "2026-12-04T07:00:00.000Z" }),
  ]);

  // 默认按最近更新降序排列
  const initialTitles = Array.from(host.querySelectorAll("li > button")).map((card) => card.textContent ?? "");
  expect(initialTitles[0]).toContain("Zeta 雨夜分镜");
  expect(initialTitles[1]).toContain("Alpha 预告片");

  // 切换到「名称」排序
  const nameSort = Array.from(host.querySelectorAll<HTMLButtonElement>('[aria-label="项目排序"] button')).find((btn) => btn.textContent?.includes("名称"));
  expect(nameSort).toBeTruthy();
  act(() => nameSort!.click());
  const byNameTitles = Array.from(host.querySelectorAll("li > button")).map((card) => card.textContent ?? "");
  expect(byNameTitles[0]).toContain("Alpha 预告片");
  expect(byNameTitles[1]).toContain("Zeta 雨夜分镜");

  // 本地搜索过滤
  const search = host.querySelector<HTMLInputElement>('input[aria-label="搜索最近项目"]')!;
  expect(search).not.toBeNull();
  act(() => setNativeInputValue(search, "雨夜"));
  expect(host.querySelectorAll("li > button")).toHaveLength(1);
  expect(host.textContent).toContain("Zeta 雨夜分镜");

  // 无匹配时显示清空筛选
  act(() => setNativeInputValue(search, "不存在的关键词"));
  expect(host.querySelectorAll("li > button")).toHaveLength(0);
  expect(host.textContent).toContain("没有匹配");

  const clear = Array.from(host.querySelectorAll("button")).find((btn) => btn.textContent?.includes("清空搜索条件"));
  act(() => clear!.click());
  expect(host.querySelectorAll("li > button")).toHaveLength(2);
});

test("仅有 1 个项目时隐藏搜索与排序工具栏；空态展示「新建画布」CTA", () => {
  const host = render([project({ id: "prj_only", name: "唯一画布" })]);
  expect(host.querySelector('input[aria-label="搜索最近项目"]')).toBeNull();
  expect(host.querySelector('[aria-label="项目排序"]')).toBeNull();

  act(() => root?.unmount());
  const onCreateCanvas = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(
    <WorkspaceProjectShelf authenticated state="empty" projects={[]} onOpenProject={vi.fn()} onCreateCanvas={onCreateCanvas} />,
  ));

  const createBtn = Array.from(container.querySelectorAll("button")).find((btn) => btn.textContent?.includes("新建画布"));
  expect(createBtn).toBeTruthy();
  act(() => createBtn!.click());
  expect(onCreateCanvas).toHaveBeenCalledTimes(1);
});
