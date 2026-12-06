/** @vitest-environment jsdom */

// Y7-PR3 批量审批卡：全选/逐项取消/改模型/改数量、提交体只带 index+selected+modelId+spec、
// 空选择等同拒绝、quote 过期/硬错误/积分不足三种提示，以及有硬错误的项不能提交。

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { AgentPreviewTask } from "./agent-preview-task";
import type { AgentOperationPreview } from "@/lib/zhiying/agent-operation-model";
import type { BatchQuote, ModelCatalogItem } from "@/lib/zhiying/studio-agent/types";
import { listComposerModels } from "@/lib/zhiying/studio-agent/composer-client";
import { quoteApproval } from "@/lib/zhiying/studio-agent/client";

vi.mock("@/lib/zhiying/studio-agent/composer-client", () => ({ listComposerModels: vi.fn() }));
vi.mock("@/lib/zhiying/studio-agent/client", () => ({ quoteApproval: vi.fn(), deliverApproval: vi.fn() }));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
Element.prototype.scrollIntoView ??= () => {};

const VIDEO_MODELS: ModelCatalogItem[] = [
  { id: "m-video-a", modality: "video", providerId: "agnes", protocol: "provider_native", displayName: "视频模型 A", supportsVision: false, supportsTools: false, enabled: true, creditCost: 10, composerCapabilities: { supportedOperations: ["generate"], supportedReferenceSlots: ["text", "image"], parameterSchema: { video: { aspectRatio: { enum: ["9:16", "16:9"] }, durationSeconds: { type: "integer", min: 3, max: 10 } } } } },
  { id: "m-video-b", modality: "video", providerId: "agnes", protocol: "provider_native", displayName: "视频模型 B", supportsVision: false, supportsTools: false, enabled: true, creditCost: 20, composerCapabilities: { supportedOperations: ["generate"], supportedReferenceSlots: ["text", "image"], parameterSchema: { video: { aspectRatio: { enum: ["9:16", "16:9"] } } } } },
  { id: "m-video-byok", modality: "video", providerId: "byok-agnes", protocol: "provider_native", displayName: "视频模型 BYOK", supportsVision: false, supportsTools: false, enabled: true, credentialReady: false, metadata: { catalogScope: "user" } },
];

type WaitItem = {
  modality: "image" | "video";
  modelId: string;
  prompt: string;
  spec: Record<string, unknown>;
  referenceAssetIds?: string[];
};

const WAIT_ITEMS: WaitItem[] = [
  { modality: "video", modelId: "m-video-a", prompt: "雨夜街道，主角回头", spec: { aspectRatio: "9:16", durationSeconds: 5, count: 1 }, referenceAssetIds: ["asset_1"] },
  { modality: "video", modelId: "m-video-a", prompt: "雨伞下的手", spec: { aspectRatio: "9:16", count: 2 } },
];

function batchPreview(items: WaitItem[] = WAIT_ITEMS): AgentOperationPreview {
  return {
    id: "approval_wait_1",
    waitId: "wait_1",
    toolName: "request_generation",
    status: "pending",
    createdAt: "2026-11-20T00:00:00Z",
    text: "",
    operations: [{
      id: "approval_op_wait_1",
      kind: "generate-video",
      title: "生成视频",
      summary: "",
      confirmRequired: true,
      payload: { items },
    }],
  };
}

let host: HTMLDivElement | null = null;
let root: Root | null = null;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(listComposerModels).mockImplementation(async (modality) =>
    modality === "video" ? VIDEO_MODELS : []);
  vi.mocked(quoteApproval).mockReset();
  vi.mocked(quoteApproval).mockImplementation(async (_sessionId, _waitId, body) => quoteFor(body.items));
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  host = null;
  vi.useRealTimers();
});

function quoteFor(items: Array<{ index: number; selected: boolean; modelId?: string; spec?: Record<string, unknown> }>, warnings: string[] = []): BatchQuote {
  const priced = items.map((item) => ({
    index: item.index,
    selected: item.selected,
    modelId: item.modelId,
    spec: item.spec,
    count: Number(item.spec?.count ?? 1),
    estimatedCredits: 10,
  }));
  const selected = priced.filter((item) => item.selected);
  return {
    ok: true,
    waitId: "wait_1",
    quoteId: "quote_1",
    expiresAt: new Date(Date.now() + 300_000).toISOString(),
    items: priced,
    totalCredits: selected.length * 10,
    balance: 1000,
    warnings,
  };
}

async function flush(ms = 0) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}

let onSubmit: ReturnType<typeof vi.fn>;

function render(preview: AgentOperationPreview = batchPreview()) {
  onSubmit = vi.fn().mockResolvedValue(undefined);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => root!.render(<AgentPreviewTask preview={preview} onApply={() => {}} onCancel={() => {}} sessionId="s1" onSubmitBatch={onSubmit} />));
}

