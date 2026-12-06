/** @vitest-environment jsdom */

/**
 * 媒体内容工具条与灯箱回归。
 *
 * 两者此前函数覆盖 0%。重点锁：图片/视频两套动作集不串味、动作串协议、
 * 视频专属子菜单只在视频节点出现，以及灯箱关闭回调。
 */

import assert from "node:assert/strict";
import { Sparkles } from "lucide-react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, test, vi } from "vitest";

import { MediaLightbox } from "./media-lightbox";
import { MediaNodeContentToolbar } from "./media-node-toolbar";
import { dispatchMediaToolbarAction } from "./node-media-toolbar-actions";
import { addWorkflowNode, createEmptyWorkflow } from "@/lib/zhiying/workflow-model";

if (typeof globalThis.ResizeObserver !== "function") {
  Object.assign(globalThis, { ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } });
}
if (typeof Element.prototype.scrollIntoView !== "function") {
  Object.assign(Element.prototype, { scrollIntoView: () => {} });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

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
  document.body.innerHTML = "";
});

const IMG = "data:image/svg+xml;base64,PHN2Zy8+";
const byLabel = (label: string) => document.querySelector(`[aria-label="${label}"]`) as HTMLElement | null;

// ---------- 图片工具条 ----------

test("图片节点渲染图片内容工具条，动作集不含视频专属项", () => {
  const host = render(<MediaNodeContentToolbar kind="image" onAction={vi.fn()} />);
  assert.ok(host.querySelector("[data-media-content-toolbar]"));
  assert.ok(byLabel("图片内容工具条"));
  assert.equal(byLabel("视频内容工具条"), null);
  for (const label of ["重渲", "局部重绘", "高清", "变体", "下载", "展开"]) {
    assert.ok(byLabel(label), `图片工具条缺「${label}」`);
  }
  assert.equal(byLabel("尾帧→下镜"), null, "尾帧→下镜是视频专属，不应出现在图片节点");
  assert.equal(byLabel("全屏"), null, "全屏是视频专属（图片用「展开」），不应出现在图片节点");
  assert.ok(byLabel("扩图"), "扩图是图片专属，应出现在图片节点");
});

test("图片工具条点击派发对应动作 id", () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="image" onAction={onAction} />);
  act(() => { byLabel("下载")!.click(); });
  act(() => { byLabel("高清")!.click(); });
  act(() => { byLabel("重渲")!.click(); });
  assert.deepEqual(onAction.mock.calls.map((call) => call[0]), ["download", "hd", "reshoot"]);
});

test("视频节点渲染视频内容工具条与视频专属动作", () => {
  const host = render(<MediaNodeContentToolbar kind="video" onAction={vi.fn()} />);
  assert.ok(byLabel("视频内容工具条"));
  assert.equal(byLabel("图片内容工具条"), null);
  assert.ok(byLabel("尾帧→下镜"), "视频应有尾帧→下镜");
  assert.ok(host.textContent?.length, "应渲染内容");
});

test("视频节点渲染视频子菜单触发钮（重拍/逐帧拉片/创意片头），且不含图片专属的扩图", () => {
  render(<MediaNodeContentToolbar kind="video" onAction={vi.fn()} />);
  for (const label of ["重拍", "逐帧拉片", "创意片头"]) {
    assert.ok(byLabel(label), `视频工具条缺子菜单「${label}」`);
  }
  assert.equal(byLabel("扩图"), null, "扩图是图片专属（OutpaintMenu），不应出现在视频节点");
});

test("图片/视频/音频工具条都有「历史版本」入口", () => {
  const imageHost = render(<MediaNodeContentToolbar kind="image" onAction={vi.fn()} />);
  assert.ok(imageHost.querySelector('[aria-label="历史版本"]'), "图片缺历史版本入口");
  const videoHost = render(<MediaNodeContentToolbar kind="video" onAction={vi.fn()} />);
  assert.ok(videoHost.querySelector('[aria-label="历史版本"]'), "视频缺历史版本入口");
  const audioHost = render(<MediaNodeContentToolbar kind="audio" onAction={vi.fn()} />);
  assert.ok(audioHost.querySelector('[aria-label="历史版本"]'), "音频缺历史版本入口");
  assert.ok(audioHost.querySelector('[aria-label="音频内容工具条"]'), "音频应有自己的动作集");
});

test("「历史版本」动作派发节点历史事件（nodeId 认领）", () => {
  const node = addWorkflowNode(createEmptyWorkflow(), "image", { x: 0, y: 0 }).workflow.nodes.at(-1)!;
  const seen: Array<{ nodeId: string }> = [];
  const onOpen = (event: Event) => seen.push((event as CustomEvent).detail);
  window.addEventListener("zhiying:node-media-history-open", onOpen);
  try {
    dispatchMediaToolbarAction(node, "history", { onInpaint: () => {}, onExpand: () => false });
  } finally {
    window.removeEventListener("zhiying:node-media-history-open", onOpen);
  }
  assert.deepEqual(seen, [{ nodeId: node.id }]);
});

