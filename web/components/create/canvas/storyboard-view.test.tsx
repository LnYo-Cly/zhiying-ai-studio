/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowDocument, type WorkflowNodeKind } from "@/lib/zhiying/workflow-model";
import { StoryboardView } from "./storyboard-view";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
});

function makeWorkflow(): WorkflowDocument {
  let workflow = createEmptyWorkflow();
  const add = (kind: WorkflowNodeKind, title: string, content?: NodeContent) => {
    const result = addWorkflowNode(workflow, kind as WorkflowNodeKind, { x: 0, y: 0 }, { title, content });
    workflow = result.workflow;
  };
  add("image", "图片节点", { kind: "image", urls: ["https://cdn.test/one.png", "https://cdn.test/two.png"], assetIds: ["asset_one", "asset_two"], width: 800, height: 600 });
  add("video", "视频节点", { kind: "video", videoUrl: "https://cdn.test/video.mp4", assetIds: ["asset_video"] });
  add("audio", "音频节点");
  add("text", "文本节点", { kind: "text", body: "雨夜里，主角回头。" });
  add("director", "导演台");
  return workflow;
}

describe("StoryboardView", () => {
  test("renders media columns and one card per node asset", () => {
    render();
    expect(document.querySelectorAll("[data-storyboard-column]")).toHaveLength(4);
    expect(document.querySelectorAll('[data-storyboard-column="image"] [data-storyboard-item]')).toHaveLength(2);
    expect(document.querySelector('[data-storyboard-column="audio"]')?.textContent).toContain("待确认后生成");
    expect(document.querySelector('[data-storyboard-column="text"]')?.textContent).toContain("雨夜里，主角回头。");
    expect(document.body.textContent).not.toContain("导演台");
  });

  test("numbers storyboard group items in group order", () => {
    const workflow = makeWorkflow();
    const image = workflow.nodes.find((node) => node.title === "图片节点");
    const video = workflow.nodes.find((node) => node.title === "视频节点");
    if (!image || !video) throw new Error("fixture nodes were not created");
    workflow.groups = [{ id: "g1", title: "分镜组", nodeIds: [video.id, image.id], collapsed: false, kind: "storyboard", order: [video.id, image.id] }];

    render({ workflow });
    expect(document.querySelector('[data-storyboard-column="video"] [data-storyboard-item]')?.textContent).toContain("镜头 1");
    expect(document.querySelector('[data-storyboard-column="image"] [data-storyboard-item]')?.textContent).toContain("镜头 2");
  });

  test("dispatches item-level add-to-chat and node detail actions", () => {
    const onAddToChat = vi.fn();
    const onOpenDetails = vi.fn();
    render({ onAddToChat, onOpenDetails });
    const imageItem = document.querySelector<HTMLElement>('[data-storyboard-column="image"] [data-storyboard-item]');
    expect(imageItem).not.toBeNull();
    act(() => imageItem?.querySelector<HTMLButtonElement>('button[aria-label^="添加到对话"]')?.click());
    expect(onAddToChat).toHaveBeenCalledWith(expect.objectContaining({ assetId: "asset_one", sourceIndex: 0 }));
    act(() => imageItem?.querySelector<HTMLButtonElement>('button[aria-label^="查看详情"]')?.click());
    expect(onOpenDetails).toHaveBeenCalledWith(expect.any(String));
  });
});

function render(overrides: { onAddToChat?: (item: unknown) => void; onOpenDetails?: (nodeId: string) => void; workflow?: WorkflowDocument } = {}) {
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root?.render(<StoryboardView workflow={overrides.workflow ?? makeWorkflow()} onAddToChat={overrides.onAddToChat ?? (() => {})} onOpenDetails={overrides.onOpenDetails ?? (() => {})} />));
}
