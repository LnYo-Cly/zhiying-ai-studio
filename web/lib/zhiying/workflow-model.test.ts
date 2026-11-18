import assert from "node:assert/strict";
import { test } from "vitest";

import {
  addWorkflowNode,
  appendDirectorVideoExport,
  connectWorkflowNodes,
  createTextNodeContent,
  createEmptyWorkflow,
  createSeedWorkflow,
  getImageContentAssets,
  getImageContentStatus,
  getImageContentUrls,
  getRichTextDocument,
  getWorkflowNode,
  getWorkflowVisibleNodes,
  getTextContentPlainText,
  parseMarkdownToRichText,
  getWorkflowNodeTemplate,
  markTextEditOpened,
  migrateWorkflowCanvasLayout,
  nextTextNodeTitle,
  organizeWorkflowCanvasLayout,
  parseWorkflow,
  removeWorkflowNode,
  resolveSpawnPosition,
  serializeRichTextMarkdown,
  serializeWorkflow,
  workflowNodeTemplates,
  type WorkflowNode,
} from "./workflow-model";

test("image content assets keep legacy URLs and expose batch status", () => {
  const assets = getImageContentAssets([
    "https://cdn.example/legacy.png",
    { url: "", status: "error", errorDetails: "额度不足" },
  ]);

  assert.deepEqual(assets, [
    { url: "https://cdn.example/legacy.png" },
    { url: "", status: "error", errorDetails: "额度不足" },
  ]);
  assert.deepEqual(getImageContentUrls(assets), ["https://cdn.example/legacy.png"]);
  assert.equal(getImageContentStatus([{ url: "a", status: "success" }, { url: "", status: "loading" }]), "loading");
  assert.equal(getImageContentStatus([{ url: "", status: "error" }, { url: "", status: "error" }]), "error");
  assert.equal(getImageContentStatus([{ url: "a", status: "success" }, { url: "", status: "error" }]), "success");
});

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

test("serializeRichTextMarkdown keeps headings, marks, lists, and dividers", () => {
  const document = {
    type: "doc" as const,
    content: [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "标题" }] },
      { type: "paragraph", content: [{ type: "text", marks: [{ type: "bold" }], text: "粗体" }] },
      { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "列表项" }] }] }] },
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "有序项" }] }] }] },
      { type: "horizontalRule" },
    ],
  };

  assert.equal(
    serializeRichTextMarkdown(document),
    "# 标题\n\n**粗体**\n\n- 列表项\n\n1. 有序项\n\n---\n",
  );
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

