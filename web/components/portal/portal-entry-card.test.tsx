/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { PortalEntryCard } from "./portal-entry-card";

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

test("uses the image as poster and previews the optional video on hover", async () => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(<PortalEntryCard banner={{ id: "b1", title: "片段重拍", imageAssetId: "poster-1", videoAssetId: "video-1", sortOrder: 1, enabled: true }} onAction={vi.fn()} />));

  const button = container.querySelector("button")!;
  const image = container.querySelector("img")!;
  const video = container.querySelector("video")!;
  expect(image.src).toContain("/portal/assets/poster-1");
  expect(video.src).toContain("/portal/assets/video-1");
  expect(video.poster).toContain("/portal/assets/poster-1");

  const play = vi.spyOn(video, "play").mockResolvedValue();
  const pause = vi.spyOn(video, "pause").mockImplementation(() => undefined);
  act(() => button.dispatchEvent(new MouseEvent("mouseover", { bubbles: true })));
  await act(async () => { await Promise.resolve(); });
  expect(play).toHaveBeenCalledTimes(1);
  expect(video.className).toContain("opacity-100");

  act(() => button.dispatchEvent(new MouseEvent("mouseout", { bubbles: true })));
  expect(pause).toHaveBeenCalledTimes(1);
  expect(video.currentTime).toBe(0);
});
