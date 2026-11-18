/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { ProjectActivityPanel } from "./project-activity-panel";

const apiMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth/auth-client", () => ({ api: apiMock }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  apiMock.mockReset();
});

const activities = [
  {
    id: "act_gen",
    category: "generation",
    kind: "image.generate",
    actorId: "u_lin",
    actorName: "林澈",
    summary: "生成了 3 张分镜图",
    detail: "第 12 镜 · 雨夜天台",
    nodeId: "node_a",
    occurredAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  },
  {
    id: "act_canvas",
    category: "canvas",
    kind: "node.restore",
    actorId: "u_shen",
    actorName: "沈墨",
    summary: "把快照节点回画布",
    detail: null,
    nodeId: "node_b",
    occurredAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
  },
  {
    id: "act_comment",
    category: "comment",
    kind: "comment.create",
    actorId: "u_qi",
    actorName: "祁岸",
    summary: "在分镜上留了评论",
    detail: "这里的转场再慢一点",
    nodeId: null,
    occurredAt: "2026-11-18T09:00:00.000Z",
  },
];

test("渲染三类活动的操作者、摘要、详情摘录与相对时间", async () => {
  stubApi({ projectId: "prj_1", items: activities });
  await mountPanel("prj_1");

  expect(document.querySelector("[data-project-activity]")).toBeTruthy();
  const items = document.querySelectorAll("[data-activity-item]");
  expect(items).toHaveLength(3);

  const text = document.body.textContent ?? "";
  for (const name of ["林澈", "沈墨", "祁岸"]) expect(text).toContain(name);
  for (const summary of ["生成了 3 张分镜图", "把快照节点回画布", "在分镜上留了评论"]) {
    expect(text).toContain(summary);
  }
  expect(text).toContain("第 12 镜 · 雨夜天台");
  expect(text).toContain("这里的转场再慢一点");
  expect(text).toContain("5 分钟前");
  expect(text).toContain("2 小时前");
  // 只有「全部」页签按下。
  expect(pressedFilters()).toEqual(["all"]);
});

test("分类筛选切到「生成」后只剩 generation 项", async () => {
  stubApi({ projectId: "prj_1", items: activities });
  await mountPanel("prj_1");

  const generationFilter = document.querySelector<HTMLButtonElement>("[data-activity-filter='generation']");
  expect(generationFilter).toBeTruthy();
  await act(async () => {
    generationFilter?.click();
    await flush();
  });

  const items = document.querySelectorAll("[data-activity-item]");
  expect(items).toHaveLength(1);
  expect(items[0]?.textContent).toContain("生成了 3 张分镜图");
  expect(items[0]?.textContent).not.toContain("把快照节点回画布");
  expect(pressedFilters()).toEqual(["generation"]);
});

test("空态文案", async () => {
  stubApi({ projectId: "prj_1", items: [] });
  await mountPanel("prj_1");

  expect(document.querySelectorAll("[data-activity-item]")).toHaveLength(0);
  expect(document.body.textContent).toContain("暂无项目动态");
});

function stubApi(payload: unknown) {
  apiMock.mockResolvedValue(payload);
}

async function mountPanel(projectId: string) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root?.render(<ProjectActivityPanel projectId={projectId} />);
    await flush();
  });
  await wait(30);
}

function pressedFilters() {
  return Array.from(document.querySelectorAll("[data-activity-filter][aria-pressed='true']")).map(
    (element) => element.getAttribute("data-activity-filter"),
  );
}

async function wait(milliseconds: number) {
  await act(async () => {
    await new Promise((resolve) => window.setTimeout(resolve, milliseconds));
    await flush();
  });
}

async function flush() {
  await Promise.resolve();
  await Promise.resolve();
}