test("organizeWorkflowCanvasLayout lays visible nodes out in left-to-right layers without overlap", () => {
  // Graph: a -> b -> c, plus d -> b. So a,d are layer 0; b is layer 1; c is layer 2.
  // Scattered positions must be ignored — only the edge graph drives the layout.
  let workflow = createEmptyWorkflow();
  const a = addWorkflowNode(workflow, "text", { x: -2000, y: 8000 }, { title: "A" });
  const d = addWorkflowNode(a.workflow, "text", { x: 9999, y: -4242 }, { title: "D" });
  const b = addWorkflowNode(d.workflow, "text", { x: 5000, y: -3000 }, { title: "B" });
  const c = addWorkflowNode(b.workflow, "text", { x: -7777, y: 12345 }, { title: "C" });
  const ab = connectWorkflowNodes(c.workflow, a.nodeId!, b.nodeId!);
  const db = connectWorkflowNodes(ab.workflow, d.nodeId!, b.nodeId!);
  const bc = connectWorkflowNodes(db.workflow, b.nodeId!, c.nodeId!);
  workflow = bc.workflow;

  // 不可见节点不参与自动布局，位置保持原样（含旧文档滤剩下的 visible:false 节点）。
  const hiddenNode: WorkflowNode = { ...workflow.nodes[0], id: "node_hidden_1", visible: false, box: { x: -42, y: -42, width: 100, height: 100 } };
  const before = { ...workflow, nodes: [...workflow.nodes, hiddenNode] };
  const result = organizeWorkflowCanvasLayout(before);

  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;

  assert.deepEqual(boxOf(hiddenNode.id), hiddenNode.box);

  const aBox = boxOf(a.nodeId!);
  const dBox = boxOf(d.nodeId!);
  const bBox = boxOf(b.nodeId!);
  const cBox = boxOf(c.nodeId!);

  // Upstream nodes sit strictly left of their downstream neighbors.
  assert.ok(aBox.x + aBox.width <= bBox.x, "A should sit left of B");
  assert.ok(dBox.x + dBox.width <= bBox.x, "D should sit left of B");
  assert.ok(bBox.x + bBox.width <= cBox.x, "B should sit left of C");
  // Same-layer nodes (a, d) share the same column and stack vertically.
  assert.equal(aBox.x, dBox.x);
  assert.notEqual(aBox.y, dBox.y);

  // No two visible nodes overlap.
  const visible = getWorkflowVisibleNodes(result);
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const l = visible[i].box;
      const r = visible[j].box;
      const overlap = l.x < r.x + r.width && l.x + l.width > r.x && l.y < r.y + r.height && l.y + l.height > r.y;
      assert.equal(overlap, false, `${visible[i].title} must not overlap ${visible[j].title}`);
    }
  }

  // Node sizes, content, ids, and edges are preserved (only positions changed).
  assert.equal(result.nodes.length, before.nodes.length);
  assert.equal(result.edges.length, before.edges.length);
  for (const edge of before.edges) {
    assert.ok(result.edges.some((e) => e.id === edge.id), `edge ${edge.id} should be preserved`);
  }
  for (const node of before.nodes) {
    const next = result.nodes.find((n) => n.id === node.id)!;
    assert.equal(next.box.width, node.box.width);
    assert.equal(next.box.height, node.box.height);
    assert.deepEqual(next.content, node.content);
    assert.deepEqual(next.config, node.config);
  }

  // Pure + deterministic: re-running on the same input reproduces every box.
  const again = organizeWorkflowCanvasLayout(before);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));

  // Empty canvas is a no-op (returns the same reference, no dirty fingerprint).
  const empty = createEmptyWorkflow();
  assert.equal(organizeWorkflowCanvasLayout(empty), empty);
});

test("organizeWorkflowCanvasLayout uses barycenter ordering to reduce edge crossings", () => {
  // Bipartite graph where the spatial seed order creates a crossing.
  //   Layer 0: A(y=100) → D    B(y=500) → C
  //   Layer 1 seed by Y: C(y=100, pos 0), D(y=500, pos 1)
  // With that seed, A→D (0→1) crosses B→C (1→0).
  // Barycenter must flip layer 1 to [D, C] so both edges run horizontally.
  let workflow = createEmptyWorkflow();
  const a = addWorkflowNode(workflow, "text", { x: 0, y: 100 }, { title: "A" });
  const b = addWorkflowNode(a.workflow, "text", { x: 0, y: 500 }, { title: "B" });
  const c = addWorkflowNode(b.workflow, "text", { x: 600, y: 100 }, { title: "C" });
  const d = addWorkflowNode(c.workflow, "text", { x: 600, y: 500 }, { title: "D" });
  const ad = connectWorkflowNodes(d.workflow, a.nodeId!, d.nodeId!);
  const bc = connectWorkflowNodes(ad.workflow, b.nodeId!, c.nodeId!);
  workflow = bc.workflow;

  const result = organizeWorkflowCanvasLayout(workflow);
  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;

  // D's original Y (500) was below C's (100); the barycenter sweep must place
  // D above C to align A→D horizontally.
  assert.ok(boxOf(d.nodeId!).y < boxOf(c.nodeId!).y, "barycenter should place D above C");
  assert.ok(boxOf(a.nodeId!).y < boxOf(b.nodeId!).y, "A should stay above B in layer 0");

  // No overlap.
  const visible = getWorkflowVisibleNodes(result);
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const l = visible[i].box;
      const r = visible[j].box;
      const overlap = l.x < r.x + r.width && l.x + l.width > r.x && l.y < r.y + r.height && l.y + l.height > r.y;
      assert.equal(overlap, false, `${visible[i].title} must not overlap ${visible[j].title}`);
    }
  }

  // Deterministic.
  const again = organizeWorkflowCanvasLayout(workflow);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));
});

