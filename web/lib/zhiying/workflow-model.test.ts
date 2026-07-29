import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  appendDirectorVideoExport,
  createTextNodeContent,
  createEmptyWorkflow,
  createSeedWorkflow,
  getRichTextDocument,
  getTextContentPlainText,
  getWorkflowNodeTemplate,
  parseWorkflow,
  serializeWorkflow,
} from "./workflow-model";

test("text nodes preserve TipTap JSON, legacy bodies, and a plain-text preview", () => {
  const added = addWorkflowNode(createEmptyWorkflow(), "text", { x: 120, y: 160 });
  assert.ok(added.nodeId);

  const document = {
    type: "doc" as const,
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "雨夜天台" }] },
      { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "角色在护栏边回头。" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "镜头缓慢推进" }] }] }] },
    ],
  };
  const content = createTextNodeContent(document);
  assert.equal(content.body, "雨夜天台\n角色在护栏边回头。\n镜头缓慢推进");

  const workflow = {
    ...added.workflow,
    nodes: added.workflow.nodes.map((node) => node.id === added.nodeId ? { ...node, content } : node),
  };
  const restored = parseWorkflow(serializeWorkflow(workflow));
  const restoredText = restored?.nodes.find((node) => node.id === added.nodeId)?.content;
  assert.equal(getTextContentPlainText(restoredText), content.body);
  assert.deepEqual(getRichTextDocument({ kind: "text", body: "旧版文本" }).content, [{ type: "paragraph", content: [{ type: "text", text: "旧版文本" }] }]);

  const unsafe = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === added.nodeId ? {
      ...node,
      content: { kind: "text", body: "bad", document: { type: "doc", content: [{ type: "image", attrs: { src: "javascript:alert(1)" } }] } },
    } : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(unsafe)), null);
});

test("workflow routes survive serialization and reject malformed iframe payloads", () => {
  const workflow = createSeedWorkflow("route persistence");
  const director = workflow.nodes.find((node) => node.kind === "director");
  assert.ok(director);

  const route = {
    id: "route-1",
    characterId: "char_default_a",
    interpolationType: "linear" as const,
    loop: true,
    duration: 4,
    snapToGround: true,
    points: [
      { id: "p1", position: [0, 0, 0] as [number, number, number], timestamp: 0 },
      { id: "p2", position: [2, 0, 0] as [number, number, number], timestamp: 0.2, poseId: "walk" },
      { id: "p3", position: [4, 0, 0] as [number, number, number], timestamp: 0.7 },
    ],
  };
  const routed = {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === director.id ? { ...node, directorRoute: route } : node),
  };

  const restored = parseWorkflow(serializeWorkflow(routed));
  assert.deepEqual(restored?.nodes.find((node) => node.id === director.id)?.directorRoute, route);

  const malformed = {
    ...routed,
    nodes: routed.nodes.map((node) => node.id === director.id
      ? { ...node, directorRoute: { ...route, duration: 0 } }
      : node),
  };
  assert.equal(parseWorkflow(JSON.stringify(malformed)), null);
});

test("unexported director projects remain isolated after workflow persistence", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "director", { x: 120, y: 160 }, { title: "导演台 A" });
  assert.ok(first.nodeId);
  const second = addWorkflowNode(first.workflow, "director", { x: 520, y: 160 }, { title: "导演台 B" });
  assert.ok(second.nodeId);

  const firstProject = {
    format: "3d-director-desk-project" as const,
    schemaVersion: 1,
    exportedAt: "2026-07-29T00:00:00.000Z",
    project: { scene: { backgroundColor: "#2d4661" } },
  };
  const secondProject = {
    format: "3d-director-desk-project" as const,
    schemaVersion: 1,
    exportedAt: "2026-07-29T00:01:00.000Z",
    project: { scene: { backgroundColor: "#713a5d" } },
  };
  const withProjects = {
    ...second.workflow,
    nodes: second.workflow.nodes.map((node) => node.id === first.nodeId
      ? { ...node, directorProject: firstProject }
      : node.id === second.nodeId
        ? { ...node, directorProject: secondProject }
        : node),
  };

  const restored = parseWorkflow(serializeWorkflow(withProjects));
  assert.deepEqual(restored?.nodes.find((node) => node.id === first.nodeId)?.directorProject, firstProject);
  assert.deepEqual(restored?.nodes.find((node) => node.id === second.nodeId)?.directorProject, secondProject);
});

