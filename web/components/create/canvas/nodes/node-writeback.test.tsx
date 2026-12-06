/** @vitest-environment jsdom */

/**
 * 写回缺口的叶子层验收：宿主把事件结果写回 content 后，叶子 DOM 必须跟随。
 *
 * 这一层此前只有 hook/纯函数测试，没有任何测试真正挂载叶子组件，
 * 因此「写回后画布上看得到」只能靠人工浏览器确认——这里把它补成单测。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type NodeContent, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import { BATCH_TABLE_INTENT_EVENT, type BatchTableIntentDetail } from "@/lib/zhiying/batch-table-node";
import { BatchTableNodeLeaf } from "./script-batch/batch-table-node-leaf";
import { ConfigNodeLeaf } from "./skill-config/config-node-leaf";
import { MediaConversionNode } from "./media/media-conversion-node";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// jsdom 未实现 object URL；叶子在挂载/卸载时会回收 blob 地址，这里补最小桩。
if (typeof URL.createObjectURL !== "function") {
  Object.assign(URL, { createObjectURL: () => "blob:jsdom/stub", revokeObjectURL: () => {} });
}

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

function render(node: React.ReactNode): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(node));
  hosts.push({ host, root });
  return host;
}

function rerender(host: HTMLDivElement, node: React.ReactNode) {
  const entry = hosts.find((item) => item.host === host)!;
  act(() => entry.root.render(node));
}

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

function makeNode(kind: Parameters<typeof addWorkflowNode>[1], content?: NodeContent): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), kind, { x: 0, y: 0 }, content ? { content } : {});
  return result.workflow.nodes.at(-1)!;
}

const noop = () => {};

function rowsOf(statuses: Array<"idle" | "running" | "succeeded" | "failed">) {
  return statuses.map((status, index) => ({
    id: `row_${index}`,
    enabled: true,
    prompt: `提示词 ${index}`,
    status,
  }));
}

function batchTableNode(statuses: Array<"idle" | "running" | "succeeded" | "failed">) {
  return makeNode("batch-table", {
    kind: "batch-table",
    data: { columns: [], concurrency: 2, rows: rowsOf(statuses) },
  } as NodeContent);
}

// ---------- batch-table：宿主写回后的行状态必须落到 DOM ----------

test("batch-table 叶子按 content.rows 渲染行状态", () => {
  const host = render(<BatchTableNodeLeaf node={batchTableNode(["succeeded", "failed", "idle"])} onTryAction={noop} />);
  const rows = [...host.querySelectorAll("[data-batch-row]")];
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map((row) => row.getAttribute("data-row-status")), ["succeeded", "failed", "idle"]);
  const failedAlert = host.querySelector('[data-row-status="failed"] [role="alert"]');
  assert.ok(failedAlert?.classList.contains("text-accent-danger"), "失败文案应使用画布语义错误色");
  assert.ok(host.querySelector('button[aria-label="运行全部启用行"]'), "工具条图标按钮应具备 aria-label");
  const promptInput = host.querySelector<HTMLInputElement>('input[placeholder="填写提示词"]');
  assert.ok(promptInput?.classList.contains("focus:ring-1"), "行内提示词输入应具备聚焦反馈");
});

test("batch-table 宿主写回新状态后 DOM 跟随（idle→running、failed→succeeded）", () => {
  const host = render(<BatchTableNodeLeaf node={batchTableNode(["running", "failed", "idle"])} onTryAction={noop} />);
  rerender(host, <BatchTableNodeLeaf node={batchTableNode(["running", "succeeded", "running"])} onTryAction={noop} />);
  const statuses = [...host.querySelectorAll("[data-batch-row]")].map((row) => row.getAttribute("data-row-status"));
  assert.deepEqual(statuses, ["running", "succeeded", "running"]);
});

test("batch-table「仅重试失败」只把失败行 id 放进 intent", () => {
  const host = render(<BatchTableNodeLeaf node={batchTableNode(["succeeded", "failed", "failed"])} onTryAction={noop} />);
  const captured: BatchTableIntentDetail[] = [];
  const listener = (event: Event) => captured.push((event as CustomEvent<BatchTableIntentDetail>).detail);
  window.addEventListener(BATCH_TABLE_INTENT_EVENT, listener);
  const retry = [...host.querySelectorAll("button")].find((button) => (button.getAttribute("title") ?? "").includes("仅重试"));
  assert.ok(retry, "应渲染「仅重试失败」按钮");
  act(() => (retry as HTMLButtonElement).click());
  window.removeEventListener(BATCH_TABLE_INTENT_EVENT, listener);
  assert.equal(captured.length, 1);
  assert.deepEqual(captured[0]!.intent, { type: "run", rowIds: ["row_1", "row_2"] });
});

test("batch-table 无行时呈现空态", () => {
  const host = render(<BatchTableNodeLeaf node={makeNode("batch-table", { kind: "batch-table", data: { columns: [], concurrency: 2, rows: [] } } as NodeContent)} onTryAction={noop} />);
  assert.ok(host.querySelector("[data-batch-table-empty]"));
});

// ---------- config：刷新后 lastSubmission 仍可见 ----------

function configNode(data: Record<string, unknown>) {
  return makeNode("config", { kind: "config", data } as NodeContent);
}

test("config 无配置时呈现空态", () => {
  const host = render(<ConfigNodeLeaf node={configNode({})} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-config-node-leaf]")?.getAttribute("data-config-node-leaf"), "empty");
});

test("config 写回 succeeded 快照后渲染成功态与资产数", () => {
  const host = render(<ConfigNodeLeaf node={configNode({ modality: "image", lastSubmission: { submissionId: "sub_1", status: "succeeded", assetIds: ["a1", "a2"] } })} onTryAction={noop} />);
  const status = host.querySelector("[data-config-node-status]");
  assert.equal(status?.getAttribute("data-config-node-status"), "succeeded");
  assert.match(host.textContent ?? "", /2/);
});

test("config 写回 failed 快照后渲染失败态与原因", () => {
  const host = render(<ConfigNodeLeaf node={configNode({ modality: "image", prompt: "雨夜霓虹", lastSubmission: { submissionId: "sub_2", status: "failed", error: "渠道未配置" } })} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-config-node-status]")?.getAttribute("data-config-node-status"), "failed");
  assert.match(host.textContent ?? "", /渠道未配置/);
  const promptBox = host.querySelector("[data-config-node-prompt]");
  assert.ok(promptBox?.classList.contains("text-ink-soft"), "提示词预览应具清晰可读对比度");
});

test("config 在途态由 node.status 驱动，渲染生成中", () => {
  const node = configNode({ modality: "image", lastSubmission: { submissionId: "sub_3", status: "running" } });
  const host = render(<ConfigNodeLeaf node={{ ...node, status: "generating" }} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-config-node-status]")?.getAttribute("data-config-node-status"), "generating");
});

test("config 持久化的在途快照不谎报成功（终态缺失时不渲成功/失败）", () => {
  const host = render(<ConfigNodeLeaf node={configNode({ modality: "image", lastSubmission: { submissionId: "sub_4", status: "running" } })} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-config-node-status]"), null);
});

// ---------- media-conversion：产物与上游输入写回后刷新可见 ----------

function conversionNode(data: Record<string, unknown>) {
  return makeNode("media-conversion", { kind: "media-conversion", data } as NodeContent);
}

test("media-conversion 无输入无产物时为空态", () => {
  const host = render(<MediaConversionNode node={conversionNode({})} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-media-conversion-node]")?.getAttribute("data-conversion-phase"), "empty");
});

test("media-conversion 持久化产物直接恢复成功态（刷新不丢）", () => {
  const host = render(<MediaConversionNode node={conversionNode({ output: { kind: "image", url: "https://cdn.example.test/out.png", name: "out.png", mimeType: "image/png" } })} onTryAction={noop} />);
  const root = host.querySelector("[data-media-conversion-node]");
  assert.equal(root?.getAttribute("data-conversion-phase"), "success");
  assert.ok(host.querySelector("[data-conversion-success]"));
  assert.match(host.textContent ?? "", /out\.png|下载/);
});

test("media-conversion 上游输入写回 content.data.input 后进入就绪态", () => {
  const host = render(<MediaConversionNode node={conversionNode({ input: { kind: "image", url: "https://cdn.example.test/src.png", name: "素材图" } })} onTryAction={noop} />);
  assert.equal(host.querySelector("[data-media-conversion-node]")?.getAttribute("data-conversion-phase"), "ready");
  assert.ok(host.querySelector("[data-conversion-ready]"));
  assert.match(host.textContent ?? "", /素材图/);
});

test("media-conversion 输入 kind 决定可选输出格式（视频才有视频格式）", () => {
  const video = render(<MediaConversionNode node={conversionNode({ input: { kind: "video", url: "https://cdn.example.test/src.mp4", name: "片段" } })} onTryAction={noop} />);
  const options = [...video.querySelectorAll("option")].map((option) => option.textContent?.trim());
  assert.ok(options.includes("MP4"), `视频输入应含 MP4，实际 ${options.join("/")}`);
  const image = render(<MediaConversionNode node={conversionNode({ input: { kind: "image", url: "https://cdn.example.test/src.png", name: "素材图" } })} onTryAction={noop} />);
  const imageOptions = [...image.querySelectorAll("option")].map((option) => option.textContent?.trim());
  assert.ok(!imageOptions.includes("MP4"), `图片输入不应含 MP4，实际 ${imageOptions.join("/")}`);
});

void vi;