test("organizeWorkflowCanvasLayout arranges isolated nodes in a multi-column grid", () => {
  // Six edge-less nodes. The old single-column behavior stacked them in one
  // ultra-tall column; the grid layout must spread them across ≥2 columns.
  let workflow = createEmptyWorkflow();
  const ids: string[] = [];
  for (let index = 0; index < 6; index += 1) {
    const added = addWorkflowNode(workflow, "text", { x: index * 400, y: index * 400 }, { title: `Iso ${index}` });
    workflow = added.workflow;
    ids.push(added.nodeId!);
  }

  const result = organizeWorkflowCanvasLayout(workflow);
  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;

  // Multiple unique X positions prove a multi-column layout.
  const uniqueX = new Set(ids.map((id) => boxOf(id).x));
  assert.ok(uniqueX.size >= 2, `isolated nodes should span multiple columns, got ${uniqueX.size}`);

  // No two isolated nodes overlap.
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      const l = boxOf(ids[i]);
      const r = boxOf(ids[j]);
      const overlap = l.x < r.x + r.width && l.x + l.width > r.x && l.y < r.y + r.height && l.y + l.height > r.y;
      assert.equal(overlap, false, `isolated nodes ${i} and ${j} must not overlap`);
    }
  }

  // Deterministic.
  const again = organizeWorkflowCanvasLayout(workflow);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));
});

test("organizeWorkflowCanvasLayout separates connected and isolated subgraphs without overlap", () => {
  // Connected chain A → B → C  plus three isolated nodes.
  let workflow = createEmptyWorkflow();
  const a = addWorkflowNode(workflow, "text", { x: 0, y: 0 }, { title: "A" });
  const b = addWorkflowNode(a.workflow, "text", { x: 400, y: 0 }, { title: "B" });
  const c = addWorkflowNode(b.workflow, "text", { x: 800, y: 0 }, { title: "C" });
  const ab = connectWorkflowNodes(c.workflow, a.nodeId!, b.nodeId!);
  const bc = connectWorkflowNodes(ab.workflow, b.nodeId!, c.nodeId!);
  const iso1 = addWorkflowNode(bc.workflow, "text", { x: 0, y: 0 }, { title: "Iso1" });
  const iso2 = addWorkflowNode(iso1.workflow, "text", { x: 0, y: 0 }, { title: "Iso2" });
  const iso3 = addWorkflowNode(iso2.workflow, "text", { x: 0, y: 0 }, { title: "Iso3" });
  workflow = iso3.workflow;

  const result = organizeWorkflowCanvasLayout(workflow);
  const visible = getWorkflowVisibleNodes(result);

  // No two visible nodes overlap (covers connected↔isolated boundaries too).
  for (let i = 0; i < visible.length; i += 1) {
    for (let j = i + 1; j < visible.length; j += 1) {
      const l = visible[i].box;
      const r = visible[j].box;
      const overlap = l.x < r.x + r.width && l.x + l.width > r.x && l.y < r.y + r.height && l.y + l.height > r.y;
      assert.equal(overlap, false, `${visible[i].title} must not overlap ${visible[j].title}`);
    }
  }

  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;

  // Connected nodes form left-to-right layers (A left of B left of C).
  assert.ok(boxOf(a.nodeId!).x + boxOf(a.nodeId!).width <= boxOf(b.nodeId!).x, "A should be left of B");
  assert.ok(boxOf(b.nodeId!).x + boxOf(b.nodeId!).width <= boxOf(c.nodeId!).x, "B should be left of C");

  // Isolated nodes sit strictly below the connected subgraph.
  const connectedBottom = Math.max(
    boxOf(a.nodeId!).y + boxOf(a.nodeId!).height,
    boxOf(b.nodeId!).y + boxOf(b.nodeId!).height,
    boxOf(c.nodeId!).y + boxOf(c.nodeId!).height,
  );
  for (const node of visible) {
    if (node.title.startsWith("Iso")) {
      assert.ok(node.box.y >= connectedBottom, `${node.title} should be below connected subgraph`);
    }
  }

  // Deterministic.
  const again = organizeWorkflowCanvasLayout(workflow);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));
});

