/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { Route } from "@/lib/zhiying/route-editor";
import { DirectorDeskHost } from "./create-flow";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

test("forwards a two-point route from the embedded director desk", () => {
  const onRouteSync = vi.fn();
  const route: Route = {
    id: "route-host-smoke",
    characterId: "character-01",
    interpolationType: "linear",
    duration: 4,
    points: [
      { id: "point-1", position: [0, 0, 0], timestamp: 0 },
      { id: "point-2", position: [2, 0, 0], timestamp: 1 },
    ],
  };

  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <DirectorDeskHost
        nodeId="director-node"
        ready={false}
        captures={[]}
        context={{ inputs: [], outputTargetTitle: "视频节点", prompt: "" }}
        onReady={vi.fn()}
        onClose={vi.fn()}
        onCaptures={vi.fn()}
        onReferenceVideo={vi.fn()}
        onPanoramaRemoved={vi.fn()}
        onRouteSync={onRouteSync}
      />,
    );
  });

  const iframe = container.querySelector("iframe");
  expect(iframe?.contentWindow).not.toBeNull();

  act(() => {
    window.dispatchEvent(new MessageEvent("message", {
      origin: window.location.origin,
      source: iframe?.contentWindow ?? null,
      data: { type: "storyai:director-desk-route-synced", payload: { route } },
    }));
  });

  expect(onRouteSync).toHaveBeenCalledTimes(1);
  expect(onRouteSync.mock.calls[0][0]).toMatchObject({
    characterId: "character-01",
    interpolationType: "linear",
    points: route.points,
  });
});
