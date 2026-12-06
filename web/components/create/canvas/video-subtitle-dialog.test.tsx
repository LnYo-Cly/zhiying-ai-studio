/** @vitest-environment jsdom */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { Transcript } from "@/lib/zhiying/transcription";
import { activeSubtitleSegment, VideoSubtitleDialog } from "./video-subtitle-dialog";

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const FIXTURE: Transcript = {
  assetId: "asset_v",
  model: "mock-asr",
  language: "zh",
  duration: 10,
  segments: [
    { id: "s1", start: 0, end: 3, text: "第一句" },
    { id: "s2", start: 3, end: 6, text: "第二句" },
  ],
  createdAt: "2026-10-12T00:00:00Z",
  updatedAt: "2026-10-12T00:00:00Z",
};

const io = {
  fetchTranscript: async () => FIXTURE,
  runTranscription: async () => FIXTURE,
};

let host: HTMLDivElement | null = null;
let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  host = null;
  root = null;
  document.body.innerHTML = "";
});

function videoNode(): WorkflowNode {
  const workflow = addWorkflowNode(createEmptyWorkflow(), "video", { x: 100, y: 100 }).workflow;
  const node = workflow.nodes.at(-1)!;
  return { ...node, title: "片", content: { kind: "video", videoUrl: "https://cdn/a.mp4", assetIds: ["asset_v"] } };
}

async function mountDialog(node: WorkflowNode = videoNode()) {
  const onClose = vi.fn();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => {
    root!.render(<VideoSubtitleDialog node={node} onClose={onClose} io={io} />);
    await new Promise((resolve) => setTimeout(resolve, 30));
  });
  const dialog = document.querySelector("[data-video-subtitle-dialog]");
  assert(dialog, "expected subtitle dialog");
  return { dialog, onClose };
}

test("activeSubtitleSegment 按时间命中段", () => {
  assert.equal(activeSubtitleSegment(FIXTURE.segments, 1)?.id, "s1");
  assert.equal(activeSubtitleSegment(FIXTURE.segments, 3)?.id, "s2");
  assert.equal(activeSubtitleSegment(FIXTURE.segments, 9), undefined);
});

test("dialog 渲染预览 + 转写段 + 可用导出", async () => {
  const { dialog } = await mountDialog();
  expect(dialog.querySelector("[data-subtitle-preview]")).not.toBeNull();
  expect(dialog.textContent ?? "").toContain("第一句");
  expect(dialog.textContent ?? "").toContain("第二句");
  const exportBtn = dialog.querySelector<HTMLButtonElement>("[data-subtitle-export]");
  assert(exportBtn, "missing export button");
  expect(exportBtn.disabled).toBe(false);
  const header = dialog.querySelector("header");
  assert(header, "missing dialog header");
  expect(header.classList.contains("pr-12")).toBe(true);
});

test("timeupdate 驱动叠层显示当前段", async () => {
  const { dialog } = await mountDialog();
  const video = dialog.querySelector("video")!;
  Object.defineProperty(video, "currentTime", { value: 4, configurable: true });
  await act(async () => {
    video.dispatchEvent(new Event("timeupdate", { bubbles: true }));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(dialog.querySelector("[data-subtitle-overlay]")?.textContent).toBe("第二句");
});

test("导出写 SRT blob 并触发下载", async () => {
  const { dialog } = await mountDialog();
  const seen: Blob[] = [];
  const realCreate = URL.createObjectURL;
  const realRevoke = URL.revokeObjectURL;
  URL.createObjectURL = ((blob: Blob) => { seen.push(blob); return "blob:mock"; }) as typeof URL.createObjectURL;
  URL.revokeObjectURL = (() => {}) as typeof URL.revokeObjectURL;
  try {
    const exportBtn = dialog.querySelector<HTMLButtonElement>("[data-subtitle-export]")!;
    await act(async () => { exportBtn.click(); });
    assert.equal(seen.length, 1);
    const text = await seen[0].text();
    assert.ok(text.includes("00:00:00,000 --> 00:00:03,000"), text);
    assert.ok(text.includes("第一句"), text);
  } finally {
    URL.createObjectURL = realCreate;
    URL.revokeObjectURL = realRevoke;
  }
});

test("无 assetId 时给提示不挂面板", async () => {
  const node = { ...videoNode(), content: { kind: "video" as const, videoUrl: "https://cdn/a.mp4" } };
  const { dialog } = await mountDialog(node);
  expect(dialog.textContent ?? "").toContain("尚未入库");
  expect(dialog.querySelector("[data-transcript-panel]")).toBeNull();
  const exportBtn = dialog.querySelector<HTMLButtonElement>("[data-subtitle-export]")!;
  expect(exportBtn.disabled).toBe(true);
});
