/** @vitest-environment jsdom */

/**
 * 画布评论层（CanvasCommentsLayer）回归。此前函数覆盖 11%。
 *
 * 覆盖：加载与未解决计数、pin 的 canvas→screen 换算、展开收起、解决评论、
 * 评论模式下的新建（发送门槛、置顶、锚点消费）。
 */

import assert from "node:assert/strict";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, test, vi } from "vitest";

import type { CanvasComment } from "@/lib/zhiying/canvas-comments-api";

const listMock = vi.fn<() => Promise<CanvasComment[]>>();
const addMock = vi.fn<() => Promise<CanvasComment>>();
const resolveMock = vi.fn<() => Promise<void>>();

vi.mock("@/lib/zhiying/canvas-comments-api", () => ({
  listCanvasComments: () => listMock(),
  addCanvasComment: () => addMock(),
  resolveCanvasComment: () => resolveMock(),
}));

const { CanvasCommentsLayer } = await import("./canvas-comments-layer");

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const hosts: Array<{ host: HTMLDivElement; root: Root }> = [];

afterEach(() => {
  while (hosts.length) {
    const { host, root } = hosts.pop()!;
    act(() => root.unmount());
    host.remove();
  }
});

const comment = (id: string, canvasX: number, canvasY: number, resolved = false): CanvasComment =>
  ({ id, canvasX, canvasY, resolved, body: `内容 ${id}` } as CanvasComment);

beforeEach(() => {
  listMock.mockReset().mockResolvedValue([comment("c1", 100, 50), comment("c2", 10, 10, true)]);
  addMock.mockReset().mockResolvedValue(comment("c3", 200, 120));
  resolveMock.mockReset().mockResolvedValue(undefined);
});

type Props = Parameters<typeof CanvasCommentsLayer>[0];

function mount(overrides: Partial<Props> = {}) {
  const onCountChange = vi.fn();
  const onPendingConsumed = vi.fn();
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  act(() => root.render(<CanvasCommentsLayer
    projectId="prj_1"
    commentMode={false}
    canvasZoom={2}
    canvasPan={{ x: 30, y: 40 }}
    pendingAnchor={null}
    onPendingConsumed={onPendingConsumed}
    onCountChange={onCountChange}
    {...overrides}
  />));
  hosts.push({ host, root });
  return { host, onCountChange, onPendingConsumed };
}

const flush = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
const pin = (host: HTMLElement, id: string) => host.querySelector(`[data-comment-pin="${id}"]`) as HTMLElement | null;
const buttonByText = (host: HTMLElement, text: string) =>
  [...host.querySelectorAll("button")].find((button) => (button.textContent ?? "").trim() === text) as HTMLButtonElement | undefined;

test("加载评论并按 canvas*zoom+pan 定位 pin", async () => {
  const { host, onCountChange } = mount();
  await flush();
  assert.equal(listMock.mock.calls.length, 1);
  const c1 = pin(host, "c1")!.parentElement as HTMLElement;
  // 100*2+30 = 230；50*2+40 = 140
  assert.equal(c1.style.left, "230px");
  assert.equal(c1.style.top, "140px");
  assert.equal(onCountChange.mock.calls.at(-1)![0], 1, "只有 1 条未解决");
});

test("已解决与未解决的 pin 有不同 aria-label", async () => {
  const { host } = mount();
  await flush();
  assert.equal(pin(host, "c1")!.getAttribute("aria-label"), "评论");
  assert.equal(pin(host, "c2")!.getAttribute("aria-label"), "已解决评论");
});

test("点 pin 展开，再点收起", async () => {
  const { host } = mount();
  await flush();
  assert.equal(host.querySelector("[data-comment-resolve='c1']"), null);
  act(() => { pin(host, "c1")!.click(); });
  assert.ok(host.querySelector("[data-comment-resolve='c1']"), "展开后应出现解决入口");
  act(() => { pin(host, "c1")!.click(); });
  assert.equal(host.querySelector("[data-comment-resolve='c1']"), null, "再点应收起");
});

test("解决评论调用接口并更新未解决计数", async () => {
  const { host, onCountChange } = mount();
  await flush();
  act(() => { pin(host, "c1")!.click(); });
  await act(async () => { (host.querySelector("[data-comment-resolve='c1']") as HTMLElement).click(); });
  await flush();
  assert.equal(resolveMock.mock.calls.length, 1);
  assert.equal(onCountChange.mock.calls.at(-1)![0], 0, "解决后未解决数应为 0");
});

test("非评论模式且无锚点时没有新建输入", async () => {
  const { host } = mount();
  await flush();
  assert.equal(host.querySelector("[data-comment-composer]"), null);
});

test("评论模式下有锚点显示新建输入，发送门槛与提交行为正确", async () => {
  const { host, onPendingConsumed, onCountChange } = mount({ commentMode: true, pendingAnchor: { x: 200, y: 120, nodeId: null } });
  await flush();
  const composer = host.querySelector("[data-comment-composer]");
  assert.ok(composer, "应显示新建输入");
  const send = buttonByText(host, "发送")!;
  assert.equal(send.disabled, true, "空草稿不得发送");

  const textarea = composer!.querySelector("textarea") as HTMLTextAreaElement;
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
  act(() => {
    setter.call(textarea, "这里转场太快");
    textarea.dispatchEvent(new Event("input", { bubbles: true }));
  });
  assert.equal(buttonByText(host, "发送")!.disabled, false);
  await act(async () => { buttonByText(host, "发送")!.click(); });
  await flush();
  assert.equal(addMock.mock.calls.length, 1);
  assert.equal(onPendingConsumed.mock.calls.length, 1, "提交后应消费锚点");
  assert.ok(pin(host, "c3"), "新评论应出现在图层上");
  assert.equal(onCountChange.mock.calls.at(-1)![0], 2, "新评论计入未解决");
});

test("取消新建会关闭输入并消费锚点", async () => {
  const { host, onPendingConsumed } = mount({ commentMode: true, pendingAnchor: { x: 10, y: 10, nodeId: null } });
  await flush();
  act(() => { buttonByText(host, "取消")!.click(); });
  assert.equal(host.querySelector("[data-comment-composer]"), null);
  assert.equal(onPendingConsumed.mock.calls.length, 1);
});
