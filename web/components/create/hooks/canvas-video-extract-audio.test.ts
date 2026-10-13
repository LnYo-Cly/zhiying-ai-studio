/** @vitest-environment jsdom */

/** 视频提取音频：成功 spawn 音频节点 + 连线；失败只 banner。 */

import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { addWorkflowNode, createEmptyWorkflow, type WorkflowDocument } from "@/lib/zhiying/workflow-model";
import { attachVideoExtractAudioListener } from "./canvas-video-extract-audio";
import { requestAudioExtract } from "@/lib/zhiying/audio-extract";

vi.mock("@/lib/zhiying/audio-extract", () => ({ requestAudioExtract: vi.fn() }));
vi.mock("@/lib/zhiying/canvas-media-persist", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/lib/zhiying/canvas-media-persist")>();
  return { ...original, toBrowserAssetUrl: (url: string) => url };
});

const requestMock = vi.mocked(requestAudioExtract);
let detach: (() => void) | null = null;

afterEach(() => {
  detach?.();
  detach = null;
  requestMock.mockReset();
});

function videoWorkflow(): WorkflowDocument {
  let workflow = createEmptyWorkflow();
  workflow = addWorkflowNode(workflow, "video", { x: 100, y: 100 }).workflow;
  const id = workflow.nodes.at(-1)!.id;
  return {
    ...workflow,
    nodes: workflow.nodes.map((node) => node.id === id
      ? { ...node, title: "片", content: { kind: "video" as const, videoUrl: "https://cdn/a.mp4", assetIds: ["asset_v"] } }
      : node),
  };
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

test("成功：spawn 音频节点 + 参考边 + 成功 banner", async () => {
  const workflow = videoWorkflow();
  const sourceId = workflow.nodes[0].id;
  let current = workflow;
  const banners: string[] = [];
  requestMock.mockResolvedValue({ assetId: "ast_audio", deliveryUrl: "/api/dl/audio.wav" });
  detach = attachVideoExtractAudioListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: (message) => banners.push(message),
  });
  window.dispatchEvent(new CustomEvent("zhiying:video-extract-audio", { detail: { nodeId: sourceId, assetId: "asset_v" } }));
  await flush();
  assert.equal(requestMock.mock.calls[0]![0], "asset_v");
  const audio = current.nodes.find((node) => node.kind === "audio");
  assert.ok(audio, "应创建音频节点");
  assert.equal(audio.content?.kind, "audio");
  assert.ok(current.edges.some((e) => e.source.nodeId === audio.id && e.target.nodeId === sourceId), "应连 audio→video 参考边（voice 槽）");
  assert.match(banners.join(""), /已提取音频并创建音频节点/);
});

test("失败：banner 报错且不建节点", async () => {
  const workflow = videoWorkflow();
  const sourceId = workflow.nodes[0].id;
  let current = workflow;
  const banners: string[] = [];
  requestMock.mockRejectedValue(new Error("ffmpeg 不可用，无法提取音频"));
  detach = attachVideoExtractAudioListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: (message) => banners.push(message),
  });
  window.dispatchEvent(new CustomEvent("zhiying:video-extract-audio", { detail: { nodeId: sourceId, assetId: "asset_v" } }));
  await flush();
  assert.equal(current.nodes.length, 1);
  assert.match(banners.join(""), /提取音频失败/);
});

test("无 deliveryUrl：banner 存储错误且不建节点", async () => {
  const workflow = videoWorkflow();
  const sourceId = workflow.nodes[0].id;
  let current = workflow;
  const banners: string[] = [];
  requestMock.mockResolvedValue({ assetId: "ast_audio", deliveryUrl: "" });
  detach = attachVideoExtractAudioListener({
    workflow,
    setWorkflow: (updater) => { current = typeof updater === "function" ? updater(current) : updater; },
    setBanner: (message) => banners.push(message),
  });
  window.dispatchEvent(new CustomEvent("zhiying:video-extract-audio", { detail: { nodeId: sourceId, assetId: "asset_v" } }));
  await flush();
  assert.equal(current.nodes.length, 1);
  assert.match(banners.join(""), /未返回可访问地址/);
});
