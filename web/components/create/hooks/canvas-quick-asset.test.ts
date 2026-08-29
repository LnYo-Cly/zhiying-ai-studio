/** @vitest-environment jsdom */
import assert from "node:assert/strict";
import { test, vi } from "vitest";

import { quoteComposer, submitComposer } from "@/lib/zhiying/studio-agent/composer-client";
import type { ComposerDraft } from "@/lib/zhiying/studio-agent/types";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { attachQuickAssetListener, dispatchCastNodeCreate } from "./canvas-quick-asset";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({
  listComposerModels: vi.fn(async () => [{ id: "img_model", enabled: true }]),
  quoteComposer: vi.fn(async (draft: ComposerDraft) => ({ quoteId: "q_1", draft })),
  submitComposer: vi.fn(async () => ({ submissionId: "sub_1", status: "queued" })),
}));

const quotedDrafts = (): ComposerDraft[] => vi.mocked(quoteComposer).mock.calls.map(([draft]) => draft);

function harness(workflow: WorkflowDocument) {
  const store = { workflow };
  const setWorkflow = (updater: unknown) => {
    store.workflow = typeof updater === "function"
      ? (updater as (current: WorkflowDocument) => WorkflowDocument)(store.workflow)
      : updater as WorkflowDocument;
  };
  const banners: string[] = [];
  const applied: Array<{ nodeId: string; submissionId?: string }> = [];
  const detach = attachQuickAssetListener({
    workflow,
    setWorkflow,
    setBanner: (message: string) => banners.push(message),
    applyComposerSubmission: (nodeId, submission) => applied.push({ nodeId, submissionId: submission.submissionId }),
  });
  return { store, banners, applied, detach };
}

function dispatchQuickAsset(detail: { nodeId?: string; name: string; kind: "character" | "scene" | "style"; prompt: string }) {
  window.dispatchEvent(new CustomEvent("zhiying:script-quick-asset", { detail }));
}

test("nodeId 命中 image 节点：复用该节点（不 spawn）、ratio 3:4、qa_ 前缀、回写同节点", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "image", { x: 100, y: 100 }, { title: "林晚" });
  assert.ok(seeded.nodeId);
  const { store, applied, detach } = harness(seeded.workflow);
  try {
    dispatchQuickAsset({ nodeId: seeded.nodeId, name: "林晚", kind: "character", prompt: "角色设定图，全身正面，白背景，林晚" });
    await vi.waitFor(() => assert.equal(applied.length, 1));
  } finally { detach(); }

  assert.equal(store.workflow.nodes.length, seeded.workflow.nodes.length); // 未新增节点
  const node = store.workflow.nodes.find((n) => n.id === seeded.nodeId)!;
  assert.equal(node.status, "generating");
  assert.equal((node.content as { prompt?: string }).prompt, "角色设定图，全身正面，白背景，林晚");
  const draft = quotedDrafts().at(-1)!;
  assert.equal(draft.nodeId, seeded.nodeId);
  assert.equal(draft.nodeKind, "image");
  assert.equal(draft.modelId, "img_model");
  assert.ok(draft.clientRequestId.startsWith("qa_"));
  assert.equal((draft.parameters.image as Record<string, unknown>).ratio, "3:4");
  assert.equal(applied[0].nodeId, seeded.nodeId);
});

test("nodeId 空：spawn 设定图 image 节点（title/prompt/generating），scene 16:9、style 1:1", async () => {
  const { store, applied, detach } = harness(createEmptyWorkflow());
  try {
    dispatchQuickAsset({ name: "便利店", kind: "scene", prompt: "场景概念图，便利店，无人物" });
    await vi.waitFor(() => assert.equal(applied.length, 1));
    dispatchQuickAsset({ name: "冷色调", kind: "style", prompt: "风格参考图，冷色调" });
    await vi.waitFor(() => assert.equal(applied.length, 2));
  } finally { detach(); }

  const spawned = store.workflow.nodes.filter((n) => n.kind === "image");
  assert.equal(spawned.length, 2);
  const scene = spawned.find((n) => n.title === "便利店")!;
  assert.equal(scene.status, "generating");
  assert.equal((scene.content as { prompt?: string }).prompt, "场景概念图，便利店，无人物");
  assert.equal((quotedDrafts().at(-2)!.parameters.image as Record<string, unknown>).ratio, "16:9");
  assert.equal((quotedDrafts().at(-1)!.parameters.image as Record<string, unknown>).ratio, "1:1");
});