test("organizeWorkflowCanvasLayout lays each disconnected subgraph out in its own vertical band", () => {
  // 两个彼此无边的有向子图：上带 A→B→C（3 层）、下带 D→E（2 层）。
  // 旧实现把两段混进同一套 layers：layer0=[A,D]、layer1=[B,E]、layer2=[C]，
  // 居中对齐后 C 的纵向区间会插进 D/E 之间——两个分量在 y 上交叠即「混层」。
  // 新实现按无向连通分量各自分层、纵向分带排列。
  let workflow = createEmptyWorkflow();
  const a = addWorkflowNode(workflow, "text", { x: 0, y: 0 }, { title: "A" });
  const b = addWorkflowNode(a.workflow, "text", { x: 400, y: 0 }, { title: "B" });
  const ab = connectWorkflowNodes(b.workflow, a.nodeId!, b.nodeId!);
  const c = addWorkflowNode(ab.workflow, "text", { x: 800, y: 0 }, { title: "C" });
  const bc = connectWorkflowNodes(c.workflow, b.nodeId!, c.nodeId!);
  const d = addWorkflowNode(bc.workflow, "text", { x: 0, y: 900 }, { title: "D" });
  const e = addWorkflowNode(d.workflow, "text", { x: 400, y: 900 }, { title: "E" });
  const de = connectWorkflowNodes(e.workflow, d.nodeId!, e.nodeId!);
  workflow = de.workflow;

  const result = organizeWorkflowCanvasLayout(workflow);
  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;
  const firstBand = [a.nodeId!, b.nodeId!, c.nodeId!];
  const secondBand = [d.nodeId!, e.nodeId!];
  const band = (ids: string[]) => ({
    top: Math.min(...ids.map((id) => boxOf(id).y)),
    bottom: Math.max(...ids.map((id) => boxOf(id).y + boxOf(id).height)),
  });
  const first = band(firstBand);
  const second = band(secondBand);

  // 每个分量独立成带：第二条带整体落在第一条带下方，不混层。
  assert.ok(second.top >= first.bottom, `component 2 should sit below component 1 (${second.top} >= ${first.bottom})`);
  // 更严的口径：任意跨分量节点对的纵向区间都不得交叠（混层时 C 会插进 D/E 之间）。
  for (const leftId of firstBand) {
    for (const rightId of secondBand) {
      const left = boxOf(leftId);
      const right = boxOf(rightId);
      const yOverlap = left.y < right.y + right.height && left.y + left.height > right.y;
      assert.equal(yOverlap, false, `${leftId} must not share a vertical band with ${rightId}`);
    }
  }
  // 分量内仍按最长路径从左到右分层。
  assert.ok(boxOf(a.nodeId!).x + boxOf(a.nodeId!).width <= boxOf(b.nodeId!).x, "A should sit left of B");
  assert.ok(boxOf(b.nodeId!).x + boxOf(b.nodeId!).width <= boxOf(c.nodeId!).x, "B should sit left of C");
  assert.ok(boxOf(d.nodeId!).x + boxOf(d.nodeId!).width <= boxOf(e.nodeId!).x, "D should sit left of E");

  // 幂等：对整理结果再跑一次坐标不变。
  const again = organizeWorkflowCanvasLayout(result);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));
});

