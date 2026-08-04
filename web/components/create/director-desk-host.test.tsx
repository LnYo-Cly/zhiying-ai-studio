/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { Route } from "@/lib/zhiying/route-editor";
import { addWorkflowNode, appendDirectorVideoExport, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { DirectorDeskHost, getMutableDownstreamVideoNodeIds } from "./create-flow";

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
        nodeId="node_director-node"
        context={{ inputs: [], outputTargetTitle: "视频节点", prompt: "" }}
        onClose={vi.fn()}
        onCaptures={vi.fn()}
        onProjectSync={vi.fn()}
        onReferenceVideo={vi.fn().mockResolvedValue({ exportId: "unused", ok: true, message: "ok" })}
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

test("rejects a malformed project snapshot from the embedded director desk", () => {
  const onProjectSync = vi.fn();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);

  act(() => {
    root?.render(
      <DirectorDeskHost
        nodeId="node_director-node"
        context={{ inputs: [], outputTargetTitle: "视频节点", prompt: "" }}
        onClose={vi.fn()}
        onCaptures={vi.fn()}
        onProjectSync={onProjectSync}
        onReferenceVideo={vi.fn().mockResolvedValue({ exportId: "unused", ok: true, message: "ok" })}
        onPanoramaRemoved={vi.fn()}
        onRouteSync={vi.fn()}
      />,
    );
  });

  const iframe = container.querySelector("iframe");
  act(() => {
    window.dispatchEvent(new MessageEvent("message", {
      origin: window.location.origin,
      source: iframe?.contentWindow ?? null,
      data: {
        type: "storyai:director-desk-project-synced",
        payload: {
          instanceId: "director-node",
          project: {
            format: "3d-director-desk-project",
            schemaVersion: 1,
            exportedAt: "2026-07-29T00:00:00.000Z",
            project: { version: 1, scene: { backgroundColor: "#000000" }, assets: [], objects: [], cameras: "invalid" },
          },
        },
      },
    }));
  });

  expect(onProjectSync).not.toHaveBeenCalled();
});

test("does not treat archived director exports as mutable capture destinations", () => {
  const createdDirector = addWorkflowNode(createEmptyWorkflow(), "director", { x: 120, y: 160 });
  expect(createdDirector.nodeId).toBeDefined();
  const createdWorkingVideo = addWorkflowNode(createdDirector.workflow, "video", { x: 520, y: 160 }, {
    connectFromNodeId: createdDirector.nodeId,
  });
  expect(createdWorkingVideo.nodeId).toBeDefined();

  const exported = appendDirectorVideoExport(createdWorkingVideo.workflow, createdDirector.nodeId!, {
    exportId: "archived-export",
    storageUri: "storage://projects/project/director/archived-export.mp4",
    fileName: "archived.mp4",
    mimeType: "video/mp4",
    durationMs: 1200,
    fps: 24,
    width: 1280,
    height: 720,
    cameraPath: [],
  });

  expect(exported.nodeId).toBeDefined();
  expect(getMutableDownstreamVideoNodeIds(exported.workflow, createdDirector.nodeId!)).toEqual([createdWorkingVideo.nodeId]);
  expect(getMutableDownstreamVideoNodeIds(exported.workflow, createdDirector.nodeId!)).not.toContain(exported.nodeId);
});
