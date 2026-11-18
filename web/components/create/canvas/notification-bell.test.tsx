/** @vitest-environment jsdom */

/**
 * 通知铃铛（E2）回归：首屏历史未读不弹提醒、后续新增未读只弹一次、
 * 提示音开关的 aria-pressed 与 localStorage 持久化，以及未读数徽标/列表契约。
 */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { AppNotification } from "@/lib/zhiying/notifications-api";

const api = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  markNotificationRead: vi.fn(async () => undefined),
  markAllNotificationsRead: vi.fn(async () => undefined),
}));
const toastAdd = vi.hoisted(() => vi.fn());

vi.mock("@/lib/zhiying/notifications-api", () => api);
vi.mock("@/components/ui/toast", () => ({ toast: { add: toastAdd } }));

const { NotificationBell } = await import("./notification-bell");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const SOUND_KEY = "zhiying.pref.completionSound";

let host: HTMLDivElement | null = null;
let root: Root | null = null;

function notification(overrides: Partial<AppNotification>): AppNotification {
  return {
    id: "ntf_1",
    type: "generation_succeeded",
    title: "生成完成",
    body: null,
    projectId: "prj_1",
    read: false,
    createdAt: "2026-11-18T10:00:00.000Z",
    ...overrides,
  };
}

async function flush() {
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

async function mountBell(items: AppNotification[]) {
  api.listNotifications.mockResolvedValue(items);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<NotificationBell />));
  await flush();
}

async function openMenu() {
  const trigger = document.querySelector('button[title="通知"]') as HTMLButtonElement | null;
  expect(trigger).toBeTruthy();
  await act(async () => { trigger!.click(); });
  await flush();
}

const soundToggle = () => document.querySelector("[data-notification-sound-toggle]") as HTMLButtonElement | null;

beforeEach(() => {
  api.listNotifications.mockReset();
  api.markNotificationRead.mockClear();
  api.markAllNotificationsRead.mockClear();
  toastAdd.mockReset();
  window.localStorage.clear();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  document.body.innerHTML = "";
});

test("首屏历史未读不弹提醒，之后新增未读只弹一次", async () => {
  const history = notification({ id: "ntf_old", title: "历史未读" });
  await mountBell([history]);
  expect(toastAdd).not.toHaveBeenCalled();

  const fresh = notification({ id: "ntf_new", title: "镜头 3 生成完成", body: "用时 42 秒" });
  api.listNotifications.mockResolvedValue([fresh, history]);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(toastAdd).toHaveBeenCalledTimes(1);
  expect(toastAdd).toHaveBeenCalledWith({ title: "镜头 3 生成完成", description: "用时 42 秒", type: "info" });

  // 同一批通知再次刷新不重复提醒。
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(toastAdd).toHaveBeenCalledTimes(1);
});

test("新通知已读或 body 为空时：不弹已读，空 body 只发 title", async () => {
  await mountBell([notification({ id: "ntf_old" })]);

  const readItem = notification({ id: "ntf_read", title: "已读的不提醒", read: true });
  api.listNotifications.mockResolvedValue([readItem, notification({ id: "ntf_old" })]);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(toastAdd).not.toHaveBeenCalled();

  const noBody = notification({ id: "ntf_plain", title: "邀请你加入项目", type: "project_invited", body: null });
  api.listNotifications.mockResolvedValue([noBody, readItem, notification({ id: "ntf_old" })]);
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  await flush();
  expect(toastAdd).toHaveBeenCalledTimes(1);
  expect(toastAdd).toHaveBeenCalledWith({ title: "邀请你加入项目", description: undefined, type: "info" });
});

test("提示音开关切换 aria-pressed 并写入 localStorage", async () => {
  await mountBell([notification({ id: "ntf_1", read: false })]);
  await openMenu();

  const toggle = soundToggle();
  expect(toggle).toBeTruthy();
  expect(toggle!.getAttribute("aria-pressed")).toBe("false");

  await act(async () => { toggle!.click(); });
  expect(soundToggle()!.getAttribute("aria-pressed")).toBe("true");
  expect(window.localStorage.getItem(SOUND_KEY)).toBe("1");

  await act(async () => { soundToggle()!.click(); });
  expect(soundToggle()!.getAttribute("aria-pressed")).toBe("false");
  expect(window.localStorage.getItem(SOUND_KEY)).toBe("0");
});

test("提示音开关初始读取 localStorage 偏好", async () => {
  window.localStorage.setItem(SOUND_KEY, "1");
  await mountBell([notification({ id: "ntf_1", read: false })]);
  await openMenu();
  expect(soundToggle()!.getAttribute("aria-pressed")).toBe("true");
});

test("保留未读徽标与通知列表契约", async () => {
  await mountBell([
    notification({ id: "ntf_1", title: "镜头 1 生成完成" }),
    notification({ id: "ntf_2", title: "镜头 2 生成完成", read: true }),
  ]);

  expect(document.querySelector("[data-notification-badge]")?.textContent).toBe("1");
  await openMenu();
  expect(document.querySelector("[data-notification-list]")).toBeTruthy();
  expect(document.body.textContent).toContain("镜头 1 生成完成");
});
