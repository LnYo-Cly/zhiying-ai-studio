/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import type { Route } from "@/lib/zhiying/route-editor";
import { addWorkflowNode, appendDirectorVideoExport, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { DirectorDeskHost, getMutableDownstreamVideoNodeIds } from "./create-flow";
import { buildDirectorDeskContext } from "./canvas/director-desk-utils";

// agent 链路 hook 在 use-director-agent.test.tsx 单独覆盖；这里只验证宿主消息路由。
const handleAgentRequestMock = vi.fn();
const handleAgentResponseMock = vi.fn(() => false);
vi.mock("./hooks/use-director-agent", () => ({
  useDirectorAgent: () => ({
    agentBusy: false,
    handleAgentRequest: handleAgentRequestMock,
    handleExtensionResponse: handleAgentResponseMock,
  }),
}));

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

test("routes iframe agent requests into the director agent chain and uses the 3D-BOX title", () => {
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
        onRouteSync={vi.fn()}
      />,
    );
  });

  const iframe = container.querySelector("iframe");
  expect(iframe?.title).toBe("3D-BOX");

  act(() => {
    window.dispatchEvent(new MessageEvent("message", {
      origin: window.location.origin,
      source: iframe?.contentWindow ?? null,
      data: {
        type: "storyai:director-desk-agent-request",
        payload: { text: "加一个特写镜头", selectionContext: { selectedObjectId: "obj_1" } },
      },
    }));
  });

  expect(handleAgentRequestMock).toHaveBeenCalledWith({
    text: "加一个特写镜头",
    selectionContext: { selectedObjectId: "obj_1" },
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

test("G15：context.referenceTargets 只列可变下游视频节点（导出归档件排除）", () => {
  const createdDirector = addWorkflowNode(createEmptyWorkflow(), "director", { x: 120, y: 160 });
  const createdWorkingVideo = addWorkflowNode(createdDirector.workflow, "video", { x: 520, y: 160 }, {
    connectFromNodeId: createdDirector.nodeId,
  });
  const exported = appendDirectorVideoExport(createdWorkingVideo.workflow, createdDirector.nodeId!, {
    exportId: "archived-export", storageUri: "storage://x/archived.mp4", fileName: "a.mp4",
    mimeType: "video/mp4", durationMs: 1200, fps: 24, width: 1280, height: 720, cameraPath: [],
  });
  const context = buildDirectorDeskContext(exported.workflow, createdDirector.nodeId!);
  expect(context.referenceTargets?.map((target) => target.id)).toEqual([createdWorkingVideo.nodeId]);
});

test("G15：导出为参考 → export.frame 请求 → 响应 dataUrl 派发画布事件", () => {
  const received: CustomEvent[] = [];
  const listener = (event: Event) => received.push(event as CustomEvent);
  window.addEventListener("zhiying:director-export-frame", listener);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  try {
    act(() => {
      root?.render(
        <DirectorDeskHost
          nodeId="node_director-node"
          context={{ inputs: [], outputTargetTitle: "视频节点", prompt: "", referenceTargets: [{ id: "node_video-1" as never, title: "下游视频" }] }}
          onClose={vi.fn()}
          onCaptures={vi.fn()}
          onProjectSync={vi.fn()}
          onReferenceVideo={vi.fn().mockResolvedValue({ exportId: "unused", ok: true, message: "ok" })}
          onPanoramaRemoved={vi.fn()}
          onRouteSync={vi.fn()}
        />,
      );
    });
    const iframe = container.querySelector("iframe")!;
    const postSpy = vi.spyOn(iframe.contentWindow!, "postMessage").mockImplementation(() => undefined);
    act(() => { container!.querySelector<HTMLElement>("[data-export-frame]")!.click(); });
    const request = postSpy.mock.calls.map((call) => call[0])
      .find((message) => message?.payload?.action === "export.frame") as { payload: { requestId: string } } | undefined;
    expect(request?.payload.requestId).toBeTruthy();
    act(() => {
      window.dispatchEvent(new MessageEvent("message", {
        origin: window.location.origin,
        source: iframe.contentWindow,
        data: {
          type: "storyai:director-desk:response",
          payload: {
            requestId: request!.payload.requestId,
            action: "export.frame",
            ok: true,
            data: { dataUrl: "data:image/png;base64,AAA", fileName: "director-frame.png" },
          },
        },
      }));
    });
    expect(received).toHaveLength(1);
    expect(received[0].detail).toMatchObject({
      directorNodeId: "node_director-node",
      capture: { dataUrl: "data:image/png;base64,AAA", fileName: "director-frame.png" },
    });
    // 错误响应 → 不再派发事件，操作条给出错误文案
    act(() => { container!.querySelector<HTMLElement>("[data-export-frame]")!.click(); });
    const retry = postSpy.mock.calls.map((call) => call[0])
      .filter((message) => message?.payload?.action === "export.frame")
      .at(-1) as { payload: { requestId: string } };
    act(() => {
      window.dispatchEvent(new MessageEvent("message", {
        origin: window.location.origin,
        source: iframe.contentWindow,
        data: { type: "storyai:director-desk:response", payload: { requestId: retry.payload.requestId, action: "export.frame", ok: false, error: { message: "渲染器未就绪" } } },
      }));
    });
    expect(received).toHaveLength(1);
    expect(container.textContent).toContain("渲染器未就绪");
  } finally {
    window.removeEventListener("zhiying:director-export-frame", listener);
  }
});
