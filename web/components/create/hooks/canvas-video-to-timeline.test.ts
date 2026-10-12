/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { afterEach, test } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { attachVideoToTimelineListener } from "./canvas-video-to-timeline";

let detach: (() => void) | null = null;
afterEach(() => {
  detach?.();
  detach = null;
});

function videoWorkflow(): WorkflowDocument {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "video", { x: 100, y: 100 }).workflow;
  const id = workflow.nodes.at(-1)!.id;
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === id
      ? { ...node, content: { kind: "video" as const, videoUrl: "https://cdn/a.mp4" } }
      : node),
  };
}

test("有视频 → 建 smart-clip + 连参考边 + banner 指引", () => {
  const workflow = videoWorkflow();
  const sourceId = workflow.nodes[0].id;
  let current = workflow;
  const banners: string[] = [];
  detach = attachVideoToTimelineListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: (message) => banners.push(message),
  });
  window.dispatchEvent(new CustomEvent("zhiying:video-to-timeline", { detail: { nodeId: sourceId } }));
  const clip = current.nodes.find((node) => node.kind === "smart-clip");
  assert.ok(clip, "应创建 smart-clip 节点");
  assert.ok(current.edges.some((edge) => edge.source.nodeId === sourceId && edge.target.nodeId === clip.id), "应连源边");
  assert.match(banners.join(""), /智能剪辑/);
});

test("无视频内容 → 只 banner 不建节点", () => {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "video", { x: 100, y: 100 }).workflow;
  const sourceId = workflow.nodes[0].id;
  let current = workflow;
  const banners: string[] = [];
  detach = attachVideoToTimelineListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: (message) => banners.push(message),
  });
  window.dispatchEvent(new CustomEvent("zhiying:video-to-timeline", { detail: { nodeId: sourceId } }));
  assert.equal(current.nodes.length, 1);
  assert.match(banners.join(""), /没有可用视频/);
});
