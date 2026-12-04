/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PortalPage } from "./portal-page";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  ensureSession: vi.fn(),
  usePortalData: vi.fn(),
  createCanvasProject: vi.fn(),
  openSession: vi.fn(),
}));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/auth/auth-client", () => ({
  api: vi.fn().mockResolvedValue([]),
  ensureSession: mocks.ensureSession,
  logout: vi.fn(),
  getAccessToken: vi.fn(() => ""),
  getStoredUser: vi.fn(() => null),
}));
vi.mock("@/lib/zhiying/project-workspace-api", () => ({ createCanvasProject: mocks.createCanvasProject }));
vi.mock("@/lib/zhiying/studio-agent/client", () => ({ openSession: mocks.openSession }));
vi.mock("./use-portal-data", () => ({ usePortalData: mocks.usePortalData }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

const skill = {
  id: "skill_storyboard_planner",
  name: "分镜规划",
  iconAssetId: "/brand/skills/storyboard.svg",
  description: "把一句灵感拆成可执行的镜头路径",
  category: "编排",
  priceCredits: 0,
  available: true,
};

function summary(skills = [skill]) {
  return {
    schemaVersion: "1" as const,
    auth: { authenticated: false, loginRequired: true },
    banners: [],
    skills,
    categories: [],
    recentProjects: [],
    works: { items: [], nextCursor: undefined, hasMore: false },
    composer: { enabled: true, placeholder: "说说你的创意", maxLength: 500 },
  };
}

function renderPage() {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<PortalPage />));
}

beforeEach(() => {
  mocks.push.mockReset();
  mocks.ensureSession.mockResolvedValue(null);
  mocks.createCanvasProject.mockReset();
  mocks.openSession.mockReset();
  mocks.usePortalData.mockReturnValue({
    summary: summary(),
    summaryState: "ready",
    summaryError: null,
    works: [],
    worksState: "empty",
    filter: { categoryId: "", query: "" },
    reload: vi.fn(),
    refreshWorks: vi.fn(),
    appendWorks: vi.fn(),
  });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("renders database Skill data and allows anonymous Skill selection", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  expect(container?.textContent).toContain("分镜规划");
  act(() => container?.querySelector<HTMLButtonElement>('button[aria-label="使用 Skill 分镜规划"]')?.click());

  expect(container?.querySelector('[data-skill-tag="skill_storyboard_planner"]')?.textContent).toContain("分镜规划");
  expect(container?.querySelector('[role="dialog"][aria-label="登录或注册"]')).toBeNull();
});

test("does not invent Skill pills when the database catalog is empty", async () => {
  mocks.usePortalData.mockReturnValue({
    ...mocks.usePortalData(),
    summary: summary([]),
    summaryState: "empty",
  });
  renderPage();
  await act(async () => { await Promise.resolve(); });

  expect(container?.querySelector('[aria-label="快捷 Skill"]')?.textContent).not.toContain("分镜规划");
  expect(container?.textContent).toContain("全部Skill");
});

function findButton(label: string) {
  return Array.from(document.querySelectorAll("button")).find((item) => item.textContent?.includes(label));
}

function findLoginDialog() {
  return Array.from(document.querySelectorAll('[role="dialog"]')).find((item) => item.textContent?.includes("登录或注册以继续"));
}

test("未登录点击顶栏「登录 / 注册」打开登录对话框", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  act(() => findButton("登录 / 注册")?.click());
  await act(async () => { await Promise.resolve(); });

  const dialog = findLoginDialog();
  expect(dialog).toBeTruthy();
  expect(dialog?.textContent).toContain("邮箱");
  expect(dialog?.textContent).toContain("密码");
  expect(dialog?.querySelector('[role="tab"]')?.textContent).toContain("登录");
});

