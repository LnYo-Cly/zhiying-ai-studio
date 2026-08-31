/** @vitest-environment jsdom */

import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument, type WorkflowImageAsset, type WorkflowNodeId } from "@/lib/zhiying/workflow-model";
import { attachImageAssetDeleteListener, markImageAssetLoading } from "./canvas-image-asset-actions";

function imageWorkflow(assets: WorkflowImageAsset[]) {
  const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
  const nodeId = created.nodeId as WorkflowNodeId;
  const workflow: WorkflowDocument = {
    ...created.workflow,
    nodes: created.workflow.nodes.map((node) => node.id === nodeId
      ? {
          ...node,
          status: "error",
          errorDetails: "生成失败",
          content: {
            kind: "image",
            url: assets.find((asset) => asset.url)?.url,
            urls: assets,
            assetIds: assets.map((_, index) => `asset_${index + 1}`),
            selectedIndex: Math.min(1, Math.max(assets.length - 1, 0)),
          },
        }
      : node),
  };
  return { workflow, nodeId };
}

function updateWorkflow(store: { current: WorkflowDocument }, update: WorkflowDocument | ((current: WorkflowDocument) => WorkflowDocument)) {
  store.current = typeof update === "function" ? update(store.current) : update;
}

describe("canvas image asset actions", () => {
  test("retries one image slot without changing the other slots", () => {
    const { workflow, nodeId } = imageWorkflow([
      { url: "https://cdn.example/one.png", status: "success" },
      { url: "", status: "error", errorDetails: "内容审核拒绝" },
    ]);
    const store = { current: workflow };

    markImageAssetLoading((update) => updateWorkflow(store, update), nodeId, 1);

    const node = store.current.nodes.find((item) => item.id === nodeId)!;
    expect(node.status).toBe("generating");
    expect(node.errorDetails).toBeUndefined();
    expect(node.content?.kind === "image" && node.content.urls).toEqual([
      { url: "https://cdn.example/one.png", status: "success" },
      { url: "", status: "loading" },
    ]);
  });

  test("deletes a failed slot and recomputes the node state and asset alignment", () => {
    const { workflow, nodeId } = imageWorkflow([
      { url: "https://cdn.example/one.png", status: "success" },
      { url: "", status: "error", errorDetails: "内容审核拒绝" },
    ]);
    const store = { current: workflow };
    const detach = attachImageAssetDeleteListener({
      setWorkflow: (update) => updateWorkflow(store, update),
    });

    try {
      window.dispatchEvent(new CustomEvent("zhiying:canvas-delete-image", { detail: { nodeId, index: 1 } }));
    } finally {
      detach();
    }

    const node = store.current.nodes.find((item) => item.id === nodeId)!;
    expect(node.status).toBe("success");
    expect(node.errorDetails).toBeUndefined();
    expect(node.content?.kind === "image" && node.content.urls).toEqual([
      { url: "https://cdn.example/one.png", status: "success" },
    ]);
    expect(node.content?.kind === "image" && node.content.assetIds).toEqual(["asset_1"]);
    expect(node.content?.kind === "image" && node.content.selectedIndex).toBe(0);
    expect(node.preview.assets).toEqual(["https://cdn.example/one.png"]);
  });
});
