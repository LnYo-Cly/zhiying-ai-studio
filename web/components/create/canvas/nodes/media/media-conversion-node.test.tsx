/** @vitest-environment jsdom */

/**
 * media-conversion 节点的交互回调回归（此前函数覆盖 4.3%）。
 *
 * 走图片路径：图片转换用我们自己的 convertImageBlob，不触发 mediabunny 真实解码，
 * 因此能在 jsdom 里覆盖「选文件 → 就绪 → 开始转换 → 成功/失败/取消」全部分支。
 * 视频路径依赖 mediabunny 真实解码，属真机验收，这里不覆盖。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import { addWorkflowNode, createEmptyWorkflow, type WorkflowNode } from "@/lib/zhiying/workflow-model";
import type { MediaConversionDoneDetail } from "@/lib/zhiying/media-conversion";

const convertImageBlobMock = vi.fn<(blob: Blob, format: string) => Promise<Blob>>();

vi.mock("@/lib/zhiying/media-conversion", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/zhiying/media-conversion")>();
  return { ...actual, convertImageBlob: (blob: Blob, format: string) => convertImageBlobMock(blob, format) };
});

const { MediaConversionNode } = await import("./media-conversion-node");
const { MEDIA_CONVERSION_DONE_EVENT } = await import("@/lib/zhiying/media-conversion");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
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

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

beforeEach(() => { convertImageBlobMock.mockReset(); });

function conversionNode(): WorkflowNode {
  const result = addWorkflowNode(createEmptyWorkflow(), "media-conversion", { x: 0, y: 0 });
  return result.workflow.nodes.at(-1)!;
}

const phaseOf = (host: HTMLElement) =>
  host.querySelector("[data-media-conversion-node]")?.getAttribute("data-conversion-phase");
const byLabel = (host: HTMLElement, label: string) => host.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;
const btn = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes(text)) as HTMLButtonElement | undefined;

function pickFile(host: HTMLElement, file: File) {
  const input = host.querySelector('input[type="file"]') as HTMLInputElement;
  Object.defineProperty(input, "files", { value: [file], configurable: true });
  act(() => { input.dispatchEvent(new Event("change", { bubbles: true })); });
}

function captureDone() {
  const details: MediaConversionDoneDetail[] = [];
  const listener = (event: Event) => details.push((event as CustomEvent<MediaConversionDoneDetail>).detail);
  window.addEventListener(MEDIA_CONVERSION_DONE_EVENT, listener);
  return { details, stop: () => window.removeEventListener(MEDIA_CONVERSION_DONE_EVENT, listener) };
}

// ---------- 空态与选文件 ----------

test("空态渲染选择入口，点击触发隐藏文件选择器", () => {
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  assert.equal(phaseOf(host), "empty");
  const input = host.querySelector('input[type="file"]') as HTMLInputElement;
  assert.ok(input, "应有文件选择器");
  const clickSpy = vi.spyOn(input, "click");
  act(() => { btn(host, "选择本地文件")!.click(); });
  assert.equal(clickSpy.mock.calls.length, 1);
});

test("选择不支持的类型时给出错误态而非静默忽略", () => {
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "notes.txt", { type: "text/plain" }));
  assert.equal(phaseOf(host), "error");
  assert.match(host.textContent ?? "", /仅支持图片或视频文件/);
});

test("选择图片文件后进入就绪态并显示文件名与格式选项", () => {
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "shot.png", { type: "image/png" }));
  assert.equal(phaseOf(host), "ready");
  assert.match(host.textContent ?? "", /shot\.png/);
  const select = host.querySelector("select");
  assert.ok(select, "应有输出格式选择");
  assert.equal(select!.classList.contains("bg-surface-input/80"), true, "格式下拉框应使用浅对比输入底色");
  assert.equal(select!.classList.contains("border-line"), true);
});

// ---------- 转换成功 / 失败 / 取消 ----------

test("图片转换成功：派发 succeeded 事件并进入成功态", async () => {
  convertImageBlobMock.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  const node = conversionNode();
  const host = render(<MediaConversionNode node={node} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "shot.png", { type: "image/png" }));
  const done = captureDone();
  await act(async () => { btn(host, "开始转换")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  done.stop();
  assert.equal(phaseOf(host), "success");
  assert.equal(done.details.length, 1);
  assert.equal(done.details[0]!.status, "succeeded");
  assert.equal(done.details[0]!.nodeId, node.id);
});

test("图片转换失败：派发 failed 事件并呈现错误态，不谎报成功", async () => {
  convertImageBlobMock.mockRejectedValue(new Error("解码失败"));
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "shot.png", { type: "image/png" }));
  const done = captureDone();
  await act(async () => { btn(host, "开始转换")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  done.stop();
  assert.equal(phaseOf(host), "error");
  assert.equal(done.details[0]!.status, "failed");
  assert.match(String(done.details[0]!.error), /解码失败/);
});

test("取消转换：派发 cancelled 事件并回到就绪态", async () => {
  const { ConversionCanceledError } = await import("mediabunny");
  convertImageBlobMock.mockRejectedValue(new ConversionCanceledError());
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "shot.png", { type: "image/png" }));
  const done = captureDone();
  await act(async () => { btn(host, "开始转换")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  done.stop();
  assert.equal(done.details[0]!.status, "cancelled");
  assert.equal(phaseOf(host), "ready", "取消后应回到就绪态而非错误态");
});

test("成功态提供下载链接与重新转换", async () => {
  convertImageBlobMock.mockResolvedValue(new Blob(["png"], { type: "image/png" }));
  const host = render(<MediaConversionNode node={conversionNode()} onTryAction={vi.fn()} />);
  pickFile(host, new File(["x"], "shot.png", { type: "image/png" }));
  await act(async () => { btn(host, "开始转换")!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
  // 下载是 <a download> 而非按钮：断言链接本身与下载文件名
  const link = [...host.querySelectorAll("a")].find((anchor) => (anchor.textContent ?? "").includes("下载"));
  assert.ok(link, "成功态应有下载链接");
  assert.ok(link!.getAttribute("download"), "下载链接应带 download 文件名");
  const again = byLabel(host, "重新转换");
  assert.ok(again, "成功态应有重新转换");
  act(() => { again!.click(); });
  assert.equal(phaseOf(host), "ready", "重新转换应回到就绪态");
});