test("organizeWorkflowCanvasLayout pins locked nodes and lays unlocked nodes around them", () => {
  const workflow = createEmptyWorkflow();
  const locked = addWorkflowNode(workflow, "text", { x: 0, y: 0 }, { title: "锁定" });
  const lockedNode: WorkflowNode = { ...locked.workflow.nodes.find((n) => n.id === locked.nodeId)!, locked: true };
  const pinned = { ...locked.workflow, nodes: locked.workflow.nodes.map((n) => (n.id === locked.nodeId ? lockedNode : n)) };

  // 未锁定链路 E→F 的原始位置与锁定背板重叠：布局必须避让。
  const e = addWorkflowNode(pinned, "text", { x: 40, y: 40 }, { title: "E" });
  const f = addWorkflowNode(e.workflow, "text", { x: 440, y: 40 }, { title: "F" });
  const ef = connectWorkflowNodes(f.workflow, e.nodeId!, f.nodeId!);

  const result = organizeWorkflowCanvasLayout(ef.workflow);
  const boxOf = (id: string) => result.nodes.find((n) => n.id === id)!.box;
  const overlaps = (l: typeof lockedNode.box, r: typeof lockedNode.box) =>
    l.x < r.x + r.width && l.x + l.width > r.x && l.y < r.y + r.height && l.y + l.height > r.y;

  // 锁定节点坐标一个字都不动。
  assert.deepEqual(boxOf(locked.nodeId!), lockedNode.box);
  // 未锁定节点与锁定节点零重叠。
  for (const id of [e.nodeId!, f.nodeId!]) {
    assert.equal(overlaps(boxOf(id), lockedNode.box), false, `${id} must not overlap the locked node`);
  }
  // 未锁定节点彼此也不重叠。
  assert.equal(overlaps(boxOf(e.nodeId!), boxOf(f.nodeId!)), false);

  // 幂等：二次整理坐标不变（含避让后的位置）。
  const again = organizeWorkflowCanvasLayout(result);
  assert.deepEqual(again.nodes.map((n) => n.box), result.nodes.map((n) => n.box));
});
test("markTextEditOpened collapses empty text nodes to the 350x200 soft-empty state and persists through migration", () => {
  // LibTV §11.8: opening the rich text editor on a 350x350 text node with no
  // body collapses it to ~350x200 and stamps `config.textEditorOpened` so the
  // soft-empty renderer takes over on next paint.
  const empty = createEmptyWorkflow();
  const inserted = addWorkflowNode(empty, "text", { x: 120, y: 160 });
  assert.ok(inserted.nodeId);
  const before = inserted.workflow.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(before.box.height, 350);
  assert.equal(before.config?.textEditorOpened, undefined);

  const marked = markTextEditOpened(inserted.workflow, inserted.nodeId);
  const after = marked.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(after.box.height, 200);
  assert.equal(after.config?.textEditorOpened, true);

  // Idempotent: a second call on the now-200-tall node keeps the same box and flag.
  const again = markTextEditOpened(marked, inserted.nodeId);
  const againNode = again.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(againNode.box.height, 200);
  assert.equal(againNode.config?.textEditorOpened, true);

  // Re-serializing and parsing preserves both the box and the flag.
  const restored = parseWorkflow(serializeWorkflow(again));
  const restoredNode = restored!.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(restoredNode.box.height, 200);
  assert.equal(restoredNode.config?.textEditorOpened, true);

  // Migration is a no-op for a node already at 350x200, even with the flag set.
  const migrated = migrateWorkflowCanvasLayout(restored!);
  const migratedNode = migrated.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(migratedNode.box.height, 200);
});

test("markTextEditOpened leaves text nodes with content at the 350x200 content height", () => {
  const empty = createEmptyWorkflow();
  const inserted = addWorkflowNode(empty, "text", { x: 120, y: 160 });
  assert.ok(inserted.nodeId);
  const document = {
    type: "doc" as const,
    content: [{ type: "paragraph", content: [{ type: "text", text: "雨夜天台" }] }],
  };
  const withContent: typeof inserted.workflow = {
    ...inserted.workflow,
    nodes: inserted.workflow.nodes.map((n) => n.id === inserted.nodeId
      ? { ...n, content: createTextNodeContent(document) }
      : n),
  };
  const marked = markTextEditOpened(withContent, inserted.nodeId);
  const node = marked.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(node.box.height, 200);
  assert.equal(node.config?.textEditorOpened, true);
  assert.equal(getTextContentPlainText(node.content), "雨夜天台");
});