const item = (index: number) => document.querySelector<HTMLElement>(`[data-batch-item="${index}"]`)!;
const button = (selector: string) => document.querySelector<HTMLButtonElement>(selector)!;
const submitButton = () => button("[data-batch-submit]");
const click = async (element: HTMLElement) => { act(() => element.click()); await flush(0); };

test("默认全选：展示每一项的模型与提示词，提交体只带 index/selected/modelId/spec 与 quoteId", async () => {
  render();
  await flush(0);
  expect(document.querySelectorAll(`input[data-batch-select]`)).toHaveLength(2);
  expect([...document.querySelectorAll<HTMLInputElement>("input[data-batch-select]")].every((input) => input.checked)).toBe(true);
  expect(item(0).textContent).toContain("雨夜街道，主角回头");
  // 提示词只读：没有可编辑控件承载它。
  expect(item(0).querySelector("textarea")).toBeNull();
  expect(quoteApproval).toHaveBeenCalledWith("s1", "wait_1", {
    items: [
      { index: 0, selected: true, modelId: "m-video-a", spec: { aspectRatio: "9:16", durationSeconds: 5, count: 1 } },
      { index: 1, selected: true, modelId: "m-video-a", spec: { aspectRatio: "9:16", count: 2 } },
    ],
  });
  await click(submitButton());
  expect(onSubmit).toHaveBeenCalledWith({
    decision: "approve",
    quoteId: "quote_1",
    items: [
      { index: 0, selected: true, modelId: "m-video-a", spec: { aspectRatio: "9:16", durationSeconds: 5, count: 1 } },
      { index: 1, selected: true, modelId: "m-video-a", spec: { aspectRatio: "9:16", count: 2 } },
    ],
  });
  const [body] = onSubmit.mock.calls[0];
  expect(JSON.stringify(body)).not.toContain("prompt");
  expect(JSON.stringify(body)).not.toContain("referenceAssetIds");
});

test("全选开关：取消全选后逐项都不选，再全选恢复", async () => {
  render();
  await flush(0);
  await click(document.querySelector<HTMLElement>("[data-batch-select-all]")!);
  expect([...document.querySelectorAll<HTMLInputElement>("input[data-batch-select]")].every((input) => !input.checked)).toBe(true);
  await click(document.querySelector<HTMLElement>("[data-batch-select-all]")!);
  expect([...document.querySelectorAll<HTMLInputElement>("input[data-batch-select]")].every((input) => input.checked)).toBe(true);
});

test("取消一项：该项 selected=false 进入 quote，提交体同样如实反映", async () => {
  render();
  await flush(0);
  await click(item(1).querySelector<HTMLElement>("input[data-batch-select]")!);
  await flush(300);
  expect(vi.mocked(quoteApproval).mock.calls.at(-1)?.[2]).toEqual({
    items: [
      { index: 0, selected: true, modelId: "m-video-a", spec: { aspectRatio: "9:16", durationSeconds: 5, count: 1 } },
      { index: 1, selected: false, modelId: "m-video-a", spec: { aspectRatio: "9:16", count: 2 } },
    ],
  });
  expect(document.body.textContent).toContain("已选 1/2");
  await click(submitButton());
  expect(onSubmit.mock.calls[0][0].items[1]).toEqual({ index: 1, selected: false, modelId: "m-video-a", spec: { aspectRatio: "9:16", count: 2 } });
});

test("改模型：可选项只有同模态且 BYOK 就绪的模型，改后 quote 用新模型重算", async () => {
  render();
  await flush(0);
  await click(item(0).querySelector<HTMLElement>("[data-model-picker-trigger]")!);
  await flush(0);
  const names = [...document.querySelectorAll<HTMLElement>("[data-model-item]")].map((row) => row.getAttribute("data-model-item"));
  expect(names).toEqual(["m-video-a", "m-video-b"]);
  expect(document.querySelector('[data-model-item="m-video-byok"]')).toBeNull();
  await click(document.querySelector<HTMLElement>('[data-model-item="m-video-b"]')!);
  await flush(300);
  expect(vi.mocked(quoteApproval).mock.calls.at(-1)?.[2].items[0]).toEqual({
    index: 0, selected: true, modelId: "m-video-b", spec: { aspectRatio: "9:16", durationSeconds: 5, count: 1 },
  });
  await click(submitButton());
  expect(onSubmit.mock.calls[0][0].items[0].modelId).toBe("m-video-b");
});

test("改数量：count 写进 quote 与提交体，总积分随选中项变化", async () => {
  render();
  await flush(0);
  expect(document.querySelector("[data-batch-total]")?.textContent).toContain("20");
  await click(item(0).querySelector<HTMLElement>('[data-batch-count="3"]')!);
  await flush(300);
  expect(vi.mocked(quoteApproval).mock.calls.at(-1)?.[2].items[0].spec).toEqual({ aspectRatio: "9:16", durationSeconds: 5, count: 3 });
  await click(submitButton());
  expect(onSubmit.mock.calls[0][0].items[0].spec).toEqual({ aspectRatio: "9:16", durationSeconds: 5, count: 3 });
});

