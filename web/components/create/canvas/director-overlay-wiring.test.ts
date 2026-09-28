import assert from "node:assert/strict";
import { test } from "vitest";

import { addWorkflowNode, appendDirectorVideoExport, connectWorkflowNodes, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";
import { canvasContextMenuItems } from "./canvas-context-menu-items";
import { getDirectorWorkbenchImageNodes, getMutableDownstreamVideoNodeIds } from "./director-desk-utils";

const menuInput = { canUndo: false, canRedo: false };

test("导演节点右键菜单首项是「打开 3D 导演台」，其他节点没有", () => {
  const directorItems = canvasContextMenuItems({ nodeId: "node_a", nodeKind: "director", ...menuInput });
  assert.equal(directorItems[0].id, "open-director");

  const imageItems = canvasContextMenuItems({ nodeId: "node_b", nodeKind: "image", ...menuInput });
  assert.ok(!imageItems.some((item) => item.id === "open-director"));

  const blankItems = canvasContextMenuItems({ nodeId: null, ...menuInput });
  assert.ok(!blankItems.some((item) => item.id === "open-director"));
});

test("预演台图片节点：只收上游连入且能解析出图片的节点", () => {
  let workflow = createEmptyWorkflow();
  const director = addWorkflowNode(workflow, "director", { x: 0, y: 0 });
  workflow = director.workflow;
  const image = addWorkflowNode(workflow, "image", { x: 0, y: 200 });
  workflow = image.workflow;
  const script = addWorkflowNode(workflow, "script", { x: 0, y: 400 });
  workflow = script.workflow;

  const imageId = image.nodeId!;
  const directorId = director.nodeId!;
  const scriptId = script.nodeId!;

  workflow = {
    ...workflow,
    nodes: workflow.nodes.map((node) => {
      if (node.id === imageId) return { ...node, content: { kind: "image", status: "completed", url: "https://cdn.example/a.png" } };
      if (node.id === scriptId) return { ...node, preview: { ...node.preview, assets: ["https://cdn.example/b.png"] } };
      return node;
    }),
  };

  // 无内容的上游（text）+ 有内容的上游（image 正文 / preview.assets 兜底）。
  const text = addWorkflowNode(workflow, "text", { x: 0, y: 600 });
  workflow = text.workflow;
  const textId = text.nodeId!;

  for (const source of [imageId, scriptId, textId]) {
    const wired = connectWorkflowNodes(workflow, source, directorId, "reference");
    assert.ok(wired.edgeId);
    workflow = wired.workflow;
  }
  // 未连接的节点不得出现在候选里。
  const orphan = addWorkflowNode(workflow, "image", { x: 400, y: 0 });
  workflow = orphan.workflow;
  const orphanId = orphan.nodeId!;
  workflow = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === orphanId
      ? { ...node, preview: { ...node.preview, assets: ["https://cdn.example/orphan.png"] } }
      : node),
  };

  const imageNodes = getDirectorWorkbenchImageNodes(workflow, directorId);
  assert.deepEqual(imageNodes.map((item) => item.id).sort(), [imageId, scriptId].sort());
  const fromContent = imageNodes.find((item) => item.id === imageId)!;
  assert.equal(fromContent.content, "https://cdn.example/a.png");
  const fromPreview = imageNodes.find((item) => item.id === scriptId)!;
  assert.equal(fromPreview.content, "https://cdn.example/b.png");
});

test("已归档的导演台导出结果节点不再是可变捕获目的地", () => {
  const createdDirector = addWorkflowNode(createEmptyWorkflow(), "director", { x: 120, y: 160 });
  assert.ok(createdDirector.nodeId);
  const createdWorkingVideo = addWorkflowNode(createdDirector.workflow, "video", { x: 520, y: 160 }, {
    connectFromNodeId: createdDirector.nodeId,
  });
  assert.ok(createdWorkingVideo.nodeId);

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

  assert.ok(exported.nodeId);
  assert.deepEqual(getMutableDownstreamVideoNodeIds(exported.workflow, createdDirector.nodeId!), [createdWorkingVideo.nodeId]);
});