test("登录对话框内可切到「注册」模式", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });
  act(() => findButton("登录 / 注册")?.click());
  await act(async () => { await Promise.resolve(); });

  const registerTab = Array.from(findLoginDialog()?.querySelectorAll('[role="tab"]') ?? []).find((item) => item.textContent?.trim() === "注册");
  act(() => (registerTab as HTMLElement | undefined)?.click());
  await act(async () => { await Promise.resolve(); });

  const dialog = findLoginDialog();
  expect(dialog?.textContent).toContain("显示名");
  expect(dialog?.textContent).toContain("确认密码");
  expect(dialog?.textContent).toContain("创建账号");
});

test("未登录「新建画布创作」与侧栏「创建画布」均弹出登录引导而不直接跳转", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  act(() => findButton("新建画布创作")?.click());
  await act(async () => { await Promise.resolve(); });
  expect(findLoginDialog()).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();

  act(() => root?.unmount());
  renderPage();
  await act(async () => { await Promise.resolve(); });

  act(() => findButton("创建画布")?.click());
  await act(async () => { await Promise.resolve(); });
  expect(findLoginDialog()).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();
});

test("未登录点击 /canvas?flow= 入口卡片在当前页弹登录、不整页跳走", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  const flowCard = Array.from(document.querySelectorAll("button")).find((item) => item.textContent?.includes("AI 图片素材 · 人物资产图"));
  expect(flowCard).toBeTruthy();
  act(() => flowCard?.click());
  await act(async () => { await Promise.resolve(); });

  expect(findLoginDialog()).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();
});

test("已登录「新建画布创作」直跳 /canvas?new=1（显式新建，不走续接）", async () => {
  mocks.ensureSession.mockResolvedValue({ userId: "u1", email: "a@b.c", displayName: "A", roles: ["user"] });
  renderPage();
  await act(async () => { await Promise.resolve(); });
  await act(async () => { await Promise.resolve(); });

  act(() => findButton("新建画布创作")?.click());
  await act(async () => { await Promise.resolve(); });
  expect(mocks.push).toHaveBeenCalledWith("/canvas?new=1");
});

test("门户顶栏挂载外观入口，环境背景层随内容滚动且不拦截指针", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  const ambient = container?.querySelector<HTMLElement>("[data-portal-ambient]");
  expect(ambient).toBeTruthy();
  expect(ambient?.getAttribute("aria-hidden")).toBe("true");
  expect(ambient?.className).toContain("pointer-events-none");
  expect(ambient?.className).toContain("absolute");
  expect(ambient?.className).not.toContain("fixed");
  expect(container?.querySelector(".portal-surface")?.contains(ambient!)).toBe(true);
  // 移动头与 md 顶栏各一个入口（CSS 决定可见档位）。
  expect(container?.querySelectorAll('button[aria-label="外观与主题"]').length).toBe(2);
});

test("浅色主题面上不再出现硬编码白字/白边", async () => {
  mocks.usePortalData.mockReturnValue({
    ...mocks.usePortalData(),
    summary: { ...summary(), categories: [{ id: "c1", label: "短片", sortOrder: 1 }] },
    works: [{ id: "w1", title: "夜色短片", workType: "short-film", authorDisplayName: "林晚", metrics: { views: 1200 }, processAvailable: true }],
    worksState: "ready",
  });
  renderPage();
  await act(async () => { await Promise.resolve(); });

  const brand = container?.querySelector<HTMLElement>('a[aria-label="知影首页"]');
  expect(brand?.className).toContain("text-ink");
  expect(brand?.className).not.toContain("text-white");

  const categoryButtons = Array.from(container?.querySelectorAll<HTMLElement>('[aria-label="作品分类"] button') ?? []);
  expect(categoryButtons.length).toBeGreaterThan(1);
  for (const button of categoryButtons) {
    expect(button.className).not.toContain("text-white");
    expect(button.className).not.toContain("bg-white");
  }
  expect(categoryButtons[1].className).toContain("text-ink-muted");

  const card = container?.querySelector<HTMLElement>('#works [role="listitem"]');
  const frame = card?.querySelector<HTMLElement>("div");
  expect(card?.className).not.toContain("border-white");
  expect(frame?.className).toContain("ring-line-soft");
  expect(card?.textContent).toContain("夜色短片");
});