test("全部取消：等同拒绝并说明，不再报价也不提交空批", async () => {
  render();
  await flush(0);
  const callsAfterMount = vi.mocked(quoteApproval).mock.calls.length;
  await click(item(0).querySelector<HTMLElement>("input[data-batch-select]")!);
  await click(item(1).querySelector<HTMLElement>("input[data-batch-select]")!);
  await flush(300);
  expect(document.querySelector("[data-batch-empty-selection]")?.textContent).toContain("将按拒绝处理");
  expect(vi.mocked(quoteApproval).mock.calls.length).toBe(callsAfterMount);
  expect(submitButton().disabled).toBe(false);
  expect(submitButton().textContent).toContain("拒绝");
  await click(submitButton());
  expect(onSubmit).toHaveBeenCalledWith({ decision: "reject", note: "用户没有选择任何生成项" });
});

test("拒绝可以填写备注", async () => {
  render();
  await flush(0);
  await click(button("[data-batch-reject]"));
  const note = document.querySelector<HTMLTextAreaElement>("[data-batch-note]")!;
  act(() => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(note, "第二条模型换便宜一点");
    note.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await flush(0);
  await click(button("[data-batch-reject-confirm]"));
  expect(onSubmit).toHaveBeenCalledWith({ decision: "reject", note: "第二条模型换便宜一点" });
});

test("quote 过期：提示重新报价并禁止提交，重新报价后恢复", async () => {
  vi.mocked(quoteApproval).mockImplementation(async (_sessionId, _waitId, body) => ({
    ...quoteFor(body.items),
    expiresAt: new Date(Date.now() + 5_000).toISOString(),
  }));
  render();
  await flush(0);
  expect(submitButton().disabled).toBe(false);
  await flush(6_000);
  expect(document.querySelector("[data-batch-quote-expired]")?.textContent).toContain("报价已过期");
  expect(submitButton().disabled).toBe(true);
  const calls = vi.mocked(quoteApproval).mock.calls.length;
  await click(button("[data-batch-requote]"));
  await flush(0);
  expect(vi.mocked(quoteApproval).mock.calls.length).toBe(calls + 1);
  expect(submitButton().disabled).toBe(false);
});

test("硬错误：模型不可用的项标出错误且整批不能提交，取消勾选后可提交", async () => {
  vi.mocked(quoteApproval).mockRejectedValueOnce(Object.assign(
    new Error("item 0: model is not enabled: m-video-a"),
    { status: 422, code: "GENERATION_PREFLIGHT_FAILED" },
  ));
  render();
  await flush(0);
  const itemError = item(0).querySelector("[data-batch-item-error]");
  expect(itemError?.textContent).toContain("model is not enabled");
  expect(itemError?.getAttribute("role")).toBe("alert");
  expect(submitButton().disabled).toBe(true);
  await click(item(0).querySelector<HTMLElement>("input[data-batch-select]")!);
  await flush(300);
  expect(item(0).querySelector("[data-batch-item-error]")).toBeNull();
  expect(submitButton().disabled).toBe(false);
});

test("积分不足只是 warning：给出提示但仍可提交", async () => {
  vi.mocked(quoteApproval).mockImplementation(async (_sessionId, _waitId, body) => quoteFor(body.items, ["积分不足：预计需要 20，当前余额 5"]));
  render();
  await flush(0);
  expect(document.querySelector("[data-batch-warning]")?.textContent).toContain("积分不足");
  expect(submitButton().disabled).toBe(false);
});

test("提交进行中锁定批准/拒绝/全选按钮防止重复提交，失败后以 alert 展示错误", async () => {
  render();
  await flush(0);
  let rejectSubmit!: (reason?: unknown) => void;
  onSubmit.mockImplementationOnce(() => new Promise<void>((_, reject) => { rejectSubmit = reject; }));

  act(() => submitButton().click());
  expect(submitButton().disabled).toBe(true);
  expect(button("[data-batch-reject]").disabled).toBe(true);
  expect(document.querySelector<HTMLInputElement>("[data-batch-select-all]")!.disabled).toBe(true);

  await act(async () => { rejectSubmit(new Error("网络异常，请重试")); });
  expect(submitButton().disabled).toBe(false);
  expect(button("[data-batch-reject]").disabled).toBe(false);
  const submitErr = document.querySelector("[data-batch-submit-error]");
  expect(submitErr?.getAttribute("role")).toBe("alert");
  expect(submitErr?.textContent).toContain("网络异常，请重试");
});

test("全部不选按拒绝提交失败时同样展示 submitError alert", async () => {
  render();
  await flush(0);
  onSubmit.mockRejectedValueOnce(new Error("会话已失效"));
  await click(document.querySelector<HTMLElement>("[data-batch-select-all]")!);
  await flush(0);
  await click(submitButton());
  const submitErr = document.querySelector("[data-batch-submit-error]");
  expect(submitErr?.getAttribute("role")).toBe("alert");
  expect(submitErr?.textContent).toContain("会话已失效");
});