test("director exports append immutable result nodes, preserve prior edges, and avoid overlap", () => {
  const empty = createEmptyWorkflow();
  const inserted = addWorkflowNode(empty, "director", { x: 240, y: 220 }, { title: "天台预演" });
  assert.ok(inserted.nodeId);

  const first = appendDirectorVideoExport(inserted.workflow, inserted.nodeId, {
    exportId: "export-1",
    storageUri: "storage://projects/project-1/director/export-1.mp4",
    fileName: "天台-01.mp4",
    mimeType: "video/mp4",
    durationMs: 4200,
    fps: 30,
    width: 1280,
    height: 720,
    cameraPath: [{ fov: 48, position: [0, 2, 5], target: [0, 1, 0] }],
    exportedAt: "2026-07-29T00:00:00.000Z",
  });
  assert.equal(first.appended, true);
  assert.ok(first.nodeId);
  assert.ok(first.edgeId);

  const firstNodeBeforeSecondExport = first.workflow.nodes.find((node) => node.id === first.nodeId);
  const firstEdgeBeforeSecondExport = first.workflow.edges.find((edge) => edge.id === first.edgeId);
  assert.ok(firstNodeBeforeSecondExport);
  assert.ok(firstEdgeBeforeSecondExport);

  const second = appendDirectorVideoExport(first.workflow, inserted.nodeId, {
    exportId: "export-2",
    storageUri: "storage://projects/project-1/director/export-2.mp4",
    fileName: "天台-02.mp4",
    mimeType: "video/mp4",
    durationMs: 6100,
    fps: 24,
    width: 1920,
    height: 1080,
    cameraPath: [{ fov: 55, position: [3, 2, 4], target: [0, 1, 0] }],
    exportedAt: "2026-07-29T00:01:00.000Z",
  });
  assert.equal(second.appended, true);
  assert.ok(second.nodeId);
  assert.ok(second.edgeId);
  assert.notEqual(second.nodeId, first.nodeId);
  assert.notEqual(second.edgeId, first.edgeId);

  assert.deepEqual(second.workflow.nodes.find((node) => node.id === first.nodeId), firstNodeBeforeSecondExport);
  assert.deepEqual(second.workflow.edges.find((edge) => edge.id === first.edgeId), firstEdgeBeforeSecondExport);
  assert.equal(second.workflow.edges.filter((edge) => edge.kind === "result" && edge.source.nodeId === inserted.nodeId).length, 2);

  const replay = appendDirectorVideoExport(second.workflow, inserted.nodeId, {
    exportId: "export-2",
    storageUri: "storage://projects/project-1/director/export-2.mp4",
    fileName: "ignored.mp4",
    mimeType: "video/mp4",
    durationMs: 1,
    fps: 1,
    width: 1,
    height: 1,
    cameraPath: [],
  });
  assert.equal(replay.appended, false);
  assert.equal(replay.workflow.nodes.length, second.workflow.nodes.length);
  assert.equal(replay.workflow.edges.length, second.workflow.edges.length);

  const resultNodes = second.workflow.nodes.filter((node) => node.directorExport?.sourceDirectorNodeId === inserted.nodeId);
  assert.equal(resultNodes.length, 2);
  assert.ok(
    resultNodes[0].box.x + resultNodes[0].box.width <= resultNodes[1].box.x
      || resultNodes[1].box.x + resultNodes[1].box.width <= resultNodes[0].box.x
      || resultNodes[0].box.y + resultNodes[0].box.height <= resultNodes[1].box.y
      || resultNodes[1].box.y + resultNodes[1].box.height <= resultNodes[0].box.y,
  );

  const restored = parseWorkflow(serializeWorkflow(second.workflow));
  assert.equal(restored?.nodes.filter((node) => node.directorExport?.sourceDirectorNodeId === inserted.nodeId).length, 2);
  assert.equal(restored?.edges.filter((edge) => edge.kind === "result" && edge.source.nodeId === inserted.nodeId).length, 2);
});

test("director exports keep searching for a free slot after the initial grid is crowded", () => {
  const initial = addWorkflowNode(createEmptyWorkflow(), "director", { x: 240, y: 220 }, { title: "密集排布预演" });
  assert.ok(initial.nodeId);
  const director = initial.workflow.nodes.find((node) => node.id === initial.nodeId);
  const videoTemplate = getWorkflowNodeTemplate("video");
  assert.ok(director);
  assert.ok(videoTemplate);

  const base = { x: director.box.x + director.box.width + 96, y: director.box.y };
  const rowsPerColumn = 5;
  let crowded = initial.workflow;
  for (let offset = 0; offset < 80; offset += 1) {
    const slot = offset;
    crowded = addWorkflowNode(crowded, "video", {
      x: base.x + Math.floor(slot / rowsPerColumn) * (videoTemplate.box.width + 64),
      y: base.y + (slot % rowsPerColumn) * (videoTemplate.box.height + 48),
    }).workflow;
  }
  // This is the old unchecked fallback position. It must not be chosen once occupied.
  crowded = addWorkflowNode(crowded, "video", {
    x: base.x + 80 * (videoTemplate.box.width + 64),
    y: base.y,
  }).workflow;

  const exported = appendDirectorVideoExport(crowded, initial.nodeId, {
    exportId: "crowded-export",
    storageUri: "storage://projects/project-1/director/crowded-export.mp4",
    fileName: "crowded.mp4",
    mimeType: "video/mp4",
    durationMs: 1000,
    fps: 24,
    width: 1280,
    height: 720,
    cameraPath: [],
  });
  assert.ok(exported.nodeId);
  const exportedNode = exported.workflow.nodes.find((node) => node.id === exported.nodeId);
  assert.ok(exportedNode);

  const overlaps = crowded.nodes.some((node) => (
    exportedNode.box.x < node.box.x + node.box.width + 32
    && exportedNode.box.x + exportedNode.box.width + 32 > node.box.x
    && exportedNode.box.y < node.box.y + node.box.height + 32
    && exportedNode.box.y + exportedNode.box.height + 32 > node.box.y
  ));
  assert.equal(overlaps, false);
});
