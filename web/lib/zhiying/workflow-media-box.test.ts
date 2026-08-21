import { describe, expect, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, migrateWorkflowCanvasLayout, resolveMediaNodeSize, syncMediaNodeBoxes } from "@/lib/zhiying/workflow-model";

describe("media node box", () => {
  test("empty image defaults to 350×350", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    expect(node.box.width).toBe(350);
    expect(node.box.height).toBe(350);
  });

  test("empty video stays 350×350 with composer open (点击节点永远不改变大小)", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "video", { x: 0, y: 0 });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    const size = resolveMediaNodeSize(node);
    expect(size).toEqual({ width: 350, height: 350 });
  });

  test("content-fitted box is never overwritten by sync (内容真实尺寸拥有盒子)", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 10, y: 20 });
    const nodeId = created.nodeId!;
    const fitted = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((n) =>
        n.id === nodeId
          ? { ...n, content: { kind: "image" as const, url: "https://x/y.jpg", assetIds: ["ast_1"] }, box: { ...n.box, width: 350, height: 235 } }
          : n,
      ),
    };
    const next = syncMediaNodeBoxes(fitted);
    const node = next.nodes.find((n) => n.id === nodeId)!;
    expect(node.box.width).toBe(350);
    expect(node.box.height).toBe(235);
  });

  test("syncMediaNodeBoxes never widens empty media nodes for composer", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 10, y: 20 });
    const nodeId = created.nodeId!;
    const next = syncMediaNodeBoxes(created.workflow);
    const node = next.nodes.find((n) => n.id === nodeId)!;
    expect(node.box.width).toBe(350);
    expect(node.box.height).toBe(350);
  });

  test("legacy toy sizes migrate", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const nodeId = created.nodeId!;
    const legacy = {
      ...created.workflow,
      nodes: created.workflow.nodes.map((n) =>
        n.id === nodeId ? { ...n, box: { ...n.box, width: 176, height: 200 } } : n,
      ),
    };
    const migrated = migrateWorkflowCanvasLayout(legacy);
    const node = migrated.nodes.find((n) => n.id === nodeId)!;
    expect(node.box.width).toBe(350);
    expect(node.box.height).toBe(350);
  });
});

describe("duplicate content", () => {
  test("addWorkflowNode accepts content override", () => {
    const created = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 }, {
      content: { kind: "image", url: "https://cdn.example/a.png", prompt: "猫" },
    });
    const node = created.workflow.nodes.find((n) => n.id === created.nodeId)!;
    expect(node.content?.kind).toBe("image");
    if (node.content?.kind === "image") {
      expect(node.content.url).toBe("https://cdn.example/a.png");
      expect(node.content.prompt).toBe("猫");
    }
  });
});
