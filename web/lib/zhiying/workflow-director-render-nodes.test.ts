import assert from "node:assert/strict";
import { test } from "vitest";

import { createDirectorScene } from "./director/director-scene";
import { mergeDirectorOutputPreview } from "./director/director-session";
import { upsertDirectorPromptNode, upsertDirectorRenderNode } from "./workflow-director-render-nodes";
import { getTextContentPlainText } from "./workflow-rich-text";
import { addWorkflowNode, createEmptyWorkflow, getWorkflowNode } from "./workflow-model";
import type { WorkflowDocument } from "./workflow-types";

function workflowWithDirector(scene = createDirectorScene("测试场景"), shotId = scene.activeShotId) {
    const added = addWorkflowNode(createEmptyWorkflow(), "director", { x: 100, y: 100 });
    const nodeId = added.nodeId!;
    const workflow: WorkflowDocument = {
        ...added.workflow,
        nodes: added.workflow.nodes.map((node) => node.id === nodeId
            ? { ...node, directorScene: { directorSceneId: scene.id, shotId, scene } }
            : node),
    };
    return { workflow, directorNodeId: nodeId, scene, shotId };
}

function renderInput(shotId: string, renderType: "preview" | "depth" | "normal", storageUri = "https://cdn.example.com/frame.png") {
    return { shotId, shotName: "镜头1", renderType, storageUri, fileName: "镜头1.png", exportedAt: "2026-09-28T10:00:00.000Z" };
}

test("首次 apply：物化普通 image 节点并从导演节点引出 result 边", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const result = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "preview"));

    assert.ok(result.appended && result.nodeId);
    const node = getWorkflowNode(result.workflow, result.nodeId)!;
    assert.equal(node.kind, "image");
    assert.equal(node.content?.kind, "image");
    assert.equal(node.content?.status, "completed");
    assert.equal(node.content?.url, "https://cdn.example.com/frame.png");
    assert.equal(node.preview.assets?.[0], "https://cdn.example.com/frame.png");
    assert.equal(node.config.directorRenderType, "preview");
    assert.equal(node.config.sourceDirectorNodeId, directorNodeId);
    assert.equal(node.config.directorShotId, shotId);

    const edge = result.workflow.edges.find((item) => item.target.nodeId === result.nodeId);
    assert.ok(edge);
    assert.equal(edge.kind, "result");
    assert.equal(edge.source.nodeId, directorNodeId);
});

test("重复 apply 同镜头同通道：原位更新 url，不产生第二份节点或边", () => {
    const { workflow, directorNodeId, scene, shotId } = workflowWithDirector();
    const first = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "preview", "https://cdn/a.png"));
    // 模拟 overlay：把 previewNodeId 指针写回镜头
    const bound: WorkflowDocument = {
        ...first.workflow,
        nodes: first.workflow.nodes.map((node) => node.id === directorNodeId
            ? { ...node, directorScene: { directorSceneId: scene.id, shotId, scene: mergeDirectorOutputPreview(scene, { sceneId: scene.id, shotId, previewNodeId: first.nodeId! })! } }
            : node),
    };

    const second = upsertDirectorRenderNode(bound, directorNodeId, renderInput(shotId, "preview", "https://cdn/b.png"));
    assert.equal(second.appended, false);
    assert.equal(second.nodeId, first.nodeId);
    assert.equal(second.workflow.nodes.length, bound.nodes.length);
    assert.equal(second.workflow.edges.length, bound.edges.length);
    const updated = getWorkflowNode(second.workflow, first.nodeId!)!.content;
    assert.equal(updated && "url" in updated ? updated.url : null, "https://cdn/b.png");
});

test("指针丢失时以 config 三元组兜底命中，依旧原位更新", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const first = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "depth", "https://cdn/d1.png"));
    // 镜头指针从未写入（或旧文档）：find 靠 config 三元组
    const second = upsertDirectorRenderNode(first.workflow, directorNodeId, renderInput(shotId, "depth", "https://cdn/d2.png"));
    assert.equal(second.appended, false);
    assert.equal(second.nodeId, first.nodeId);
    const updated = getWorkflowNode(second.workflow, first.nodeId!)!.content;
    assert.equal(updated && "url" in updated ? updated.url : null, "https://cdn/d2.png");
});

test("result 边缺失时原位更新会补回，不重复建节点", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const first = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "normal", "https://cdn/n1.png"));
    const edgeStripped: WorkflowDocument = {
        ...first.workflow,
        edges: first.workflow.edges.filter((edge) => edge.target.nodeId !== first.nodeId),
    };
    const second = upsertDirectorRenderNode(edgeStripped, directorNodeId, renderInput(shotId, "normal", "https://cdn/n2.png"));
    assert.equal(second.appended, false);
    assert.equal(second.workflow.nodes.length, edgeStripped.nodes.length);
    const edge = second.workflow.edges.find((item) => item.target.nodeId === first.nodeId && item.source.nodeId === directorNodeId);
    assert.ok(edge && edge.kind === "result");
});