test("migrateWorkflowCanvasLayout collapses a 350x350 text node that has been editor-opened", () => {
  // Simulate a serialized-then-reloaded workflow where the box was not yet
  // resized but the config flag persisted. Migration must restore the 200px
  // soft-empty height on the next load.
  const empty = createEmptyWorkflow();
  const inserted = addWorkflowNode(empty, "text", { x: 120, y: 160 });
  assert.ok(inserted.nodeId);
  const flagged: typeof inserted.workflow = {
    ...inserted.workflow,
    nodes: inserted.workflow.nodes.map((n) => n.id === inserted.nodeId
      ? { ...n, config: { ...n.config, textEditorOpened: true } }
      : n),
  };
  const migrated = migrateWorkflowCanvasLayout(flagged);
  const node = migrated.nodes.find((n) => n.id === inserted.nodeId)!;
  assert.equal(node.box.height, 200);
});

test("legacy text placeholder is treated as empty and is never persisted by normalization", () => {
  const document = createTextNodeContent({
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "请编写内容，开始你的创作。" }] }],
  });
  assert.equal(document.body, "");
  assert.equal(getTextContentPlainText(document), "");
  assert.equal(getRichTextDocument(document).content?.[0]?.content, undefined);
});

test("Composer Markdown fallback preserves headings, lists, marks, and horizontal rules", () => {
  const document = parseMarkdownToRichText("# 标题\n\n**重点**\n\n- 第一项\n- 第二项\n\n---");
  assert.equal(document.content?.[0]?.type, "heading");
  assert.equal(document.content?.[1]?.content?.[0]?.marks?.[0]?.type, "bold");
  assert.equal(document.content?.[2]?.type, "bulletList");
  assert.equal(document.content?.[3]?.type, "horizontalRule");
});

test("addWorkflowNode auto-numbers new text nodes 文本节点N and never reuses a non-max number", () => {
  // LibTV §11.8: default title for a new text node scans every existing text
  // node's title for digits and uses max+1. Explicit titles are preserved.
  const empty = createEmptyWorkflow();
  assert.equal(nextTextNodeTitle(empty), "文本节点1");

  const first = addWorkflowNode(empty, "text", { x: 0, y: 0 });
  assert.equal(getWorkflowNode(first.workflow, first.nodeId!)?.title, "文本节点1");
  assert.equal(nextTextNodeTitle(first.workflow), "文本节点2");

  const second = addWorkflowNode(first.workflow, "text", { x: 200, y: 0 });
  assert.equal(getWorkflowNode(second.workflow, second.nodeId!)?.title, "文本节点2");
  const third = addWorkflowNode(second.workflow, "text", { x: 400, y: 0 });
  assert.equal(getWorkflowNode(third.workflow, third.nodeId!)?.title, "文本节点3");

  // Delete the middle node: array-length counting would reuse "文本节点2",
  // but the scan keeps the high-water mark so the next insert is 4.
  const afterDelete = removeWorkflowNode(third.workflow, second.nodeId!);
  assert.equal(nextTextNodeTitle(afterDelete), "文本节点4");
  const fourth = addWorkflowNode(afterDelete, "text", { x: 600, y: 0 });
  assert.equal(getWorkflowNode(fourth.workflow, fourth.nodeId!)?.title, "文本节点4");

  // The largest node is also never reused after deletion, including after a
  // serialize/parse round trip where the persisted high-water mark is the
  // only remaining evidence of the deleted title.
  const afterMaxDelete = removeWorkflowNode(fourth.workflow, fourth.nodeId!);
  assert.equal(nextTextNodeTitle(afterMaxDelete), "文本节点5");
  const restored = parseWorkflow(serializeWorkflow(afterMaxDelete));
  assert.equal(restored && nextTextNodeTitle(restored), "文本节点5");

  // Custom / legacy titles contribute their numeric tail to the high-water mark.
  const withCustom = addWorkflowNode(afterMaxDelete, "text", { x: 800, y: 0 }, { title: "分镜7" });
  assert.equal(getWorkflowNode(withCustom.workflow, withCustom.nodeId!)?.title, "分镜7");
  assert.equal(nextTextNodeTitle(withCustom.workflow), "文本节点8");
});

