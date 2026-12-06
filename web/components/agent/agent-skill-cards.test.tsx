/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

vi.mock("@/lib/auth/auth-client", () => ({ api: vi.fn() }));

import { api } from "@/lib/auth/auth-client";
import { AgentSkillCards, skillIconUrl } from "./agent-skill-cards";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const apiMock = vi.mocked(api);

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
  apiMock.mockReset();
});

function mount() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => { root?.render(<AgentSkillCards onUse={vi.fn()} />); });
  return container;
}

/** 等异步状态落地（包 act，避免 React 警告刷屏）。 */
async function settle() {
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
}

test("G7：后端目录渲染 + 换一批走 cursor", async () => {
  apiMock.mockResolvedValueOnce({
    items: [
      { id: "sk1", name: "角色定妆", description: "生成角色三视图", category: "角色" },
      { id: "sk2", name: "拉片分镜", description: null, iconAssetId: "/brand/a.svg", category: "分析" },
    ],
    nextCursor: "cur_2",
    hasMore: true,
  });
  apiMock.mockResolvedValueOnce({ items: [{ id: "sk3", name: "场景延展", category: "场景" }], nextCursor: null, hasMore: false });
  const el = mount();
  expect(el.querySelector('[data-skill-cards="loading"]')).toBeTruthy();
  await settle();
  expect(el.querySelector('[data-skill-cards="ready"]')).toBeTruthy();
  expect(el.textContent).toContain("角色定妆");
  expect(el.textContent).toContain("生成角色三视图");
  expect(el.textContent).toContain("点击直接使用该 Skill"); // description null 回退
  expect(el.querySelector('img')?.getAttribute("src")).toBe("/brand/a.svg");
  // 换一批 → cursor 带上第二页
  act(() => { el.querySelector<HTMLElement>("[data-skill-shuffle]")!.click(); });
  await settle();
  expect(el.textContent).toContain("场景延展");
  expect(String(apiMock.mock.calls[1][0])).toContain("cursor=cur_2");
});

test("G7：空目录 → 引导文案而非白屏", async () => {
  apiMock.mockResolvedValueOnce({ items: [], nextCursor: null, hasMore: false });
  const el = mount();
  await settle();
  expect(el.querySelector('[data-skill-cards="empty"]')).toBeTruthy();
  expect(el.textContent).toContain("暂无可用 Skill");
});

test("G7：拉取失败 → 错误态 + 重试恢复", async () => {
  apiMock.mockRejectedValueOnce(new Error("network"));
  const el = mount();
  await settle();
  const errorBox = el.querySelector('[data-skill-cards="error"]');
  expect(errorBox).toBeTruthy();
  expect(errorBox?.getAttribute("role")).toBe("alert");
  apiMock.mockResolvedValueOnce({ items: [{ id: "sk9", name: "重试成功", category: "x" }], nextCursor: null, hasMore: false });
  act(() => { el.querySelector<HTMLElement>("[data-skill-retry]")!.click(); });
  await settle();
  expect(el.textContent).toContain("重试成功");
  expect(apiMock).toHaveBeenCalledTimes(2);
});

test("skillIconUrl：直链透传 / 站内路径透传 / 裸资产 id 走 portal 投递端点", () => {
  expect(skillIconUrl("https://cdn/x.png")).toBe("https://cdn/x.png");
  expect(skillIconUrl("/brand/a.svg")).toBe("/brand/a.svg");
  expect(skillIconUrl("ast_123")).toBe("/api/backend/api/v1/portal/assets/ast_123");
  expect(skillIconUrl(null)).toBeNull();
});
