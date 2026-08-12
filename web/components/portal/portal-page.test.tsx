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
  ensureSession: mocks.ensureSession,
  logout: vi.fn(),
  getAccessToken: vi.fn(() => ""),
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
  expect(container?.querySelector('[aria-label="编排 Skills"]')?.textContent).toContain("共 1 个");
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