test("不同镜头/不同通道各自独立寻址，互不覆盖", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const preview = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "preview"));
    const depth = upsertDirectorRenderNode(preview.workflow, directorNodeId, renderInput(shotId, "depth"));
    const otherShot = upsertDirectorRenderNode(depth.workflow, directorNodeId, renderInput("shot_other", "preview"));
    assert.notEqual(preview.nodeId, depth.nodeId);
    assert.notEqual(preview.nodeId, otherShot.nodeId);
    assert.equal(otherShot.workflow.nodes.filter((node) => node.config.directorRenderType === "preview").length, 2);
});

test("非导演节点/空 URI 不产生任何改动", () => {
    const added = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 });
    const noop = upsertDirectorRenderNode(added.workflow, added.nodeId!, renderInput("s1", "preview"));
    assert.equal(noop.appended, false);
    assert.equal(noop.workflow, added.workflow);

    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const empty = upsertDirectorRenderNode(workflow, directorNodeId, renderInput(shotId, "preview", "  "));
    assert.equal(empty.appended, false);
    assert.equal(empty.workflow, workflow);
});

test("mergeDirectorOutputPreview 三指针槽位独立写入、未提供的保留旧值", () => {
    const scene = createDirectorScene("场景");
    const shotId = scene.activeShotId;
    const merged = mergeDirectorOutputPreview(scene, { sceneId: scene.id, shotId, previewNodeId: "node_p", depthNodeId: "node_d", normalNodeId: "node_n" })!;
    const shot = merged.shots.find((item) => item.id === shotId)!;
    assert.equal(shot.previewNodeId, "node_p");
    assert.equal(shot.depthNodeId, "node_d");
    assert.equal(shot.normalNodeId, "node_n");

    // beauty-only 重 apply：depth/normal 指针不被清掉
    const remerged = mergeDirectorOutputPreview(merged, { sceneId: scene.id, shotId, previewNodeId: "node_p2" })!;
    const reshot = remerged.shots.find((item) => item.id === shotId)!;
    assert.equal(reshot.previewNodeId, "node_p2");
    assert.equal(reshot.depthNodeId, "node_d");
    assert.equal(reshot.normalNodeId, "node_n");
});

test("mergeDirectorOutputPreview 场景或镜头不匹配时返回 null，不触碰任何镜头", () => {
    const scene = createDirectorScene("场景");
    assert.equal(mergeDirectorOutputPreview(scene, { sceneId: "scene_other", shotId: scene.activeShotId, previewNodeId: "x" }), null);
    assert.equal(mergeDirectorOutputPreview(scene, { sceneId: scene.id, shotId: "shot_ghost", previewNodeId: "x" }), null);
});

test("G10：镜头提示词物化为文本节点，同一镜头重复 apply 原位更新", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    const first = upsertDirectorPromptNode(workflow, directorNodeId, { shotId, shotName: "镜头1", prompt: "中景，低机位仰拍" });
    assert.ok(first.appended && first.nodeId);
    const node = getWorkflowNode(first.workflow, first.nodeId)!;
    assert.equal(node.kind, "text");
    assert.equal(getTextContentPlainText(node.content), "中景，低机位仰拍");
    assert.equal(node.config.directorRenderType, "prompt");
    assert.equal(node.config.directorShotId, shotId);
    const edge = first.workflow.edges.find((item) => item.target.nodeId === first.nodeId);
    assert.equal(edge?.source.nodeId, directorNodeId);

    const second = upsertDirectorPromptNode(first.workflow, directorNodeId, { shotId, shotName: "镜头1", prompt: "特写，平视" });
    assert.equal(second.appended, false);
    assert.equal(second.nodeId, first.nodeId);
    assert.equal(second.workflow.nodes.filter((item) => item.kind === "text").length, 1);
    assert.equal(second.workflow.edges.filter((item) => item.target.nodeId === first.nodeId).length, 1);
    assert.equal(getTextContentPlainText(getWorkflowNode(second.workflow, first.nodeId!)!.content), "特写，平视");
});

test("G10：空提示词或非导演节点不写入", () => {
    const { workflow, directorNodeId, shotId } = workflowWithDirector();
    assert.equal(upsertDirectorPromptNode(workflow, directorNodeId, { shotId, shotName: "镜头1", prompt: "  " }).workflow, workflow);
    assert.equal(upsertDirectorPromptNode(workflow, "node_missing" as never, { shotId, shotName: "镜头1", prompt: "x" }).workflow, workflow);
});