test("nodeId 命中 character 节点：spawn 子图 + reference 边，锚点自身不进 generating", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "character", { x: 200, y: 200 }, { title: "陈默" });
  assert.ok(seeded.nodeId);
  const { store, applied, detach } = harness(seeded.workflow);
  try {
    dispatchQuickAsset({ nodeId: seeded.nodeId, name: "陈默", kind: "character", prompt: "角色设定图，全身正面，白背景，陈默" });
    await vi.waitFor(() => assert.equal(applied.length, 1));
  } finally { detach(); }

  const anchor = store.workflow.nodes.find((n) => n.id === seeded.nodeId)!;
  assert.equal(anchor.status, "default"); // 生成媒体只落 image 内容，锚点不假装在生成
  const spawned = store.workflow.nodes.find((n) => n.kind === "image" && n.title === "陈默");
  assert.ok(spawned, "spawn 出设定图节点");
  assert.ok(spawned.box.x > anchor.box.x, "子图落在锚点右侧");
  const edge = store.workflow.edges.find((e) => e.kind === "reference" && e.source.nodeId === spawned.id && e.target.nodeId === anchor.id);
  assert.ok(edge, "设定图 → 角色 reference 边");
});

test("提交失败：目标节点置 error + banner 提示，不回写 submission", async () => {
  vi.mocked(submitComposer).mockRejectedValueOnce(new Error("boom"));
  const seeded = addWorkflowNode(createEmptyWorkflow(), "image", { x: 100, y: 100 }, { title: "林晚" });
  assert.ok(seeded.nodeId);
  const { store, banners, applied, detach } = harness(seeded.workflow);
  try {
    dispatchQuickAsset({ nodeId: seeded.nodeId, name: "林晚", kind: "character", prompt: "角色设定图，林晚" });
    await vi.waitFor(() => assert.equal(banners.length, 1));
  } finally { detach(); }

  assert.equal(store.workflow.nodes.find((n) => n.id === seeded.nodeId)!.status, "error");
  assert.ok(banners[0].includes("资产生成提交失败"));
  assert.equal(applied.length, 0);
});

test("createOnly（Cast 自动化）：只建空 character 节点（零 composer 调用），marker 回执 nodeId，锚点左侧错开", async () => {
  const seeded = addWorkflowNode(createEmptyWorkflow(), "script", { x: 600, y: 300 }, { title: "脚本" });
  assert.ok(seeded.nodeId);
  const { store, applied, detach } = harness(seeded.workflow);
  const quotesBefore = quotedDrafts().length; // mock 调用跨用例累积，取基线
  let first: string | null = null;
  let second: string | null = null;
  try {
    first = await dispatchCastNodeCreate(seeded.nodeId!, "林晚");
    second = await dispatchCastNodeCreate(seeded.nodeId!, "陈默");
  } finally { detach(); }

  assert.ok(first && second && first !== second, "两次回执各自 nodeId");
  const a = store.workflow.nodes.find((n) => n.id === first)!;
  const b = store.workflow.nodes.find((n) => n.id === second)!;
  assert.equal(a.kind, "character");
  assert.equal(a.title, "林晚");
  assert.equal(a.status, "default"); // 不生成：无 generating 态
  assert.equal(b.title, "陈默");
  assert.ok(a.box.x < 600 && b.box.x < 600, "落在脚本节点左侧");
  assert.ok(b.box.y > a.box.y, "纵向按已有 character 数错开");
  assert.equal(quotedDrafts().length, quotesBefore); // 零 composer 调用（零积分）
  assert.equal(applied.length, 0);
});
