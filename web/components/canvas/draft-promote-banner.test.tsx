/** @vitest-environment jsdom */

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { NodeTitleDisplay } from "@/components/create/canvas/workflow-node-card-header";
import {
  DraftPromoteBanner,
  isCompletedDraftVideoNode,
  resolvePromoteQuality,
  resolvePromoteTarget,
} from "./draft-promote-banner";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let container: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = null;
  container = null;
});

function render(node: React.ReactNode) {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root?.render(node));
  return container;
}

function makeVideoNode(overrides: Partial<WorkflowNode> = {}): WorkflowNode {
  const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
  const base = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
  return { ...base, ...overrides };
}

const VIDEO_MODELS: ModelCatalogItem[] = [
  { id: "seedance-lite", modality: "video", providerId: "chatfire", protocol: "provider_native", displayName: "Seedance Lite", supportsVision: true, supportsTools: false, enabled: true, creditCost: 4 },
  { id: "seedance-pro", modality: "video", providerId: "chatfire", protocol: "provider_native", displayName: "Seedance Pro", supportsVision: true, supportsTools: false, enabled: true, creditCost: 24 },
];

describe("isCompletedDraftVideoNode & resolvePromoteTarget", () => {
  test("matches completed draft video nodes via content.draft or config.draftMode", () => {
    const byContent = makeVideoNode({
      status: "success",
      content: { kind: "video", draft: true, videoUrl: "https://cdn.example/draft.mp4", finalModelId: "seedance-pro", finalQuality: "1080p" },
    });
    const byConfig = makeVideoNode({
      status: "success",
      config: { draftMode: true },
      content: { kind: "video", videoUrl: "https://cdn.example/draft2.mp4" },
    });
    expect(isCompletedDraftVideoNode(byContent)).toBe(true);
    expect(isCompletedDraftVideoNode(byConfig)).toBe(true);

    const target = resolvePromoteTarget(byContent, { quality: "480p" }, VIDEO_MODELS, VIDEO_MODELS[0]);
    expect(target).toEqual({ quality: "1080p", modelId: "seedance-pro", modelName: "Seedance Pro" });
  });

  test("rejects non-draft, generating, error, or non-video nodes", () => {
    expect(isCompletedDraftVideoNode(makeVideoNode({ status: "success", content: { kind: "video", videoUrl: "https://cdn.example/v.mp4" } }))).toBe(false);
    expect(isCompletedDraftVideoNode(makeVideoNode({ status: "generating", content: { kind: "video", draft: true, videoUrl: "https://cdn.example/v.mp4" } }))).toBe(false);
    expect(isCompletedDraftVideoNode(makeVideoNode({ status: "error", content: { kind: "video", draft: true } }))).toBe(false);
    expect(resolvePromoteQuality(makeVideoNode({ content: { kind: "video", draft: true } }), { quality: "480p" })).toBe("1080p");
    expect(resolvePromoteQuality(makeVideoNode({ content: { kind: "video", draft: true } }), { quality: "720p" })).toBe("720p");
  });
});

test("DraftPromoteBanner renders draft badge, production spec, and fires onPromote", () => {
  const onPromote = vi.fn();
  const view = render(
    <DraftPromoteBanner targetQuality="1080p" targetModelName="Seedance Pro" onPromote={onPromote} />,
  );

  expect(view.querySelector("[data-draft-banner-badge]")?.textContent).toBe("草稿");
  expect(view.textContent).toContain("1080P · Seedance Pro");
  const button = view.querySelector<HTMLButtonElement>("[data-draft-promote-button]");
  expect(button?.textContent).toContain("满意 · 一键生成正片");
  act(() => { button?.click(); });
  expect(onPromote).toHaveBeenCalledTimes(1);
});

test("NodeTitleDisplay renders compact 草稿 badge when draft is true", () => {
  const view = render(
    <NodeTitleDisplay nodeId="node_v1" title="镜头 01" onRename={vi.fn()} draft />,
  );
  expect(view.querySelector("[data-node-draft-badge]")?.textContent).toBe("草稿");

  act(() => {
    root?.render(<NodeTitleDisplay nodeId="node_v1" title="镜头 01" onRename={vi.fn()} />);
  });
  expect(view.querySelector("[data-node-draft-badge]")).toBeNull();
});