test("refine 动作由调用方注入并派发其 id", () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar
    kind="image"
    onAction={onAction}
    refineActions={[{ id: "refine:warmer", label: "暖一些", icon: Sparkles }]}
  />);
  const button = byLabel("暖一些");
  assert.ok(button, "注入的 refine 动作应渲染");
  act(() => { button!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "refine:warmer");
});

// ---------- 灯箱 ----------

test("灯箱渲染图片放大预览与关闭按钮", () => {
  render(<MediaLightbox src={IMG} kind="image" onClose={vi.fn()} />);
  assert.ok(document.querySelector('img[alt="媒体放大预览"]'), "应渲染放大预览");
  assert.ok(document.querySelector('[role="dialog"]'), "应渲染对话框");
});

test("灯箱点关闭按钮回调 onClose", () => {
  const onClose = vi.fn();
  render(<MediaLightbox src={IMG} kind="image" onClose={onClose} />);
  const close = [...document.querySelectorAll("button")].find((button) =>
    (button.textContent ?? "").trim() === "Close" || button.getAttribute("aria-label") === "Close");
  assert.ok(close, "应有关闭按钮");
  act(() => { (close as HTMLElement).click(); });
  assert.equal(onClose.mock.calls.length, 1);
});

test("灯箱视频 kind 渲染 video 元素而非 img", () => {
  render(<MediaLightbox src={IMG} kind="video" onClose={vi.fn()} />);
  assert.ok(document.querySelector("video"), "视频灯箱应渲染 video");
  assert.equal(document.querySelector('img[alt="媒体放大预览"]'), null);
});

// ---------- 子菜单展开交互 ----------

async function openSub(label: string) {
  await act(async () => { byLabel(label)!.click(); });
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

const buttonByText = (text: string) =>
  [...document.querySelectorAll("button")].find((button) => (button.textContent ?? "").includes(text)) as HTMLButtonElement | undefined;

const setInputValue = (el: HTMLInputElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

const setTextarea = (el: HTMLTextAreaElement, value: string) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

test("扩图菜单（图片）选项派发 outpaint 动作串", async () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="image" onAction={onAction} />);
  await openSub("扩图");
  act(() => { buttonByText("四向扩展")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "outpaint|expand-4");

  await openSub("扩图");
  act(() => { buttonByText("横屏 16:9")!.click(); });
  assert.equal(onAction.mock.calls[1]![0], "outpaint|16:9");
});

test("重拍菜单（视频）点「重拍本段」派发 reshoot", async () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="video" onAction={onAction} />);
  await openSub("重拍");
  act(() => { buttonByText("重拍本段")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "reshoot");
});

test("重拍菜单续写：默认预填提示词可直接提交，清空后禁用", async () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="video" onAction={onAction} />);
  await openSub("重拍");
  const area = byLabel("续写提示词") as HTMLTextAreaElement;
  assert.ok(area, "应有续写提示词输入");
  assert.equal(area.classList.contains("bg-surface-input/80"), true, "弹窗内输入框应使用浅对比底色而非白底叠白底");
  const submit = () => buttonByText("提交续写生成")!;
  // 续写提示词有产品预填默认值，因此初始即可提交。
  assert.equal(area.value.trim().length > 0, true, "应预填默认续写提示词");
  assert.equal(submit().disabled, false);

  setTextarea(area, "");
  assert.equal(submit().disabled, true, "清空提示词后不得提交");

  setTextarea(area, "主角转身走进雨里");
  assert.equal(submit().disabled, false);
  act(() => { submit().click(); });
  assert.equal(onAction.mock.calls[0]![0], "continue:主角转身走进雨里");
});

test("逐帧拉片菜单选项派发 frames 动作串", async () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="video" onAction={onAction} />);
  await openSub("逐帧拉片");
  act(() => { buttonByText("每 2 秒一帧")!.click(); });
  assert.equal(onAction.mock.calls[0]![0], "frames:2");
});

test("创意片头：片名为空不提交，回车派发 title-card:<片名>", async () => {
  const onAction = vi.fn();
  render(<MediaNodeContentToolbar kind="video" onAction={onAction} />);
  await openSub("创意片头");
  const title = byLabel("片名") as HTMLInputElement;
  assert.ok(title, "应有片名输入");
  assert.equal(title.classList.contains("bg-surface-input/80"), true, "弹窗内片名输入应使用浅对比底色");
  act(() => { title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  assert.equal(onAction.mock.calls.length, 0, "空片名不得提交");
  setInputValue(title, "  雨夜  ");
  act(() => { title.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); });
  assert.equal(onAction.mock.calls[0]![0], "title-card:雨夜", "片名应 trim");
});
