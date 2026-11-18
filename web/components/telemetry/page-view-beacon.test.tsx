/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/canvas" }));

vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname }));
vi.mock("@/lib/zhiying/telemetry-beacon", () => ({ reportPageView: vi.fn(async () => true) }));

import { reportPageView } from "@/lib/zhiying/telemetry-beacon";
import { PageViewBeacon } from "./page-view-beacon";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  host?.remove();
  host = null;
  navigation.pathname = "/canvas";
  vi.clearAllMocks();
});

test("挂载上报一次当前路径，同路径重渲染不重复，路径切换后再上报一次", () => {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);

  act(() => root!.render(<PageViewBeacon />));
  expect(reportPageView).toHaveBeenCalledTimes(1);
  expect(reportPageView).toHaveBeenCalledWith("/canvas");
  // 无 UI：只发 beacon。
  expect(host.innerHTML).toBe("");

  act(() => root!.render(<PageViewBeacon />));
  expect(reportPageView).toHaveBeenCalledTimes(1);

  navigation.pathname = "/pricing";
  act(() => root!.render(<PageViewBeacon />));
  expect(reportPageView).toHaveBeenCalledTimes(2);
  expect(reportPageView).toHaveBeenLastCalledWith("/pricing");

  act(() => root!.render(<PageViewBeacon />));
  expect(reportPageView).toHaveBeenCalledTimes(2);
});