test("addWorkflowNode preserves an explicit text-node title and leaves non-text kinds untouched", () => {
  const empty = createEmptyWorkflow();
  // Explicit title wins over the auto-numbered default.
  const named = addWorkflowNode(empty, "text", { x: 0, y: 0 }, { title: "开场独白" });
  assert.equal(getWorkflowNode(named.workflow, named.nodeId!)?.title, "开场独白");
  // "开场独白" carries no digits, so the next auto-numbered text node is still 1.
  const auto = addWorkflowNode(named.workflow, "text", { x: 200, y: 0 }, { title: undefined });
  assert.equal(getWorkflowNode(auto.workflow, auto.nodeId!)?.title, "文本节点1");
  // Non-text kinds keep using their template label (image -> "图片").
  const image = addWorkflowNode(auto.workflow, "image", { x: 400, y: 0 });
  assert.equal(getWorkflowNode(image.workflow, image.nodeId!)?.title, "图片");
});

// I5：创建位置与已有可见节点包围盒相交时沿 (+40,+40) 阶梯找空位，至多 8 步回原位。
// 菜单/双击/快连/Agent/复制统一走 addWorkflowNode 这个开口。
test("resolveSpawnPosition nudges a colliding candidate by (+40,+40) until free", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "scene", { x: 0, y: 0 });
  assert.ok(first.nodeId);
  const size = getWorkflowNodeTemplate("scene")!.box; // 184x126

  // (0,0) 与首个 scene 全撞；(40,40)/(80,80)/(120,120) 仍在 y 向重叠（126 高），
  // (160,160) 起 y 向脱开 → 第 4 步找到空位。
  assert.deepEqual(resolveSpawnPosition(first.workflow, { x: 0, y: 0 }, size), { x: 160, y: 160 });
  // 不撞时原样返回。
  assert.deepEqual(resolveSpawnPosition(first.workflow, { x: 800, y: 800 }, size), { x: 800, y: 800 });
});

test("resolveSpawnPosition returns the original position after eight exhausted offsets", () => {
  // 一个足够大的占位节点盖住 8 步对角线内的全部候选（320+184 < 350+… 仍被覆盖）。
  const blocker = addWorkflowNode(createEmptyWorkflow(), "text", { x: -400, y: -400 }); // 350x350 模板
  assert.ok(blocker.nodeId);
  const wide = { ...blocker.workflow, nodes: blocker.workflow.nodes.map((node) => node.id === blocker.nodeId ? { ...node, box: { x: -400, y: -400, width: 2000, height: 2000 } } : node) };
  const size = getWorkflowNodeTemplate("scene")!.box;
  assert.deepEqual(resolveSpawnPosition(wide, { x: 0, y: 0 }, size), { x: 0, y: 0 });
});

test("addWorkflowNode applies the I5 offset so a second node does not stack on the first", () => {
  const first = addWorkflowNode(createEmptyWorkflow(), "scene", { x: 100, y: 100 });
  const second = addWorkflowNode(first.workflow, "scene", { x: 100, y: 100 });
  const a = getWorkflowNode(second.workflow, first.nodeId!)!;
  const b = getWorkflowNode(second.workflow, second.nodeId!)!;
  const overlap = b.box.x < a.box.x + a.box.width && b.box.x + b.box.width > a.box.x && b.box.y < a.box.y + a.box.height && b.box.y + b.box.height > a.box.y;
  assert.equal(overlap, false);
  // 阶梯方向固定为右下：偏移结果只可能向 +x/+y 方向走。
  assert.ok(b.box.x >= a.box.x);
});