test("导航栏提供 BYOK 密钥配置快捷入口指向 /settings", async () => {
  renderPage();
  await act(async () => { await Promise.resolve(); });

  const settingsLinks = Array.from(container?.querySelectorAll<HTMLAnchorElement>('a[href="/settings"]') ?? []);
  expect(settingsLinks.length).toBeGreaterThanOrEqual(2);
  expect(container?.querySelector('[data-portal-byok-link="true"]')?.textContent).toContain("BYOK 密钥");
});

test("已登录用户首屏将「最近项目」排在「灵感广场」上方，未登录访客仅展示作品流", async () => {
  mocks.usePortalData.mockReturnValue({
    ...mocks.usePortalData(),
    summary: {
      ...summary(),
      recentProjects: [{ id: "prj_recent", name: "雨夜分镜草稿", updatedAt: "2026-12-04T06:00:00.000Z", status: "active" }],
    },
    works: [{ id: "w1", projectId: "prj_pub", title: "赛博霓虹", workType: "short-film", authorDisplayName: "林晚", metrics: { views: 880 }, processAvailable: true }],
    worksState: "ready",
  });

  // 匿名访客不展示最近项目区
  renderPage();
  await act(async () => { await Promise.resolve(); });
  expect(container?.querySelector("#projects")).toBeNull();
  expect(container?.querySelector("#works")).not.toBeNull();

  act(() => root?.unmount());
  mocks.ensureSession.mockResolvedValue({ userId: "u1", email: "a@b.c", displayName: "A", roles: ["user"] });
  renderPage();
  await act(async () => { await Promise.resolve(); });
  await act(async () => { await Promise.resolve(); });

  const projects = container?.querySelector("#projects");
  const works = container?.querySelector("#works");
  expect(projects).not.toBeNull();
  expect(works).not.toBeNull();
  expect(projects!.compareDocumentPosition(works!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("灵感广场卡片支持「做同款」带灵感新建画布与「查看画布」只读预览", async () => {
  mocks.usePortalData.mockReturnValue({
    ...mocks.usePortalData(),
    works: [
      { id: "w1", projectId: "prj_pub_1", title: "雨夜霓虹预告", workType: "short-film", authorDisplayName: "林晚", metrics: { views: 1200, likes: 48 }, processAvailable: true },
      { id: "w2", title: "无关联项目作品", workType: "animation", authorDisplayName: "周叙", metrics: {}, processAvailable: true },
    ],
    worksState: "ready",
  });

  // 未登录点「做同款」走登录关卡
  renderPage();
  await act(async () => { await Promise.resolve(); });
  const guestRemix = container?.querySelector<HTMLButtonElement>('button[aria-label="做同款：雨夜霓虹预告"]');
  expect(guestRemix).toBeTruthy();
  act(() => guestRemix!.click());
  await act(async () => { await Promise.resolve(); });
  expect(findLoginDialog()).toBeTruthy();
  expect(mocks.push).not.toHaveBeenCalled();

  // 无 projectId 时不渲染「查看画布」
  expect(container?.querySelector('button[aria-label="查看画布：无关联项目作品"]')).toBeNull();

  // 已登录点「做同款」与「查看画布」分别正确跳转
  act(() => root?.unmount());
  mocks.push.mockReset();
  mocks.ensureSession.mockResolvedValue({ userId: "u1", email: "a@b.c", displayName: "A", roles: ["user"] });
  renderPage();
  await act(async () => { await Promise.resolve(); });
  await act(async () => { await Promise.resolve(); });

  act(() => container?.querySelector<HTMLButtonElement>('button[aria-label="做同款：雨夜霓虹预告"]')?.click());
  expect(mocks.push).toHaveBeenCalledWith(`/canvas?new=1&prompt=${encodeURIComponent("雨夜霓虹预告")}`);

  mocks.push.mockReset();
  act(() => container?.querySelector<HTMLButtonElement>('button[aria-label="查看画布：雨夜霓虹预告"]')?.click());
  expect(mocks.push).toHaveBeenCalledWith("/canvas?projectId=prj_pub_1&readonly=1");
});
