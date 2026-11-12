/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { WorkspaceProjectShelf } from "./workspace-project-shelf";
import type { RecentProject } from "./portal-api";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  container = null;
  root = null;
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
  expect(cards[1].textContent).toContain("打开项目");
});

test("封面加载失败回退到无图样式", () => {
  const host = render([
    project({ coverUrl: "/api/v1/projects/prj_1/assets/ast_1/files/asf_1/content?expires=1&signature=s" }),
  ]);
  const card = host.querySelector<HTMLElement>("li > button")!;
  expect(card.querySelector("img")).not.toBeNull();

  act(() => { card.querySelector("img")!.dispatchEvent(new Event("error", { bubbles: false })); });

  expect(card.querySelector("img")).toBeNull();
  expect(card.textContent).toContain("打开项目");
});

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