// 防漂移：每种节点模板 kind 都必须能通过 serialize → parse 往返（catch isWorkflowNodeKind 白名单遗漏）。
// 历史教训：新增 kind 忘记同步 workflow-director.ts 的运行时白名单，会导致含该节点的整个项目重载后 parse 失败、节点全丢。
// 退役 kind（shot/frame-analysis，dec_06BF…）：parseWorkflow 保留节点及其既有连线，
// 渲染层给「已停用」兜底卡；真正未知的 kind（start/end/comfyui 等）才滤掉。
test("parseWorkflow keeps retired kinds visible and drops unknown kinds plus their dangling edges", () => {
  const seeded = createSeedWorkflow("legacy kinds");
  const raw = JSON.parse(serializeWorkflow(seeded));
  raw.nodes.push({ ...seeded.nodes[0], id: "node_retired_1", kind: "shot", title: "旧分镜" });
  raw.nodes.push({ ...seeded.nodes[0], id: "node_retired_2", kind: "frame-analysis", title: "旧拉片" });
  raw.nodes.push({ ...seeded.nodes[0], id: "node_legacy_1", kind: "start", title: "旧锚点" });
  raw.nodes.push({ ...seeded.nodes[0], id: "node_legacy_2", kind: "hologram", title: "未知节点" });
  raw.edges.push({
    id: "edge_legacy_1",
    kind: "reference",
    source: { nodeId: "node_legacy_1", side: "output" },
    target: { nodeId: seeded.nodes[0].id, side: "input" },
    label: "旧连线",
    note: "",
  });
  raw.edges.push({
    id: "edge_retired_1",
    kind: "reference",
    source: { nodeId: "node_retired_1", side: "output" },
    target: { nodeId: seeded.nodes[0].id, side: "input" },
    label: "退役连线",
    note: "",
  });

  const parsed = parseWorkflow(JSON.stringify(raw));
  assert.ok(parsed, "含退役/未知 kind 的旧文档应正常解析");
  assert.equal(parsed!.nodes.length, seeded.nodes.length + 2, "退役节点保留、未知节点滤掉");
  assert.deepEqual(parsed!.nodes.slice(-2).map((node) => node.kind), ["shot", "frame-analysis"]);
  assert.ok(!parsed!.edges.some((edge) => edge.id === "edge_legacy_1"), "指向被滤节点的连线应一并丢弃");
  assert.ok(parsed!.edges.some((edge) => edge.id === "edge_retired_1"), "指向退役节点的既有连线应保留（只读展示）");
  assert.equal(getWorkflowVisibleNodes(parsed!).length, parsed!.nodes.length, "退役节点仍在可见集（渲染「已停用」卡）");
});

test("retired node kinds cannot be connected or created through the graph API", () => {
  const seeded = createSeedWorkflow("retired connect");
  const raw = JSON.parse(serializeWorkflow(seeded));
  raw.nodes.push({ ...seeded.nodes[0], id: "node_retired_1", kind: "shot", title: "旧分镜" });
  const workflow = parseWorkflow(JSON.stringify(raw))!;
  const retired = workflow.nodes.find((node) => node.id === "node_retired_1")!;
  const active = workflow.nodes.find((node) => node.kind === "video")!;

  for (const [a, b] of [[retired.id, active.id], [active.id, retired.id]] as const) {
    const connected = connectWorkflowNodes(workflow, a, b);
    assert.equal(connected.edgeId, undefined, `退役节点不可连线：${a} → ${b}`);
    assert.equal(connected.workflow.edges.length, workflow.edges.length);
  }
});

test("empty and seed workflows contain no system anchor nodes", () => {
  assert.equal(createEmptyWorkflow().nodes.length, 0);
  assert.equal(createEmptyWorkflow().edges.length, 0);
  const seeded = createSeedWorkflow("no anchors");
  assert.ok(seeded.nodes.length > 0);
  assert.ok(seeded.edges.every((edge) =>
    seeded.nodes.some((node) => node.id === edge.source.nodeId)
      && seeded.nodes.some((node) => node.id === edge.target.nodeId)));
});

test("every template kind round-trips through parseWorkflow (guards node-kind allowlist drift)", () => {
  let workflow = createEmptyWorkflow();
  for (const template of workflowNodeTemplates) {
    const added = addWorkflowNode(workflow, template.kind, { x: 0, y: 0 });
    assert.ok(added.nodeId, `addWorkflowNode 应能创建 ${template.kind} 节点`);
    workflow = added.workflow;
  }
  const parsed = parseWorkflow(serializeWorkflow(workflow));
  assert.ok(parsed, "含全部节点类型的工作流应能被 parseWorkflow 接受（非 null）");
  assert.equal(parsed!.nodes.length, workflow.nodes.length, "往返后不应丢失任何节点");
});
